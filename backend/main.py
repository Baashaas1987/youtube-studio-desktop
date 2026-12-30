from __future__ import annotations

import asyncio
import mimetypes
import subprocess
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any

from fastapi import FastAPI, File, HTTPException, Query, UploadFile, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from pydantic import BaseModel

from .ai_bridge import (
    apply_safe_edit,
    build_studio_context,
    detect_ai_providers,
    scaffold_new_channel,
    send_chat_message,
)
from .config_store import (
    get_launch_dir,
    get_workspace_root,
    load_settings,
    save_settings,
    set_avatar_placement,
)
from .discovery import (
    discover_channels,
    get_channel_detail,
    get_channel_explorer_tree,
    get_episode_outputs,
)
from .gates import detect_channel_cli_capabilities, evaluate_episode_gates, write_episode_meta
from .health import run_health_check
from .job_manager import find_host_python, job_manager
from .launch_staging import remove_staged_launch_bundle, stage_video_for_launch
from .watcher import workspace_watcher


@asynccontextmanager
async def lifespan(_app: FastAPI):
    job_manager.set_loop(asyncio.get_running_loop())
    workspace_watcher.start(get_workspace_root())
    try:
        yield
    finally:
        workspace_watcher.stop()


app = FastAPI(title="Multi-Channel YouTube Studio API", version="0.2.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class SettingsUpdate(BaseModel):
    workspace_root: str | None = None
    launch_dir: str | None = None


class LaunchStageRequest(BaseModel):
    channel_id: str
    slug: str
    video_path: str
    thumbnail_path: str | None = None
    launch_dir: str | None = None


class LaunchCleanupRequest(BaseModel):
    bundle_dir: str


class AvatarPlacementUpdate(BaseModel):
    placement: str


class OpenFolderRequest(BaseModel):
    path: str


class SaturationRequest(BaseModel):
    topic: str


class AvatarToggleRequest(BaseModel):
    enabled: bool


class JobRunRequest(BaseModel):
    channel_id: str
    stage: str
    slug: str | None = None
    topic: str | None = None
    pillar: int | None = None
    agent: str | None = None
    yt_subcommand: str | None = None
    short_title: str | None = None
    workers: int = 3


class AiChatRequest(BaseModel):
    provider: str = "claude"
    model: str | None = None
    message: str
    history: list[dict[str, str]] = []
    channel_id: str | None = None
    slug: str | None = None
    failed_job_id: str | None = None


class ApplyEditRequest(BaseModel):
    relative_path: str
    content: str


class ScaffoldChannelRequest(BaseModel):
    slug: str
    name: str
    niche: str
    handle: str = ""
    visual_style: str = ""
    accent_hex: str = "#00E5FF"
    voice_engine: str = "chatterbox"


@app.get("/api/health/ping")
def health_ping() -> dict[str, bool]:
    return {"ok": True}


@app.get("/api/health")
def health_check() -> dict[str, Any]:
    return run_health_check(get_workspace_root())


@app.get("/api/settings")
def read_settings() -> dict[str, Any]:
    return load_settings()


@app.put("/api/settings")
def update_settings(payload: SettingsUpdate) -> dict[str, Any]:
    updates: dict[str, Any] = {}
    if payload.workspace_root is not None:
        ws = Path(payload.workspace_root.strip())
        if not ws.exists() or not ws.is_dir():
            raise HTTPException(status_code=400, detail=f"Workspace folder does not exist: {ws}")
        updates["workspace_root"] = str(ws)
        workspace_watcher.start(ws)
    if payload.launch_dir is not None:
        ld = Path(payload.launch_dir.strip())
        ld.mkdir(parents=True, exist_ok=True)
        updates["launch_dir"] = str(ld)
        updates["launch_dir_configured"] = True
    return save_settings(updates)


@app.post("/api/launch/stage")
def post_launch_stage(payload: LaunchStageRequest) -> dict[str, Any]:
    launch_root = Path(payload.launch_dir.strip()) if payload.launch_dir else get_launch_dir()
    if payload.launch_dir:
        launch_root.mkdir(parents=True, exist_ok=True)
        save_settings({"launch_dir": str(launch_root), "launch_dir_configured": True})
    try:
        return stage_video_for_launch(
            workspace_root=get_workspace_root(),
            launch_root=launch_root,
            channel_id=payload.channel_id,
            slug=payload.slug,
            video_path_str=payload.video_path,
            thumbnail_path_str=payload.thumbnail_path,
        )
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc))
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


@app.post("/api/launch/cleanup")
def post_launch_cleanup(payload: LaunchCleanupRequest) -> dict[str, Any]:
    try:
        return remove_staged_launch_bundle(get_launch_dir(), payload.bundle_dir)
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc))
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


@app.get("/api/channels")
def list_channels() -> dict[str, Any]:
    ws = get_workspace_root()
    channels = discover_channels(ws)
    return {"workspace_root": str(ws), "channels": channels}


@app.get("/api/channels/{channel_id}")
def read_channel(channel_id: str) -> dict[str, Any]:
    detail = get_channel_detail(get_workspace_root(), channel_id)
    if not detail:
        raise HTTPException(status_code=404, detail=f"Channel not found: {channel_id}")
    return detail


@app.get("/api/channels/{channel_id}/explorer")
def read_channel_explorer(channel_id: str) -> dict[str, Any]:
    tree = get_channel_explorer_tree(get_workspace_root(), channel_id)
    if not tree:
        raise HTTPException(status_code=404, detail=f"Channel not found: {channel_id}")
    return tree


@app.get("/api/channels/{channel_id}/episodes/{slug}/outputs")
def read_episode_outputs(channel_id: str, slug: str) -> dict[str, Any]:
    data = get_episode_outputs(get_workspace_root(), channel_id, slug)
    if not data:
        raise HTTPException(status_code=404, detail=f"Episode outputs not found: {channel_id}/{slug}")
    return data


@app.get("/api/channels/{channel_id}/episodes/{slug}/gates")
def read_episode_gates(channel_id: str, slug: str) -> dict[str, Any]:
    try:
        return evaluate_episode_gates(get_workspace_root(), channel_id, slug)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc))


@app.post("/api/channels/{channel_id}/episodes/{slug}/stills/approve")
def approve_episode_stills(channel_id: str, slug: str) -> dict[str, Any]:
    ws = get_workspace_root()
    ep_dir = ws / "pipelines" / channel_id / "episodes" / slug
    if not ep_dir.exists():
        raise HTTPException(status_code=404, detail=f"Episode not found: {slug}")
    gates = evaluate_episode_gates(ws, channel_id, slug)
    if not gates["artifacts"]["stills"]:
        raise HTTPException(status_code=400, detail="No QC stills found in 05_video/scene/stills/.")
    write_episode_meta(ep_dir, {"stills_approved": True})
    return evaluate_episode_gates(ws, channel_id, slug)


@app.post("/api/channels/{channel_id}/episodes/{slug}/avatar/toggle")
def toggle_episode_avatar(channel_id: str, slug: str, payload: AvatarToggleRequest) -> dict[str, Any]:
    ws = get_workspace_root()
    ep_dir = ws / "pipelines" / channel_id / "episodes" / slug
    if not ep_dir.exists():
        raise HTTPException(status_code=404, detail=f"Episode not found: {slug}")
    write_episode_meta(ep_dir, {"avatar_enabled": payload.enabled})
    return evaluate_episode_gates(ws, channel_id, slug)


@app.post("/api/channels/{channel_id}/saturation")
def run_saturation_preflight(channel_id: str, payload: SaturationRequest) -> dict[str, Any]:
    """Run deterministic saturation gate (exit 0 = clear, exit 2 = SATURATED)."""
    ws = get_workspace_root()
    ch_dir = ws / "pipelines" / channel_id
    if not (ch_dir / "pipeline.py").exists():
        raise HTTPException(status_code=404, detail=f"Channel not found: {channel_id}")
    topic = payload.topic.strip()
    if not topic:
        raise HTTPException(status_code=400, detail="Topic is required.")

    py = find_host_python()
    try:
        proc = subprocess.run(
            [py, "pipeline.py", "saturation", topic],
            cwd=str(ch_dir),
            capture_output=True,
            text=True,
            timeout=60,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
        return {
            "exit_code": proc.returncode,
            "saturated": proc.returncode == 2,
            "clear": proc.returncode == 0,
            "output": (proc.stdout + "\n" + proc.stderr).strip(),
        }
    except subprocess.TimeoutExpired:
        raise HTTPException(status_code=504, detail="Saturation check timed out.")
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


@app.put("/api/channels/{channel_id}/avatar-placement")
def update_avatar_placement(channel_id: str, payload: AvatarPlacementUpdate) -> dict[str, Any]:
    allowed = {"off", "corner_bl", "corner_br", "intro_outro", "split_screen"}
    if payload.placement not in allowed:
        raise HTTPException(status_code=400, detail=f"Invalid placement: {payload.placement}")
    set_avatar_placement(channel_id, payload.placement)
    return {"channel_id": channel_id, "placement": payload.placement}


@app.post("/api/channels/{channel_id}/assets/voice")
async def upload_voice_ref(channel_id: str, file: UploadFile = File(...)) -> dict[str, Any]:
    ws = get_workspace_root()
    detail = get_channel_detail(ws, channel_id)
    if not detail:
        raise HTTPException(status_code=404, detail=f"Channel not found: {channel_id}")
    if detail["is_kokoro_locked"]:
        raise HTTPException(
            status_code=403,
            detail="Hard Studio Rule: subsection-petty is locked to local Kokoro-82M (bm_george) and cannot use personal voice_ref.wav.",
        )
    filename = (file.filename or "").lower()
    if not filename.endswith(".wav"):
        raise HTTPException(status_code=400, detail="Voice reference must be a .wav file.")

    assets_dir = ws / "pipelines" / channel_id / "assets"
    assets_dir.mkdir(parents=True, exist_ok=True)
    target = assets_dir / "voice_ref.wav"
    content = await file.read()
    target.write_bytes(content)
    refreshed = get_channel_detail(ws, channel_id)
    return {"ok": True, "voice_ref": refreshed["assets"]["voice_ref"] if refreshed else None}


@app.post("/api/channels/{channel_id}/assets/avatar")
async def upload_avatar_ref(channel_id: str, file: UploadFile = File(...)) -> dict[str, Any]:
    ws = get_workspace_root()
    detail = get_channel_detail(ws, channel_id)
    if not detail:
        raise HTTPException(status_code=404, detail=f"Channel not found: {channel_id}")
    filename = (file.filename or "").lower()
    ext = Path(filename).suffix.lower()
    if ext not in {".png", ".jpg", ".jpeg"}:
        raise HTTPException(status_code=400, detail="Avatar image must be .png or .jpg/.jpeg.")

    assets_dir = ws / "pipelines" / channel_id / "assets"
    assets_dir.mkdir(parents=True, exist_ok=True)
    for old_ext in (".png", ".jpg", ".jpeg"):
        old_file = assets_dir / f"avatar_ref{old_ext}"
        if old_file.exists() and old_ext != ext:
            old_file.unlink(missing_ok=True)

    target = assets_dir / f"avatar_ref{'.jpg' if ext == '.jpeg' else ext}"
    content = await file.read()
    target.write_bytes(content)
    refreshed = get_channel_detail(ws, channel_id)
    return {"ok": True, "avatar_ref": refreshed["assets"]["avatar_ref"] if refreshed else None}


# ---- Job Queue & Pipeline Runner (Milestone 2) ----


@app.get("/api/jobs")
def list_jobs() -> dict[str, Any]:
    return {"jobs": job_manager.list_jobs()}


@app.get("/api/jobs/{job_id}")
def read_job(job_id: str) -> dict[str, Any]:
    job = job_manager.get_job(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    return job


@app.post("/api/jobs/{job_id}/cancel")
async def cancel_job(job_id: str) -> dict[str, Any]:
    res = await job_manager.cancel_job(job_id)
    if not res:
        raise HTTPException(status_code=404, detail="Job not found")
    return {"ok": True, "job": res}


@app.post("/api/jobs/run")
async def run_pipeline_stage(payload: JobRunRequest) -> dict[str, Any]:
    ws = get_workspace_root()
    detail = get_channel_detail(ws, payload.channel_id)
    if not detail:
        raise HTTPException(status_code=404, detail=f"Channel not found: {payload.channel_id}")

    ch_dir = ws / "pipelines" / payload.channel_id
    cli_caps = detect_channel_cli_capabilities(ch_dir)
    py = find_host_python()
    stage = payload.stage.strip().lower()
    slug = (payload.slug or "").strip()
    ep_dir = (ch_dir / "episodes" / slug) if slug else None

    # Helper to load gates when slug is present
    gates_info = evaluate_episode_gates(ws, payload.channel_id, slug) if slug and ep_dir and ep_dir.exists() else None

    cmd: list[str]
    label: str
    is_video_render = False
    is_kaggle = False
    cwd = ch_dir

    if stage == "saturation":
        if not payload.topic or not payload.topic.strip():
            raise HTTPException(status_code=400, detail="Topic is required for saturation check.")
        cmd = [py, "pipeline.py", "saturation", payload.topic.strip()]
        label = f"Saturation Check: {payload.topic.strip()}"

    elif stage == "init":
        if not slug:
            raise HTTPException(status_code=400, detail="Episode slug is required for init.")
        cmd = [py, "pipeline.py", "init", slug]
        if cli_caps["init_flag"] and payload.pillar:
            cmd.extend([cli_caps["init_flag"], str(payload.pillar)])
        if payload.agent:
            cmd.extend(["--agent", payload.agent])
        label = f"Init Episode: {slug}"

    elif stage in ("pitch", "research", "script", "bible", "package"):
        if not slug:
            raise HTTPException(status_code=400, detail=f"Episode slug is required for {stage}.")
        cmd = [py, "pipeline.py", stage, slug]
        if payload.agent:
            cmd.extend(["--agent", payload.agent])
        label = f"{stage.title()} ({slug})"

    elif stage == "lint":
        if not slug:
            raise HTTPException(status_code=400, detail="Episode slug is required for lint.")
        script_rel = f"episodes/{slug}/03_script.md"
        if not (ch_dir / script_rel).exists():
            raise HTTPException(status_code=400, detail=f"{script_rel} does not exist yet.")
        cmd = [py, "pipeline.py", "lint", script_rel]
        label = f"Humanizer Lint ({slug})"

    elif stage == "humanize":
        if not slug:
            raise HTTPException(status_code=400, detail="Episode slug is required for humanize.")
        cmd = [py, "pipeline.py", "humanize", slug]
        label = f"Humanize & Parse ({slug})"

    elif stage == "voice":
        if not slug or not gates_info:
            raise HTTPException(status_code=400, detail="Valid episode slug is required for voiceover.")
        if not gates_info["gates"]["humanizer_passed"]:
            raise HTTPException(
                status_code=403,
                detail="Hard Studio Rule (Humanizer Gate): Run lint on 03_script.md and pass with exit code 0 before voice synthesis.",
            )
        if detail["is_kokoro_locked"]:
            # STRICT VOICE SPLIT: subsection-petty MUST use local Kokoro-82M (bm_george)
            kokoro_script = ch_dir / "scripts" / "run_kokoro_voice.py"
            if not kokoro_script.exists():
                raise HTTPException(status_code=400, detail="scripts/run_kokoro_voice.py not found.")
            cmd = [py, "scripts/run_kokoro_voice.py", slug]
            label = f"Kokoro-82M Voice (bm_george) — {slug}"
            is_kaggle = False
        else:
            # Cloned Chatterbox on Kaggle T4
            kaggle_script = ch_dir / "scripts" / "run_kaggle_voice.py"
            if kaggle_script.exists():
                cmd = [py, "scripts/run_kaggle_voice.py", slug]
            else:
                cmd = [py, "pipeline.py", "voice", slug]
            label = f"Kaggle T4 Chatterbox Voice — {slug}"
            is_kaggle = True

    elif stage == "avatar":
        if not slug or not gates_info:
            raise HTTPException(status_code=400, detail="Valid episode slug is required for Talking Avatar.")
        if not gates_info["gates"]["avatar_enabled"]:
            raise HTTPException(status_code=400, detail="Talking Avatar is toggled Off for this episode.")
        if not gates_info["gates"]["avatar_unlocked"]:
            raise HTTPException(
                status_code=403,
                detail="Audio-First Lock: Synthesize episode narration (timing_manifest.json or scene_XX.wav) before generating Talking Avatar.",
            )
        avatar_script = ch_dir / "scripts" / "run_kaggle_avatar.py"
        if not avatar_script.exists():
            raise HTTPException(
                status_code=400,
                detail=f"Optional add-on script scripts/run_kaggle_avatar.py not found in pipelines/{payload.channel_id}/scripts/.",
            )
        cmd = [py, "scripts/run_kaggle_avatar.py", slug]
        label = f"Kaggle T4 Talking Avatar — {slug}"
        is_kaggle = True

    elif stage == "mix_sfx":
        if not slug or not gates_info:
            raise HTTPException(status_code=400, detail="Valid episode slug is required for audio mix/SFX.")
        subcmd = cli_caps["audio_mix_command"]
        cmd = [py, "pipeline.py", subcmd, slug]
        label = f"Audio Mix / SFX ({subcmd}) — {slug}"

    elif stage == "stills":
        if not slug or not gates_info:
            raise HTTPException(status_code=400, detail="Valid episode slug is required for QC stills.")
        if not gates_info["gates"]["audio_first_unlocked"]:
            raise HTTPException(
                status_code=403,
                detail="Hard Studio Rule (Audio-First Lock): 04_audio/timing_manifest.json must exist before rendering stills.",
            )
        if not gates_info["artifacts"]["has_render_mjs"]:
            raise HTTPException(status_code=400, detail="05_video/scene/render.mjs does not exist yet.")
        cmd = ["node", f"episodes/{slug}/05_video/scene/render.mjs", "stills"]
        label = f"lemo-opuscar QC Stills — {slug}"

    elif stage == "render_video":
        if not slug or not gates_info:
            raise HTTPException(status_code=400, detail="Valid episode slug is required for video render.")
        if not gates_info["gates"]["audio_first_unlocked"]:
            raise HTTPException(
                status_code=403,
                detail="Hard Studio Rule (Audio-First Lock): 04_audio/timing_manifest.json must exist before rendering video.",
            )
        if not gates_info["gates"]["stills_approved"]:
            raise HTTPException(
                status_code=403,
                detail="QC Stills Gate: Generate and approve 05_video/scene/stills/*.jpg in the QC Stills modal before full render.",
            )
        workers = max(1, min(6, int(payload.workers or 3)))
        cmd = ["node", f"episodes/{slug}/05_video/scene/render.mjs", "video", str(workers)]
        label = f"lemo-opuscar Full Render ({workers} workers) — {slug}"
        is_video_render = True

    elif stage == "assemble":
        if not slug or not gates_info:
            raise HTTPException(status_code=400, detail="Valid episode slug is required for assemble.")
        if not gates_info["gates"]["humanizer_passed"]:
            raise HTTPException(
                status_code=403,
                detail="Hard Studio Rule (Humanizer Gate): Script lint must pass before export/assembly.",
            )
        if not gates_info["gates"]["audio_first_unlocked"]:
            raise HTTPException(
                status_code=403,
                detail="Hard Studio Rule (Audio-First Lock): 04_audio/timing_manifest.json is required.",
            )
        cmd = [py, "pipeline.py", "assemble", slug, "--use-master-narration"]
        label = f"Assemble & Export 16:9 (-14 LUFS) — {slug}"
        is_video_render = True

    elif stage == "short_init":
        if not slug:
            raise HTTPException(status_code=400, detail="Episode slug is required.")
        cmd = [py, "pipeline.py", "short", slug, "--init"]
        label = f"Init Standalone 9:16 Short — {slug}"

    elif stage == "short_render":
        if not slug or not gates_info:
            raise HTTPException(status_code=400, detail="Valid episode slug is required.")
        if not gates_info["artifacts"]["has_short_render_mjs"]:
            raise HTTPException(status_code=400, detail="08_short/scene/render.mjs does not exist yet.")
        cmd = ["node", f"episodes/{slug}/08_short/scene/render.mjs"]
        label = f"Render Standalone 9:16 Short — {slug}"
        is_video_render = True

    elif stage == "short_mux":
        if not slug:
            raise HTTPException(status_code=400, detail="Episode slug is required.")
        cmd = [py, "pipeline.py", "short", slug]
        if payload.short_title and payload.short_title.strip():
            cmd.extend(["--title", payload.short_title.strip()])
        label = f"Mux & Export 9:16 Short — {slug}"
        is_video_render = True

    elif stage == "kit":
        if not slug:
            raise HTTPException(status_code=400, detail="Episode slug is required.")
        cmd = [py, "pipeline.py", "kit", slug]
        label = f"Build Upload Kit — {slug}"

    elif stage == "yt":
        if not slug:
            raise HTTPException(status_code=400, detail="Episode slug is required.")
        sub = (payload.yt_subcommand or "check").strip().lower()
        allowed_yt = {"skills", "hook", "title", "chapters", "edl", "retention", "viral", "check", "track"}
        if sub not in allowed_yt:
            raise HTTPException(status_code=400, detail=f"Invalid yt subcommand: {sub}")
        cmd = [py, "pipeline.py", "yt", sub, slug]
        label = f"YT Assistant ({sub}) — {slug}"

    else:
        raise HTTPException(status_code=400, detail=f"Unknown stage: {stage}")

    rec = await job_manager.enqueue(
        channel_id=payload.channel_id,
        slug=slug or None,
        stage=stage,
        label=label,
        command=cmd,
        cwd=cwd,
        is_video_render=is_video_render,
        is_kaggle=is_kaggle,
        ep_dir=ep_dir,
    )
    return {"ok": True, "job": rec.to_dict(include_logs=False)}


@app.websocket("/ws/jobs")
async def ws_jobs(ws: WebSocket) -> None:
    await job_manager.register_ws(ws)
    try:
        while True:
            # Keep connection alive; ignore client pings
            await ws.receive_text()
    except WebSocketDisconnect:
        job_manager.unregister_ws(ws)
    except Exception:
        job_manager.unregister_ws(ws)


# ---- Milestone 3: AI Chat Subscription Bridge, Safe Edits & New Channel Scaffolder ----


@app.get("/api/ai/providers")
def get_ai_providers() -> dict[str, Any]:
    return {"providers": detect_ai_providers()}


@app.get("/api/ai/context")
def get_ai_context(
    channel_id: str | None = Query(default=None),
    slug: str | None = Query(default=None),
    failed_job_id: str | None = Query(default=None),
) -> dict[str, Any]:
    return build_studio_context(get_workspace_root(), channel_id, slug, failed_job_id)


@app.post("/api/ai/chat")
async def post_ai_chat(payload: AiChatRequest) -> dict[str, Any]:
    if not payload.message.strip():
        raise HTTPException(status_code=400, detail="Message cannot be empty.")
    return await send_chat_message(
        workspace_root=get_workspace_root(),
        provider=payload.provider,
        model=payload.model,
        message=payload.message.strip(),
        history=payload.history,
        channel_id=payload.channel_id,
        slug=payload.slug,
        failed_job_id=payload.failed_job_id,
    )


@app.post("/api/ai/edits/apply")
def post_apply_edit(payload: ApplyEditRequest) -> dict[str, Any]:
    try:
        return apply_safe_edit(get_workspace_root(), payload.relative_path, payload.content)
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc))
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


@app.post("/api/channels/scaffold")
def post_scaffold_channel(payload: ScaffoldChannelRequest) -> dict[str, Any]:
    try:
        return scaffold_new_channel(
            workspace_root=get_workspace_root(),
            slug=payload.slug,
            name=payload.name,
            niche=payload.niche,
            handle=payload.handle,
            visual_style=payload.visual_style,
            accent_hex=payload.accent_hex,
            voice_engine=payload.voice_engine,
        )
    except FileExistsError as exc:
        raise HTTPException(status_code=409, detail=str(exc))
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


# ---- Media & System ----


@app.get("/api/files/text")
def read_text_file(path: str = Query(..., description="Absolute path inside workspace root")) -> dict[str, Any]:
    ws = get_workspace_root().resolve()
    try:
        target = Path(path).resolve()
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid file path")

    if not str(target).lower().startswith(str(ws).lower()):
        raise HTTPException(status_code=403, detail="Access denied outside workspace root")
    if not target.exists() or not target.is_file():
        raise HTTPException(status_code=404, detail="File not found")

    max_bytes = 256 * 1024
    raw = target.read_bytes()
    truncated = len(raw) > max_bytes
    text = raw[:max_bytes].decode("utf-8", errors="replace")
    return {
        "path": str(target),
        "filename": target.name,
        "size_bytes": len(raw),
        "truncated": truncated,
        "content": text,
    }


@app.get("/api/media")
def stream_media(path: str = Query(..., description="Absolute path inside workspace root")) -> FileResponse:
    ws = get_workspace_root().resolve()
    try:
        target = Path(path).resolve()
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid media path")

    if not str(target).lower().startswith(str(ws).lower()):
        raise HTTPException(status_code=403, detail="Access denied outside workspace root")
    if not target.exists() or not target.is_file():
        raise HTTPException(status_code=404, detail="Media file not found")

    media_type, _ = mimetypes.guess_type(str(target))
    return FileResponse(path=str(target), media_type=media_type or "application/octet-stream")


@app.post("/api/system/open-folder")
def open_folder_explorer(payload: OpenFolderRequest) -> dict[str, Any]:
    target = Path(payload.path)
    if not target.exists():
        raise HTTPException(status_code=404, detail=f"Folder does not exist: {target}")
    try:
        subprocess.Popen(["explorer.exe", str(target)])
        return {"ok": True}
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))
