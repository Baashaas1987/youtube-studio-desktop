from __future__ import annotations

import json
import re
import struct
import wave
from pathlib import Path
from typing import Any

import yaml

from .config_store import get_avatar_placement

HEX_RE = re.compile(r"^#[0-9A-Fa-f]{3,8}$")
SRT_TIME_RE = re.compile(
    r"(\d{2}):(\d{2}):(\d{2})[,.](\d{3})\s*-->\s*(\d{2}):(\d{2}):(\d{2})[,.](\d{3})"
)


def _read_yaml(path: Path) -> dict[str, Any]:
    if not path.exists():
        return {}
    try:
        data = yaml.safe_load(path.read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else {}
    except Exception:
        return {}


def _read_json(path: Path) -> dict[str, Any] | list[Any] | None:
    if not path.exists():
        return None
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except Exception:
        return None


def _read_text(path: Path) -> str:
    if not path.exists():
        return ""
    try:
        return path.read_text(encoding="utf-8", errors="replace")
    except Exception:
        return ""


def _extract_palette_swatches(config: dict[str, Any]) -> list[dict[str, str]]:
    swatches: list[dict[str, str]] = []
    seen: set[tuple[str, str]] = set()

    def walk(obj: Any, prefix: str = "") -> None:
        if isinstance(obj, dict):
            for k, v in obj.items():
                label = f"{prefix}.{k}" if prefix else str(k)
                if isinstance(v, str) and HEX_RE.match(v.strip()):
                    hex_val = v.strip().upper()
                    key = (label, hex_val)
                    if key not in seen:
                        seen.add(key)
                        swatches.append({"name": label.replace("_", " "), "hex": hex_val})
                elif isinstance(v, list):
                    for idx, item in enumerate(v):
                        if isinstance(item, str) and HEX_RE.match(item.strip()):
                            hex_val = item.strip().upper()
                            item_label = f"{label}[{idx}]"
                            key = (item_label, hex_val)
                            if key not in seen:
                                seen.add(key)
                                swatches.append({"name": item_label.replace("_", " "), "hex": hex_val})
                        elif isinstance(item, (dict, list)):
                            walk(item, f"{label}[{idx}]")
                elif isinstance(v, dict):
                    walk(v, label)

    visual = config.get("visual") or config.get("branding") or {}
    if isinstance(visual, dict):
        if "palette" in visual:
            walk(visual["palette"], "")
        if "story_color_arc" in visual:
            walk(visual["story_color_arc"], "")
        if not swatches:
            walk(visual, "")
    if not swatches:
        walk(config, "")
    return swatches


def _pick_accent_color(swatches: list[dict[str, str]]) -> str:
    preferred_keywords = ("accent_primary", "accent", "primary", "stamp", "airflow", "heat", "gold", "blue", "cyan")
    for kw in preferred_keywords:
        for s in swatches:
            if kw in s["name"].lower():
                return s["hex"]
    # Avoid very dark backgrounds as sidebar dot if brighter swatches exist
    for s in swatches:
        h = s["hex"].lstrip("#")
        if len(h) == 6:
            r, g, b = int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)
            if (r + g + b) / 3 > 70:
                return s["hex"]
    return swatches[0]["hex"] if swatches else "#38BDF8"


def _get_wav_info(path: Path) -> dict[str, Any] | None:
    if not path.exists():
        return None
    info: dict[str, Any] = {
        "exists": True,
        "path": str(path),
        "filename": path.name,
        "size_bytes": path.stat().st_size,
        "duration_seconds": None,
        "sample_rate": None,
        "channels": None,
    }
    try:
        with wave.open(str(path), "rb") as wf:
            frames = wf.getnframes()
            rate = wf.getframerate()
            info["sample_rate"] = rate
            info["channels"] = wf.getnchannels()
            info["duration_seconds"] = round(frames / float(rate), 2) if rate else None
    except Exception:
        pass
    return info


def _get_image_dimensions(path: Path) -> tuple[int | None, int | None]:
    try:
        data = path.read_bytes()
        # PNG
        if data[:8] == b"\x89PNG\r\n\x1a\n" and len(data) >= 24:
            w, h = struct.unpack(">II", data[16:24])
            return w, h
        # JPEG
        if data[:2] == b"\xff\xd8":
            idx = 2
            while idx < len(data) - 9:
                if data[idx] != 0xFF:
                    idx += 1
                    continue
                marker = data[idx + 1]
                idx += 2
                if marker in (0xC0, 0xC1, 0xC2, 0xC3, 0xC5, 0xC6, 0xC7, 0xC9, 0xCA, 0xCB, 0xCD, 0xCE, 0xCF):
                    h, w = struct.unpack(">HH", data[idx + 3 : idx + 7])
                    return w, h
                if marker in (0xD8, 0xD9, 0x01) or (0xD0 <= marker <= 0xD7):
                    continue
                seg_len = struct.unpack(">H", data[idx : idx + 2])[0]
                idx += seg_len
    except Exception:
        pass
    return None, None


def _get_avatar_info(assets_dir: Path) -> dict[str, Any] | None:
    for ext in ("png", "jpg", "jpeg"):
        candidate = assets_dir / f"avatar_ref.{ext}"
        if candidate.exists():
            w, h = _get_image_dimensions(candidate)
            aspect = round(w / h, 2) if w and h else None
            return {
                "exists": True,
                "path": str(candidate),
                "filename": candidate.name,
                "size_bytes": candidate.stat().st_size,
                "width": w,
                "height": h,
                "aspect_ratio": aspect,
            }
    return None


def _is_stage_done(val: Any) -> bool:
    if isinstance(val, bool):
        return val
    s = str(val or "").strip().lower()
    return s == "done" or s.startswith("rendered") or s == "complete" or s == "completed" or s == "passed"


def _humanize_stage_key(key: str) -> str:
    return re.sub(r"^\d+[a-z]?_", "", key).replace("_", " ").title()


def _discover_episodes(channel_dir: Path, videos_channel_dir: Path) -> list[dict[str, Any]]:
    episodes_dir = channel_dir / "episodes"
    episodes: list[dict[str, Any]] = []
    if not episodes_dir.exists():
        return episodes

    for ep_dir in sorted(episodes_dir.iterdir(), key=lambda p: p.name.lower()):
        if not ep_dir.is_dir():
            continue
        state_path = ep_dir / "state.json"
        state = _read_json(state_path)
        if not isinstance(state, dict):
            state = {"slug": ep_dir.name, "stages": {}}

        stages_raw = state.get("stages") or {}
        stages: list[dict[str, Any]] = []
        for k, v in stages_raw.items():
            stages.append(
                {
                    "key": k,
                    "label": _humanize_stage_key(k),
                    "status": str(v),
                    "completed": _is_stage_done(v),
                }
            )
        total = len(stages)
        done = sum(1 for s in stages if s["completed"])
        progress_pct = round((done / total) * 100) if total else 0

        # Check key artifacts for status badges & hard locks
        has_timing = (ep_dir / "04_audio" / "timing_manifest.json").exists()
        has_master_mix = (ep_dir / "04_audio" / "master_mix.wav").exists()
        has_video = (ep_dir / "05_video" / "final_episode.mp4").exists() or (
            videos_channel_dir / ep_dir.name
        ).exists()
        has_short = (ep_dir / "08_short" / "short_9x16.mp4").exists() or (
            videos_channel_dir / ep_dir.name / "short_9x16.mp4"
        ).exists()

        # Check title from kit or videos folder
        title_line = ""
        for titles_candidate in (
            videos_channel_dir / ep_dir.name / "titles.txt",
            ep_dir / "07_youtube_upload_kit" / "titles.txt",
        ):
            if titles_candidate.exists():
                lines = [ln.strip() for ln in _read_text(titles_candidate).splitlines() if ln.strip()]
                if lines:
                    title_line = re.sub(r"^\d+[\).\s-]+", "", lines[0]).strip()
                    break

        episodes.append(
            {
                "slug": state.get("slug") or ep_dir.name,
                "title": title_line or ep_dir.name.replace("-", " ").title(),
                "pillar": state.get("pillar") or state.get("bucket"),
                "pillar_name": state.get("pillar_name") or state.get("bucket_name") or "",
                "tier": state.get("tier") or "",
                "episode_type": state.get("episode_type") or "",
                "agent": state.get("agent") or "",
                "publish_day": state.get("publish_day") or "",
                "updated_at": state.get("updated_at") or state.get("created_at") or "",
                "stages": stages,
                "completed_stages": done,
                "total_stages": total,
                "progress_pct": progress_pct,
                "has_timing_manifest": has_timing,
                "has_master_mix": has_master_mix,
                "has_video": has_video,
                "has_short": has_short,
                "episode_dir": str(ep_dir),
                "export_dir": str(videos_channel_dir / ep_dir.name)
                if (videos_channel_dir / ep_dir.name).exists()
                else None,
            }
        )

    episodes.sort(key=lambda e: e.get("updated_at") or "", reverse=True)
    return episodes


def _is_valid_channel_dir(path: Path) -> bool:
    if not path.is_dir():
        return False
    name = path.name
    if name.startswith("_") or name.startswith("."):
        return False
    if " - copy" in name.lower():
        return False
    return (path / "config.yaml").exists() and (path / "pipeline.py").exists()


def discover_channels(workspace_root: Path) -> list[dict[str, Any]]:
    pipelines_dir = workspace_root / "pipelines"
    videos_dir = workspace_root / "videos"
    if not pipelines_dir.exists():
        return []

    channels: list[dict[str, Any]] = []
    for ch_dir in sorted(pipelines_dir.iterdir(), key=lambda p: p.name.lower()):
        if not _is_valid_channel_dir(ch_dir):
            continue
        config = _read_yaml(ch_dir / "config.yaml")
        project = config.get("project") or {}
        tts = config.get("tts") or {}
        kaggle = config.get("kaggle") or {}
        packaging = config.get("packaging") or {}

        swatches = _extract_palette_swatches(config)
        accent_color = _pick_accent_color(swatches)
        episodes = _discover_episodes(ch_dir, videos_dir / ch_dir.name)

        voice_engine = str(tts.get("engine") or "chatterbox").lower()
        is_kokoro_locked = (
            ch_dir.name == "subsection-petty"
            or voice_engine == "kokoro"
            or (kaggle.get("voice_ref_path") == "")
        )

        channels.append(
            {
                "id": ch_dir.name,
                "name": project.get("name") or ch_dir.name.replace("-", " ").title(),
                "handle": project.get("channel_handle") or "",
                "niche": project.get("channel_niche") or "",
                "visual_style": project.get("lemo_opuscar_style") or "",
                "accent_color": accent_color,
                "palette": swatches,
                "voice_engine": voice_engine,
                "kokoro_voice": tts.get("kokoro_voice") or ("bm_george" if is_kokoro_locked else None),
                "is_kokoro_locked": is_kokoro_locked,
                "sponsors_enabled": bool(project.get("sponsors_enabled", False)),
                "affiliates_enabled": bool(project.get("affiliates_enabled", False)),
                "requires_altered_content_disclosure": bool(
                    packaging.get("requires_altered_content_disclosure", False)
                ),
                "avatar_placement": get_avatar_placement(ch_dir.name),
                "episode_count": len(episodes),
                "active_episode_count": sum(1 for e in episodes if e["progress_pct"] < 100),
                "completed_episode_count": sum(1 for e in episodes if e["progress_pct"] == 100 and e["total_stages"] > 0),
                "channel_dir": str(ch_dir),
            }
        )
    return channels


def get_channel_detail(workspace_root: Path, channel_id: str) -> dict[str, Any] | None:
    ch_dir = workspace_root / "pipelines" / channel_id
    if not _is_valid_channel_dir(ch_dir):
        return None

    config_path = ch_dir / "config.yaml"
    config_raw = _read_text(config_path)
    config = _read_yaml(config_path)
    project = config.get("project") or {}
    visual = config.get("visual") or {}
    tts = config.get("tts") or {}
    kaggle = config.get("kaggle") or {}
    cadence = config.get("cadence") or {}
    packaging = config.get("packaging") or {}

    swatches = _extract_palette_swatches(config)
    accent_color = _pick_accent_color(swatches)
    episodes = _discover_episodes(ch_dir, workspace_root / "videos" / channel_id)

    voice_engine = str(tts.get("engine") or "chatterbox").lower()
    is_kokoro_locked = (
        channel_id == "subsection-petty"
        or voice_engine == "kokoro"
        or (kaggle.get("voice_ref_path") == "")
    )

    # Read rules/
    rules_files: list[dict[str, Any]] = []
    rules_dir = ch_dir / "rules"
    if rules_dir.exists():
        for f in sorted(rules_dir.iterdir(), key=lambda p: p.name.lower()):
            if f.is_file():
                rules_files.append(
                    {
                        "name": f.name,
                        "path": str(f),
                        "ext": f.suffix.lower(),
                        "content": _read_text(f),
                    }
                )

    # Read personas/
    persona_files: list[dict[str, Any]] = []
    personas_dir = ch_dir / "personas"
    if personas_dir.exists():
        for f in sorted(personas_dir.iterdir(), key=lambda p: p.name.lower()):
            if f.is_file():
                persona_files.append(
                    {
                        "name": f.name,
                        "path": str(f),
                        "ext": f.suffix.lower(),
                        "content": _read_text(f),
                    }
                )

    assets_dir = ch_dir / "assets"
    voice_ref = _get_wav_info(assets_dir / "voice_ref.wav")
    avatar_ref = _get_avatar_info(assets_dir)

    return {
        "id": channel_id,
        "name": project.get("name") or channel_id.replace("-", " ").title(),
        "handle": project.get("channel_handle") or "",
        "niche": project.get("channel_niche") or "",
        "visual_style": project.get("lemo_opuscar_style") or "",
        "art_direction": visual.get("art_direction") or "",
        "accent_color": accent_color,
        "palette": swatches,
        "voice_engine": voice_engine,
        "kokoro_voice": tts.get("kokoro_voice") or ("bm_george" if is_kokoro_locked else None),
        "voice_delivery": tts.get("delivery") or "",
        "is_kokoro_locked": is_kokoro_locked,
        "sponsors_enabled": bool(project.get("sponsors_enabled", False)),
        "affiliates_enabled": bool(project.get("affiliates_enabled", False)),
        "cadence": cadence,
        "packaging": {
            "requires_altered_content_disclosure": bool(
                packaging.get("requires_altered_content_disclosure", False)
            ),
            "description_boilerplate": packaging.get("description_boilerplate") or "",
            "hashtags": packaging.get("hashtags") or [],
            "playlist_links": packaging.get("playlist_links") or [],
        },
        "avatar_placement": get_avatar_placement(channel_id),
        "assets": {
            "assets_dir": str(assets_dir),
            "voice_ref": voice_ref,
            "avatar_ref": avatar_ref,
        },
        "config_raw": config_raw,
        "config_path": str(config_path),
        "rules": rules_files,
        "personas": persona_files,
        "episodes": episodes,
        "channel_dir": str(ch_dir),
    }


def _parse_srt_summary(srt_text: str) -> dict[str, Any]:
    matches = list(SRT_TIME_RE.finditer(srt_text))
    if not matches:
        return {"cue_count": 0, "end_seconds": None}
    last = matches[-1]
    eh, em, es, ems = int(last.group(5)), int(last.group(6)), int(last.group(7)), int(last.group(8))
    end_seconds = round(eh * 3600 + em * 60 + es + ems / 1000.0, 2)
    return {"cue_count": len(matches), "end_seconds": end_seconds}


def _format_timestamp(seconds: float) -> str:
    total = max(0, int(round(seconds)))
    m, s = divmod(total, 60)
    h, m = divmod(m, 60)
    if h > 0:
        return f"{h}:{m:02d}:{s:02d}"
    return f"{m:02d}:{s:02d}"


def _extract_chapters_from_timing(ep_dir: Path) -> list[dict[str, Any]]:
    timing_path = ep_dir / "04_audio" / "timing_manifest.json"
    data = _read_json(timing_path)
    if not isinstance(data, dict):
        return []
    scenes = data.get("scenes") or data.get("segments") or []
    chapters: list[dict[str, Any]] = []
    if isinstance(scenes, list):
        for idx, sc in enumerate(scenes):
            if not isinstance(sc, dict):
                continue
            start = sc.get("start_seconds")
            if start is None:
                continue
            label = sc.get("title") or sc.get("heading") or sc.get("scene_id") or f"Scene {idx + 1}"
            chapters.append(
                {
                    "timestamp": _format_timestamp(float(start)),
                    "start_seconds": float(start),
                    "label": str(label),
                }
            )
    return chapters


def _clean_title_lines(text: str) -> list[str]:
    titles: list[str] = []
    for raw in text.splitlines():
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        cleaned = re.sub(r"^(?:Option\s*[A-Z0-9]+[:\-\s]+|\d+[\).\s-]+|[-*]\s+)", "", line, flags=re.IGNORECASE).strip()
        if cleaned:
            titles.append(cleaned)
    return titles


def get_episode_outputs(workspace_root: Path, channel_id: str, slug: str) -> dict[str, Any] | None:
    ch_dir = workspace_root / "pipelines" / channel_id
    ep_dir = ch_dir / "episodes" / slug
    export_dir = workspace_root / "videos" / channel_id / slug

    if not ep_dir.exists() and not export_dir.exists():
        return None

    kit_dir = ep_dir / "07_youtube_upload_kit"
    search_dirs = [d for d in (export_dir, kit_dir, ep_dir / "05_video", ep_dir / "08_short") if d.exists()]

    def find_first(filename: str) -> Path | None:
        for d in search_dirs:
            p = d / filename
            if p.exists():
                return p
        return None

    # Find 16:9 and 9:16 videos
    long_videos: list[dict[str, Any]] = []
    short_videos: list[dict[str, Any]] = []
    seen_paths: set[str] = set()

    for d in (export_dir, ep_dir / "05_video", ep_dir / "08_short"):
        if not d.exists():
            continue
        for mp4 in sorted(d.glob("*.mp4"), key=lambda p: p.name.lower()):
            key = str(mp4.resolve()).lower()
            if key in seen_paths:
                continue
            seen_paths.add(key)
            item = {
                "filename": mp4.name,
                "path": str(mp4),
                "size_bytes": mp4.stat().st_size,
                "source": "exports" if d == export_dir else "episode",
            }
            if "short" in mp4.name.lower() or "9x16" in mp4.name.lower() or d.name == "08_short":
                short_videos.append(item)
            else:
                long_videos.append(item)

    # Thumbnails (JPG/PNG)
    thumbnails: list[dict[str, Any]] = []
    seen_thumb_names: set[str] = set()
    for d in (export_dir, kit_dir):
        if not d.exists():
            continue
        for ext in ("*.jpg", "*.jpeg", "*.png"):
            for img in sorted(d.glob(ext), key=lambda p: p.name.lower()):
                if img.name.lower() in seen_thumb_names:
                    continue
                seen_thumb_names.add(img.name.lower())
                w, h = _get_image_dimensions(img)
                thumbnails.append(
                    {
                        "filename": img.name,
                        "path": str(img),
                        "size_bytes": img.stat().st_size,
                        "width": w,
                        "height": h,
                        "is_1280x720": w == 1280 and h == 720,
                    }
                )

    titles_path = find_first("titles.txt")
    titles_raw = _read_text(titles_path) if titles_path else ""
    titles = _clean_title_lines(titles_raw)

    description_path = find_first("description.txt")
    tags_path = find_first("tags.txt")
    pinned_path = find_first("pinned_comment.txt")
    srt_path = find_first("subtitles.srt")
    probe_path = find_first("video_probe.json")

    srt_text = _read_text(srt_path) if srt_path else ""
    srt_summary = _parse_srt_summary(srt_text)
    video_probe = _read_json(probe_path) if probe_path else None
    chapters = _extract_chapters_from_timing(ep_dir)

    config = _read_yaml(ch_dir / "config.yaml")
    packaging_cfg = config.get("packaging") or {}
    requires_disclosure = bool(packaging_cfg.get("requires_altered_content_disclosure", False))

    # Build Automated Pre-Flight QA Checklist
    qa_checks: list[dict[str, Any]] = []

    # 1. 16:9 Audio & Video Spec from video_probe.json
    probe_duration: float | None = None
    if isinstance(video_probe, dict):
        streams = video_probe.get("streams") or []
        fmt = video_probe.get("format") or {}
        v_stream = next((s for s in streams if s.get("codec_type") == "video"), None)
        a_stream = next((s for s in streams if s.get("codec_type") == "audio"), None)
        if fmt.get("duration"):
            try:
                probe_duration = float(fmt["duration"])
            except Exception:
                pass
        elif video_probe.get("duration_seconds"):
            try:
                probe_duration = float(video_probe["duration_seconds"])
            except Exception:
                pass

        w = (v_stream or {}).get("width") or video_probe.get("width")
        h = (v_stream or {}).get("height") or video_probe.get("height")
        fps_raw = (v_stream or {}).get("r_frame_rate") or (v_stream or {}).get("avg_frame_rate") or video_probe.get("fps")
        fps_ok = False
        fps_display = str(fps_raw or "?")
        if isinstance(fps_raw, (int, float)):
            fps_ok = abs(float(fps_raw) - 24.0) < 0.2
            fps_display = f"{fps_raw} fps"
        elif isinstance(fps_raw, str) and "/" in fps_raw:
            num, den = fps_raw.split("/", 1)
            try:
                val = float(num) / float(den)
                fps_ok = abs(val - 24.0) < 0.2
                fps_display = f"{round(val, 2)} fps"
            except Exception:
                pass

        res_ok = w == 1920 and h == 1080
        audio_ok = (a_stream is not None) or bool(video_probe.get("audio_codec"))
        spec_ok = res_ok and fps_ok and audio_ok
        qa_checks.append(
            {
                "id": "video_16x9_spec",
                "label": "16:9 Master Video & Audio Spec",
                "status": "pass" if spec_ok else "warn",
                "detail": f"{w or '?'}x{h or '?'}, {fps_display}, audio={'OK' if audio_ok else 'Missing'}",
            }
        )
    else:
        qa_checks.append(
            {
                "id": "video_16x9_spec",
                "label": "16:9 Master Video & Audio Spec",
                "status": "fail" if not long_videos else "warn",
                "detail": "video_probe.json not found" if long_videos else "No 16:9 MP4 exported yet",
            }
        )

    # 2. 9:16 Short presence
    qa_checks.append(
        {
            "id": "video_9x16_short",
            "label": "9:16 Standalone Short",
            "status": "pass" if short_videos else "info",
            "detail": f"Found {short_videos[0]['filename']}" if short_videos else "Not generated yet (optional)",
        }
    )

    # 3. Subtitles Sync
    if srt_path and srt_summary["cue_count"] > 0:
        if probe_duration and srt_summary["end_seconds"] is not None:
            drift = abs(probe_duration - srt_summary["end_seconds"])
            # Allow some slack for end-screen music tail (up to 10s before end), flag if subtitles exceed video by >1s
            over_end = srt_summary["end_seconds"] - probe_duration
            sync_ok = drift <= 1.0 or (0 <= probe_duration - srt_summary["end_seconds"] <= 10.0)
            qa_checks.append(
                {
                    "id": "subtitles_sync",
                    "label": "Subtitles Sync (subtitles.srt)",
                    "status": "pass" if sync_ok else "warn",
                    "detail": (
                        f"{srt_summary['cue_count']} cues · ends at {_format_timestamp(srt_summary['end_seconds'])} "
                        f"(video {_format_timestamp(probe_duration)}, delta {round(over_end, 1):+}s)"
                    ),
                }
            )
        else:
            qa_checks.append(
                {
                    "id": "subtitles_sync",
                    "label": "Subtitles Sync (subtitles.srt)",
                    "status": "pass",
                    "detail": f"{srt_summary['cue_count']} cues found",
                }
            )
    else:
        qa_checks.append(
            {
                "id": "subtitles_sync",
                "label": "Subtitles Sync (subtitles.srt)",
                "status": "fail",
                "detail": "subtitles.srt is missing or empty",
            }
        )

    # 4. Title Length Check (~60 chars)
    if titles:
        long_titles = [t for t in titles[:3] if len(t) > 60]
        qa_checks.append(
            {
                "id": "title_length",
                "label": "Title Length Check (<= 60 chars)",
                "status": "pass" if not long_titles else "warn",
                "detail": f"All {min(len(titles), 3)} A/B titles fit mobile width"
                if not long_titles
                else f"{len(long_titles)} title(s) exceed 60 chars and may truncate on mobile",
            }
        )
    else:
        qa_checks.append(
            {
                "id": "title_length",
                "label": "Title Length Check (<= 60 chars)",
                "status": "fail",
                "detail": "titles.txt not found or empty",
            }
        )

    # 5. Thumbnail Check (1280x720, <2MB)
    if thumbnails:
        bad_res = [t for t in thumbnails if not t["is_1280x720"]]
        oversized = [t for t in thumbnails if t["size_bytes"] > 2 * 1024 * 1024]
        thumb_ok = not bad_res and not oversized
        qa_checks.append(
            {
                "id": "thumbnails_spec",
                "label": "Thumbnail Resolution & Size (1280x720)",
                "status": "pass" if thumb_ok else "warn",
                "detail": f"{len(thumbnails)} thumbnail(s) verified at 1280x720 (<2MB)"
                if thumb_ok
                else f"{len(bad_res)} non-1280x720, {len(oversized)} over 2MB",
            }
        )
    else:
        qa_checks.append(
            {
                "id": "thumbnails_spec",
                "label": "Thumbnail Resolution & Size (1280x720)",
                "status": "fail",
                "detail": "No JPG/PNG thumbnails found",
            }
        )

    return {
        "channel_id": channel_id,
        "slug": slug,
        "export_dir": str(export_dir) if export_dir.exists() else str(ep_dir),
        "episode_dir": str(ep_dir) if ep_dir.exists() else None,
        "long_videos": long_videos,
        "short_videos": short_videos,
        "thumbnails": thumbnails,
        "titles": titles,
        "titles_raw": titles_raw,
        "description": _read_text(description_path) if description_path else "",
        "tags": _read_text(tags_path) if tags_path else "",
        "pinned_comment": _read_text(pinned_path) if pinned_path else "",
        "subtitles_srt": srt_text,
        "subtitles_summary": srt_summary,
        "video_probe": video_probe,
        "chapters": chapters,
        "requires_altered_content_disclosure": requires_disclosure,
        "qa_checks": qa_checks,
    }


EXPLORER_SKIP_DIRS = {"__pycache__", "node_modules", ".venv", "venv", ".git", ".pytest_cache"}
VIDEO_EXTS = {".mp4", ".mov", ".mkv", ".webm", ".avi"}
IMAGE_EXTS = {".png", ".jpg", ".jpeg", ".webp", ".gif", ".svg"}
AUDIO_EXTS = {".wav", ".mp3", ".m4a", ".ogg", ".flac", ".aac"}
JSON_EXTS = {".json"}
CODE_EXTS = {".py", ".js", ".mjs", ".cjs", ".ts", ".tsx", ".jsx", ".yaml", ".yml", ".toml", ".sh", ".ps1", ".css", ".html"}
TEXT_EXTS = {".txt", ".md", ".srt", ".vtt", ".csv", ".log", ".ini", ".cfg"}
YOUTUBE_KIT_FILENAMES = {
    "titles.txt",
    "description.txt",
    "tags.txt",
    "pinned_comment.txt",
    "subtitles.srt",
    "video_probe.json",
    "chapters.txt",
    "launch_details.txt",
}


def _classify_file_type(ext: str) -> str:
    if ext in VIDEO_EXTS:
        return "video"
    if ext in IMAGE_EXTS:
        return "image"
    if ext in AUDIO_EXTS:
        return "audio"
    if ext in JSON_EXTS:
        return "json"
    if ext in CODE_EXTS:
        return "code"
    if ext in TEXT_EXTS:
        return "text"
    return "other"


def _build_file_node(
    path: Path,
    *,
    category: str,
    rel_path: str,
    slug: str | None = None,
) -> dict[str, Any]:
    try:
        st = path.stat()
        size_bytes = st.st_size
        modified_at = st.st_mtime
    except OSError:
        size_bytes = 0
        modified_at = None
    ext = path.suffix.lower()
    return {
        "id": f"{category}:{rel_path}",
        "name": path.name,
        "kind": "file",
        "category": category,
        "path": str(path),
        "rel_path": rel_path,
        "size_bytes": size_bytes,
        "modified_at": modified_at,
        "ext": ext,
        "file_type": _classify_file_type(ext),
        "slug": slug,
    }


def _scan_dir_tree(
    directory: Path,
    *,
    category: str,
    rel_prefix: str,
    slug: str | None = None,
    max_depth: int = 6,
    depth: int = 0,
) -> list[dict[str, Any]]:
    if not directory.exists() or not directory.is_dir() or depth > max_depth:
        return []

    folders: list[dict[str, Any]] = []
    files: list[dict[str, Any]] = []

    try:
        entries = sorted(directory.iterdir(), key=lambda p: p.name.lower())
    except OSError:
        return []

    for entry in entries:
        if entry.is_dir():
            if entry.name in EXPLORER_SKIP_DIRS:
                continue
            child_rel = f"{rel_prefix}/{entry.name}" if rel_prefix else entry.name
            child_slug = slug
            if child_slug is None and category == "videos" and depth == 0:
                child_slug = entry.name
            elif child_slug is None and category == "pipeline" and directory.name == "episodes":
                child_slug = entry.name
            children = _scan_dir_tree(
                entry,
                category=category,
                rel_prefix=child_rel,
                slug=child_slug,
                max_depth=max_depth,
                depth=depth + 1,
            )
            try:
                modified_at = entry.stat().st_mtime
            except OSError:
                modified_at = None
            folders.append(
                {
                    "id": f"{category}:{child_rel}",
                    "name": entry.name,
                    "kind": "folder",
                    "category": category,
                    "path": str(entry),
                    "rel_path": child_rel,
                    "size_bytes": None,
                    "modified_at": modified_at,
                    "ext": "",
                    "file_type": "folder",
                    "slug": child_slug,
                    "item_count": len(children),
                    "children": children,
                }
            )
        elif entry.is_file():
            child_rel = f"{rel_prefix}/{entry.name}" if rel_prefix else entry.name
            files.append(
                _build_file_node(
                    entry,
                    category=category,
                    rel_path=child_rel,
                    slug=slug,
                )
            )

    return folders + files


def _build_youtube_kit_children(
    episodes_dir: Path,
    videos_channel_dir: Path,
) -> list[dict[str, Any]]:
    slugs: set[str] = set()
    if episodes_dir.exists() and episodes_dir.is_dir():
        for p in episodes_dir.iterdir():
            if p.is_dir():
                slugs.add(p.name)
    if videos_channel_dir.exists() and videos_channel_dir.is_dir():
        for p in videos_channel_dir.iterdir():
            if p.is_dir():
                slugs.add(p.name)

    ep_nodes: list[dict[str, Any]] = []
    for slug in sorted(slugs, key=str.lower):
        ep_kit_dir = episodes_dir / slug / "07_youtube_upload_kit"
        export_slug_dir = videos_channel_dir / slug

        seen_names: set[str] = set()
        kit_files: list[dict[str, Any]] = []

        # 1. Include all files inside 07_youtube_upload_kit (if present)
        if ep_kit_dir.exists() and ep_kit_dir.is_dir():
            for entry in sorted(ep_kit_dir.iterdir(), key=lambda p: p.name.lower()):
                if entry.is_file():
                    key = entry.name.lower()
                    if key not in seen_names:
                        seen_names.add(key)
                        kit_files.append(
                            _build_file_node(
                                entry,
                                category="youtube_kit",
                                rel_path=f"youtube_kit/{slug}/{entry.name}",
                                slug=slug,
                            )
                        )

        # 2. Include launch kit text, probe, subtitles, and thumbnails from videos/{channel}/{slug}
        if export_slug_dir.exists() and export_slug_dir.is_dir():
            for entry in sorted(export_slug_dir.iterdir(), key=lambda p: p.name.lower()):
                if not entry.is_file():
                    continue
                key = entry.name.lower()
                ext = entry.suffix.lower()
                if key in seen_names:
                    continue
                if key in YOUTUBE_KIT_FILENAMES or ext in IMAGE_EXTS or ext == ".srt":
                    seen_names.add(key)
                    kit_files.append(
                        _build_file_node(
                            entry,
                            category="youtube_kit",
                            rel_path=f"youtube_kit/{slug}/{entry.name}",
                            slug=slug,
                        )
                    )

        folder_path = ep_kit_dir if ep_kit_dir.exists() else (export_slug_dir if export_slug_dir.exists() else episodes_dir / slug)
        try:
            modified_at = folder_path.stat().st_mtime if folder_path.exists() else None
        except OSError:
            modified_at = None

        ep_nodes.append(
            {
                "id": f"youtube_kit:youtube_kit/{slug}",
                "name": slug,
                "kind": "folder",
                "category": "youtube_kit",
                "path": str(folder_path),
                "rel_path": f"youtube_kit/{slug}",
                "size_bytes": None,
                "modified_at": modified_at,
                "ext": "",
                "file_type": "folder",
                "slug": slug,
                "item_count": len(kit_files),
                "children": kit_files,
            }
        )

    return ep_nodes


def _build_videos_children(
    episodes_dir: Path,
    videos_channel_dir: Path,
) -> list[dict[str, Any]]:
    # Start with real directory tree of videos/{channel_id}
    nodes = _scan_dir_tree(
        videos_channel_dir,
        category="videos",
        rel_prefix="videos",
        max_depth=4,
    )

    # Ensure episodes that have rendered videos only inside pipelines/.../05_video or 08_short also appear
    existing_slugs = {n["name"].lower() for n in nodes if n["kind"] == "folder"}
    if episodes_dir.exists() and episodes_dir.is_dir():
        for ep_dir in sorted(episodes_dir.iterdir(), key=lambda p: p.name.lower()):
            if not ep_dir.is_dir() or ep_dir.name.lower() in existing_slugs:
                continue
            video_files: list[dict[str, Any]] = []
            for sub in (ep_dir / "05_video", ep_dir / "08_short"):
                if sub.exists() and sub.is_dir():
                    for f in sorted(sub.iterdir(), key=lambda p: p.name.lower()):
                        if f.is_file() and f.suffix.lower() in VIDEO_EXTS:
                            video_files.append(
                                _build_file_node(
                                    f,
                                    category="videos",
                                    rel_path=f"videos/{ep_dir.name}/{f.name}",
                                    slug=ep_dir.name,
                                )
                            )
            if video_files:
                nodes.append(
                    {
                        "id": f"videos:videos/{ep_dir.name}",
                        "name": ep_dir.name,
                        "kind": "folder",
                        "category": "videos",
                        "path": str(ep_dir / "05_video"),
                        "rel_path": f"videos/{ep_dir.name}",
                        "size_bytes": None,
                        "modified_at": ep_dir.stat().st_mtime,
                        "ext": "",
                        "file_type": "folder",
                        "slug": ep_dir.name,
                        "item_count": len(video_files),
                        "children": video_files,
                    }
                )

    return nodes


def get_channel_explorer_tree(workspace_root: Path, channel_id: str) -> dict[str, Any] | None:
    channel_dir = workspace_root / "pipelines" / channel_id
    if not channel_dir.exists() or not channel_dir.is_dir():
        return None

    videos_channel_dir = workspace_root / "videos" / channel_id
    episodes_dir = channel_dir / "episodes"

    videos_children = _build_videos_children(episodes_dir, videos_channel_dir)
    kit_children = _build_youtube_kit_children(episodes_dir, videos_channel_dir)
    pipeline_children = _scan_dir_tree(
        channel_dir,
        category="pipeline",
        rel_prefix="pipeline",
        max_depth=6,
    )

    roots = [
        {
            "id": "root:videos",
            "name": "Videos",
            "kind": "folder",
            "category": "videos",
            "path": str(videos_channel_dir if videos_channel_dir.exists() else channel_dir),
            "rel_path": "videos",
            "size_bytes": None,
            "modified_at": videos_channel_dir.stat().st_mtime if videos_channel_dir.exists() else None,
            "ext": "",
            "file_type": "folder",
            "slug": None,
            "item_count": len(videos_children),
            "children": videos_children,
        },
        {
            "id": "root:youtube_kit",
            "name": "YouTube Kit",
            "kind": "folder",
            "category": "youtube_kit",
            "path": str(videos_channel_dir if videos_channel_dir.exists() else episodes_dir),
            "rel_path": "youtube_kit",
            "size_bytes": None,
            "modified_at": episodes_dir.stat().st_mtime if episodes_dir.exists() else None,
            "ext": "",
            "file_type": "folder",
            "slug": None,
            "item_count": len(kit_children),
            "children": kit_children,
        },
        {
            "id": "root:pipeline",
            "name": "Pipeline",
            "kind": "folder",
            "category": "pipeline",
            "path": str(channel_dir),
            "rel_path": "pipeline",
            "size_bytes": None,
            "modified_at": channel_dir.stat().st_mtime,
            "ext": "",
            "file_type": "folder",
            "slug": None,
            "item_count": len(pipeline_children),
            "children": pipeline_children,
        },
    ]

    return {
        "channel_id": channel_id,
        "channel_dir": str(channel_dir),
        "videos_dir": str(videos_channel_dir),
        "roots": roots,
    }
