"""색표 밖의 색이 화면 파일에 들어가지 않았는지 확인한다."""
import re
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

HEX = re.compile(r"#[0-9A-Fa-f]{6}\b")


def palette_colors():
    text = (ROOT / "static" / "css" / "palette.css").read_text(encoding="utf-8")
    return {c.upper() for c in HEX.findall(text)}


class PaletteTest(unittest.TestCase):
    def test_no_off_palette_colors(self):
        allowed = palette_colors()
        offenders = []
        for path in (ROOT / "static").rglob("*"):
            if path.suffix not in {".css", ".html", ".js", ".svg", ".webmanifest"}:
                continue
            if path.name == "palette.css":
                continue
            for color in HEX.findall(path.read_text(encoding="utf-8")):
                if color.upper() not in allowed:
                    offenders.append(f"{path.relative_to(ROOT)}: {color}")
        self.assertEqual(offenders, [])

    def test_rgba_and_exporter_colors_in_palette(self):
        allowed = palette_colors()
        allowed_rgb = {
            tuple(int(c[i:i + 2], 16) for i in (1, 3, 5)) for c in allowed
        }
        targets = list((ROOT / "static").rglob("*.css")) + [
            ROOT / "examnote" / "exporters.py",
            ROOT / "docs" / "mockup.html",
        ]
        offenders = []
        for path in targets:
            text = path.read_text(encoding="utf-8")
            for color in HEX.findall(text):
                if color.upper() not in allowed:
                    offenders.append(f"{path.name}: {color}")
            for r, g, b in re.findall(r"rgba?\((\d+),(\d+),(\d+)", text.replace(" ", "")):
                if (int(r), int(g), int(b)) not in allowed_rgb:
                    offenders.append(f"{path.name}: rgb({r},{g},{b})")
        self.assertEqual(offenders, [])

    def test_dark_mode_in_palette(self):
        text = (ROOT / "static" / "css" / "palette.css").read_text(encoding="utf-8")
        self.assertIn('[data-theme="dark"]', text)
        self.assertIn("#0B6CF2", text)


if __name__ == "__main__":
    unittest.main()
