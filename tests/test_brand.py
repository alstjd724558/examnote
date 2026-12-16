import json
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


class BrandTest(unittest.TestCase):
    """앱 이름은 벼락, 아이콘은 남색 바탕에 파랑 번개."""

    def read(self, rel):
        return (ROOT / rel).read_text(encoding="utf-8")

    def test_app_name_is_byeorak(self):
        self.assertIn("<title>벼락</title>", self.read("static/index.html"))
        manifest = json.loads(self.read("static/manifest.webmanifest"))
        self.assertEqual(manifest["name"], "벼락")
        self.assertEqual(manifest["short_name"], "벼락")
        config = json.loads(self.read("mobile/capacitor.config.json"))
        self.assertEqual(config["appName"], "벼락")
        # 패키지 이름은 기존 설치·데이터 유지를 위해 그대로
        self.assertEqual(config["appId"], "kr.examnote.app")
        self.assertIn("벼락", self.read("static/js/app.js"))
        self.assertNotIn("시험노트 AI", self.read("static/js/app.js"))

    def test_icon_is_navy_with_blue_bolt(self):
        svg = self.read("static/icon.svg")
        self.assertIn("#101A28", svg)
        self.assertIn("#3D8BFF", svg)
        self.assertIn("M68 16L34 68h22l-8 36 38-56H62z", svg)

    def test_store_icons_exist(self):
        for size in (512, 1024):
            path = ROOT / f"store/icon-{size}.png"
            self.assertTrue(path.exists(), str(path))
            self.assertGreater(path.stat().st_size, 1000)


if __name__ == "__main__":
    unittest.main()
