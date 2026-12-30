import React from 'react';
import {
  Activity,
  FolderCog,
  Plus,
  RefreshCw,
  ShieldCheck,
  Tv2,
} from 'lucide-react';
import type { ChannelSummary, HealthCheckResponse } from '../types';

interface SidebarProps {
  channels: ChannelSummary[];
  selectedChannelId: string | null;
  onSelectChannel: (id: string) => void;
  health: HealthCheckResponse | null;
  onOpenHealth: () => void;
  onOpenSettings: () => void;
  onOpenNewChannel: () => void;
  onRefresh: () => void;
  loading: boolean;
}

export const Sidebar: React.FC<SidebarProps> = ({
  channels,
  selectedChannelId,
  onSelectChannel,
  health,
  onOpenHealth,
  onOpenSettings,
  onOpenNewChannel,
  onRefresh,
  loading,
}) => {
  const errorCount = health?.checks.filter((c) => c.status === 'error').length ?? 0;
  const warnCount = health?.checks.filter((c) => c.status === 'warn').length ?? 0;

  return (
    <aside className="flex h-full w-72 shrink-0 flex-col border-r border-studio-border bg-studio-surface">
      {/* Brand Header */}
      <div className="flex items-center justify-between border-b border-studio-border px-4 py-4">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-gradient-to-br from-cyan-500/20 to-blue-600/30 ring-1 ring-cyan-400/30">
            <Tv2 className="h-5 w-5 text-cyan-400" />
          </div>
          <div>
            <h1 className="text-sm font-semibold tracking-tight text-white">
              YouTube Studio
            </h1>
            <p className="text-[11px] text-studio-muted">
              Local Multi-Channel Shell
            </p>
          </div>
        </div>
        <button
          onClick={onRefresh}
          title="Rescan workspace"
          className="rounded-md p-1.5 text-studio-muted transition hover:bg-studio-panel hover:text-white"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin text-cyan-400' : ''}`} />
        </button>
      </div>

      {/* Channels List */}
      <div className="flex-1 overflow-y-auto px-3 py-3">
        <div className="mb-2 flex items-center justify-between px-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-studio-muted">
            Channels ({channels.length})
          </span>
          <button
            onClick={onOpenNewChannel}
            title="Scaffold a new channel pipeline"
            className="inline-flex items-center gap-1 rounded-md bg-cyan-500/15 px-2 py-0.5 text-[11px] font-semibold text-cyan-300 ring-1 ring-cyan-500/30 transition hover:bg-cyan-500/25"
          >
            <Plus className="h-3 w-3" />
            New
          </button>
        </div>

        <div className="space-y-1.5">
          {channels.map((ch) => {
            const active = ch.id === selectedChannelId;
            return (
              <button
                key={ch.id}
                onClick={() => onSelectChannel(ch.id)}
                className={`group flex w-full items-start gap-3 rounded-xl px-3 py-2.5 text-left transition ${
                  active
                    ? 'bg-studio-panel ring-1 ring-slate-600/70'
                    : 'hover:bg-studio-panel/60'
                }`}
              >
                <span
                  className="mt-1 h-3 w-3 shrink-0 rounded-full shadow-sm ring-2 ring-black/40"
                  style={{ backgroundColor: ch.accent_color }}
                  title={`Accent: ${ch.accent_color}`}
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`truncate text-sm font-medium ${
                        active ? 'text-white' : 'text-slate-200 group-hover:text-white'
                      }`}
                    >
                      {ch.id}
                    </span>
                    <span className="shrink-0 rounded-full bg-black/35 px-2 py-0.5 text-[11px] font-medium text-slate-300">
                      {ch.episode_count} ep
                    </span>
                  </div>
                  <p className="mt-0.5 truncate text-xs text-studio-muted">
                    {ch.niche || ch.name}
                  </p>
                  <div className="mt-1.5 flex items-center gap-1.5">
                    <span
                      className={`inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-medium ${
                        ch.is_kokoro_locked
                          ? 'bg-amber-500/15 text-amber-300 ring-1 ring-amber-500/30'
                          : 'bg-cyan-500/10 text-cyan-300 ring-1 ring-cyan-500/20'
                      }`}
                    >
                      {ch.is_kokoro_locked ? 'Kokoro bm_george' : 'Chatterbox T4'}
                    </span>
                  </div>
                </div>
              </button>
            );
          })}

          {channels.length === 0 && !loading && (
            <div className="rounded-xl border border-dashed border-studio-border p-4 text-center text-xs text-studio-muted">
              No channels discovered in <code className="text-slate-300">pipelines/</code>.
              Check Workspace Root settings.
            </div>
          )}
        </div>
      </div>

      {/* Footer Actions: Health Check & Workspace Settings */}
      <div className="space-y-1.5 border-t border-studio-border p-3">
        <button
          onClick={onOpenHealth}
          className="flex w-full items-center justify-between rounded-lg bg-studio-panel px-3 py-2 text-xs font-medium text-slate-200 transition hover:bg-slate-800"
        >
          <span className="flex items-center gap-2">
            {errorCount === 0 && warnCount === 0 ? (
              <ShieldCheck className="h-4 w-4 text-emerald-400" />
            ) : (
              <Activity
                className={`h-4 w-4 ${errorCount > 0 ? 'text-rose-400' : 'text-amber-400'}`}
              />
            )}
            Dependency Health
          </span>
          <span
            className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
              errorCount > 0
                ? 'bg-rose-500/20 text-rose-300'
                : warnCount > 0
                ? 'bg-amber-500/20 text-amber-300'
                : 'bg-emerald-500/20 text-emerald-300'
            }`}
          >
            {errorCount > 0
              ? `${errorCount} Missing`
              : warnCount > 0
              ? `${warnCount} Warn`
              : 'All Ready'}
          </span>
        </button>

        <button
          onClick={onOpenSettings}
          className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium text-studio-muted transition hover:bg-studio-panel hover:text-white"
        >
          <FolderCog className="h-4 w-4" />
          Workspace Root Settings
        </button>
      </div>
    </aside>
  );
};
