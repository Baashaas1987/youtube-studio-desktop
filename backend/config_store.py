from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Any

APP_ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = Path(os.environ.get("STUDIO_DATA_DIR") or APP_ROOT)
DATA_DIR.mkdir(parents=True, exist_ok=True)
SETTINGS_FILE = DATA_DIR / "app_settings.json"
DEFAULT_WORKSPACE_ROOT = str(Path.home() / "YouTube Studio Workspace")
DEFAULT_LAUNCH_DIR = str(Path.home() / "Downloads" / "YouTube Launch Ready")


def load_settings() -> dict[str, Any]:
    defaults: dict[str, Any] = {
        "workspace_root": DEFAULT_WORKSPACE_ROOT,
        "launch_dir": DEFAULT_LAUNCH_DIR,
        "launch_dir_configured": False,
        "avatar_placements": {},
    }
    if not SETTINGS_FILE.exists():
        return defaults
    try:
        data = json.loads(SETTINGS_FILE.read_text(encoding="utf-8"))
        if isinstance(data, dict):
            defaults.update(data)
    except Exception:
        pass
    return defaults


def save_settings(updates: dict[str, Any]) -> dict[str, Any]:
    current = load_settings()
    current.update(updates)
    SETTINGS_FILE.write_text(json.dumps(current, indent=2), encoding="utf-8")
    return current


def get_workspace_root() -> Path:
    settings = load_settings()
    return Path(settings.get("workspace_root") or DEFAULT_WORKSPACE_ROOT)


def get_launch_dir() -> Path:
    settings = load_settings()
    return Path(settings.get("launch_dir") or DEFAULT_LAUNCH_DIR)


def get_avatar_placement(channel_id: str) -> str:
    settings = load_settings()
    placements = settings.get("avatar_placements") or {}
    return str(placements.get(channel_id, "off"))


def set_avatar_placement(channel_id: str, placement: str) -> dict[str, Any]:
    settings = load_settings()
    placements = dict(settings.get("avatar_placements") or {})
    placements[channel_id] = placement
    return save_settings({"avatar_placements": placements})
