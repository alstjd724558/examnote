"""입력 검증. 파일 종류 판정과 프로젝트 모양 확인."""
from __future__ import annotations

import mimetypes
import re
from pathlib import Path

MAX_UPLOAD_BYTES = 300 * 1024 * 1024  # 300MB
MAX_JSON_BYTES = 20 * 1024 * 1024

AUDIO_EXTS = {".mp3", ".m4a", ".wav", ".ogg", ".webm", ".aac", ".flac", ".mp4"}
IMAGE_EXTS = {".png", ".jpg", ".jpeg", ".webp"}
TEXT_EXTS = {".txt", ".md", ".csv"}
CATEGORIES = {"강의자료", "교재", "기출", "과제", "녹음", "필기", "기타"}
ID_RE = re.compile(r"[A-Za-z0-9_-]{6,64}")
MODEL_RE = re.compile(r"[A-Za-z0-9][A-Za-z0-9._-]{1,80}")
WINDOWS_RESERVED = {"CON", "PRN", "AUX", "NUL"} | {f"COM{i}" for i in range(1, 10)} \
    | {f"LPT{i}" for i in range(1, 10)}


def valid_id(value) -> bool:
    return bool(ID_RE.fullmatch(str(value or "")))


def require_id(value, label="ID") -> str:
    text = str(value or "")
    if not ID_RE.fullmatch(text):
        raise ValueError(f"{label}가 올바르지 않습니다.")
    return text


def valid_model(value) -> bool:
    return bool(MODEL_RE.fullmatch(str(value or "")))


def kind_for(name: str) -> str:
    ext = Path(name).suffix.lower()
    if ext == ".pdf":
        return "pdf"
    if ext in AUDIO_EXTS:
        return "audio"
    if ext in IMAGE_EXTS:
        return "image"
    if ext in TEXT_EXTS:
        return "text"
    return "other"


def mime_for(name: str, kind: str) -> str:
    ext = Path(name).suffix.lower()
    fixed = {
        ".pdf": "application/pdf", ".m4a": "audio/mp4", ".mp4": "audio/mp4",
        ".mp3": "audio/mpeg", ".wav": "audio/wav", ".ogg": "audio/ogg",
        ".webm": "audio/webm", ".aac": "audio/aac", ".flac": "audio/flac",
        ".txt": "text/plain", ".md": "text/plain",
    }
    if ext in fixed:
        return fixed[ext]
    guessed, _ = mimetypes.guess_type(name)
    return guessed or "application/octet-stream"


def safe_filename(name: str) -> str:
    base = Path(name or "file").name.strip().rstrip(". ")
    base = re.sub(r"[\\/:*?\"<>|]", "_", base)
    stem, dot, ext = base.rpartition(".")
    if not dot:
        stem, ext = base, ""
    else:
        ext = "." + ext
    if stem.upper() in WINDOWS_RESERVED:
        stem = "_" + stem
    if len(base) > 180:
        stem = stem[:max(1, 180 - len(ext))]
    return (stem + ext) or "file"


def clean_category(value: str, kind: str) -> str:
    if value in CATEGORIES:
        return value
    return "녹음" if kind == "audio" else "강의자료"


def check_magic(kind: str, head: bytes) -> None:
    """확장자만 믿지 않는다. 앞부분 서명을 확인한다."""
    if kind == "pdf" and not head.startswith(b"%PDF"):
        raise ValueError("PDF 파일이 아닙니다. 파일 내용을 확인해 주십시오.")
    if kind == "image":
        ok = head.startswith(b"\x89PNG") or head.startswith(b"\xff\xd8") \
            or (head[:4] == b"RIFF" and head[8:12] == b"WEBP")
        if not ok:
            raise ValueError("사진 파일이 아닙니다. 파일 내용을 확인해 주십시오.")
    if kind == "audio":
        ok = head.startswith(b"ID3") or head[:2] in (b"\xff\xfb", b"\xff\xf3", b"\xff\xf2") \
            or head.startswith(b"RIFF") or head.startswith(b"OggS") \
            or head.startswith(b"\x1a\x45\xdf\xa3") or head[4:8] == b"ftyp" \
            or head.startswith(b"fLaC") or head[:2] in (b"\xff\xf1", b"\xff\xf9")
        if not ok:
            raise ValueError("녹음 파일 형식을 확인하지 못했습니다. mp3·m4a·wav로 올려 주십시오.")


def _str_dict(value) -> dict:
    if not isinstance(value, dict):
        return {}
    return {str(k): (v if isinstance(v, (str, int, float, bool)) else str(v))
            for k, v in value.items()}


def validate_project(project) -> dict:
    if not isinstance(project, dict):
        raise ValueError("프로젝트 형식이 올바르지 않습니다.")
    require_id(project.get("id"), "프로젝트 ID")
    project["meta"] = {k: str(v or "") for k, v in _str_dict(project.get("meta")).items()}
    for key in ("files", "questions"):
        items = project.get(key)
        project[key] = [item for item in items if isinstance(item, dict)] \
            if isinstance(items, list) else []
    project["files"] = [f for f in project["files"] if valid_id(f.get("id"))]
    for key in ("attempts", "mastered", "plan_done", "transcripts"):
        if not isinstance(project.get(key), dict):
            project[key] = {}
    for key in ("summary", "summary_prev", "transcript", "plan"):
        if project.get(key) is not None and not isinstance(project.get(key), dict):
            project[key] = None
    return project
