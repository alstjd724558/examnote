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
