import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  PlusCircle,
  Search,
  X,
} from 'lucide-react';
import { runPipelineStage, runSaturationCheck } from '../api';
import type { ChannelDetail, JobRecord, SaturationResult } from '../types';

interface NewEpisodeModalProps {
  open: boolean;
  channel: ChannelDetail;
  onClose: () => void;
  onEpisodeInitialized: (job: JobRecord, slug: string) => void;
}

function slugify(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

export const NewEpisodeModal: React.FC<NewEpisodeModalProps> = ({
  open,
  channel,
  onClose,
  onEpisodeInitialized,
}) => {
  const [topic, setTopic] = useState('');
  const [slug, setSlug] = useState('');
  const [pillar, setPillar] = useState<number>(1);
  const [agent, setAgent] = useState<string>('antigravity');
  const [checking, setChecking] = useState(false);
  const [satResult, setSatResult] = useState<SaturationResult | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleTopicChange = (val: string) => {
    setTopic(val);
    setSatResult(null);
    if (!slug || slug === slugify(topic)) {
      setSlug(slugify(val));
    }
  };

  const handleRunSaturation = async () => {
    if (!topic.trim()) return;
    setChecking(true);
    setError(null);
    try {
      const res = await runSaturationCheck(channel.id, topic.trim());
      setSatResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Saturation check failed');
    } finally {
      setChecking(false);
    }
  };

  const handleInitEpisode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!satResult?.clear) return;
    const finalSlug = slugify(slug || topic);
    if (!finalSlug) {
      setError('Enter a valid episode slug.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const res = await runPipelineStage({
        channel_id: channel.id,
        stage: 'init',
        slug: finalSlug,
        pillar,
        agent,
      });
      onEpisodeInitialized(res.job, finalSlug);
      setTopic('');
      setSlug('');
      setSatResult(null);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to initialize episode');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <form
        onSubmit={handleInitEpisode}
        className="w-full max-w-xl overflow-hidden rounded-2xl border border-studio-border bg-studio-surface shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-studio-border px-6 py-4">
          <div>
            <h2 className="text-base font-semibold text-white">
              + New Episode ({channel.id})
            </h2>
            <p className="mt-0.5 text-xs text-studio-muted">
              Step 1 runs the mandatory <code className="text-slate-300">saturation</code> gate
              before unlocking <code className="text-slate-300">pipeline.py init</code>.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-studio-muted hover:bg-studio-panel hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-6">
          {/* Step 1: Saturation Gate */}
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-200">
              1. Topic Idea (Pre-Flight Saturation Gate)
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={topic}
                onChange={(e) => handleTopicChange(e.target.value)}
                placeholder="e.g. What if a rogue planet entered our solar system?"
                className="flex-1 rounded-lg border border-studio-border bg-studio-bg px-3 py-2 text-xs text-white focus:border-cyan-500 focus:outline-none"
              />
              <button
                type="button"
                onClick={handleRunSaturation}
                disabled={checking || !topic.trim()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-500/15 px-3.5 py-2 text-xs font-semibold text-cyan-300 ring-1 ring-cyan-500/30 hover:bg-cyan-500/25 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {checking ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Search className="h-3.5 w-3.5" />
                )}
                Check Saturation
              </button>
            </div>

            {satResult && (
              <div
                className={`mt-3 rounded-xl border p-3 text-xs ${
                  satResult.clear
                    ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
                    : 'border-rose-500/40 bg-rose-500/10 text-rose-200'
                }`}
              >
                <div className="flex items-center gap-2 font-semibold">
                  {satResult.clear ? (
                    <>
                      <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                      CLEAR (Exit 0) — Topic passed saturation gate
                    </>
                  ) : (
                    <>
                      <AlertTriangle className="h-4 w-4 text-rose-400" />
                      {satResult.saturated
                        ? 'SATURATED (Exit 2) — Blocked! Pick a fresher angle.'
                        : `Gate Failed (Exit ${satResult.exit_code})`}
                    </>
                  )}
                </div>
                {satResult.output && (
                  <pre className="mt-2 max-h-32 overflow-auto rounded bg-black/40 p-2 font-mono text-[11px] whitespace-pre-wrap">
                    {satResult.output}
                  </pre>
                )}
              </div>
            )}
          </div>

          {/* Step 2: Init Settings */}
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="sm:col-span-3">
              <label className="mb-1 block text-xs font-medium text-slate-300">
                2. Episode Slug
              </label>
              <input
                type="text"
                value={slug}
                onChange={(e) => setSlug(e.target.value)}
                placeholder="rogue-planet-solar-system"
                className="w-full rounded-lg border border-studio-border bg-studio-bg px-3 py-2 font-mono text-xs text-white focus:border-cyan-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                Pillar / Bucket (1–6)
              </label>
              <select
                value={pillar}
                onChange={(e) => setPillar(Number(e.target.value))}
                className="w-full rounded-lg border border-studio-border bg-studio-bg px-2.5 py-2 text-xs text-white"
              >
                {[1, 2, 3, 4, 5, 6].map((n) => (
                  <option key={n} value={n}>
                    Pillar / Bucket {n}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-slate-300">
                Default Authoring Agent
              </label>
              <select
                value={agent}
                onChange={(e) => setAgent(e.target.value)}
                className="w-full rounded-lg border border-studio-border bg-studio-bg px-2.5 py-2 font-mono text-xs text-white"
              >
                <option value="antigravity">antigravity</option>
                <option value="claude">claude</option>
                <option value="opencode">opencode</option>
                <option value="chatgpt">chatgpt</option>
                <option value="manual">manual</option>
              </select>
            </div>
          </div>

          {error && (
            <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
              {error}
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-studio-border bg-studio-bg/60 px-6 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-studio-border px-3 py-1.5 text-xs font-medium text-slate-300 hover:bg-studio-panel"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={!satResult?.clear || submitting}
            className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-500 px-4 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-cyan-400 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <PlusCircle className="h-3.5 w-3.5" />
            {submitting ? 'Initializing...' : 'Initialize Episode'}
          </button>
        </div>
      </form>
    </div>
  );
};
