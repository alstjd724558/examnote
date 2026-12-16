// 앱 껍데기. A안 사이드바 + B안 넓은 화면, 모바일은 아래쪽 탭.
import { getState } from "./api.js";
import { current, newProject, saveNow, setCurrent, state } from "./state.js";
import { MENUS } from "./ui.js";
import { ddayLabel, esc, ico, toast } from "./utils.js";
import { renderMaterials } from "./views/materials.js";
import { renderQuestions } from "./views/questions.js";
import { renderSettings } from "./views/settings.js";
import { renderSummary } from "./views/summary.js";

const VIEWS = {
  materials: renderMaterials,
  summary: renderSummary,
  questions: renderQuestions,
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
      ${state.projects.length ? `<select class="input subject-select" id="subject-select" aria-label="과목 고르기">
        ${state.projects.map((p) =>
          `<option value="${esc(p.id)}" ${p.id === project?.id ? "selected" : ""}>${esc(p.meta.subject || "이름 없는 과목")}</option>`).join("")}
      </select>` : ""}
      <button type="button" class="icon-btn subject-select" id="new-subject-mobile" aria-label="새 과목">${ico("➕")}</button>
      ${dday ? `<div class="dday"><b>${dday}</b><span>남은 날</span></div>` : ""}
    </div>`;
  document.getElementById("subject-select")?.addEventListener("change", (event) => {
    setCurrent(event.target.value); render();
  });
  document.getElementById("new-subject-mobile").addEventListener("click", addSubject);
}

function renderBottomNav() {
  document.getElementById("bottom-nav").innerHTML =
    MENUS.map((menu) => `
      <button type="button" class="${state.view === menu.id ? "on" : ""}" data-view="${menu.id}">
        ${ico(menu.icon)}<span>${menu.label}</span>
      </button>`).join("");
  document.querySelectorAll("#bottom-nav [data-view]").forEach((button) => {
    button.addEventListener("click", () => { state.view = button.dataset.view; render(); });
  });
}

async function createSubject(subject) {
  const project = newProject(subject);
  state.projects.unshift(project);
  setCurrent(project.id);
  state.view = "materials";
  await saveNow();
  render();
}

async function addSubject() {
  const subject = prompt("과목 이름을 적어 주십시오.", "");
  if (subject === null) return;
  if (!subject.trim()) { toast("과목 이름을 적어 주십시오.", true); return; }
  await createSubject(subject.trim());
}

// 과목이 하나도 없으면 이 화면이 첫 화면이다. 이름 없는 과목을 만들지 않는다.
function renderAddSubject(view) {
  view.innerHTML = `
  <div class="stack">
    <section class="card">
      <h2>${ico("📘")} 과목 추가</h2>
      <p class="muted small" style="margin-bottom:12px">
        먼저 과목을 추가해 주십시오. 수업 자료를 올리면 정리본과 문제가 바로 만들어집니다.</p>
      <div class="row">
        <input class="input" id="new-subject-name" placeholder="예: 현대한국시론"
          style="flex:1;min-width:200px" autocomplete="off">
        <button type="button" class="btn" id="add-subject-btn">과목 추가</button>
      </div>
    </section>
  </div>`;
  const input = view.querySelector("#new-subject-name");
  const add = async () => {
    const subject = input.value.trim();
    if (!subject) { toast("과목 이름을 적어 주십시오.", true); input.focus(); return; }
    await createSubject(subject);
  };
  view.querySelector("#add-subject-btn").addEventListener("click", add);
  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter") add();
  });
  input.focus();
}

function render(keepScroll = false) {
  const scrollY = window.scrollY;
  renderSidebar();
  renderTopbar();
  renderBottomNav();
  const view = document.getElementById("view");
  const project = current();
  if (!project && state.view !== "settings") {
    renderAddSubject(view);
    return;
  }
  if (!VIEWS[state.view]) state.view = "materials";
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
    if (state.projects.length && !current()) {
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
  navigator.serviceWorker.register("sw.js").catch(() => {});
}

boot();
