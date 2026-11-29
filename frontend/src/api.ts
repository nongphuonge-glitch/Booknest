/// <reference types="vite/client" />

// Hardcode Worker URL để đảm bảo Cloudflare Pages luôn gọi đúng backend
// (tránh trường hợp VITE_API_URL không được nhúng vào bundle lúc build)
const PRODUCTION_API = "https://booknest-api.dtc235200572.workers.dev";
const API_BASE = (import.meta.env.VITE_API_URL ?? PRODUCTION_API).replace(/\/+$/, "") || PRODUCTION_API;

export function apiUrl(path: string): string {
  if (path.startsWith("http://") || path.startsWith("https://")) return path;
  return `${API_BASE}${path}`;
}
