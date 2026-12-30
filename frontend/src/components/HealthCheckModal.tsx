import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  RefreshCw,
  X,
  XCircle,
} from 'lucide-react';
import type { HealthCheckResponse } from '../types';

interface HealthCheckModalProps {
  open: boolean;
  health: HealthCheckResponse | null;
  loading: boolean;
  onClose: () => void;
  onRerun: () => void;
}

export const HealthCheckModal: React.FC<HealthCheckModalProps> = ({
  open,
  health,
  loading,
  onClose,
  onRerun,
}) => {
  if (!open) return null;

  const okCount = health?.checks.filter((c) => c.status === 'ok').length ?? 0;
  const totalCount = health?.checks.length ?? 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-studio-border bg-studio-surface shadow-2xl">
        <div className="flex items-center justify-between border-b border-studio-border px-6 py-4">
          <div>
            <h2 className="text-base font-semibold text-white">
              Startup Dependency Health Check
            </h2>
            <p className="mt-0.5 text-xs text-studio-muted">
              Verifying local runtime tools required by{' '}
              <code className="text-slate-300">pipeline.py</code> and{' '}
              <code className="text-slate-300">lemo-opuscar</code>
            </p>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-studio-muted transition hover:bg-studio-panel hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-2.5 overflow-y-auto p-6">
          {!health && loading && (
            <div className="py-12 text-center text-sm text-studio-muted">
              Running host dependency checks...
            </div>
          )}

          {health?.checks.map((item) => (
            <div
              key={item.id}
              className="flex items-start justify-between gap-4 rounded-xl border border-studio-border bg-studio-panel/70 px-4 py-3"
            >
              <div className="flex items-start gap-3">
                {item.status === 'ok' ? (
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-400" />
                ) : item.status === 'warn' ? (
                  <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" />
                ) : (
                  <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-400" />
                )}
                <div>
                  <div className="text-sm font-medium text-white">{item.name}</div>
                  <div className="mt-0.5 break-all font-mono text-[11px] text-studio-muted">
                    {item.detail}
                  </div>
                </div>
              </div>
              <span
                className={`shrink-0 rounded-md px-2.5 py-1 font-mono text-[11px] font-medium ${
                  item.status === 'ok'
                    ? 'bg-emerald-500/15 text-emerald-300'
                    : item.status === 'warn'
                    ? 'bg-amber-500/15 text-amber-300'
                    : 'bg-rose-500/15 text-rose-300'
                }`}
              >
                {item.version}
              </span>
            </div>
          ))}
        </div>

        <div className="flex items-center justify-between border-t border-studio-border bg-studio-bg/60 px-6 py-3.5">
          <span className="text-xs text-studio-muted">
            {okCount} of {totalCount} checks passing
          </span>
          <div className="flex items-center gap-2">
            <button
              onClick={onRerun}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-lg border border-studio-border bg-studio-panel px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:bg-slate-800 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Re-check
            </button>
            <button
              onClick={onClose}
              className="rounded-lg bg-cyan-500 px-4 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-cyan-400"
            >
              Continue to Studio
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
