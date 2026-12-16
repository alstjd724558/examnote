import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

class RelativePathTest(unittest.TestCase):
    """GitHub Pages처럼 하위 경로(/examnote/)에 올려도 화면이 떠야 한다."""

    def test_index_has_no_absolute_asset_paths(self):
        html = (ROOT / "static/index.html").read_text(encoding="utf-8")
        self.assertIsNone(re.search(r'(?:href|src)="/', html))

    def test_manifest_and_sw_use_relative_paths(self):
        manifest = (ROOT / "static/manifest.webmanifest").read_text(encoding="utf-8")
        self.assertNotIn('"/', manifest)
        sw = (ROOT / "static/sw.js").read_text(encoding="utf-8")
        files_block = sw.split("];")[0]
        self.assertNotIn('"/', files_block)

    def test_service_worker_registered_relative(self):
        app = (ROOT / "static/js/app.js").read_text(encoding="utf-8")
        self.assertIn('register("sw.js")', app)

if __name__ == "__main__":
    unittest.main()
