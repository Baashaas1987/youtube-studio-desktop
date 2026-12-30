import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Film,
  FolderOpen,
  Grid,
  Info,
  Monitor,
  Moon,
  Rocket,
  Smartphone,
  Sun,
  XCircle,
} from 'lucide-react';
import { getEpisodeOutputs, mediaUrl, openFolderInExplorer } from '../api';
import type { ChannelDetail, EpisodeOutputs } from '../types';
import type { LaunchTarget } from './LaunchModal';

interface OutputsKitTabProps {
  channel: ChannelDetail;
  selectedSlug: string | null;
  onSelectSlug: (slug: string) => void;
  onLaunchVideo: (target: LaunchTarget) => void;
}

export const OutputsKitTab: React.FC<OutputsKitTabProps> = ({
  channel,
  selectedSlug,
  onSelectSlug,
  onLaunchVideo,
}) => {
  const [outputs, setOutputs] = useState<EpisodeOutputs | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Media & Sandbox UI states
  const [activeLongIdx, setActiveLongIdx] = useState(0);
  const [showEndScreenGrid, setShowEndScreenGrid] = useState(false);
  const [sandboxDevice, setSandboxDevice] = useState<'desktop' | 'mobile'>('desktop');
  const [sandboxTheme, setSandboxTheme] = useState<'dark' | 'light'>('dark');
  const [activeKitTab, setActiveKitTab] = useState<
    'titles' | 'description' | 'tags' | 'srt' | 'chapters' | 'probe'
  >('titles');
  const [copiedField, setCopiedField] = useState<string | null>(null);

  const effectiveSlug = selectedSlug || channel.episodes[0]?.slug || null;

  useEffect(() => {
    if (!effectiveSlug) {
      setOutputs(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    setActiveLongIdx(0);
    getEpisodeOutputs(channel.id, effectiveSlug)
      .then((data) => {
        if (!cancelled) setOutputs(data);
      })
      .catch((err) => {
        if (!cancelled) {
          setOutputs(null);
          setError(err instanceof Error ? err.message : 'Failed to load outputs');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [channel.id, effectiveSlug]);

  const handleCopy = (label: string, text: string) => {
    navigator.clipboard?.writeText(text);
    setCopiedField(label);
    setTimeout(() => setCopiedField(null), 1400);
  };

  if (channel.episodes.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-studio-border p-12 text-center text-xs text-studio-muted">
        No episodes discovered for this channel yet.
      </div>
    );
  }

  const activeLongVideo = outputs?.long_videos[activeLongIdx] || null;
  const activeShortVideo = outputs?.short_videos[0] || null;

  // Build up to 3 A/B variant pairs for YouTube Studio Test & Compare
  const abSlots = [0, 1, 2]
    .map((idx) => ({
      slot: ['A', 'B', 'C'][idx],
      title: outputs?.titles[idx] || outputs?.titles[0] || effectiveSlug || 'Untitled Episode',
      thumb: outputs?.thumbnails[idx] || outputs?.thumbnails[0] || null,
    }))
    .filter((s, idx) => idx === 0 || outputs?.titles[idx] || outputs?.thumbnails[idx]);

  return (
    <div className="space-y-6">
      {/* Episode Picker & Explorer Shortcut */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-studio-border bg-studio-surface px-4 py-3">
        <div className="flex items-center gap-3">
          <label className="text-xs font-medium text-studio-muted">Episode:</label>
          <select
            value={effectiveSlug || ''}
            onChange={(e) => onSelectSlug(e.target.value)}
            className="rounded-lg border border-studio-border bg-studio-bg px-3 py-1.5 text-xs font-medium text-white focus:border-cyan-500 focus:outline-none"
          >
            {channel.episodes.map((ep) => (
              <option key={ep.slug} value={ep.slug}>
                {ep.slug} ({ep.progress_pct}%)
              </option>
            ))}
          </select>

          {outputs && (
            <span
              className={`rounded-md px-2 py-0.5 text-[11px] font-medium ${
                outputs.requires_altered_content_disclosure
                  ? 'bg-amber-500/15 text-amber-300 ring-1 ring-amber-500/30'
                  : 'bg-emerald-500/10 text-emerald-300 ring-1 ring-emerald-500/20'
              }`}
            >
              AI Disclosure:{' '}
              {outputs.requires_altered_content_disclosure ? 'Check Box Required' : 'Not Required'}
            </span>
          )}
        </div>

        {outputs?.export_dir && (
          <button
            onClick={() => openFolderInExplorer(outputs.export_dir)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-500/15 px-3 py-1.5 text-xs font-semibold text-cyan-300 ring-1 ring-cyan-500/30 transition hover:bg-cyan-500/25"
          >
            <FolderOpen className="h-3.5 w-3.5" />
            Open Export Folder
          </button>
        )}
      </div>

      {loading && (
        <div className="py-12 text-center text-xs text-studio-muted">
          Loading media outputs and launch kit...
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-xs text-rose-300">
          {error}
        </div>
      )}

      {outputs && !loading && (
        <>
          {/* Automated Pre-Flight QA Checklist (Section 8) */}
          <div className="rounded-2xl border border-studio-border bg-studio-surface p-5">
            <div className="mb-3 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-white">
                  Automated Pre-Flight QA Checklist
                </h3>
                <p className="text-xs text-studio-muted">
                  Local deterministic checks against <code className="text-slate-300">video_probe.json</code>,{' '}
                  <code className="text-slate-300">subtitles.srt</code>,{' '}
                  <code className="text-slate-300">titles.txt</code>, and thumbnails.
                </p>
              </div>
            </div>
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {outputs.qa_checks.map((chk) => (
                <div
                  key={chk.id}
                  className="flex items-start gap-2.5 rounded-xl border border-studio-border bg-studio-bg/70 p-3"
                >
                  {chk.status === 'pass' ? (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                  ) : chk.status === 'warn' ? (
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                  ) : chk.status === 'fail' ? (
                    <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                  ) : (
                    <Info className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                  )}
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-white">{chk.label}</div>
                    <div className="mt-0.5 text-[11px] text-studio-muted">{chk.detail}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Video Players: 16:9 Master + 9:16 Standalone Short */}
          <div className="grid gap-4 xl:grid-cols-[1fr_320px]">
            {/* 16:9 Master Player */}
            <div className="rounded-2xl border border-studio-border bg-studio-surface p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Film className="h-4 w-4 text-cyan-400" />
                  <h3 className="text-sm font-semibold text-white">16:9 Long-Form Master</h3>
                  {outputs.long_videos.length > 1 && (
                    <select
                      value={activeLongIdx}
                      onChange={(e) => setActiveLongIdx(Number(e.target.value))}
                      className="rounded border border-studio-border bg-studio-bg px-2 py-0.5 font-mono text-[11px] text-slate-200"
                    >
                      {outputs.long_videos.map((v, i) => (
                        <option key={v.path} value={i}>
                          {v.filename}
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setShowEndScreenGrid((v) => !v)}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px] font-medium transition ${
                      showEndScreenGrid
                        ? 'bg-cyan-500 text-slate-950'
                        : 'border border-studio-border bg-studio-panel text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    <Grid className="h-3.5 w-3.5" />
                    End-Screen Safe Zone
                  </button>
                  {activeLongVideo && effectiveSlug && (
                    <button
                      onClick={() =>
                        onLaunchVideo({
                          channelId: channel.id,
                          slug: effectiveSlug,
                          videoPath: activeLongVideo.path,
                          videoFilename: activeLongVideo.filename,
                          thumbnailPath: outputs.thumbnails[0]?.path || null,
                        })
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-1 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400"
                    >
                      <Rocket className="h-3.5 w-3.5" />
                      Launch
                    </button>
                  )}
                </div>
              </div>

              {activeLongVideo ? (
                <div className="relative overflow-hidden rounded-xl bg-black aspect-video">
                  <video
                    key={activeLongVideo.path}
                    controls
                    src={mediaUrl(activeLongVideo.path)}
                    className="h-full w-full"
                  />
                  {/* Toggleable YouTube End-Screen Safe-Zone Overlay (final 6-8s button placements) */}
                  {showEndScreenGrid && (
                    <div className="pointer-events-none absolute inset-0 border-2 border-cyan-400/50">
                      <div className="absolute left-[6%] top-[16%] flex h-[34%] w-[36%] items-center justify-center rounded-lg border-2 border-dashed border-cyan-400 bg-cyan-500/15 text-xs font-semibold text-cyan-200">
                        End-Screen Video Card A
                      </div>
                      <div className="absolute right-[6%] top-[16%] flex h-[34%] w-[36%] items-center justify-center rounded-lg border-2 border-dashed border-cyan-400 bg-cyan-500/15 text-xs font-semibold text-cyan-200">
                        End-Screen Video Card B
                      </div>
                      <div className="absolute bottom-[18%] left-1/2 flex h-[22%] w-[14%] -translate-x-1/2 items-center justify-center rounded-full border-2 border-dashed border-amber-400 bg-amber-500/15 text-[10px] font-semibold text-amber-200">
                        Subscribe
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="flex aspect-video items-center justify-center rounded-xl border border-dashed border-studio-border bg-studio-bg text-xs text-studio-muted">
                  No 16:9 MP4 exported yet.
                </div>
              )}

              {activeLongVideo && (
                <div className="mt-2 flex items-center justify-between font-mono text-[11px] text-studio-muted">
                  <span className="truncate">{activeLongVideo.filename}</span>
                  <span>{(activeLongVideo.size_bytes / (1024 * 1024)).toFixed(1)} MB</span>
                </div>
              )}
            </div>

            {/* 9:16 Standalone Short Player */}
            <div className="rounded-2xl border border-studio-border bg-studio-surface p-4">
              <div className="mb-3 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Smartphone className="h-4 w-4 text-purple-400" />
                  <h3 className="text-sm font-semibold text-white">9:16 Standalone Short</h3>
                </div>
                {activeShortVideo && effectiveSlug && (
                  <button
                    onClick={() =>
                      onLaunchVideo({
                        channelId: channel.id,
                        slug: effectiveSlug,
                        videoPath: activeShortVideo.path,
                        videoFilename: activeShortVideo.filename,
                        thumbnailPath: outputs.thumbnails[0]?.path || null,
                      })
                    }
                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-500 px-2.5 py-1 text-[11px] font-semibold text-slate-950 transition hover:bg-emerald-400"
                  >
                    <Rocket className="h-3 w-3" />
                    Launch
                  </button>
                )}
              </div>

              {activeShortVideo ? (
                <div className="mx-auto max-w-[230px] overflow-hidden rounded-xl bg-black aspect-[9/16]">
                  <video
                    key={activeShortVideo.path}
                    controls
                    src={mediaUrl(activeShortVideo.path)}
                    className="h-full w-full"
                  />
                </div>
              ) : (
                <div className="mx-auto flex aspect-[9/16] max-w-[230px] flex-col items-center justify-center rounded-xl border border-dashed border-studio-border bg-studio-bg p-4 text-center text-xs text-studio-muted">
                  <Smartphone className="mb-2 h-6 w-6 opacity-40" />
                  No 9:16 Short exported yet.
                </div>
              )}
            </div>
          </div>

          {/* Thumbnail & Title Preview Sandbox — Live YouTube Feed Mockup (Section 8) */}
          <div className="rounded-2xl border border-studio-border bg-studio-surface p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-white">
                  YouTube Feed Preview Sandbox (A/B Test &amp; Compare)
                </h3>
                <p className="text-xs text-studio-muted">
                  Simulated YouTube Home &amp; Mobile cards pairing <code className="text-slate-300">titles.txt</code>{' '}
                  lines 1–3 with generated 1280×720 thumbnails.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <div className="flex rounded-lg border border-studio-border bg-studio-bg p-0.5">
                  <button
                    onClick={() => setSandboxDevice('desktop')}
                    className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium ${
                      sandboxDevice === 'desktop'
                        ? 'bg-studio-panel text-white'
                        : 'text-studio-muted hover:text-white'
                    }`}
                  >
                    <Monitor className="h-3.5 w-3.5" />
                    Desktop
                  </button>
                  <button
                    onClick={() => setSandboxDevice('mobile')}
                    className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium ${
                      sandboxDevice === 'mobile'
                        ? 'bg-studio-panel text-white'
                        : 'text-studio-muted hover:text-white'
                    }`}
                  >
                    <Smartphone className="h-3.5 w-3.5" />
                    Mobile
                  </button>
                </div>

                <div className="flex rounded-lg border border-studio-border bg-studio-bg p-0.5">
                  <button
                    onClick={() => setSandboxTheme('dark')}
                    className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium ${
                      sandboxTheme === 'dark'
                        ? 'bg-studio-panel text-white'
                        : 'text-studio-muted hover:text-white'
                    }`}
                  >
                    <Moon className="h-3.5 w-3.5" />
                    Dark
                  </button>
                  <button
                    onClick={() => setSandboxTheme('light')}
                    className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium ${
                      sandboxTheme === 'light'
                        ? 'bg-studio-panel text-white'
                        : 'text-studio-muted hover:text-white'
                    }`}
                  >
                    <Sun className="h-3.5 w-3.5" />
                    Light
                  </button>
                </div>
              </div>
            </div>

            <div
              className={`rounded-xl p-4 transition ${
                sandboxTheme === 'dark' ? 'bg-[#0F0F0F] text-white' : 'bg-[#F9F9F9] text-[#0F0F0F]'
              }`}
            >
              <div
                className={
                  sandboxDevice === 'desktop'
                    ? 'grid gap-4 md:grid-cols-3'
                    : 'mx-auto max-w-sm space-y-5'
                }
              >
                {abSlots.map((slot) => {
                  const isLongTitle = slot.title.length > 60;
                  return (
                    <div key={slot.slot} className="space-y-2">
                      <div className="flex items-center justify-between text-[11px]">
                        <span
                          className={`rounded px-1.5 py-0.5 font-semibold ${
                            sandboxTheme === 'dark'
                              ? 'bg-white/10 text-cyan-300'
                              : 'bg-black/10 text-blue-700'
                          }`}
                        >
                          Variant {slot.slot}
                        </span>
                        <span
                          className={`font-mono ${
                            isLongTitle ? 'text-amber-500 font-semibold' : 'opacity-60'
                          }`}
                        >
                          {slot.title.length} chars {isLongTitle ? '(>60 warn)' : ''}
                        </span>
                      </div>

                      {/* Thumbnail with simulated bottom-right YouTube duration pill */}
                      <div className="relative overflow-hidden rounded-xl bg-black/40 aspect-video">
                        {slot.thumb ? (
                          <img
                            src={mediaUrl(slot.thumb.path)}
                            alt={slot.thumb.filename}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="flex h-full items-center justify-center text-xs opacity-50">
                            No Thumbnail
                          </div>
                        )}
                        <span className="absolute bottom-1.5 right-1.5 rounded bg-black/85 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-white">
                          12:34
                        </span>
                      </div>

                      {/* Mock YouTube metadata row */}
                      <div className="flex gap-2.5 pt-0.5">
                        <div
                          className="mt-0.5 h-8 w-8 shrink-0 rounded-full"
                          style={{ backgroundColor: channel.accent_color }}
                        />
                        <div className="min-w-0">
                          <div className="line-clamp-2 text-sm font-semibold leading-snug">
                            {slot.title}
                          </div>
                          <div className="mt-1 text-xs opacity-65">
                            {channel.handle || channel.name} · 48K views · 2 hours ago
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Launch Kit Text & Probe Inspector */}
          <div className="overflow-hidden rounded-2xl border border-studio-border bg-studio-surface">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-studio-border px-4 py-2.5">
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    ['titles', `titles.txt (${outputs.titles.length})`],
                    ['description', 'description.txt'],
                    ['tags', 'tags.txt'],
                    ['srt', `subtitles.srt (${outputs.subtitles_summary.cue_count})`],
                    ['chapters', `Chapters (${outputs.chapters.length})`],
                    ['probe', 'video_probe.json'],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    onClick={() => setActiveKitTab(id)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                      activeKitTab === id
                        ? 'bg-studio-panel text-white ring-1 ring-slate-600/70'
                        : 'text-studio-muted hover:text-white'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <button
                onClick={() => {
                  const textMap: Record<typeof activeKitTab, string> = {
                    titles: outputs.titles_raw,
                    description: outputs.description,
                    tags: outputs.tags,
                    srt: outputs.subtitles_srt,
                    chapters: outputs.chapters.map((c) => `${c.timestamp} ${c.label}`).join('\n'),
                    probe: outputs.video_probe ? JSON.stringify(outputs.video_probe, null, 2) : '',
                  };
                  handleCopy(activeKitTab, textMap[activeKitTab]);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-studio-border bg-studio-panel px-2.5 py-1 text-xs text-slate-200 hover:bg-slate-800"
              >
                <Copy className="h-3.5 w-3.5" />
                {copiedField === activeKitTab ? 'Copied!' : 'Copy'}
              </button>
            </div>

            <div className="max-h-96 overflow-auto p-4 font-mono text-xs leading-relaxed text-slate-200 whitespace-pre-wrap">
              {activeKitTab === 'titles' && (outputs.titles_raw || 'titles.txt not found.')}
              {activeKitTab === 'description' && (outputs.description || 'description.txt not found.')}
              {activeKitTab === 'tags' && (outputs.tags || 'tags.txt not found.')}
              {activeKitTab === 'srt' && (outputs.subtitles_srt || 'subtitles.srt not found.')}
              {activeKitTab === 'chapters' &&
                (outputs.chapters.length > 0
                  ? outputs.chapters.map((c) => `${c.timestamp}  ${c.label}`).join('\n')
                  : 'No chapters found in 04_audio/timing_manifest.json.')}
              {activeKitTab === 'probe' &&
                (outputs.video_probe
                  ? JSON.stringify(outputs.video_probe, null, 2)
                  : 'video_probe.json not found.')}
            </div>
          </div>
        </>
      )}
    </div>
  );
};
