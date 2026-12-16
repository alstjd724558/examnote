"""AI 작업 실행. 어떤 자료를 붙일지 여기서 정한다."""
from __future__ import annotations

import copy
import re
import time
from concurrent.futures import ThreadPoolExecutor

from .config import SettingsStore
from .demo import demo_result
from .gemini import GeminiClient, GeminiError
from .prompts import SCHEMAS, prompt_for
from .store import ProjectStore, new_id

TEMPERATURES = {"summary": 0.3, "questions": 0.6, "transcribe": 0.1, "plan": 0.4,
                "reshape": 0.3, "grade_essay": 0.1}
# 정리본은 기본 생각 수준(medium)으로 품질을 지키고, 나머지는 low로 빠르게 낸다.
THINKING = {"questions": "low", "grade_essay": "low", "transcribe": "low",
            "reshape": "low", "plan": "low"}
TEXT_LIMIT = 200_000
MAX_SOURCE_FILES = 20
MAX_SOURCE_BYTES = 120 * 1024 * 1024


def _as_list(value) -> list:
    if isinstance(value, list):
        return value
    if value in (None, ""):
        return []
    return [value]


def _as_str_list(value) -> list[str]:
    return [str(item) for item in _as_list(value) if str(item).strip()]


def normalize_result(action: str, result: dict) -> dict:
    """AI 응답 모양을 화면이 믿을 수 있게 다듬는다."""
    if not isinstance(result, dict):
        raise GeminiError("AI 응답 형식이 올바르지 않습니다. 다시 시도해 주십시오.")
    if action in ("summary", "reshape"):
        concepts = []
        for c in _as_list(result.get("concepts")):
            if not isinstance(c, dict) or not c.get("name"):
                continue
            concepts.append({
                "name": str(c["name"]),
                "importance": c.get("importance") if c.get("importance") in ("상", "중", "하") else "중",
                "definition": str(c.get("definition") or ""),
                "core": _as_str_list(c.get("core")), "why": str(c.get("why") or ""),
                "emphasis_evidence": str(c.get("emphasis_evidence") or ""),
                "trap": str(c.get("trap") or ""), "related": _as_str_list(c.get("related")),
                "likely_form": str(c.get("likely_form") or ""),
                "memory_line": str(c.get("memory_line") or ""),
                "self_check": str(c.get("self_check") or ""),
                "source": str(c.get("source") or "위치 확인 필요"),
            })
        if not concepts:
            raise GeminiError("개념을 뽑지 못했습니다. 자료를 확인하고 다시 시도해 주십시오.")
        tables = []
        for t in _as_list(result.get("tables")):
            if isinstance(t, dict):
                tables.append({
                    "title": str(t.get("title") or "비교표"),
                    "headers": _as_str_list(t.get("headers")),
                    "rows": [_as_str_list(row) for row in _as_list(t.get("rows"))],
                })
        essays = []
        for e in _as_list(result.get("essay_outlines")):
            if isinstance(e, dict):
                essays.append({
                    "topic": str(e.get("topic") or ""), "thesis": str(e.get("thesis") or ""),
                    "points": _as_str_list(e.get("points")),
                    "conclusion": str(e.get("conclusion") or ""),
                })
        confusing = []
        for item in _as_list(result.get("confusing_points")):
            if isinstance(item, dict) and (item.get("title") or item.get("detail")):
                confusing.append({
                    "title": str(item.get("title") or "헷갈리는 포인트"),
                    "detail": str(item.get("detail") or ""),
                    "concepts": _as_str_list(item.get("concepts")),
                    "tip": str(item.get("tip") or ""),
                })
        return {"strategy": str(result.get("strategy") or ""), "concepts": concepts,
                "tables": tables, "essay_outlines": essays,
                "checklist": _as_str_list(result.get("checklist")),
                "confusing_points": confusing}
    if action == "questions":
        questions = []
        for q in _as_list(result.get("questions")):
            if not isinstance(q, dict) or not q.get("question"):
                continue
            choices = _as_str_list(q.get("choices"))
            answer = str(q.get("answer") or "").strip()
            if choices:
                match = re.fullmatch(r"([1-9])\s*번?\.?", answer)
                if match:
                    answer = match.group(1)
                elif answer in choices:
                    answer = str(choices.index(answer) + 1)
            questions.append({
                "concept": str(q.get("concept") or "기타"),
                "type": str(q.get("type") or ("객관식" if choices else "단답")),
                "difficulty": str(q.get("difficulty") or "보통"),
                "question": str(q["question"]), "choices": choices, "answer": answer,
                "explanation": str(q.get("explanation") or ""),
                "source": str(q.get("source") or "위치 확인 필요"),
            })
        if not questions:
            raise GeminiError("문제를 만들지 못했습니다. 다시 시도해 주십시오.")
        return {"questions": questions}
    if action == "transcribe":
        segments = []
        for s in _as_list(result.get("segments")):
            if isinstance(s, dict) and s.get("text"):
                segments.append({
                    "time": str(s.get("time") or "00:00"), "text": str(s["text"]),
                    "emphasis": bool(s.get("emphasis")), "note": str(s.get("note") or ""),
                })
        if not segments:
            raise GeminiError("전사 결과가 비었습니다. 녹음을 확인해 주십시오.")
        return {"segments": segments,
                "emphasis_points": _as_str_list(result.get("emphasis_points")),
                "summary": str(result.get("summary") or "")}
    if action == "grade_essay":
        try:
            score = int(round(float(result.get("score") or 0)))
        except (TypeError, ValueError):
            score = 0
        return {"score": max(0, min(100, score)),
                "correct_points": _as_str_list(result.get("correct_points")),
                "missing_points": _as_str_list(result.get("missing_points")),
                "model_answer": str(result.get("model_answer") or ""),
                "comment": str(result.get("comment") or "")}
    if action == "plan":
        days = []
        for d in _as_list(result.get("days")):
            if isinstance(d, dict):
                days.append({
                    "date": str(d.get("date") or ""), "label": str(d.get("label") or ""),
                    "goal": str(d.get("goal") or ""), "tasks": _as_str_list(d.get("tasks")),
                })
        return {"days": days, "last_day": _as_str_list(result.get("last_day")),
                "warnings": _as_str_list(result.get("warnings"))}
    return result


class AiService:
    def __init__(self, store: ProjectStore, settings: SettingsStore):
        self.store = store
        self.settings = settings

    def run(self, project: dict, action: str, options: dict) -> dict:
        if not isinstance(options, dict):
            raise ValueError("요청 형식이 올바르지 않습니다.")
        if action == "build_all":
            return self._build_all(project, options)
        if action not in SCHEMAS:
            raise ValueError(f"알 수 없는 작업입니다: {action}")
        if action == "reshape":
            if not project.get("summary"):
                raise ValueError("정리본이 먼저 있어야 합니다. 자료에서 만들어 주십시오.")
            if not str(options.get("instruction") or "").strip():
                raise ValueError("어떻게 다시 구성할지 적어 주십시오.")
        if action == "grade_essay":
            options = dict(options)
            options["_question"] = self._find_question(project, options.get("question_id"))
        file_name = ""
        target = None
        if action == "transcribe":
            target = self._find_audio(project, options.get("file_id"))
            file_name = target["name"]
            if self.store.file_path(project["id"], target) is None:
                raise ValueError("녹음 파일을 찾지 못했습니다. 다시 올려 주십시오.")
        if action == "summary" and not options.get("demo"):
            self._require_sources(project)
        result = self._generate(project, action, options, target, file_name)
        return self._finish(project, action, result, target, options)

    def _client(self) -> GeminiClient:
        if not self.settings.settings.api_key:
            raise GeminiError("Gemini API 키가 없습니다. 설정에서 넣거나, 샘플로 먼저 보십시오.")
        return GeminiClient(self.settings.settings.api_key, self.settings.settings.model)

    def _generate(self, project, action, options, target=None, file_name="",
                  parts=None) -> dict:
        """저장 없이 결과만 만든다. 병렬 호출에서 서로 덮지 않게 분리했다."""
        if options.get("demo"):
            self._guard_demo_overwrite(project, action, options)
            return demo_result(action, project, options, file_name)
        client = self._client()
        if parts is None:
            parts = self._prepare_parts(client, project, action, options, target)
        # 첨부 자료를 먼저, 지시문을 뒤에 둔다. 자료가 기준이고 강조는 보조다.
        full = [*parts, {"text": prompt_for(action, project, options, file_name)}]
        result = client.generate_json(full, SCHEMAS[action], TEMPERATURES[action],
                                      THINKING.get(action, ""))
        return normalize_result(action, result)

    def _prepare_parts(self, client, project, action, options, target=None) -> list:
        metas = self._files_for(project, action, options, target)
        if len(metas) <= 1:
            return [self._part_for(client, project["id"], meta) for meta in metas]
        # 파일이 여럿이면 업로드·인코딩도 동시에 한다.
        with ThreadPoolExecutor(max_workers=min(4, len(metas))) as pool:
            return list(pool.map(
                lambda meta: self._part_for(client, project["id"], meta), metas))

    def _build_all(self, project: dict, options: dict) -> dict:
        """정리본과 문제를 동시에 만든다. 한쪽이 실패해도 다른 쪽은 살린다."""
        if options.get("demo"):
            self._guard_demo_overwrite(project, "summary", options)
            self._guard_demo_overwrite(project, "questions", options)
        else:
            self._require_sources(project)
        question_options = {**options, "count": options.get("count") or 10,
                            "difficulty": options.get("difficulty") or "보통",
                            "qtype": options.get("qtype") or "혼합형",
                            "replace": True}
        # 자료 조각은 한 번만 준비해 두 호출이 나눠 쓴다. PDF를 두 번 올리지 않는다.
        parts = None
        if not options.get("demo"):
            parts = self._prepare_parts(self._client(), project, "summary", options)
        jobs = {"summary": (copy.deepcopy(project), options),
                "questions": (copy.deepcopy(project), question_options)}
        results, errors = {}, {}
        with ThreadPoolExecutor(max_workers=2) as pool:
            futures = {action: pool.submit(self._generate, snapshot, action, opts,
                                           parts=parts)
                       for action, (snapshot, opts) in jobs.items()}
            for action, future in futures.items():
                try:
                    results[action] = future.result()
                except Exception as exc:  # 한쪽 실패가 다른 쪽을 버리게 하지 않는다
                    errors[action] = str(exc)
        if not results:
            raise GeminiError(errors.get("summary") or errors.get("questions")
                              or "생성에 실패했습니다.")
        out = {"summary": None, "questions": [], "total": len(project.get("questions", []))}
        if "summary" in results:
            out["summary"] = self._finish(project, "summary", results["summary"],
                                          options=options)
        if "questions" in results:
            made = self._finish(project, "questions", results["questions"],
                                options=question_options)
            out["questions"] = made.get("questions", [])
            out["total"] = made.get("total", out["total"])
        if errors:
            out["errors"] = errors
        return out

    @staticmethod
    def _find_question(project: dict, question_id) -> dict:
        for q in project.get("questions", []):
            if q.get("id") == question_id:
                return q
        raise ValueError("채점할 문제를 찾지 못했습니다. 문제은행을 새로 열어 주십시오.")

    @staticmethod
    def _guard_demo_overwrite(project: dict, action: str, options: dict) -> None:
        if options.get("force"):
            return
        if action in ("reshape", "grade_essay"):
            return
        existing = {
            "summary": project.get("summary"),
            "questions": project.get("questions"),
            "transcript": project.get("transcript"),
            "plan": project.get("plan"),
        }.get(action if action != "transcribe" else "transcript")
        if existing:
            raise ValueError("이미 만든 결과가 있습니다. 샘플로 덮으려면 확인이 필요합니다.")

    def _require_sources(self, project: dict) -> None:
        # 정리본은 업로드 자료가 기준이다. 강조·문제예시는 선택이고 보조일 뿐이라,
        # 자료 없이 강조 글만으로는 만들지 않는다.
        usable = [f for f in project.get("files", [])
                  if f.get("kind") in {"pdf", "audio", "image", "text"}]
        if not usable:
            raise ValueError(
                "자료가 없습니다. PDF나 녹음을 먼저 올려 주십시오. "
                "강조·문제예시는 선택입니다.")
        missing = [f.get("name") for f in usable
                   if self.store.file_path(project["id"], f) is None]
        if missing:
            raise ValueError(
                f"자료 파일을 찾지 못했습니다: {', '.join(missing)}. 다시 올려 주십시오.")

    def _find_audio(self, project: dict, file_id) -> dict:
        audios = [f for f in project.get("files", []) if f.get("kind") == "audio"]
        if not audios:
            raise ValueError("녹음 파일이 없습니다. 자료 넣기에서 먼저 올려 주십시오.")
        if file_id:
            for f in audios:
                if f.get("id") == file_id:
                    return f
            raise ValueError("고른 녹음을 찾지 못했습니다.")
        return audios[-1]

    def _files_for(self, project: dict, action: str, options: dict, target) -> list[dict]:
        files = project.get("files", [])
        if action == "transcribe":
            return [target] if target else []
        if action in ("plan", "reshape", "grade_essay"):
            return []
        usable = [f for f in files if f.get("kind") in {"pdf", "audio", "image", "text"}]
        usable.sort(key=lambda f: (not f.get("priority"), f.get("uploaded_at", 0)))
        chosen, total = [], 0
        for f in usable:
            size = int(f.get("size") or 0)
            if len(chosen) >= MAX_SOURCE_FILES or total + size > MAX_SOURCE_BYTES:
                continue
            chosen.append(f)
            total += size
        skipped = len(usable) - len(chosen)
        if skipped and not options.get("allow_skip"):
            raise ValueError(
                f"자료가 많아 {skipped}개를 빼야 합니다. 꼭 반영만 남기거나, "
                "빼고 진행하려면 확인해 주십시오.")
        return chosen

    def _part_for(self, client: GeminiClient, pid: str, meta: dict) -> dict:
        path = self.store.file_path(pid, meta)
        if path is None:
            raise ValueError(f"자료 파일을 찾지 못했습니다: {meta.get('name')}. 다시 올려 주십시오.")
        if meta.get("kind") == "text":
            text = path.read_text(encoding="utf-8", errors="replace")[:TEXT_LIMIT]
            return {"text": f"[자료: {meta['name']}]\n{text}"}
        part, new_uri = client.file_part(
            path, meta.get("mime", "application/octet-stream"), meta["name"],
            meta.get("gemini_uri", ""), int(meta.get("gemini_uploaded_at") or 0),
        )
        if new_uri:
            self.store.update_file_meta(
                pid, meta["id"], gemini_uri=new_uri, gemini_uploaded_at=int(time.time())
            )
        return part

    def _finish(self, project: dict, action: str, result: dict, target=None,
                options: dict | None = None) -> dict:
        # 병렬로 끝난 다른 결과가 저장소에 먼저 들어갔을 수 있다.
        # 최신본 위에 얹어야 한쪽이 다른 쪽을 덮지 않는다.
        latest = self.store.get(project["id"])
        if latest is not None:
            project.clear()
            project.update(latest)
        if action == "summary":
            project["summary"] = result
        elif action == "reshape":
            if project.get("summary"):
                project["summary_prev"] = project["summary"]
            project["summary"] = result
        elif action == "grade_essay":
            options = options or {}
            qid = options.get("question_id")
            if qid:
                attempts = project.setdefault("attempts", {})
                attempts[qid] = {**(attempts.get(qid) or {}),
                                 "chosen": str(options.get("answer_text") or ""),
                                 "correct": result.get("score", 0) >= 60,
                                 "revealed": True, "grade": result}
        elif action == "questions":
            made = []
            for q in result.get("questions", []):
                if isinstance(q, dict) and q.get("question"):
                    q = dict(q)
                    q["id"] = new_id()
                    made.append(q)
            if (options or {}).get("replace"):
                # 합집합 병합에 옛 문제가 되살아나지 않게 저장소부터 비운다.
                self.store.clear_questions(project["id"])
                project["questions"] = made
                project["attempts"] = {}
            else:
                project.setdefault("questions", []).extend(made)
            result = {"questions": made, "total": len(project["questions"])}
        elif action == "transcribe":
            result = dict(result)
            if target:
                result["file_id"] = target["id"]
                result["file_name"] = target["name"]
                project.setdefault("transcripts", {})[target["id"]] = result
            project["transcript"] = result
        elif action == "plan":
            project["plan"] = result
            project["plan_done"] = {}
        self.store.upsert(project)
        return result
