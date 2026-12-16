// 서버판과 휴대폰 단독판을 자동으로 가른다.
// 컴퓨터 서버가 있으면 서버를 쓰고, 없으면 이 기기 안에서 돈다.
import { localDownload, localPost, localState, localUpload } from "./local_backend.js";

const params = new URLSearchParams(location.search);
if (params.get("pin")) {
  localStorage.setItem("examnote-pin", params.get("pin"));
  history.replaceState(null, "", location.pathname);
}
const pin = () => localStorage.getItem("examnote-pin") || "";

let mode = null; // "server" | "local"
let cachedState = null;

async function handle(response) {
  let data = {};
  try { data = await response.json(); } catch { /* 빈 응답 */ }
  if (!response.ok) {
    throw new Error(data.error || `요청에 실패했습니다. (${response.status})`);
  }
  return data;
}

async function detect() {
  if (mode) return mode;
  const forcedLocal = params.has("standalone")
    || location.protocol === "file:"
    || Boolean(window.Capacitor?.isNativePlatform?.());
  if (forcedLocal) {
    mode = "local";
    return mode;
  }
  try {
    const response = await fetch("/api/state", {
      headers: { "X-ExamNote-Pin": pin() },
    });
    if (response.ok) {
      cachedState = await response.json();
      mode = "server";
    } else if (response.status === 401) {
      mode = "server";
      throw new Error("비밀번호가 필요합니다. 컴퓨터 화면의 주소를 그대로 열어 주십시오.");
    } else {
      mode = "local";
    }
  } catch (error) {
    if (mode === "server") throw error;
    mode = "local";
  }
  return mode;
}

export async function getState() {
  const currentMode = await detect();
  if (currentMode === "local") return localState();
  if (cachedState) {
    const data = cachedState;
    cachedState = null;
    return data;
  }
  return handle(await fetch("/api/state", { headers: { "X-ExamNote-Pin": pin() } }));
}

export async function post(path, body) {
  if ((await detect()) === "local") return localPost(path, body);
  return handle(await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-ExamNote-Pin": pin() },
    body: JSON.stringify(body),
  }));
}

export async function uploadFile(projectId, file, category = "") {
  if ((await detect()) === "local") return localUpload(projectId, file);
  const query = new URLSearchParams({ project_id: projectId, category });
  return handle(await fetch(`/api/upload?${query}`, {
    method: "POST",
    headers: {
      "X-ExamNote-Pin": pin(),
      "X-File-Name": encodeURIComponent(file.name),
      "Content-Type": "application/octet-stream",
    },
    body: file,
  }));
}

export async function downloadExport(projectId, kind, extra = {}) {
  if ((await detect()) === "local") return localDownload(projectId, kind, extra);
  const response = await fetch("/api/export", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-ExamNote-Pin": pin() },
    body: JSON.stringify({ project_id: projectId, kind, ...extra }),
  });
  if (!response.ok) {
    let message = "내보내기에 실패했습니다.";
    try { message = (await response.json()).error || message; } catch { /* 무시 */ }
    throw new Error(message);
  }
  const blob = await response.blob();
  const disposition = response.headers.get("Content-Disposition") || "";
  const match = disposition.match(/filename\*=UTF-8''(.+)$/);
  const name = match ? decodeURIComponent(match[1]) : "시험노트";
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url; link.download = name; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
