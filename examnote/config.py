"""설정과 경로. API 키는 이 컴퓨터의 data/config.json에만 저장한다."""
from __future__ import annotations

import json
import os
import threading
from dataclasses import asdict, dataclass
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
STATIC_DIR = ROOT / "static"
DATA_DIR = Path(os.environ.get("EXAMNOTE_DATA", ROOT / "data"))

DEFAULT_MODEL = "gemini-3.8-flash"
LITE_MODEL = "gemini-3.5-flash-lite"


@dataclass
class Settings:
    api_key: str = ""
    model: str = DEFAULT_MODEL
    theme: str = "light"


class SettingsStore:
    def __init__(self, data_dir: Path = DATA_DIR):
        self.path = data_dir / "config.json"
        self._lock = threading.Lock()
        self.settings = self._load()
        self.key_source = "settings" if self.settings.api_key else ""
        # 키는 앱 설정 화면에서 넣는 게 기본이다. 설정에 없을 때만 .env를 본다.
        from .env import api_key_from_env, load_env, model_from_env
        load_env()
        if not self.settings.api_key:
            env_key = api_key_from_env()
            if env_key:
                self.settings.api_key = env_key
                self.key_source = "env"
        env_model = model_from_env()
        if env_model:
            self.settings.model = env_model

    def _load(self) -> Settings:
        try:
            raw = json.loads(self.path.read_text(encoding="utf-8"))
            if not isinstance(raw, dict):
                raise ValueError("설정 형식이 올바르지 않습니다.")
            return Settings(
                api_key=str(raw.get("api_key", "")),
                model=str(raw.get("model") or DEFAULT_MODEL),
                theme="dark" if raw.get("theme") == "dark" else "light",
            )
        except FileNotFoundError:
            return Settings()
        except (OSError, ValueError):
            # 깨진 설정은 옆으로 옮겨 둔다. 키를 조용히 잃지 않는다.
            try:
                import time
                self.path.replace(
                    self.path.with_name(f"config.broken-{int(time.time())}.json"))
            except OSError:
                pass
            return Settings()

    def save(self, **changes) -> Settings:
        with self._lock:
            for key, value in changes.items():
                if key in {"api_key", "model", "theme"} and value is not None:
                    setattr(self.settings, key, value)
            if "api_key" in changes:
                self.key_source = "settings" if self.settings.api_key else ""
            self.path.parent.mkdir(parents=True, exist_ok=True)
            tmp = self.path.with_suffix(".tmp")
            data = asdict(self.settings)
            if getattr(self, "key_source", "") == "env" and "api_key" not in changes:
                data["api_key"] = ""  # .env 키를 설정 파일에 복사하지 않는다
            tmp.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
            try:
                tmp.chmod(0o600)
            except OSError:
                pass
            tmp.replace(self.path)
            return self.settings

    def public(self) -> dict:
        """브라우저에 보낼 설정. 키 전체는 절대 보내지 않는다."""
        key = self.settings.api_key
        return {
            "has_key": bool(key),
            "key_source": getattr(self, "key_source", ""),
            "key_tail": key[-4:] if len(key) >= 4 else "",
            "model": self.settings.model,
            "theme": self.settings.theme,
            "models": [DEFAULT_MODEL, LITE_MODEL],
        }
