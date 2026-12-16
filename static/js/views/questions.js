// 문제은행 화면. 난이도 조절, 풀기, 오답만 다시 풀기.
import { downloadExport } from "../api.js";
import { runAiWithToast } from "../ai.js";
import { current, saveSoon } from "../state.js";
import { bindSeg, emptyState, field, loading, segControl } from "../ui.js";
import { esc, ico, normalizeAnswer, toast } from "../utils.js";

const options = { count: 10, difficulty: "보통", qtype: "혼합", focus: "", use_sources: false };
const viewState = { projectId: "", filter: "전체", order: null };

export function renderQuestions(root, rerender) {
  const project = current();
  if (viewState.projectId !== project.id) {
    viewState.projectId = project.id; viewState.filter = "전체"; viewState.order = null;
  }
  const filter = viewState.filter;
  const order = viewState.order;
  const attempts = project.attempts || {};
  // 정답 보기·즐겨찾기만 한 것은 푼 것으로 세지 않는다.
  const answered = project.questions.filter(
    (q) => attempts[q.id] && typeof attempts[q.id].correct === "boolean");
  const correct = answered.filter((q) => attempts[q.id].correct).length;
  const wrong = answered.length - correct;
  const weakConcepts = [...new Set(
    answered.filter((q) => !attempts[q.id].correct).map((q) => q.concept))];

  let list = order
    ? order.map((id) => project.questions.find((q) => q.id === id)).filter(Boolean)
    : [...project.questions];
  if (filter === "오답만") list = list.filter((q) => attempts[q.id] && !attempts[q.id].correct);
  if (filter === "즐겨찾기") list = list.filter((q) => attempts[q.id]?.bookmarked);
  if (filter === "안 푼 것") list = list.filter((q) => typeof attempts[q.id]?.correct !== "boolean");

  root.innerHTML = `
  <div class="stack">
    <section class="card">
      <h2>${ico("❓")} 문제 만들기</h2>
      <div class="stack">
        ${field("난이도", segControl("difficulty", options.difficulty, ["쉬움", "보통", "어려움", "교수 스타일"]))}
        ${field("유형", segControl("qtype", options.qtype, ["혼합", "객관식", "단답", "빈칸", "참거짓", "서술형"]))}
        <div class="grid-2">
          ${field("개수", `<select class="input" id="q-count">
            ${[5, 10, 15, 20, 30].map((n) =>
              `<option value="${n}" ${n === options.count ? "selected" : ""}>${n}개</option>`).join("")}
          </select>`)}
          ${field("집중할 개념 (선택)", `<input class="input" id="q-focus" value="${esc(options.focus)}" placeholder="예: 방언의 시적 기능">`)}
        </div>
        <label class="row small" style="gap:8px">
          <input type="checkbox" id="q-sources" ${options.use_sources ? "checked" : ""} style="width:19px;height:19px;accent-color:var(--blue-600)">
          원본 자료까지 다시 읽고 만들기 (느리고 비용이 더 듭니다)
        </label>
        <div id="q-status"></div>
        <div class="row">
          <button class="btn" id="q-make" style="flex:1;min-width:180px">문제 만들기</button>
          <button class="btn ghost" id="q-demo">샘플 문제</button>
        </div>
      </div>
    </section>

    <div class="grid-3">
      <div class="stat"><b>${project.questions.length}개</b><span>문제은행</span></div>
      <div class="stat"><b>${answered.length ? Math.round(correct / answered.length * 100) : 0}%</b><span>맞힌 비율 (${correct}/${answered.length})</span></div>
      <div class="stat"><b>${wrong}개</b><span>오답</span></div>
    </div>
    ${weakConcepts.length ? `<section class="card">
      <h2>${ico("⚠️")} 약한 개념</h2>
      <div class="row">${weakConcepts.map((name) => `<span class="chip danger">${esc(name)}</span>`).join("")}</div>
    </section>` : ""}

    <div class="row">
      <div class="seg" id="q-filter" style="flex:1;min-width:260px">
        ${["전체", "안 푼 것", "오답만", "즐겨찾기"].map((name) =>
          `<button type="button" data-value="${name}" class="${filter === name ? "on" : ""}">${name}</button>`).join("")}
      </div>
      <button class="btn small ghost" id="q-shuffle">섞기</button>
      <button class="btn small ghost" id="q-export">내보내기</button>
    </div>

    ${list.length ? list.map((q, i) => questionCard(project, q, i)).join("")
      : emptyState("❓", "보이는 문제가 없습니다", "위에서 문제를 만들거나 필터를 바꿔 보십시오.")}
  </div>`;

  bindSeg(root, "difficulty", (value) => { options.difficulty = value; });
  bindSeg(root, "qtype", (value) => { options.qtype = value; });
  root.querySelector("#q-count").addEventListener("change", (e) => { options.count = Number(e.target.value); });
  root.querySelector("#q-focus").addEventListener("input", (e) => { options.focus = e.target.value; });
  root.querySelector("#q-sources").addEventListener("change", (e) => { options.use_sources = e.target.checked; });

  const make = async (demo) => {
    const buttons = [root.querySelector("#q-make"), root.querySelector("#q-demo")];
    buttons.forEach((b) => { b.disabled = true; });
    const status = root.querySelector("#q-status");
    status.innerHTML = loading("문제를 만드는 중입니다.");
    const result = await runAiWithToast("questions", { ...options, demo },
      "문제를 만들었습니다.");
    status.innerHTML = "";
    buttons.forEach((b) => { b.disabled = false; });
    if (result) { viewState.order = null; viewState.filter = "전체"; rerender(); }
  };
  root.querySelector("#q-make").addEventListener("click", () => make(false));
  root.querySelector("#q-demo").addEventListener("click", () => make(true));

  root.querySelector("#q-filter").addEventListener("click", (event) => {
    const button = event.target.closest("button[data-value]");
    if (!button) return;
    viewState.filter = button.dataset.value;
    rerender();
  });
  root.querySelector("#q-shuffle").addEventListener("click", () => {
    viewState.order = project.questions.map((q) => q.id).sort(() => Math.random() - 0.5);
    rerender();
  });
  root.querySelector("#q-export").addEventListener("click", async () => {
    try { await downloadExport(project.id, "questions_md"); }
    catch (error) { toast(error.message, true); }
  });

  bindQuestionActions(root, project, rerender);
}

function questionCard(project, q, index) {
  const attempt = project.attempts[q.id] || {};
  const choices = (q.choices || []).map((choice, i) => {
    const num = String(i + 1);
    let cls = "choice";
    if (attempt.chosen === num) cls += attempt.correct ? " right" : " wrong";
    else if (attempt.chosen && q.answer === num) cls += " right";
    return `<button type="button" class="${cls}" data-choice="${esc(q.id)}:${num}">${num}) ${esc(choice)}</button>`;
  }).join("");
  const isChoice = (q.choices || []).length > 0;
  return `<article class="q-card">
    <div class="row">
      <span class="chip">${esc(q.concept)}</span>
      <span class="chip gray">${esc(q.type)} · ${esc(q.difficulty)}</span>
      ${attempt.correct === true ? `<span class="chip solid">맞힘</span>` : ""}
      ${attempt.correct === false ? `<span class="chip danger">틀림</span>` : ""}
      <span class="spacer"></span>
      <button type="button" class="icon-btn" data-bookmark="${esc(q.id)}" aria-label="즐겨찾기">
        ${ico(attempt.bookmarked ? "⭐" : "☆")}</button>
    </div>
    <p class="q-text">${index + 1}. ${esc(q.question)}</p>
    ${isChoice ? choices : `
      <div class="row">
        <input class="input" data-answer-input="${esc(q.id)}" placeholder="답을 적어 보십시오"
          value="${esc(attempt.chosen || "")}" style="flex:1;min-width:180px">
        <button type="button" class="btn soft" data-check="${esc(q.id)}">채점</button>
      </div>`}
    <div class="row" style="margin-top:10px">
      <button type="button" class="btn small ghost" data-reveal="${esc(q.id)}">
        ${attempt.revealed ? "정답 숨기기" : "정답과 해설 보기"}</button>
      ${q.type === "서술형" ? `
        <button type="button" class="btn small soft" data-self="${esc(q.id)}:1">스스로 맞힘</button>
        <button type="button" class="btn small ghost" data-self="${esc(q.id)}:0">스스로 틀림</button>` : ""}
    </div>
    ${attempt.revealed ? `<div class="explain">
      <p><b>정답</b> ${esc(q.answer)}</p>
      <p style="margin-top:5px"><b>해설</b> ${esc(q.explanation)}</p>
      ${q.source ? `<p class="muted small" style="margin-top:5px">출처 ${esc(q.source)}</p>` : ""}
    </div>` : ""}
  </article>`;
}

function bindQuestionActions(root, project, rerender) {
  const setAttempt = (id, changes) => {
    project.attempts[id] = { ...(project.attempts[id] || {}), ...changes };
    saveSoon();
    rerender();
  };
  root.querySelectorAll("[data-choice]").forEach((button) => {
    button.addEventListener("click", () => {
      const [id, num] = button.dataset.choice.split(":");
      const q = project.questions.find((item) => item.id === id);
      setAttempt(id, { chosen: num, correct: q.answer === num, revealed: true });
    });
  });
  root.querySelectorAll("[data-check]").forEach((button) => {
    button.addEventListener("click", () => {
      const id = button.dataset.check;
      const input = root.querySelector(`[data-answer-input="${id}"]`);
      const q = project.questions.find((item) => item.id === id);
      const correct = normalizeAnswer(input.value) === normalizeAnswer(q.answer);
      setAttempt(id, { chosen: input.value, correct, revealed: true });
    });
  });
  root.querySelectorAll("[data-reveal]").forEach((button) => {
    button.addEventListener("click", () => {
      const id = button.dataset.reveal;
      setAttempt(id, { revealed: !project.attempts[id]?.revealed });
    });
  });
  root.querySelectorAll("[data-bookmark]").forEach((button) => {
    button.addEventListener("click", () => {
      const id = button.dataset.bookmark;
      setAttempt(id, { bookmarked: !project.attempts[id]?.bookmarked });
    });
  });
  root.querySelectorAll("[data-self]").forEach((button) => {
    button.addEventListener("click", () => {
      const [id, value] = button.dataset.self.split(":");
      setAttempt(id, { correct: value === "1", revealed: true });
    });
  });
}
