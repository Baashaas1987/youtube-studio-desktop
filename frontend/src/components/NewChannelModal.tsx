import React, { useState } from 'react';
import { FolderPlus, Sparkles, X } from 'lucide-react';
import { scaffoldNewChannel } from '../api';

interface NewChannelModalProps {
  open: boolean;
  onClose: () => void;
  onChannelCreated: (channelId: string) => Promise<void>;
  onOpenAiPrompt: (prompt: string) => void;
}

function slugify(val: string): string {
  return val
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
}

export const NewChannelModal: React.FC<NewChannelModalProps> = ({
  open,
  onClose,
  onChannelCreated,
  onOpenAiPrompt,
}) => {
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [handle, setHandle] = useState('');
  const [niche, setNiche] = useState('');
  const [visualStyle, setVisualStyle] = useState('');
  const [accentHex, setAccentHex] = useState('#38BDF8');
  const [voiceEngine, setVoiceEngine] = useState<'chatterbox' | 'kokoro'>('chatterbox');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleNameChange = (val: string) => {
    setName(val);
    if (!slug || slug === slugify(name)) {
      setSlug(slugify(val));
    }
  };

  const handleScaffold = async (e: React.FormEvent) => {
    e.preventDefault();
    const finalSlug = slugify(slug || name);
    if (!finalSlug || !name.trim() || !niche.trim()) {
      setError('Channel name, slug, and niche are required.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const res = await scaffoldNewChannel({
        slug: finalSlug,
        name: name.trim(),
        niche: niche.trim(),
        handle: handle.trim(),
        visual_style: visualStyle.trim() || finalSlug,
        accent_hex: accentHex,
        voice_engine: voiceEngine,
      });
      await onChannelCreated(res.channel_id);
      setName('');
      setSlug('');
      setHandle('');
      setNiche('');
      setVisualStyle('');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to scaffold channel');
    } finally {
      setSubmitting(false);
    }
  };

  const handleGuidedAiDesign = () => {
    const finalSlug = slugify(slug || name) || 'my-new-channel';
    const prompt = [
      `Help me design a new YouTube channel pipeline under pipelines/${finalSlug}/ following the studio's locked directory contract:`,
      `- Channel Name: ${name || '(suggest 3 names)'}`,
      `- Niche: ${niche || '(describe niche)'}`,
      `- Visual Style: ${visualStyle || '(propose a locked lemo-opuscar visual style & 6-color hex palette)'}`,
      `- Accent Color: ${accentHex}`,
      `- Voice Engine: ${voiceEngine === 'kokoro' ? 'Local Kokoro-82M (bm_george)' : 'Kaggle T4 Chatterbox (assets/voice_ref.wav)'}`,
      `- Hard Rules: sponsors_enabled: false, affiliates_enabled: false, 1920x1080 24fps -14 LUFS long-form, native 1080x1920 Shorts.`,
      `Propose config.yaml, rules/visual_style_lock.md, and rules/content_pillars.yaml using studio-edit blocks so I can review and approve them.`,
    ].join('\n');
    onClose();
    onOpenAiPrompt(prompt);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <form
        onSubmit={handleScaffold}
        className="w-full max-w-xl overflow-hidden rounded-2xl border border-studio-border bg-studio-surface shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-studio-border px-6 py-4">
          <div>
            <h2 className="text-base font-semibold text-white">+ New YouTube Channel</h2>
            <p className="mt-0.5 text-xs text-studio-muted">
              Scaffolds the full <code className="text-slate-300">pipelines/&lt;slug&gt;/</code>{' '}
              contract (<code className="text-slate-300">config.yaml</code>,{' '}
              <code className="text-slate-300">rules/</code>,{' '}
              <code className="text-slate-300">personas/</code>,{' '}
              <code className="text-slate-300">pipeline.py</code>).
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

        <div className="space-y-3.5 p-6">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                Channel Name
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => handleNameChange(e.target.value)}
                placeholder="e.g. Deep Sea Engineering"
                className="w-full rounded-lg border border-studio-border bg-studio-bg px-3 py-2 text-xs text-white focus:border-cyan-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                Folder Slug
              </label>
              <input
                type="text"
                value={slug}
                onChange={(e) => setSlug(e.target.value)}
                placeholder="deep-sea-engineering"
                className="w-full rounded-lg border border-studio-border bg-studio-bg px-3 py-2 font-mono text-xs text-white focus:border-cyan-500 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-300">
              Channel Niche &amp; Content Angle
            </label>
            <input
              type="text"
              value={niche}
              onChange={(e) => setNiche(e.target.value)}
              placeholder="e.g. Submarines, abyssal cables, and extreme ocean engineering"
              className="w-full rounded-lg border border-studio-border bg-studio-bg px-3 py-2 text-xs text-white focus:border-cyan-500 focus:outline-none"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                YouTube Handle
              </label>
              <input
                type="text"
                value={handle}
                onChange={(e) => setHandle(e.target.value)}
                placeholder="@DeepSeaEng"
                className="w-full rounded-lg border border-studio-border bg-studio-bg px-3 py-2 font-mono text-xs text-white focus:border-cyan-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                Visual Style ID
              </label>
              <input
                type="text"
                value={visualStyle}
                onChange={(e) => setVisualStyle(e.target.value)}
                placeholder="sonar-blueprint"
                className="w-full rounded-lg border border-studio-border bg-studio-bg px-3 py-2 font-mono text-xs text-white focus:border-cyan-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                Accent Hex
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={accentHex}
                  onChange={(e) => setAccentHex(e.target.value)}
                  className="h-8 w-10 cursor-pointer rounded border border-studio-border bg-studio-bg"
                />
                <input
                  type="text"
                  value={accentHex}
                  onChange={(e) => setAccentHex(e.target.value)}
                  className="w-full rounded-lg border border-studio-border bg-studio-bg px-2 py-1.5 font-mono text-xs text-white"
                />
              </div>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-300">
              Voice Engine
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setVoiceEngine('chatterbox')}
                className={`rounded-lg border px-3 py-2 text-left text-xs transition ${
                  voiceEngine === 'chatterbox'
                    ? 'border-cyan-500 bg-cyan-500/15 text-white'
                    : 'border-studio-border bg-studio-bg text-studio-muted'
                }`}
              >
                <div className="font-semibold">Chatterbox TTS (Kaggle T4)</div>
                <div className="text-[10px] opacity-75">Cloned voice via assets/voice_ref.wav</div>
              </button>
              <button
                type="button"
                onClick={() => setVoiceEngine('kokoro')}
                className={`rounded-lg border px-3 py-2 text-left text-xs transition ${
                  voiceEngine === 'kokoro'
                    ? 'border-amber-500 bg-amber-500/15 text-white'
                    : 'border-studio-border bg-studio-bg text-studio-muted'
                }`}
              >
                <div className="font-semibold">Local Kokoro-82M</div>
                <div className="text-[10px] opacity-75">Offline local TTS (bm_george)</div>
              </button>
            </div>
          </div>

          {error && (
            <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
              {error}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-studio-border bg-studio-bg/60 px-6 py-3.5">
          <button
            type="button"
            onClick={handleGuidedAiDesign}
            className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-3 py-1.5 text-xs font-semibold text-cyan-300 hover:bg-cyan-500/20"
          >
            <Sparkles className="h-3.5 w-3.5" />
            Design with Studio AI
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-studio-border px-3 py-1.5 text-xs font-medium text-slate-300 hover:bg-studio-panel"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-500 px-4 py-1.5 text-xs font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-50"
            >
              <FolderPlus className="h-3.5 w-3.5" />
              {submitting ? 'Scaffolding...' : 'Scaffold Channel'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
