import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  FileText,
  Film,
  FolderOpen,
  Image as ImageIcon,
  Info,
  Loader2,
  Rocket,
  Trash2,
  X,
} from 'lucide-react';
import {
  cleanupStagedLaunch,
  openFolderInExplorer,
  stageVideoForLaunch,
} from '../api';
import type { LaunchStageResponse } from '../types';

export interface LaunchTarget {
  channelId: string;
  slug: string;
  videoPath: string;
  videoFilename: string;
  thumbnailPath?: string | null;
}

interface LaunchModalProps {
  target: LaunchTarget | null;
  launchDir: string;
  launchDirConfigured: boolean;
  onClose: () => void;
  onLaunchDirUpdated: (newDir: string) => void;
}

export const LaunchModal: React.FC<LaunchModalProps> = ({
  target,
  launchDir,
  launchDirConfigured,
  onClose,
  onLaunchDirUpdated,
}) => {
  const [chosenDir, setChosenDir] = useState(launchDir);
  const [staging, setStaging] = useState(false);
  const [result, setResult] = useState<LaunchStageResponse | null>(null);
  const [removing, setRemoving] = useState(false);
  const [removed, setRemoved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setChosenDir(launchDir);
    setResult(null);
    setRemoved(false);
    setError(null);
  }, [target, launchDir]);

  // If launch directory was already configured by user, auto-stage immediately on open
  useEffect(() => {
    if (!target || !launchDirConfigured || result || staging) return;
    let cancelled = false;
    setStaging(true);
    setError(null);
    stageVideoForLaunch({
      channel_id: target.channelId,
      slug: target.slug,
      video_path: target.videoPath,
      thumbnail_path: target.thumbnailPath || null,
      launch_dir: launchDir,
    })
      .then((res) => {
        if (!cancelled) setResult(res);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to stage launch files');
        }
      })
      .finally(() => {
        if (!cancelled) setStaging(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target?.videoPath, launchDirConfigured]);

  if (!target) return null;

  const handleBrowse = async () => {
    if (!window.studioDesktop?.selectFolder) return;
    const res = await window.studioDesktop.selectFolder(chosenDir);
    if (!res.canceled && res.path) {
      setChosenDir(res.path);
    }
  };

  const handleStageNow = async () => {
    if (!chosenDir.trim()) {
      setError('Please choose a Launch directory.');
      return;
    }
    setStaging(true);
    setError(null);
    try {
      const res = await stageVideoForLaunch({
        channel_id: target.channelId,
        slug: target.slug,
        video_path: target.videoPath,
        thumbnail_path: target.thumbnailPath || null,
        launch_dir: chosenDir.trim(),
      });
      onLaunchDirUpdated(res.launch_root);
      setResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to stage launch files');
    } finally {
      setStaging(false);
    }
  };

  const handleRemoveAfterUpload = async () => {
    if (!result) return;
    setRemoving(true);
    setError(null);
    try {
      await cleanupStagedLaunch(result.bundle_dir);
      setRemoved(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove staged files');
    } finally {
      setRemoving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
      <div className="w-full max-w-xl overflow-hidden rounded-2xl border border-studio-border bg-studio-surface shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-studio-border px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-400">
              <Rocket className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-white">Launch Upload Package</h2>
              <p className="font-mono text-[11px] text-studio-muted">
                {target.channelId} / {target.slug} · {target.videoFilename}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-studio-muted hover:bg-studio-panel hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="space-y-4 p-6">
          {/* First-time or manual Launch Directory picker */}
          {!result && !staging && (
            <div className="space-y-3">
              <label className="block text-xs font-semibold text-slate-200">
                Choose Your YouTube Launch Staging Folder
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={chosenDir}
                  onChange={(e) => setChosenDir(e.target.value)}
                  className="flex-1 rounded-lg border border-studio-border bg-studio-bg px-3 py-2 font-mono text-xs text-white focus:border-cyan-500 focus:outline-none"
                />
                {window.studioDesktop?.selectFolder && (
                  <button
                    type="button"
                    onClick={handleBrowse}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-studio-border bg-studio-panel px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800"
                  >
                    <FolderOpen className="h-3.5 w-3.5" />
                    Browse
                  </button>
                )}
              </div>
              <p className="text-[11px] leading-relaxed text-studio-muted">
                This folder will be created automatically and saved as your default upload
                staging directory. Clicking <strong>Create Launch Package</strong> will copy the
                video, generate 1 consolidated <code className="text-slate-300">.txt</code> with
                all titles, description, tags &amp; thumbnail prompts, and include the thumbnail if
                one exists (2 or 3 files total).
              </p>
            </div>
          )}

          {staging && (
            <div className="flex items-center justify-center gap-2.5 py-10 text-xs text-slate-200">
              <Loader2 className="h-5 w-5 animate-spin text-emerald-400" />
              Creating upload-ready Launch package...
            </div>
          )}

          {result && !staging && (
            <>
              <div className="flex items-center justify-between rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3">
                <div className="flex items-center gap-2.5">
                  <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-400" />
                  <div>
                    <div className="text-xs font-semibold text-emerald-200">
                      {removed
                        ? 'Staged Launch Files Removed'
                        : `Ready for YouTube Studio (${result.file_count} files created)`}
                    </div>
                    <div className="mt-0.5 break-all font-mono text-[11px] text-emerald-200/80">
                      {result.bundle_dir}
                    </div>
                  </div>
                </div>
              </div>

              {/* List of 2 or 3 created files */}
              {!removed && (
                <div className="space-y-2">
                  {result.files.map((f) => (
                    <div
                      key={f.path}
                      className="flex items-center justify-between gap-3 rounded-xl border border-studio-border bg-studio-bg/70 px-3.5 py-2.5"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        {f.kind === 'video' ? (
                          <Film className="h-4 w-4 shrink-0 text-cyan-400" />
                        ) : f.kind === 'thumbnail' ? (
                          <ImageIcon className="h-4 w-4 shrink-0 text-purple-400" />
                        ) : (
                          <FileText className="h-4 w-4 shrink-0 text-amber-400" />
                        )}
                        <div className="min-w-0">
                          <div className="truncate font-mono text-xs font-medium text-white">
                            {f.filename}
                          </div>
                          <div className="text-[10px] text-studio-muted">
                            {f.kind === 'video'
                              ? 'Rendered MP4 ready to drag into YouTube Studio'
                              : f.kind === 'thumbnail'
                              ? '1280×720 Thumbnail image included (3-file bundle)'
                              : 'All titles, description, chapters, tags & thumbnail prompts'}
                          </div>
                        </div>
                      </div>
                      <span className="shrink-0 font-mono text-[11px] text-studio-muted">
                        {f.size_bytes > 1024 * 1024
                          ? `${(f.size_bytes / (1024 * 1024)).toFixed(1)} MB`
                          : `${(f.size_bytes / 1024).toFixed(1)} KB`}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {/* Reminder Popup Box */}
              <div className="flex items-start gap-2.5 rounded-xl border border-cyan-500/30 bg-cyan-500/10 p-3.5 text-xs text-cyan-100">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-cyan-400" />
                <div>
                  <div className="font-semibold">Safe to Delete After Upload</div>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-cyan-100/80">
                    These {result.file_count} files are temporary upload copies. Once you finish
                    uploading to YouTube Studio, you can safely remove them using the button below
                    (your original master exports in <code className="text-white">workspace/videos/</code>{' '}
                    stay untouched).
                  </p>
                </div>
              </div>
            </>
          )}

          {error && (
            <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
              {error}
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-studio-border bg-studio-bg/60 px-6 py-3.5">
          <div>
            {result && !removed && (
              <button
                onClick={handleRemoveAfterUpload}
                disabled={removing}
                className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-1.5 text-xs font-semibold text-rose-300 transition hover:bg-rose-500/20 disabled:opacity-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
                {removing ? 'Removing...' : 'Remove Staged Files After Upload'}
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={onClose}
              className="rounded-lg border border-studio-border px-3 py-1.5 text-xs font-medium text-slate-300 hover:bg-studio-panel"
            >
              Close
            </button>

            {!result && !staging && (
              <button
                onClick={handleStageNow}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-4 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
              >
                <Rocket className="h-3.5 w-3.5" />
                Create Launch Package
              </button>
            )}

            {result && !removed && (
              <button
                onClick={() => openFolderInExplorer(result.bundle_dir)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-500 px-4 py-1.5 text-xs font-semibold text-slate-950 hover:bg-cyan-400"
              >
                <FolderOpen className="h-3.5 w-3.5" />
                Open Launch Folder
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
