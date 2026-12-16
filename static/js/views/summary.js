// 정리본 화면. 세 가지 보기(전체 정리본 / 개념별로 / 헷갈리는 포인트)를
// 상단 버튼으로 바꾸고, 프롬프트로 다시 구성하고, PDF로 받는다.
import { runAiWithToast } from "../ai.js";
import { printSummary } from "../exporters.js";
import { current, saveSoon, state } from "../state.js";
import { bindSeg, emptyState, importanceChip, loading, segControl } from "../ui.js";
import { esc, ico, rich, summaryTitle, toast } from "../utils.js";

const QUICK = [
  ["개념별로", "개념별로 더 자세히 나눠줘. 개념마다 정의와 핵심, 한 줄 암기를 넣어줘."],
  ["표로 비교", "헷갈리는 개념들을 표로 비교해줘."],
  ["서술형 답안 틀", "서술형으로 나올 법한 주제마다 답안 틀(주장, 근거, 마무리)을 만들어줘."],
  ["시험 전날 체크", "시험 전날 확인할 체크리스트를 만들어줘."],
];
const VIEWS = ["전체 정리본", "개념별로", "헷갈리는 포인트"];
const viewState = { projectId: "", view: "전체 정리본" };

export function renderSummary(root, rerender) {
  const project = current();
  if (viewState.projectId !== project.id) {
    viewState.projectId = project.id;
    viewState.view = "전체 정리본";
  }
  const summary = project.summary;
  if (!summary) {
    root.innerHTML = emptyState("📝", "아직 정리본이 없습니다",
      "자료 화면에서 수업 자료를 올리면 정리본과 문제가 바로 만들어집니다.");
    return;
  }
  const concepts = summary.concepts || [];
  const masteredCount = concepts.filter((c) => project.mastered?.[c.name]).length;
  const view = viewState.view;

  root.innerHTML = `
  <div class="stack">
    ${state.building?.questions
      ? `<section class="card">${loading("문제 만드는 중입니다. 정리본부터 보십시오.")}</section>` : ""}
    <section class="card">
      <h2 style="margin-bottom:12px">${esc(summaryTitle(project))}</h2>
      ${segControl("summary-view", view, VIEWS)}
      <div class="row" style="margin-top:14px">
        <span class="chip solid">개념 ${concepts.length}개</span>
        <span class="chip">외운 개념 ${masteredCount}개</span>
        <span class="spacer"></span>
        ${project.summary_prev
          ? `<button type="button" class="btn small ghost" id="undo-reshape">되돌리기</button>` : ""}
        <button type="button" class="btn small" id="pdf-btn">${ico("📄")} PDF로 받기</button>
      </div>
      <div class="chips" style="margin-top:14px">
        ${QUICK.map(([label, instruction]) =>
          `<button type="button" class="chip-btn" data-quick="${esc(instruction)}">${esc(label)}</button>`).join("")}
      </div>
      <div class="prompt-row">
        <input class="input" id="reshape-input" placeholder="예: 백석만 개념별로 더 자세히 나눠줘">
        <button type="button" class="btn" id="reshape-btn">보내기</button>
      </div>
      <div id="reshape-status"></div>
    </section>

    ${view === "전체 정리본" ? fullView(project, summary) : ""}
    ${view === "개념별로" ? conceptsView(project, summary) : ""}
    ${view === "헷갈리는 포인트" ? confusingView(summary) : ""}
  </div>`;

  bindSeg(root, "summary-view", (value) => { viewState.view = value; rerender(); });

  const reshape = async (instruction) => {
    const text = String(instruction || "").trim();
    if (!text) { toast("어떻게 다시 구성할지 적어 주십시오.", true); return; }
    const status = root.querySelector("#reshape-status");
    const buttons = root.querySelectorAll("[data-quick], #reshape-btn, #make-confusing");
    buttons.forEach((b) => { b.disabled = true; });
    status.innerHTML = loading("정리본을 다시 구성하는 중입니다.");
    const result = await runAiWithToast("reshape",
      { instruction: text, demo: !state.settings.has_key },
      "정리본을 다시 구성했습니다.");
    status.innerHTML = "";
    buttons.forEach((b) => { b.disabled = false; });
    if (result) rerender();
  };
  root.querySelectorAll("[data-quick]").forEach((button) => {
    button.addEventListener("click", () => reshape(button.dataset.quick));
  });
  root.querySelector("#reshape-btn").addEventListener("click", () =>
    reshape(root.querySelector("#reshape-input").value));
  root.querySelector("#reshape-input").addEventListener("keydown", (event) => {
    if (event.key === "Enter") reshape(event.target.value);
  });
  root.querySelector("#make-confusing")?.addEventListener("click", () =>
    reshape("자주 틀리는 구분, 함정, 비슷한 개념의 차이를 헷갈리는 포인트로 모아줘."));
  root.querySelector("#pdf-btn").addEventListener("click", () => {
    try { printSummary(project); }
    catch (error) { toast(error.message, true); }
  });
  root.querySelector("#undo-reshape")?.addEventListener("click", () => {
    const prev = project.summary_prev;
    project.summary_prev = project.summary;
    project.summary = prev;
    saveSoon();
    toast("이전 정리본으로 되돌렸습니다.");
    rerender();
  });
  root.querySelectorAll("[data-mastered]").forEach((button) => {
    button.addEventListener("click", () => {
      const name = button.dataset.mastered;
      project.mastered = project.mastered || {};
      project.mastered[name] = !project.mastered[name];
      saveSoon();
      rerender();
    });
  });
}

function fullView(project, summary) {
  const concepts = summary.concepts || [];
  const masteredCount = concepts.filter((c) => project.mastered?.[c.name]).length;
  return `
    ${summary.strategy ? `<section class="card">
      <h2>${ico("🎯")} 공략법</h2>
      <p>${rich(summary.strategy)}</p>
      <div class="bar" style="margin-top:12px"><i style="width:${concepts.length ? Math.round(masteredCount / concepts.length * 100) : 0}%"></i></div>
    </section>` : ""}
    ${concepts.map((c, i) => conceptCard(project, c, i)).join("")}
    ${tablesHtml(summary)}
    ${essaysHtml(summary)}
    ${confusingHtml(summary)}
    ${checklistHtml(summary)}`;
}

function conceptsView(project, summary) {
  const concepts = summary.concepts || [];
  if (!concepts.length) {
    return emptyState("🧩", "개념이 없습니다", "자료 화면에서 정리본을 다시 만들어 주십시오.");
  }
  return `
    <nav class="concept-index" aria-label="개념 모아보기">
      ${concepts.map((c, i) =>
        `<a href="#concept-${i}" class="chip-btn">${esc(c.name)}</a>`).join("")}
    </nav>
    ${concepts.map((c, i) => conceptCard(project, c, i)).join("")}`;
}

function confusingView(summary) {
  const points = summary.confusing_points;
  if (!points?.length) {
    return `<section class="card">
      <h2>${ico("⚠️")} 헷갈리는 포인트가 아직 없습니다</h2>
      <p class="muted" style="margin-bottom:12px">
        예전에 만든 정리본에는 이 보기가 없습니다. 자주 틀리는 구분과 함정을 모아 만들 수 있습니다.</p>
      <button type="button" class="btn" id="make-confusing">헷갈리는 포인트 만들기</button>
    </section>`;
  }
  return confusingHtml(summary);
}

function confusingHtml(summary) {
  const points = summary.confusing_points || [];
  if (!points.length) return "";
  return points.map((point) => `
    <article class="concept">
      <h3>${esc(point.title)}
        ${(point.concepts || []).map((name) => `<span class="chip">${esc(name)}</span>`).join("")}
      </h3>
      ${point.detail ? `<p class="def">${rich(point.detail)}</p>` : ""}
      ${point.tip ? `<p class="kv"><b>구분 요령</b> ${rich(point.tip)}</p>` : ""}
    </article>`).join("");
}

function tablesHtml(summary) {
  return (summary.tables || []).map((table) => `
    <section class="card">
      <h2>${ico("📊")} ${esc(table.title)}</h2>
      <div class="table-scroll"><table class="compare">
        <tr>${(table.headers || []).map((h) => `<th>${rich(h)}</th>`).join("")}</tr>
        ${(table.rows || []).map((row) =>
          `<tr>${row.map((cell) => `<td>${rich(cell)}</td>`).join("")}</tr>`).join("")}
      </table></div>
    </section>`).join("");
}

function essaysHtml(summary) {
  return (summary.essay_outlines || []).map((essay) => `
    <section class="card">
      <h2>${ico("✍️")} 서술형 답안 틀 · ${esc(essay.topic)}</h2>
      <p class="kv"><b>주장</b> ${rich(essay.thesis)}</p>
      ${(essay.points || []).map((point) => `<p class="kv"><b>근거</b> ${rich(point)}</p>`).join("")}
      <p class="kv"><b>마무리</b> ${rich(essay.conclusion)}</p>
    </section>`).join("");
}

function checklistHtml(summary) {
  if (!(summary.checklist || []).length) return "";
  return `<section class="card">
    <h2>${ico("✅")} 시험 전날 확인</h2>
    ${summary.checklist.map((item) => `<p class="kv">· ${rich(item)}</p>`).join("")}
  </section>`;
}

function conceptCard(project, c, index) {
  const done = Boolean(project.mastered?.[c.name]);
  const kv = (label, value) => value ? `<p class="kv"><b>${label}</b> ${rich(value)}</p>` : "";
  return `<article class="concept ${done ? "done" : ""}" id="concept-${index}">
    <h3>${esc(c.name)} ${importanceChip(c.importance)}
      ${c.emphasis_evidence ? `<span class="chip solid">강조</span>` : ""}
      <span class="spacer"></span>
      <button type="button" class="btn small ${done ? "" : "soft"}" data-mastered="${esc(c.name)}">
        ${done ? "외웠음 ✓" : "외웠으면 누르기"}</button>
    </h3>
    <p class="def">${rich(c.definition)}</p>
    ${(c.core || []).length ? `<ul>${c.core.map((item) => `<li>${rich(item)}</li>`).join("")}</ul>` : ""}
    ${kv("왜 중요한가", c.why)}
    ${kv("강조 근거", c.emphasis_evidence)}
    ${kv("헷갈리는 지점", c.trap)}
    ${kv("관련 개념", (c.related || []).join(", "))}
    ${kv("나올 법한 형태", c.likely_form)}
    ${kv("한 줄 암기", c.memory_line)}
    ${kv("확인 질문", c.self_check)}
    ${kv("출처", c.source)}
  </article>`;
}
