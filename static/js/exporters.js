// 휴대폰 단독 실행용 내보내기.
const subject = (project) => project.meta?.subject || "시험노트";

export function summaryMarkdown(project) {
  const s = project.summary || {};
  const lines = [`# ${subject(project)} 정리본`, ""];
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
  const md = summaryMarkdown(project);
  const body = md.split("\n").map((line) => {
    if (line.startsWith("# ")) return `<h1>${escHtml(line.slice(2))}</h1>`;
    if (line.startsWith("## ")) return `<h2>${escHtml(line.slice(3))}</h2>`;
    if (line.startsWith("### ")) return `<h3>${escHtml(line.slice(4))}</h3>`;
    if (line.startsWith("- ")) return `<p>· ${escHtml(line.slice(2))}</p>`;
    return line.trim() ? `<p>${escHtml(line)}</p>` : "";
  }).join("\n");
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8">
<title>${escHtml(subject(project))} 정리본</title>
<style>body{font-family:Pretendard,sans-serif;max-width:760px;margin:32px auto;padding:0 20px;line-height:1.7;color:#1B2738}
h2{color:#0B6CF2}</style></head><body>${body}</body></html>`;
}

export const EXPORTERS = {
  summary_md: [summaryMarkdown, "text/markdown", "정리본.md"],
  questions_md: [questionsMarkdown, "text/markdown", "문제은행.md"],
  anki_csv: [ankiCsv, "text/csv", "anki.csv"],
  print_html: [printableHtml, "text/html", "정리본.html"],
};
