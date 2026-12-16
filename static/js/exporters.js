// 휴대폰 단독 실행용 내보내기.
import { summaryTitle } from "./utils.js";

const subject = (project) => project.meta?.subject || "시험노트";

export function summaryMarkdown(project) {
  const s = project.summary || {};
  const lines = [`# ${summaryTitle(project)}`, ""];
  if (s.strategy) lines.push("## 공략법", "", s.strategy, "");
  lines.push("## 개념별 정리", "");
  for (const c of s.concepts || []) {
    lines.push(`### ${c.name} (중요도 ${c.importance})`, "", c.definition || "", "");
    for (const core of c.core || []) lines.push(`- ${core}`);
    if (c.core?.length) lines.push("");
    for (const [label, key] of [["왜 중요한가", "why"], ["강조 근거", "emphasis_evidence"],
      ["헷갈리는 지점", "trap"], ["출제 형태", "likely_form"], ["한 줄 암기", "memory_line"],
      ["확인 질문", "self_check"], ["출처", "source"]]) {
      if (c[key]) lines.push(`- **${label}**: ${c[key]}`);
    }
    lines.push("");
  }
  for (const t of s.tables || []) {
    lines.push(`## ${t.title}`, "");
    if (t.headers?.length) {
      lines.push(`| ${t.headers.join(" | ")} |`, `|${"---|".repeat(t.headers.length)}`);
      for (const row of t.rows || []) lines.push(`| ${row.join(" | ")} |`);
      lines.push("");
    }
  }
  for (const e of s.essay_outlines || []) {
    lines.push(`## 서술형 뼈대: ${e.topic}`, "", `- 주장: ${e.thesis}`);
    for (const p of e.points || []) lines.push(`- 근거: ${p}`);
    lines.push(`- 마무리: ${e.conclusion}`, "");
  }
  if (s.confusing_points?.length) {
    lines.push("## 헷갈리는 포인트", "");
    for (const item of s.confusing_points) {
      lines.push(`### ${item.title}`, "", item.detail || "", "");
      if (item.tip) lines.push(`- **구분 요령**: ${item.tip}`, "");
    }
  }
  if (s.checklist?.length) {
    lines.push("## 시험 전날 확인", "", ...s.checklist.map((i) => `- [ ] ${i}`), "");
  }
  return lines.join("\n");
}

export function questionsMarkdown(project, withAnswers = true) {
  const lines = [`# ${subject(project)} 문제은행`, ""];
  (project.questions || []).forEach((q, i) => {
    lines.push(`## ${i + 1}. [${q.concept} · ${q.type} · ${q.difficulty}]`, "", q.question, "");
    (q.choices || []).forEach((choice, j) => lines.push(`${j + 1}) ${choice}`));
    if (q.choices?.length) lines.push("");
    if (withAnswers) {
      lines.push(`**정답**: ${q.answer}`, "", `**해설**: ${q.explanation}`, "",
        `**출처**: ${q.source}`, "");
    }
  });
  return lines.join("\n");
}

const csvCell = (value) => `"${String(value ?? "").replaceAll('"', '""')}"`;
const escHtml = (value) => String(value ?? "").replaceAll("&", "&amp;")
  .replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const richHtml = (value) => escHtml(value).replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");

export function ankiCsv(project) {
  const rows = [];
  for (const c of project.summary?.concepts || []) {
    rows.push([escHtml(c.name),
      escHtml(c.definition) + (c.memory_line ? `<br>${escHtml(c.memory_line)}` : ""),
      subject(project)]);
    if (c.self_check) rows.push([escHtml(c.self_check), escHtml(c.definition), subject(project)]);
  }
  for (const q of project.questions || []) {
    if (["단답", "빈칸", "참거짓"].includes(q.type)) {
      rows.push([escHtml(q.question), escHtml(q.answer), subject(project)]);
    }
  }
  return rows.map((row) => row.map(csvCell).join(",")).join("\n");
}

export function printableHtml(project) {
  const s = project.summary || {};
  const parts = [`<h1>${escHtml(summaryTitle(project))}</h1>`];
  if (project.meta?.exam_date) parts.push(`<p class="meta">시험일 ${escHtml(project.meta.exam_date)}</p>`);
  if (s.strategy) parts.push(`<h2>공략법</h2><p>${richHtml(s.strategy)}</p>`);
  parts.push("<h2>개념별 정리</h2>");
  for (const c of s.concepts || []) {
    parts.push(`<section class="concept"><h3>${escHtml(c.name)}`
      + `${c.emphasis_evidence ? " ★" : ""} <span class="imp">중요도 ${escHtml(c.importance || "")}</span></h3>`);
    if (c.definition) parts.push(`<p>${richHtml(c.definition)}</p>`);
    if (c.core?.length) {
      parts.push(`<ul>${c.core.map((item) => `<li>${richHtml(item)}</li>`).join("")}</ul>`);
    }
    for (const [label, key] of [["왜 중요한가", "why"], ["강조 근거", "emphasis_evidence"],
      ["헷갈리는 지점", "trap"], ["출제 형태", "likely_form"], ["한 줄 암기", "memory_line"],
      ["확인 질문", "self_check"], ["출처", "source"]]) {
      if (c[key]) parts.push(`<p class="kv"><b>${label}</b> ${richHtml(c[key])}</p>`);
    }
    parts.push("</section>");
  }
  for (const t of s.tables || []) {
    parts.push(`<h2>${escHtml(t.title)}</h2>`);
    if (t.headers?.length) {
      parts.push("<table><tr>" + t.headers.map((h) => `<th>${richHtml(h)}</th>`).join("") + "</tr>"
        + (t.rows || []).map((row) =>
          "<tr>" + row.map((cell) => `<td>${richHtml(cell)}</td>`).join("") + "</tr>").join("")
        + "</table>");
    }
  }
  for (const e of s.essay_outlines || []) {
    parts.push(`<h2>서술형 답안 틀: ${escHtml(e.topic)}</h2>`,
      `<p class="kv"><b>주장</b> ${richHtml(e.thesis)}</p>`,
      ...(e.points || []).map((point) => `<p class="kv"><b>근거</b> ${richHtml(point)}</p>`),
      `<p class="kv"><b>마무리</b> ${richHtml(e.conclusion)}</p>`);
  }
  if (s.confusing_points?.length) {
    parts.push("<h2>헷갈리는 포인트</h2>");
    for (const item of s.confusing_points) {
      parts.push(`<section class="concept"><h3>${escHtml(item.title)}</h3>`);
      if (item.detail) parts.push(`<p>${richHtml(item.detail)}</p>`);
      if (item.tip) parts.push(`<p class="kv"><b>구분 요령</b> ${richHtml(item.tip)}</p>`);
      parts.push("</section>");
    }
  }
  if (s.checklist?.length) {
    parts.push("<h2>시험 전날 확인</h2>",
      ...s.checklist.map((item) => `<p class="kv">☐ ${richHtml(item)}</p>`));
  }
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escHtml(summaryTitle(project))}</title>
<style>
body{font-family:"Pretendard Variable",Pretendard,sans-serif;max-width:760px;margin:32px auto;
padding:0 20px;line-height:1.7;color:#1B2738}
h1{font-size:24px}h2{font-size:18px;margin:28px 0 8px;color:#0B6CF2}
h3{font-size:16px;margin:0 0 6px}.imp{font-size:12px;color:#5B6B82}
.meta{color:#5B6B82}.kv{margin:2px 0;color:#5B6B82}.kv b{color:#1B2738}
ul{margin:4px 0 4px 18px}.concept{border:1px solid #DCE4EF;border-left:4px solid #0B6CF2;
border-radius:10px;padding:12px 14px;margin:10px 0;break-inside:avoid}
table{border-collapse:collapse;width:100%;margin:12px 0}
th,td{border:1px solid #DCE4EF;padding:8px 10px;text-align:left;vertical-align:top}
th{background:#EEF5FE;color:#0958C7}
@media print{body{margin:0;max-width:none}@page{margin:14mm}}
</style></head><body>${parts.join("\n")}</body></html>`;
}

// 정리본 PDF 받기. 인쇄용 화면을 열고 인쇄 대화상자에서 PDF로 저장하게 한다.
// 새 창이 막히면 숨은 iframe으로 같은 일을 한다. 폰 단독 모드에서도 된다.
export function printSummary(project) {
  if (!project.summary) throw new Error("정리본이 먼저 있어야 합니다.");
  const html = printableHtml(project);
  const blob = new Blob([html], { type: "text/html;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const win = window.open(url, "_blank");
  if (win) {
    win.addEventListener("load", () => {
      setTimeout(() => { try { win.print(); } catch { /* 직접 인쇄 */ } }, 300);
    });
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    return;
  }
  const frame = document.createElement("iframe");
  frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0";
  frame.srcdoc = html;
  frame.onload = () => {
    setTimeout(() => {
      try { frame.contentWindow.focus(); frame.contentWindow.print(); }
      catch { /* 인쇄가 막힌 환경 */ }
      setTimeout(() => { frame.remove(); URL.revokeObjectURL(url); }, 60000);
    }, 300);
  };
  document.body.appendChild(frame);
}

export const EXPORTERS = {
  summary_md: [summaryMarkdown, "text/markdown", "정리본.md"],
  questions_md: [questionsMarkdown, "text/markdown", "문제은행.md"],
  anki_csv: [ankiCsv, "text/csv", "anki.csv"],
  print_html: [printableHtml, "text/html", "정리본.html"],
};
