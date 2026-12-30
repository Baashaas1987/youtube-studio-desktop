import React, { useRef, useState } from 'react';
import {
  Check,
  Copy,
  FileCode2,
  FileText,
  Image as ImageIcon,
  Lock,
  Mic,
  ShieldAlert,
  Sparkles,
  Upload,
  UserSquare2,
} from 'lucide-react';
import {
  mediaUrl,
  updateAvatarPlacement,
  uploadAvatarRef,
  uploadVoiceRef,
} from '../api';
import type { ChannelDetail } from '../types';

interface BrandingRulesTabProps {
  channel: ChannelDetail;
  onChannelUpdated: () => Promise<void>;
}

const PLACEMENT_OPTIONS = [
  { id: 'off', label: 'Off' },
  { id: 'corner_bl', label: 'Corner PiP (Bottom-Left)' },
  { id: 'corner_br', label: 'Corner PiP (Bottom-Right)' },
  { id: 'intro_outro', label: 'Intro / Outro Only' },
  { id: 'split_screen', label: 'Split-Screen' },
];

export const BrandingRulesTab: React.FC<BrandingRulesTabProps> = ({
  channel,
  onChannelUpdated,
}) => {
  const [selectedDoc, setSelectedDoc] = useState<string>('config.yaml');
  const [copiedHex, setCopiedHex] = useState<string | null>(null);
  const [placement, setPlacement] = useState<string>(channel.avatar_placement || 'off');
  const [uploadingVoice, setUploadingVoice] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [assetStatus, setAssetStatus] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [cacheBust, setCacheBust] = useState<number>(Date.now());

  const voiceInputRef = useRef<HTMLInputElement>(null);
  const avatarInputRef = useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    setPlacement(channel.avatar_placement || 'off');
    setSelectedDoc('config.yaml');
    setAssetStatus(null);
  }, [channel.id, channel.avatar_placement]);

  const handleCopyHex = (hex: string) => {
    navigator.clipboard?.writeText(hex);
    setCopiedHex(hex);
    setTimeout(() => setCopiedHex(null), 1400);
  };

  const handlePlacementChange = async (next: string) => {
    setPlacement(next);
    try {
      await updateAvatarPlacement(channel.id, next);
      await onChannelUpdated();
    } catch (err) {
      setAssetStatus({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to save placement',
      });
    }
  };

  const handleVoiceUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingVoice(true);
    setAssetStatus(null);
    try {
      await uploadVoiceRef(channel.id, file);
      setCacheBust(Date.now());
      await onChannelUpdated();
      setAssetStatus({ type: 'ok', text: `Saved ${file.name} to pipelines/${channel.id}/assets/voice_ref.wav` });
    } catch (err) {
      setAssetStatus({
        type: 'err',
        text: err instanceof Error ? err.message : 'Voice upload failed',
      });
    } finally {
      setUploadingVoice(false);
      if (voiceInputRef.current) voiceInputRef.current.value = '';
    }
  };

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingAvatar(true);
    setAssetStatus(null);
    try {
      await uploadAvatarRef(channel.id, file);
      setCacheBust(Date.now());
      await onChannelUpdated();
      setAssetStatus({ type: 'ok', text: `Saved ${file.name} to pipelines/${channel.id}/assets/` });
    } catch (err) {
      setAssetStatus({
        type: 'err',
        text: err instanceof Error ? err.message : 'Avatar upload failed',
      });
    } finally {
      setUploadingAvatar(false);
      if (avatarInputRef.current) avatarInputRef.current.value = '';
    }
  };

  const allDocs = [
    { key: 'config.yaml', group: 'Config', name: 'config.yaml', content: channel.config_raw },
    ...channel.rules.map((r) => ({ key: `rules/${r.name}`, group: 'Rules', name: r.name, content: r.content })),
    ...channel.personas.map((p) => ({ key: `personas/${p.name}`, group: 'Personas', name: p.name, content: p.content })),
  ];
  const activeDoc = allDocs.find((d) => d.key === selectedDoc) || allDocs[0];

  const voiceRef = channel.assets.voice_ref;
  const avatarRef = channel.assets.avatar_ref;

  return (
    <div className="space-y-6">
      {/* Locked Reference Header (Section 8) */}
      <div className="rounded-2xl border border-studio-border bg-gradient-to-br from-studio-surface to-studio-panel p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-3xl">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4" style={{ color: channel.accent_color }} />
              <span className="text-[11px] font-semibold uppercase tracking-wider text-studio-muted">
                Locked Channel Reference Baseline
              </span>
            </div>
            <h2 className="mt-1 text-base font-semibold text-white">
              Style: <span className="font-mono text-cyan-300">{channel.visual_style || 'channel-locked'}</span>
            </h2>
            {channel.art_direction && (
              <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
                {channel.art_direction}
              </p>
            )}
          </div>

          <div className="flex flex-wrap gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium ${
                channel.is_kokoro_locked
                  ? 'bg-amber-500/15 text-amber-300 ring-1 ring-amber-500/30'
                  : 'bg-cyan-500/15 text-cyan-300 ring-1 ring-cyan-500/30'
              }`}
            >
              <Mic className="h-3.5 w-3.5" />
              {channel.is_kokoro_locked
                ? `Kokoro-82M (${channel.kokoro_voice || 'bm_george'})`
                : 'Chatterbox TTS (Kaggle T4)'}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-lg bg-studio-bg px-2.5 py-1 text-xs font-medium text-slate-300 ring-1 ring-studio-border">
              <UserSquare2 className="h-3.5 w-3.5 text-slate-400" />
              Avatar: {PLACEMENT_OPTIONS.find((p) => p.id === placement)?.label || 'Off'}
            </span>
            <span className="inline-flex items-center rounded-lg bg-studio-bg px-2.5 py-1 text-xs text-slate-400 ring-1 ring-studio-border">
              Sponsors: {channel.sponsors_enabled ? 'ON' : 'OFF'} · Affiliates:{' '}
              {channel.affiliates_enabled ? 'ON' : 'OFF'}
            </span>
            <span
              className={`inline-flex items-center rounded-lg px-2.5 py-1 text-xs font-medium ring-1 ${
                channel.packaging.requires_altered_content_disclosure
                  ? 'bg-amber-500/15 text-amber-300 ring-amber-500/30'
                  : 'bg-emerald-500/10 text-emerald-300 ring-emerald-500/20'
              }`}
            >
              AI Disclosure:{' '}
              {channel.packaging.requires_altered_content_disclosure ? 'Required' : 'Not Required'}
            </span>
          </div>
        </div>

        {/* Palette Swatches */}
        {channel.palette.length > 0 && (
          <div className="mt-4 border-t border-studio-border/80 pt-4">
            <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-studio-muted">
              Locked Color Palette ({channel.palette.length} swatches — click to copy)
            </div>
            <div className="flex flex-wrap gap-2">
              {channel.palette.map((sw, idx) => (
                <button
                  key={`${sw.name}-${sw.hex}-${idx}`}
                  onClick={() => handleCopyHex(sw.hex)}
                  className="group flex items-center gap-2 rounded-lg border border-studio-border bg-studio-bg/80 px-2.5 py-1.5 text-left transition hover:border-slate-500"
                >
                  <span
                    className="h-5 w-5 shrink-0 rounded-md ring-1 ring-white/20"
                    style={{ backgroundColor: sw.hex }}
                  />
                  <div>
                    <div className="max-w-[130px] truncate text-[11px] font-medium text-slate-200">
                      {sw.name}
                    </div>
                    <div className="flex items-center gap-1 font-mono text-[10px] text-studio-muted">
                      {sw.hex}
                      {copiedHex === sw.hex ? (
                        <Check className="h-2.5 w-2.5 text-emerald-400" />
                      ) : (
                        <Copy className="h-2.5 w-2.5 opacity-0 transition group-hover:opacity-100" />
                      )}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Avatar & Voice Profile Card (Milestone 1 + Section 7 Talking Avatar Studio) */}
      <div className="rounded-2xl border border-studio-border bg-studio-surface p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-white">
              Voice Reference & Talking Avatar Profile
            </h3>
            <p className="text-xs text-studio-muted">
              Assets stored directly in{' '}
              <code className="text-slate-300">pipelines/{channel.id}/assets/</code>
            </p>
          </div>
          {assetStatus && (
            <div
              className={`rounded-lg px-3 py-1.5 text-xs font-medium ${
                assetStatus.type === 'ok'
                  ? 'bg-emerald-500/15 text-emerald-300'
                  : 'bg-rose-500/15 text-rose-300'
              }`}
            >
              {assetStatus.text}
            </div>
          )}
        </div>

        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          {/* Voice Reference Card */}
          <div className="rounded-xl border border-studio-border bg-studio-bg/60 p-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Mic className="h-4 w-4 text-cyan-400" />
                <span className="text-xs font-semibold text-white">
                  Voice Reference (voice_ref.wav)
                </span>
              </div>
              {channel.is_kokoro_locked ? (
                <span className="inline-flex items-center gap-1 rounded-md bg-amber-500/15 px-2 py-0.5 text-[11px] font-medium text-amber-300">
                  <Lock className="h-3 w-3" />
                  Locked to Kokoro
                </span>
              ) : (
                <>
                  <input
                    ref={voiceInputRef}
                    type="file"
                    accept=".wav,audio/wav"
                    onChange={handleVoiceUpload}
                    className="hidden"
                  />
                  <button
                    onClick={() => voiceInputRef.current?.click()}
                    disabled={uploadingVoice}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-studio-border bg-studio-panel px-2.5 py-1 text-xs font-medium text-slate-200 transition hover:bg-slate-800 disabled:opacity-50"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    {uploadingVoice ? 'Uploading...' : 'Upload WAV'}
                  </button>
                </>
              )}
            </div>

            {channel.is_kokoro_locked ? (
              <div className="mt-3 flex items-start gap-2.5 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                <div>
                  <div className="font-semibold">Hard Studio Rule Enforced</div>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-amber-200/80">
                    <code>{channel.id}</code> MUST use local Kokoro-82M (
                    <code>{channel.kokoro_voice || 'bm_george'}</code>) and never touch personal{' '}
                    <code>voice_ref.wav</code>. You may still upload a fictional character avatar
                    image paired with Kokoro audio.
                  </p>
                </div>
              </div>
            ) : voiceRef?.exists ? (
              <div className="mt-3 space-y-2.5">
                <audio
                  controls
                  key={`${voiceRef.path}-${cacheBust}`}
                  src={mediaUrl(voiceRef.path, cacheBust)}
                  className="h-9 w-full"
                />
                <div className="flex flex-wrap gap-2 font-mono text-[11px] text-studio-muted">
                  {voiceRef.duration_seconds !== null && (
                    <span className="rounded bg-studio-panel px-2 py-0.5 text-slate-300">
                      {voiceRef.duration_seconds}s
                    </span>
                  )}
                  {voiceRef.sample_rate !== null && (
                    <span className="rounded bg-studio-panel px-2 py-0.5 text-slate-300">
                      {voiceRef.sample_rate} Hz
                    </span>
                  )}
                  <span className="rounded bg-studio-panel px-2 py-0.5 text-slate-300">
                    {(voiceRef.size_bytes / 1024).toFixed(1)} KB
                  </span>
                </div>
              </div>
            ) : (
              <div className="mt-3 rounded-lg border border-dashed border-studio-border p-4 text-center text-xs text-studio-muted">
                No <code className="text-slate-300">voice_ref.wav</code> uploaded yet.
              </div>
            )}
          </div>

          {/* Avatar Image & Placement Card */}
          <div className="rounded-xl border border-studio-border bg-studio-bg/60 p-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ImageIcon className="h-4 w-4 text-purple-400" />
                <span className="text-xs font-semibold text-white">
                  Talking Avatar Image (avatar_ref.png/.jpg)
                </span>
              </div>
              <input
                ref={avatarInputRef}
                type="file"
                accept=".png,.jpg,.jpeg,image/png,image/jpeg"
                onChange={handleAvatarUpload}
                className="hidden"
              />
              <button
                onClick={() => avatarInputRef.current?.click()}
                disabled={uploadingAvatar}
                className="inline-flex items-center gap-1.5 rounded-lg border border-studio-border bg-studio-panel px-2.5 py-1 text-xs font-medium text-slate-200 transition hover:bg-slate-800 disabled:opacity-50"
              >
                <Upload className="h-3.5 w-3.5" />
                {uploadingAvatar ? 'Uploading...' : 'Upload Image'}
              </button>
            </div>

            <div className="mt-3 flex items-start gap-4">
              {avatarRef?.exists ? (
                <img
                  src={mediaUrl(avatarRef.path, cacheBust)}
                  alt="Avatar reference"
                  className="h-20 w-20 shrink-0 rounded-xl border border-studio-border object-cover"
                />
              ) : (
                <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-xl border border-dashed border-studio-border bg-studio-panel/50 text-studio-muted">
                  <UserSquare2 className="h-7 w-7 opacity-50" />
                </div>
              )}

              <div className="min-w-0 flex-1 space-y-2">
                {avatarRef?.exists ? (
                  <div className="flex flex-wrap gap-1.5 font-mono text-[11px]">
                    <span className="rounded bg-studio-panel px-2 py-0.5 text-slate-300">
                      {avatarRef.filename}
                    </span>
                    {avatarRef.width && avatarRef.height && (
                      <span className="rounded bg-studio-panel px-2 py-0.5 text-slate-300">
                        {avatarRef.width}×{avatarRef.height} (AR {avatarRef.aspect_ratio})
                      </span>
                    )}
                  </div>
                ) : (
                  <p className="text-xs text-studio-muted">
                    Optional portrait for Kaggle T4 lip-sync (SadTalker / EchoMimic / LivePortrait).
                  </p>
                )}

                <div>
                  <label className="mb-1 block text-[11px] font-medium text-studio-muted">
                    Default Video Placement
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {PLACEMENT_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => handlePlacementChange(opt.id)}
                        className={`rounded-md px-2 py-1 text-[11px] font-medium transition ${
                          placement === opt.id
                            ? 'bg-cyan-500 text-slate-950'
                            : 'bg-studio-panel text-slate-300 hover:bg-slate-800'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Config, Rules & Personas Viewer */}
      <div className="grid gap-4 lg:grid-cols-[260px_1fr]">
        <div className="rounded-2xl border border-studio-border bg-studio-surface p-3">
          <div className="px-2 pb-2 text-[11px] font-semibold uppercase tracking-wider text-studio-muted">
            Channel Files (Read-Only)
          </div>
          <div className="space-y-1">
            {allDocs.map((doc) => {
              const active = activeDoc?.key === doc.key;
              return (
                <button
                  key={doc.key}
                  onClick={() => setSelectedDoc(doc.key)}
                  className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition ${
                    active
                      ? 'bg-studio-panel font-medium text-white ring-1 ring-slate-600/70'
                      : 'text-slate-300 hover:bg-studio-panel/50'
                  }`}
                >
                  {doc.name.endsWith('.yaml') ? (
                    <FileCode2 className="h-3.5 w-3.5 shrink-0 text-cyan-400" />
                  ) : (
                    <FileText className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                  )}
                  <span className="truncate">{doc.key}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-col overflow-hidden rounded-2xl border border-studio-border bg-studio-surface">
          <div className="flex items-center justify-between border-b border-studio-border px-4 py-2.5">
            <span className="font-mono text-xs font-medium text-white">
              pipelines/{channel.id}/{activeDoc?.key}
            </span>
            <span className="rounded bg-studio-panel px-2 py-0.5 text-[10px] text-studio-muted">
              Read-Only Viewer (Phase 1)
            </span>
          </div>
          <pre className="max-h-[520px] overflow-auto p-4 font-mono text-xs leading-relaxed text-slate-200 whitespace-pre-wrap">
            {activeDoc?.content || 'File is empty.'}
          </pre>
        </div>
      </div>
    </div>
  );
};
