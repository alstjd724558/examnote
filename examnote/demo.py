"""API 키 없이 화면을 확인할 수 있는 샘플 결과."""
from __future__ import annotations


def _subject(project: dict) -> str:
    return (project.get("meta", {}).get("subject") or "샘플 과목").strip()


def demo_summary(project: dict) -> dict:
    subject = _subject(project)
    emphasis = (project.get("meta", {}).get("emphasis") or "").strip()
    return {
        "strategy": f"[샘플] {subject} 정리본 예시입니다. API 키를 넣으면 실제 자료로 만듭니다."
                    + (f" 강조 포인트({emphasis})를 맨 앞에 뒀습니다." if emphasis else ""),
        "concepts": [
            {
                "name": "샘플 개념 1", "importance": "상",
                "definition": "개념마다 정의가 여기에 들어갑니다.",
                "core": ["핵심 1", "핵심 2"], "why": "강조 포인트와 이어져서 중요합니다.",
                "emphasis_evidence": "녹음에서 반복 언급", "trap": "비슷한 개념과 헷갈리기 쉽습니다.",
                "related": ["샘플 개념 2"], "likely_form": "서술형 비교",
                "memory_line": "한 줄로 외우는 문장", "self_check": "스스로 답해 볼 질문",
                "source": "샘플 자료 3쪽",
            },
            {
                "name": "샘플 개념 2", "importance": "중",
                "definition": "두 번째 개념의 정의입니다.",
                "core": ["핵심 1"], "why": "개념 1과 비교해 나옵니다.",
                "emphasis_evidence": "", "trap": "예외 조건을 놓치기 쉽습니다.",
                "related": ["샘플 개념 1"], "likely_form": "단답",
                "memory_line": "한 줄 암기", "self_check": "확인 질문",
                "source": "샘플 자료 5쪽",
            },
        ],
        "tables": [{
            "title": "개념 1과 개념 2 비교",
            "headers": ["구분", "개념 1", "개념 2"],
            "rows": [["정의", "…", "…"], ["예시", "…", "…"]],
        }],
        "essay_outlines": [{
            "topic": "예상 서술형 주제", "thesis": "주장 한 문장",
            "points": ["근거 1", "근거 2"], "conclusion": "마무리 한 문장",
        }],
        "checklist": ["개념 카드 다시 보기", "오답만 다시 풀기", "강조 구간 다시 듣기"],
        "confusing_points": [{
            "title": "샘플 개념 1과 샘플 개념 2 구분",
            "detail": "[샘플] 두 개념은 비슷해 보이지만 강조 포인트와 이어지는 쪽은 개념 1입니다.",
            "concepts": ["샘플 개념 1", "샘플 개념 2"],
            "tip": "강조 근거가 붙은 쪽이 개념 1입니다.",
        }],
    }


def demo_questions(project: dict, options: dict) -> dict:
    count = max(1, min(20, int(options.get("count") or 10)))
    difficulty = options.get("difficulty") or "보통"
    qtype = options.get("qtype") or "혼합"
    questions = []
    for i in range(count):
        essay = qtype == "서술형" or (qtype == "혼합" and i % 4 == 3)
        if essay:
            questions.append({
                "concept": "샘플 개념 1", "type": "서술형", "difficulty": difficulty,
                "question": f"[샘플 서술형 {i + 1}] 샘플 개념 1이 왜 중요한지, 핵심 두 가지를 들어 설명하시오.",
                "choices": [],
                "answer": "강조 포인트와 이어진다는 점, 비슷한 개념과 구분된다는 점을 쓴다.",
                "explanation": "채점 기준: 핵심 두 가지를 각각 근거와 함께 쓰면 만점.",
                "source": "샘플 자료",
            })
        else:
            questions.append({
                "concept": "샘플 개념 1", "type": "객관식", "difficulty": difficulty,
                "question": f"[샘플 문제 {i + 1}] API 키를 넣으면 실제 자료로 문제가 만들어집니다. 정답은 1번입니다.",
                "choices": ["정답", "오답 1", "오답 2", "오답 3", "오답 4"],
                "answer": "1", "explanation": "샘플 해설입니다.", "source": "샘플 자료",
            })
    return {"questions": questions}


def demo_reshape(project: dict, options: dict) -> dict:
    import copy
    summary = copy.deepcopy(project.get("summary") or demo_summary(project))
    instruction = str(options.get("instruction") or "").strip()
    if not summary.get("confusing_points"):
        summary["confusing_points"] = demo_summary(project)["confusing_points"]
    summary["strategy"] = (f"[샘플] 지시({instruction})대로 다시 구성한 예시입니다. "
                           "API 키를 넣으면 실제 정리본을 다시 구성합니다.")
    return summary


def demo_grade(project: dict, options: dict) -> dict:
    answer = str(options.get("answer_text") or "").strip()
    question = options.get("_question") or {}
    if not answer:
        score = 0
    elif len(answer) < 20:
        score = 30
    elif len(answer) < 60:
        score = 60
    else:
        score = 80
    return {
        "score": score,
        "correct_points": ["[샘플] 핵심을 짚은 부분"] if score else [],
        "missing_points": ["[샘플] 근거를 함께 쓰면 더 좋습니다."],
        "model_answer": question.get("answer") or "모범 답안이 여기에 들어갑니다.",
        "comment": "[샘플] API 키를 넣으면 AI가 실제 답안을 채점합니다.",
    }


def demo_transcript(project: dict, file_name: str) -> dict:
    return {
        "segments": [
            {"time": "00:00", "text": "[샘플 전사] API 키를 넣으면 실제 녹음을 전사합니다.",
             "emphasis": False, "note": ""},
            {"time": "12:34", "text": "이 부분은 시험에 꼭 나옵니다. (샘플)",
             "emphasis": True, "note": "시험 언급"},
        ],
        "emphasis_points": ["샘플 강조 포인트"],
        "summary": f"[샘플] {file_name} 전사 예시입니다.",
    }


def demo_plan(project: dict, options: dict) -> dict:
    return {
        "days": [
            {"date": options.get("today", ""), "label": "오늘", "goal": "중요도 상 개념 끝내기",
             "tasks": ["개념 카드 외우기", "문제 15개 풀기"]},
            {"date": "", "label": "시험 전날", "goal": "오답 복습",
             "tasks": ["틀린 문제만 다시 풀기", "강조 구간 다시 듣기"]},
        ],
        "last_day": ["한 줄 암기만 훑기"],
        "warnings": ["시간이 모자라면 중요도 하 개념부터 버리십시오."],
    }


def demo_result(action: str, project: dict, options: dict, file_name: str = "") -> dict:
    if action == "summary":
        return demo_summary(project)
    if action == "questions":
        return demo_questions(project, options)
    if action == "transcribe":
        return demo_transcript(project, file_name)
    if action == "plan":
        return demo_plan(project, options)
    if action == "reshape":
        return demo_reshape(project, options)
    if action == "grade_essay":
        return demo_grade(project, options)
    raise ValueError(f"알 수 없는 작업입니다: {action}")
