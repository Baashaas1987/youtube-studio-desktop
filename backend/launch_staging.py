from __future__ import annotations

import re
import shutil
from pathlib import Path
from typing import Any

from .discovery import get_episode_outputs


def _safe_filename(name: str) -> str:
    cleaned = re.sub(r'[<>:"/\\|?*\x00-\x1f]+', "", name).strip()
    cleaned = re.sub(r"\s+", " ", cleaned)
    return cleaned[:96] or "episode"


def _find_thumbnail_prompts(workspace_root: Path, channel_id: str, slug: str) -> str:
    candidates = [
        workspace_root / "videos" / channel_id / slug / "thumbnail_prompts.md",
        workspace_root / "pipelines" / channel_id / "episodes" / slug / "07_youtube_upload_kit" / "thumbnail_prompts.md",
        workspace_root / "pipelines" / channel_id / "episodes" / slug / "06_packaging.md",
    ]
    for p in candidates:
        if p.exists():
            try:
                return p.read_text(encoding="utf-8", errors="replace").strip()
            except Exception:
                pass
    return ""


def stage_video_for_launch(
    *,
    workspace_root: Path,
    launch_root: Path,
    channel_id: str,
    slug: str,
    video_path_str: str,
    thumbnail_path_str: str | None = None,
) -> dict[str, Any]:
    """
    Create 2 files (or 3 if a thumbnail exists) inside `<launch_root>/<channel_id> - <slug>/`:
      1. Video MP4 copy (named from first title or source video filename)
      2. Single consolidated `*_launch_details.txt` with titles, description, chapters, tags, pinned comment & thumbnail prompts
      3. Thumbnail JPG/PNG copy (only if a thumbnail exists)
    """
    ws_resolved = workspace_root.resolve()
    video_src = Path(video_path_str).resolve()
    if not str(video_src).lower().startswith(str(ws_resolved).lower()):
        raise PermissionError("Video source must be inside the studio workspace root.")
    if not video_src.exists() or not video_src.is_file():
        raise FileNotFoundError(f"Rendered video not found: {video_src}")

    outputs = get_episode_outputs(workspace_root, channel_id, slug)
    if not outputs:
        raise FileNotFoundError(f"Episode outputs not found for {channel_id}/{slug}")

    # Create launch root & per-episode staging subfolder
    launch_root.mkdir(parents=True, exist_ok=True)
    bundle_dir = launch_root / _safe_filename(f"{channel_id} - {slug}")
    bundle_dir.mkdir(parents=True, exist_ok=True)

    # Determine friendly base name (line 1 of titles.txt if available, else video stem)
    is_short = "short" in video_src.name.lower() or "9x16" in video_src.name.lower()
    base_title = outputs["titles"][0] if outputs["titles"] else video_src.stem
    stem = _safe_filename(f"{base_title} [SHORT]" if is_short else base_title)

    created_files: list[dict[str, Any]] = []

    # 1. Copy Video MP4
    video_dest = bundle_dir / f"{stem}{video_src.suffix.lower() or '.mp4'}"
    shutil.copy2(video_src, video_dest)
    created_files.append(
        {
            "kind": "video",
            "filename": video_dest.name,
            "path": str(video_dest),
            "size_bytes": video_dest.stat().st_size,
        }
    )

    # 2. Create consolidated Launch Details .txt document
    thumb_prompts = _find_thumbnail_prompts(workspace_root, channel_id, slug)
    chapters_block = "\n".join(f"{c['timestamp']} {c['label']}" for c in outputs.get("chapters") or [])

    doc_sections = [
        "============================================================",
        f"YOUTUBE LAUNCH DETAILS — {channel_id} / {slug}",
        "============================================================",
        f"Video File: {video_dest.name}",
        f"Format: {'9:16 Standalone Short' if is_short else '16:9 Long-Form Master'}",
        f"AI Altered Content Disclosure: {'YES (Required)' if outputs.get('requires_altered_content_disclosure') else 'NO (Stylized Animation)'}",
        "",
        "------------------------------------------------------------",
        "1. TITLES (A/B Variants)",
        "------------------------------------------------------------",
        outputs.get("titles_raw") or "(No titles.txt found)",
        "",
        "------------------------------------------------------------",
        "2. DESCRIPTION",
        "------------------------------------------------------------",
        outputs.get("description") or "(No description.txt found)",
    ]

    if chapters_block:
        doc_sections.extend(
            [
                "",
                "------------------------------------------------------------",
                "3. AUTO-GENERATED CHAPTER TIMESTAMPS",
                "------------------------------------------------------------",
                chapters_block,
            ]
        )

    doc_sections.extend(
        [
            "",
            "------------------------------------------------------------",
            "4. TAGS",
            "------------------------------------------------------------",
            outputs.get("tags") or "(No tags.txt found)",
        ]
    )

    if outputs.get("pinned_comment"):
        doc_sections.extend(
            [
                "",
                "------------------------------------------------------------",
                "5. PINNED COMMENT",
                "------------------------------------------------------------",
                outputs["pinned_comment"],
            ]
        )

    doc_sections.extend(
        [
            "",
            "------------------------------------------------------------",
            "6. THUMBNAIL PROMPTS",
            "------------------------------------------------------------",
            thumb_prompts or "(No thumbnail_prompts.md found)",
            "",
        ]
    )

    txt_dest = bundle_dir / f"{stem}_launch_details.txt"
    txt_dest.write_text("\n".join(doc_sections), encoding="utf-8")
    created_files.append(
        {
            "kind": "launch_details",
            "filename": txt_dest.name,
            "path": str(txt_dest),
            "size_bytes": txt_dest.stat().st_size,
        }
    )

    # 3. Optional 3rd file: Thumbnail (if one exists)
    thumb_src: Path | None = None
    if thumbnail_path_str:
        cand = Path(thumbnail_path_str).resolve()
        if str(cand).lower().startswith(str(ws_resolved).lower()) and cand.exists() and cand.is_file():
            thumb_src = cand
    if not thumb_src and outputs.get("thumbnails"):
        cand = Path(outputs["thumbnails"][0]["path"]).resolve()
        if cand.exists() and cand.is_file():
            thumb_src = cand

    if thumb_src:
        thumb_dest = bundle_dir / f"{stem}_thumbnail{thumb_src.suffix.lower()}"
        shutil.copy2(thumb_src, thumb_dest)
        created_files.append(
            {
                "kind": "thumbnail",
                "filename": thumb_dest.name,
                "path": str(thumb_dest),
                "size_bytes": thumb_dest.stat().st_size,
            }
        )

    return {
        "ok": True,
        "bundle_dir": str(bundle_dir),
        "launch_root": str(launch_root),
        "file_count": len(created_files),
        "has_thumbnail": thumb_src is not None,
        "files": created_files,
    }


def remove_staged_launch_bundle(launch_root: Path, bundle_dir_str: str) -> dict[str, Any]:
    """Safely remove a staged launch folder after upload (strictly inside launch_root)."""
    root_resolved = launch_root.resolve()
    target = Path(bundle_dir_str).resolve()
    if target == root_resolved or not str(target).lower().startswith(str(root_resolved).lower()):
        raise PermissionError("Refused to delete folder outside the configured Launch Directory.")
    if not target.exists():
        return {"ok": True, "removed": False, "detail": "Folder was already removed."}
    shutil.rmtree(target)
    return {"ok": True, "removed": True, "bundle_dir": str(target)}
