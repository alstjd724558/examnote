// 실행: node tests/js/local_backend.test.mjs
const store = new Map();
globalThis.localStorage = {
  getItem: (k) => store.get(k) ?? null,
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
};
const blobs = new Map();
globalThis.indexedDB = {
  open() {
    const req = {};
    queueMicrotask(() => {
      req.result = {
        createObjectStore() {},
        transaction() {
          const tx = {};
          tx.objectStore = () => ({
            put: (blob, id) => { blobs.set(id, blob); return {}; },
            get: (id) => ({ result: blobs.get(id) }),
            delete: (id) => { blobs.delete(id); return {}; },
          });
          queueMicrotask(() => tx.oncomplete && tx.oncomplete());
          return tx;
        },
      };
      req.onupgradeneeded && req.onupgradeneeded();
      req.onsuccess && req.onsuccess();
    });
    return req;
  },
};
const backend = await import("../../static/js/local_backend.js");
const project = { id: "test1234", meta: { subject: "현대한국시론", emphasis: "백석" },
  files: [], questions: [], attempts: {}, mastered: {}, transcripts: {}, plan_done: {} };
await backend.localPost("/api/project", { project });
const file = new File(["%PDF-fake"], "강의.pdf", { type: "application/pdf" });
const { file: meta } = await backend.localUpload("test1234", file);
console.assert(meta.kind === "pdf", "pdf kind");
const made = await backend.localPost("/api/ai",
  { project_id: "test1234", action: "summary", options: { demo: true } });
console.assert(made.result.concepts.length >= 2, "demo concepts");
let blocked = false;
try {
  await backend.localPost("/api/ai",
    { project_id: "test1234", action: "summary", options: { demo: true } });
} catch { blocked = true; }
console.assert(blocked, "demo overwrite blocked");
console.assert(backend.localState().projects.length === 1, "one project");
await backend.localPost("/api/settings", { api_key: "secret-1234" });
console.assert(backend.localState().settings.key_tail === "1234", "key tail");
console.log("LOCAL_BACKEND_OK");

// 단순화 흐름: 한꺼번에 만들기, 프롬프트 재구성, 서술형 AI 채점 (데모)
const built = await backend.localPost("/api/ai",
  { project_id: "test1234", action: "build_all",
    options: { demo: true, force: true, count: 10 } });
console.assert(built.result.summary.concepts.length >= 2, "build_all summary");
console.assert(built.result.summary.confusing_points.length >= 1, "confusing points");
console.assert(built.result.questions.length === 10, "build_all questions");
const essay = built.result.questions.find((q) => q.type === "서술형");
console.assert(essay, "demo essay question");
const graded = await backend.localPost("/api/ai",
  { project_id: "test1234", action: "grade_essay",
    options: { demo: true, question_id: essay.id,
               answer_text: "강조 포인트와 이어지고 비슷한 개념과 구분되기 때문에 중요합니다. ".repeat(3) } });
console.assert(graded.result.score >= 60, "demo grade score");
console.assert(graded.project.attempts[essay.id].grade.score === graded.result.score,
  "grade stored in attempt");
const reshaped = await backend.localPost("/api/ai",
  { project_id: "test1234", action: "reshape",
    options: { demo: true, instruction: "표로 비교해줘" } });
console.assert(reshaped.result.strategy.includes("표로 비교해줘"), "reshape instruction");
console.assert(reshaped.project.summary_prev, "summary_prev kept");
console.log("LOCAL_SIMPLE_FLOW_OK");

// PDF 기준 회귀: 업로드한 PDF가 저장에서 사라지지 않고,
// 정리본·문제 요청 모두에 PDF 바이트가 실제로 들어간다. 강조는 비어도 된다.
const check = (cond, label) => { if (!cond) throw new Error(`FAIL: ${label}`); };
const uiProject = { id: "pdf12345",
  meta: { subject: "과목", emphasis: "", exam_info: "" },
  files: [], questions: [], attempts: {}, mastered: {}, transcripts: {}, plan_done: {} };
await backend.localPost("/api/project", { project: uiProject });
const { file: pdfMeta } = await backend.localUpload("pdf12345",
  new File(["%PDF-1.4 UNIQUE_PDF_MARKER"], "강의.pdf", { type: "application/pdf" }));
uiProject.files.push(pdfMeta);
await backend.localPost("/api/project", { project: uiProject }); // 화면 자동 저장
const storedPdf = backend.localState().projects
  .find((p) => p.id === "pdf12345").files;
check(storedPdf.length === 1 && storedPdf[0].kind === "pdf",
  "uploaded pdf survives save merge");

const captured = [];
globalThis.fetch = async (url, opts) => {
  const body = JSON.parse(opts.body);
  captured.push(body.contents[0].parts);
  const isSummary = body.contents[0].parts.at(-1).text.includes("정리본을 만든다");
  const payload = isSummary
    ? { strategy: "s", concepts: [{ name: "PDF개념", definition: "정의" }],
        tables: [], essay_outlines: [], checklist: [], confusing_points: [] }
    : { questions: [{ concept: "PDF개념", type: "객관식", question: "q",
        choices: ["a", "b"], answer: "1", explanation: "e", source: "강의.pdf 1쪽" }] };
  return { ok: true, status: 200,
    json: async () => ({ candidates: [{ content: { parts: [{ text: JSON.stringify(payload) }] } }] }),
    text: async () => "" };
};
await backend.localPost("/api/ai", { project_id: "pdf12345", action: "build_all",
  options: { count: 1, difficulty: "보통", qtype: "혼합형" } });
check(captured.length === 2, "summary and questions calls");
for (const parts of captured) {
  const inline = parts.filter((p) => p.inline_data);
  check(inline.length === 1, "pdf inline part present");
  check(inline[0].inline_data.mime_type === "application/pdf", "pdf mime");
  check(Buffer.from(inline[0].inline_data.data, "base64").toString()
    .includes("UNIQUE_PDF_MARKER"), "pdf bytes in request");
  check(Boolean(parts[0].inline_data), "file part before prompt");
}

// 자료 없이 강조만으로는 만들지 않는다.
const noteOnly = { id: "note1234",
  meta: { subject: "과목", emphasis: "강조만", exam_info: "문제예시만" },
  files: [], questions: [], attempts: {}, mastered: {}, transcripts: {}, plan_done: {} };
await backend.localPost("/api/project", { project: noteOnly });
let rejected = false;
try {
  await backend.localPost("/api/ai",
    { project_id: "note1234", action: "build_all", options: {} });
} catch (error) { rejected = /자료가 없습니다/.test(error.message); }
check(rejected, "emphasis-only build rejected");
console.log("LOCAL_PDF_SOURCES_OK");

// 지운 파일은 옛 화면 저장이 되살리지 못한다.
await backend.localPost("/api/file/delete",
  { project_id: "pdf12345", file_id: pdfMeta.id });
await backend.localPost("/api/project", { project: uiProject }); // 옛 화면 저장
check(backend.localState().projects.find((p) => p.id === "pdf12345")
  .files.length === 0, "deleted pdf stays deleted");
console.log("LOCAL_FILE_DELETE_OK");

// 속도: 정리본·문제 호출이 실제로 겹치고, 큰 PDF는 Files API로 한 번만 올린다.
const speedProject = { id: "speed123",
  meta: { subject: "과목", emphasis: "", exam_info: "" },
  files: [], questions: [], attempts: {}, mastered: {}, transcripts: {}, plan_done: {} };
await backend.localPost("/api/project", { project: speedProject });
const bigPdf = new File([new Uint8Array(2 * 1024 * 1024 + 10)], "큰강의.pdf",
  { type: "application/pdf" });
const { file: bigMeta } = await backend.localUpload("speed123", bigPdf);
speedProject.files.push(bigMeta);
await backend.localPost("/api/project", { project: speedProject });

let uploadStarts = 0;
let active = 0;
let maxActive = 0;
const genBodies = [];
globalThis.fetch = async (url, opts = {}) => {
  if (String(url).includes("/upload/v1beta/files")) {
    uploadStarts += 1;
    return { ok: true, status: 200,
      headers: { get: () => "https://upload.example/session" },
      json: async () => ({}), text: async () => "" };
  }
  if (String(url).startsWith("https://upload.example/")) {
    return { ok: true, status: 200, headers: { get: () => null },
      json: async () => ({ file: { uri: "https://files/big", name: "files/big",
                                    state: "ACTIVE" } }),
      text: async () => "" };
  }
  const body = JSON.parse(opts.body);
  genBodies.push(body);
  active += 1;
  maxActive = Math.max(maxActive, active);
  await new Promise((resolve) => setTimeout(resolve, 60));
  active -= 1;
  const isSummary = body.contents[0].parts.at(-1).text.includes("정리본을 만든다");
  const payload = isSummary
    ? { strategy: "s", concepts: [{ name: "개념", definition: "정의" }],
        tables: [], essay_outlines: [], checklist: [], confusing_points: [] }
    : { questions: [{ concept: "개념", type: "객관식", question: "q",
        choices: ["a", "b"], answer: "1", explanation: "e", source: "큰강의.pdf" }] };
  return { ok: true, status: 200,
    json: async () => ({ candidates: [{ content: { parts: [{ text: JSON.stringify(payload) }] } }] }),
    text: async () => "" };
};
const speedBuilt = await backend.localPost("/api/ai",
  { project_id: "speed123", action: "build_all", options: { count: 1 } });
check(maxActive === 2, "summary and questions overlap");
check(uploadStarts === 1, "big pdf uploaded once for both calls");
check(speedBuilt.result.summary.concepts.length === 1, "speed summary kept");
check(speedBuilt.result.questions.length === 1, "speed questions kept");
for (const body of genBodies) {
  check(body.contents[0].parts[0].file_data?.file_uri === "https://files/big",
    "file uri reused instead of inline bytes");
}
const questionBody = genBodies.find((b) =>
  !b.contents[0].parts.at(-1).text.includes("정리본을 만든다"));
check(questionBody.generationConfig.thinkingConfig?.thinkingLevel === "low",
  "questions use low thinking");
const summaryBody = genBodies.find((b) =>
  b.contents[0].parts.at(-1).text.includes("정리본을 만든다"));
check(!summaryBody.generationConfig.thinkingConfig,
  "summary keeps default thinking");
// 두 번째 생성에서는 업로드 없이 uri를 재사용한다.
await backend.localPost("/api/ai",
  { project_id: "speed123", action: "build_all", options: { count: 1 } });
check(uploadStarts === 1, "file uri cached across generations");
console.log("LOCAL_SPEED_OK");
