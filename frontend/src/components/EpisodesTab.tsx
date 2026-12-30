import React from 'react';
import {
  CheckCircle2,
  Clock,
  Film,
  FolderOpen,
  Lock,
  Music,
  PlayCircle,
  Smartphone,
} from 'lucide-react';
import { openFolderInExplorer } from '../api';
import type { ChannelDetail, EpisodeSummary } from '../types';

interface EpisodesTabProps {
  channel: ChannelDetail;
  onInspectOutputs: (slug: string) => void;
  onOpenRunner: (slug: string) => void;
  onOpenNewEpisode: () => void;
}

export const EpisodesTab: React.FC<EpisodesTabProps> = ({
  channel,
  onInspectOutputs,
  onOpenRunner,
  onOpenNewEpisode,
}) => {
  const handleOpenFolder = async (path: string) => {
    try {
      await openFolderInExplorer(path);
    } catch (err) {
      console.error(err);
    }
  };

  if (channel.episodes.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-studio-border bg-studio-surface/50 px-6 py-16 text-center">
        <Film className="h-10 w-10 text-studio-muted" />
        <h3 className="mt-3 text-sm font-semibold text-white">No Episodes Found</h3>
        <p className="mt-1 max-w-md text-xs text-studio-muted">
          No episode folders with <code className="text-slate-300">state.json</code> were
          found under <code className="text-slate-300">pipelines/{channel.id}/episodes/</code>.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-sm font-semibold text-white">
            Episodes & Stage Progress ({channel.episodes.length})
          </h2>
          <p className="text-xs text-studio-muted">
            Read directly from each episode&apos;s <code className="text-slate-300">state.json</code>.
            Live stage execution unlocks in Milestone 2.
          </p>
        </div>
        <button
          onClick={onOpenNewEpisode}
          className="rounded-lg bg-cyan-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-cyan-400"
        >
          + New Episode
        </button>
      </div>

      <div className="grid gap-4">
        {channel.episodes.map((ep: EpisodeSummary) => (
          <div
            key={ep.slug}
            className="rounded-2xl border border-studio-border bg-studio-surface p-5 transition hover:border-slate-700"
          >
            {/* Header Row */}
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-base font-semibold text-white">{ep.title}</h3>
                  <span className="rounded-md bg-studio-panel px-2 py-0.5 font-mono text-[11px] text-slate-300">
                    {ep.slug}
                  </span>
                  {ep.tier && (
                    <span className="rounded-md bg-cyan-500/10 px-2 py-0.5 text-[11px] font-medium text-cyan-300 ring-1 ring-cyan-500/20">
                      {ep.tier}
                    </span>
                  )}
                  {ep.publish_day && (
                    <span className="rounded-md bg-slate-800 px-2 py-0.5 text-[11px] capitalize text-slate-300">
                      {ep.publish_day}
                    </span>
                  )}
                </div>
                <div className="mt-1.5 flex flex-wrap items-center gap-3 text-xs text-studio-muted">
                  {ep.pillar_name && (
                    <span>
                      Pillar {ep.pillar}: <span className="text-slate-300">{ep.pillar_name}</span>
                    </span>
                  )}
                  {ep.agent && (
                    <span>
                      Agent: <span className="font-mono text-slate-300">{ep.agent}</span>
                    </span>
                  )}
                  {ep.updated_at && (
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3 w-3" />
                      {new Date(ep.updated_at).toLocaleString()}
                    </span>
                  )}
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex items-center gap-2">
                <button
                  onClick={() => handleOpenFolder(ep.episode_dir)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-studio-border bg-studio-panel px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:bg-slate-800"
                >
                  <FolderOpen className="h-3.5 w-3.5" />
                  Episode Folder
                </button>
                <button
                  onClick={() => onOpenRunner(ep.slug)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-studio-panel px-3 py-1.5 text-xs font-semibold text-white ring-1 ring-slate-600/80 transition hover:bg-slate-800"
                >
                  Run Pipeline
                </button>
                <button
                  onClick={() => onInspectOutputs(ep.slug)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-500/15 px-3 py-1.5 text-xs font-semibold text-cyan-300 ring-1 ring-cyan-500/30 transition hover:bg-cyan-500/25"
                >
                  <PlayCircle className="h-3.5 w-3.5" />
                  Outputs & Kit
                </button>
              </div>
            </div>

            {/* Progress Bar */}
            <div className="mt-4">
              <div className="mb-1.5 flex items-center justify-between text-xs">
                <span className="font-medium text-slate-300">
                  Pipeline Progress ({ep.completed_stages}/{ep.total_stages} stages)
                </span>
                <span className="font-mono font-semibold text-white">{ep.progress_pct}%</span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-studio-bg">
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{
                    width: `${ep.progress_pct}%`,
                    backgroundColor: channel.accent_color,
                  }}
                />
              </div>
            </div>

            {/* Artifact & Lock Badges */}
            <div className="mt-3.5 flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium ${
                  ep.has_timing_manifest
                    ? 'bg-emerald-500/15 text-emerald-300'
                    : 'bg-amber-500/15 text-amber-300'
                }`}
              >
                {ep.has_timing_manifest ? (
                  <Music className="h-3 w-3" />
                ) : (
                  <Lock className="h-3 w-3" />
                )}
                {ep.has_timing_manifest
                  ? 'timing_manifest.json Ready'
                  : 'Audio-First Lock (No timing_manifest.json)'}
              </span>
              {ep.has_video && (
                <span className="inline-flex items-center gap-1 rounded-md bg-blue-500/15 px-2 py-0.5 text-[11px] font-medium text-blue-300">
                  <Film className="h-3 w-3" />
                  16:9 Master
                </span>
              )}
              {ep.has_short && (
                <span className="inline-flex items-center gap-1 rounded-md bg-purple-500/15 px-2 py-0.5 text-[11px] font-medium text-purple-300">
                  <Smartphone className="h-3 w-3" />
                  9:16 Short
                </span>
              )}
            </div>

            {/* Stage Pills */}
            {ep.stages.length > 0 && (
              <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
                {ep.stages.map((st) => (
                  <div
                    key={st.key}
                    className={`flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs ${
                      st.completed
                        ? 'border-emerald-500/25 bg-emerald-500/5 text-emerald-200'
                        : 'border-studio-border bg-studio-bg/60 text-studio-muted'
                    }`}
                  >
                    <CheckCircle2
                      className={`h-3.5 w-3.5 shrink-0 ${
                        st.completed ? 'text-emerald-400' : 'text-slate-600'
                      }`}
                    />
                    <div className="min-w-0">
                      <div className="truncate font-medium">{st.label}</div>
                      <div className="truncate font-mono text-[10px] opacity-75">
                        {st.status}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
};
