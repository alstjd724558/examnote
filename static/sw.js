// 화면 파일만 기억한다. 자료와 API 응답은 기억하지 않는다.
const CACHE = "examnote-v5";
const FILES = [
  "./", "./index.html", "./manifest.webmanifest", "./icon.svg",
  "./css/palette.css", "./css/base.css", "./css/layout.css",
  "./css/components.css", "./css/responsive.css",
  "./js/app.js", "./js/api.js", "./js/state.js", "./js/utils.js", "./js/ui.js", "./js/ai.js",
  "./js/local_backend.js", "./js/prompts.js",
  "./js/demo.js", "./js/exporters.js", "./js/views/materials.js", "./js/views/concepts.js", "./js/views/questions.js",
  "./js/views/transcript.js", "./js/views/plan.js", "./js/views/settings.js",
];
self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES)));
  self.skipWaiting();
});
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
  );
});
self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (url.pathname.startsWith("/api/") || event.request.method !== "GET") return;
  event.respondWith(
    fetch(event.request)
      .then((response) => {
        const copy = response.clone();
        caches.open(CACHE).then((cache) => cache.put(event.request, copy));
        return response;
      })
      .catch(() => caches.match(event.request))
  );
});
