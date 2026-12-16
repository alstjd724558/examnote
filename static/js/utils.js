// 작은 도구들.
export const esc = (value) => String(value ?? "")
  .replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
  .replaceAll('"', "&quot;").replaceAll("'", "&#39;");

// **굵게** 표시만 살려서 렌더링한다. 나머지는 esc로 막는다.
export const rich = (value) => esc(value)
  .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");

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

// 정리본 이름. 없으면 과목 이름을 쓴다 (예전 저장 데이터 호환).
export function summaryTitle(project) {
  const meta = project?.meta || {};
  return String(meta.summary_title || "").trim()
    || String(meta.subject || "").trim() || "시험노트";
}

// 문제예시(에브리타임 시험 정보)에 적힌 문제 유형으로 기본 유형을 정한다.
export function defaultQtype(examInfo) {
  const text = String(examInfo || "");
  if (text.includes("논술")) return "논술형";
  if (text.includes("서술")) return "서술형";
  if (text.includes("단답")) return "단답형";
  if (text.includes("객관식")) return "개념 문제";
  return "혼합형";
}
