from __future__ import annotations

import asyncio
import difflib
import json
import re
import shutil
import subprocess
import urllib.request
from pathlib import Path
from typing import Any

from .discovery import get_channel_detail
from .job_manager import job_manager

EDIT_BLOCK_RE = re.compile(
    r"```studio-edit\s+path=[\"']([^\"']+)[\"']\s*\n(.*?)```",
    re.DOTALL,
)


def _fetch_ollama_models() -> list[str]:
    try:
        with urllib.request.urlopen("http://127.0.0.1:11434/api/tags", timeout=1.5) as resp:
            data = json.loads(resp.read().decode("utf-8"))
            return [m["name"] for m in data.get("models", []) if isinstance(m, dict) and m.get("name")]
    except Exception:
        return []


def detect_ai_providers() -> list[dict[str, Any]]:
    claude_path = shutil.which("claude")
    agy_path = shutil.which("agy") or shutil.which("antigravity")
    opencode_path = shutil.which("opencode")
    chatgpt_path = shutil.which("codex") or shutil.which("chatgpt")
    ollama_models = _fetch_ollama_models()

    return [
        {
            "id": "claude",
            "name": "Claude Code (Desktop Sub)",
            "available": bool(claude_path),
            "mode": "cli" if claude_path else "handoff",
            "detail": claude_path or "Install Claude Code CLI or use Copy-with-Context handoff",
        },
        {
            "id": "antigravity",
            "name": "Antigravity (Desktop Sub)",
            "available": bool(agy_path),
            "mode": "cli" if agy_path else "handoff",
            "detail": agy_path or "Link Antigravity desktop session via CLI or Copy-with-Context",
        },
        {
            "id": "opencode",
            "name": "OpenCode CLI",
            "available": bool(opencode_path),
            "mode": "cli" if opencode_path else "handoff",
            "detail": opencode_path or "Install OpenCode CLI or use Copy-with-Context",
        },
        {
            "id": "chatgpt",
            "name": "ChatGPT / Codex (Desktop Sub)",
            "available": bool(chatgpt_path),
            "mode": "cli" if chatgpt_path else "handoff",
            "detail": chatgpt_path or "Uses Desktop ChatGPT handoff (no paid API key required)",
        },
        {
            "id": "ollama",
            "name": "Local Ollama (Qwen / Llama)",
            "available": len(ollama_models) > 0,
            "mode": "local_http",
            "models": ollama_models,
            "detail": f"{len(ollama_models)} local model(s) ready"
            if ollama_models
            else "Start Ollama locally (http://127.0.0.1:11434) for 100% offline models",
        },
    ]


def build_studio_context(
    workspace_root: Path,
    channel_id: str | None = None,
    slug: str | None = None,
    failed_job_id: str | None = None,
) -> dict[str, Any]:
    """Assemble automatic studio context for the AI Chat Drawer & prompt injection."""
    sections: list[str] = []
    attached_items: list[dict[str, str]] = []

    # 1. Global AGENTS.md
    agents_md = workspace_root / "AGENTS.md"
    if agents_md.exists():
        text = agents_md.read_text(encoding="utf-8", errors="replace")[:3500]
        sections.append(f"### Global Studio Rules (AGENTS.md)\n{text}")
        attached_items.append({"type": "global", "label": "AGENTS.md"})

    # 2. Active channel config.yaml & rules summary
    if channel_id:
        detail = get_channel_detail(workspace_root, channel_id)
        if detail:
            sections.append(
                f"### Active Channel: {channel_id} ({detail['name']})\n"
                f"- Voice Engine: {detail['voice_engine']} (Kokoro locked: {detail['is_kokoro_locked']})\n"
                f"- Visual Style: {detail['visual_style']}\n"
                f"#### config.yaml\n```yaml\n{detail['config_raw'][:3500]}\n```"
            )
            attached_items.append({"type": "channel", "label": f"{channel_id}/config.yaml"})

            if detail["rules"]:
                rule_summaries = []
                for r in detail["rules"][:5]:
                    snippet = r["content"][:700].strip()
                    rule_summaries.append(f"**{r['name']}**:\n{snippet}")
                sections.append("### Channel Rules Summary\n" + "\n\n".join(rule_summaries))
                attached_items.append({"type": "rules", "label": f"rules/ ({len(detail['rules'])})"})

            # 3. Active episode state.json
            if slug:
                state_path = workspace_root / "pipelines" / channel_id / "episodes" / slug / "state.json"
                if state_path.exists():
                    state_txt = state_path.read_text(encoding="utf-8", errors="replace")[:2000]
                    sections.append(f"### Active Episode state.json ({slug})\n```json\n{state_txt}\n```")
                    attached_items.append({"type": "episode", "label": f"{slug}/state.json"})

    # 4. Failed job log tail (either explicit failed_job_id or latest failed job)
    target_job = None
    if failed_job_id:
        target_job = job_manager.get_job(failed_job_id)
    else:
        all_jobs = job_manager.list_jobs(limit=20)
        failed = next((j for j in all_jobs if j["status"] == "error"), None)
        if failed:
            target_job = job_manager.get_job(failed["id"])

    if target_job and target_job.get("logs"):
        tail = "\n".join(target_job["logs"][-60:])
        sections.append(
            f"### Latest Failed Stage Log ({target_job['label']} · exit {target_job['exit_code']})\n"
            f"Command: `{target_job['command']}`\n```\n{tail}\n```"
        )
        attached_items.append(
            {
                "type": "error_log",
                "label": f"Failed: {target_job['stage']} (exit {target_job['exit_code']})",
            }
        )

    edit_protocol = (
        "### Safe Edit Protocol\n"
        "You are assisting with a local Multi-Channel YouTube Studio workspace. "
        "NEVER violate hard studio rules (Kokoro-locked channels must stay on local Kokoro TTS, "
        "sponsors_enabled: false, affiliates_enabled: false, audio-first lock).\n"
        "If you propose editing a file (config.yaml, rules/*, personas/*, or scripts/*), "
        "output a fenced block using this exact format so the app can show a diff/confirmation card:\n"
        "```studio-edit path=\"pipelines/<channel>/<relative-file>\"\n"
        "<complete updated file contents>\n"
        "```"
    )

    full_prompt_context = edit_protocol + "\n\n" + "\n\n".join(sections)
    return {
        "channel_id": channel_id,
        "slug": slug,
        "attached": attached_items,
        "context_text": full_prompt_context,
    }


def extract_proposed_edits(workspace_root: Path, reply_text: str) -> list[dict[str, Any]]:
    ws_resolved = workspace_root.resolve()
    edits: list[dict[str, Any]] = []
    for idx, match in enumerate(EDIT_BLOCK_RE.finditer(reply_text)):
        rel_path = match.group(1).strip().replace("\\", "/")
        proposed_content = match.group(2)
        try:
            target = (ws_resolved / rel_path).resolve()
        except Exception:
            continue
        if not str(target).lower().startswith(str(ws_resolved).lower()):
            continue

        exists = target.exists() and target.is_file()
        old_content = target.read_text(encoding="utf-8", errors="replace") if exists else ""
        diff_lines = list(
            difflib.unified_diff(
                old_content.splitlines(keepends=True),
                proposed_content.splitlines(keepends=True),
                fromfile=f"a/{rel_path}",
                tofile=f"b/{rel_path}",
                n=3,
            )
        )
        edits.append(
            {
                "id": f"edit-{idx + 1}",
                "relative_path": rel_path,
                "abs_path": str(target),
                "exists": exists,
                "diff": "".join(diff_lines) or "(No changes detected)",
                "proposed_content": proposed_content,
            }
        )
    return edits


def apply_safe_edit(workspace_root: Path, relative_path: str, content: str) -> dict[str, Any]:
    ws_resolved = workspace_root.resolve()
    rel_clean = relative_path.strip().replace("\\", "/").lstrip("/")
    target = (ws_resolved / rel_clean).resolve()
    if not str(target).lower().startswith(str(ws_resolved).lower()):
        raise PermissionError("Refused to write outside studio workspace root.")
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(content, encoding="utf-8")
    return {"ok": True, "relative_path": rel_clean, "abs_path": str(target)}


async def _run_cli_prompt(cmd: list[str], stdin_text: str | None = None, cwd: Path | None = None) -> tuple[int, str, str]:
    proc = await asyncio.create_subprocess_exec(
        *cmd,
        cwd=str(cwd) if cwd else None,
        stdin=asyncio.subprocess.PIPE if stdin_text is not None else None,
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.PIPE,
        creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
    )
    out_b, err_b = await asyncio.wait_for(
        proc.communicate(stdin_text.encode("utf-8") if stdin_text is not None else None),
        timeout=120,
    )
    return (
        proc.returncode or 0,
        out_b.decode("utf-8", errors="replace").strip(),
        err_b.decode("utf-8", errors="replace").strip(),
    )


async def send_chat_message(
    *,
    workspace_root: Path,
    provider: str,
    model: str | None,
    message: str,
    history: list[dict[str, str]],
    channel_id: str | None,
    slug: str | None,
    failed_job_id: str | None,
) -> dict[str, Any]:
    ctx = build_studio_context(workspace_root, channel_id, slug, failed_job_id)
    convo_lines = []
    for turn in history[-8:]:
        role = turn.get("role", "user").upper()
        convo_lines.append(f"{role}: {turn.get('content', '')}")
    convo_lines.append(f"USER: {message}")
    combined_prompt = f"{ctx['context_text']}\n\n### Conversation\n" + "\n\n".join(convo_lines)

    provider_id = provider.strip().lower()
    reply = ""
    mode_used = "cli"

    if provider_id == "ollama":
        models = _fetch_ollama_models()
        chosen_model = model or (models[0] if models else None)
        if not chosen_model:
            reply = (
                "Ollama is not running locally (or no models are pulled). "
                "Start Ollama and pull a model (e.g. `ollama pull qwen2.5:14b`), or switch to Claude Code / OpenCode."
            )
            mode_used = "unavailable"
        else:
            payload = json.dumps(
                {
                    "model": chosen_model,
                    "stream": False,
                    "messages": [
                        {"role": "system", "content": ctx["context_text"]},
                        *history[-8:],
                        {"role": "user", "content": message},
                    ],
                }
            ).encode("utf-8")
            req = urllib.request.Request(
                "http://127.0.0.1:11434/api/chat",
                data=payload,
                headers={"Content-Type": "application/json"},
                method="POST",
            )
            try:
                def _call_ollama() -> str:
                    with urllib.request.urlopen(req, timeout=120) as resp:
                        data = json.loads(resp.read().decode("utf-8"))
                        return str(data.get("message", {}).get("content", ""))

                reply = await asyncio.to_thread(_call_ollama)
                mode_used = f"ollama:{chosen_model}"
            except Exception as exc:
                reply = f"Failed to reach local Ollama: {exc}"
                mode_used = "error"

    elif provider_id == "claude":
        claude_exe = shutil.which("claude")
        if not claude_exe:
            reply = (
                "Claude Code CLI (`claude`) was not found on PATH. "
                "Use the **Copy Prompt + Context** button above to paste directly into your Claude desktop subscription."
            )
            mode_used = "handoff"
        else:
            try:
                rc, out, err = await _run_cli_prompt(
                    [claude_exe, "-p", "--output-format", "text"],
                    stdin_text=combined_prompt,
                    cwd=workspace_root,
                )
                reply = out if rc == 0 and out else (err or out or f"Claude CLI exited with code {rc}")
                mode_used = "claude-cli"
            except Exception as exc:
                reply = f"Claude CLI error: {exc}"
                mode_used = "error"

    elif provider_id == "opencode":
        opencode_exe = shutil.which("opencode")
        if not opencode_exe:
            reply = (
                "OpenCode CLI was not found on PATH. "
                "Use **Copy Prompt + Context** to hand off to your desktop AI session."
            )
            mode_used = "handoff"
        else:
            try:
                rc, out, err = await _run_cli_prompt(
                    [opencode_exe, "run", combined_prompt[:12000]],
                    cwd=workspace_root,
                )
                reply = out if rc == 0 and out else (err or out or f"OpenCode exited with code {rc}")
                mode_used = "opencode-cli"
            except Exception as exc:
                reply = f"OpenCode CLI error: {exc}"
                mode_used = "error"

    else:
        # Antigravity / ChatGPT desktop subscription handoff (no paid API keys)
        reply = (
            f"**{provider_id.title()} Desktop Session Bridge Ready (No API Key Required)**\n\n"
            f"Context attached: {', '.join(item['label'] for item in ctx['attached'])}.\n\n"
            f"Click **Copy Prompt + Context** in the drawer header to paste this exact studio-aware prompt "
            f"into your active **{provider_id.title()}** desktop session, or switch the provider dropdown to "
            f"**Claude Code**, **OpenCode**, or **Local Ollama** for direct in-drawer execution."
        )
        mode_used = "handoff"

    proposed_edits = extract_proposed_edits(workspace_root, reply)
    return {
        "reply": reply,
        "provider": provider_id,
        "mode": mode_used,
        "context": ctx["attached"],
        "proposed_edits": proposed_edits,
    }


def scaffold_new_channel(
    *,
    workspace_root: Path,
    slug: str,
    name: str,
    niche: str,
    handle: str,
    visual_style: str,
    accent_hex: str,
    voice_engine: str,
) -> dict[str, Any]:
    clean_slug = re.sub(r"[^a-z0-9-]+", "-", slug.strip().lower()).strip("-")
    if not clean_slug or clean_slug.startswith("_"):
        raise ValueError("Invalid channel slug. Use lowercase letters, numbers, and hyphens.")

    ch_dir = workspace_root / "pipelines" / clean_slug
    if ch_dir.exists():
        raise FileExistsError(f"Channel folder already exists: pipelines/{clean_slug}")

    for sub in ("rules", "personas", "scripts", "assets", "episodes"):
        (ch_dir / sub).mkdir(parents=True, exist_ok=True)

    is_kokoro = voice_engine.lower() == "kokoro"
    accent = accent_hex.strip().upper() if re.match(r"^#[0-9A-Fa-f]{6}$", accent_hex.strip()) else "#00E5FF"

    config_yaml = f"""# {name} — YouTube Pipeline Configuration
project:
  name: "{name}"
  channel_handle: "{handle or '@' + clean_slug.replace('-', '')}"
  channel_niche: "{niche}"
  default_agent: "antigravity"
  lemo_opuscar_style: "{visual_style or clean_slug}"
  lemo_opuscar_dir: ".agents/skills/lemo-opuscar"
  lemo_opuscar_fallback_dir: "../../.agents/skills/lemo-opuscar"
  humanizer_skill: "../../.agents/skills/humanizer/SKILL.md"
  youtube_assistant_skills: "../../.agents/skills"
  voice_profile: "rules/voice.md"
  visual_style_lock: "rules/visual_style_lock.md"
  sponsors_enabled: false
  affiliates_enabled: false

visual:
  art_direction: "Channel-locked {visual_style or clean_slug} visual direction"
  palette_strict: true
  palette:
    bg_primary: "#0B0D12"
    surface: "#141923"
    accent_primary: "{accent}"
    text_primary: "#F8FAFC"

cadence:
  videos_per_week: 2
  publish_days: ["Monday", "Thursday"]
  content_pillars_file: "rules/content_pillars.yaml"

tts:
  engine: "{'kokoro' if is_kokoro else 'chatterbox'}"
  {'kokoro_voice: "bm_george"' if is_kokoro else 'delivery: "Clear, authoritative documentary narration"'}

kaggle:
  machine_shape: "NvidiaTeslaT4"
  voice_ref_path: "{'' if is_kokoro else 'assets/voice_ref.wav'}"

packaging:
  requires_altered_content_disclosure: false
"""
    (ch_dir / "config.yaml").write_text(config_yaml, encoding="utf-8")

    (ch_dir / "rules" / "visual_style_lock.md").write_text(
        f"# Visual Style Lock — {name}\n\n- Style ID: `{visual_style or clean_slug}`\n- Primary Accent: `{accent}`\n- Format: 1920x1080 24fps (16:9), native 1080x1920 (9:16 Shorts)\n",
        encoding="utf-8",
    )
    (ch_dir / "rules" / "humanizer_constraints.md").write_text(
        f"# Humanizer Constraints — {name}\n\n- Zero AI clichés or filler transitions\n- Minimum 1,500 words for 10–15 min long-form episodes\n- Sponsors disabled (`sponsors_enabled: false`), affiliates disabled (`affiliates_enabled: false`)\n",
        encoding="utf-8",
    )
    (ch_dir / "rules" / "voice.md").write_text(
        f"# Voice Profile — {name}\n\n- Engine: `{'kokoro (bm_george)' if is_kokoro else 'chatterbox (Kaggle T4 + assets/voice_ref.wav)'}`\n",
        encoding="utf-8",
    )
    (ch_dir / "rules" / "content_pillars.yaml").write_text(
        "pillars:\n  1: Core Flagship Explainer\n  2: Deep-Dive Case Study\n  3: Hidden Mechanics\n  4: Comparative Breakdown\n  5: Historical Failure\n  6: Future Edge Cases\n",
        encoding="utf-8",
    )

    for persona in ("pitch", "research", "script", "bible", "package"):
        (ch_dir / "personas" / f"{persona}.md").write_text(
            f"# {name} — {persona.title()} Persona\n\nFollow `config.yaml`, `rules/visual_style_lock.md`, and `AGENTS.md`.\n",
            encoding="utf-8",
        )

    starter_pipeline = f'''#!/usr/bin/env python3
"""Starter pipeline CLI for {name}."""
import argparse
import json
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent


def cmd_init(args: argparse.Namespace) -> None:
    ep_dir = ROOT / "episodes" / args.slug
    ep_dir.mkdir(parents=True, exist_ok=True)
    state = {{
        "slug": args.slug,
        "pillar": args.pillar,
        "tier": "core",
        "agent": args.agent,
        "created_at": datetime.now(timezone.utc).isoformat(),
        "updated_at": datetime.now(timezone.utc).isoformat(),
        "stages": {{
            "01_pitch": "pending",
            "02_research": "pending",
            "03_script": "pending",
            "03b_humanize_lint": "pending",
            "04_voice": "pending",
            "05a_visual_bible": "pending",
            "05b_opuscar_video": "pending",
            "05c_assemble": "pending",
            "06_packaging": "pending",
            "07_youtube_kit": "pending",
        }},
    }}
    (ep_dir / "state.json").write_text(json.dumps(state, indent=2), encoding="utf-8")
    print(f"Initialized episode: {{ep_dir}}")


def main() -> None:
    parser = argparse.ArgumentParser(description="{name} Pipeline CLI")
    sub = parser.add_subparsers(dest="command", required=True)

    p_sat = sub.add_parser("saturation", help="Check topic saturation")
    p_sat.add_argument("topic")
    p_sat.set_defaults(func=lambda a: print(f"CLEAR: {{a.topic}}"))

    p_init = sub.add_parser("init", help="Initialize an episode")
    p_init.add_argument("slug")
    p_init.add_argument("--pillar", type=int, default=1)
    p_init.add_argument("--agent", default="antigravity")
    p_init.set_defaults(func=cmd_init)

    for name_cmd in ("pitch", "research", "script", "lint", "humanize", "voice", "mix", "bible", "assemble", "short", "package", "kit", "yt"):
        p = sub.add_parser(name_cmd)
        p.add_argument("rest", nargs="*")
        p.set_defaults(func=lambda a, c=name_cmd: print(f"[{{c}}] scaffold placeholder executed with {{a.rest}}"))

    args = parser.parse_args()
    args.func(args)


if __name__ == "__main__":
    main()
'''
    (ch_dir / "pipeline.py").write_text(starter_pipeline, encoding="utf-8")

    return {
        "ok": True,
        "channel_id": clean_slug,
        "channel_dir": str(ch_dir),
    }
