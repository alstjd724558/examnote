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
