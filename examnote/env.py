""" .env 파일 읽기. 키를 코드나 채팅에 적지 않기 위한 장치다.

쓰는 법: 프로그램 폴더에 .env 파일을 만들고 아래처럼 적는다.
  GEMINI_API_KEY=여기에_키
  EXAMNOTE_MODEL=gemini-3.8-flash   (선택)
"""
from __future__ import annotations

import os
from pathlib import Path

from .config import ROOT


def load_env(path: Path | None = None) -> dict:
    """ .env를 읽어 환경 변수에 넣는다. 이미 있는 환경 변수는 덮지 않는다."""
    env_path = path or (ROOT / ".env")
    values: dict[str, str] = {}
    try:
        lines = env_path.read_text(encoding="utf-8").splitlines()
    except OSError:
        return values
    for line in lines:
        stripped = line.strip()
        if not stripped or stripped.startswith("#") or "=" not in stripped:
            continue
        key, _, value = stripped.partition("=")
        key = key.strip()
        value = value.strip().strip('"').strip("'")
        if key:
            values[key] = value
            os.environ.setdefault(key, value)
    return values


def api_key_from_env() -> str:
    return os.environ.get("GEMINI_API_KEY", "").strip() \
        or os.environ.get("GOOGLE_API_KEY", "").strip()


def model_from_env() -> str:
    return os.environ.get("EXAMNOTE_MODEL", "").strip()
