"""Standalone PyInstaller entry point for the local FastAPI backend."""
from __future__ import annotations

import io
import os
import sys
import uvicorn

# Fix PyInstaller --noconsole on Windows where sys.stdout / sys.stderr can be None
if sys.stdout is None:
    sys.stdout = open(os.devnull, "w", encoding="utf-8")
if sys.stderr is None:
    sys.stderr = open(os.devnull, "w", encoding="utf-8")

# Ensure backend package imports work cleanly when frozen
if getattr(sys, "frozen", False):
    os.chdir(os.path.dirname(sys.executable))

from backend.main import app


def main() -> None:
    port = int(os.environ.get("STUDIO_API_PORT", "8765"))
    uvicorn.run(app, host="127.0.0.1", port=port, log_config=None)


if __name__ == "__main__":
    main()
