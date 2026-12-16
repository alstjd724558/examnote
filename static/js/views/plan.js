// 벼락치기 계획 화면.
import { runAiWithToast } from "../ai.js";
import { current, saveSoon } from "../state.js";
import { emptyState, loading } from "../ui.js";
import { ddayLabel, esc, ico, todayText } from "../utils.js";

export function renderPlan(root, rerender) {
  const project = current();
  const plan = project.plan;
  root.innerHTML = `
  <div class="stack">
    <section class="card">
      <h2>${ico("🔥")} 벼락치기 계획 ${project.meta.exam_date ? `<span class="chip solid">${ddayLabel(project.meta.exam_date)}</span>` : ""}</h2>
      <p class="muted small">시험일, 하루 공부 시간, 못 외운 개념, 오답 수를 보고 날짜별로 나눕니다.
      시험일과 공부 시간은 자료 넣기에서 적어 주십시오.</p>
      <div id="plan-status" style="margin-top:10px"></div>
      <div class="row" style="margin-top:12px">
        <button class="btn" id="plan-make" style="flex:1;min-width:180px">계획 짜기</button>
        <button class="btn ghost" id="plan-demo">샘플로 보기</button>
      </div>
    </section>
    ${plan ? planBody(project, plan)
      : emptyState("🔥", "아직 계획이 없습니다", "개념 정리를 먼저 만들면 더 정확하게 짭니다.")}
  </div>`;

  const make = async (demo) => {
    const buttons = [root.querySelector("#plan-make"), root.querySelector("#plan-demo")];
    buttons.forEach((b) => { b.disabled = true; });
    const status = root.querySelector("#plan-status");
    status.innerHTML = loading("계획을 짜는 중입니다.");
    const result = await runAiWithToast("plan", { today: todayText(), demo },
      "계획을 짰습니다.");
    status.innerHTML = "";
    buttons.forEach((b) => { b.disabled = false; });
    if (result) rerender();
  };
  root.querySelector("#plan-make").addEventListener("click", () => make(false));
  root.querySelector("#plan-demo").addEventListener("click", () => make(true));

  root.querySelectorAll("[data-plan-task]").forEach((checkbox) => {
    checkbox.addEventListener("change", () => {
      project.plan_done[checkbox.dataset.planTask] = checkbox.checked;
      saveSoon();
      rerender();
    });
  });
}

function planBody(project, plan) {
  const days = (plan.days || []).map((day, dayIndex) => `
    <section class="card">
      <h2>${esc(day.label || "")} ${day.date ? `<span class="chip">${esc(day.date)}</span>` : ""}</h2>
      ${day.goal ? `<p class="muted" style="margin-bottom:10px">${esc(day.goal)}</p>` : ""}
      <div class="stack" style="gap:9px">
        ${(day.tasks || []).map((task, taskIndex) => {
          const key = `${dayIndex}-${taskIndex}`;
          const done = Boolean(project.plan_done[key]);
          return `<label class="todo ${done ? "done" : ""}">
            <input type="checkbox" data-plan-task="${key}" ${done ? "checked" : ""}>
            <span class="todo-text">${esc(task)}</span>
          </label>`;
        }).join("")}
      </div>
    </section>`).join("");
  return `${days}
    ${(plan.last_day || []).length ? `<section class="card">
      <h2>${ico("🌅")} 시험 당일 아침</h2>
      ${plan.last_day.map((item) => `<p class="kv">· ${esc(item)}</p>`).join("")}
    </section>` : ""}
    ${(plan.warnings || []).length ? `<section class="card">
      <h2>${ico("⚠️")} 버릴 것과 지킬 것</h2>
      ${plan.warnings.map((item) => `<p class="kv">· ${esc(item)}</p>`).join("")}
    </section>` : ""}`;
}
