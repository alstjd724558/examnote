// 문제은행 화면. 열면 목록은 접힌 채 바로 첫 문제부터 푼다.
// 목록을 펼치면 주제(개념)별로 골라 풀 수 있고, 전체 풀기로 돌아올 수 있다.
// 모바일에서는 펼친 목록이 위쪽 가로 칩으로 바뀐다.
import { runAiWithToast } from "../ai.js";
import { current, saveSoon, state } from "../state.js";
import { bindSeg, emptyState, field, loading, segControl } from "../ui.js";
import { defaultQtype, esc, ico, normalizeAnswer, toast } from "../utils.js";
import { emphasisNote } from "../prompts.js";

const makeOptions = { count: 10, difficulty: "보통", qtype: "혼합형" };
const quiz = { projectId: "", index: 0, wrongOnly: false, difficulty: "전체",
  listOpen: false, topic: "" };

export function renderQuestions(root, rerender) {
  const project = current();
  if (quiz.projectId !== project.id) {
    quiz.projectId = project.id;
    quiz.index = 0;
    quiz.wrongOnly = false;
    quiz.difficulty = "전체";
    quiz.listOpen = false;
    quiz.topic = "";
    // 문제예시에 적힌 유형(논술형 등)을 기본 유형으로 둔다.
    makeOptions.qtype = defaultQtype(emphasisNote(project.meta));
  }
  const attempts = project.attempts || {};
  const answered = project.questions.filter(
    (q) => attempts[q.id] && typeof attempts[q.id].correct === "boolean");
  const correct = answered.filter((q) => attempts[q.id].correct).length;
  const weakConcepts = [...new Set(
    answered.filter((q) => !attempts[q.id].correct).map((q) => q.concept))];

  let pool = [...project.questions];
  if (quiz.difficulty !== "전체") {
    const filtered = pool.filter((q) => q.difficulty === quiz.difficulty);
    if (filtered.length) pool = filtered;
  }
  const topics = [...new Map(pool.map((q) => [q.concept,
    pool.filter((item) => item.concept === q.concept).length])).entries()];
  if (quiz.topic && !topics.some(([name]) => name === quiz.topic)) quiz.topic = "";
  if (quiz.topic) pool = pool.filter((q) => q.concept === quiz.topic);
  if (quiz.wrongOnly) {
    pool = pool.filter((q) => attempts[q.id] && !attempts[q.id].correct);
  }
  if (quiz.index >= pool.length) quiz.index = Math.max(0, pool.length - 1);
  const currentQ = pool[quiz.index] || null;

  root.innerHTML = `
  <div class="stack">
    <section class="card">
      <h2>${ico("❓")} 문제 만들기</h2>
      <p class="muted small">난이도, 유형, 개수를 고르고 만드십시오.${project.questions.length
        ? " 이미 만든 문제는 아래에서 바로 풀 수 있습니다." : ""}</p>
      <div class="stack">
        ${field("난이도", segControl("difficulty", makeOptions.difficulty,
          ["쉬움", "보통", "어려움", "교수 스타일"]))}
        ${field("유형", segControl("qtype", makeOptions.qtype,
          ["혼합형", "개념 문제", "서술형", "논술형", "단답형"]))}
        <div class="grid-2">
          ${field("개수", `<select class="input" id="q-count">
            ${[5, 10, 20, 30].map((n) =>
              `<option value="${n}" ${n === makeOptions.count ? "selected" : ""}>${n}개</option>`).join("")}
          </select>`)}
        </div>
        <div id="q-status"></div>
        <div class="row">
          <button type="button" class="btn" id="q-make" style="flex:1;min-width:180px">문제 만들기</button>
          ${project.questions.length
            ? `<button type="button" class="btn soft" id="q-start">바로 풀기</button>` : ""}
          ${state.settings.has_key ? "" :
            `<button type="button" class="btn ghost" id="q-demo">샘플 문제</button>`}
        </div>
      </div>
    </section>

    ${project.questions.length ? `
    <div class="row">
      <span class="chip solid">문제 ${project.questions.length}개</span>
      <span class="chip">맞힌 비율 ${answered.length ? Math.round(correct / answered.length * 100) : 0}% (${correct}/${answered.length})</span>
      <span class="spacer"></span>
      <button type="button" class="btn small ${quiz.wrongOnly ? "" : "ghost"}" id="q-wrong-only">
        틀린 문제만</button>
      <button type="button" class="btn small ghost" id="q-shuffle">섞기</button>
    </div>
    ${weakConcepts.length ? `<section class="card">
      <h2>${ico("⚠️")} 틀린 개념 모아보기</h2>
      <div class="row">${weakConcepts.map((name) =>
        `<button type="button" class="chip-btn" data-weak="${esc(name)}">${esc(name)}</button>`).join("")}
      </div>
      <p class="muted small" style="margin-top:8px">개념을 누르면 그 개념 문제로 갑니다.</p>
    </section>` : ""}
    ${field("풀 난이도", segControl("quiz-difficulty", quiz.difficulty,
      ["전체", "쉬움", "보통", "어려움", "교수 스타일"]))}

    <div class="row">
      <button type="button" class="btn small ${quiz.listOpen ? "" : "ghost"}"
        id="q-list-toggle" aria-expanded="${quiz.listOpen}">
        ${quiz.listOpen ? "목록 접기" : "주제별로 풀기"}</button>
      ${quiz.topic ? `<span class="chip solid">${esc(quiz.topic)}만 푸는 중</span>` : ""}
    </div>
    <div class="quiz-split ${quiz.listOpen ? "" : "list-closed"}">
      ${quiz.listOpen ? `<aside class="quiz-list" aria-label="주제와 문제 목록">
        ${topicHtml(topics, topics.reduce((sum, [, n]) => sum + n, 0))}
        ${listHtml(pool, attempts, currentQ)}
      </aside>` : ""}
      <div class="quiz-main">
        ${currentQ ? quizCard(project, currentQ, quiz.index, pool.length)
          : emptyState("❓", "풀 문제가 없습니다",
              quiz.wrongOnly ? "틀린 문제가 없습니다. 잘하고 있습니다."
                : quiz.topic ? "이 주제에는 풀 문제가 없습니다. 목록에서 전체 풀기를 골라 주십시오."
                : "위에서 문제를 만들어 주십시오.")}
      </div>
    </div>`
    : emptyState("❓", "아직 문제가 없습니다",
        "자료를 올리면 정리본과 함께 문제가 만들어집니다. 위에서 바로 만들 수도 있습니다.")}
  </div>`;

  bindSeg(root, "difficulty", (value) => { makeOptions.difficulty = value; });
  bindSeg(root, "qtype", (value) => { makeOptions.qtype = value; });
  bindSeg(root, "quiz-difficulty", (value) => {
    quiz.difficulty = value; quiz.index = 0; rerender();
  });
  root.querySelector("#q-count").addEventListener("change", (e) => {
    makeOptions.count = Number(e.target.value);
  });
  const make = async (demo) => {
    const buttons = root.querySelectorAll("#q-make, #q-demo");
    buttons.forEach((b) => { b.disabled = true; });
    const status = root.querySelector("#q-status");
    status.innerHTML = loading("문제를 만드는 중입니다.");
    const result = await runAiWithToast("questions", { ...makeOptions, demo },
      "문제를 만들었습니다.");
    status.innerHTML = "";
    buttons.forEach((b) => { b.disabled = false; });
    if (result) { quiz.index = 0; quiz.wrongOnly = false; quiz.topic = ""; rerender(); }
  };
  root.querySelector("#q-start")?.addEventListener("click", () => {
    root.querySelector(".quiz-main")?.scrollIntoView({ behavior: "smooth" });
  });
  root.querySelector("#q-make").addEventListener("click",
    () => make(!state.settings.has_key));
  root.querySelector("#q-demo")?.addEventListener("click", () => make(true));

  root.querySelector("#q-wrong-only")?.addEventListener("click", () => {
    quiz.wrongOnly = !quiz.wrongOnly;
    quiz.index = 0;
    rerender();
  });
  root.querySelector("#q-shuffle")?.addEventListener("click", () => {
    project.questions = [...project.questions].sort(() => Math.random() - 0.5);
    quiz.index = 0;
    saveSoon();
    rerender();
  });
  root.querySelector("#q-list-toggle")?.addEventListener("click", () => {
    quiz.listOpen = !quiz.listOpen;
    rerender();
  });
  root.querySelectorAll("[data-topic]").forEach((button) => {
    button.addEventListener("click", () => {
      quiz.topic = button.dataset.topic;
      quiz.index = 0;
      quiz.listOpen = false;
      rerender();
    });
  });
  root.querySelectorAll("[data-weak]").forEach((button) => {
    button.addEventListener("click", () => {
      quiz.topic = button.dataset.weak;
      quiz.wrongOnly = false;
      const topicPool = project.questions.filter(
        (q) => q.concept === quiz.topic
          && (quiz.difficulty === "전체" || q.difficulty === quiz.difficulty));
      const idx = topicPool.findIndex(
        (q) => attempts[q.id] && !attempts[q.id].correct);
      quiz.index = idx >= 0 ? idx : 0;
      rerender();
    });
  });
  root.querySelectorAll("[data-goto]").forEach((button) => {
    button.addEventListener("click", () => {
      quiz.index = Number(button.dataset.goto);
      rerender();
    });
  });

  if (currentQ) bindQuiz(root, project, currentQ, pool.length, rerender);
}

function topicHtml(topics, total) {
  const item = (value, label, count) => `<button type="button"
    data-topic="${esc(value)}"
    class="quiz-item quiz-topic ${quiz.topic === value ? "on" : ""}">
    <span>${esc(label)}</span><em>${count}개</em></button>`;
  return `<div class="quiz-group">
    <div class="quiz-group-name">주제별로 풀기</div>
    <div class="quiz-items">
      ${item("", "전체 풀기", total)}
      ${topics.map(([name, count]) => item(name, name, count)).join("")}
    </div>
  </div>`;
}

function listHtml(pool, attempts, currentQ) {
  if (!pool.length) return `<p class="muted small">목록이 비었습니다.</p>`;
  const groups = new Map();
  pool.forEach((q, i) => {
    if (!groups.has(q.concept)) groups.set(q.concept, []);
    groups.get(q.concept).push([q, i]);
  });
  return [...groups.entries()].map(([concept, items]) => `
    <div class="quiz-group">
      <div class="quiz-group-name">${esc(concept)}</div>
      <div class="quiz-items">
        ${items.map(([q, i]) => {
          const attempt = attempts[q.id];
          const mark = attempt?.correct === true ? "✓"
            : attempt?.correct === false ? "✕" : "";
          return `<button type="button" data-goto="${i}"
            class="quiz-item ${currentQ?.id === q.id ? "on" : ""} ${mark === "✕" ? "wrong" : ""}">
            <span>${i + 1}번 · ${esc(q.type)}</span><em>${mark}</em></button>`;
        }).join("")}
      </div>
    </div>`).join("");
}

function quizCard(project, q, index, total) {
  const attempt = project.attempts[q.id] || {};
  const choices = (q.choices || []).map((choice, i) => {
    const num = String(i + 1);
    let cls = "choice";
    if (attempt.chosen === num) cls += attempt.correct ? " right" : " wrong";
    else if (attempt.chosen && q.answer === num) cls += " right";
    return `<button type="button" class="${cls}" data-choice="${num}">
      ${"①②③④⑤"[i] || `${num}.`} ${esc(choice)}</button>`;
  }).join("");
  const isChoice = (q.choices || []).length > 0;
  const isEssay = q.type === "서술형" || q.type === "논술형";
  const isArgument = q.type === "논술형";
  const grade = attempt.grade;

  return `<article class="q-card">
    <div class="row">
      <span class="chip">${esc(q.concept)}</span>
      <span class="chip gray">${esc(q.type)} · ${esc(q.difficulty)}</span>
      ${attempt.correct === true ? `<span class="chip solid">맞힘</span>` : ""}
      ${attempt.correct === false ? `<span class="chip danger">틀림</span>` : ""}
      <span class="spacer"></span>
      <b>${index + 1}/${total}</b>
    </div>
    <div class="bar" style="margin-top:10px"><i style="width:${Math.round((index + 1) / total * 100)}%"></i></div>
    <p class="q-text">${esc(q.question)}</p>

    ${isChoice ? choices : isEssay ? `
      <textarea class="input" id="essay-input" rows="${isArgument ? 12 : 6}"
        placeholder="${isArgument
          ? "주장과 근거를 여러 문단으로 적어 보십시오. 서론-본론-결론 흐름이면 좋습니다."
          : "답을 적어 보십시오. 핵심 개념과 근거를 함께 쓰면 좋습니다."}">${esc(attempt.chosen || "")}</textarea>
      <div class="row" style="margin-top:10px">
        <button type="button" class="btn" id="essay-grade" style="flex:1;min-width:160px">
          AI 채점 받기</button>
      </div>
      <div id="grade-status"></div>
      ${grade ? gradeHtml(grade) : ""}`
    : q.type === "참거짓" ? `
      <div class="grid-2">
        <button type="button" class="choice" data-tf="참">참</button>
        <button type="button" class="choice" data-tf="거짓">거짓</button>
      </div>`
    : `
      <div class="row">
        <input class="input" id="answer-input" placeholder="답을 적어 보십시오"
          value="${esc(attempt.chosen || "")}" style="flex:1;min-width:180px">
        <button type="button" class="btn soft" id="answer-check">채점</button>
      </div>`}

    ${attempt.revealed && !isEssay ? `<div class="explain">
      <p><b>${attempt.correct ? "정답입니다." : "아쉽습니다."}</b>
        정답은 ${esc(isChoice ? `${q.answer}번` : q.answer)}입니다.</p>
      <p style="margin-top:5px"><b>해설</b> ${esc(q.explanation)}</p>
      ${q.source ? `<p class="muted small" style="margin-top:5px">출처 ${esc(q.source)}</p>` : ""}
    </div>` : ""}
    ${attempt.revealed && isEssay && !grade ? `<div class="explain">
      <p><b>모범 답안</b> ${esc(q.answer)}</p>
      <p style="margin-top:5px"><b>채점 기준</b> ${esc(q.explanation)}</p>
    </div>` : ""}

    <div class="row" style="margin-top:14px">
      <button type="button" class="btn small ghost" id="q-prev" ${index === 0 ? "disabled" : ""}>이전 문제</button>
      ${attempt.revealed ? "" :
        `<button type="button" class="btn small ghost" id="q-reveal">정답 보기</button>`}
      <span class="spacer"></span>
      <button type="button" class="btn small" id="q-next" ${index >= total - 1 ? "disabled" : ""}>다음 문제</button>
    </div>
  </article>`;
}

function gradeHtml(grade) {
  const list = (title, items) => (items || []).length
    ? `<p style="margin-top:8px"><b>${title}</b></p>
       ${items.map((item) => `<p class="kv">· ${esc(item)}</p>`).join("")}` : "";
  return `<div class="explain">
    <p><b>${grade.score}점</b>${grade.comment ? ` — ${esc(grade.comment)}` : ""}</p>
    ${list("맞은 부분", grade.correct_points)}
    ${list("빠진 부분", grade.missing_points)}
    ${grade.model_answer ? `<p style="margin-top:8px"><b>모범 답안</b></p>
      <p>${esc(grade.model_answer)}</p>` : ""}
  </div>`;
}

function bindQuiz(root, project, q, total, rerender) {
  const setAttempt = (changes) => {
    project.attempts = project.attempts || {};
    project.attempts[q.id] = { ...(project.attempts[q.id] || {}), ...changes };
    saveSoon();
    rerender();
  };
  root.querySelectorAll("[data-choice]").forEach((button) => {
    button.addEventListener("click", () => {
      const num = button.dataset.choice;
      setAttempt({ chosen: num, correct: q.answer === num, revealed: true });
    });
  });
  root.querySelectorAll("[data-tf]").forEach((button) => {
    button.addEventListener("click", () => {
      setAttempt({ chosen: button.dataset.tf,
                   correct: q.answer === button.dataset.tf, revealed: true });
    });
  });
  root.querySelector("#answer-check")?.addEventListener("click", () => {
    const value = root.querySelector("#answer-input").value;
    setAttempt({ chosen: value,
                 correct: normalizeAnswer(value) === normalizeAnswer(q.answer),
                 revealed: true });
  });
  root.querySelector("#essay-grade")?.addEventListener("click", async (event) => {
    const value = root.querySelector("#essay-input").value.trim();
    if (!value) { toast("답을 먼저 적어 주십시오.", true); return; }
    event.target.disabled = true;
    const status = root.querySelector("#grade-status");
    status.innerHTML = loading("AI가 채점하는 중입니다.");
    const result = await runAiWithToast("grade_essay",
      { question_id: q.id, answer_text: value, demo: !state.settings.has_key },
      "채점을 마쳤습니다.");
    status.innerHTML = "";
    event.target.disabled = false;
    if (result) rerender();
  });
  root.querySelector("#q-reveal")?.addEventListener("click", () => {
    setAttempt({ revealed: true });
  });
  root.querySelector("#q-prev")?.addEventListener("click", () => {
    quiz.index = Math.max(0, quiz.index - 1);
    rerender();
  });
  root.querySelector("#q-next")?.addEventListener("click", () => {
    quiz.index = Math.min(total - 1, quiz.index + 1);
    rerender();
  });
}
