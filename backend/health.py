from __future__ import annotations

import os
import re
import shutil
import subprocess
from pathlib import Path
from typing import Any


def _run_cmd(cmd: list[str], timeout: int = 8) -> tuple[int, str, str]:
    try:
        proc = subprocess.run(
            cmd,
            capture_output=True,
            text=True,
            timeout=timeout,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
        return proc.returncode, proc.stdout.strip(), proc.stderr.strip()
    except FileNotFoundError:
        return 127, "", "Executable not found on PATH"
    except subprocess.TimeoutExpired:
        return 124, "", "Command timed out"
    except Exception as exc:
        return 1, "", str(exc)


def _find_host_python() -> str:
    # Prefer system python over our backend venv so we check what pipeline.py actually uses
    py = shutil.which("python")
    if py and ".venv" not in py.lower():
        return py
    py3 = shutil.which("python3")
    if py3:
        return py3
    return "python"


def _parse_semver(text: str) -> tuple[int, int, int] | None:
    match = re.search(r"(\d+)\.(\d+)(?:\.(\d+))?", text)
    if not match:
        return None
    return int(match.group(1)), int(match.group(2)), int(match.group(3) or 0)


def run_health_check(workspace_root: Path) -> dict[str, Any]:
    checks: list[dict[str, Any]] = []
    host_python = _find_host_python()

    # 1. Python 3.10+
    rc, out, err = _run_cmd([host_python, "--version"])
    ver_str = out or err
    ver = _parse_semver(ver_str)
    py_ok = rc == 0 and ver is not None and (ver[0] > 3 or (ver[0] == 3 and ver[1] >= 10))
    checks.append(
        {
            "id": "python",
            "name": "Python 3.10+",
            "status": "ok" if py_ok else "error",
            "version": ver_str or "Not found",
            "detail": f"Using {host_python}" if py_ok else "Install Python 3.10+ and add to PATH",
        }
    )

    # 2. Node.js 18+
    rc, out, err = _run_cmd(["node", "--version"])
    node_str = out or err
    node_ver = _parse_semver(node_str)
    node_ok = rc == 0 and node_ver is not None and node_ver[0] >= 18
    checks.append(
        {
            "id": "node",
            "name": "Node.js 18+",
            "status": "ok" if node_ok else "error",
            "version": node_str or "Not found",
            "detail": "Ready for lemo-opuscar render.mjs" if node_ok else "Install Node.js 18+",
        }
    )

    # 3. playwright-core in .agents/skills/lemo-opuscar
    pw_candidates = [
        workspace_root / ".agents" / "skills" / "lemo-opuscar" / "node_modules" / "playwright-core",
    ]
    pipelines_dir = workspace_root / "pipelines"
    if pipelines_dir.exists():
        for child in pipelines_dir.iterdir():
            if child.is_dir() and child.name != "_shared":
                pw_candidates.append(
                    child / ".agents" / "skills" / "lemo-opuscar" / "node_modules" / "playwright-core"
                )
    pw_found = next((p for p in pw_candidates if p.exists()), None)
    pw_version = "Not found"
    if pw_found:
        pkg = pw_found / "package.json"
        if pkg.exists():
            try:
                import json

                pw_version = json.loads(pkg.read_text(encoding="utf-8")).get("version", "Installed")
            except Exception:
                pw_version = "Installed"
        else:
            pw_version = "Installed"
    checks.append(
        {
            "id": "playwright_core",
            "name": "playwright-core (lemo-opuscar)",
            "status": "ok" if pw_found else "error",
            "version": pw_version,
            "detail": str(pw_found) if pw_found else "Missing in .agents/skills/lemo-opuscar/node_modules",
        }
    )

    # 4. Chrome / Edge binary
    browser_candidates = [
        Path(r"C:\Program Files\Google\Chrome\Application\chrome.exe"),
        Path(r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe"),
        Path(os.environ.get("LOCALAPPDATA", "")) / "Google" / "Chrome" / "Application" / "chrome.exe",
        Path(r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"),
        Path(r"C:\Program Files\Microsoft\Edge\Application\msedge.exe"),
    ]
    browser_path = next((p for p in browser_candidates if p.exists()), None)
    if not browser_path:
        which_browser = shutil.which("chrome") or shutil.which("msedge")
        if which_browser:
            browser_path = Path(which_browser)
    checks.append(
        {
            "id": "browser",
            "name": "Chrome / Edge Binary",
            "status": "ok" if browser_path else "error",
            "version": browser_path.name if browser_path else "Not found",
            "detail": str(browser_path) if browser_path else "Install Google Chrome or Microsoft Edge",
        }
    )

    # 5. FFmpeg + FFprobe
    ff_rc, ff_out, _ = _run_cmd(["ffmpeg", "-version"])
    fp_rc, fp_out, _ = _run_cmd(["ffprobe", "-version"])
    ff_line = ff_out.splitlines()[0] if ff_out else ""
    ff_ok = ff_rc == 0 and fp_rc == 0
    checks.append(
        {
            "id": "ffmpeg",
            "name": "FFmpeg & FFprobe",
            "status": "ok" if ff_ok else "error",
            "version": ff_line.split("Copyright")[0].strip() if ff_line else "Missing",
            "detail": "Both ffmpeg and ffprobe available on PATH"
            if ff_ok
            else f"ffmpeg={'OK' if ff_rc == 0 else 'MISSING'}, ffprobe={'OK' if fp_rc == 0 else 'MISSING'}",
        }
    )

    # 6. Local Kokoro (kokoro_onnx or kokoro + soundfile)
    rc, out, err = _run_cmd(
        [
            host_python,
            "-c",
            (
                "import importlib.util as u; "
                "k = bool(u.find_spec('kokoro_onnx') or u.find_spec('kokoro')); "
                "sf = bool(u.find_spec('soundfile')); "
                "name = 'kokoro_onnx' if u.find_spec('kokoro_onnx') else ('kokoro' if u.find_spec('kokoro') else 'missing'); "
                "print(f'{name}|soundfile={sf}')"
            ),
        ]
    )
    kokoro_ok = rc == 0 and "missing|" not in out and "soundfile=True" in out
    checks.append(
        {
            "id": "kokoro",
            "name": "Local Kokoro TTS (subsection-petty)",
            "status": "ok" if kokoro_ok else "error",
            "version": out if out else "Not installed",
            "detail": "Ready for bm_george local voiceover"
            if kokoro_ok
            else "Install kokoro-onnx (or kokoro) and soundfile in host Python",
        }
    )

    # 7. Kaggle CLI & Token
    k_rc, k_out, k_err = _run_cmd(["kaggle", "--version"])
    if k_rc != 0:
        # fallback: python -m kaggle --version or import kaggle
        k_rc, k_out, k_err = _run_cmd([host_python, "-c", "import kaggle; print('kaggle module OK')"])
    kaggle_json = Path.home() / ".kaggle" / "kaggle.json"
    has_token = (
        kaggle_json.exists()
        or bool(os.environ.get("KAGGLE_API_TOKEN"))
        or bool(os.environ.get("KAGGLE_USERNAME") and os.environ.get("KAGGLE_KEY"))
    )
    kaggle_ok = k_rc == 0 and has_token
    kaggle_status = "ok" if kaggle_ok else ("warn" if k_rc == 0 and not has_token else "error")
    checks.append(
        {
            "id": "kaggle",
            "name": "Kaggle CLI & API Token",
            "status": kaggle_status,
            "version": (k_out or k_err or "Not found").splitlines()[0],
            "detail": f"Token found at {kaggle_json}"
            if kaggle_json.exists()
            else (
                "Token configured via environment variables"
                if has_token
                else "Place kaggle.json in %USERPROFILE%\\.kaggle\\ or set KAGGLE_API_TOKEN"
            ),
        }
    )

    # 8. Workspace Root validity
    ws_ok = workspace_root.exists() and (workspace_root / "pipelines").exists()
    checks.append(
        {
            "id": "workspace",
            "name": "Studio Workspace Root",
            "status": "ok" if ws_ok else "error",
            "version": str(workspace_root),
            "detail": "Found pipelines/ directory" if ws_ok else "pipelines/ directory not found in workspace root",
        }
    )

    all_ok = all(c["status"] == "ok" for c in checks)
    return {
        "ok": all_ok,
        "workspace_root": str(workspace_root),
        "checks": checks,
    }
