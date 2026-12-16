"""AI 지시문과 출력 형식. 자료에 없는 내용은 만들지 않게 묶는다."""
from __future__ import annotations

import json

COMMON_RULES = """규칙:
- 첨부 자료와 아래 입력에 있는 내용만 쓴다. 자료에 없는 사실, 교수 발언, 작품 내용을 지어내지 않는다.
- 근거가 되는 자료 이름과 쪽수 또는 녹음 시간을 source에 적는다. 위치를 확인할 수 없으면 "위치 확인 필요"라고 적는다.
- 첨부 자료(PDF·녹음·사진·텍스트)가 기준이다. 정리와 문제는 자료 내용을 근거로 만든다.
- 강조·문제예시 입력은 선택 사항이고 보조로만 반영한다. 그 글만으로 개념을 만들지 않는다.
  거기에 제외 범위가 적혀 있으면 정리와 문제에서 뺀다.
  문제예시 부분은 에브리타임 등에서 본 시험 정보(시험 전략, 문제 유형, 문제 예시 목록)다.
  문제 예시에 나온 주제는 자료 안에서 우선 다루고 강하게 강조한다.
  문제 유형(논술형 등)이 적혀 있으면 출제 형태와 답안 틀에 반영하고,
  시험 전략 문구는 정리본 앞부분 전략과 체크에 반영한다.
  단, 자료에 없는 내용을 지어내지 않는다. 자료 안에서 해당 주제를 강조하는 방식으로만 반영한다.
- 자료 안 개념끼리 연결하는 설명은 허용하지만, 외부 지식이나 추측은 넣지 않는다.
- 자료에 없거나 근거가 약한 부분은 지어내지 말고 "(원문 확인 필요)"라고 표시한다.
- 정의, 공식, 숫자, 날짜, 전제 조건, 예외 조항은 줄이지 말고 그대로 살린다.
- 쉬운 말로 풀어쓰지 말고 자료에 나온 원래 용어를 그대로 쓴다.
  핵심 용어와 채점에 들어갈 용어·학자명·작품명은 **굵게** 표시한다.
- 한국어로 쓴다. 번역투를 피하고 짧고 분명하게 쓴다.
- 출력은 요구한 JSON 형식만 낸다. 설명 문장을 JSON 밖에 붙이지 않는다."""


def emphasis_note(meta: dict) -> str:
    """강조·문제예시 한 칸. 옛 저장 데이터의 두 칸 값은 합쳐서 읽는다."""
    parts = [str(meta.get(k) or "").strip() for k in ("emphasis", "exam_info")]
    return "\n".join(part for part in parts if part)


def _meta_block(project: dict) -> str:
    m = project.get("meta", {})
    rows = [("과목", m.get("subject")),
            ("강조·문제예시(선택, 보조)", emphasis_note(m))]
    lines = [f"- {k}: {v}" for k, v in rows if str(v or "").strip()]
    return "\n".join(lines) or "- (입력 없음)"


def _files_block(project: dict) -> str:
    lines = []
    for f in project.get("files", []):
        mark = "꼭 반영" if f.get("priority") else "반영"
        lines.append(f"- {f.get('name')} ({f.get('category')}, {f.get('kind')}, {mark})")
    return "\n".join(lines) or "- (첨부 자료 없음)"


def summary_prompt(project: dict) -> str:
    return f"""대학교 시험기간 정리본을 만든다. 개념은 개념별로 나눠 정리한다.

[첨부 자료 — 이 내용이 기준이다]
{_files_block(project)}

[과목과 강조·문제예시(선택, 보조)]
{_meta_block(project)}

할 일:
1. strategy: 남은 기간에 무엇을 먼저 볼지, 시험 형식에 맞춘 공략법을 쓴다.
   문제예시에 시험 전략이 적혀 있으면 그 전략을 앞부분에 반영한다.
2. concepts: 핵심 개념을 빠짐없이 개념별로 나눈다. importance는 "상/중/하" 중 하나.
   definition은 한 줄 정의로 쓰고, core에는 시험에 자주 나오는 조건·예외·특징을
   3개 이내로 넣는다. 각 개념에 정의, 핵심(core 목록), 왜 중요한지(why), 교수 강조 근거(emphasis_evidence),
   헷갈리는 지점(trap), 관련 개념(related), 나올 법한 출제 형태(likely_form),
   한 줄 암기(memory_line), 스스로 확인할 질문(self_check), 출처(source)를 넣는다.
   강조 포인트와 녹음에서 반복된 개념은 importance를 "상"으로 둔다.
   문제예시에 나온 주제의 개념은 맨 앞에 두고 importance를 "상"으로 하며,
   likely_form에는 문제예시에 적힌 문제 유형을 반영한다.
3. tables: 헷갈리기 쉬운 비슷한 개념끼리 공통점과 차이점을 표로 정리한다.
   비교하면 외워지는 분류도 표로 만든다. 없으면 빈 목록.
4. essay_outlines: 서술형·논술형이 나올 법한 주제마다 논리 구조를 쓴다.
   thesis에는 원인/배경에서 전개/과정으로 이어지는 흐름을,
   points에는 결과/의의와 근거·예시, 답안에 꼭 들어가야 할 필수 키워드 3~5개를,
   conclusion에는 예상 서술형 질문에 대한 답안 뼈대 핵심 문장을 쓴다.
   예상 질문은 전체에서 3개 안팎을 골라 답안 뼈대를 만든다.
   줄글로 길게 늘이지 말고 논리 흐름이 한눈에 보이게 끊어서 쓴다.
   문제예시에 서술형·논술형과 문제 예시가 있으면 그 주제로 답안 틀을 먼저 만들고 비중을 높인다.
   문제예시 유형이 객관식·개념 문제면 concepts와 tables, confusing_points 비중을 높인다.
5. checklist: 시험 전날 확인할 목록을 쓴다. 문제예시의 시험 전략이 있으면 반영한다.
6. confusing_points: 자주 틀리는 구분, 함정, 비슷한 개념의 차이를 모은다.
   오답 선지 주의 포인트도 여기에 넣는다: 말장난이나 조건 바꾸기로
   꼬아 내기 좋은 부분은 detail에 어떻게 꼬는지, tip에 구분 요령을 쓴다.
   문제예시에 나온 주제와 헷갈리는 지점을 먼저 넣는다.
   각 항목에 title(무엇과 무엇을 헷갈리는지), detail(차이와 왜 헷갈리는지),
   concepts(관련 개념 이름 목록), tip(구분하는 요령 한 줄)을 넣는다.

{COMMON_RULES}"""


def questions_prompt(project: dict, options: dict) -> str:
    summary = project.get("summary") or {}
    concepts = summary.get("concepts") or []
    concept_lines = "\n".join(
        f"- {c.get('name')} (중요도 {c.get('importance')}): {c.get('definition', '')}"
        for c in concepts if isinstance(c, dict)
    ) or "- (개념 정리 없음. 첨부 자료와 강조 포인트로 만든다.)"
    count = max(1, min(50, int(options.get("count") or 10)))
    difficulty = options.get("difficulty") or "보통"
    qtype = {"혼합": "혼합형", "객관식": "개념 문제"}.get(
        options.get("qtype") or "혼합형", options.get("qtype") or "혼합형")
    focus = options.get("focus") or ""
    return f"""대학교 시험 대비 문제은행을 만든다.

[과목과 강조·문제예시(선택, 보조)]
{_meta_block(project)}

[개념 목록]
{concept_lines}

[만들 문제]
- 개수: {count}개
- 난이도: {difficulty}
- 유형: {qtype}
- 집중할 개념: {focus or "전체에서 골고루"}

난이도 기준:
- 쉬움: 정의를 그대로 묻는다.
- 보통: 개념을 구분하거나 예를 고르게 한다.
- 어려움: 두 개념을 비교하거나 낯선 사례에 적용하게 한다. 오답 선택지도 그럴듯하게 만든다.
- 교수 스타일: 강조 포인트와 기출 형식을 따라, 수업에서 다룬 예시와 표현을 쓴다.

유형 기준 (고른 유형대로만 만든다):
- 혼합형: 객관식·단답·빈칸·참거짓·서술형을 섞고, 논술형도 한두 개 넣는다.
- 개념 문제: 객관식 중심(선택지 5개, 정답 하나, answer는 정답 번호 1~5를 문자열로).
  빈칸("____" 표시)과 참거짓(answer는 "참" 또는 "거짓")을 조금 섞어도 된다.
- 서술형: 짧은 설명 답(3~5문장)을 요구한다. answer에 모범 답안 뼈대,
  explanation에 채점 기준(핵심 개념 정확도와 근거)을 적는다.
- 논술형: 여러 문단으로 주장과 근거를 펼치는 긴 답을 요구한다. 찬반·비교·평가처럼
  입장을 정해 논증할 수 있는 물음을 낸다. answer에 주장-근거-마무리 뼈대,
  explanation에 채점 기준(논리 구성, 근거의 충분함, 개념 정확도)을 적는다.
- 단답형: 단답(answer에 핵심 답을 짧게) 중심으로, 빈칸을 조금 섞어도 된다.
choices는 객관식이 아니면 빈 목록. type에는 실제 유형(객관식/단답/빈칸/참거짓/서술형/논술형)을 적는다.

문제예시에 문제 예시 주제가 있으면 그 주제로 문제를 우선 출제하고,
문제 유형이 적혀 있으면 고른 유형 안에서 그 유형의 비중을 높인다.
각 문제에 concept(개념 이름), type, difficulty, question, choices, answer,
explanation(왜 그 답인지), source(근거 자료와 위치)를 넣는다.
정답이 하나로 정해지는지 스스로 검산한 뒤 낸다.

{COMMON_RULES}"""


def transcribe_prompt(project: dict, file_name: str) -> str:
    return f"""강의 녹음을 전사한다. 파일 이름은 {file_name}이다.

[과목과 강조·문제예시(선택, 보조)]
{_meta_block(project)}

할 일:
1. segments: 시간 구간별로 나눠 전사한다. time은 "12:34" 형식의 시작 시간.
   교수님이 중요하다고 말하거나, 반복하거나, 시험을 언급한 구간은 emphasis를 true로 하고
   note에 그 이유를 짧게 적는다. 알아듣기 어려운 말은 [불명확]으로 표시한다.
   없는 말을 지어내지 않는다.
2. emphasis_points: 강조 구간에서 뽑은 핵심 포인트를 목록으로 쓴다.
3. summary: 강의 전체를 다섯 문장 안으로 요약한다.

{COMMON_RULES}"""


def reshape_prompt(project: dict, options: dict) -> str:
    import json as _json
    instruction = str(options.get("instruction") or "").strip()
    summary = project.get("summary") or {}
    return f"""이미 만든 정리본을 사용자의 지시대로 다시 구성한다.

[과목과 강조·문제예시(선택, 보조)]
{_meta_block(project)}

[지금 정리본]
{_json.dumps(summary, ensure_ascii=False)}

[사용자 지시]
{instruction}

할 일:
- 지시를 따르되, 지금 정리본에 있는 사실만 쓴다. 없는 내용을 새로 지어내지 않는다.
- "개념별로" 지시면 개념을 더 잘게 나누거나 합쳐 개념 카드로 다시 정리한다.
- "표로 비교" 지시면 tables에 비교표를 채우고 개념 카드는 핵심만 남긴다.
- "서술형 답안 틀" 지시면 essay_outlines를 채운다.
- 각 개념의 출처(source)는 지금 정리본의 것을 그대로 유지한다.
- 출력 형식은 정리본과 같다: strategy, concepts, tables, essay_outlines, checklist,
  confusing_points(자주 틀리는 구분·함정·비슷한 개념 차이: title, detail, concepts, tip).
  지금 정리본에 confusing_points가 없으면 개념들의 trap과 related를 보고 새로 만든다.

{COMMON_RULES}"""


def grade_essay_prompt(project: dict, options: dict) -> str:
    question = options.get("_question") or {}
    student = str(options.get("answer_text") or "").strip()
    if question.get("type") == "논술형":
        kind = "논술형"
        criteria = """논술형 채점 기준:
- 주장: 입장이 분명하고 물음에 답하는가.
- 근거: 주장을 받치는 근거가 충분하고 자료·개념과 맞는가.
- 논리 구성: 서론-본론-결론 흐름이 자연스럽고 문단 사이 연결이 맞는가.
- 개념 정확도: 핵심 개념을 틀리지 않게 썼는가. 틀린 개념이 있으면 크게 감점한다.
한두 문장뿐인 답안은 논술형으로 보지 않고 낮게 준다."""
    else:
        kind = "서술형"
        criteria = """서술형 채점 기준:
- 핵심 개념을 정확히 썼는가, 근거를 함께 들었는가가 중심이다.
- 짧아도 핵심과 근거가 다 있으면 높게 준다."""
    return f"""{kind} 답안을 채점한다.

[과목과 강조·문제예시(선택, 보조)]
{_meta_block(project)}

[문제]
- 개념: {question.get("concept", "")}
- 문제: {question.get("question", "")}
- 모범 답안 뼈대: {question.get("answer", "")}
- 채점 기준: {question.get("explanation", "")}

[학생 답안]
{student}

{criteria}

할 일:
1. score: 0~100 정수. 핵심 개념을 맞게 썼으면 높게, 틀린 내용을 썼으면 낮게 준다.
   빈 답안이나 문제와 무관한 답안은 0점이다.
2. correct_points: 학생이 맞게 쓴 핵심을 짧게 목록으로 쓴다.
3. missing_points: 빠졌거나 틀린 핵심을 짧게 목록으로 쓴다.
4. model_answer: 모범 답안을 학생이 그대로 외울 수 있게 완성된 문장으로 쓴다.
5. comment: 한두 문장으로 총평을 쓴다.

{COMMON_RULES}"""


def plan_prompt(project: dict, options: dict) -> str:
    summary = project.get("summary") or {}
    concepts = summary.get("concepts") or []
    weak = [name for name, done in (project.get("mastered") or {}).items() if not done]
    attempts = project.get("attempts") or {}
    wrong = sum(1 for a in attempts.values() if isinstance(a, dict) and a.get("correct") is False)
    concept_lines = "\n".join(
        f"- {c.get('name')} (중요도 {c.get('importance')})" for c in concepts if isinstance(c, dict)
    ) or "- (개념 정리 없음)"
    return f"""시험까지 남은 기간의 공부 계획을 짠다.

[과목과 강조·문제예시(선택, 보조)]
{_meta_block(project)}

[개념 목록]
{concept_lines}

- 아직 못 외운 개념: {", ".join(weak) if weak else "기록 없음"}
- 틀린 문제 수: {wrong}개
- 오늘 날짜: {options.get("today", "")}

할 일:
1. days: 오늘부터 시험 전날까지 날짜별로 나눈다. 각 날에 목표(goal)와 할 일(tasks)을 넣는다.
   하루에 무리 없는 분량으로 잡고, 중요도 "상" 개념을 앞에 둔다.
   마지막 이틀은 새 개념보다 문제 풀이와 오답 복습에 쓴다.
2. last_day: 시험 당일 아침에 볼 것만 짧게 쓴다.
3. warnings: 시간이 모자라면 버릴 것과 지킬 것을 분명히 쓴다.

{COMMON_RULES}"""


def _s(**props):
    return {"type": "OBJECT", "properties": props, "required": list(props)}


def _arr(item):
    return {"type": "ARRAY", "items": item}


STR = {"type": "STRING"}
STR_LIST = _arr(STR)
BOOL = {"type": "BOOLEAN"}

SUMMARY_SCHEMA = _s(
    strategy=STR,
    concepts=_arr(_s(
        name=STR, importance=STR, definition=STR, core=STR_LIST, why=STR,
        emphasis_evidence=STR, trap=STR, related=STR_LIST, likely_form=STR,
        memory_line=STR, self_check=STR, source=STR,
    )),
    tables=_arr(_s(title=STR, headers=STR_LIST, rows=_arr(STR_LIST))),
    essay_outlines=_arr(_s(topic=STR, thesis=STR, points=STR_LIST, conclusion=STR)),
    checklist=STR_LIST,
    confusing_points=_arr(_s(title=STR, detail=STR, concepts=STR_LIST, tip=STR)),
)

QUESTIONS_SCHEMA = _s(questions=_arr(_s(
    concept=STR, type=STR, difficulty=STR, question=STR, choices=STR_LIST,
    answer=STR, explanation=STR, source=STR,
)))

TRANSCRIPT_SCHEMA = _s(
    segments=_arr(_s(time=STR, text=STR, emphasis=BOOL, note=STR)),
    emphasis_points=STR_LIST,
    summary=STR,
)

GRADE_SCHEMA = _s(
    score={"type": "INTEGER"},
    correct_points=STR_LIST,
    missing_points=STR_LIST,
    model_answer=STR,
    comment=STR,
)

PLAN_SCHEMA = _s(
    days=_arr(_s(date=STR, label=STR, goal=STR, tasks=STR_LIST)),
    last_day=STR_LIST,
    warnings=STR_LIST,
)

SCHEMAS = {
    "summary": SUMMARY_SCHEMA,
    "questions": QUESTIONS_SCHEMA,
    "transcribe": TRANSCRIPT_SCHEMA,
    "plan": PLAN_SCHEMA,
    "reshape": SUMMARY_SCHEMA,
    "grade_essay": GRADE_SCHEMA,
}


def prompt_for(action: str, project: dict, options: dict, file_name: str = "") -> str:
    if action == "summary":
        return summary_prompt(project)
    if action == "questions":
        return questions_prompt(project, options)
    if action == "transcribe":
        return transcribe_prompt(project, file_name)
    if action == "plan":
        return plan_prompt(project, options)
    if action == "reshape":
        return reshape_prompt(project, options)
    if action == "grade_essay":
        return grade_essay_prompt(project, options)
    raise ValueError(f"알 수 없는 작업입니다: {action}")


def dumps_for_test() -> str:
    return json.dumps(SCHEMAS, ensure_ascii=False)
