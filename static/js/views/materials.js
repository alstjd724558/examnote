// 자료 넣기 화면. 시험 정보, 강조 포인트, PDF·녹음 업로드, 바로 녹음.
// 업로드하면 정리본·개념·문제가 한꺼번에 바로 만들어진다.
import { post, uploadFile } from "../api.js";
import { runAiWithToast } from "../ai.js";
import { current, saveNow, saveSoon, state } from "../state.js";
import { field, loading, selectInput, textArea, textInput } from "../ui.js";
import { esc, fmtBytes, ico, toast } from "../utils.js";

const CATEGORIES = ["강의자료", "교재", "기출", "과제", "녹음", "필기", "기타"];
const KIND_ICON = { pdf: "📄", audio: "🎙️", image: "🖼️", text: "📝" };

export function renderMaterials(root, rerender) {
  const project = current();
  const m = project.meta;
  root.innerHTML = `
  <div class="stack">
    <section class="card">
      <h2>${ico("🗓️")} 시험 정보</h2>
      <div class="grid-2">
        ${field("과목", textInput("subject", m.subject, "예: 현대한국시론"))}
        ${field("교수", textInput("professor", m.professor, "교수 이름"))}
        ${field("시험 종류", selectInput("exam_type", m.exam_type, ["중간고사", "기말고사", "퀴즈", "기타"]))}
        ${field("오픈북", selectInput("open_book", m.open_book, ["아님", "오픈북", "일부 허용"]))}
        ${field("시험일", textInput("exam_date", m.exam_date, "", "date"))}
        ${field("시험 시간", textInput("exam_time", m.exam_time, "예: 10:30", "time"))}
        ${field("범위", textInput("scope", m.scope, "예: 7주차부터 14주차까지"))}
        ${field("형식", textInput("format", m.format, "예: 서술형 3문항 + 단답 10문항"))}
        ${field("목표", textInput("target", m.target, "예: A0"))}
        ${field("하루 공부 시간", textInput("hours_per_day", m.hours_per_day, "예: 4시간"))}
      </div>
    </section>

    <section class="card">
      <h2>${ico("⭐")} 강조 포인트</h2>
      <div class="stack">
        ${field("교수가 강조한 것", textArea("emphasis", m.emphasis, "예: 백석의 방언 사용은 꼭 나온다고 함. 서술형은 작품 비교로 예고.", 3))}
        ${field("제외 범위", textArea("excluded", m.excluded, "예: 김기택 단원 전체는 안 나옴", 2))}
        <div class="grid-2">
          ${field("내 약점", textArea("weakness", m.weakness, "헷갈리는 개념", 2))}
          ${field("추가 메모", textArea("notes", m.notes, "그 밖에 알려 줄 것", 2))}
        </div>
      </div>
    </section>

    <section class="card">
      <h2>${ico("📥")} 자료 넣기</h2>
      <div class="grid-2">
        <button type="button" class="drop" id="drop-pdf">${ico("📄")}<b>수업 PDF 넣기</b><span>강의자료 · 교재 · 기출 · 필기 사진<br>여러 개 한 번에 됩니다</span></button>
        <button type="button" class="drop" id="drop-audio">${ico("🎙️")}<b>강의 녹음 넣기</b><span>mp3 · m4a · wav · webm<br>전사와 강조 구간을 뽑습니다</span></button>
      </div>
      <input type="file" id="file-pdf" hidden multiple accept=".pdf,.png,.jpg,.jpeg,.webp,.txt,.md">
      <input type="file" id="file-audio" hidden multiple accept="audio/*,.m4a,.mp3,.wav,.ogg,.webm">
      <div class="row" style="margin-top:12px">
        <button type="button" class="btn soft" id="record-btn">${ico("⏺️")} 지금 바로 녹음하기</button>
        <span class="small muted" id="record-status">휴대폰 마이크로 강의를 바로 녹음할 수 있습니다.</span>
      </div>
      <div id="upload-status"></div>
      <div class="stack" style="margin-top:14px" id="file-list">
        ${project.files.length ? project.files.map((f) => fileRow(project, f)).join("")
          : `<p class="muted small">아직 넣은 자료가 없습니다. PDF나 녹음을 넣어 주십시오.</p>`}
      </div>
    </section>

    <section class="card">
      <h2>${ico("✨")} 만들기</h2>
      <p class="muted small" style="margin-bottom:12px">
        ${state.settings.has_key
          ? "넣은 자료와 강조 포인트를 보고 정리본, 개념 모아보기, 퀴즈 문제를 한꺼번에 만듭니다. 자료를 처음 올리면 바로 만들어집니다."
          : "API 키가 아직 없습니다. 설정에서 키를 넣거나, 샘플로 화면부터 보십시오."}
      </p>
      <div id="make-status"></div>
      <div class="row">
        <button type="button" class="btn" id="make-all" style="flex:1;min-width:200px">
          ${project.summary ? "정리본·문제 다시 만들기" : "정리본·개념·문제 한꺼번에 만들기"}</button>
        <button type="button" class="btn ghost" id="make-demo">샘플로 보기</button>
      </div>
      ${project.summary ? `<p class="muted small" style="margin-top:10px">
        다시 만들면 지금 정리본과 문제, 풀이 기록이 새것으로 바뀝니다.</p>` : ""}
    </section>
  </div>`;

  root.querySelectorAll("[data-meta]").forEach((input) => {
    input.addEventListener("input", () => {
      project.meta[input.dataset.meta] = input.value;
      saveSoon();
      if (input.dataset.meta === "subject" || input.dataset.meta === "exam_date") {
        document.dispatchEvent(new CustomEvent("examnote:header"));
      }
    });
  });

  const wireDrop = (buttonId, inputId) => {
    const button = root.querySelector(`#${buttonId}`);
    const input = root.querySelector(`#${inputId}`);
    button.addEventListener("click", () => input.click());
    input.addEventListener("change", () => uploadMany(root, rerender, [...input.files]));
    ["dragover", "dragenter"].forEach((name) => button.addEventListener(name, (e) => {
      e.preventDefault(); button.classList.add("over");
    }));
    ["dragleave", "drop"].forEach((name) => button.addEventListener(name, (e) => {
      e.preventDefault(); button.classList.remove("over");
    }));
    button.addEventListener("drop", (e) => uploadMany(root, rerender, [...e.dataTransfer.files]));
  };
  wireDrop("drop-pdf", "file-pdf");
  wireDrop("drop-audio", "file-audio");

  root.querySelectorAll("[data-file-category]").forEach((select) => {
    select.addEventListener("change", () => {
      const file = project.files.find((f) => f.id === select.dataset.fileCategory);
      if (file) { file.category = select.value; saveSoon(); }
    });
  });
  root.querySelectorAll("[data-file-priority]").forEach((button) => {
    button.addEventListener("click", () => {
      const file = project.files.find((f) => f.id === button.dataset.filePriority);
      if (file) { file.priority = !file.priority; saveSoon(); rerender(); }
    });
  });
  root.querySelectorAll("[data-file-delete]").forEach((button) => {
    button.addEventListener("click", async () => {
      if (!confirm("이 자료를 지우겠습니까?")) return;
      try {
        await post("/api/file/delete", { project_id: project.id, file_id: button.dataset.fileDelete });
        project.files = project.files.filter((f) => f.id !== button.dataset.fileDelete);
        toast("지웠습니다.");
        rerender();
      } catch (error) { toast(error.message, true); }
    });
  });
  root.querySelectorAll("[data-transcribe]").forEach((button) => {
    button.addEventListener("click", async () => {
      button.disabled = true;
      button.textContent = "전사하는 중입니다…";
      const result = await runAiWithToast("transcribe",
        { file_id: button.dataset.transcribe, demo: !state.settings.has_key },
        "전사를 마쳤습니다.");
      if (result) rerender();
      else { button.disabled = false; button.textContent = "전사 보기"; }
    });
  });
  root.querySelectorAll("[data-to-emphasis]").forEach((button) => {
    button.addEventListener("click", () => {
      const transcript = project.transcripts?.[button.dataset.toEmphasis];
      const points = (transcript?.emphasis_points || []).join("\n");
      if (!points) return;
      project.meta.emphasis = [project.meta.emphasis, points].filter(Boolean).join("\n");
      saveSoon();
      toast("강조 포인트에 넣었습니다. 정리본을 다시 만들면 반영됩니다.");
      rerender();
    });
  });

  wireRecorder(root, rerender);

  const make = async (demo) => {
    if (project.summary && !demo
        && !confirm("지금 정리본과 문제, 풀이 기록이 새것으로 바뀝니다. 계속하겠습니까?")) return;
    const status = root.querySelector("#make-status");
    const buttons = root.querySelectorAll("#make-all, #make-demo");
    buttons.forEach((b) => { b.disabled = true; });
    status.innerHTML = loading("자료를 읽고 정리본과 문제를 만드는 중입니다. 자료가 많으면 몇 분 걸립니다.");
    const result = await runAiWithToast("build_all",
      { demo, difficulty: "보통", count: 10, qtype: "혼합형" },
      "정리본과 문제를 만들었습니다.");
    status.innerHTML = "";
    buttons.forEach((b) => { b.disabled = false; });
    if (result) { state.view = "summary"; rerender(); }
  };
  root.querySelector("#make-all").addEventListener("click",
    () => make(!state.settings.has_key));
  root.querySelector("#make-demo").addEventListener("click", () => make(true));
}

function fileRow(project, file) {
  const options = CATEGORIES.map((c) =>
    `<option value="${c}" ${c === file.category ? "selected" : ""}>${c}</option>`).join("");
  const transcript = file.kind === "audio"
    ? (project.transcripts?.[file.id] || null) : null;
  return `<div class="file-block">
  <div class="file-row">
    <div style="min-width:0">
      <div class="fname">${ico(KIND_ICON[file.kind] || "📄")} ${esc(file.name)}</div>
      <div class="fmeta">${fmtBytes(file.size)} · ${esc(file.kind)}</div>
    </div>
    <div class="row">
      ${file.kind === "audio" && !transcript
        ? `<button type="button" class="btn small soft" data-transcribe="${esc(file.id)}">전사 보기</button>` : ""}
      <select data-file-category="${esc(file.id)}" aria-label="자료 종류">${options}</select>
      <button type="button" class="btn small ${file.priority ? "" : "ghost"}" data-file-priority="${esc(file.id)}">
        ${file.priority ? "꼭 반영" : "반영"}</button>
      <button type="button" class="icon-btn" data-file-delete="${esc(file.id)}" aria-label="지우기">${ico("🗑️")}</button>
    </div>
  </div>
  ${transcript ? `<details class="transcript-fold">
    <summary>전사 펼쳐 보기${transcript.summary ? ` — ${esc(transcript.summary)}` : ""}</summary>
    ${(transcript.emphasis_points || []).length ? `
      <p class="kv"><b>강조 포인트</b></p>
      ${transcript.emphasis_points.map((point) => `<p class="kv">· ${esc(point)}</p>`).join("")}
      <button type="button" class="btn small soft" style="margin:8px 0"
        data-to-emphasis="${esc(file.id)}">강조 포인트에 넣기</button>` : ""}
    ${(transcript.segments || []).map((segment) => `
      <div class="seg-line ${segment.emphasis ? "emphasis" : ""}">
        <span class="time">${esc(segment.time)}</span>
        <div><p>${esc(segment.text)}</p>
        ${segment.emphasis ? `<span class="chip solid" style="margin-top:5px">강조${segment.note ? ` · ${esc(segment.note)}` : ""}</span>` : ""}
        </div>
      </div>`).join("")}
  </details>` : ""}
  </div>`;
}

async function uploadMany(root, rerender, files) {
  if (!files.length) return;
  const project = current();
  const status = root.querySelector("#upload-status");
  await saveNow();
  let done = 0;
  for (const file of files) {
    status.innerHTML = loading(`올리는 중입니다. (${done + 1}/${files.length}) ${file.name}`);
    try {
      const { file: meta } = await uploadFile(project.id, file);
      project.files.push(meta);
      done += 1;
    } catch (error) {
      toast(`${file.name}: ${error.message}`, true);
    }
  }
  status.innerHTML = "";
  if (!done) { rerender(); return; }
  toast(`자료 ${done}개를 넣었습니다.`);
  // 처음 올리면 정리본·개념·문제가 바로 나오게 한꺼번에 만든다.
  // 이미 정리본이 있으면 덮지 않고, 다시 만들기 버튼으로 맡긴다.
  if (!project.summary) {
    status.innerHTML = loading("정리본과 문제를 바로 만드는 중입니다. 자료가 많으면 몇 분 걸립니다.");
    const result = await runAiWithToast("build_all",
      { demo: !state.settings.has_key, difficulty: "보통", count: 10, qtype: "혼합형" },
      "정리본과 문제를 만들었습니다.");
    status.innerHTML = "";
    if (result) { state.view = "summary"; rerender(); return; }
  }
  rerender();
}

// 녹음 상태는 화면을 옮겨도 유지한다. 돌아오면 멈출 수 있다.
const recording = { recorder: null, chunks: [], stream: null, started: 0, timer: null };

function wireRecorder(root, rerender) {
  const button = root.querySelector("#record-btn");
  const status = root.querySelector("#record-status");
  const paint = () => {
    if (recording.recorder?.state === "recording") {
      const seconds = Math.floor((Date.now() - recording.started) / 1000);
      const mm = String(Math.floor(seconds / 60)).padStart(2, "0");
      const ss = String(seconds % 60).padStart(2, "0");
      button.innerHTML = `${ico("⏹️")} 녹음 멈추고 저장하기`;
      status.innerHTML = `<span class="recording">녹음 중 ${mm}:${ss}</span>`;
    }
  };
  paint();
  clearInterval(recording.timer);
  if (recording.recorder?.state === "recording") {
    recording.timer = setInterval(paint, 500);
  }
  button.addEventListener("click", async () => {
    if (recording.recorder?.state === "recording") {
      recording.recorder.stop();
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      toast("이 주소에서는 바로 녹음이 막혀 있을 수 있습니다. 휴대폰 녹음 앱으로 녹음한 파일을 올려 주십시오.", true);
      return;
    }
    try {
      recording.stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      recording.chunks = [];
      recording.recorder = new MediaRecorder(recording.stream);
      recording.recorder.addEventListener("dataavailable", (e) => {
        if (e.data.size) recording.chunks.push(e.data);
      });
      recording.recorder.addEventListener("stop", async () => {
        clearInterval(recording.timer);
        recording.stream?.getTracks().forEach((track) => track.stop());
        const mime = recording.recorder.mimeType || "audio/webm";
        const ext = mime.includes("mp4") || mime.includes("aac") ? "m4a"
          : mime.includes("ogg") ? "ogg" : "webm";
        const blob = new Blob(recording.chunks, { type: mime });
        recording.recorder = null;
        const stamp = new Date().toISOString().slice(0, 16).replace("T", "_").replace(":", "");
        const file = new File([blob], `강의녹음_${stamp}.${ext}`, { type: mime });
        const before = current().files.length;
        await uploadMany(root, rerender, [file]);
        if (current().files.length === before) {
          // 업로드가 실패해도 녹음을 잃지 않게 내려받을 길을 준다.
          const url = URL.createObjectURL(blob);
          status.innerHTML = `업로드에 실패했습니다. <a href="${url}" download="${file.name}">녹음 파일 내려받기</a>`;
        }
      });
      recording.recorder.start();
      recording.started = Date.now();
      paint();
      recording.timer = setInterval(paint, 500);
    } catch {
      toast("마이크를 쓸 수 없습니다. 브라우저 권한을 확인해 주십시오.", true);
    }
  });
}
