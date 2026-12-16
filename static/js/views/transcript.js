// 녹음 전사 화면.
import { runAiWithToast } from "../ai.js";
import { current, saveSoon, state } from "../state.js";
import { emptyState, field, loading } from "../ui.js";
import { esc, fmtBytes, ico, toast } from "../utils.js";

export function renderTranscript(root, rerender) {
  const project = current();
  const audios = project.files.filter((f) => f.kind === "audio");
  const selectedId = audios[audios.length - 1]?.id;
  const transcript = (selectedId && project.transcripts?.[selectedId])
    || project.transcript;

  root.innerHTML = `
  <div class="stack">
    <section class="card">
      <h2>${ico("🎙️")} 강의 녹음 전사</h2>
      ${audios.length ? `
        ${field("녹음 고르기", `<select class="input" id="audio-select">
          ${audios.map((f) => `<option value="${esc(f.id)}">${esc(f.name)} (${fmtBytes(f.size)})</option>`).join("")}
        </select>`)}
        <div id="t-status" style="margin-top:10px"></div>
        <div class="row" style="margin-top:12px">
          <button class="btn" id="t-make" style="flex:1;min-width:180px">전사하고 강조 구간 뽑기</button>
          <button class="btn ghost" id="t-demo">샘플로 보기</button>
        </div>`
      : `<p class="muted">녹음 파일이 없습니다. 자료 넣기에서 올리거나 바로 녹음해 주십시오.</p>
         <button class="btn soft" id="go-materials" style="margin-top:12px">자료 넣기로 가기</button>`}
    </section>
    ${transcript ? transcriptBody(transcript) : ""}
  </div>`;

  root.querySelector("#go-materials")?.addEventListener("click", () => {
    state.view = "materials"; rerender();
  });
  const make = async (demo) => {
    const buttons = [root.querySelector("#t-make"), root.querySelector("#t-demo")];
    buttons.forEach((b) => { if (b) b.disabled = true; });
    const select = root.querySelector("#audio-select");
    const status = root.querySelector("#t-status");
    status.innerHTML = loading("녹음을 듣고 전사하는 중입니다. 길면 몇 분 걸립니다.");
    const result = await runAiWithToast("transcribe",
      { file_id: select?.value, demo }, "전사를 마쳤습니다.");
    status.innerHTML = "";
    buttons.forEach((b) => { if (b) b.disabled = false; });
    if (result) rerender();
  };
  root.querySelector("#t-make")?.addEventListener("click", () => make(false));
  root.querySelector("#t-demo")?.addEventListener("click", () => make(true));

  root.querySelector("#t-copy")?.addEventListener("click", async () => {
    const text = (transcript.segments || [])
      .map((s) => `[${s.time}] ${s.text}`).join("\n");
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const area = document.createElement("textarea");
        area.value = text; document.body.appendChild(area);
        area.select(); document.execCommand("copy"); area.remove();
      }
      toast("전사를 복사했습니다.");
    } catch { toast("복사하지 못했습니다.", true); }
  });
  root.querySelector("#t-to-emphasis")?.addEventListener("click", () => {
    const points = (transcript.emphasis_points || []).join("\n");
    if (!points) return;
    project.meta.emphasis = [project.meta.emphasis, points].filter(Boolean).join("\n");
    saveSoon();
    toast("강조 포인트에 넣었습니다. 정리본을 다시 만들면 반영됩니다.");
  });
}

function transcriptBody(transcript) {
  return `
  <section class="card">
    <h2>${ico("📝")} 강의 요약</h2>
    <p>${esc(transcript.summary || "")}</p>
    ${(transcript.emphasis_points || []).length ? `
      <h3 style="margin:16px 0 8px">강조 포인트</h3>
      ${transcript.emphasis_points.map((point) => `<p class="kv">· ${esc(point)}</p>`).join("")}
      <div class="row" style="margin-top:14px">
        <button class="btn small soft" id="t-to-emphasis">강조 포인트에 넣기</button>
        <button class="btn small ghost" id="t-copy">전사 복사</button>
      </div>` : ""}
  </section>
  <div class="stack">
    ${(transcript.segments || []).map((segment) => `
      <div class="seg-line ${segment.emphasis ? "emphasis" : ""}">
        <span class="time">${esc(segment.time)}</span>
        <div>
          <p>${esc(segment.text)}</p>
          ${segment.emphasis ? `<span class="chip solid" style="margin-top:5px">강조${segment.note ? ` · ${esc(segment.note)}` : ""}</span>` : ""}
        </div>
      </div>`).join("")}
  </div>`;
}
