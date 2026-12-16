"""Gemini API 호출. 키는 헤더로만 보내고 어디에도 적지 않는다."""
from __future__ import annotations

import base64
import json
import time
import urllib.error
import urllib.request
from pathlib import Path

API_ROOT = "https://generativelanguage.googleapis.com/v1beta"
UPLOAD_ROOT = "https://generativelanguage.googleapis.com/upload/v1beta"
INLINE_LIMIT = 2 * 1024 * 1024  # 이보다 크면 Files API에 한 번 올리고 uri를 재사용한다
# 작은 파일은 인라인이 빠르지만, 큰 PDF를 매 요청 base64로 다시 보내는 게 제일 느리다.
FILE_URI_TTL = 40 * 3600  # Files API 파일은 48시간 뒤 사라진다


class GeminiError(RuntimeError):
    def __init__(self, message: str, code: int = 0):
        super().__init__(message)
        self.code = code


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        raise GeminiError("요청이 다른 주소로 넘어가려 해 중단했습니다.")


def parse_json_text(text: str) -> dict:
    """모델이 낸 JSON을 읽는다. 코드 울타리가 붙어 있어도 벗긴다."""
    cleaned = (text or "").strip()
    if cleaned.startswith("```"):
        cleaned = cleaned.strip("`")
        if cleaned.lower().startswith("json"):
            cleaned = cleaned[4:]
        cleaned = cleaned.strip()
    start, end = cleaned.find("{"), cleaned.rfind("}")
    if start >= 0 and end > start:
        cleaned = cleaned[start:end + 1]
    try:
        data = json.loads(cleaned)
    except ValueError as exc:
        raise GeminiError("AI 응답을 읽지 못했습니다. 다시 시도해 주십시오.") from exc
    if not isinstance(data, dict):
        raise GeminiError("AI 응답 형식이 올바르지 않습니다.")
    return data


class GeminiClient:
    def __init__(self, api_key: str, model: str, opener=None):
        if not api_key:
            raise GeminiError("Gemini API 키가 없습니다. 설정에서 넣어 주십시오.")
        from .validation import valid_model
        if not valid_model(model):
            raise GeminiError("모델 이름이 올바르지 않습니다. 설정에서 확인해 주십시오.")
        self.api_key = api_key
        self.model = model
        self._opener = opener or urllib.request.build_opener(_NoRedirect())

    def _request(self, url: str, body: bytes, headers: dict, timeout: int = 300):
        req = urllib.request.Request(url, data=body, headers=headers, method="POST")
        try:
            with self._opener.open(req, timeout=timeout) as resp:
                return resp.status, dict(resp.headers), resp.read()
        except urllib.error.HTTPError as exc:
            detail = exc.read().decode("utf-8", "replace")[:400]
            raise GeminiError(self._friendly(exc.code, detail), exc.code) from exc
        except urllib.error.URLError as exc:
            raise GeminiError("인터넷 연결을 확인해 주십시오.") from exc

    @staticmethod
    def _friendly(code: int, detail: str) -> str:
        if code in (400, 403) and "API key" in detail:
            return "API 키가 올바르지 않습니다. 설정에서 다시 넣어 주십시오."
        if code == 404:
            return "이 키로는 고른 모델을 쓸 수 없습니다. 설정에서 모델을 바꿔 주십시오."
        if code == 429:
            return "사용량이 많아 잠시 막혔습니다. 조금 뒤에 다시 시도해 주십시오."
        if code == 400:
            return f"요청이 거부됐습니다. 자료가 너무 크거나 형식이 맞지 않을 수 있습니다. ({detail[:160]})"
        return f"AI 호출에 실패했습니다. (오류 {code})"

    def generate_json(self, parts: list[dict], schema: dict, temperature: float = 0.3,
                      thinking: str = "") -> dict:
        url = f"{API_ROOT}/models/{self.model}:generateContent"
        headers = {"Content-Type": "application/json", "x-goog-api-key": self.api_key}
        # 생각 수준은 Gemini 3 이후 모델만 받는다. 정리본은 기본(medium) 그대로 두고,
        # 문제·채점처럼 빠른 쪽은 low로 줄인다. 거부되면 생각 설정 없이 다시 부른다.
        levels = [thinking, ""] if thinking and self.model.startswith(("gemini-3", "gemini-4")) else [""]
        attempts = [(True, level) for level in levels] + [(False, "")]
        for use_schema, level in attempts:
            config = {"temperature": temperature, "response_mime_type": "application/json"}
            if level:
                config["thinkingConfig"] = {"thinkingLevel": level}
            if use_schema and schema:
                config["response_schema"] = schema
            body = json.dumps(
                {"contents": [{"parts": parts}], "generationConfig": config},
                ensure_ascii=False,
            ).encode("utf-8")
            try:
                _, _, raw = self._request(url, body, headers)
            except GeminiError as exc:
                # 형식·생각 설정이 거부된 경우에만 빼고 다시 부른다.
                # 사용량 초과나 키 오류에서 다시 부르면 비용만 는다.
                if exc.code == 400 and "API 키" not in str(exc) and (level or use_schema):
                    continue
                raise
            data = json.loads(raw.decode("utf-8"))
            try:
                text = "".join(
                    part.get("text", "")
                    for part in data["candidates"][0]["content"]["parts"]
                )
            except (KeyError, IndexError, TypeError) as exc:
                raise GeminiError("AI가 빈 응답을 냈습니다. 다시 시도해 주십시오.") from exc
            return parse_json_text(text)
        raise GeminiError("AI 호출에 실패했습니다.")

    def upload_file(self, path: Path, mime: str, display_name: str) -> str:
        """큰 파일을 Files API에 올리고 uri를 받는다."""
        size = path.stat().st_size
        headers = {
            "x-goog-api-key": self.api_key,
            "Content-Type": "application/json",
            "X-Goog-Upload-Protocol": "resumable",
            "X-Goog-Upload-Command": "start",
            "X-Goog-Upload-Header-Content-Length": str(size),
            "X-Goog-Upload-Header-Content-Type": mime,
        }
        body = json.dumps({"file": {"display_name": display_name}}).encode("utf-8")
        _, resp_headers, _ = self._request(f"{UPLOAD_ROOT}/files", body, headers)
        upload_url = resp_headers.get("X-Goog-Upload-URL") or resp_headers.get("x-goog-upload-url")
        if not upload_url:
            raise GeminiError("파일 업로드 주소를 받지 못했습니다.")
        with path.open("rb") as handle:
            _, _, raw = self._request(upload_url, handle, {
                "Content-Type": mime,
                "Content-Length": str(size),
                "X-Goog-Upload-Offset": "0",
                "X-Goog-Upload-Command": "upload, finalize",
            })
        info = json.loads(raw.decode("utf-8")).get("file", {})
        uri = info.get("uri")
        if not uri:
            raise GeminiError("파일 업로드 결과를 받지 못했습니다.")
        # 처리 중이면 잠깐 기다린다.
        for _ in range(30):
            if info.get("state") != "PROCESSING":
                break
            time.sleep(2)
            info = self._get_file(info.get("name", ""))
        return uri

    def _get_file(self, name: str) -> dict:
        req = urllib.request.Request(
            f"{API_ROOT}/{name}", headers={"x-goog-api-key": self.api_key}
        )
        try:
            with self._opener.open(req, timeout=60) as resp:
                return json.loads(resp.read().decode("utf-8"))
        except Exception:
            return {}

    def file_part(self, path: Path, mime: str, name: str, cached_uri: str = "",
                  cached_at: int = 0) -> tuple[dict, str]:
        """파일을 요청 조각으로 만든다. (조각, 새로 올린 uri 또는 빈 문자열)"""
        if path.stat().st_size <= INLINE_LIMIT:
            encoded = base64.b64encode(path.read_bytes()).decode("ascii")
            return {"inline_data": {"mime_type": mime, "data": encoded}}, ""
        if cached_uri and time.time() - cached_at < FILE_URI_TTL:
            return {"file_data": {"mime_type": mime, "file_uri": cached_uri}}, ""
        uri = self.upload_file(path, mime, name)
        return {"file_data": {"mime_type": mime, "file_uri": uri}}, uri
