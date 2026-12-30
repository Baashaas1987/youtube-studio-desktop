import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Cloud,
  Cpu,
  Eye,
  Film,
  Lock,
  Mic,
  Package,
  Play,
  ShieldAlert,
  Smartphone,
  Sparkles,
  UserSquare2,
  Wand2,
} from 'lucide-react';
import {
  approveEpisodeStills,
  getEpisodeGates,
  runPipelineStage,
  toggleEpisodeAvatar,
} from '../api';
import type {
  ChannelDetail,
  EpisodeGatesResponse,
  JobRecord,
} from '../types';
import { QcStillsModal } from './QcStillsModal';

interface PipelineRunnerTabProps {
  channel: ChannelDetail;
  selectedSlug: string | null;
  onSelectSlug: (slug: string) => void;
  jobs: JobRecord[];
  fsTick: number;
  onJobStarted: (job: JobRecord) => void;
}

const YT_SUBCOMMANDS = [
  'check',
  'hook',
  'title',
  'chapters',
  'retention',
  'viral',
  'edl',
  'track',
  'skills',
];

export const PipelineRunnerTab: React.FC<PipelineRunnerTabProps> = ({
  channel,
  selectedSlug,
  onSelectSlug,
  jobs,
  fsTick,
  onJobStarted,
}) => {
  const [gates, setGates] = useState<EpisodeGatesResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [agent, setAgent] = useState<string>('antigravity');
  const [ytSub, setYtSub] = useState<string>('check');
  const [shortTitle, setShortTitle] = useState<string>('');
  const [stillsModalOpen, setStillsModalOpen] = useState(false);

  const effectiveSlug = selectedSlug || channel.episodes[0]?.slug || null;

  const refreshGates = useCallback(async () => {
    if (!effectiveSlug) {
      setGates(null);
      return;
    }
    setLoading(true);
    try {
      const data = await getEpisodeGates(channel.id, effectiveSlug);
      setGates(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load episode gates');
    } finally {
      setLoading(false);
    }
  }, [channel.id, effectiveSlug]);

  useEffect(() => {
    refreshGates();
  }, [refreshGates, fsTick]);

  // Refresh gates when any job for this episode finishes
  const latestEpJob = jobs.find(
    (j) => j.channel_id === channel.id && j.slug === effectiveSlug
  );
  useEffect(() => {
    if (latestEpJob && (latestEpJob.status === 'complete' || latestEpJob.status === 'error')) {
      refreshGates();
    }
  }, [latestEpJob?.status, latestEpJob?.id, refreshGates]);

  const triggerStage = async (
    stage: string,
    extra: Record<string, unknown> = {}
  ) => {
    if (!effectiveSlug) return;
    setError(null);
    try {
      const res = await runPipelineStage({
        channel_id: channel.id,
        slug: effectiveSlug,
        stage,
        ...extra,
      });
      onJobStarted(res.job);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start stage');
    }
  };

  const handleToggleAvatar = async () => {
    if (!effectiveSlug || !gates) return;
    try {
      const updated = await toggleEpisodeAvatar(
        channel.id,
        effectiveSlug,
        !gates.gates.avatar_enabled
      );
      setGates(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to toggle avatar');
    }
  };

  if (channel.episodes.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-studio-border p-12 text-center text-xs text-studio-muted">
        Initialize an episode first using <strong>+ New Episode</strong> in the Episodes tab.
      </div>
    );
  }

  const kaggleJobs = jobs.filter(
    (j) => j.channel_id === channel.id && j.is_kaggle && (!effectiveSlug || j.slug === effectiveSlug)
  );
  const latestKaggleJob = kaggleJobs[0] || null;
  const activeVideoRenderJob = jobs.find(
    (j) => j.is_video_render && (j.status === 'running' || j.status === 'queued')
  );

  return (
    <div className="space-y-5">
      {/* Top Bar: Episode Picker + Agent Selector */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-studio-border bg-studio-surface px-4 py-3">
        <div className="flex flex-wrap items-center gap-3">
          <label className="text-xs font-medium text-studio-muted">Active Episode:</label>
          <select
            value={effectiveSlug || ''}
            onChange={(e) => onSelectSlug(e.target.value)}
            className="rounded-lg border border-studio-border bg-studio-bg px-3 py-1.5 font-mono text-xs text-white focus:border-cyan-500 focus:outline-none"
          >
            {channel.episodes.map((ep) => (
              <option key={ep.slug} value={ep.slug}>
                {ep.slug} ({ep.progress_pct}%)
              </option>
            ))}
          </select>

          <label className="text-xs font-medium text-studio-muted">LLM Agent:</label>
          <select
            value={agent}
            onChange={(e) => setAgent(e.target.value)}
            className="rounded-lg border border-studio-border bg-studio-bg px-2.5 py-1.5 font-mono text-xs text-slate-200 focus:border-cyan-500 focus:outline-none"
          >
            <option value="antigravity">antigravity</option>
            <option value="claude">claude</option>
            <option value="opencode">opencode</option>
            <option value="chatgpt">chatgpt</option>
            <option value="manual">manual</option>
          </select>
        </div>

        {activeVideoRenderJob && (
          <div className="inline-flex items-center gap-2 rounded-lg bg-cyan-500/15 px-3 py-1 text-xs font-medium text-cyan-300 ring-1 ring-cyan-500/30">
            <Cpu className="h-3.5 w-3.5 animate-pulse" />
            Render Queue Active (Max 1): {activeVideoRenderJob.label}
          </div>
        )}
      </div>

      {error && (
        <div className="flex items-start gap-2.5 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3.5 text-xs text-rose-200">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
          <span>{error}</span>
        </div>
      )}

      {gates && (
        <>
          {/* Hard Studio Rules Live Status Strip */}
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-studio-border bg-studio-surface p-3">
              <div className="text-[11px] font-medium text-studio-muted">Strict Voice Split</div>
              <div className="mt-1 flex items-center gap-1.5 text-xs font-semibold text-white">
                <Mic className="h-3.5 w-3.5 text-cyan-400" />
                {gates.is_kokoro_locked
                  ? `Locked: Kokoro (${gates.kokoro_voice || 'bm_george'})`
                  : 'Chatterbox T4 (voice_ref.wav)'}
              </div>
            </div>

            <div className="rounded-xl border border-studio-border bg-studio-surface p-3">
              <div className="text-[11px] font-medium text-studio-muted">Humanizer Lint Gate</div>
              <div
                className={`mt-1 flex items-center gap-1.5 text-xs font-semibold ${
                  gates.gates.humanizer_passed ? 'text-emerald-400' : 'text-amber-400'
                }`}
              >
                {gates.gates.humanizer_passed ? (
                  <CheckCircle2 className="h-3.5 w-3.5" />
                ) : (
                  <Lock className="h-3.5 w-3.5" />
                )}
                {gates.gates.humanizer_passed ? 'Passed (Voice & Export Open)' : 'Blocked — Run Lint'}
              </div>
            </div>

            <div className="rounded-xl border border-studio-border bg-studio-surface p-3">
              <div className="text-[11px] font-medium text-studio-muted">Audio-First Lock</div>
              <div
                className={`mt-1 flex items-center gap-1.5 text-xs font-semibold ${
                  gates.gates.audio_first_unlocked ? 'text-emerald-400' : 'text-amber-400'
                }`}
              >
                {gates.gates.audio_first_unlocked ? (
                  <CheckCircle2 className="h-3.5 w-3.5" />
                ) : (
                  <Lock className="h-3.5 w-3.5" />
                )}
                {gates.gates.audio_first_unlocked
                  ? 'timing_manifest.json Ready'
                  : 'Locked — Synthesize Audio'}
              </div>
            </div>

            <div className="rounded-xl border border-studio-border bg-studio-surface p-3">
              <div className="text-[11px] font-medium text-studio-muted">QC Stills Gate</div>
              <div
                className={`mt-1 flex items-center gap-1.5 text-xs font-semibold ${
                  gates.gates.stills_approved ? 'text-emerald-400' : 'text-amber-400'
                }`}
              >
                {gates.gates.stills_approved ? (
                  <CheckCircle2 className="h-3.5 w-3.5" />
                ) : (
                  <Lock className="h-3.5 w-3.5" />
                )}
                {gates.gates.stills_approved
                  ? `Approved (${gates.artifacts.stills.length} stills)`
                  : `${gates.artifacts.stills.length} stills — Needs Approval`}
              </div>
            </div>
          </div>

          {/* Kaggle T4 GPU Launch & Arrival Monitor Panel */}
          <div className="rounded-2xl border border-studio-border bg-gradient-to-br from-studio-surface to-studio-panel p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-cyan-500/15 text-cyan-400">
                  <Cloud className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-white">Kaggle T4 GPU Launch Panel</h3>
                  <p className="text-[11px] text-studio-muted">
                    Monitors <code className="text-slate-300">run_kaggle_voice.py</code> &amp; optional{' '}
                    <code className="text-slate-300">run_kaggle_avatar.py</code> arrival artifacts.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold uppercase ${
                    !latestKaggleJob
                      ? 'bg-studio-bg text-studio-muted'
                      : latestKaggleJob.status === 'running'
                      ? 'bg-cyan-500/20 text-cyan-300'
                      : latestKaggleJob.status === 'queued'
                      ? 'bg-amber-500/20 text-amber-300'
                      : latestKaggleJob.status === 'complete'
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : 'bg-rose-500/20 text-rose-300'
                  }`}
                >
                  {latestKaggleJob ? latestKaggleJob.status : 'Idle'}
                </span>
              </div>
            </div>

            <div className="mt-3 grid gap-2.5 sm:grid-cols-3">
              <div className="flex items-center justify-between rounded-lg border border-studio-border bg-studio-bg/70 px-3 py-2 text-xs">
                <span className="font-mono text-slate-300">04_audio/scene_XX.wav</span>
                <span
                  className={
                    gates.artifacts.scene_wav_count > 0
                      ? 'font-semibold text-emerald-400'
                      : 'text-studio-muted'
                  }
                >
                  {gates.artifacts.scene_wav_count > 0
                    ? `${gates.artifacts.scene_wav_count} files`
                    : 'Waiting'}
                </span>
              </div>
              <div className="flex items-center justify-between rounded-lg border border-studio-border bg-studio-bg/70 px-3 py-2 text-xs">
                <span className="font-mono text-slate-300">timing_manifest.json</span>
                <span
                  className={
                    gates.artifacts.has_timing_manifest
                      ? 'font-semibold text-emerald-400'
                      : 'text-studio-muted'
                  }
                >
                  {gates.artifacts.has_timing_manifest ? 'Arrived' : 'Waiting'}
                </span>
              </div>
              <div className="flex items-center justify-between rounded-lg border border-studio-border bg-studio-bg/70 px-3 py-2 text-xs">
                <span className="font-mono text-slate-300">avatar_clip.mp4</span>
                <span
                  className={
                    gates.artifacts.has_avatar_clip
                      ? 'font-semibold text-emerald-400'
                      : 'text-studio-muted'
                  }
                >
                  {gates.artifacts.has_avatar_clip ? 'Arrived' : 'Optional'}
                </span>
              </div>
            </div>
          </div>

          {/* Interactive Stage Cards Grid */}
          <div className="grid gap-4 md:grid-cols-2">
            {/* Stage 1-3: LLM Authoring */}
            <div className="rounded-2xl border border-studio-border bg-studio-surface p-4">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-cyan-400">
                <Sparkles className="h-3.5 w-3.5" />
                Stages 1–3 · LLM Authoring
              </div>
              <p className="mt-1 text-xs text-studio-muted">
                Runs <code className="text-slate-300">pitch</code>,{' '}
                <code className="text-slate-300">research</code>, and{' '}
                <code className="text-slate-300">script</code> using channel personas &amp; rules.
              </p>
              <div className="mt-3.5 flex flex-wrap gap-2">
                {(['pitch', 'research', 'script'] as const).map((st) => (
                  <button
                    key={st}
                    onClick={() => triggerStage(st, { agent })}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-studio-border bg-studio-panel px-3 py-1.5 text-xs font-medium capitalize text-white transition hover:bg-slate-800"
                  >
                    <Play className="h-3 w-3 text-cyan-400" />
                    {st}
                  </button>
                ))}
              </div>
            </div>

            {/* Stage 3.5: Humanizer Lint & Parse Gate */}
            <div className="rounded-2xl border border-studio-border bg-studio-surface p-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-cyan-400">
                  <Wand2 className="h-3.5 w-3.5" />
                  Stage 3.5 · Humanizer Quality Gate
                </div>
                {gates.gates.humanizer_passed && (
                  <span className="rounded bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                    PASS
                  </span>
                )}
              </div>
              <p className="mt-1 text-xs text-studio-muted">
                Must exit 0 on <code className="text-slate-300">03_script.md</code> before voiceover
                or export is unlocked.
              </p>
              <div className="mt-3.5 flex flex-wrap gap-2">
                <button
                  onClick={() => triggerStage('lint')}
                  disabled={!gates.artifacts.has_script}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-500/15 px-3 py-1.5 text-xs font-semibold text-cyan-300 ring-1 ring-cyan-500/30 transition hover:bg-cyan-500/25 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Play className="h-3 w-3" />
                  Run Lint Gate
                </button>
                <button
                  onClick={() => triggerStage('humanize')}
                  disabled={!gates.artifacts.has_script}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-studio-border bg-studio-panel px-3 py-1.5 text-xs font-medium text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Play className="h-3 w-3 text-cyan-400" />
                  Humanize &amp; Parse Manifest
                </button>
              </div>
            </div>

            {/* Stage 4 & 4.5: Audio-First Synthesis & Mix */}
            <div className="rounded-2xl border border-studio-border bg-studio-surface p-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-cyan-400">
                  <Mic className="h-3.5 w-3.5" />
                  Stages 4–4.5 · Audio-First Synthesis &amp; Mix
                </div>
                {!gates.gates.voiceover_unlocked && (
                  <span className="inline-flex items-center gap-1 rounded bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                    <Lock className="h-2.5 w-2.5" />
                    Lint Required
                  </span>
                )}
              </div>
              <p className="mt-1 text-xs text-studio-muted">
                {gates.is_kokoro_locked
                  ? 'Strict Voice Split: Locked to local Kokoro-82M (bm_george). Kaggle/voice_ref.wav disabled.'
                  : 'Cloned Chatterbox TTS on Kaggle T4 GPU + assets/voice_ref.wav.'}
              </p>
              <div className="mt-3.5 flex flex-wrap gap-2">
                <button
                  onClick={() => triggerStage('voice')}
                  disabled={!gates.gates.voiceover_unlocked}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-500 px-3 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-cyan-400 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Play className="h-3 w-3" />
                  {gates.is_kokoro_locked
                    ? 'Synthesize Local Kokoro (bm_george)'
                    : 'Launch Kaggle T4 Voice'}
                </button>
                <button
                  onClick={() => triggerStage('mix_sfx')}
                  disabled={!gates.artifacts.has_timing_manifest}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-studio-border bg-studio-panel px-3 py-1.5 text-xs font-medium text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Play className="h-3 w-3 text-cyan-400" />
                  Run {gates.cli.audio_mix_command.toUpperCase()} (master_mix.wav)
                </button>
              </div>
            </div>

            {/* Optional Add-On: Talking Avatar Studio (Section 7) */}
            <div className="rounded-2xl border border-studio-border bg-studio-surface p-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-purple-400">
                  <UserSquare2 className="h-3.5 w-3.5" />
                  Optional · Talking Avatar Studio (Kaggle T4)
                </div>
                <button
                  onClick={handleToggleAvatar}
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold transition ${
                    gates.gates.avatar_enabled
                      ? 'bg-purple-500/20 text-purple-300 ring-1 ring-purple-500/40'
                      : 'bg-studio-panel text-studio-muted'
                  }`}
                >
                  {gates.gates.avatar_enabled ? 'ON' : 'OFF'}
                </button>
              </div>
              <p className="mt-1 text-xs text-studio-muted">
                Generates <code className="text-slate-300">05_video/avatar/avatar_clip.mp4</code>{' '}
                from narration + <code className="text-slate-300">avatar_ref</code>. Disabled until
                audio exists; zero impact when Off.
              </p>
              <div className="mt-3.5 flex items-center gap-2">
                <button
                  onClick={() => triggerStage('avatar')}
                  disabled={!gates.gates.avatar_unlocked}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-purple-500/20 px-3 py-1.5 text-xs font-semibold text-purple-200 ring-1 ring-purple-500/40 transition hover:bg-purple-500/30 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Cloud className="h-3.5 w-3.5" />
                  Generate Talking Avatar
                </button>
                {!gates.cli.has_kaggle_avatar_script && (
                  <span className="text-[11px] text-studio-muted">
                    Add <code className="text-slate-400">scripts/run_kaggle_avatar.py</code> to enable
                  </span>
                )}
              </div>
            </div>

            {/* Stage 5A-5C: lemo-opuscar Video Render & Assemble */}
            <div className="rounded-2xl border border-studio-border bg-studio-surface p-4 md:col-span-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-cyan-400">
                  <Film className="h-3.5 w-3.5" />
                  Stages 5A–5C · lemo-opuscar Render &amp; 16:9 Assemble
                </div>
                <div className="flex items-center gap-2 font-mono text-[11px] text-slate-300">
                  <span className="rounded bg-studio-bg px-2 py-0.5">
                    Segments: {gates.artifacts.chapter_segment_count} (seg_*.mp4)
                  </span>
                  <span className="rounded bg-studio-bg px-2 py-0.5">
                    Stills: {gates.artifacts.stills.length}
                  </span>
                </div>
              </div>
              <p className="mt-1 text-xs text-studio-muted">
                Audio-First Lock enforces <code className="text-slate-300">timing_manifest.json</code>.
                Human approval in the QC Stills modal gates full parallel render (max 1 concurrent render).
              </p>
              <div className="mt-3.5 flex flex-wrap gap-2">
                <button
                  onClick={() => triggerStage('bible', { agent })}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-studio-border bg-studio-panel px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
                >
                  <Play className="h-3 w-3 text-cyan-400" />
                  Visual Bible
                </button>
                <button
                  onClick={() => triggerStage('stills')}
                  disabled={!gates.gates.audio_first_unlocked || !gates.artifacts.has_render_mjs}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-studio-border bg-studio-panel px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Play className="h-3 w-3 text-cyan-400" />
                  Generate QC Stills
                </button>
                <button
                  onClick={() => setStillsModalOpen(true)}
                  disabled={gates.artifacts.stills.length === 0}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-amber-300 ring-1 ring-amber-500/30 hover:bg-amber-500/25 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Eye className="h-3.5 w-3.5" />
                  Review &amp; Approve Stills ({gates.artifacts.stills.length})
                </button>
                <button
                  onClick={() => triggerStage('render_video', { workers: 3 })}
                  disabled={!gates.gates.full_render_unlocked}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-cyan-400 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {gates.gates.full_render_unlocked ? (
                    <Play className="h-3 w-3" />
                  ) : (
                    <Lock className="h-3 w-3" />
                  )}
                  Full Render (3 Workers)
                </button>
                <button
                  onClick={() => triggerStage('assemble')}
                  disabled={!gates.gates.export_unlocked}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500/20 px-3 py-1.5 text-xs font-semibold text-emerald-300 ring-1 ring-emerald-500/40 hover:bg-emerald-500/30 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Film className="h-3.5 w-3.5" />
                  Assemble &amp; Export 16:9 (-14 LUFS)
                </button>
              </div>
            </div>

            {/* Stage 5D: Standalone 9:16 Short */}
            <div className="rounded-2xl border border-studio-border bg-studio-surface p-4">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-purple-400">
                <Smartphone className="h-3.5 w-3.5" />
                Stage 5D · Standalone 9:16 Short (1080×1920)
              </div>
              <p className="mt-1 text-xs text-studio-muted">
                Native vertical Short in <code className="text-slate-300">08_short/</code> (never cropped from 16:9).
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <button
                  onClick={() => triggerStage('short_init')}
                  className="rounded-lg border border-studio-border bg-studio-panel px-2.5 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
                >
                  1. Init Short
                </button>
                <button
                  onClick={() => triggerStage('short_render')}
                  disabled={!gates.artifacts.has_short_render_mjs}
                  className="rounded-lg border border-studio-border bg-studio-panel px-2.5 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  2. Render 9:16
                </button>
                <input
                  type="text"
                  value={shortTitle}
                  onChange={(e) => setShortTitle(e.target.value)}
                  placeholder="Optional Short title..."
                  className="min-w-[140px] flex-1 rounded-lg border border-studio-border bg-studio-bg px-2.5 py-1 text-xs text-white focus:border-purple-500 focus:outline-none"
                />
                <button
                  onClick={() => triggerStage('short_mux', { short_title: shortTitle })}
                  disabled={!gates.artifacts.has_short_dir}
                  className="rounded-lg bg-purple-500/20 px-3 py-1.5 text-xs font-semibold text-purple-200 ring-1 ring-purple-500/40 hover:bg-purple-500/30 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  3. Mux Short
                </button>
              </div>
            </div>

            {/* Stage 6-7: Upload Kit & YT Assistant */}
            <div className="rounded-2xl border border-studio-border bg-studio-surface p-4">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-cyan-400">
                <Package className="h-3.5 w-3.5" />
                Stages 6–7 · Upload Kit &amp; YT Assistant
              </div>
              <p className="mt-1 text-xs text-studio-muted">
                Generate packaging, upload kit, and run <code className="text-slate-300">yt</code> skill checks.
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <button
                  onClick={() => triggerStage('package', { agent })}
                  className="rounded-lg border border-studio-border bg-studio-panel px-2.5 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
                >
                  Package
                </button>
                {gates.cli.has_kit && (
                  <button
                    onClick={() => triggerStage('kit')}
                    className="rounded-lg border border-studio-border bg-studio-panel px-2.5 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
                  >
                    Build Kit
                  </button>
                )}
                <select
                  value={ytSub}
                  onChange={(e) => setYtSub(e.target.value)}
                  className="rounded-lg border border-studio-border bg-studio-bg px-2 py-1.5 font-mono text-xs text-white"
                >
                  {YT_SUBCOMMANDS.map((s) => (
                    <option key={s} value={s}>
                      yt {s}
                    </option>
                  ))}
                </select>
                <button
                  onClick={() => triggerStage('yt', { yt_subcommand: ytSub })}
                  className="rounded-lg bg-cyan-500/15 px-3 py-1.5 text-xs font-semibold text-cyan-300 ring-1 ring-cyan-500/30 hover:bg-cyan-500/25"
                >
                  Run YT Check
                </button>
              </div>
            </div>
          </div>
        </>
      )}

      {loading && !gates && (
        <div className="py-10 text-center text-xs text-studio-muted">
          Inspecting episode artifacts &amp; studio gates...
        </div>
      )}

      {/* QC Stills Human-Approval Modal */}
      {gates && effectiveSlug && (
        <QcStillsModal
          open={stillsModalOpen}
          slug={effectiveSlug}
          stills={gates.artifacts.stills}
          approved={gates.gates.stills_approved}
          onClose={() => setStillsModalOpen(false)}
          onApprove={async () => {
            const updated = await approveEpisodeStills(channel.id, effectiveSlug);
            setGates(updated);
          }}
        />
      )}
    </div>
  );
};
