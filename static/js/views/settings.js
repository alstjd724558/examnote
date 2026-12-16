// 설정 화면. API 키는 여기서 넣는다.
import { post } from "../api.js";
import { current, newProject, replaceProject, saveNow, setCurrent, state } from "../state.js";
import { field } from "../ui.js";
import { esc, ico, toast } from "../utils.js";

export function renderSettings(root, rerender) {
  const project = current();
  const settings = state.settings;
  root.innerHTML = `
  <div class="stack">
    <section class="card">
      <h2>${ico("🔑")} Gemini API 키</h2>
      <p class="muted small" style="margin-bottom:12px">
        ${settings.has_key
          ? `키가 들어가 있습니다. (끝자리 ${esc(settings.key_tail)}${settings.key_source === "env" ? ", .env 파일에서 읽음" : ""})`
          : "아직 키가 없습니다. 키가 있어야 정리본과 문제를 실제로 만들 수 있습니다."}
        키는 이 컴퓨터에만 저장되고, 채팅이나 다른 곳으로 보내지 않습니다.
      </p>
      <div class="stack">
        ${field("API 키", `<input class="input" type="password" id="api-key" placeholder="여기에 키를 붙여 넣으십시오" autocomplete="off">`)}
        ${field("모델", `<select class="input" id="model-select">
          ${(settings.models || []).map((model) =>
            `<option value="${esc(model)}" ${model === settings.model ? "selected" : ""}>${esc(model)}</option>`).join("")}
          ${settings.models?.includes(settings.model) ? "" :
            `<option value="${esc(settings.model)}" selected>${esc(settings.model)}</option>`}
        </select>`)}
        ${field("모델 직접 적기 (선택)", `<input class="input" id="model-custom" placeholder="비우면 위에서 고른 모델을 씁니다">`)}
        <div class="row">
          <button class="btn" id="save-settings" style="flex:1;min-width:160px">저장하기</button>
          ${settings.has_key ? `<button class="btn danger-ghost" id="clear-key">키 지우기</button>` : ""}
        </div>
        <p class="muted small">키는 Google AI Studio에서 만들 수 있습니다. 사용한 만큼 구글에 비용이 나갑니다.</p>
      </div>
    </section>

    <section class="card">
      <h2>${ico("🌗")} 화면</h2>
      <div class="seg" id="theme-seg">
        <button type="button" data-value="light" class="${settings.theme === "light" ? "on" : ""}">라이트</button>
        <button type="button" data-value="dark" class="${settings.theme === "dark" ? "on" : ""}">다크</button>
      </div>
    </section>

    <section class="card">
      <h2>${ico("📱")} 휴대폰 앱</h2>
      <p class="muted small">이 앱은 서버 없이 기기 안에서 돕니다. 자료와 결과는
      이 기기에 저장되고, 만들기를 누를 때만 자료가 Google Gemini로 갑니다.
      API 키도 이 기기에만 저장됩니다. 기기를 바꾸기 전에는 백업을 받아 두십시오.</p>
    </section>

    <section class="card">
      <h2>${ico("💾")} 백업과 과목 관리</h2>
      <div class="row">
        <button class="btn soft" id="backup">이 과목 백업 내려받기</button>
        <label class="btn ghost" for="restore-file">백업 불러오기</label>
        <input type="file" id="restore-file" accept=".json" hidden>
      </div>
      <div class="row" style="margin-top:14px">
        <button class="btn danger-ghost" id="delete-project">이 과목 지우기</button>
      </div>
      <p class="muted small" style="margin-top:10px">백업에는 자료 파일 자체는 들어가지 않고, 정리본과 문제은행이 들어갑니다.</p>
    </section>
  </div>`;

  root.querySelector("#save-settings").addEventListener("click", async () => {
    const key = root.querySelector("#api-key").value.trim();
    const custom = root.querySelector("#model-custom").value.trim();
    const model = custom || root.querySelector("#model-select").value;
    try {
      const body = { model };
      if (key) body.api_key = key;
      const data = await post("/api/settings", body);
      state.settings = data.settings;
      toast("저장했습니다.");
      rerender();
    } catch (error) { toast(error.message, true); }
  });
  root.querySelector("#clear-key")?.addEventListener("click", async () => {
    if (!confirm("API 키를 지우겠습니까?")) return;
    try {
      const data = await post("/api/settings", { api_key: "" });
      state.settings = data.settings;
      toast("키를 지웠습니다.");
      rerender();
    } catch (error) { toast(error.message, true); }
  });
  root.querySelector("#theme-seg").addEventListener("click", async (event) => {
    const button = event.target.closest("button[data-value]");
    if (!button) return;
    const theme = button.dataset.value;
    document.documentElement.dataset.theme = theme;
    state.settings.theme = theme;
    try { await post("/api/settings", { theme }); } catch { /* 화면은 이미 바뀜 */ }
    rerender();
  });
  root.querySelector("#backup").addEventListener("click", () => {
    const blob = new Blob([JSON.stringify(project, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${project.meta.subject || "시험노트"}_백업.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  });
  root.querySelector("#restore-file").addEventListener("change", async (event) => {
    const file = event.target.files[0];
    if (!file) return;
    try {
      const restored = JSON.parse(await file.text());
      if (!restored || typeof restored !== "object" || Array.isArray(restored)) {
        throw new Error("bad backup");
      }
      const base = newProject();
      const fresh = {
        ...base, id: base.id, files: [],
        meta: { ...base.meta, ...(typeof restored.meta === "object" ? restored.meta : {}) },
        summary: restored.summary && typeof restored.summary === "object" ? restored.summary : null,
        questions: Array.isArray(restored.questions)
          ? restored.questions.filter((q) => q && typeof q === "object" && q.question)
              .map((q) => ({ ...q, id: newProject().id }))
          : [],
        attempts: {}, mastered: restored.mastered && typeof restored.mastered === "object" ? restored.mastered : {},
        transcript: null, transcripts: {},
        plan: restored.plan && typeof restored.plan === "object" ? restored.plan : null,
        plan_done: {},
      };
      replaceProject(fresh);
      setCurrent(fresh.id);
      await saveNow();
      toast("백업을 불러왔습니다. 자료 파일은 다시 올려 주십시오.");
      state.view = "materials";
      rerender();
    } catch {
      toast("백업 파일을 읽지 못했습니다.", true);
    }
  });
  root.querySelector("#delete-project").addEventListener("click", async () => {
    if (!confirm(`"${project.meta.subject || "이 과목"}"을 지우겠습니까? 자료와 정리본이 함께 지워집니다.`)) return;
    try {
      await post("/api/project/delete", { id: project.id });
      state.projects = state.projects.filter((p) => p.id !== project.id);
      if (!state.projects.length) {
        const fresh = newProject();
        state.projects = [fresh];
        setCurrent(fresh.id);
        await saveNow();
      } else {
        setCurrent(state.projects[0].id);
      }
      state.view = "materials";
      toast("지웠습니다.");
      rerender();
    } catch (error) { toast(error.message, true); }
  });
}
