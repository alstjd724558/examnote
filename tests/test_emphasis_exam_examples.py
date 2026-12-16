"""자료 탭 구조 회귀 테스트.

업로드가 중심이고, 강조·문제예시는 한 칸에 선택으로 적는다.
에브리타임 시험 정보(시험 전략·문제 유형·문제 예시)를 붙여 넣으면
프롬프트가 자료 안에서 주제·유형·전략을 보조로 반영한다.
"""
import unittest
from pathlib import Path

from examnote.prompts import prompt_for

ROOT = Path(__file__).resolve().parent.parent

EMPHASIS = "백석의 방언 사용은 꼭 나온다고 함"
EXAM_INFO = (
    "시험 전략 피피티만 잘 외우면 됨. 문제 유형 논술형. "
    "문제 예시: 용서에 대해 오해하는 것들과 용서가 어려운 이유, 적극적 경청 설명"
)


def make_project(emphasis=EMPHASIS, exam_info=EXAM_INFO):
    meta = {"subject": "심리학으로푸는스트레스", "emphasis": emphasis}
    if exam_info is not None:
        meta["exam_info"] = exam_info
    return {
        "id": "test1234",
        "meta": meta,
        "files": [], "summary": None, "questions": [], "attempts": {},
    }


class EmphasisExamExamplesTest(unittest.TestCase):
    def read(self, rel):
        return (ROOT / rel).read_text(encoding="utf-8")

    def test_materials_has_upload_emphasis_exam_info_only(self):
        materials = self.read("static/js/views/materials.js")
        # 강조와 문제예시는 한 칸, 선택 사항이다.
        self.assertEqual(materials.count('textArea("emphasis"'), 1)
        self.assertNotIn('textArea("exam_info"', materials)
        self.assertIn("강조·문제예시 (선택)</h2>", materials)
        self.assertIn("안 적어도 됩니다", materials)
        self.assertIn("에브리타임 시험 정보", materials)
        self.assertIn('exam_info: ""', self.read("static/js/state.js"))
        # 그 외 입력 칸은 없다: 파일 종류 선택·반영 버튼도 뺐다.
        self.assertNotIn("data-file-category", materials)
        self.assertNotIn("data-file-priority", materials)

    def test_summary_prompt_reads_exam_examples(self):
        prompt = prompt_for("summary", make_project(), {})
        self.assertIn("문제예시", prompt)
        self.assertIn("용서에 대해 오해하는 것들", prompt)
        self.assertIn('importance를 "상"', prompt)
        self.assertIn("그 전략을 앞부분에 반영", prompt)
        self.assertIn("없는 사실·교수 발언·작품 내용을 지어내지 않는다", prompt)
        self.assertIn("헷갈리는 지점을 먼저 넣는다", prompt)
        self.assertIn("답안 틀을 먼저 만들고 비중을 높인다", prompt)

    def test_questions_prompt_prioritises_exam_examples(self):
        prompt = prompt_for("questions", make_project(),
                            {"count": 10, "difficulty": "보통", "qtype": "혼합형"})
        self.assertIn("그 주제로 문제를 우선 출제", prompt)
        self.assertIn("논술형", prompt)

    def test_js_prompt_mirrors_python(self):
        js = self.read("static/js/prompts.js")
        for phrase in ("문제예시", "그 전략을 앞부분에 반영",
                       "그 주제로 문제를 우선 출제",
                       "없는 사실·교수 발언·작품 내용을 지어내지 않는다"):
            self.assertIn(phrase, js)

    def test_default_qtype_from_exam_examples(self):
        utils = self.read("static/js/utils.js")
        self.assertIn("export function defaultQtype", utils)
        self.assertIn('"논술형"', utils)
        self.assertIn("defaultQtype(emphasisNote(project.meta))",
                      self.read("static/js/views/questions.js"))
        self.assertIn("defaultQtype(emphasisNote(current().meta))",
                      self.read("static/js/views/materials.js"))

    def test_old_project_without_exam_info_still_prompts(self):
        prompt = prompt_for("summary", make_project("백석만 강조", None), {})
        self.assertIn("백석만 강조", prompt)


if __name__ == "__main__":
    unittest.main()
