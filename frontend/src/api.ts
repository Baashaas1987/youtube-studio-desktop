import type {
  AiProviderInfo,
  AppSettings,
  ChannelDetail,
  ChannelExplorerResponse,
  ChannelSummary,
  EpisodeGatesResponse,
  EpisodeOutputs,
  HealthCheckResponse,
  JobRecord,
  LaunchStageResponse,
  ProposedEdit,
  SaturationResult,
  StudioContextResponse,
  TextFilePreviewResponse,
} from './types';

const API_BASE =
  window.location.protocol === 'file:' ? 'http://127.0.0.1:8765' : '';

export function getJobsWsUrl(): string {
  if (window.location.protocol === 'file:') {
    return 'ws://127.0.0.1:8765/ws/jobs';
  }
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}/ws/jobs`;
}

async function fetchJson<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, init);
  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    try {
      const data = await res.json();
      if (data?.detail) msg = String(data.detail);
    } catch {
      // ignore
    }
    throw new Error(msg);
  }
  return res.json() as Promise<T>;
}

export function mediaUrl(absPath: string, cacheBust?: number): string {
  const qs = new URLSearchParams({ path: absPath });
  if (cacheBust) qs.set('v', String(cacheBust));
  return `${API_BASE}/api/media?${qs.toString()}`;
}

export async function getHealth(): Promise<HealthCheckResponse> {
  return fetchJson<HealthCheckResponse>('/api/health');
}

export async function getChannels(): Promise<{
  workspace_root: string;
  channels: ChannelSummary[];
}> {
  return fetchJson('/api/channels');
}

export async function getChannelDetail(channelId: string): Promise<ChannelDetail> {
  return fetchJson<ChannelDetail>(`/api/channels/${encodeURIComponent(channelId)}`);
}

export async function getChannelExplorer(
  channelId: string
): Promise<ChannelExplorerResponse> {
  return fetchJson<ChannelExplorerResponse>(
    `/api/channels/${encodeURIComponent(channelId)}/explorer`
  );
}

export async function getTextFilePreview(
  absPath: string
): Promise<TextFilePreviewResponse> {
  const qs = new URLSearchParams({ path: absPath });
  return fetchJson<TextFilePreviewResponse>(`/api/files/text?${qs.toString()}`);
}

export async function getEpisodeOutputs(
  channelId: string,
  slug: string
): Promise<EpisodeOutputs> {
  return fetchJson<EpisodeOutputs>(
    `/api/channels/${encodeURIComponent(channelId)}/episodes/${encodeURIComponent(slug)}/outputs`
  );
}

export async function getSettings(): Promise<AppSettings> {
  return fetchJson<AppSettings>('/api/settings');
}

export async function updateSettings(updates: {
  workspace_root?: string;
  launch_dir?: string;
}): Promise<AppSettings> {
  return fetchJson<AppSettings>('/api/settings', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(updates),
  });
}

export async function stageVideoForLaunch(payload: {
  channel_id: string;
  slug: string;
  video_path: string;
  thumbnail_path?: string | null;
  launch_dir?: string | null;
}): Promise<LaunchStageResponse> {
  return fetchJson<LaunchStageResponse>('/api/launch/stage', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export async function cleanupStagedLaunch(
  bundleDir: string
): Promise<{ ok: boolean; removed: boolean }> {
  return fetchJson('/api/launch/cleanup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ bundle_dir: bundleDir }),
  });
}

export async function updateAvatarPlacement(
  channelId: string,
  placement: string
): Promise<{ channel_id: string; placement: string }> {
  return fetchJson(`/api/channels/${encodeURIComponent(channelId)}/avatar-placement`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ placement }),
  });
}

export async function uploadVoiceRef(channelId: string, file: File): Promise<unknown> {
  const form = new FormData();
  form.append('file', file);
  return fetchJson(`/api/channels/${encodeURIComponent(channelId)}/assets/voice`, {
    method: 'POST',
    body: form,
  });
}

export async function uploadAvatarRef(channelId: string, file: File): Promise<unknown> {
  const form = new FormData();
  form.append('file', file);
  return fetchJson(`/api/channels/${encodeURIComponent(channelId)}/assets/avatar`, {
    method: 'POST',
    body: form,
  });
}

export async function openFolderInExplorer(targetPath: string): Promise<void> {
  if (window.studioDesktop?.openFolder) {
    const res = await window.studioDesktop.openFolder(targetPath);
    if (!res.ok) throw new Error(res.error || 'Failed to open folder');
    return;
  }
  await fetchJson('/api/system/open-folder', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ path: targetPath }),
  });
}

// ---- Milestone 2: Gates, Saturation & Job Runner ----

export async function getEpisodeGates(
  channelId: string,
  slug: string
): Promise<EpisodeGatesResponse> {
  return fetchJson<EpisodeGatesResponse>(
    `/api/channels/${encodeURIComponent(channelId)}/episodes/${encodeURIComponent(slug)}/gates`
  );
}

export async function approveEpisodeStills(
  channelId: string,
  slug: string
): Promise<EpisodeGatesResponse> {
  return fetchJson<EpisodeGatesResponse>(
    `/api/channels/${encodeURIComponent(channelId)}/episodes/${encodeURIComponent(slug)}/stills/approve`,
    { method: 'POST' }
  );
}

export async function toggleEpisodeAvatar(
  channelId: string,
  slug: string,
  enabled: boolean
): Promise<EpisodeGatesResponse> {
  return fetchJson<EpisodeGatesResponse>(
    `/api/channels/${encodeURIComponent(channelId)}/episodes/${encodeURIComponent(slug)}/avatar/toggle`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled }),
    }
  );
}

export async function runSaturationCheck(
  channelId: string,
  topic: string
): Promise<SaturationResult> {
  return fetchJson<SaturationResult>(
    `/api/channels/${encodeURIComponent(channelId)}/saturation`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ topic }),
    }
  );
}

export async function listJobs(): Promise<{ jobs: JobRecord[] }> {
  return fetchJson('/api/jobs');
}

export async function getJobDetail(jobId: string): Promise<JobRecord> {
  return fetchJson<JobRecord>(`/api/jobs/${encodeURIComponent(jobId)}`);
}

export async function cancelJob(jobId: string): Promise<{ ok: boolean; job: JobRecord }> {
  return fetchJson(`/api/jobs/${encodeURIComponent(jobId)}/cancel`, {
    method: 'POST',
  });
}

export interface RunStageParams {
  channel_id: string;
  stage: string;
  slug?: string;
  topic?: string;
  pillar?: number;
  agent?: string;
  yt_subcommand?: string;
  short_title?: string;
  workers?: number;
}

export async function runPipelineStage(
  params: RunStageParams
): Promise<{ ok: boolean; job: JobRecord }> {
  return fetchJson('/api/jobs/run', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
}

// ---- Milestone 3: AI Subscription Bridge, Safe Edits & Channel Scaffolder ----

export async function getAiProviders(): Promise<{ providers: AiProviderInfo[] }> {
  return fetchJson('/api/ai/providers');
}

export async function getAiContext(
  channelId: string | null,
  slug: string | null,
  failedJobId?: string | null
): Promise<StudioContextResponse> {
  const qs = new URLSearchParams();
  if (channelId) qs.set('channel_id', channelId);
  if (slug) qs.set('slug', slug);
  if (failedJobId) qs.set('failed_job_id', failedJobId);
  return fetchJson<StudioContextResponse>(`/api/ai/context?${qs.toString()}`);
}

export async function sendAiChat(payload: {
  provider: string;
  model?: string | null;
  message: string;
  history: { role: string; content: string }[];
  channel_id: string | null;
  slug: string | null;
  failed_job_id?: string | null;
}): Promise<{
  reply: string;
  provider: string;
  mode: string;
  context: { type: string; label: string }[];
  proposed_edits: ProposedEdit[];
}> {
  return fetchJson('/api/ai/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export async function applySafeEdit(
  relativePath: string,
  content: string
): Promise<{ ok: boolean; relative_path: string; abs_path: string }> {
  return fetchJson('/api/ai/edits/apply', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ relative_path: relativePath, content }),
  });
}

export async function scaffoldNewChannel(payload: {
  slug: string;
  name: string;
  niche: string;
  handle: string;
  visual_style: string;
  accent_hex: string;
  voice_engine: string;
}): Promise<{ ok: boolean; channel_id: string; channel_dir: string }> {
  return fetchJson('/api/channels/scaffold', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}
