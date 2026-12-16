"""로컬 서버. 이 컴퓨터 안에서만, 모바일 모드에서는 같은 와이파이에서만 연다."""
from __future__ import annotations

import ipaddress
import json
import mimetypes
import threading
import time
import urllib.parse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from .ai_service import AiService
from .config import STATIC_DIR, SettingsStore
from .exporters import EXPORTERS
from .gemini import GeminiError
from .store import ProjectStore
from .validation import MAX_JSON_BYTES, MAX_UPLOAD_BYTES, valid_model

EXTRA_MIME = {
    ".js": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".html": "text/html; charset=utf-8",
    ".webmanifest": "application/manifest+json",
    ".svg": "image/svg+xml",
}


def _host_allowed(host_header: str) -> bool:
    """DNS 리바인딩 방지. 이름이 아닌 주소나 localhost로만 받는다."""
    host = (host_header or "").rsplit(":", 1)[0].strip("[]").lower()
    if host in ("localhost", ""):
        return True
    try:
        ipaddress.ip_address(host)
        return True
    except ValueError:
        return False


def make_handler(store: ProjectStore, settings: SettingsStore, pin: str = ""):
    ai = AiService(store, settings)
    failures: dict[str, list[float]] = {}
    failures_lock = threading.Lock()

    class Handler(BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.1"
        timeout = 180

        def log_message(self, *args):
            pass

        def _send(self, code: int, body: bytes, content_type: str, extra=None):
            self.send_response(code)
            self.send_header("Content-Type", content_type)
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Content-Type-Options", "nosniff")
            for key, value in (extra or {}).items():
                self.send_header(key, value)
            self.end_headers()
            self.wfile.write(body)

        def _json(self, code: int, data: dict):
            self._send(code, json.dumps(data, ensure_ascii=False).encode("utf-8"),
                       "application/json; charset=utf-8")

        def _error(self, code: int, message: str):
            self._json(code, {"error": message})

        def _same_site(self) -> bool:
            if not _host_allowed(self.headers.get("Host", "")):
                return False
            origin = self.headers.get("Origin")
            if origin:
                parsed = urllib.parse.urlparse(origin)
                if parsed.netloc != self.headers.get("Host", ""):
                    return False
            return True

        def _authorized(self) -> bool:
            if not pin:
                return True
            now = time.time()
            ip = self.client_address[0]
            with failures_lock:
                recent = [t for t in failures.get(ip, []) if now - t < 60]
                failures[ip] = recent
                if len(recent) >= 10:
                    return False
            given = self.headers.get("X-ExamNote-Pin", "")
            if not given:
                query = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
                given = query.get("pin", [""])[0]
            if given == pin:
                with failures_lock:
                    failures.pop(ip, None)
                return True
            if given:
                with failures_lock:
                    failures.setdefault(ip, []).append(now)
            return False

        def _content_length(self, limit: int) -> int:
            raw = self.headers.get("Content-Length")
            try:
                length = int(raw)
            except (TypeError, ValueError):
                raise ValueError("요청 크기를 확인할 수 없습니다.")
            if length < 0 or length > limit:
                raise ValueError("보낸 내용이 너무 큽니다.")
            return length

        def _read_json(self) -> dict:
            length = self._content_length(MAX_JSON_BYTES)
            raw = self.rfile.read(length) if length else b"{}"
            try:
                data = json.loads(raw.decode("utf-8") or "{}")
            except ValueError:
                raise ValueError("요청 형식이 올바르지 않습니다.")
            if not isinstance(data, dict):
                raise ValueError("형식이 올바르지 않습니다.")
            return data

        def _drain(self) -> None:
            try:
                length = int(self.headers.get("Content-Length") or 0)
            except ValueError:
                length = 0
            remaining = min(max(length, 0), MAX_UPLOAD_BYTES)
            while remaining > 0:
                chunk = self.rfile.read(min(65536, remaining))
                if not chunk:
                    break
                remaining -= len(chunk)

        def do_GET(self):
            path = urllib.parse.urlparse(self.path).path
            if path == "/api/state":
                if not self._same_site():
                    return self._error(403, "허용되지 않은 주소입니다.")
                if not self._authorized():
                    return self._error(401, "비밀번호가 필요합니다. 컴퓨터 화면의 주소를 그대로 열어 주십시오.")
                return self._json(200, {
                    "projects": store.list_projects(),
                    "settings": settings.public(),
                    "needs_pin": bool(pin),
                })
            if path.startswith("/api/"):
                return self._error(404, "없는 주소입니다.")
            return self._static(path)

        def _static(self, path: str):
            if path in ("/", ""):
                path = "/index.html"
            target = (STATIC_DIR / path.lstrip("/")).resolve()
            if STATIC_DIR.resolve() not in target.parents and target != STATIC_DIR.resolve():
                return self._error(404, "없는 파일입니다.")
            if not target.is_file():
                return self._error(404, "없는 파일입니다.")
            mime = EXTRA_MIME.get(target.suffix) or mimetypes.guess_type(target.name)[0] \
                or "application/octet-stream"
            self._send(200, target.read_bytes(), mime)

        def do_POST(self):
            path = urllib.parse.urlparse(self.path).path
            # 다른 웹사이트가 몰래 보내는 요청을 막는다.
            if not self._same_site():
                self._drain()
                return self._error(403, "허용되지 않은 주소입니다.")
            content_type = (self.headers.get("Content-Type") or "").split(";")[0].strip()
            if path == "/api/upload":
                if content_type != "application/octet-stream" \
                        or not self.headers.get("X-File-Name"):
                    self._drain()
                    return self._error(400, "업로드 형식이 올바르지 않습니다.")
            elif content_type != "application/json":
                self._drain()
                return self._error(400, "요청 형식이 올바르지 않습니다.")
            if not self._authorized():
                self._drain()
                return self._error(401, "비밀번호가 필요합니다.")
            try:
                if path == "/api/upload":
                    return self._upload()
                data = self._read_json()
                if path == "/api/project":
                    project = store.upsert(data.get("project") or {})
                    return self._json(200, {"project": project})
                if path == "/api/project/delete":
                    ok = store.delete(str(data.get("id") or ""))
                    return self._json(200, {"ok": ok})
                if path == "/api/file/delete":
                    ok = store.delete_file(str(data.get("project_id") or ""),
                                           str(data.get("file_id") or ""))
                    return self._json(200, {"ok": ok})
                if path == "/api/settings":
                    changes = {}
                    if "api_key" in data:
                        changes["api_key"] = str(data["api_key"] or "").strip()
                    if data.get("model"):
                        model = str(data["model"]).strip()
                        if not valid_model(model):
                            raise ValueError("모델 이름이 올바르지 않습니다.")
                        changes["model"] = model
                    if data.get("theme") in ("light", "dark"):
                        changes["theme"] = data["theme"]
                    settings.save(**changes)
                    return self._json(200, {"settings": settings.public()})
                if path == "/api/ai":
                    options = data.get("options") or {}
                    if not isinstance(options, dict):
                        raise ValueError("요청 형식이 올바르지 않습니다.")
                    project = store.get(str(data.get("project_id") or ""))
                    if project is None:
                        project = store.upsert(data.get("project") or {})
                    result = ai.run(project, str(data.get("action") or ""), options)
                    return self._json(200, {"result": result,
                                            "project": store.get(project["id"])})
                if path == "/api/export":
                    return self._export(data)
                return self._error(404, "없는 주소입니다.")
            except GeminiError as exc:
                return self._error(502, str(exc))
            except (ValueError, KeyError) as exc:
                return self._error(400, str(exc))
            except Exception as exc:
                return self._error(500, f"문제가 생겼습니다: {exc}")

        def _upload(self):
            query = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
            pid = query.get("project_id", [""])[0]
            category = query.get("category", [""])[0]
            name = urllib.parse.unquote(self.headers.get("X-File-Name", "file"))
            try:
                length = self._content_length(MAX_UPLOAD_BYTES)
            except ValueError as exc:
                self._drain()
                return self._error(400, str(exc))
            if length <= 0:
                return self._error(400, "빈 파일입니다.")

            def chunks():
                remaining = length
                while remaining > 0:
                    chunk = self.rfile.read(min(262144, remaining))
                    if not chunk:
                        break
                    remaining -= len(chunk)
                    yield chunk

            try:
                meta = store.save_upload_stream(pid, name, category, chunks())
            except (ValueError, KeyError) as exc:
                return self._error(400, str(exc))
            return self._json(200, {"file": meta})

        def _export(self, data: dict):
            kind = str(data.get("kind") or "")
            if kind not in EXPORTERS:
                return self._error(400, "내보내기 종류가 올바르지 않습니다.")
            project = store.get(str(data.get("project_id") or ""))
            if project is None:
                raise ValueError("과목을 찾지 못했습니다.")
            func, mime, filename = EXPORTERS[kind]
            if kind == "questions_md":
                text = func(project, bool(data.get("with_answers", True)))
            else:
                text = func(project)
            meta = project.get("meta", {})
            if kind in ("summary_md", "print_html"):
                prefix = ((meta.get("summary_title") or "").strip()
                          or (meta.get("subject") or "시험노트").strip())
            else:
                prefix = (meta.get("subject") or "시험노트").strip()
            quoted = urllib.parse.quote(f"{prefix}_{filename}")
            self._send(200, text.encode("utf-8"), mime, {
                "Content-Disposition": f"attachment; filename*=UTF-8''{quoted}",
            })

    return Handler


def serve(host: str, port: int, pin: str = "") -> ThreadingHTTPServer:
    store = ProjectStore()
    settings = SettingsStore()
    return ThreadingHTTPServer((host, port), make_handler(store, settings, pin))
