import unittest
from pathlib import Path

from examnote import prompts
from examnote.exporters import printable_html

ROOT = Path(__file__).resolve().parent.parent
PROJECT = {"meta": {"subject": "현대시론", "emphasis": "토속어",
                    "exam_info": "문제 유형 논술형. 문제 예시: 용서"},
           "files": [{"name": "3주차.pdf", "category": "강의자료", "kind": "pdf"}]}

class SummaryRulesTest(unittest.TestCase):
    def test_common_rules_in_both_prompts(self):
        py = prompts.summary_prompt(PROJECT)
        js = (ROOT / "static/js/prompts.js").read_text(encoding="utf-8")
        for text in (py, js):
            self.assertIn("(원문 확인 필요)", text)
            self.assertIn("외부 지식이나 추측은 넣지 않는다", text)
            self.assertIn("개념끼리 연결하는 설명은 허용", text)
            self.assertIn("정의, 공식, 숫자, 날짜, 전제 조건, 예외 조항은 줄이지 말고", text)
            self.assertIn("원래 용어를 그대로", text)
            self.assertIn("**굵게**", text)

    def test_objective_and_essay_formats(self):
        py = prompts.summary_prompt(PROJECT)
        js = (ROOT / "static/js/prompts.js").read_text(encoding="utf-8")
        for text in (py, js):
            self.assertIn("한 줄 정의", text)
            self.assertIn("조건·예외·특징", text)
            self.assertIn("공통점과 차이점", text)
            self.assertIn("오답 선지 주의", text)
            self.assertIn("원인/배경", text)
            self.assertIn("필수 키워드 3~5개", text)
            self.assertIn("예상 서술형 질문", text)

    def test_no_placeholders_for_user(self):
        py = prompts.summary_prompt(PROJECT)
        self.assertIn("현대시론", py)
        self.assertNotIn("[과목명", py)
        self.assertNotIn("붙여넣기", py)

    def test_bold_rendering_screen_and_pdf(self):
        utils = (ROOT / "static/js/utils.js").read_text(encoding="utf-8")
        self.assertIn("export const rich", utils)
        self.assertIn("<strong>$1</strong>", utils)
        summary = (ROOT / "static/js/views/summary.js").read_text(encoding="utf-8")
        self.assertIn("rich(c.definition)", summary)
        project = {"meta": {"subject": "현대시론"},
                   "summary": {"concepts": [{"name": "토속어", "importance": "상",
                                              "definition": "**토속어**는 기억의 장치 <script>"}]}}
        html = printable_html(project)
        self.assertIn("<strong>토속어</strong>", html)
        self.assertNotIn("<script>", html)

if __name__ == "__main__":
    unittest.main()
