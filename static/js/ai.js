// AI 작업 실행 공통 처리.
import { post } from "./api.js";
import { current, replaceProject, saveNow, state } from "./state.js";
import { toast } from "./utils.js";

export async function runAi(action, options = {}) {
  const project = current();
  if (!project) throw new Error("과목을 먼저 만들어 주십시오.");
  if (state.busy) throw new Error("다른 작업이 진행 중입니다. 잠시 기다려 주십시오.");
  await saveNow(project);
  state.busy = action;
  try {
    try {
      const data = await post("/api/ai", { project_id: project.id, action, options });
      if (data.project) replaceProject(data.project);
      return data.result;
    } catch (error) {
      // 덮어쓰기나 자료 제외는 확인받고 한 번만 다시 보낸다.
      if (/확인이 필요합니다/.test(error.message) && !options.force) {
        if (!confirm("이미 만든 결과가 있습니다. 샘플로 덮겠습니까?")) throw error;
        const data = await post("/api/ai", {
          project_id: project.id, action, options: { ...options, force: true },
        });
        if (data.project) replaceProject(data.project);
        return data.result;
      }
      if (/빼고 진행하려면 확인/.test(error.message) && !options.allow_skip) {
        if (!confirm(`${error.message}\n빼고 진행하겠습니까?`)) throw error;
        const data = await post("/api/ai", {
          project_id: project.id, action, options: { ...options, allow_skip: true },
        });
        if (data.project) replaceProject(data.project);
        return data.result;
      }
      throw error;
    }
  } finally {
    state.busy = "";
  }
}

export async function runAiWithToast(action, options, doneMessage) {
  try {
    const result = await runAi(action, options);
    toast(doneMessage);
    return result;
  } catch (error) {
    toast(error.message, true);
    return null;
  }
}
