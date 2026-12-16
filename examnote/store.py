"""프로젝트와 업로드 파일 저장. 전부 이 컴퓨터 안에 둔다."""
from __future__ import annotations

import copy
import json
import secrets
import threading
import time
from pathlib import Path

from .config import DATA_DIR
from .validation import (check_magic, clean_category, kind_for, mime_for,
                         require_id, safe_filename, valid_id, validate_project)


def new_id() -> str:
    return secrets.token_hex(8)


def _load_json(path: Path, fallback):
    """깨진 파일은 지우지 않고 옆으로 옮겨 둔다. 조용히 덮어쓰지 않는다."""
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except FileNotFoundError:
        return fallback
    except (OSError, ValueError):
        try:
            path.replace(path.with_name(f"{path.stem}.broken-{int(time.time())}.json"))
        except OSError:
            pass
        return fallback


def _write_json(path: Path, data) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")
    tmp.replace(path)


class ProjectStore:
    def __init__(self, data_dir: Path = DATA_DIR):
        self.data_dir = data_dir
        self.files_dir = data_dir / "files"
        self.path = data_dir / "projects.json"
        self.tomb_path = data_dir / "deleted.json"
        self._lock = threading.Lock()
        raw = _load_json(self.path, {})
        self.projects: dict[str, dict] = {
            str(k): v for k, v in raw.items()
            if isinstance(v, dict) and valid_id(k)
        } if isinstance(raw, dict) else {}
        tomb = _load_json(self.tomb_path, {})
        self.deleted_projects: set[str] = set(tomb.get("projects", [])) \
            if isinstance(tomb, dict) else set()
        self.deleted_files: dict[str, set[str]] = {
            str(k): set(v) for k, v in (tomb.get("files", {}) or {}).items()
        } if isinstance(tomb, dict) else {}

    def _save_locked(self) -> None:
        _write_json(self.path, self.projects)
        _write_json(self.tomb_path, {
            "projects": sorted(self.deleted_projects),
            "files": {k: sorted(v) for k, v in self.deleted_files.items()},
        })

    def list_projects(self) -> list[dict]:
        with self._lock:
            return copy.deepcopy(sorted(
                self.projects.values(), key=lambda p: p.get("updated_at", 0), reverse=True))

    def get(self, pid: str) -> dict | None:
        if not valid_id(pid):
            return None
        with self._lock:
            project = self.projects.get(pid)
            return copy.deepcopy(project) if project else None

    def upsert(self, project: dict) -> dict:
        project = validate_project(copy.deepcopy(project))
        pid = project["id"]
        with self._lock:
            if pid in self.deleted_projects:
                raise ValueError("지운 과목입니다. 새로 만들어 주십시오.")
            existing = self.projects.get(pid)
            if existing:
                project = self._merge(existing, project)
            gone = self.deleted_files.get(pid, set())
            project["files"] = [f for f in project.get("files", [])
                                if f.get("id") not in gone]
            project["updated_at"] = int(time.time())
            self.projects[pid] = project
            self._save_locked()
            return copy.deepcopy(project)

    def clear_questions(self, pid: str) -> None:
        """새로 만들 때 옛 문제와 풀이 기록을 비운다. 합집합 병합에 되살아나지 않게."""
        with self._lock:
            existing = self.projects.get(pid)
            if existing:
                existing["questions"] = []
                existing["attempts"] = {}
                self._save_locked()

    @staticmethod
    def _merge(existing: dict, incoming: dict) -> dict:
        """두 기기에서 동시에 고쳐도 한쪽이 통째로 사라지지 않게 합친다."""
        # 파일: 서버 목록을 기준으로, 화면에서 바꾼 종류·우선순위만 반영
        server_files = {f["id"]: f for f in existing.get("files", [])}
        merged_files = []
        for f in incoming.get("files", []):
            if f.get("id") in server_files:
                keep = dict(server_files.pop(f["id"]))
                keep.update({k: f[k] for k in ("category", "priority") if k in f})
                merged_files.append(keep)
            # 서버에 없는 파일 항목은 받지 않는다 (유령 자료 방지)
        merged_files.extend(server_files.values())
        incoming["files"] = merged_files
        # 문제: 합집합
        known = {q.get("id") for q in incoming.get("questions", [])}
        for q in existing.get("questions", []):
            if q.get("id") not in known:
                incoming["questions"].append(q)
        # 기록: 합집합, 새 값이 이긴다
        for key in ("attempts", "mastered", "plan_done", "transcripts"):
            merged = dict(existing.get(key) or {})
            merged.update(incoming.get(key) or {})
            incoming[key] = merged
        return incoming

    def delete(self, pid: str) -> bool:
        pid = require_id(pid, "프로젝트 ID")
        with self._lock:
            project = self.projects.pop(pid, None)
            self.deleted_projects.add(pid)
            self._save_locked()
            if not project:
                return False
        folder = self.files_dir / pid
        if folder.exists():
            for child in folder.iterdir():
                child.unlink(missing_ok=True)
            folder.rmdir()
        return True

    def save_upload(self, pid: str, name: str, category: str, data: bytes) -> dict:
        return self.save_upload_stream(pid, name, category, [data])

    def save_upload_stream(self, pid: str, name: str, category: str, chunks) -> dict:
        pid = require_id(pid, "프로젝트 ID")
        if self.get(pid) is None:
            raise KeyError("과목을 먼저 만들어 주십시오.")
        name = safe_filename(name)
        kind = kind_for(name)
        if kind == "other":
            raise ValueError("PDF, 녹음(mp3·m4a·wav 등), 사진, txt·md 파일만 넣을 수 있습니다.")
        fid = new_id()
        folder = self.files_dir / pid
        folder.mkdir(parents=True, exist_ok=True)
        stored = folder / f"{fid}_{name}"
        size = 0
        head = b""
        try:
            with stored.open("wb") as out:
                for chunk in chunks:
                    if not chunk:
                        continue
                    if len(head) < 16:
                        head += chunk[:16 - len(head)]
                    size += len(chunk)
                    out.write(chunk)
            if size == 0:
                raise ValueError("빈 파일입니다.")
            check_magic(kind, head)
        except BaseException:
            stored.unlink(missing_ok=True)
            raise
        meta = {
            "id": fid, "name": name, "stored_name": stored.name, "kind": kind,
            "category": clean_category(category, kind), "mime": mime_for(name, kind),
            "size": size, "priority": kind in {"pdf", "audio"},
            "uploaded_at": int(time.time()), "gemini_uri": "", "gemini_uploaded_at": 0,
        }
        with self._lock:
            if pid in self.deleted_projects or pid not in self.projects:
                stored.unlink(missing_ok=True)
                raise KeyError("과목이 지워졌습니다.")
            self.projects[pid].setdefault("files", []).append(meta)
            self.projects[pid]["updated_at"] = int(time.time())
            self._save_locked()
        return copy.deepcopy(meta)

    def delete_file(self, pid: str, fid: str) -> bool:
        pid = require_id(pid, "프로젝트 ID")
        fid = require_id(fid, "파일 ID")
        with self._lock:
            self.deleted_files.setdefault(pid, set()).add(fid)
            project = self.projects.get(pid)
            target = None
            if project:
                files = project.get("files", [])
                target = next((f for f in files if f.get("id") == fid), None)
                project["files"] = [f for f in files if f.get("id") != fid]
            self._save_locked()
            if not target:
                return False
        path = self.file_path(pid, target)
        if path:
            path.unlink(missing_ok=True)
        return True

    def file_path(self, pid: str, file_meta: dict) -> Path | None:
        if not valid_id(pid):
            return None
        stored = Path(str(file_meta.get("stored_name") or "")).name
        if not stored:
            return None
        path = self.files_dir / pid / stored
        return path if path.exists() else None

    def update_file_meta(self, pid: str, fid: str, **changes) -> None:
        if not valid_id(pid) or not valid_id(fid):
            return
        with self._lock:
            project = self.projects.get(pid)
            if not project:
                return
            for f in project.get("files", []):
                if f.get("id") == fid:
                    f.update(changes)
            self._save_locked()
