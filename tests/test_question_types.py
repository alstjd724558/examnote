import unittest
from pathlib import Path

from examnote.demo import demo_grade, demo_questions
from examnote.prompts import grade_essay_prompt, questions_prompt

ROOT = Path(__file__).resolve().parent.parent
PROJECT = {"meta": {"subject": "현대시론"}, "summary": {"concepts": []}}


class QuestionTypeTest(unittest.TestCase):
    def test_prompt_lists_five_types_and_argument_rules(self):
        # 속도를 위해 고른 유형 기준만 넣는다. 다섯 유형 모두 각자 기준이 나와야 한다.
        for name in ("혼합형", "개념 문제", "서술형", "논술형", "단답형"):
            self.assertIn(f"유형 기준 (고른 유형대로만): {name}",
                          questions_prompt(PROJECT, {"qtype": name}))
        prompt = questions_prompt(PROJECT, {"qtype": "논술형", "difficulty": "어려움"})
        self.assertIn("여러 문단", prompt)
        self.assertIn("주장", prompt)
        self.assertIn("난이도: 어려움", prompt)

    def test_legacy_qtype_names_mapped(self):
        self.assertIn("유형: 혼합형", questions_prompt(PROJECT, {"qtype": "혼합"}))
        self.assertIn("유형: 개념 문제", questions_prompt(PROJECT, {"qtype": "객관식"}))

    def test_demo_questions_differ_by_type(self):
        def types(qtype, count=10):
            result = demo_questions(PROJECT, {"qtype": qtype, "count": count})
            return [q["type"] for q in result["questions"]]

        self.assertEqual(set(types("서술형")), {"서술형"})
        self.assertEqual(set(types("논술형")), {"논술형"})
        self.assertTrue(set(types("단답형")) <= {"단답", "빈칸"})
        concept = types("개념 문제")
        self.assertGreater(concept.count("객관식"), len(concept) // 2)
        mixed = set(types("혼합형", 12))
        self.assertTrue({"객관식", "단답", "서술형", "논술형"} <= mixed)
        self.assertEqual(set(types("혼합")), set(types("혼합형")))

    def test_argument_grading_criteria(self):
        prompt = grade_essay_prompt(PROJECT, {
            "_question": {"type": "논술형", "concept": "토속어",
                          "question": "논하시오", "answer": "뼈대",
                          "explanation": "기준"},
            "answer_text": "주장이다. 근거는 이렇다.",
        })
        self.assertIn("논술형 답안을 채점", prompt)
        for word in ("주장", "근거", "논리 구성", "개념 정확도"):
            self.assertIn(word, prompt)
        short = grade_essay_prompt(PROJECT, {
            "_question": {"type": "서술형", "question": "설명하시오"},
            "answer_text": "답",
        })
        self.assertIn("서술형 답안을 채점", short)

    def test_demo_argument_grade_needs_longer_answer(self):
        answer = "가" * 100
        essay = demo_grade(PROJECT, {"answer_text": answer,
                                     "_question": {"type": "서술형"}})
        argument = demo_grade(PROJECT, {"answer_text": answer,
                                        "_question": {"type": "논술형"}})
        self.assertGreater(essay["score"], argument["score"])

    def test_quiz_screen_offers_type_difficulty_count(self):
        js = (ROOT / "static/js/views/questions.js").read_text(encoding="utf-8")
        for name in ("혼합형", "개념 문제", "서술형", "논술형", "단답형",
                     "쉬움", "보통", "어려움", "교수 스타일", "[5, 10, 20, 30]",
                     "바로 풀기", "주제별로 풀기"):
            self.assertIn(name, js)
        self.assertIn('q.type === "논술형"', js)

    def test_local_prompts_and_demo_match(self):
        prompts = (ROOT / "static/js/prompts.js").read_text(encoding="utf-8")
        demo = (ROOT / "static/js/demo.js").read_text(encoding="utf-8")
        for name in ("혼합형", "개념 문제", "논술형", "단답형"):
            self.assertIn(name, prompts)
            self.assertIn(name, demo)
        self.assertIn("논리 구성", prompts)
        self.assertIn("서론-본론-결론 구성", demo)


if __name__ == "__main__":
    unittest.main()
