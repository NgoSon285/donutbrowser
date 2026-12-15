/**
 * Chạy bên trong Donut Browser (trang Studio): Donut mở `?embed=donut&theme=dark|light`
 * và gửi `{source: "donut", type: "theme", mode}` mỗi khi đổi giao diện sáng/tối.
 * Khi nhúng, ứng dụng ẩn logo và nút đổi giao diện, theo giao diện của Donut.
 */

/** Đọc tham số nhúng từ chuỗi query (vd window.location.search). */
export function parseEmbed(search) {
  const q = new URLSearchParams(search);
  const embedded = q.get("embed") === "donut";
  return { embedded, theme: embedded ? (q.get("theme") === "dark" ? "dark" : "light") : null };
}

/** Chế độ sáng/tối trong một tin nhắn từ Donut, hoặc null nếu không phải. Chỉ nhận từ khung cha. */
export function donutThemeFrom(event, parent) {
  const d = event?.data;
  if (event?.source !== parent || !d || d.source !== "donut" || d.type !== "theme") return null;
  return d.mode === "dark" || d.mode === "light" ? d.mode : null;
}

export const EMBED = typeof window === "undefined" ? { embedded: false, theme: null } : parseEmbed(window.location.search);

/** Gọi cb(mode) mỗi khi Donut đổi giao diện; trả về hàm huỷ. */
export function onDonutTheme(cb) {
  const handler = (e) => { const mode = donutThemeFrom(e, window.parent); if (mode) cb(mode); };
  window.addEventListener("message", handler);
  return () => window.removeEventListener("message", handler);
}
