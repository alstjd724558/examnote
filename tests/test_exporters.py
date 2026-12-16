import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from examnote.demo import demo_questions, demo_summary
from examnote.exporters import anki_csv, printable_html, questions_markdown, summary_markdown


def project():
    base = {"meta": {"subject": "현대한국시론", "exam_date": "2026-12-22"}}
    base["summary"] = demo_summary(base)
    base["questions"] = demo_questions(base, {"count": 3})["questions"]
    for i, q in enumerate(base["questions"]):
        q["id"] = f"q{i}"
    return base


class ExporterTest(unittest.TestCase):
    def test_summary_markdown_has_concepts(self):
        text = summary_markdown(project())
        self.assertIn("샘플 개념 1", text)
        self.assertIn("한 줄 암기", text)

    def test_questions_markdown_answers_toggle(self):
        self.assertIn("정답", questions_markdown(project(), True))
        self.assertNotIn("**정답**", questions_markdown(project(), False))

    def test_anki_csv_rows(self):
        rows = [line for line in anki_csv(project()).splitlines() if line.strip()]
        self.assertGreaterEqual(len(rows), 2)

    def test_printable_html_escapes(self):
        p = project()
        p["meta"]["subject"] = "<script>"
        self.assertNotIn("<script>", printable_html(p).split("<title>")[1].split("</title>")[0])


if __name__ == "__main__":
    unittest.main()
