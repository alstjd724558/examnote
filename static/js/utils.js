// 작은 도구들.
export const esc = (value) => String(value ?? "")
  .replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
  .replaceAll('"', "&quot;").replaceAll("'", "&#39;");

export const ico = (emoji) => `<span class="ico" aria-hidden="true">${emoji}</span>`;

export function fmtBytes(bytes) {
  if (!bytes) return "0B";
  const units = ["B", "KB", "MB", "GB"];
  let size = bytes, unit = 0;
  while (size >= 1024 && unit < units.length - 1) { size /= 1024; unit += 1; }
  return `${size.toFixed(size >= 10 || unit === 0 ? 0 : 1)}${units[unit]}`;
}

export function dday(dateText) {
  if (!dateText) return null;
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const target = new Date(`${dateText}T00:00:00`);
  if (Number.isNaN(target.getTime())) return null;
  return Math.round((target - today) / 86400000);
}

export function ddayLabel(dateText) {
  const d = dday(dateText);
  if (d === null) return "";
  if (d === 0) return "D-Day";
  return d > 0 ? `D-${d}` : `D+${-d}`;
}

export function todayText() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export function toast(message, isError = false) {
  const el = document.getElementById("toast");
  el.textContent = message;
  el.className = isError ? "show error" : "show";
  clearTimeout(toast._timer);
  toast._timer = setTimeout(() => { el.className = ""; }, 3400);
}

export function normalizeAnswer(text) {
  return String(text ?? "").trim().toLowerCase().replace(/[\s.,!?·]/g, "");
}
