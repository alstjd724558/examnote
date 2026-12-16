// 앱 껍데기. A안 사이드바 + B안 넓은 화면, 모바일은 아래쪽 탭.
import { getState } from "./api.js";
import { current, newProject, saveNow, setCurrent, state } from "./state.js";
import { MENUS } from "./ui.js";
import { ddayLabel, esc, ico, toast } from "./utils.js";
import { renderConcepts } from "./views/concepts.js";
import { renderMaterials } from "./views/materials.js";
import { renderPlan } from "./views/plan.js";
import { renderQuestions } from "./views/questions.js";
import { renderSettings } from "./views/settings.js";
import { renderTranscript } from "./views/transcript.js";

const VIEWS = {
  materials: renderMaterials,
  concepts: renderConcepts,
  questions: renderQuestions,
  transcript: renderTranscript,
  plan: renderPlan,
  settings: renderSettings,
};

function renderSidebar() {
  const project = current();
  document.getElementById("sidebar").innerHTML = `
    <div class="logo">${ico("📘")} 시험노트 AI<small>EXAMNOTE</small></div>
    <div class="side-label">과목</div>
    ${state.projects.map((p) => `
      <button type="button" class="subject-item ${p.id === project?.id ? "on" : ""}" data-subject="${esc(p.id)}">
        <span class="name">${esc(p.meta.subject || "이름 없는 과목")}</span>
        <em>${ddayLabel(p.meta.exam_date)}</em>
      </button>`).join("")}
    <button type="button" class="menu-item" id="new-subject">${ico("➕")} 새 과목</button>
    <div class="side-label">메뉴</div>
    ${MENUS.map((menu) => `
      <button type="button" class="menu-item ${state.view === menu.id ? "on" : ""}" data-view="${menu.id}">
        <span>${ico(menu.icon)} ${menu.label}</span>
      </button>`).join("")}
    <div class="side-foot">
      <p class="small muted">${state.settings.has_key ? "API 키 연결됨" : "API 키 없음 · 설정에서 넣기"}</p>
    </div>`;
  document.querySelectorAll("[data-subject]").forEach((button) => {
    button.addEventListener("click", () => { setCurrent(button.dataset.subject); render(); });
  });
  document.querySelectorAll("[data-view]").forEach((button) => {
    button.addEventListener("click", () => { state.view = button.dataset.view; render(); });
  });
  document.getElementById("new-subject").addEventListener("click", addSubject);
}

function renderTopbar() {
  const project = current();
  const menu = MENUS.find((m) => m.id === state.view);
  const dday = ddayLabel(project?.meta.exam_date);
  document.getElementById("topbar").innerHTML = `
    <div class="title">
      <h1>${ico(menu.icon)} ${menu.label}</h1>
      <p>${esc(project?.meta.subject || "과목을 만들어 주십시오")}
        ${project?.meta.exam_date ? `· ${esc(project.meta.exam_date)} ${esc(project.meta.exam_time || "")}` : ""}</p>
    </div>
    <div class="top-actions">
      <select class="input subject-select" id="subject-select" aria-label="과목 고르기">
        ${state.projects.map((p) =>
          `<option value="${esc(p.id)}" ${p.id === project?.id ? "selected" : ""}>${esc(p.meta.subject || "이름 없는 과목")}</option>`).join("")}
      </select>
      <button type="button" class="icon-btn subject-select" id="new-subject-mobile" aria-label="새 과목">${ico("➕")}</button>
      ${dday ? `<div class="dday"><b>${dday}</b><span>남은 날</span></div>` : ""}
      <button type="button" class="icon-btn" id="theme-quick" aria-label="다크 모드">
        ${ico(state.settings.theme === "dark" ? "☀️" : "🌙")}</button>
    </div>`;
  document.getElementById("subject-select").addEventListener("change", (event) => {
    setCurrent(event.target.value); render();
  });
  document.getElementById("new-subject-mobile").addEventListener("click", addSubject);
  document.getElementById("theme-quick").addEventListener("click", async () => {
    const theme = state.settings.theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = theme;
    state.settings.theme = theme;
    render();
    try {
      const { post } = await import("./api.js");
      await post("/api/settings", { theme });
    } catch { /* 화면은 이미 바뀜 */ }
  });
}

function renderBottomNav() {
  const mobileMenus = MENUS.filter((m) => m.id !== "settings");
  document.getElementById("bottom-nav").innerHTML =
    mobileMenus.map((menu) => `
      <button type="button" class="${state.view === menu.id ? "on" : ""}" data-view="${menu.id}">
        ${ico(menu.icon)}<span>${menu.label.replace("벼락치기 ", "")}</span>
      </button>`).join("") +
    `<button type="button" class="${state.view === "settings" ? "on" : ""}" data-view="settings">
       ${ico("⚙️")}<span>설정</span></button>`;
  document.querySelectorAll("#bottom-nav [data-view]").forEach((button) => {
    button.addEventListener("click", () => { state.view = button.dataset.view; render(); });
  });
}

async function addSubject() {
  const subject = prompt("과목 이름을 적어 주십시오.", "");
  if (subject === null) return;
  const project = newProject(subject.trim());
  state.projects.unshift(project);
  setCurrent(project.id);
  state.view = "materials";
  await saveNow();
  render();
}

function render(keepScroll = false) {
  const scrollY = window.scrollY;
  renderSidebar();
  renderTopbar();
  renderBottomNav();
  const view = document.getElementById("view");
  const project = current();
  if (!project) {
    view.innerHTML = `<div class="empty">${ico("📘")}<b>과목이 없습니다</b>
      <p class="small">새 과목을 만들어 주십시오.</p></div>`;
    return;
  }
  VIEWS[state.view](view, () => render(true));
  window.scrollTo({ top: keepScroll ? scrollY : 0 });
}

document.addEventListener("examnote:header", () => {
  renderSidebar();
  renderTopbar();
});

async function boot() {
  try {
    const data = await getState();
    state.projects = data.projects;
    state.settings = data.settings;
    document.documentElement.dataset.theme = data.settings.theme || "light";
    if (!state.projects.length) {
      const project = newProject("");
      state.projects = [project];
      setCurrent(project.id);
      await saveNow();
    } else if (!current()) {
      setCurrent(state.projects[0].id);
    }
    render();
  } catch (error) {
    const needsPin = /비밀번호/.test(error.message);
    document.getElementById("view").innerHTML =
      `<div class="empty">${ico("⚠️")}<b>${needsPin ? "비밀번호를 넣어 주십시오" : "서버에 닿지 못했습니다"}</b>
       <p class="small">${esc(error.message)}</p>
       ${needsPin ? `<div class="row" style="justify-content:center;margin-top:14px">
         <input class="input" id="pin-input" inputmode="numeric" placeholder="컴퓨터 화면의 비밀번호"
           style="max-width:220px">
         <button class="btn" id="pin-go">열기</button></div>`
       : `<p class="small">컴퓨터에서 프로그램이 켜져 있는지 확인해 주십시오.</p>`}
      </div>`;
    document.getElementById("pin-go")?.addEventListener("click", () => {
      const pin = document.getElementById("pin-input").value.trim();
      if (!pin) return;
      localStorage.setItem("examnote-pin", pin);
      location.reload();
    });
    toast(error.message, true);
  }
}

if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "127.0.0.1" || location.hostname === "localhost")) {
  navigator.serviceWorker.register("/sw.js").catch(() => {});
}

boot();
