from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any

from .discovery import get_channel_detail


def _meta_file(ep_dir: Path) -> Path:
    return ep_dir / ".studio_app_meta.json"


def read_episode_meta(ep_dir: Path) -> dict[str, Any]:
    p = _meta_file(ep_dir)
    if not p.exists():
        return {}
    try:
        data = json.loads(p.read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else {}
    except Exception:
        return {}


def write_episode_meta(ep_dir: Path, updates: dict[str, Any]) -> dict[str, Any]:
    ep_dir.mkdir(parents=True, exist_ok=True)
    current = read_episode_meta(ep_dir)
    current.update(updates)
    _meta_file(ep_dir).write_text(json.dumps(current, indent=2), encoding="utf-8")
    return current


def detect_channel_cli_capabilities(channel_dir: Path) -> dict[str, Any]:
    """Inspect pipeline.py text dynamically so we never hardcode channel CLI flags."""
    pipeline_py = channel_dir / "pipeline.py"
    text = pipeline_py.read_text(encoding="utf-8", errors="replace") if pipeline_py.exists() else ""
    has_mix = bool(re.search(r'add_parser\(\s*["\']mix["\']', text))
    has_sfx = bool(re.search(r'add_parser\(\s*["\']sfx["\']', text))
    init_uses_bucket = "--bucket" in text
    init_uses_pillar = "--pillar" in text
    has_kit = bool(re.search(r'add_parser\(\s*["\']kit["\']', text))
    has_kaggle_avatar_script = (channel_dir / "scripts" / "run_kaggle_avatar.py").exists()
    return {
        "audio_mix_command": "mix" if has_mix else ("sfx" if has_sfx else "mix"),
        "init_flag": "--bucket" if init_uses_bucket else ("--pillar" if init_uses_pillar else None),
        "has_kit": has_kit,
        "has_kaggle_avatar_script": has_kaggle_avatar_script,
    }


def evaluate_episode_gates(workspace_root: Path, channel_id: str, slug: str) -> dict[str, Any]:
    detail = get_channel_detail(workspace_root, channel_id)
    if not detail:
        raise ValueError(f"Channel not found: {channel_id}")

    ch_dir = workspace_root / "pipelines" / channel_id
    ep_dir = ch_dir / "episodes" / slug
    meta = read_episode_meta(ep_dir)
    cli_caps = detect_channel_cli_capabilities(ch_dir)

    script_path = ep_dir / "03_script.md"
    narration_manifest = ep_dir / "03b_narration_manifest.json"
    timing_manifest = ep_dir / "04_audio" / "timing_manifest.json"
    master_mix = ep_dir / "04_audio" / "master_mix.wav"
    audio_dir = ep_dir / "04_audio"
    scene_wavs = sorted(audio_dir.glob("scene_*.wav")) if audio_dir.exists() else []
    render_mjs = ep_dir / "05_video" / "scene" / "render.mjs"
    stills_dir = ep_dir / "05_video" / "scene" / "stills"
    stills = (
        sorted(
            [p for p in stills_dir.iterdir() if p.is_file() and p.suffix.lower() in {".jpg", ".jpeg", ".png"}],
            key=lambda p: p.name.lower(),
        )
        if stills_dir.exists()
        else []
    )
    chapters_dir = ep_dir / "05_video" / "chapters"
    chapter_segs = sorted(chapters_dir.glob("seg_*.mp4")) if chapters_dir.exists() else []
    avatar_clip = ep_dir / "05_video" / "avatar" / "avatar_clip.mp4"
    short_dir = ep_dir / "08_short"
    short_render_mjs = short_dir / "scene" / "render.mjs"

    # Check state.json for humanize/lint completion if meta doesn't have an explicit recent lint result
    ep_summary = next((e for e in detail["episodes"] if e["slug"] == slug), None)
    lint_stage_done = False
    if ep_summary:
        for st in ep_summary["stages"]:
            if "lint" in st["key"].lower() or "humanize" in st["key"].lower():
                if st["completed"]:
                    lint_stage_done = True

    lint_passed_meta = meta.get("lint_passed")
    if lint_passed_meta is None:
        humanizer_passed = lint_stage_done
    else:
        humanizer_passed = bool(lint_passed_meta)

    stills_approved = bool(meta.get("stills_approved", False)) and len(stills) > 0
    avatar_enabled = bool(meta.get("avatar_enabled", detail["avatar_placement"] != "off"))
    has_timing = timing_manifest.exists()
    has_audio_for_avatar = has_timing or len(scene_wavs) > 0

    return {
        "channel_id": channel_id,
        "slug": slug,
        "is_kokoro_locked": detail["is_kokoro_locked"],
        "voice_engine": detail["voice_engine"],
        "kokoro_voice": detail["kokoro_voice"],
        "cli": cli_caps,
        "artifacts": {
            "has_script": script_path.exists(),
            "has_narration_manifest": narration_manifest.exists(),
            "scene_wav_count": len(scene_wavs),
            "has_timing_manifest": has_timing,
            "has_master_mix": master_mix.exists(),
            "has_render_mjs": render_mjs.exists(),
            "stills": [
                {"filename": s.name, "path": str(s), "size_bytes": s.stat().st_size}
                for s in stills
            ],
            "chapter_segment_count": len(chapter_segs),
            "chapter_segments": [s.name for s in chapter_segs],
            "has_avatar_clip": avatar_clip.exists(),
            "avatar_clip_path": str(avatar_clip) if avatar_clip.exists() else None,
            "has_short_dir": short_dir.exists(),
            "has_short_render_mjs": short_render_mjs.exists(),
        },
        "gates": {
            "humanizer_passed": humanizer_passed,
            "humanizer_last_exit": meta.get("lint_exit_code"),
            "audio_first_unlocked": has_timing,
            "stills_approved": stills_approved,
            "full_render_unlocked": has_timing and render_mjs.exists() and stills_approved,
            "voiceover_unlocked": script_path.exists() and humanizer_passed,
            "export_unlocked": has_timing and humanizer_passed,
            "avatar_enabled": avatar_enabled,
            "avatar_unlocked": avatar_enabled and has_audio_for_avatar,
        },
    }
