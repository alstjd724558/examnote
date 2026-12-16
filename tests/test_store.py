import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from examnote.store import ProjectStore


def sample_project(pid="abc12345"):
    return {"id": pid, "meta": {"subject": "현대한국시론"}, "files": [],
            "questions": [], "attempts": {}, "mastered": {}, "plan_done": {}}


class StoreTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.store = ProjectStore(Path(self.tmp.name))

    def tearDown(self):
        self.tmp.cleanup()

    def test_upsert_and_reload(self):
        self.store.upsert(sample_project())
        again = ProjectStore(Path(self.tmp.name))
        self.assertEqual(again.get("abc12345")["meta"]["subject"], "현대한국시론")

    def test_upload_and_delete_file(self):
        self.store.upsert(sample_project())
        meta = self.store.save_upload("abc12345", "강의.pdf", "강의자료", b"%PDF-fake")
        self.assertEqual(meta["kind"], "pdf")
        self.assertTrue(self.store.file_path("abc12345", meta).exists())
        self.assertTrue(self.store.delete_file("abc12345", meta["id"]))
        self.assertEqual(self.store.get("abc12345")["files"], [])

    def test_stale_save_keeps_new_upload(self):
        """화면이 옛 파일 목록으로 저장해도 방금 올린 파일이 남아야 한다."""
        project = self.store.upsert(sample_project())
        meta = self.store.save_upload("abc12345", "녹음.m4a", "녹음", b"ID3-audio")
        stale = dict(project)
        stale["files"] = []
        saved = self.store.upsert(stale)
        self.assertEqual([f["id"] for f in saved["files"]], [meta["id"]])

    def test_rejects_unknown_file(self):
        self.store.upsert(sample_project())
        with self.assertRaises(ValueError):
            self.store.save_upload("abc12345", "프로그램.exe", "", b"x")

    def test_delete_project_removes_files(self):
        self.store.upsert(sample_project())
        meta = self.store.save_upload("abc12345", "강의.pdf", "", b"%PDF")
        path = self.store.file_path("abc12345", meta)
        self.assertTrue(self.store.delete("abc12345"))
        self.assertFalse(path.exists())


if __name__ == "__main__":
    unittest.main()
