import React, { useEffect, useState } from 'react';
import { FolderOpen, X } from 'lucide-react';

interface SettingsModalProps {
  open: boolean;
  currentRoot: string;
  currentLaunchDir: string;
  onClose: () => void;
  onSave: (updates: { workspace_root: string; launch_dir: string }) => Promise<void>;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  currentRoot,
  currentLaunchDir,
  onClose,
  onSave,
}) => {
  const [wsValue, setWsValue] = useState(currentRoot);
  const [launchValue, setLaunchValue] = useState(currentLaunchDir);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setWsValue(currentRoot);
    setLaunchValue(currentLaunchDir);
    setError(null);
  }, [currentRoot, currentLaunchDir, open]);

  if (!open) return null;

  const handleBrowse = async (target: 'workspace' | 'launch') => {
    if (!window.studioDesktop?.selectFolder) return;
    const res = await window.studioDesktop.selectFolder(
      target === 'workspace' ? wsValue : launchValue
    );
    if (!res.canceled && res.path) {
      if (target === 'workspace') setWsValue(res.path);
      else setLaunchValue(res.path);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await onSave({
        workspace_root: wsValue.trim(),
        launch_dir: launchValue.trim(),
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save settings');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-xl overflow-hidden rounded-2xl border border-studio-border bg-studio-surface shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-studio-border px-5 py-4">
          <h2 className="text-sm font-semibold text-white">
            Studio Workspace &amp; Launch Directory Settings
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-studio-muted hover:bg-studio-panel hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-5">
          {/* Workspace Root */}
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-300">
              Studio Workspace Root Directory
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={wsValue}
                onChange={(e) => setWsValue(e.target.value)}
                className="flex-1 rounded-lg border border-studio-border bg-studio-bg px-3 py-2 font-mono text-xs text-white focus:border-cyan-500 focus:outline-none"
                placeholder="c:\Users\gerha\Downloads\youtube one"
              />
              {window.studioDesktop?.selectFolder && (
                <button
                  type="button"
                  onClick={() => handleBrowse('workspace')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-studio-border bg-studio-panel px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800"
                >
                  <FolderOpen className="h-3.5 w-3.5" />
                  Browse
                </button>
              )}
            </div>
            <p className="mt-1 text-[11px] text-studio-muted">
              Contains <code className="text-slate-300">pipelines/</code> and{' '}
              <code className="text-slate-300">videos/</code>.
            </p>
          </div>

          {/* Launch Staging Directory */}
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-300">
              YouTube Launch Staging Directory (Created Automatically)
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={launchValue}
                onChange={(e) => setLaunchValue(e.target.value)}
                className="flex-1 rounded-lg border border-studio-border bg-studio-bg px-3 py-2 font-mono text-xs text-white focus:border-cyan-500 focus:outline-none"
                placeholder="C:\Users\gerha\Downloads\YouTube Launch Ready"
              />
              {window.studioDesktop?.selectFolder && (
                <button
                  type="button"
                  onClick={() => handleBrowse('launch')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-studio-border bg-studio-panel px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800"
                >
                  <FolderOpen className="h-3.5 w-3.5" />
                  Browse
                </button>
              )}
            </div>
            <p className="mt-1 text-[11px] text-studio-muted">
              Clicking <strong>Launch</strong> next to any rendered video copies the video, a
              single consolidated <code className="text-slate-300">_launch_details.txt</code>{' '}
              (titles, description, tags, thumbnail prompts), and the thumbnail (if present) here
              for fast YouTube Studio upload.
            </p>
          </div>

          {error && (
            <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
              {error}
            </div>
          )}
        </div>

        <div className="flex justify-end gap-2 border-t border-studio-border bg-studio-bg/60 px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-studio-border px-3 py-1.5 text-xs font-medium text-slate-300 hover:bg-studio-panel"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="rounded-lg bg-cyan-500 px-4 py-1.5 text-xs font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-50"
          >
            {saving ? 'Saving...' : 'Save & Create Folder'}
          </button>
        </div>
      </form>
    </div>
  );
};
