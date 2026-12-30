import React, { useState } from 'react';
import { CheckCircle2, Grid, ShieldCheck, X } from 'lucide-react';
import { mediaUrl } from '../api';
import type { StillItem } from '../types';

interface QcStillsModalProps {
  open: boolean;
  slug: string;
  stills: StillItem[];
  approved: boolean;
  onClose: () => void;
  onApprove: () => Promise<void>;
}

export const QcStillsModal: React.FC<QcStillsModalProps> = ({
  open,
  slug,
  stills,
  approved,
  onClose,
  onApprove,
}) => {
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [showEndScreenGrid, setShowEndScreenGrid] = useState(false);
  const [approving, setApproving] = useState(false);

  if (!open) return null;

  const activeStill = stills[selectedIdx] || stills[0] || null;

  const handleApprove = async () => {
    setApproving(true);
    try {
      await onApprove();
      onClose();
    } finally {
      setApproving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
      <div className="flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-studio-border bg-studio-surface shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-studio-border px-6 py-4">
          <div>
            <h2 className="text-base font-semibold text-white">
              lemo-opuscar QC Stills Approval — <span className="font-mono text-cyan-300">{slug}</span>
            </h2>
            <p className="mt-0.5 text-xs text-studio-muted">
              Inspect <code className="text-slate-300">05_video/scene/stills/*.jpg</code> before
              unlocking full parallel render (<code className="text-slate-300">render.mjs video 3</code>).
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setShowEndScreenGrid((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                showEndScreenGrid
                  ? 'bg-cyan-500 text-slate-950'
                  : 'border border-studio-border bg-studio-panel text-slate-200 hover:bg-slate-800'
              }`}
            >
              <Grid className="h-3.5 w-3.5" />
              End-Screen Safe Zone
            </button>
            <button
              onClick={onClose}
              className="rounded-lg p-1.5 text-studio-muted hover:bg-studio-panel hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6">
          {stills.length === 0 ? (
            <div className="rounded-xl border border-dashed border-studio-border py-16 text-center text-xs text-studio-muted">
              No stills found in <code className="text-slate-300">05_video/scene/stills/</code>.
              Run <strong>Generate QC Stills</strong> first.
            </div>
          ) : (
            <div className="space-y-4">
              {activeStill && (
                <div className="relative overflow-hidden rounded-xl border border-studio-border bg-black aspect-video">
                  <img
                    src={mediaUrl(activeStill.path)}
                    alt={activeStill.filename}
                    className="h-full w-full object-contain"
                  />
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
                  <div className="absolute bottom-2 left-2 rounded bg-black/80 px-2.5 py-1 font-mono text-xs text-white">
                    {activeStill.filename} ({selectedIdx + 1}/{stills.length})
                  </div>
                </div>
              )}

              {/* Thumbnail Strip */}
              <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-4 md:grid-cols-6">
                {stills.map((st, idx) => (
                  <button
                    key={st.path}
                    onClick={() => setSelectedIdx(idx)}
                    className={`group overflow-hidden rounded-lg border text-left transition ${
                      idx === selectedIdx
                        ? 'border-cyan-400 ring-2 ring-cyan-400/30'
                        : 'border-studio-border hover:border-slate-500'
                    }`}
                  >
                    <div className="aspect-video bg-black">
                      <img
                        src={mediaUrl(st.path)}
                        alt={st.filename}
                        className="h-full w-full object-cover"
                      />
                    </div>
                    <div className="truncate bg-studio-bg px-2 py-1 font-mono text-[10px] text-slate-300">
                      {st.filename}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-studio-border bg-studio-bg/70 px-6 py-3.5">
          <div className="flex items-center gap-2 text-xs">
            {approved ? (
              <span className="inline-flex items-center gap-1.5 font-medium text-emerald-400">
                <CheckCircle2 className="h-4 w-4" />
                Stills approved — Full Render is unlocked
              </span>
            ) : (
              <span className="text-studio-muted">
                Review layout, typography, and visual style lock before approving.
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={onClose}
              className="rounded-lg border border-studio-border px-3 py-1.5 text-xs font-medium text-slate-300 hover:bg-studio-panel"
            >
              Close
            </button>
            <button
              onClick={handleApprove}
              disabled={stills.length === 0 || approving}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-4 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ShieldCheck className="h-4 w-4" />
              {approving ? 'Approving...' : 'Approve Stills & Unlock Full Render'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
