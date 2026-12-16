"""정리본 이름: 과목 추가 때 정한 이름이 기본값, 자료 탭에서 바꿀 수 있다.

사용자 지적: "과목 추가했지? 근데 과목이름이 또있어. 정리본 이름이 낫겠다"
정리본 이름은 정리본 화면 제목과 PDF 파일 이름(인쇄 화면 제목)에 쓴다.
예전 저장 데이터에 정리본 이름이 없으면 과목 이름을 쓴다.
"""
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from examnote.exporters import printable_html, summary_markdown  # noqa: E402


def read(rel):
    return (ROOT / rel).read_text(encoding="utf-8")


def project(meta):
    return {"meta": meta, "summary": {"strategy": "공략", "concepts": []}}


class SummaryTitleTest(unittest.TestCase):
    def test_materials_has_summary_title_not_subject(self):
        materials = read("static/js/views/materials.js")
        self.assertIn('field("정리본 이름"', materials)
        self.assertIn('textInput("summary_title", m.summary_title || m.subject || ""',
                      materials)
        self.assertNotIn('field("과목 이름"', materials)
        self.assertNotIn('textInput("subject"', materials)

    def test_new_project_defaults_to_subject(self):
        state = read("static/js/state.js")
        self.assertIn("summary_title: subject", state)

    def test_summary_screen_and_pdf_use_title(self):
        summary = read("static/js/views/summary.js")
        self.assertIn("summaryTitle(project)", summary)
        exporters = read("static/js/exporters.js")
        self.assertIn("<title>${escHtml(summaryTitle(project))}</title>", exporters)
        self.assertIn("<h1>${escHtml(summaryTitle(project))}</h1>", exporters)
        utils = read("static/js/utils.js")
        self.assertIn("meta.summary_title", utils)
        self.assertIn("meta.subject", utils)  # 없으면 과목 이름

    def test_python_exporters_custom_title(self):
        p = project({"subject": "현대한국시론",
                     "summary_title": "현대한국시론 기말 정리본"})
        self.assertTrue(summary_markdown(p).startswith("# 현대한국시론 기말 정리본"))
        self.assertIn("<title>현대한국시론 기말 정리본</title>", printable_html(p))

    def test_python_exporters_fallback_to_subject(self):
        # 예전 저장 데이터: summary_title 없음
        p = project({"subject": "현대한국시론"})
        self.assertTrue(summary_markdown(p).startswith("# 현대한국시론\n"))
        self.assertIn("<title>현대한국시론</title>", printable_html(p))
        # 빈 값이어도 과목 이름
        p = project({"subject": "현대한국시론", "summary_title": "  "})
        self.assertIn("<title>현대한국시론</title>", printable_html(p))


if __name__ == "__main__":
    unittest.main()
