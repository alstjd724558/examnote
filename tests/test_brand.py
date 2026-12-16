import json
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TAGLINE = "발등에 불 떨어진 사람들을 위해"


class BrandTest(unittest.TestCase):
    """앱 이름은 발등, 아이콘은 파랑 바탕에 하얀 펼친 책과 불꽃."""

    def read(self, rel):
        return (ROOT / rel).read_text(encoding="utf-8")

    def test_app_name_is_baldeung(self):
        self.assertIn("<title>발등</title>", self.read("static/index.html"))
        manifest = json.loads(self.read("static/manifest.webmanifest"))
        self.assertEqual(manifest["name"], "발등")
        self.assertEqual(manifest["short_name"], "발등")
        self.assertEqual(manifest["description"], TAGLINE)
        config = json.loads(self.read("mobile/capacitor.config.json"))
        self.assertEqual(config["appName"], "발등")
        # 패키지 이름은 기존 설치·데이터 유지를 위해 그대로
        self.assertEqual(config["appId"], "kr.examnote.app")
        self.assertIn("발등", self.read("static/js/app.js"))
        self.assertIn("BALDEUNG", self.read("static/js/app.js"))
        self.assertNotIn("벼락", self.read("static/js/app.js"))
        self.assertNotIn("시험노트 AI", self.read("static/js/app.js"))
        self.assertIn(TAGLINE, self.read("README.md"))
        self.assertIn(TAGLINE, self.read("store/스토어_등록_초안.txt"))
        strings = self.read("mobile/android/app/src/main/res/values/strings.xml")
        self.assertIn('<string name="app_name">발등</string>', strings)
        self.assertIn('<string name="package_name">kr.examnote.app</string>', strings)

    def test_icon_is_blue_with_open_book_and_flame(self):
        svg = self.read("static/icon.svg")
        self.assertIn('viewBox="0 0 120 120"', svg)
        self.assertIn('fill="#0B6CF2"', svg)
        self.assertIn(
            "M24 92c12-8 24-8 36 0 12-8 24-8 36 0V40c-12-8-24-8-36 0-12-8-24-8-36 0z",
            svg,
        )
        self.assertIn(
            "M86 12c3 9-6 12-6 19a9 9 0 0 0 18 0c0-5-3-7-5-11-3 3-4 5-4 7-3-5-4-10-3-15z",
            svg,
        )
        background = self.read(
            "mobile/android/app/src/main/res/values/ic_launcher_background.xml"
        )
        self.assertIn("#0B6CF2", background)

    def test_store_icons_exist(self):
        for size in (512, 1024):
            path = ROOT / f"store/icon-{size}.png"
            self.assertTrue(path.exists(), str(path))
            self.assertGreater(path.stat().st_size, 1000)


if __name__ == "__main__":
    unittest.main()
