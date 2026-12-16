"""PDF가 생성 요청에 실제로 들어가는지 캡처로 증명하는 회귀 테스트.

실기기 보고: PDF를 올려도 정리본이 강조·문제예시 글만 읽었다.
원인은 로컬판 저장 병합이 방금 올린 파일을 버린 것이었고,
문제은행은 use_sources를 아무도 켜지 않아 자료를 받지 않았다.
"""
import base64
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import examnote.ai_service as svc
from examnote.ai_service import AiService
from examnote.config import SettingsStore
from examnote.prompts import emphasis_note, prompt_for
from examnote.store import ProjectStore

ROOT = Path(__file__).resolve().parent.parent
PDF_BYTES = b"%PDF-1.4 UNIQUE_PDF_MARKER"


class FakeClient:
    """가짜 Gemini. 요청 parts를 캡처하고 최소 응답을 낸다."""

    captured = []

    def __init__(self, *args):
        pass

    def file_part(self, path, mime, name, cached_uri="", cached_at=0):
        return {"inline_data": {
            "mime_type": mime,
            "data": base64.b64encode(path.read_bytes()).decode("ascii"),
        }}, ""

    def generate_json(self, parts, schema, temperature, thinking=""):
        FakeClient.captured.append(parts)
        if "정리본을 만든다" in parts[-1].get("text", ""):
            return {"strategy": "s",
                    "concepts": [{"name": "PDF개념", "definition": "정의"}],
                    "tables": [], "essay_outlines": [], "checklist": [],
                    "confusing_points": []}
        return {"questions": [{"concept": "PDF개념", "type": "객관식",
                               "question": "q", "choices": ["a", "b"],
                               "answer": "1", "explanation": "e",
                               "source": "강의.pdf 1쪽"}]}


def make_project(meta=None):
    return {
        "id": "test1234",
        "meta": meta if meta is not None else {"subject": "과목"},
        "files": [], "summary": None, "summary_prev": None,
        "questions": [], "attempts": {}, "mastered": {},
        "transcript": None, "transcripts": {}, "plan": None, "plan_done": {},
    }


class PdfSourcesServerTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        base = Path(self.tmp.name)
        self.store = ProjectStore(base)
        self.settings = SettingsStore(base)
        self.settings.settings.api_key = "test-key"
        self.ai = AiService(self.store, self.settings)
        FakeClient.captured = []

    def tearDown(self):
        self.tmp.cleanup()

    def upload_pdf(self, project):
        self.store.upsert(project)
        self.store.save_upload("test1234", "강의.pdf", "", PDF_BYTES)
        return self.store.get("test1234")

    def test_build_all_sends_pdf_bytes_to_summary_and_questions(self):
        # 강조·문제예시가 비어 있어도 자료만으로 진행된다.
        project = self.upload_pdf(make_project())
        with mock.patch.object(svc, "GeminiClient", FakeClient):
            self.ai.run(project, "build_all", {"count": 1})
        self.assertEqual(len(FakeClient.captured), 2)
        for parts in FakeClient.captured:
            inline = [p for p in parts if "inline_data" in p]
            self.assertEqual(len(inline), 1)
            self.assertEqual(inline[0]["inline_data"]["mime_type"],
                             "application/pdf")
            self.assertEqual(
                base64.b64decode(inline[0]["inline_data"]["data"]), PDF_BYTES)
            # 첨부 자료가 지시문보다 먼저 온다.
            self.assertIn("inline_data", parts[0])
            self.assertIn("text", parts[-1])

    def test_emphasis_only_without_files_is_rejected(self):
        project = make_project({"subject": "과목", "emphasis": "강조만 있음",
                                "exam_info": "문제예시만 있음"})
        self.store.upsert(project)
        with mock.patch.object(svc, "GeminiClient", FakeClient):
            with self.assertRaises(ValueError) as ctx:
                self.ai.run(self.store.get("test1234"), "build_all", {})
        self.assertIn("자료가 없습니다", str(ctx.exception))
        self.assertEqual(FakeClient.captured, [])

    def test_missing_file_is_an_error_not_silent_skip(self):
        project = self.upload_pdf(make_project())
        stored = Path(self.tmp.name) / "files" / "test1234" \
            / project["files"][0]["stored_name"]
        stored.unlink()
        with mock.patch.object(svc, "GeminiClient", FakeClient):
            with self.assertRaises(ValueError) as ctx:
                self.ai.run(project, "summary", {})
        self.assertIn("강의.pdf", str(ctx.exception))
        self.assertEqual(FakeClient.captured, [])

    def test_old_emphasis_and_exam_info_merge_into_one_note(self):
        meta = {"emphasis": "강조 내용", "exam_info": "문제예시 내용"}
        self.assertEqual(emphasis_note(meta), "강조 내용\n문제예시 내용")
        prompt = prompt_for("summary", make_project(
            {"subject": "과목", **meta}), {})
        self.assertIn("강조 내용", prompt)
        self.assertIn("문제예시 내용", prompt)
        self.assertIn("선택 사항이고 보조로만 반영", prompt)
        # 첨부 자료가 강조보다 먼저 나온다.
        self.assertLess(prompt.index("[첨부 자료"),
                        prompt.index("[과목과 강조·문제예시"))


class PdfSourcesLocalTest(unittest.TestCase):
    """로컬판(폰)도 같은 규칙인지 코드로 확인한다. 실제 요청 캡처는
    tests/js/local_backend.test.mjs가 fetch를 가로채 증명한다."""

    def read(self, rel):
        return (ROOT / rel).read_text(encoding="utf-8")

    def test_local_upsert_unions_files_instead_of_dropping(self):
        backend = self.read("static/js/local_backend.js")
        self.assertIn("파일은 합집합으로 합친다", backend)
        self.assertNotIn(".filter((f) => serverFiles.has(f.id))", backend)
        self.assertIn("deleted_files", backend)

    def test_local_questions_always_get_sources(self):
        backend = self.read("static/js/local_backend.js")
        self.assertIn('action === "summary" || action === "questions"', backend)
        self.assertNotIn("options.use_sources", backend)
        service = self.read("examnote/ai_service.py")
        self.assertNotIn('options.get("use_sources")', service)

    def test_materials_one_optional_note_field(self):
        materials = self.read("static/js/views/materials.js")
        self.assertIn("강조·문제예시 (선택)", materials)
        self.assertIn("안 적어도 됩니다", materials)
        self.assertIn("에브리타임 시험 정보", materials)
        self.assertEqual(materials.count('textArea("emphasis"'), 1)
        self.assertNotIn('textArea("exam_info"', materials)
        self.assertNotIn("강조</h2>", materials)
        self.assertNotIn("문제예시</h2>", materials)


if __name__ == "__main__":
    unittest.main()
