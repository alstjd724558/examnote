"""생성 속도 회귀 테스트.

느렸던 이유: build_all이 정리본→문제를 순서대로 부르고, PDF를 매번 다시
보내고, 생각 수준 설정이 없었다. 병렬 호출이 실제로 겹치는지 장벽으로 증명한다.
"""
import tempfile
import threading
import unittest
from pathlib import Path
from unittest import mock

import examnote.ai_service as svc
from examnote.ai_service import AiService
from examnote.config import SettingsStore
from examnote.gemini import INLINE_LIMIT, GeminiClient
from examnote.store import ProjectStore

ROOT = Path(__file__).resolve().parent.parent
PDF_BYTES = b"%PDF-1.4 SPEED_MARKER"


def make_project():
    return {
        "id": "speed123", "meta": {"subject": "과목"}, "files": [],
        "summary": None, "summary_prev": None, "questions": [], "attempts": {},
        "mastered": {}, "transcript": None, "transcripts": {},
        "plan": None, "plan_done": {},
    }


class ParallelFakeClient:
    """두 호출이 동시에 들어와야만 장벽을 통과한다. 순서대로 부르면 시간 초과."""

    barrier = None
    thinking_seen = {}
    fail_questions = False

    def __init__(self, *args):
        pass

    def file_part(self, path, mime, name, cached_uri="", cached_at=0):
        import base64
        return {"inline_data": {"mime_type": mime,
                                "data": base64.b64encode(path.read_bytes()).decode()}}, ""

    def generate_json(self, parts, schema, temperature, thinking=""):
        is_summary = "정리본을 만든다" in parts[-1].get("text", "")
        ParallelFakeClient.thinking_seen["summary" if is_summary else "questions"] = thinking
        ParallelFakeClient.barrier.wait(timeout=5)
        if not is_summary and ParallelFakeClient.fail_questions:
            raise RuntimeError("문제 생성 실패")
        if is_summary:
            return {"strategy": "s",
                    "concepts": [{"name": "개념", "definition": "정의"}],
                    "tables": [], "essay_outlines": [], "checklist": [],
                    "confusing_points": []}
        return {"questions": [{"concept": "개념", "type": "객관식", "question": "q",
                               "choices": ["a", "b"], "answer": "1",
                               "explanation": "e", "source": "강의.pdf 1쪽"}]}


class SpeedServerTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        base = Path(self.tmp.name)
        self.store = ProjectStore(base)
        self.settings = SettingsStore(base)
        self.settings.settings.api_key = "test-key"
        self.ai = AiService(self.store, self.settings)
        ParallelFakeClient.barrier = threading.Barrier(2)
        ParallelFakeClient.thinking_seen = {}
        ParallelFakeClient.fail_questions = False
        project = make_project()
        self.store.upsert(project)
        self.store.save_upload("speed123", "강의.pdf", "", PDF_BYTES)
        self.project = self.store.get("speed123")

    def tearDown(self):
        self.tmp.cleanup()

    def test_build_all_calls_overlap(self):
        with mock.patch.object(svc, "GeminiClient", ParallelFakeClient):
            result = self.ai.run(self.project, "build_all", {"count": 1})
        self.assertTrue(result["summary"]["concepts"])
        self.assertEqual(len(result["questions"]), 1)
        # 정리본은 기본 생각 수준, 문제는 low로 빠르게.
        self.assertEqual(ParallelFakeClient.thinking_seen["summary"], "")
        self.assertEqual(ParallelFakeClient.thinking_seen["questions"], "low")
        stored = self.store.get("speed123")
        self.assertTrue(stored["summary"])
        self.assertEqual(len(stored["questions"]), 1)

    def test_partial_failure_keeps_summary(self):
        ParallelFakeClient.fail_questions = True
        with mock.patch.object(svc, "GeminiClient", ParallelFakeClient):
            result = self.ai.run(self.project, "build_all", {"count": 1})
        self.assertTrue(result["summary"]["concepts"])
        self.assertIn("questions", result["errors"])
        self.assertTrue(self.store.get("speed123")["summary"])

    def test_large_file_uses_files_api_and_reuses_uri(self):
        self.assertLessEqual(INLINE_LIMIT, 2 * 1024 * 1024)
        client = GeminiClient("test-key", "gemini-3.8-flash")
        big = Path(self.tmp.name) / "big.pdf"
        big.write_bytes(b"%PDF" + b"x" * (INLINE_LIMIT + 1))
        with mock.patch.object(GeminiClient, "upload_file",
                               return_value="https://files/abc") as upload:
            part, uri = client.file_part(big, "application/pdf", "big.pdf")
            self.assertEqual(part["file_data"]["file_uri"], "https://files/abc")
            self.assertEqual(uri, "https://files/abc")
            import time
            part2, uri2 = client.file_part(
                big, "application/pdf", "big.pdf",
                cached_uri=uri, cached_at=int(time.time()))
            self.assertEqual(part2["file_data"]["file_uri"], "https://files/abc")
            self.assertEqual(uri2, "")
            upload.assert_called_once()

    def test_thinking_config_sent_only_for_gemini3(self):
        captured = []

        class FakeOpener:
            def open(self, req, timeout=0):
                import io
                import json as _json
                captured.append(_json.loads(req.data.decode()))
                body = _json.dumps({"candidates": [{"content": {
                    "parts": [{"text": '{"ok": true}'}]}}]}).encode()

                class Resp:
                    status = 200
                    headers = {}
                    def read(self):
                        return body
                    def __enter__(self):
                        return self
                    def __exit__(self, *args):
                        return False
                return Resp()

        client = GeminiClient("test-key", "gemini-3.8-flash", opener=FakeOpener())
        client.generate_json([{"text": "x"}], {}, 0.3, "low")
        config = captured[0]["generationConfig"]
        self.assertEqual(config["thinkingConfig"], {"thinkingLevel": "low"})


class SpeedLocalCodeTest(unittest.TestCase):
    def read(self, rel):
        return (ROOT / rel).read_text(encoding="utf-8")

    def test_local_parallel_and_reuse(self):
        backend = self.read("static/js/local_backend.js")
        self.assertIn("Promise.allSettled", backend)
        self.assertIn("uploadToFilesApi", backend)
        self.assertIn("partCache", backend)
        self.assertIn("gemini_uri", backend)
        self.assertIn('thinkingConfig', backend)

    def test_ui_shows_both_progress_and_summary_first(self):
        materials = self.read("static/js/views/materials.js")
        self.assertIn("정리본 만드는 중 · 문제 만드는 중", materials)
        self.assertIn("onSummary", materials)
        summary = self.read("static/js/views/summary.js")
        self.assertIn("문제 만드는 중입니다. 정리본부터 보십시오", summary)
        ai = self.read("static/js/ai.js")
        self.assertIn("Promise.allSettled", ai)


if __name__ == "__main__":
    unittest.main()
