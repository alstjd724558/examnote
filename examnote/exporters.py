"""정리본과 문제은행 내보내기. 마크다운, Anki CSV, 인쇄용 HTML."""
from __future__ import annotations

import csv
import html
import re
import io


def _subject(project: dict) -> str:
    return (project.get("meta", {}).get("subject") or "시험노트").strip()


def _summary_title(project: dict) -> str:
    """정리본 이름. 없으면 과목 이름 (예전 저장 데이터 호환)."""
    meta = project.get("meta", {})
    return (meta.get("summary_title") or "").strip() or _subject(project)


def summary_markdown(project: dict) -> str:
    summary = project.get("summary") or {}
    meta = project.get("meta", {})
    lines = [f"# {_summary_title(project)}", ""]
    if meta.get("exam_date"):
        lines += [f"- 시험일: {meta['exam_date']} {meta.get('exam_time', '')}".rstrip(), ""]
    if summary.get("strategy"):
        lines += ["## 공략법", "", summary["strategy"], ""]
    lines += ["## 개념별 정리", ""]
    for c in summary.get("concepts", []):
        lines += [f"### {c.get('name', '')} (중요도 {c.get('importance', '')})", ""]
        if c.get("definition"):
            lines += [c["definition"], ""]
        for core in c.get("core", []):
            lines.append(f"- {core}")
        if c.get("core"):
            lines.append("")
        for label, key in [("왜 중요한가", "why"), ("강조 근거", "emphasis_evidence"),
                           ("헷갈리는 지점", "trap"), ("출제 형태", "likely_form"),
                           ("한 줄 암기", "memory_line"), ("확인 질문", "self_check"),
                           ("출처", "source")]:
            if c.get(key):
                lines.append(f"- **{label}**: {c[key]}")
        lines.append("")
    for table in summary.get("tables", []):
        lines += [f"## {table.get('title', '비교표')}", ""]
        headers = table.get("headers", [])
        if headers:
            lines.append("| " + " | ".join(headers) + " |")
            lines.append("|" + "---|" * len(headers))
            for row in table.get("rows", []):
                lines.append("| " + " | ".join(str(x) for x in row) + " |")
            lines.append("")
    for essay in summary.get("essay_outlines", []):
        lines += [f"## 서술형 뼈대: {essay.get('topic', '')}", "",
                  f"- 주장: {essay.get('thesis', '')}"]
        lines += [f"- 근거: {p}" for p in essay.get("points", [])]
        lines += [f"- 마무리: {essay.get('conclusion', '')}", ""]
    if summary.get("confusing_points"):
        lines += ["## 헷갈리는 포인트", ""]
        for item in summary["confusing_points"]:
            lines += [f"### {item.get('title', '')}", ""]
            if item.get("detail"):
                lines += [item["detail"], ""]
            if item.get("tip"):
                lines += [f"- **구분 요령**: {item['tip']}", ""]
    if summary.get("checklist"):
        lines += ["## 시험 전날 확인", ""]
        lines += [f"- [ ] {item}" for item in summary["checklist"]]
        lines.append("")
    return "\n".join(lines)


def questions_markdown(project: dict, with_answers: bool = True) -> str:
    lines = [f"# {_subject(project)} 문제은행", ""]
    for i, q in enumerate(project.get("questions", []), 1):
        lines += [f"## {i}. [{q.get('concept', '')} · {q.get('type', '')} · {q.get('difficulty', '')}]",
                  "", q.get("question", ""), ""]
        for j, choice in enumerate(q.get("choices", []), 1):
            lines.append(f"{j}) {choice}")
        if q.get("choices"):
            lines.append("")
        if with_answers:
            lines += [f"**정답**: {q.get('answer', '')}", "",
                      f"**해설**: {q.get('explanation', '')}", "",
                      f"**출처**: {q.get('source', '')}", ""]
    return "\n".join(lines)


def anki_csv(project: dict) -> str:
    """Anki 가져오기용 CSV. 앞면=개념/질문, 뒷면=정의/답."""
    out = io.StringIO()
    writer = csv.writer(out)
    summary = project.get("summary") or {}
    for c in summary.get("concepts", []):
        back = html.escape(c.get("definition", ""))
        if c.get("memory_line"):
            back += f"<br>{html.escape(c['memory_line'])}"
        writer.writerow([html.escape(c.get("name", "")), back, _subject(project)])
        if c.get("self_check"):
            writer.writerow([html.escape(c["self_check"]),
                             html.escape(c.get("definition", "")), _subject(project)])
    for q in project.get("questions", []):
        if q.get("type") in ("단답", "빈칸", "참거짓"):
            writer.writerow([html.escape(q.get("question", "")),
                             html.escape(q.get("answer", "")), _subject(project)])
    return out.getvalue()


def _rich(text: str) -> str:
    return re.sub(r"\*\*([^*]+)\*\*", r"<strong>\1</strong>", html.escape(text))


def printable_html(project: dict) -> str:
    md = summary_markdown(project)
    body = []
    lines = md.splitlines()
    i = 0
    while i < len(lines):
        line = lines[i]
        if line.startswith("|") and i + 1 < len(lines) and set(lines[i + 1]) <= set("|- "):
            headers = [c.strip() for c in line.strip("|").split("|")]
            rows = []
            i += 2
            while i < len(lines) and lines[i].startswith("|"):
                rows.append([c.strip() for c in lines[i].strip("|").split("|")])
                i += 1
            body.append("<table><tr>" + "".join(
                f"<th>{_rich(h)}</th>" for h in headers) + "</tr>" + "".join(
                "<tr>" + "".join(f"<td>{_rich(c)}</td>" for c in row) + "</tr>"
                for row in rows) + "</table>")
            continue
        if line.startswith("# "):
            body.append(f"<h1>{_rich(line[2:])}</h1>")
        elif line.startswith("## "):
            body.append(f"<h2>{_rich(line[3:])}</h2>")
        elif line.startswith("### "):
            body.append(f"<h3>{_rich(line[4:])}</h3>")
        elif line.startswith("- "):
            body.append(f"<p class='li'>· {_rich(line[2:])}</p>")
        elif line.strip():
            body.append(f"<p>{_rich(line)}</p>")
        i += 1
    return (
        "<!doctype html><html lang='ko'><head><meta charset='utf-8'>"
        f"<title>{html.escape(_summary_title(project))}</title>"
        "<style>body{font-family:'Pretendard Variable',Pretendard,sans-serif;"
        "max-width:760px;margin:32px auto;padding:0 20px;line-height:1.7;color:#1B2738}"
        "h1{font-size:24px}h2{font-size:18px;margin-top:28px;color:#0B6CF2}"
        "h3{font-size:16px;margin-top:20px}.li{margin:2px 0 2px 14px}"
        "table{border-collapse:collapse;width:100%;margin:12px 0}"
        "th,td{border:1px solid #DCE4EF;padding:8px 10px;text-align:left}"
        "th{background:#EEF5FE;color:#0958C7}"
        "@media print{body{margin:0}}</style></head><body>"
        + "\n".join(body) + "</body></html>"
    )


EXPORTERS = {
    "summary_md": (summary_markdown, "text/markdown; charset=utf-8", "정리본.md"),
    "questions_md": (questions_markdown, "text/markdown; charset=utf-8", "문제은행.md"),
    "anki_csv": (anki_csv, "text/csv; charset=utf-8", "anki.csv"),
    "print_html": (printable_html, "text/html; charset=utf-8", "정리본.html"),
}
