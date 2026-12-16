// 앱 상태와 자동 저장.
import { post } from "./api.js";
import { toast } from "./utils.js";

export const state = {
  projects: [],
  settings: { has_key: false, model: "", theme: "light", models: [] },
  currentId: localStorage.getItem("examnote-current") || "",
  view: "materials",
  busy: "",
  building: { summary: false, questions: false },
};

export function current() {
  return state.projects.find((p) => p.id === state.currentId) || state.projects[0] || null;
}

export function newProject(subject = "") {
  const id = Array.from(crypto.getRandomValues(new Uint8Array(8)),
    (b) => b.toString(16).padStart(2, "0")).join("");
  return {
    id,
    meta: {
      subject, summary_title: subject, professor: "", exam_type: "기말고사", exam_date: "", exam_time: "",
      scope: "", format: "", open_book: "아님", target: "", hours_per_day: "",
      emphasis: "", exam_info: "", excluded: "", weakness: "", notes: "",
    },
    files: [], summary: null, summary_prev: null, questions: [], attempts: {}, mastered: {},
    transcript: null, transcripts: {}, plan: null, plan_done: {},
  };
}

const saveTimers = new Map();
export function saveSoon(project = current()) {
  if (!project) return;
  clearTimeout(saveTimers.get(project.id));
  saveTimers.set(project.id, setTimeout(() => {
    saveTimers.delete(project.id);
    saveNow(project).catch(() => {});
  }, 600));
}

export async function saveNow(project = current()) {
  if (!project) return;
  const timer = saveTimers.get(project.id);
  if (timer) { clearTimeout(timer); saveTimers.delete(project.id); }
  try {
    const { project: saved } = await post("/api/project", { project });
    // 객체를 통째로 바꾸지 않는다. 입력 중인 화면이 옛 객체를 붙잡고 있어도
    // 이어 쓴 내용이 사라지지 않게, 서버가 아는 파일 목록만 맞춰 준다.
    const localIds = new Set(project.files.map((f) => f.id));
    for (const file of saved.files || []) {
      if (!localIds.has(file.id)) project.files.push(file);
    }
    project.updated_at = saved.updated_at;
  } catch (error) {
    toast(`저장하지 못했습니다: ${error.message}`, true);
    throw error;
  }
}

export function setCurrent(id) {
  state.currentId = id;
  localStorage.setItem("examnote-current", id);
}

export function replaceProject(project) {
  const index = state.projects.findIndex((p) => p.id === project.id);
  if (index >= 0) {
    // 같은 객체에 내용을 덮어써서 화면 핸들러가 계속 같은 객체를 보게 한다.
    const target = state.projects[index];
    for (const key of Object.keys(target)) delete target[key];
    Object.assign(target, project);
  } else {
    state.projects.unshift(project);
  }
}
