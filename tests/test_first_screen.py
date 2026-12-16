"""첫 화면과 다크 모드 토글 위치.

- 과목이 없으면 "이름 없는 과목"을 자동 생성하지 않고 과목 추가가 첫 화면이다.
- 다크 모드 토글은 상단에 없고 설정 화면에만 있다.
"""
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def read(rel):
    return (ROOT / rel).read_text(encoding="utf-8")


class FirstScreenTest(unittest.TestCase):
    def test_no_auto_unnamed_subject(self):
        app = read("static/js/app.js")
        self.assertNotIn('newProject("")', app)
        settings = read("static/js/views/settings.js")
        self.assertNotIn("const fresh = newProject();\n        state.projects = [fresh];",
                         settings)

    def test_add_subject_is_first_screen(self):
        app = read("static/js/app.js")
        self.assertIn("renderAddSubject", app)
        self.assertIn("과목 추가", app)
        self.assertIn('id="new-subject-name"', app)
        self.assertIn('if (!project && state.view !== "settings")', app)

    def test_theme_toggle_only_in_settings(self):
        app = read("static/js/app.js")
        self.assertNotIn("theme-quick", app)
        self.assertNotIn("🌙", app)
        settings = read("static/js/views/settings.js")
        self.assertIn('id="theme-seg"', settings)
        self.assertIn('data-value="dark"', settings)


if __name__ == "__main__":
    unittest.main()
