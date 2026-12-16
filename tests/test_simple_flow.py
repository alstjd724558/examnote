"""단순화 구조 회귀 테스트.

흐름: 과목 선택 > 업로드 > 정리본 PDF/개념 모아보기 > 문제은행 퀴즈.
화면은 자료/정리본/문제은행 세 개 + 작은 설정만 남는다.
"""
import tempfile
import unittest
from pathlib import Path

from examnote.ai_service import AiService, normalize_result
from examnote.config import SettingsStore
from examnote.demo import demo_result
from examnote.prompts import SCHEMAS, prompt_for
from examnote.store import ProjectStore

ROOT = Path(__file__).resolve().parent.parent


def make_project(**overrides):
    project = {
        "id": "test1234",
        "meta": {"subject": "현대한국시론", "emphasis": "백석"},
        "files": [], "summary": None, "summary_prev": None,
        "questions": [], "attempts": {}, "mastered": {},
        "transcript": None, "transcripts": {}, "plan": None, "plan_done": {},
    }
    project.update(overrides)
    return project


class SimpleFlowBackendTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        base = Path(self.tmp.name)
        self.store = ProjectStore(base)
        self.ai = AiService(self.store, SettingsStore(base))
        self.project = make_project()
        self.store.upsert(self.project)

    def tearDown(self):
        self.tmp.cleanup()

    def test_build_all_demo_makes_summary_and_quiz(self):
        result = self.ai.run(self.project, "build_all", {"demo": True, "count": 10})
        self.assertTrue(result["summary"]["concepts"])
        self.assertTrue(result["summary"]["confusing_points"])
        self.assertEqual(len(result["questions"]), 10)
        types = {q["type"] for q in result["questions"]}
        self.assertIn("객관식", types)
        self.assertIn("서술형", types)
        saved = self.store.get("test1234")
        self.assertEqual(len(saved["questions"]), 10)
        self.assertTrue(all(q.get("id") for q in saved["questions"]))

    def test_build_all_replaces_old_questions(self):
        self.ai.run(self.project, "build_all", {"demo": True, "count": 10})
        old_ids = {q["id"] for q in self.store.get("test1234")["questions"]}
        project = self.store.get("test1234")
        project["attempts"] = {next(iter(old_ids)): {"correct": True}}
        self.store.upsert(project)
        self.ai.run(self.store.get("test1234"), "build_all",
                    {"demo": True, "force": True, "count": 5})
        saved = self.store.get("test1234")
        self.assertEqual(len(saved["questions"]), 5)
        self.assertFalse(old_ids & {q["id"] for q in saved["questions"]})
        self.assertEqual(saved["attempts"], {})

    def test_reshape_demo_keeps_previous(self):
        self.ai.run(self.project, "build_all", {"demo": True})
        project = self.store.get("test1234")
        result = self.ai.run(project, "reshape",
                             {"demo": True, "instruction": "표로 비교해줘"})
        self.assertIn("표로 비교해줘", result["strategy"])
        saved = self.store.get("test1234")
        self.assertIsNotNone(saved["summary_prev"])
        self.assertTrue(saved["summary"]["confusing_points"])

    def test_reshape_needs_summary_and_instruction(self):
        with self.assertRaises(ValueError):
            self.ai.run(self.project, "reshape",
                        {"demo": True, "instruction": "개념별로"})
        self.ai.run(self.project, "build_all", {"demo": True})
        with self.assertRaises(ValueError):
            self.ai.run(self.store.get("test1234"), "reshape",
                        {"demo": True, "instruction": "  "})

    def test_grade_essay_demo_stores_attempt(self):
        self.ai.run(self.project, "build_all", {"demo": True, "count": 10})
        project = self.store.get("test1234")
        essay = next(q for q in project["questions"] if q["type"] == "서술형")
        result = self.ai.run(project, "grade_essay", {
            "demo": True, "question_id": essay["id"],
            "answer_text": "강조 포인트와 이어지고 비슷한 개념과 구분되기 때문에 중요합니다. " * 3,
        })
        self.assertGreaterEqual(result["score"], 60)
        self.assertTrue(result["model_answer"])
        attempt = self.store.get("test1234")["attempts"][essay["id"]]
        self.assertTrue(attempt["correct"])
        self.assertEqual(attempt["grade"]["score"], result["score"])

    def test_grade_unknown_question_rejected(self):
        with self.assertRaises(ValueError):
            self.ai.run(self.project, "grade_essay",
                        {"demo": True, "question_id": "nope", "answer_text": "답"})

    def test_grade_normalize_clamps_score(self):
        result = normalize_result("grade_essay", {"score": 150})
        self.assertEqual(result["score"], 100)
        result = normalize_result("grade_essay", {"score": "x"})
        self.assertEqual(result["score"], 0)

    def test_old_summary_without_confusing_points_still_works(self):
        old = demo_result("summary", self.project, {})
        old.pop("confusing_points")
        project = make_project(summary=old)
        self.store.upsert(project)
        result = self.ai.run(self.store.get("test1234"), "reshape", {
            "demo": True,
            "instruction": "자주 틀리는 구분을 헷갈리는 포인트로 모아줘.",
        })
        self.assertTrue(result["confusing_points"])

    def test_schemas_and_prompts_cover_new_actions(self):
        for action in ("reshape", "grade_essay"):
            self.assertIn(action, SCHEMAS)
        self.assertIn("confusing_points",
                      SCHEMAS["summary"]["properties"])
        project = make_project(summary={"concepts": []})
        self.assertIn("표로 비교", prompt_for(
            "reshape", project, {"instruction": "표로 비교해줘"}))
        grade_prompt = prompt_for("grade_essay", project, {
            "answer_text": "내 답",
            "_question": {"concept": "백석", "question": "설명하시오",
                          "answer": "뼈대", "explanation": "기준"}})
        self.assertIn("내 답", grade_prompt)
        self.assertIn("설명하시오", grade_prompt)


class SimpleFlowUiTest(unittest.TestCase):
    def read(self, rel):
        return (ROOT / rel).read_text(encoding="utf-8")

    def test_only_three_screens_plus_settings(self):
        ui = self.read("static/js/ui.js")
        for menu_id in ("materials", "summary", "questions", "settings"):
            self.assertIn(f'id: "{menu_id}"', ui)
        for gone in ("transcript", "plan", "concepts"):
            self.assertNotIn(f'id: "{gone}"', ui)
        app = self.read("static/js/app.js")
        for view in ("concepts", "plan", "transcript"):
            self.assertNotIn(f"views/{view}.js", app)

    def test_summary_has_three_views_prompt_and_pdf(self):
        summary = self.read("static/js/views/summary.js")
        for label in ("전체 정리본", "개념별로", "헷갈리는 포인트"):
            self.assertIn(label, summary)
        self.assertIn("reshape-input", summary)
        self.assertIn("PDF로 받기", summary)
        self.assertIn("make-confusing", summary)  # 옛 데이터 안내 + 생성 버튼

    def test_questions_quiz_list_structure(self):
        questions = self.read("static/js/views/questions.js")
        self.assertIn("quiz-split", questions)
        self.assertIn("quiz-list", questions)
        self.assertIn("AI 채점 받기", questions)
        self.assertIn("틀린 개념 모아보기", questions)
        css = self.read("static/css/components.css")
        self.assertIn("@media(max-width:860px)", css)
        self.assertIn(".quiz-list", css)

    def test_questions_list_folded_by_default_and_topic_solving(self):
        questions = self.read("static/js/views/questions.js")
        # 열면 목록은 접힌 상태, 바로 첫 문제부터
        self.assertIn("listOpen: false", questions)
        self.assertIn("quiz.listOpen = false;", questions)
        self.assertIn('id="q-list-toggle"', questions)
        self.assertIn("주제별로 풀기", questions)
        self.assertIn("목록 접기", questions)
        # 목록은 펼쳤을 때만 그린다
        self.assertIn("quiz.listOpen ? `<aside", questions)
        # 주제를 고르면 그 주제 문제만, 전체 풀기로 복귀 가능
        self.assertIn("data-topic", questions)
        self.assertIn("전체 풀기", questions)
        self.assertIn("pool = pool.filter((q) => q.concept === quiz.topic)",
                      questions)
        self.assertIn('quiz.topic = button.dataset.topic;', questions)
        # 모바일 가로 칩에서도 접기/펼치기 (같은 토글 + 미디어 쿼리)
        css = self.read("static/css/components.css")
        self.assertIn(".quiz-split.list-closed", css)
        self.assertIn("@media(max-width:860px)", css)

    def test_materials_simple_and_builds_all(self):
        materials = self.read("static/js/views/materials.js")
        for label in ("정리본 이름", "자료 올리기", "강조·문제예시 (선택)",
                      "지금 바로 녹음하기", "전사 펼쳐 보기"):
            self.assertIn(label, materials)
        self.assertIn('"build_all"', materials)
        # 강조와 문제예시는 한 칸에 선택으로 적는다.
        self.assertEqual(materials.count('textArea("emphasis"'), 1)
        self.assertNotIn('textArea("exam_info"', materials)
        for gone in ("교수 이름", "시험 종류", "오픈북", "시험일",
                     "시험 시간", "하루 공부 시간", "제외 범위", "내 약점",
                     "추가 메모", "수업 PDF 넣기", "강의 녹음 넣기"):
            self.assertNotIn(gone, materials)
        for meta_key in ("professor", "exam_type", "open_book", "exam_date",
                         "exam_time", "scope", "format", "target",
                         "hours_per_day", "excluded", "weakness", "notes"):
            self.assertNotIn(f'textInput("{meta_key}"', materials)
            self.assertNotIn(f'textArea("{meta_key}"', materials)
            self.assertNotIn(f'selectInput("{meta_key}"', materials)
        # 업로드는 하나로 통합: 파일 입력 하나가 PDF·녹음·사진·텍스트를 다 받는다.
        self.assertEqual(materials.count('type="file"'), 1)
        self.assertIn('id="drop-files"', materials)
        for ext in (".pdf", ".png", ".txt", ".csv", "audio/*", ".m4a", ".mp3"):
            self.assertIn(ext, materials)
        # 순서: 정리본 이름 → 자료 올리기 → 강조·문제예시(선택) → 만들기
        order = [materials.index(label) for label in
                 ('field("정리본 이름"', "자료 올리기</h2>",
                  "강조·문제예시 (선택)</h2>", "만들기</h2>")]
        self.assertEqual(order, sorted(order))

    def test_prompts_use_subject_and_emphasis_only(self):
        for path in ("static/js/prompts.js", "examnote/prompts.py"):
            prompts = self.read(path)
            self.assertIn("[과목과 강조·문제예시(선택, 보조)]", prompts)
            self.assertNotIn("[시험 정보]", prompts)
            for gone in ("m.professor", "m.exam_date", "m.hours_per_day",
                         'm.get("professor")', 'm.get("exam_date")',
                         'm.get("hours_per_day")', 'm.get("excluded")'):
                self.assertNotIn(gone, prompts)

    def test_sw_cache_lists_new_views_only(self):
        sw = self.read("static/sw.js")
        self.assertIn("./js/views/summary.js", sw)
        for gone in ("concepts.js", "plan.js", "transcript.js"):
            self.assertNotIn(gone, sw)


if __name__ == "__main__":
    unittest.main()
