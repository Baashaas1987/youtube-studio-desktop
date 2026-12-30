from __future__ import annotations

import time
from pathlib import Path

from watchdog.events import FileSystemEvent, FileSystemEventHandler
from watchdog.observers import Observer

from .job_manager import job_manager

WATCHED_FILENAMES = {
    "state.json",
    "timing_manifest.json",
    "master_mix.wav",
    "avatar_clip.mp4",
    "final_episode.mp4",
    "short_9x16.mp4",
}


class _StudioEventHandler(FileSystemEventHandler):
    def __init__(self) -> None:
        super().__init__()
        self._last_emit: float = 0.0

    def _maybe_notify(self, src_path: str) -> None:
        p = Path(src_path)
        name = p.name.lower()
        is_interesting = (
            name in WATCHED_FILENAMES
            or (name.startswith("seg_") and name.endswith(".mp4"))
            or (name.startswith("scene_") and name.endswith(".wav"))
            or (p.parent.name.lower() == "stills" and p.suffix.lower() in {".jpg", ".jpeg", ".png"})
        )
        if not is_interesting:
            return
        now = time.time()
        if now - self._last_emit < 0.4:
            return
        self._last_emit = now
        job_manager.broadcast_threadsafe(
            {
                "type": "fs_event",
                "path": str(p),
                "filename": p.name,
            }
        )

    def on_created(self, event: FileSystemEvent) -> None:
        if not event.is_directory:
            self._maybe_notify(str(event.src_path))

    def on_modified(self, event: FileSystemEvent) -> None:
        if not event.is_directory:
            self._maybe_notify(str(event.src_path))


class WorkspaceWatcher:
    def __init__(self) -> None:
        self._observer: Observer | None = None
        self._watched_root: Path | None = None

    def start(self, workspace_root: Path) -> None:
        self.stop()
        pipelines_dir = workspace_root / "pipelines"
        if not pipelines_dir.exists():
            return
        observer = Observer()
        observer.schedule(_StudioEventHandler(), str(pipelines_dir), recursive=True)
        observer.daemon = True
        observer.start()
        self._observer = observer
        self._watched_root = workspace_root

    def stop(self) -> None:
        if self._observer:
            try:
                self._observer.stop()
                self._observer.join(timeout=2)
            except Exception:
                pass
            self._observer = None
            self._watched_root = None


workspace_watcher = WorkspaceWatcher()
