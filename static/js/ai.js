// AI 작업 실행 공통 처리.
import { post } from "./api.js";
import { current, replaceProject, saveNow, state } from "./state.js";
import { toast } from "./utils.js";

async function postAi(project, action, options) {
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
}

export async function runAi(action, options = {}) {
  const project = current();
  if (!project) throw new Error("과목을 먼저 만들어 주십시오.");
  if (state.busy) throw new Error("다른 작업이 진행 중입니다. 잠시 기다려 주십시오.");
  await saveNow(project);
  state.busy = action;
  try {
    if (action !== "build_all") return await postAi(project, action, options);
    // 정리본과 문제를 동시에 부른다. 정리본이 먼저 끝나면 바로 보여 주고,
    // 문제는 뒤에서 계속 만든다.
    const { onSummary, ...rest } = options;
    const questionOptions = { ...rest, count: rest.count || 10,
      difficulty: rest.difficulty || "보통", qtype: rest.qtype || "혼합형",
      replace: true };
    state.building = { summary: true, questions: true };
    const summaryPromise = postAi(project, "summary", rest)
      .then((summary) => {
        state.building.summary = false;
        if (onSummary) onSummary(summary);
        return summary;
      })
      .catch((error) => { state.building.summary = false; throw error; });
    const questionsPromise = postAi(project, "questions", questionOptions)
      .then((made) => { state.building.questions = false; return made; })
      .catch((error) => { state.building.questions = false; throw error; });
    const [summary, questions] = await Promise.allSettled(
      [summaryPromise, questionsPromise]);
    if (summary.status === "rejected" && questions.status === "rejected") {
      throw summary.reason;
    }
    const result = {
      summary: summary.status === "fulfilled" ? summary.value : null,
      questions: questions.status === "fulfilled" ? questions.value.questions : [],
      total: questions.status === "fulfilled" ? questions.value.total : 0,
      errors: {},
    };
    if (summary.status === "rejected") result.errors.summary = summary.reason.message;
    if (questions.status === "rejected") {
      result.errors.questions = questions.reason.message;
    }
    if (!Object.keys(result.errors).length) delete result.errors;
    return result;
  } finally {
    state.busy = "";
    state.building = { summary: false, questions: false };
  }
}

export async function runAiWithToast(action, options, doneMessage) {
  try {
    const result = await runAi(action, options);
    if (result?.errors) {
      const failed = Object.entries(result.errors)
        .map(([key, message]) => `${key === "summary" ? "정리본" : "문제"}: ${message}`)
        .join(" / ");
      toast(`일부만 만들었습니다. ${failed}`, true);
    } else {
      toast(doneMessage);
    }
    return result;
  } catch (error) {
    toast(error.message, true);
    return null;
  }
}
