import React, { useCallback, useEffect, useState } from 'react';
import {
  FolderOpen,
  FolderTree,
  Layers,
  Palette,
  Rocket,
  Sparkles,
} from 'lucide-react';
import {
  cancelJob,
  getChannelDetail,
  getChannels,
  getHealth,
  getJobDetail,
  getJobsWsUrl,
  getSettings,
  listJobs,
  openFolderInExplorer,
  updateSettings,
} from './api';
import { AiChatDrawer } from './components/AiChatDrawer';
import { BrandingRulesTab } from './components/BrandingRulesTab';
import { EpisodesTab } from './components/EpisodesTab';
import { HealthCheckModal } from './components/HealthCheckModal';
import { LaunchModal, type LaunchTarget } from './components/LaunchModal';
import { NewChannelModal } from './components/NewChannelModal';
import { NewEpisodeModal } from './components/NewEpisodeModal';
import { OutputsKitTab } from './components/OutputsKitTab';
import { PipelineRunnerTab } from './components/PipelineRunnerTab';
import { SettingsModal } from './components/SettingsModal';
import { Sidebar } from './components/Sidebar';
import { TerminalDrawer } from './components/TerminalDrawer';
import type {
  ChannelDetail,
  ChannelSummary,
  HealthCheckResponse,
  JobRecord,
} from './types';

type WorkspaceTab = 'episodes' | 'runner' | 'branding' | 'outputs';

export default function App() {
  const [workspaceRoot, setWorkspaceRoot] = useState<string>(
    'c:\\Users\\gerha\\Downloads\\youtube one'
  );
  const [launchDir, setLaunchDir] = useState<string>('');
  const [launchDirConfigured, setLaunchDirConfigured] = useState<boolean>(false);
  const [launchTarget, setLaunchTarget] = useState<LaunchTarget | null>(null);
  const [channels, setChannels] = useState<ChannelSummary[]>([]);
  const [selectedChannelId, setSelectedChannelId] = useState<string | null>(null);
  const [channelDetail, setChannelDetail] = useState<ChannelDetail | null>(null);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('episodes');
  const [selectedSlug, setSelectedSlug] = useState<string | null>(null);

  const [loadingChannels, setLoadingChannels] = useState(true);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [health, setHealth] = useState<HealthCheckResponse | null>(null);
  const [loadingHealth, setLoadingHealth] = useState(false);
  const [healthModalOpen, setHealthModalOpen] = useState(false);
  const [settingsModalOpen, setSettingsModalOpen] = useState(false);
  const [newEpisodeModalOpen, setNewEpisodeModalOpen] = useState(false);
  const [newChannelModalOpen, setNewChannelModalOpen] = useState(false);

  // Milestone 3: Floating AI Chat Drawer state
  const [chatOpen, setChatOpen] = useState(false);
  const [chatFailedJobId, setChatFailedJobId] = useState<string | null>(null);
  const [chatPrefill, setChatPrefill] = useState<string | null>(null);

  // Milestone 2: Jobs, Live Logs & File Watcher state
  const [jobs, setJobs] = useState<JobRecord[]>([]);
  const [activeJobId, setActiveJobId] = useState<string | null>(null);
  const [jobLogs, setJobLogs] = useState<Record<string, string[]>>({});
  const [terminalOpen, setTerminalOpen] = useState(false);
  const [fsTick, setFsTick] = useState(0);

  const runHealth = useCallback(async (openIfIssues = false) => {
    setLoadingHealth(true);
    try {
      const data = await getHealth();
      setHealth(data);
      if (openIfIssues && !data.ok) {
        setHealthModalOpen(true);
      }
    } catch (err) {
      console.error('Health check failed:', err);
    } finally {
      setLoadingHealth(false);
    }
  }, []);

  const loadChannels = useCallback(async () => {
    setLoadingChannels(true);
    setError(null);
    try {
      const res = await getChannels();
      setWorkspaceRoot(res.workspace_root);
      setChannels(res.channels);
      setSelectedChannelId((prev) => {
        if (prev && res.channels.some((c) => c.id === prev)) return prev;
        return res.channels[0]?.id ?? null;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to connect to studio API');
    } finally {
      setLoadingChannels(false);
    }
  }, []);

  const loadChannelDetail = useCallback(async (channelId: string) => {
    setLoadingDetail(true);
    try {
      const detail = await getChannelDetail(channelId);
      setChannelDetail(detail);
      setSelectedSlug((prev) => {
        if (prev && detail.episodes.some((e) => e.slug === prev)) return prev;
        return detail.episodes[0]?.slug ?? null;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load channel');
    } finally {
      setLoadingDetail(false);
    }
  }, []);

  const loadJobs = useCallback(async () => {
    try {
      const res = await listJobs();
      setJobs(res.jobs);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    loadChannels();
    runHealth(true);
    loadJobs();
    getSettings()
      .then((s) => {
        if (s.workspace_root) setWorkspaceRoot(s.workspace_root);
        if (s.launch_dir) setLaunchDir(s.launch_dir);
        setLaunchDirConfigured(Boolean(s.launch_dir_configured));
        if (!s.launch_dir_configured) {
          setSettingsModalOpen(true);
        }
      })
      .catch(() => {});
  }, [loadChannels, runHealth, loadJobs]);

  useEffect(() => {
    if (selectedChannelId) {
      loadChannelDetail(selectedChannelId);
    } else {
      setChannelDetail(null);
    }
  }, [selectedChannelId, loadChannelDetail]);

  // WebSocket live connection for job logs, job updates, and file watcher events
  useEffect(() => {
    let ws: WebSocket | null = null;
    let reconnectTimer: number | null = null;
    let closed = false;

    const connect = () => {
      if (closed) return;
      ws = new WebSocket(getJobsWsUrl());
      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(evt.data);
          if (msg.type === 'job_update' && msg.job) {
            const updated: JobRecord = msg.job;
            setJobs((prev) => {
              const exists = prev.some((j) => j.id === updated.id);
              if (exists) {
                return prev.map((j) => (j.id === updated.id ? updated : j));
              }
              return [updated, ...prev];
            });
            if (updated.status === 'complete' || updated.status === 'error') {
              setFsTick((t) => t + 1);
            }
          } else if (msg.type === 'job_log' && msg.job_id) {
            setJobLogs((prev) => {
              const current = prev[msg.job_id] || [];
              const next = [...current, String(msg.line)];
              return { ...prev, [msg.job_id]: next.slice(-1500) };
            });
          } else if (msg.type === 'fs_event') {
            setFsTick((t) => t + 1);
          }
        } catch {
          // ignore malformed event
        }
      };
      ws.onclose = () => {
        if (!closed) {
          reconnectTimer = window.setTimeout(connect, 2000);
        }
      };
    };

    connect();
    return () => {
      closed = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      ws?.close();
    };
  }, []);

  // Re-fetch active channel detail on watcher fsTick
  useEffect(() => {
    if (fsTick > 0 && selectedChannelId) {
      loadChannelDetail(selectedChannelId);
    }
  }, [fsTick, selectedChannelId, loadChannelDetail]);

  // Fetch historical logs when selecting a job in the terminal drawer
  const handleSelectJob = async (jobId: string) => {
    setActiveJobId(jobId);
    if (!jobLogs[jobId]) {
      try {
        const detail = await getJobDetail(jobId);
        if (detail.logs) {
          setJobLogs((prev) => ({ ...prev, [jobId]: detail.logs || [] }));
        }
      } catch {
        // ignore
      }
    }
  };

  const handleJobStarted = (job: JobRecord) => {
    setJobs((prev) => [job, ...prev.filter((j) => j.id !== job.id)]);
    setActiveJobId(job.id);
    setTerminalOpen(true);
  };

  const handleCancelJob = async (jobId: string) => {
    try {
      await cancelJob(jobId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to cancel job');
    }
  };

  const handleSaveSettings = async (updates: {
    workspace_root: string;
    launch_dir: string;
  }) => {
    const saved = await updateSettings(updates);
    setWorkspaceRoot(saved.workspace_root);
    setLaunchDir(saved.launch_dir);
    setLaunchDirConfigured(Boolean(saved.launch_dir_configured));
    await loadChannels();
    await runHealth(false);
  };

  const activeJobLogs = activeJobId
    ? jobLogs[activeJobId] || []
    : jobs[0]
    ? jobLogs[jobs[0].id] || []
    : [];

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-studio-bg text-slate-100">
      {/* Left Sidebar: Channels Panel */}
      <Sidebar
        channels={channels}
        selectedChannelId={selectedChannelId}
        onSelectChannel={(id) => {
          setSelectedChannelId(id);
          setSelectedSlug(null);
        }}
        health={health}
        onOpenHealth={() => setHealthModalOpen(true)}
        onOpenSettings={() => setSettingsModalOpen(true)}
        onOpenNewChannel={() => setNewChannelModalOpen(true)}
        onRefresh={() => {
          loadChannels();
          if (selectedChannelId) loadChannelDetail(selectedChannelId);
        }}
        loading={loadingChannels || loadingDetail}
      />

      {/* Main Workspace + Bottom Terminal Drawer */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Top Channel Header + Tabs */}
        <header className="shrink-0 border-b border-studio-border bg-studio-surface/90 px-6 pt-4">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-3">
            <div className="flex items-center gap-3">
              {channelDetail && (
                <span
                  className="h-4 w-4 rounded-full ring-2 ring-white/15"
                  style={{ backgroundColor: channelDetail.accent_color }}
                />
              )}
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-lg font-semibold tracking-tight text-white">
                    {channelDetail?.name || 'Select a Channel'}
                  </h2>
                  {channelDetail?.handle && (
                    <span className="rounded-md bg-studio-panel px-2 py-0.5 font-mono text-xs text-slate-300">
                      {channelDetail.handle}
                    </span>
                  )}
                </div>
                <p className="text-xs text-studio-muted">
                  {channelDetail?.niche || workspaceRoot}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {channelDetail && (
                <button
                  onClick={() => openFolderInExplorer(channelDetail.channel_dir)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-studio-border bg-studio-panel px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:bg-slate-800"
                >
                  <FolderOpen className="h-3.5 w-3.5" />
                  Open Channel Folder
                </button>
              )}
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1.5 text-[11px] font-medium text-emerald-300">
                <Sparkles className="h-3.5 w-3.5" />
                Studio v1.0 · All Phases Ready
              </span>
            </div>
          </div>

          {/* Navigation Tabs */}
          <div className="flex gap-1">
            {(
              [
                ['episodes', 'Episodes', Layers],
                ['runner', 'Pipeline Runner', Rocket],
                ['branding', 'Branding & Rules', Palette],
                ['outputs', 'Channel Explorer', FolderTree],
              ] as const
            ).map(([tabId, label, Icon]) => {
              const active = activeTab === tabId;
              return (
                <button
                  key={tabId}
                  onClick={() => setActiveTab(tabId)}
                  className={`inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-xs font-semibold transition ${
                    active
                      ? 'border-cyan-400 text-white'
                      : 'border-transparent text-studio-muted hover:text-slate-200'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  {label}
                </button>
              );
            })}
          </div>
        </header>

        {/* Scrollable Tab Content */}
        <main className="flex-1 overflow-y-auto p-6">
          {error && (
            <div className="mb-4 rounded-xl border border-rose-500/40 bg-rose-500/10 p-4 text-xs text-rose-200">
              {error}
            </div>
          )}

          {channelDetail ? (
            <>
              {activeTab === 'episodes' && (
                <EpisodesTab
                  channel={channelDetail}
                  onInspectOutputs={(slug) => {
                    setSelectedSlug(slug);
                    setActiveTab('outputs');
                  }}
                  onOpenRunner={(slug) => {
                    setSelectedSlug(slug);
                    setActiveTab('runner');
                  }}
                  onOpenNewEpisode={() => setNewEpisodeModalOpen(true)}
                />
              )}
              {activeTab === 'runner' && (
                <PipelineRunnerTab
                  channel={channelDetail}
                  selectedSlug={selectedSlug}
                  onSelectSlug={setSelectedSlug}
                  jobs={jobs}
                  fsTick={fsTick}
                  onJobStarted={handleJobStarted}
                />
              )}
              {activeTab === 'branding' && (
                <BrandingRulesTab
                  channel={channelDetail}
                  onChannelUpdated={async () => {
                    await loadChannelDetail(channelDetail.id);
                    await loadChannels();
                  }}
                />
              )}
              {activeTab === 'outputs' && (
                <OutputsKitTab
                  channel={channelDetail}
                  selectedSlug={selectedSlug}
                  onSelectSlug={setSelectedSlug}
                  fsTick={fsTick}
                  onLaunchVideo={(target) => setLaunchTarget(target)}
                />
              )}
            </>
          ) : (
            !loadingChannels && (
              <div className="py-16 text-center text-sm text-studio-muted">
                Select a channel from the sidebar to inspect its pipeline, branding, and outputs.
              </div>
            )
          )}
        </main>

        {/* Collapsible Live Terminal Drawer */}
        <TerminalDrawer
          open={terminalOpen}
          onToggleOpen={() => setTerminalOpen((o) => !o)}
          jobs={jobs}
          activeJobId={activeJobId}
          onSelectJob={handleSelectJob}
          activeLogs={activeJobLogs}
          onCancelJob={handleCancelJob}
          onExplainError={(job) => {
            setChatFailedJobId(job.id);
            setChatPrefill(
              `Explain why stage "${job.label}" failed (exit code ${job.exit_code}) based on the attached stderr/stdout log tail, and propose a concrete fix.`
            );
            setChatOpen(true);
          }}
        />
      </div>

      {/* Floating AI Chat Bubble & Slide-Over Drawer (Milestone 3) */}
      <AiChatDrawer
        open={chatOpen}
        onToggleOpen={() => setChatOpen((o) => !o)}
        channelId={selectedChannelId}
        slug={selectedSlug}
        failedJobId={chatFailedJobId}
        prefillPrompt={chatPrefill}
        onClearPrefill={() => setChatPrefill(null)}
        onFilesEdited={async () => {
          await loadChannels();
          if (selectedChannelId) await loadChannelDetail(selectedChannelId);
        }}
      />

      {/* Modals */}
      <HealthCheckModal
        open={healthModalOpen}
        health={health}
        loading={loadingHealth}
        onClose={() => setHealthModalOpen(false)}
        onRerun={() => runHealth(false)}
      />

      <SettingsModal
        open={settingsModalOpen}
        currentRoot={workspaceRoot}
        currentLaunchDir={launchDir}
        onClose={() => setSettingsModalOpen(false)}
        onSave={handleSaveSettings}
      />

      <LaunchModal
        target={launchTarget}
        launchDir={launchDir}
        launchDirConfigured={launchDirConfigured}
        onClose={() => setLaunchTarget(null)}
        onLaunchDirUpdated={(newDir) => {
          setLaunchDir(newDir);
          setLaunchDirConfigured(true);
        }}
      />

      {channelDetail && (
        <NewEpisodeModal
          open={newEpisodeModalOpen}
          channel={channelDetail}
          onClose={() => setNewEpisodeModalOpen(false)}
          onEpisodeInitialized={(job, slug) => {
            handleJobStarted(job);
            setSelectedSlug(slug);
            setActiveTab('runner');
          }}
        />
      )}

      <NewChannelModal
        open={newChannelModalOpen}
        onClose={() => setNewChannelModalOpen(false)}
        onChannelCreated={async (newChannelId) => {
          await loadChannels();
          setSelectedChannelId(newChannelId);
          setActiveTab('branding');
        }}
        onOpenAiPrompt={(prompt) => {
          setChatPrefill(prompt);
          setChatOpen(true);
        }}
      />
    </div>
  );
}
