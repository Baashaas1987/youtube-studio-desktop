from __future__ import annotations

import asyncio
import shutil
import subprocess
import time
import uuid
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from fastapi import WebSocket

from .gates import write_episode_meta


def find_host_python() -> str:
    py = shutil.which("python")
    if py and ".venv" not in py.lower():
        return py
    py3 = shutil.which("python3")
    if py3:
        return py3
    return "python"


@dataclass
class JobRecord:
    id: str
    channel_id: str
    slug: str | None
    stage: str
    label: str
    command: list[str]
    cwd: str
    is_video_render: bool = False
    is_kaggle: bool = False
    status: str = "queued"  # queued | running | complete | error | canceled
    exit_code: int | None = None
    created_at: float = field(default_factory=time.time)
    started_at: float | None = None
    finished_at: float | None = None
    logs: list[str] = field(default_factory=list)
    pid: int | None = None

    def to_dict(self, include_logs: bool = False) -> dict[str, Any]:
        payload: dict[str, Any] = {
            "id": self.id,
            "channel_id": self.channel_id,
            "slug": self.slug,
            "stage": self.stage,
            "label": self.label,
            "command": " ".join(self.command),
            "cwd": self.cwd,
            "is_video_render": self.is_video_render,
            "is_kaggle": self.is_kaggle,
            "status": self.status,
            "exit_code": self.exit_code,
            "created_at": self.created_at,
            "started_at": self.started_at,
            "finished_at": self.finished_at,
            "log_count": len(self.logs),
        }
        if include_logs:
            payload["logs"] = self.logs[-1500:]
        return payload


class JobManager:
    def __init__(self) -> None:
        self.jobs: dict[str, JobRecord] = {}
        self._processes: dict[str, asyncio.subprocess.Process] = {}
        self._render_semaphore = asyncio.Semaphore(1)  # Max 1 concurrent video render
        self._ws_clients: set[WebSocket] = set()
        self._loop: asyncio.AbstractEventLoop | None = None

    def set_loop(self, loop: asyncio.AbstractEventLoop) -> None:
        self._loop = loop

    async def register_ws(self, ws: WebSocket) -> None:
        await ws.accept()
        self._ws_clients.add(ws)

    def unregister_ws(self, ws: WebSocket) -> None:
        self._ws_clients.discard(ws)

    async def broadcast(self, event: dict[str, Any]) -> None:
        dead: list[WebSocket] = []
        for ws in list(self._ws_clients):
            try:
                await ws.send_json(event)
            except Exception:
                dead.append(ws)
        for ws in dead:
            self._ws_clients.discard(ws)

    def broadcast_threadsafe(self, event: dict[str, Any]) -> None:
        if self._loop and self._loop.is_running():
            asyncio.run_coroutine_threadsafe(self.broadcast(event), self._loop)

    def list_jobs(self, limit: int = 50) -> list[dict[str, Any]]:
        ordered = sorted(self.jobs.values(), key=lambda j: j.created_at, reverse=True)
        return [j.to_dict(include_logs=False) for j in ordered[:limit]]

    def get_job(self, job_id: str) -> dict[str, Any] | None:
        j = self.jobs.get(job_id)
        return j.to_dict(include_logs=True) if j else None

    async def enqueue(
        self,
        *,
        channel_id: str,
        slug: str | None,
        stage: str,
        label: str,
        command: list[str],
        cwd: Path,
        is_video_render: bool = False,
        is_kaggle: bool = False,
        ep_dir: Path | None = None,
    ) -> JobRecord:
        job_id = uuid.uuid4().hex[:10]
        rec = JobRecord(
            id=job_id,
            channel_id=channel_id,
            slug=slug,
            stage=stage,
            label=label,
            command=command,
            cwd=str(cwd),
            is_video_render=is_video_render,
            is_kaggle=is_kaggle,
            status="queued",
        )
        self.jobs[job_id] = rec
        await self.broadcast({"type": "job_update", "job": rec.to_dict(include_logs=False)})
        asyncio.create_task(self._run_job(rec, ep_dir))
        return rec

    async def _run_job(self, rec: JobRecord, ep_dir: Path | None) -> None:
        if rec.is_video_render:
            async with self._render_semaphore:
                if rec.status == "canceled":
                    return
                await self._execute_process(rec, ep_dir)
        else:
            await self._execute_process(rec, ep_dir)

    async def _execute_process(self, rec: JobRecord, ep_dir: Path | None) -> None:
        rec.status = "running"
        rec.started_at = time.time()
        await self.broadcast({"type": "job_update", "job": rec.to_dict(include_logs=False)})

        try:
            proc = await asyncio.create_subprocess_exec(
                *rec.command,
                cwd=rec.cwd,
                stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.STDOUT,
                creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
            )
            rec.pid = proc.pid
            self._processes[rec.id] = proc

            assert proc.stdout is not None
            while True:
                raw_line = await proc.stdout.readline()
                if not raw_line:
                    break
                line = raw_line.decode("utf-8", errors="replace").rstrip("\r\n")
                rec.logs.append(line)
                if len(rec.logs) > 4000:
                    rec.logs = rec.logs[-3000:]
                await self.broadcast({"type": "job_log", "job_id": rec.id, "line": line})

            rc = await proc.wait()
            rec.exit_code = rc
            if rec.status != "canceled":
                rec.status = "complete" if rc == 0 else "error"
        except Exception as exc:
            err_line = f"[studio-runner] Failed to execute command: {exc}"
            rec.logs.append(err_line)
            await self.broadcast({"type": "job_log", "job_id": rec.id, "line": err_line})
            rec.exit_code = -1
            if rec.status != "canceled":
                rec.status = "error"
        finally:
            rec.finished_at = time.time()
            self._processes.pop(rec.id, None)

            # Persist deterministic gate results for lint & stills
            if ep_dir and ep_dir.exists():
                if rec.stage == "lint":
                    write_episode_meta(
                        ep_dir,
                        {
                            "lint_passed": rec.exit_code == 0,
                            "lint_exit_code": rec.exit_code,
                        },
                    )
                elif rec.stage == "stills" and rec.exit_code == 0:
                    # Reset approval when fresh stills are generated so human must review them
                    write_episode_meta(ep_dir, {"stills_approved": False})

            await self.broadcast({"type": "job_update", "job": rec.to_dict(include_logs=False)})

    async def cancel_job(self, job_id: str) -> dict[str, Any] | None:
        rec = self.jobs.get(job_id)
        if not rec:
            return None
        if rec.status in ("complete", "error", "canceled"):
            return rec.to_dict(include_logs=False)

        rec.status = "canceled"
        proc = self._processes.get(job_id)
        if proc and proc.pid:
            try:
                # Terminate entire process tree cleanly on Windows (node -> chromium/ffmpeg)
                subprocess.run(
                    ["taskkill", "/F", "/T", "/PID", str(proc.pid)],
                    capture_output=True,
                    creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
                )
            except Exception:
                try:
                    proc.kill()
                except Exception:
                    pass
        rec.logs.append("[studio-runner] Job canceled by user.")
        await self.broadcast(
            {"type": "job_log", "job_id": rec.id, "line": "[studio-runner] Job canceled by user."}
        )
        await self.broadcast({"type": "job_update", "job": rec.to_dict(include_logs=False)})
        return rec.to_dict(include_logs=False)


job_manager = JobManager()
