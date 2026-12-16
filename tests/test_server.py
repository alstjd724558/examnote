import json
import os
import sys
import tempfile
import threading
import unittest
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))


class ServerTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        os.environ["EXAMNOTE_DATA"] = cls.tmp.name
        # config의 DATA_DIR는 import 시점에 정해지므로 직접 바꾼다.
        import examnote.config as config
        import examnote.store as store_module
        config.DATA_DIR = Path(cls.tmp.name)
        store_module.DATA_DIR = Path(cls.tmp.name)
        from examnote.server import serve
        cls.server = serve("127.0.0.1", 0, pin="123456")
        cls.port = cls.server.server_address[1]
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.tmp.cleanup()

    def request(self, path, body=None, pin="123456", raw=None, headers=None):
        url = f"http://127.0.0.1:{self.port}{path}"
        data = raw if raw is not None else (
            json.dumps(body).encode() if body is not None else None)
        req = urllib.request.Request(url, data=data, method="POST" if data is not None else "GET")
        if pin:
            req.add_header("X-ExamNote-Pin", pin)
        if body is not None:
            req.add_header("Content-Type", "application/json")
        for key, value in (headers or {}).items():
            req.add_header(key, value)
        try:
            with urllib.request.urlopen(req, timeout=10) as resp:
                return resp.status, resp.read()
        except urllib.error.HTTPError as exc:
            return exc.code, exc.read()

    def test_pin_required(self):
        code, _ = self.request("/api/state", pin="")
        self.assertEqual(code, 401)
        code, body = self.request("/api/state")
        self.assertEqual(code, 200)
        self.assertIn("projects", json.loads(body))

    def test_index_and_static(self):
        code, body = self.request("/", pin="")
        self.assertEqual(code, 200)
        self.assertIn("시험노트", body.decode())
        code, _ = self.request("/css/palette.css", pin="")
        self.assertEqual(code, 200)
        code, _ = self.request("/../run.py", pin="")
        self.assertEqual(code, 404)

    def test_project_upload_demo_flow(self):
        project = {"id": "test1234", "meta": {"subject": "국어학개론"},
                   "files": [], "questions": [], "attempts": {}, "mastered": {}}
        code, _ = self.request("/api/project", {"project": project})
        self.assertEqual(code, 200)
        code, body = self.request(
            "/api/upload?project_id=test1234", raw=b"%PDF-fake",
            headers={"X-File-Name": "%EA%B0%95%EC%9D%98.pdf",
                         "Content-Type": "application/octet-stream"})
        self.assertEqual(code, 200)
        self.assertEqual(json.loads(body)["file"]["kind"], "pdf")
        code, body = self.request("/api/ai", {
            "project_id": "test1234", "action": "summary", "options": {"demo": True}})
        self.assertEqual(code, 200)
        self.assertTrue(json.loads(body)["result"]["concepts"])
        code, body = self.request("/api/export", {
            "project_id": "test1234", "kind": "summary_md"})
        self.assertEqual(code, 200)
        self.assertIn("정리본", body.decode())

    def test_cross_site_post_blocked(self):
        code, _ = self.request("/api/project/delete", {"id": "test1234"},
                               headers={"Origin": "https://evil.example.com"})
        self.assertEqual(code, 403)
        code, _ = self.request("/api/project/delete", {"id": "test1234"},
                               headers={"Host": "evil.example.com"})
        self.assertEqual(code, 403)

    def test_settings_key_not_echoed(self):
        code, body = self.request("/api/settings", {"api_key": "secret-key-9999"})
        self.assertEqual(code, 200)
        self.assertNotIn(b"secret-key", body)
        self.assertEqual(json.loads(body)["settings"]["key_tail"], "9999")
        self.request("/api/settings", {"api_key": ""})


if __name__ == "__main__":
    unittest.main()
