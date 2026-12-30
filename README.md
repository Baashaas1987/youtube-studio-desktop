# Multi-Channel YouTube Studio Desktop

A local-first desktop studio for managing multiple YouTube channels end-to-end — from topic saturation checks, scripting, and voice synthesis to video rendering, quality gates, launch staging, and structured channel file browsing.

Built with **Electron**, **React + TypeScript + Tailwind CSS**, and a local **FastAPI (Python)** backend.

---

## Key Features

### 1. Multi-Channel Workspace & Discovery
- **Automatic Channel Discovery:** Scans your configured local studio workspace (`pipelines/` and `videos/`) and displays every channel in the sidebar with its brand accent color, handle, niche, and episode counts.
- **New Channel Scaffolder:** Create new channel skeletons directly from the UI with custom branding, visual style, accent color, and voice engine configuration.
- **Environment Health Checks:** Built-in diagnostics modal verifying Python, Node.js, FFmpeg, Kokoro TTS, Kaggle CLI, and workspace paths.

### 2. Episodes Dashboard
- Track all episodes per channel with stage-by-stage completion progress, pillar/tier metadata, publish cadence, and quick artifact indicators (timing manifest, master mix, 16:9 master, 9:16 Short).
- Initialize new episodes with pre-flight saturation checks right from the UI.

### 3. Pipeline Runner & Deterministic Quality Gates
- **Stage Orchestration:** Run `saturation`, `init`, `pitch`, `research`, `script`, `lint`, `humanize`, `voice`, `avatar`, `mix_sfx`, `stills`, `render_video`, `assemble`, `short`, `kit`, and `yt` assistant stages from a single interface.
- **Hard Studio Gates:**
  - *Humanizer Gate:* Requires passing script lint before voiceover synthesis or final assembly.
  - *Audio-First Lock:* Requires `timing_manifest.json` before rendering QC stills or full video.
  - *QC Stills Approval:* Review rendered stills in the built-in QC modal before unlocking full multi-worker video renders.
- **Voice Split Support:** Supports local **Kokoro-82M** TTS for Kokoro-locked channels and **Kaggle T4 Chatterbox** voice cloning for personal-voice channels, plus an optional Talking Avatar add-on.
- **Live Terminal Drawer:** Real-time WebSocket log streaming, job queue status, cancellation, and one-click *"Explain Error"* handoff to the AI assistant.

### 4. Branding & Rules
- Inspect channel color palettes, art direction, voice delivery rules, packaging boilerplate, and persona/rule files.
- Upload and manage `voice_ref.wav` and `avatar_ref` assets and configure avatar placement presets.

### 5. Channel File Explorer
- A dedicated 3-pane file explorer window for every channel organized into three structured root folders:
  - **Videos:** Exported 16:9 long-form masters, 9:16 standalone shorts, and rendered video outputs.
  - **YouTube Kit:** Per-episode `titles.txt`, `description.txt`, `tags.txt`, `pinned_comment.txt`, `subtitles.srt`, `video_probe.json`, and thumbnails.
  - **Pipeline:** Full structured view of `config.yaml`, `pipeline.py`, `assets/`, `scripts/`, `rules/`, and `episodes/`.
- Includes breadcrumb navigation, instant file search across the channel, List & Grid views, inline previews for video/image/audio/text/JSON/code files, OS Explorer integration, and one-click **Launch** staging.

### 6. Launch Staging & AI Studio Assistant
- **YouTube Launch Staging:** Packages a selected video, thumbnail, and upload metadata into a clean temporary staging folder for effortless uploading while keeping master exports untouched.
- **Floating AI Chat Drawer:** Context-aware assistant that automatically attaches channel config, rules, episode state, or failed job logs, and proposes diff-reviewed safe file edits before writing anything to disk.

---

## Architecture

```text
youtube-studio-desktop/
├── electron/          # Electron main process & preload IPC bridge
├── frontend/          # React 18 + Vite + TypeScript + Tailwind CSS UI
├── backend/           # FastAPI server, discovery, gates, job runner, file watcher & AI bridge
└── package.json       # Dev scripts & electron-builder Windows NSIS packaging
```

### Expected Local Workspace Layout

Your actual channel data stays completely local on disk (never committed to this repository) in the workspace folder you configure in **Settings**:

```text
<studio-workspace>/
├── pipelines/
│   └── <channel-id>/
│       ├── config.yaml
│       ├── pipeline.py
│       ├── assets/
│       ├── rules/
│       ├── scripts/
│       └── episodes/<slug>/
└── videos/
    └── <channel-id>/
        └── <slug>/
```

---

## Getting Started

### Prerequisites
- **Node.js** 18+ and **npm**
- **Python** 3.10+
- **FFmpeg** on `PATH` (for media assembly & probing)

### 1. Install Dependencies

```bash
# Root Electron & orchestration dependencies
npm install

# Frontend dependencies
npm --prefix frontend install

# Backend Python virtual environment
python -m venv backend/.venv
backend/.venv/Scripts/pip install -r backend/requirements.txt
```

### 2. Run in Development Mode

Starts the FastAPI backend (`127.0.0.1:8765`), Vite dev server (`127.0.0.1:5173`), and Electron desktop window together:

```bash
npm run dev
```

On first launch, open **Settings** to point the app to your local workspace folder and preferred YouTube Launch Staging directory.

### 3. Build Windows Installer

Bundles the Python backend with PyInstaller, compiles the frontend, and builds a Windows NSIS installer into `release/`:

```bash
npm run build:win
```
