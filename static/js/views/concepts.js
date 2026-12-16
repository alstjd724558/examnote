// 개념 정리 화면.
import { downloadExport } from "../api.js";
import { current, saveSoon, state } from "../state.js";
import { emptyState, importanceChip } from "../ui.js";
import { esc, ico, toast } from "../utils.js";

const viewState = { projectId: "", filter: "전체", query: "" };

export function renderConcepts(root, rerender) {
  const project = current();
  if (viewState.projectId !== project.id) {
    viewState.projectId = project.id; viewState.filter = "전체"; viewState.query = "";
  }
  const filter = viewState.filter;
  const query = viewState.query;
  const summary = project.summary;
  if (!summary) {
    root.innerHTML = emptyState("🧩", "아직 정리본이 없습니다",
      "자료 넣기에서 PDF와 강조 포인트를 넣고 정리본을 만들어 주십시오.");
    return;
  }
  const concepts = summary.concepts || [];
  const masteredCount = concepts.filter((c) => project.mastered[c.name]).length;
  const shown = concepts.filter((c) => {
    if (filter === "중요도 상" && c.importance !== "상") return false;
    if (filter === "못 외운 것" && project.mastered[c.name]) return false;
    if (query && !`${c.name} ${c.definition}`.includes(query)) return false;
    return true;
  });

  root.innerHTML = `
  <div class="stack">
    <section class="card">
      <h2>${ico("🎯")} 공략법</h2>
      <p>${esc(summary.strategy || "")}</p>
      <div class="row" style="margin-top:14px">
        <span class="chip solid">개념 ${concepts.length}개</span>
        <span class="chip">외운 개념 ${masteredCount}개</span>
        <span class="spacer"></span>
        <button class="btn small ghost" data-export="summary_md">마크다운</button>
        <button class="btn small ghost" data-export="print_html">인쇄용</button>
        <button class="btn small ghost" data-export="anki_csv">Anki 카드</button>
      </div>
      <div class="bar" style="margin-top:12px"><i style="width:${concepts.length ? Math.round(masteredCount / concepts.length * 100) : 0}%"></i></div>
    </section>

    <div class="row">
      <input class="input" id="concept-search" placeholder="개념 찾기" value="${esc(query)}" style="flex:1;min-width:180px">
      <div class="seg" id="concept-filter" style="flex:1;min-width:240px">
        ${["전체", "중요도 상", "못 외운 것"].map((name) =>
          `<button type="button" data-value="${name}" class="${filter === name ? "on" : ""}">${name}</button>`).join("")}
      </div>
    </div>

    ${shown.length ? shown.map((c) => conceptCard(project, c)).join("")
      : emptyState("🔍", "보이는 개념이 없습니다", "검색어나 필터를 바꿔 보십시오.")}

    ${(summary.tables || []).map((table) => `
      <section class="card">
        <h2>${ico("📊")} ${esc(table.title)}</h2>
        <div class="table-scroll"><table class="compare">
          <tr>${(table.headers || []).map((h) => `<th>${esc(h)}</th>`).join("")}</tr>
          ${(table.rows || []).map((row) =>
            `<tr>${row.map((cell) => `<td>${esc(cell)}</td>`).join("")}</tr>`).join("")}
        </table></div>
      </section>`).join("")}

    ${(summary.essay_outlines || []).map((essay) => `
      <section class="card">
        <h2>${ico("✍️")} 서술형 뼈대 · ${esc(essay.topic)}</h2>
        <p class="kv"><b>주장</b> ${esc(essay.thesis)}</p>
        ${(essay.points || []).map((point) => `<p class="kv"><b>근거</b> ${esc(point)}</p>`).join("")}
        <p class="kv"><b>마무리</b> ${esc(essay.conclusion)}</p>
      </section>`).join("")}

    ${(summary.checklist || []).length ? `
      <section class="card">
        <h2>${ico("✅")} 시험 전날 확인</h2>
        ${summary.checklist.map((item) => `<p class="kv">· ${esc(item)}</p>`).join("")}
      </section>` : ""}
  </div>`;

  root.querySelector("#concept-search").addEventListener("input", (event) => {
    viewState.query = event.target.value.trim();
    const pos = event.target.selectionStart;
    rerender();
    const input = root.querySelector("#concept-search");
    input.focus(); input.setSelectionRange(pos, pos);
  });
  root.querySelector("#concept-filter").addEventListener("click", (event) => {
    const button = event.target.closest("button[data-value]");
    if (!button) return;
    viewState.filter = button.dataset.value;
    rerender();
  });
  root.querySelectorAll("[data-mastered]").forEach((button) => {
    button.addEventListener("click", () => {
      const name = button.dataset.mastered;
      project.mastered[name] = !project.mastered[name];
      saveSoon();
      rerender();
    });
  });
  root.querySelectorAll("[data-export]").forEach((button) => {
    button.addEventListener("click", async () => {
      try { await downloadExport(project.id, button.dataset.export); }
      catch (error) { toast(error.message, true); }
    });
  });
}

function conceptCard(project, c) {
  const done = Boolean(project.mastered[c.name]);
  const kv = (label, value) => value ? `<p class="kv"><b>${label}</b> ${esc(value)}</p>` : "";
  return `<article class="concept ${done ? "done" : ""}">
    <h3>${esc(c.name)} ${importanceChip(c.importance)}
      ${c.emphasis_evidence ? `<span class="chip solid">강조</span>` : ""}
      <span class="spacer"></span>
      <button type="button" class="btn small ${done ? "" : "soft"}" data-mastered="${esc(c.name)}">
        ${done ? "외웠음 ✓" : "외웠으면 누르기"}</button>
    </h3>
    <p class="def">${esc(c.definition)}</p>
    ${(c.core || []).length ? `<ul>${c.core.map((item) => `<li>${esc(item)}</li>`).join("")}</ul>` : ""}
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
