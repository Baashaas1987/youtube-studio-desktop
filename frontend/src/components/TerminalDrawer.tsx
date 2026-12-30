import React, { useEffect, useRef } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Sparkles,
  Square,
  Terminal,
} from 'lucide-react';
import type { JobRecord } from '../types';

interface TerminalDrawerProps {
  open: boolean;
  onToggleOpen: () => void;
  jobs: JobRecord[];
  activeJobId: string | null;
  onSelectJob: (jobId: string) => void;
  activeLogs: string[];
  onCancelJob: (jobId: string) => Promise<void>;
  onExplainError: (job: JobRecord) => void;
}

export const TerminalDrawer: React.FC<TerminalDrawerProps> = ({
  open,
  onToggleOpen,
  jobs,
  activeJobId,
  onSelectJob,
  activeLogs,
  onCancelJob,
  onExplainError,
}) => {
  const logEndRef = useRef<HTMLDivElement>(null);
  const activeJob = jobs.find((j) => j.id === activeJobId) || jobs[0] || null;
  const runningCount = jobs.filter(
    (j) => j.status === 'running' || j.status === 'queued'
  ).length;

  useEffect(() => {
    if (open) {
      logEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [activeLogs.length, open]);

  return (
    <div
      className={`border-t border-studio-border bg-[#090B10] transition-all duration-200 ${
        open ? 'h-72' : 'h-10'
      } flex shrink-0 flex-col`}
    >
      {/* Header Bar */}
      <div className="flex h-10 shrink-0 items-center justify-between px-4">
        <button
          onClick={onToggleOpen}
          className="flex items-center gap-2 text-xs font-semibold text-slate-200 hover:text-white"
        >
          <Terminal className="h-3.5 w-3.5 text-cyan-400" />
          <span>Job Queue &amp; Live Terminal</span>
          <span className="rounded-full bg-studio-panel px-2 py-0.5 font-mono text-[10px] text-slate-300">
            {jobs.length} jobs
          </span>
          {runningCount > 0 && (
            <span className="inline-flex items-center gap-1 rounded-full bg-cyan-500/20 px-2 py-0.5 text-[10px] font-semibold text-cyan-300">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-cyan-400" />
              {runningCount} active
            </span>
          )}
        </button>

        <div className="flex items-center gap-2">
          {activeJob && activeJob.status === 'error' && (
            <button
              onClick={() => onExplainError(activeJob)}
              className="inline-flex items-center gap-1 rounded-md bg-amber-500/20 px-2.5 py-1 text-[11px] font-semibold text-amber-300 ring-1 ring-amber-500/40 hover:bg-amber-500/30"
            >
              <Sparkles className="h-3 w-3" />
              Explain Error
            </button>
          )}
          {activeJob && (activeJob.status === 'running' || activeJob.status === 'queued') && (
            <button
              onClick={() => onCancelJob(activeJob.id)}
              className="inline-flex items-center gap-1 rounded-md bg-rose-500/20 px-2.5 py-1 text-[11px] font-semibold text-rose-300 ring-1 ring-rose-500/40 hover:bg-rose-500/30"
            >
              <Square className="h-3 w-3 fill-current" />
              Stop / Cancel
            </button>
          )}
          <button
            onClick={onToggleOpen}
            className="rounded p-1 text-studio-muted hover:bg-studio-panel hover:text-white"
          >
            {open ? <ChevronDown className="h-4 w-4" /> : <ChevronUp className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {/* Expanded Body */}
      {open && (
        <div className="grid min-h-0 flex-1 grid-cols-[260px_1fr] border-t border-studio-border">
          {/* Job List */}
          <div className="overflow-y-auto border-r border-studio-border bg-studio-surface/60 p-2 space-y-1">
            {jobs.length === 0 ? (
              <div className="p-3 text-center text-[11px] text-studio-muted">
                No jobs run yet in this session.
              </div>
            ) : (
              jobs.map((job) => {
                const selected = activeJob?.id === job.id;
                return (
                  <button
                    key={job.id}
                    onClick={() => onSelectJob(job.id)}
                    className={`w-full rounded-lg px-2.5 py-2 text-left transition ${
                      selected
                        ? 'bg-studio-panel ring-1 ring-slate-600/80'
                        : 'hover:bg-studio-panel/50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-xs font-medium text-white">
                        {job.label}
                      </span>
                      <span
                        className={`shrink-0 rounded px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase ${
                          job.status === 'running'
                            ? 'bg-cyan-500/20 text-cyan-300'
                            : job.status === 'queued'
                            ? 'bg-amber-500/20 text-amber-300'
                            : job.status === 'complete'
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : job.status === 'canceled'
                            ? 'bg-slate-600/30 text-slate-300'
                            : 'bg-rose-500/20 text-rose-300'
                        }`}
                      >
                        {job.status}
                      </span>
                    </div>
                    <div className="mt-0.5 truncate font-mono text-[10px] text-studio-muted">
                      {job.channel_id}
                      {job.exit_code !== null ? ` · exit ${job.exit_code}` : ''}
                    </div>
                  </button>
                );
              })
            )}
          </div>

          {/* Streaming Log Output */}
          <div className="flex min-h-0 flex-col bg-black/70">
            {activeJob && (
              <div className="flex items-center justify-between border-b border-studio-border/60 bg-studio-bg/80 px-3 py-1 font-mono text-[10px] text-studio-muted">
                <span className="truncate">$ {activeJob.command}</span>
                <span className="shrink-0 pl-2">{activeJob.cwd}</span>
              </div>
            )}
            <div className="flex-1 overflow-y-auto p-3 font-mono text-[11px] leading-relaxed text-slate-200">
              {activeLogs.length === 0 ? (
                <div className="text-studio-muted">Waiting for output...</div>
              ) : (
                activeLogs.map((line, i) => (
                  <div key={i} className="whitespace-pre-wrap break-all">
                    {line}
                  </div>
                ))
              )}
              <div ref={logEndRef} />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
