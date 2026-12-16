// 휴대폰 단독 실행 백엔드. 서버 없이 이 기기 안에 저장하고 Gemini를 직접 부른다.
// 컴퓨터 서버판과 같은 모양의 응답을 돌려줘서 화면 코드는 그대로 쓴다.
import { demoResult } from "./demo.js";
import { EXPORTERS } from "./exporters.js";
import { SCHEMAS, promptFor } from "./prompts.js";
import { summaryTitle } from "./utils.js";

const PROJECTS_KEY = "examnote-projects";
const SETTINGS_KEY = "examnote-settings";
const DEFAULT_MODEL = "gemini-3.8-flash";
const LITE_MODEL = "gemini-3.5-flash-lite";
const INLINE_LIMIT = 18 * 1024 * 1024;
const FILES_API_LIMIT = 2 * 1024 * 1024; // 이보다 크면 Files API에 한 번 올리고 재사용
const FILE_URI_TTL = 40 * 3600 * 1000;
const partCache = new Map(); // 같은 세션에서 같은 파일을 다시 인코딩·업로드하지 않는다

const load = (key, fallback) => {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
};
const save = (key, value) => localStorage.setItem(key, JSON.stringify(value));
const projects = () => load(PROJECTS_KEY, {});
const settings = () => load(SETTINGS_KEY, { api_key: "", model: DEFAULT_MODEL, theme: "light" });
const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(8)),
  (b) => b.toString(16).padStart(2, "0")).join("");

function publicSettings() {
  const s = settings();
  return {
    has_key: Boolean(s.api_key), key_source: s.api_key ? "settings" : "",
    key_tail: s.api_key ? s.api_key.slice(-4) : "",
    model: s.model || DEFAULT_MODEL, theme: s.theme || "light",
    models: [DEFAULT_MODEL, LITE_MODEL],
  };
}

// ---- 파일 저장 (IndexedDB) ----
function openDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("examnote-files", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("files");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
async function idb(mode, run) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("files", mode);
    const request = run(tx.objectStore("files"));
    tx.oncomplete = () => resolve(request?.result);
    tx.onerror = () => reject(tx.error);
  });
}
const putFile = (id, blob) => idb("readwrite", (store) => store.put(blob, id));
const getFile = (id) => idb("readonly", (store) => store.get(id));
const deleteFileBlob = (id) => { partCache.delete(id); return idb("readwrite", (store) => store.delete(id)); };

// ---- 기본 동작 ----
export function localState() {
  return {
    projects: Object.values(projects())
      .sort((a, b) => (b.updated_at || 0) - (a.updated_at || 0)),
    settings: publicSettings(),
    needs_pin: false,
    standalone: true,
  };
}

function upsert(project) {
  if (!project || !/^[A-Za-z0-9_-]{6,64}$/.test(project.id || "")) {
    throw new Error("프로젝트 형식이 올바르지 않습니다.");
  }
  const all = projects();
  const existing = all[project.id];
  if (existing) {
    // 파일은 합집합으로 합친다. 예전에는 저장소에 없는 파일 항목을 버려서
    // 방금 올린 PDF가 저장에서 사라졌고, 정리본이 강조 글만 보고 만들어졌다.
    const gone = new Set([...(existing.deleted_files || []),
                          ...(project.deleted_files || [])]);
    project.deleted_files = [...gone];
    const byId = new Map();
    for (const f of existing.files || []) byId.set(f.id, f);
    for (const f of project.files || []) {
      const keep = byId.get(f.id);
      byId.set(f.id, keep
        ? { ...keep, category: f.category ?? keep.category,
            priority: f.priority ?? keep.priority,
            gemini_uri: f.gemini_uri || keep.gemini_uri,
            gemini_uploaded_at: f.gemini_uploaded_at || keep.gemini_uploaded_at }
        : f);
    }
    project.files = [...byId.values()].filter((f) => !gone.has(f.id));
    const known = new Set((project.questions || []).map((q) => q.id));
    for (const q of existing.questions || []) {
      if (!known.has(q.id)) project.questions.push(q);
    }
    for (const key of ["attempts", "mastered", "plan_done", "transcripts"]) {
      project[key] = { ...(existing[key] || {}), ...(project[key] || {}) };
    }
  }
  project.updated_at = Math.floor(Date.now() / 1000);
  all[project.id] = project;
  save(PROJECTS_KEY, all);
  return project;
}

const AUDIO = [".mp3", ".m4a", ".wav", ".ogg", ".webm", ".aac", ".flac", ".mp4"];
const IMAGE = [".png", ".jpg", ".jpeg", ".webp"];
function kindFor(name) {
  const ext = name.slice(name.lastIndexOf(".")).toLowerCase();
  if (ext === ".pdf") return "pdf";
  if (AUDIO.includes(ext)) return "audio";
  if (IMAGE.includes(ext)) return "image";
  if ([".txt", ".md", ".csv"].includes(ext)) return "text";
  return "other";
}
function mimeFor(name, kind) {
  const ext = name.slice(name.lastIndexOf(".")).toLowerCase();
  return { ".pdf": "application/pdf", ".m4a": "audio/mp4", ".mp4": "audio/mp4",
    ".mp3": "audio/mpeg", ".wav": "audio/wav", ".ogg": "audio/ogg",
    ".webm": "audio/webm", ".aac": "audio/aac", ".flac": "audio/flac",
    ".txt": "text/plain", ".md": "text/plain" }[ext]
    || (kind === "image" ? `image/${ext.slice(1).replace("jpg", "jpeg")}` : "application/octet-stream");
}

export async function localUpload(projectId, file) {
  const all = projects();
  const project = all[projectId];
  if (!project) throw new Error("과목을 먼저 만들어 주십시오.");
  const kind = kindFor(file.name);
  if (kind === "other") {
    throw new Error("PDF, 녹음(mp3·m4a·wav 등), 사진, txt·md 파일만 넣을 수 있습니다.");
  }
  if (!file.size) throw new Error("빈 파일입니다.");
  const meta = {
    id: newId(), name: file.name, kind,
    category: kind === "audio" ? "녹음" : "강의자료",
    mime: mimeFor(file.name, kind), size: file.size,
    priority: kind === "pdf" || kind === "audio",
    uploaded_at: Math.floor(Date.now() / 1000),
  };
  await putFile(meta.id, file);
  project.files = [...(project.files || []), meta];
  upsert(project);
  return { file: meta };
}

// ---- Gemini 직접 호출 ----
async function blobToBase64(blob) {
  const buffer = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  for (let i = 0; i < buffer.length; i += 32768) {
    binary += String.fromCharCode(...buffer.subarray(i, i + 32768));
  }
  return btoa(binary);
}

async function uploadToFilesApi(meta, blob) {
  const s = settings();
  const start = await fetch(
    "https://generativelanguage.googleapis.com/upload/v1beta/files",
    { method: "POST",
      headers: { "x-goog-api-key": s.api_key, "Content-Type": "application/json",
        "X-Goog-Upload-Protocol": "resumable", "X-Goog-Upload-Command": "start",
        "X-Goog-Upload-Header-Content-Length": String(blob.size),
        "X-Goog-Upload-Header-Content-Type": meta.mime },
      body: JSON.stringify({ file: { display_name: meta.name } }) });
  const uploadUrl = start.headers.get("x-goog-upload-url");
  if (!start.ok || !uploadUrl) throw new Error("파일 업로드 주소를 받지 못했습니다.");
  const done = await fetch(uploadUrl,
    { method: "POST",
      headers: { "Content-Type": meta.mime, "X-Goog-Upload-Offset": "0",
        "X-Goog-Upload-Command": "upload, finalize" },
      body: blob });
  if (!done.ok) throw new Error("파일 업로드에 실패했습니다.");
  let info = (await done.json()).file || {};
  for (let i = 0; i < 30 && info.state === "PROCESSING"; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 2000));
    const check = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/${info.name}`,
      { headers: { "x-goog-api-key": s.api_key } });
    if (check.ok) info = await check.json();
  }
  if (!info.uri) throw new Error("파일 업로드 결과를 받지 못했습니다.");
  return info.uri;
}

function rememberFileUri(meta, uri) {
  meta.gemini_uri = uri;
  meta.gemini_uploaded_at = Date.now();
  const all = projects();
  for (const project of Object.values(all)) {
    const file = (project.files || []).find((f) => f.id === meta.id);
    if (file) {
      file.gemini_uri = uri;
      file.gemini_uploaded_at = meta.gemini_uploaded_at;
      save(PROJECTS_KEY, all);
      return;
    }
  }
}

async function filePart(meta) {
  const cached = partCache.get(meta.id);
  if (cached) return cached;
  const promise = (async () => {
    const blob = await getFile(meta.id);
    if (!blob) throw new Error(`자료 파일을 찾지 못했습니다: ${meta.name}. 다시 올려 주십시오.`);
    if (meta.kind === "text") {
      return { text: `[자료: ${meta.name}]\n${(await blob.text()).slice(0, 200000)}` };
    }
    if (meta.gemini_uri && Date.now() - (meta.gemini_uploaded_at || 0) < FILE_URI_TTL) {
      return { file_data: { mime_type: meta.mime, file_uri: meta.gemini_uri } };
    }
    if (blob.size > FILES_API_LIMIT) {
      try {
        const uri = await uploadToFilesApi(meta, blob);
        rememberFileUri(meta, uri);
        return { file_data: { mime_type: meta.mime, file_uri: uri } };
      } catch (error) {
        if (blob.size > INLINE_LIMIT) {
          throw new Error(`${meta.name} 업로드에 실패했습니다. 나눠서 올려 주십시오.`);
        }
        // 업로드가 막히면 인라인으로 보낸다. 느리지만 동작은 한다.
      }
    }
    if (blob.size > INLINE_LIMIT) {
      throw new Error(`${meta.name} 파일이 큽니다. 나눠서 올려 주십시오.`);
    }
    return { inline_data: { mime_type: meta.mime, data: await blobToBase64(blob) } };
  })();
  partCache.set(meta.id, promise);
  promise.catch(() => partCache.delete(meta.id));
  return promise;
}

function parseJson(text) {
  let cleaned = (text || "").trim();
  if (cleaned.startsWith("```")) {
    cleaned = cleaned.replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
  }
  const start = cleaned.indexOf("{"), end = cleaned.lastIndexOf("}");
  if (start >= 0 && end > start) cleaned = cleaned.slice(start, end + 1);
  try {
    return JSON.parse(cleaned);
  } catch {
    throw new Error("AI 응답을 읽지 못했습니다. 다시 시도해 주십시오.");
  }
}

async function callGemini(parts, schema, temperature, thinking = "") {
  const s = settings();
  if (!s.api_key) throw new Error("Gemini API 키가 없습니다. 설정에서 넣어 주십시오.");
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{1,80}$/.test(s.model || "")) {
    throw new Error("모델 이름이 올바르지 않습니다. 설정에서 확인해 주십시오.");
  }
  const levels = thinking && /^(gemini-3|gemini-4)/.test(s.model || "")
    ? [thinking, ""] : [""];
  const attempts = levels.map((level) => [true, level]).concat([[false, ""]]);
  for (const [useSchema, level] of attempts) {
    const config = { temperature, response_mime_type: "application/json" };
    if (level) config.thinkingConfig = { thinkingLevel: level };
    if (useSchema) config.response_schema = schema;
    let response;
    try {
      response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${s.model}:generateContent`,
        { method: "POST",
          headers: { "Content-Type": "application/json", "x-goog-api-key": s.api_key },
          body: JSON.stringify({ contents: [{ parts }], generationConfig: config }) });
    } catch {
      throw new Error("인터넷 연결을 확인해 주십시오.");
    }
    if (!response.ok) {
      const detail = (await response.text()).slice(0, 300);
      if (response.status === 400 && !detail.includes("API key") && (level || useSchema)) continue;
      if (response.status === 429) throw new Error("사용량이 많아 잠시 막혔습니다. 조금 뒤에 다시 시도해 주십시오.");
      if (response.status === 404) throw new Error("이 키로는 고른 모델을 쓸 수 없습니다. 설정에서 모델을 바꿔 주십시오.");
      if (detail.includes("API key")) throw new Error("API 키가 올바르지 않습니다. 설정에서 다시 넣어 주십시오.");
      throw new Error(`AI 호출에 실패했습니다. (${response.status})`);
    }
    const data = await response.json();
    const text = (data.candidates?.[0]?.content?.parts || [])
      .map((part) => part.text || "").join("");
    if (!text) throw new Error("AI가 빈 응답을 냈습니다. 다시 시도해 주십시오.");
    return parseJson(text);
  }
  throw new Error("AI 호출에 실패했습니다.");
}

const asList = (v) => Array.isArray(v) ? v : (v == null || v === "" ? [] : [v]);
const asStrList = (v) => asList(v).map(String).filter((x) => x.trim());

function normalize(action, result) {
  if (!result || typeof result !== "object") {
    throw new Error("AI 응답 형식이 올바르지 않습니다. 다시 시도해 주십시오.");
  }
  if (action === "summary" || action === "reshape") {
    const concepts = asList(result.concepts).filter((c) => c && c.name).map((c) => ({
      name: String(c.name),
      importance: ["상", "중", "하"].includes(c.importance) ? c.importance : "중",
      definition: String(c.definition || ""), core: asStrList(c.core),
      why: String(c.why || ""), emphasis_evidence: String(c.emphasis_evidence || ""),
      trap: String(c.trap || ""), related: asStrList(c.related),
      likely_form: String(c.likely_form || ""), memory_line: String(c.memory_line || ""),
      self_check: String(c.self_check || ""), source: String(c.source || "위치 확인 필요"),
    }));
    if (!concepts.length) throw new Error("개념을 뽑지 못했습니다. 자료를 확인해 주십시오.");
    return {
      strategy: String(result.strategy || ""), concepts,
      tables: asList(result.tables).filter((t) => t && typeof t === "object").map((t) => ({
        title: String(t.title || "비교표"), headers: asStrList(t.headers),
        rows: asList(t.rows).map(asStrList),
      })),
      essay_outlines: asList(result.essay_outlines).filter((e) => e && typeof e === "object")
        .map((e) => ({ topic: String(e.topic || ""), thesis: String(e.thesis || ""),
                       points: asStrList(e.points), conclusion: String(e.conclusion || "") })),
      checklist: asStrList(result.checklist),
      confusing_points: asList(result.confusing_points)
        .filter((item) => item && (item.title || item.detail))
        .map((item) => ({ title: String(item.title || "헷갈리는 포인트"),
          detail: String(item.detail || ""), concepts: asStrList(item.concepts),
          tip: String(item.tip || "") })),
    };
  }
  if (action === "questions") {
    const questions = asList(result.questions).filter((q) => q && q.question).map((q) => {
      const choices = asStrList(q.choices);
      let answer = String(q.answer || "").trim();
      const match = answer.match(/^([1-9])\s*번?\.?$/);
      if (choices.length && match) answer = match[1];
      else if (choices.includes(answer)) answer = String(choices.indexOf(answer) + 1);
      return { concept: String(q.concept || "기타"),
        type: String(q.type || (choices.length ? "객관식" : "단답")),
        difficulty: String(q.difficulty || "보통"), question: String(q.question),
        choices, answer, explanation: String(q.explanation || ""),
        source: String(q.source || "위치 확인 필요") };
    });
    if (!questions.length) throw new Error("문제를 만들지 못했습니다. 다시 시도해 주십시오.");
    return { questions };
  }
  if (action === "transcribe") {
    const segments = asList(result.segments).filter((s) => s && s.text).map((s) => ({
      time: String(s.time || "00:00"), text: String(s.text),
      emphasis: Boolean(s.emphasis), note: String(s.note || ""),
    }));
    if (!segments.length) throw new Error("전사 결과가 비었습니다. 녹음을 확인해 주십시오.");
    return { segments, emphasis_points: asStrList(result.emphasis_points),
             summary: String(result.summary || "") };
  }
  if (action === "grade_essay") {
    const score = Math.round(Number(result.score) || 0);
    return { score: Math.max(0, Math.min(100, score)),
      correct_points: asStrList(result.correct_points),
      missing_points: asStrList(result.missing_points),
      model_answer: String(result.model_answer || ""),
      comment: String(result.comment || "") };
  }
  return {
    days: asList(result.days).filter((d) => d && typeof d === "object").map((d) => ({
      date: String(d.date || ""), label: String(d.label || ""),
      goal: String(d.goal || ""), tasks: asStrList(d.tasks),
    })),
    last_day: asStrList(result.last_day), warnings: asStrList(result.warnings),
  };
}

const THINKING = { questions: "low", grade_essay: "low", transcribe: "low",
  reshape: "low", plan: "low" }; // 정리본은 기본 생각 수준으로 품질 유지

function sourceFiles(project, options) {
  const files = (project.files || [])
    .filter((f) => ["pdf", "audio", "image", "text"].includes(f.kind))
    .sort((a, b) => (b.priority - a.priority) || (a.uploaded_at - b.uploaded_at));
  const chosen = [];
  let total = 0;
  for (const file of files) {
    if (chosen.length >= 20 || total + (file.size || 0) > 60 * 1024 * 1024) continue;
    chosen.push(file); total += file.size || 0;
  }
  if (chosen.length < files.length && !options.allow_skip) {
    throw new Error(`자료가 많아 ${files.length - chosen.length}개를 빼야 합니다. 빼고 진행하려면 확인해 주십시오.`);
  }
  return chosen;
}

async function prepareParts(project, action, options, target) {
  let files = [];
  if (action === "transcribe") files = [target];
  else if (action === "summary" || action === "questions") {
    files = sourceFiles(project, options);
  }
  // 파일이 여럿이면 인코딩·업로드도 동시에 한다.
  return Promise.all(files.map((file) => filePart(file)));
}

async function generate(project, action, options, target = null, parts = null) {
  if (options.demo) {
    const existing = { summary: project.summary, questions: project.questions,
      transcribe: project.transcript, plan: project.plan }[action];
    if (existing && !options.force) {
      throw new Error("이미 만든 결과가 있습니다. 샘플로 덮으려면 확인이 필요합니다.");
    }
    return demoResult(action, project, options, target?.name || "");
  }
  const fileParts = parts ?? await prepareParts(project, action, options, target);
  // 첨부 자료를 먼저, 지시문을 뒤에 둔다. 자료가 기준이고 강조는 보조다.
  const full = [...fileParts,
    { text: promptFor(action, project, options, target?.name || "") }];
  const temperature = { summary: 0.3, questions: 0.6, transcribe: 0.1, plan: 0.4,
    reshape: 0.3, grade_essay: 0.1 }[action];
  const result = await callGemini(full, SCHEMAS[action], temperature,
                                  THINKING[action] || "");
  return normalize(action, result);
}

async function runAi(project, action, options) {
  if (action === "build_all") {
    if (options.demo && (project.summary || project.questions?.length) && !options.force) {
      throw new Error("이미 만든 결과가 있습니다. 샘플로 덮으려면 확인이 필요합니다.");
    }
    if (!options.demo) {
      const usable = (project.files || []).filter(
        (f) => ["pdf", "audio", "image", "text"].includes(f.kind));
      if (!usable.length) {
        throw new Error("자료가 없습니다. PDF나 녹음을 먼저 올려 주십시오. 강조·문제예시는 선택입니다.");
      }
    }
    const questionOptions = { ...options, count: options.count || 10,
      difficulty: options.difficulty || "보통", qtype: options.qtype || "혼합형",
      replace: true };
    // 자료 조각은 한 번만 준비해 두 호출이 나눠 쓴다. PDF를 두 번 올리지 않는다.
    const parts = options.demo ? null
      : await prepareParts(project, "summary", options, null);
    const settled = await Promise.allSettled([
      generate(structuredClone(project), "summary", options, null, parts),
      generate(structuredClone(project), "questions", questionOptions, null, parts),
    ]);
    const [summary, questions] = settled;
    if (summary.status === "rejected" && questions.status === "rejected") {
      throw summary.reason;
    }
    const result = { summary: null, questions: [],
                     total: (project.questions || []).length, errors: {} };
    let fresh = project;
    if (summary.status === "fulfilled") {
      const done = finish(project, "summary", summary.value, null, options);
      result.summary = done.result; fresh = done.project;
    } else {
      result.errors.summary = summary.reason.message;
    }
    if (questions.status === "fulfilled") {
      const done = finish(fresh, "questions", questions.value, null, questionOptions);
      result.questions = done.result.questions;
      result.total = done.result.total; fresh = done.project;
    } else {
      result.errors.questions = questions.reason.message;
    }
    if (!Object.keys(result.errors).length) delete result.errors;
    return { result, project: fresh };
  }
  if (action === "reshape") {
    if (!project.summary) throw new Error("정리본이 먼저 있어야 합니다. 자료에서 만들어 주십시오.");
    if (!String(options.instruction || "").trim()) {
      throw new Error("어떻게 다시 구성할지 적어 주십시오.");
    }
  }
  if (action === "grade_essay") {
    const question = (project.questions || []).find((q) => q.id === options.question_id);
    if (!question) throw new Error("채점할 문제를 찾지 못했습니다. 문제은행을 새로 열어 주십시오.");
    options = { ...options, _question: question };
  }
  let target = null;
  if (action === "transcribe") {
    const audios = (project.files || []).filter((f) => f.kind === "audio");
    target = audios.find((f) => f.id === options.file_id) || audios[audios.length - 1];
    if (!target) throw new Error("녹음 파일이 없습니다. 자료 넣기에서 먼저 올려 주십시오.");
  }
  if (action === "summary" && !options.demo) {
    const usable = (project.files || []).filter(
      (f) => ["pdf", "audio", "image", "text"].includes(f.kind));
    if (!usable.length) {
      throw new Error("자료가 없습니다. PDF나 녹음을 먼저 올려 주십시오. 강조·문제예시는 선택입니다.");
    }
  }
  const result = await generate(project, action, options, target);
  return finish(project, action, result, target, options);
}

function finish(project, action, result, target, options = {}) {
  // 병렬로 끝난 다른 결과가 먼저 저장됐을 수 있다. 최신본 위에 얹는다.
  project = projects()[project.id] || project;
  if (action === "summary") project.summary = result;
  else if (action === "reshape") {
    if (project.summary) project.summary_prev = project.summary;
    project.summary = result;
  } else if (action === "grade_essay") {
    const qid = options.question_id;
    if (qid) {
      project.attempts = { ...(project.attempts || {}),
        [qid]: { ...(project.attempts?.[qid] || {}),
                 chosen: String(options.answer_text || ""),
                 correct: result.score >= 60, revealed: true, grade: result } };
    }
  }
  else if (action === "questions") {
    const made = result.questions.map((q) => ({ ...q, id: newId() }));
    if (options.replace) {
      project.questions = made;
      project.attempts = {};
    } else {
      project.questions = [...(project.questions || []), ...made];
    }
    result = { questions: made, total: project.questions.length };
  } else if (action === "transcribe") {
    result = { ...result, file_id: target?.id, file_name: target?.name };
    if (target) {
      project.transcripts = { ...(project.transcripts || {}), [target.id]: result };
    }
    project.transcript = result;
  } else if (action === "plan") {
    project.plan = result;
    project.plan_done = {};
  }
  if (action === "questions" && options.replace) {
    // 합집합 병합에 옛 문제가 되살아나지 않게 직접 저장한다.
    const all = projects();
    project.updated_at = Math.floor(Date.now() / 1000);
    all[project.id] = project;
    save(PROJECTS_KEY, all);
  } else {
    upsert(project);
  }
  return { result, project: projects()[project.id] };
}

// ---- api.js가 부르는 입구 ----
export async function localPost(path, body) {
  if (path === "/api/project") return { project: upsert(body.project) };
  if (path === "/api/project/delete") {
    const all = projects();
    const project = all[body.id];
    if (project) {
      for (const file of project.files || []) await deleteFileBlob(file.id);
      delete all[body.id];
      save(PROJECTS_KEY, all);
    }
    return { ok: Boolean(project) };
  }
  if (path === "/api/file/delete") {
    const all = projects();
    const project = all[body.project_id];
    if (project) {
      project.files = (project.files || []).filter((f) => f.id !== body.file_id);
      // 지운 파일은 표시를 남겨, 옛 화면 저장이 되살리지 못하게 한다.
      project.deleted_files = [...new Set(
        [...(project.deleted_files || []), body.file_id])];
      save(PROJECTS_KEY, all);
    }
    await deleteFileBlob(body.file_id);
    return { ok: true };
  }
  if (path === "/api/settings") {
    const s = settings();
    if ("api_key" in body) s.api_key = String(body.api_key || "").trim();
    if (body.model) {
      if (!/^[A-Za-z0-9][A-Za-z0-9._-]{1,80}$/.test(body.model)) {
        throw new Error("모델 이름이 올바르지 않습니다.");
      }
      s.model = body.model;
    }
    if (["light", "dark"].includes(body.theme)) s.theme = body.theme;
    save(SETTINGS_KEY, s);
    return { settings: publicSettings() };
  }
  if (path === "/api/ai") {
    const project = projects()[body.project_id] || upsert(body.project);
    return runAi(project, body.action, body.options || {});
  }
  throw new Error("없는 주소입니다.");
}

export async function localDownload(projectId, kind, extra = {}) {
  const project = projects()[projectId];
  if (!project) throw new Error("과목을 찾지 못했습니다.");
  const entry = EXPORTERS[kind];
  if (!entry) throw new Error("내보내기 종류가 올바르지 않습니다.");
  const [func, mime, filename] = entry;
  const text = kind === "questions_md"
    ? func(project, extra.with_answers !== false) : func(project);
  const blob = new Blob([text], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  const prefix = kind === "summary_md" || kind === "print_html"
    ? summaryTitle(project) : (project.meta?.subject || "시험노트");
  link.download = `${prefix}_${filename}`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
