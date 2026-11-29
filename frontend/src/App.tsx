import { useEffect, useState, type FormEvent } from "react";
import type { User, Book, CartItem, Order } from "./types";
import { apiUrl } from "./api";
import { BookCatalog } from "./components/BookCatalog";
import { Cart } from "./components/Cart";
import { AdminBooks } from "./components/AdminBooks";
import { CheckoutModal } from "./components/CheckoutModal";
import { CustomerOrders } from "./components/CustomerOrders";
import { AdminOrders } from "./components/AdminOrders";

type Mode = "login" | "register";
type Tab = "shop" | "cart" | "orders" | "admin_books" | "admin_orders" | "account";
type ApiResult = { user?: User; error?: string };

const messages: Record<string, string> = {
  "Email already registered": "Email này đã được sử dụng. Hãy đăng nhập hoặc dùng email khác.",
  "Invalid credentials": "Email hoặc mật khẩu không đúng.",
  "Invalid email": "Vui lòng nhập địa chỉ email hợp lệ.",
  "Invalid display name": "Tên hiển thị cần có từ 1 đến 100 ký tự.",
  "Password must be 8 to 128 characters": "Mật khẩu cần có từ 8 đến 128 ký tự.",
};

async function api(path: string, method = "GET", body?: object): Promise<{ status: number; data: ApiResult }> {
  const response = await fetch(apiUrl(path), {
    method,
    credentials: "include",
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: response.status, data: (await response.json()) as ApiResult };
}

export default function App() {
  const [currentTab, setCurrentTab] = useState<Tab>("shop");
  const [mode, setMode] = useState<Mode>("login");
  const [user, setUser] = useState<User | null>(null);
  const [loadingSession, setLoadingSession] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [toast, setToast] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [isCheckoutOpen, setIsCheckoutOpen] = useState(false);

  // Shopping cart state stored in localStorage
  const [cart, setCart] = useState<CartItem[]>(() => {
    try {
      const saved = localStorage.getItem("booknest_cart_v2");
      return saved ? (JSON.parse(saved) as CartItem[]) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem("booknest_cart_v2", JSON.stringify(cart));
    } catch {}
  }, [cart]);

  // Load user session on mount
  useEffect(() => {
    let active = true;
    api("/api/auth/me")
      .then(({ status, data }) => {
        if (active && status === 200 && data.user) setUser(data.user);
      })
      .catch(() => {
        if (active) setError("Không kết nối được máy chủ. Hãy kiểm tra Worker local.");
      })
      .finally(() => {
        if (active) setLoadingSession(false);
      });
    return () => {
      active = false;
    };
  }, []);

  function triggerToast(msg: string) {
    setToast(msg);
    setTimeout(() => {
      setToast(null);
    }, 2800);
  }

  function handleAddToCart(book: Book) {
    if (!user) {
      triggerToast("Vui lòng đăng nhập hoặc đăng ký để thêm sách vào giỏ và đặt hàng!");
      setCurrentTab("account");
      setMode("login");
      return;
    }

    if (book.stock <= 0) {
      triggerToast(`Cuốn sách "${book.title}" hiện đã hết hàng.`);
      return;
    }

    setCart((prev) => {
      const existing = prev.find((item) => item.id === book.id);
      if (existing) {
        if (existing.qty >= Math.min(20, book.stock)) {
          triggerToast(`Tối đa ${Math.min(20, book.stock)} cuốn cho tựa sách này.`);
          return prev;
        }
        triggerToast(`Đã tăng số lượng "${book.title}" trong giỏ.`);
        return prev.map((item) =>
          item.id === book.id ? { ...item, qty: item.qty + 1 } : item,
        );
      }
      triggerToast(`Đã thêm "${book.title}" vào giỏ sách!`);
      return [...prev, { ...book, qty: 1 }];
    });
  }

  function handleUpdateQty(bookId: string, delta: number) {
    setCart((prev) =>
      prev
        .map((item) => {
          if (item.id === bookId) {
            const nextQty = item.qty + delta;
            return nextQty > 0 ? { ...item, qty: Math.min(20, item.stock, nextQty) } : null;
          }
          return item;
        })
        .filter((item): item is CartItem => item !== null),
    );
  }

  function handleRemoveItem(bookId: string) {
    setCart((prev) => prev.filter((item) => item.id !== bookId));
    triggerToast("Đã xóa sách khỏi giỏ.");
  }

  function handleClearCart() {
    setCart([]);
    triggerToast("Đã làm trống giỏ sách.");
  }

  function handleOrderSuccess(order: Order) {
    setCart([]);
    setIsCheckoutOpen(false);
    setCurrentTab("orders");
    triggerToast(`Đặt hàng COD thành công! Mã đơn: ${order.id}`);
  }

  function switchMode(next: Mode) {
    setMode(next);
    setError("");
    setNotice("");
    setPassword("");
  }

  async function submitAuth(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");
    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail || !password || (mode === "register" && !displayName.trim())) {
      setError("Vui lòng điền đầy đủ các trường bắt buộc.");
      return;
    }
    setBusy(true);
    try {
      if (mode === "register") {
        const result = await api("/api/auth/register", "POST", {
          email: normalizedEmail,
          password,
          displayName: displayName.trim(),
        });
        if (result.status !== 201) throw new Error(result.data.error || "Đăng ký không thành công.");
        setMode("login");
        setPassword("");
        setNotice("Tạo tài khoản thành công. Hãy đăng nhập để tiếp tục.");
      } else {
        const result = await api("/api/auth/login", "POST", { email: normalizedEmail, password });
        if (result.status !== 200 || !result.data.user)
          throw new Error(result.data.error || "Đăng nhập không thành công.");
        setUser(result.data.user);
        setPassword("");
        triggerToast(`Chào mừng trở lại, ${result.data.user.displayName}!`);
        setCurrentTab("shop");
      }
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "Đã xảy ra lỗi. Vui lòng thử lại.";
      setError(
        messages[message] ||
          (message === "Failed to fetch"
            ? "Không kết nối được máy chủ. Hãy kiểm tra Worker local."
            : message),
      );
    } finally {
      setBusy(false);
    }
  }

  async function logout() {
    setBusy(true);
    setError("");
    try {
      const result = await api("/api/auth/logout", "POST");
      if (result.status !== 200) throw new Error("Không đăng xuất được. Vui lòng thử lại.");
      setUser(null);
      setMode("login");
      setNotice("Bạn đã đăng xuất an toàn.");
      triggerToast("Bạn đã đăng xuất thành công.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không đăng xuất được.");
    } finally {
      setBusy(false);
    }
  }

  const totalCartCount = cart.reduce((a, b) => a + b.qty, 0);

  return (
    <div className="site-shell">
      {/* Guest Notice Top Banner */}
      {!user && !loadingSession && (
        <div className="guest-alert-banner" role="banner">
          <span>✨ Bạn đang xem tủ sách ở chế độ khách vãng lai. Chỉ có thể xem thông tin sách.</span>
          <button
            type="button"
            onClick={() => {
              setCurrentTab("account");
              setMode("login");
            }}
          >
            Đăng nhập / Đăng ký để thao tác ↗
          </button>
        </div>
      )}

      {/* Topbar navigation */}
      <header className="topbar">
        <a
          className="brand"
          href="#shop"
          onClick={(e) => {
            e.preventDefault();
            setCurrentTab("shop");
          }}
          aria-label="BookNest - Trang chủ"
        >
          <img className="brand-logo" src="/booknest-logo.jpg" alt="" />
          <span>Book<span className="brand-accent">Nest</span></span>
        </a>

        <nav className="nav-links" aria-label="Điều hướng chính">
          <button
            type="button"
            className={`nav-tab ${currentTab === "shop" ? "active" : ""}`}
            onClick={() => setCurrentTab("shop")}
          >
            Khám phá
          </button>
          <button
            type="button"
            className={`nav-tab ${currentTab === "cart" ? "active" : ""}`}
            onClick={() => {
              if (!user) {
                triggerToast("Vui lòng đăng nhập hoặc đăng ký để quản lý giỏ sách và đặt hàng.");
                setCurrentTab("account");
                setMode("login");
              } else {
                setCurrentTab("cart");
              }
            }}
          >
            Giỏ sách
            {totalCartCount > 0 && <span className="cart-badge">{totalCartCount}</span>}
          </button>
          {user && (
            <button
              type="button"
              className={`nav-tab ${currentTab === "orders" ? "active" : ""}`}
              onClick={() => setCurrentTab("orders")}
            >
              Đơn hàng
            </button>
          )}
          {user?.role === "admin" && (
            <>
              <button
                type="button"
                className={`nav-tab ${currentTab === "admin_books" ? "active" : ""}`}
                onClick={() => setCurrentTab("admin_books")}
              >
                Quản lý sách
              </button>
              <button
                type="button"
                className={`nav-tab ${currentTab === "admin_orders" ? "active" : ""}`}
                onClick={() => setCurrentTab("admin_orders")}
              >
                Quản lý đơn
              </button>
            </>
          )}
          <button
            type="button"
            className={`nav-tab ${currentTab === "account" ? "active" : ""} ${!user ? "nav-login-cta" : ""}`}
            onClick={() => setCurrentTab("account")}
          >
            {user ? user.displayName.split(" ")[0] : "Đăng nhập / Đăng ký ↗"}
          </button>
        </nav>
      </header>

      {/* Main Content Tabs */}
      <main>
        {currentTab === "shop" && (
          <BookCatalog isLoggedIn={!!user} onAddToCart={handleAddToCart} />
        )}

        {currentTab === "cart" && (
          user ? (
            <Cart
              cart={cart}
              onUpdateQty={handleUpdateQty}
              onRemoveItem={handleRemoveItem}
              onClearCart={handleClearCart}
              onProceedToCheckout={() => {
                if (!user) {
                  triggerToast("Vui lòng đăng nhập để tiến hành đặt hàng COD.");
                  setCurrentTab("account");
                  setMode("login");
                } else {
                  setIsCheckoutOpen(true);
                }
              }}
              onExplore={() => setCurrentTab("shop")}
            />
          ) : (
            <div className="cart-container empty">
              <span className="eyebrow"><span className="eyebrow-line" /> YÊU CẦU ĐĂNG NHẬP</span>
              <h2>Giỏ sách yêu cầu tài khoản</h2>
              <div className="guest-notice-card">
                <p>Bạn đang duyệt BookNest ở chế độ khách vãng lai.</p>
                <p className="subtext">Vui lòng đăng nhập hoặc tạo tài khoản mới để thêm sách vào giỏ, điều chỉnh số lượng và đặt hàng COD.</p>
                <button
                  className="primary-button"
                  onClick={() => {
                    setCurrentTab("account");
                    setMode("login");
                  }}
                >
                  Đăng nhập / Đăng ký ngay <span aria-hidden="true">↗</span>
                </button>
              </div>
            </div>
          )
        )}

        {currentTab === "orders" && (
          user ? (
            <CustomerOrders onExplore={() => setCurrentTab("shop")} />
          ) : (
            <div className="orders-container">
              <div className="guest-notice-card">
                <p>Vui lòng đăng nhập để xem lịch sử đơn hàng của bạn.</p>
                <button
                  className="primary-button"
                  onClick={() => {
                    setCurrentTab("account");
                    setMode("login");
                  }}
                >
                  Đăng nhập ngay <span aria-hidden="true">↗</span>
                </button>
              </div>
            </div>
          )
        )}

        {currentTab === "admin_books" && <AdminBooks />}

        {currentTab === "admin_orders" && <AdminOrders />}

        {currentTab === "account" && (
          <div className="main-grid">
            <section className="story-panel" aria-labelledby="story-title">
              <div className="story-content">
                <span className="eyebrow"><span className="eyebrow-line" /> CHÀO MỪNG ĐẾN BOOKNEST</span>
                <h1 id="story-title">Mỗi cuốn sách,<br /><em>một hành trình mới.</em></h1>
                <p>Lưu giữ những lựa chọn của bạn, khám phá những câu chuyện hay và theo dõi đơn sách ở một nơi quen thuộc.</p>
                <div className="story-rule" />
                <div className="story-footer">
                  <span className="story-number">01 / 03</span>
                  <span>Đọc nhiều hơn, mỗi ngày.</span>
                </div>
              </div>
              <div className="book-illustration" aria-hidden="true">
                <div className="book book-back" />
                <div className="book book-middle" />
                <div className="book book-front">
                  <span>BOOK<br />NEST</span>
                  <small>STORIES TO KEEP</small>
                </div>
                <span className="spark spark-one">✦</span>
                <span className="spark spark-two">✳</span>
              </div>
            </section>

            <section className="auth-panel" aria-labelledby="auth-title">
              <div className="auth-content">
                <span className="section-kicker">TÀI KHOẢN CỦA BẠN</span>
                {loadingSession ? (
                  <p role="status">Đang kiểm tra phiên đăng nhập...</p>
                ) : user ? (
                  <>
                    <h2 id="auth-title">Chào mừng trở lại,<br /><em>{user.displayName}</em></h2>
                    <p className="intro">Bạn đã đăng nhập vào BookNest.</p>
                    <div className="account-card">
                      <div className="avatar" aria-hidden="true">
                        {user.displayName.charAt(0).toUpperCase()}
                      </div>
                      <div>
                        <strong>{user.displayName}</strong>
                        <span>{user.email}</span>
                      </div>
                      <span className="role-pill">
                        {user.role === "admin" ? "Quản trị viên" : "Khách hàng"}
                      </span>
                    </div>
                    {error && <div className="alert alert-error" role="alert">{error}</div>}
                    <button
                      className="primary-button"
                      type="button"
                      onClick={logout}
                      disabled={busy}
                    >
                      {busy ? "Đang đăng xuất..." : "Đăng xuất"}
                      <span aria-hidden="true">↗</span>
                    </button>
                  </>
                ) : (
                  <>
                    <h2 id="auth-title">
                      {mode === "login" ? (
                        <>Rất vui khi<br /><em>gặp lại bạn.</em></>
                      ) : (
                        <>Bắt đầu một<br /><em>chương mới.</em></>
                      )}
                    </h2>
                    <p className="intro">
                      {mode === "login"
                        ? "Đăng nhập để tiếp tục hành trình đọc sách của bạn."
                        : "Tạo tài khoản để lưu lại những cuốn sách bạn yêu thích."}
                    </p>

                    <div className="auth-tabs" role="tablist" aria-label="Tài khoản">
                      <button
                        type="button"
                        role="tab"
                        aria-selected={mode === "login"}
                        className={mode === "login" ? "active" : ""}
                        onClick={() => switchMode("login")}
                      >
                        Đăng nhập
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={mode === "register"}
                        className={mode === "register" ? "active" : ""}
                        onClick={() => switchMode("register")}
                      >
                        Đăng ký
                      </button>
                    </div>

                    {notice && <div className="alert alert-success" role="status">{notice}</div>}
                    {error && <div className="alert alert-error" role="alert">{error}</div>}

                    <form onSubmit={submitAuth}>
                      {mode === "register" && (
                        <div className="field">
                          <label htmlFor="display-name">Tên hiển thị</label>
                          <input
                            id="display-name"
                            autoComplete="name"
                            value={displayName}
                            onChange={(e) => setDisplayName(e.target.value)}
                            maxLength={100}
                            placeholder="Tên của bạn"
                            required
                          />
                        </div>
                      )}
                      <div className="field">
                        <label htmlFor="email">Địa chỉ email</label>
                        <input
                          id="email"
                          type="email"
                          autoComplete="email"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          maxLength={254}
                          placeholder="ban@example.com"
                          required
                        />
                      </div>
                      <div className="field">
                        <label htmlFor="password">Mật khẩu</label>
                        <div className="password-field">
                          <input
                            id="password"
                            type={showPassword ? "text" : "password"}
                            autoComplete={mode === "login" ? "current-password" : "new-password"}
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            minLength={mode === "register" ? 8 : undefined}
                            maxLength={128}
                            placeholder={mode === "register" ? "Tối thiểu 8 ký tự" : "Nhập mật khẩu"}
                            required
                          />
                          <button
                            type="button"
                            onClick={() => setShowPassword(!showPassword)}
                            aria-label={showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                          >
                            {showPassword ? "Ẩn" : "Hiện"}
                          </button>
                        </div>
                      </div>
                      <button className="primary-button" type="submit" disabled={busy}>
                        {busy ? "Đang xử lý..." : mode === "login" ? "Đăng nhập" : "Tạo tài khoản"}
                        <span aria-hidden="true">↗</span>
                      </button>
                    </form>
                    <p className="switch-hint">
                      {mode === "login" ? "Chưa có tài khoản?" : "Đã có tài khoản?"}{" "}
                      <button
                        type="button"
                        onClick={() => switchMode(mode === "login" ? "register" : "login")}
                      >
                        {mode === "login" ? "Đăng ký ngay" : "Đăng nhập"}
                      </button>
                    </p>
                  </>
                )}
              </div>
              <footer className="auth-footer">
                <span>© 2026 BookNest</span>
                <span>Những trang sách đang chờ bạn.</span>
              </footer>
            </section>
          </div>
        )}
      </main>

      {/* Checkout COD Modal */}
      {isCheckoutOpen && user && (
        <CheckoutModal
          cart={cart}
          user={user}
          onClose={() => setIsCheckoutOpen(false)}
          onOrderSuccess={handleOrderSuccess}
        />
      )}

      {/* Floating Toast Notification */}
      {toast && (
        <div className="toast-banner" role="status">
          <span>✨</span> {toast}
        </div>
      )}

      {/* Minimal Bookstore Footer */}
      {currentTab !== "account" && (
        <footer className="site-footer">
          <div className="site-footer-inner">
            <span className="site-footer-brand">BookNest</span>
            <span>© 2026 BookNest · Hiệu sách trực tuyến trên Cloudflare Workers & D1</span>
          </div>
        </footer>
      )}
    </div>
  );
}
