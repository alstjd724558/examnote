"""독립 점검에서 나온 문제들의 회귀 테스트."""
import json
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from examnote.ai_service import AiService, normalize_result
from examnote.config import SettingsStore
from examnote.gemini import GeminiClient, GeminiError
from examnote.server import _host_allowed
from examnote.store import ProjectStore
from examnote.validation import safe_filename, valid_model


def sample(pid="abc12345"):
    return {"id": pid, "meta": {"subject": "과목"}, "files": [], "questions": [],
            "attempts": {}, "mastered": {}, "plan_done": {}, "transcripts": {}}


class HardeningTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.dir = Path(self.tmp.name)
        self.store = ProjectStore(self.dir)

    def tearDown(self):
        self.tmp.cleanup()

    def test_project_id_path_traversal_blocked(self):
        with self.assertRaises(ValueError):
            self.store.delete("../../etc")
        with self.assertRaises(ValueError):
            self.store.save_upload("../../x", "강의.pdf", "", b"%PDF")
        self.assertIsNone(self.store.file_path("../../x", {"stored_name": "a.pdf"}))

    def test_deleted_file_and_project_do_not_revive(self):
        self.store.upsert(sample())
        meta = self.store.save_upload("abc12345", "강의.pdf", "", b"%PDF-x")
        self.store.delete_file("abc12345", meta["id"])
        stale = sample()
        stale["files"] = [meta]
        saved = self.store.upsert(stale)
        self.assertEqual(saved["files"], [])
        self.store.delete("abc12345")
        with self.assertRaises(ValueError):
            self.store.upsert(sample())

    def test_corrupt_projects_json_preserved(self):
        (self.dir / "projects.json").write_text("{깨진", encoding="utf-8")
        store = ProjectStore(self.dir)
        self.assertEqual(store.list_projects(), [])
        broken = list(self.dir.glob("projects.broken-*.json"))
        self.assertEqual(len(broken), 1)

    def test_corrupt_config_preserved(self):
        (self.dir / "config.json").write_text("{깨진", encoding="utf-8")
        SettingsStore(self.dir)
        self.assertEqual(len(list(self.dir.glob("config.broken-*.json"))), 1)

    def test_magic_bytes_checked(self):
        self.store.upsert(sample())
        with self.assertRaises(ValueError):
            self.store.save_upload("abc12345", "가짜.pdf", "", b"not a pdf")
        with self.assertRaises(ValueError):
            self.store.save_upload("abc12345", "가짜.mp3", "", b"not audio")

    def test_long_filename_keeps_extension(self):
        name = safe_filename("가" * 300 + ".pdf")
        self.assertTrue(name.endswith(".pdf"))
        self.assertLessEqual(len(name), 180)

    def test_host_allowlist(self):
        self.assertTrue(_host_allowed("127.0.0.1:8765"))
        self.assertTrue(_host_allowed("192.168.0.5:8765"))
        self.assertTrue(_host_allowed("localhost:8765"))
        self.assertFalse(_host_allowed("evil.example.com:8765"))

    def test_model_name_validation(self):
        self.assertTrue(valid_model("gemini-3.8-flash"))
        self.assertFalse(valid_model("../other"))
        self.assertFalse(valid_model("model?x=1"))

    def test_demo_does_not_overwrite_without_force(self):
        settings = SettingsStore(self.dir)
        ai = AiService(self.store, settings)
        project = self.store.upsert(sample())
        ai.run(project, "summary", {"demo": True})
        project = self.store.get("abc12345")
        with self.assertRaises(ValueError):
            ai.run(project, "summary", {"demo": True})
        ai.run(project, "summary", {"demo": True, "force": True})

    def test_summary_requires_sources(self):
        settings = SettingsStore(self.dir)
        settings.save(api_key="test-key")
        ai = AiService(self.store, settings)
        project = self.store.upsert(sample())
        with self.assertRaises(ValueError):
            ai.run(project, "summary", {})

    def test_normalize_question_answer(self):
        result = normalize_result("questions", {"questions": [
            {"question": "q", "choices": ["a", "b"], "answer": "2번"},
            {"question": "q2", "choices": ["a", "b"], "answer": "a"},
        ]})
        self.assertEqual([q["answer"] for q in result["questions"]], ["2", "1"])

    def test_gemini_retry_only_on_schema_400(self):
        calls = []

        class FakeResponse:
            status = 200
            headers = {}
            def read(self):
                return json.dumps({"candidates": [{"content": {"parts": [
                    {"text": "{\"ok\": true}"}]}}]}).encode()
            def __enter__(self):
                return self
            def __exit__(self, *args):
                return False

        class FakeOpener:
            def __init__(self, codes):
                self.codes = codes
            def open(self, request, timeout=0):
                calls.append(1)
                code = self.codes.pop(0)
                if code != 200:
                    import urllib.error
                    raise urllib.error.HTTPError(
                        request.full_url, code, "err", {},
                        __import__("io").BytesIO(b"bad"))
                return FakeResponse()

        client = GeminiClient("key", "gemini-3.8-flash", opener=FakeOpener([429]))
        with self.assertRaises(GeminiError):
            client.generate_json([{"text": "x"}], {"type": "OBJECT"})
        self.assertEqual(len(calls), 1)  # 429에서는 다시 부르지 않는다

        calls.clear()
        client = GeminiClient("key", "gemini-3.8-flash", opener=FakeOpener([400, 200]))
        self.assertEqual(client.generate_json([{"text": "x"}], {"type": "OBJECT"}),
                         {"ok": True})
        self.assertEqual(len(calls), 2)  # 형식 거부일 때만 한 번 더


if __name__ == "__main__":
    unittest.main()
