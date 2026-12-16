// 화면 부품 모음.
import { esc, ico } from "./utils.js";

export const MENUS = [
  { id: "materials", label: "자료 넣기", icon: "📥" },
  { id: "concepts", label: "개념 정리", icon: "🧩" },
  { id: "questions", label: "문제은행", icon: "❓" },
  { id: "transcript", label: "녹음 전사", icon: "🎙️" },
  { id: "plan", label: "벼락치기 계획", icon: "🔥" },
  { id: "settings", label: "설정", icon: "⚙️" },
];

export function emptyState(icon, title, hint) {
  return `<div class="empty">${ico(icon)}<b>${esc(title)}</b><p class="small">${esc(hint)}</p></div>`;
}

export function loading(text) {
  return `<div class="loading"><span class="spinner"></span>${esc(text)}</div>`;
}

export function field(label, inner) {
  return `<div><label class="label">${esc(label)}</label>${inner}</div>`;
}

export function textInput(key, value, placeholder = "", type = "text") {
  return `<input class="input" type="${type}" data-meta="${key}" value="${esc(value)}" placeholder="${esc(placeholder)}">`;
}

export function textArea(key, value, placeholder = "", rows = 3) {
  return `<textarea class="input" data-meta="${key}" rows="${rows}" placeholder="${esc(placeholder)}">${esc(value)}</textarea>`;
}

export function selectInput(key, value, options) {
  const opts = options.map((option) =>
    `<option value="${esc(option)}" ${option === value ? "selected" : ""}>${esc(option)}</option>`).join("");
  return `<select class="input" data-meta="${key}">${opts}</select>`;
}

export function segControl(name, value, options) {
  return `<div class="seg" data-seg="${name}">` + options.map((option) =>
    `<button type="button" data-value="${esc(option)}" class="${option === value ? "on" : ""}">${esc(option)}</button>`
  ).join("") + "</div>";
}

export function bindSeg(root, name, onChange) {
  const box = root.querySelector(`[data-seg="${name}"]`);
  if (!box) return;
  box.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-value]");
    if (!button) return;
    box.querySelectorAll("button").forEach((b) => b.classList.toggle("on", b === button));
    onChange(button.dataset.value);
  });
}

export function importanceChip(importance) {
  if (importance === "상") return `<span class="chip solid">중요도 상</span>`;
  if (importance === "하") return `<span class="chip gray">중요도 하</span>`;
  return `<span class="chip">중요도 중</span>`;
}
