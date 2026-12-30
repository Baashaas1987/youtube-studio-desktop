export interface HealthCheckItem {
  id: string;
  name: string;
  status: 'ok' | 'warn' | 'error';
  version: string;
  detail: string;
}

export interface HealthCheckResponse {
  ok: boolean;
  workspace_root: string;
  checks: HealthCheckItem[];
}

export interface PaletteSwatch {
  name: string;
  hex: string;
}

export interface StageStatus {
  key: string;
  label: string;
  status: string;
  completed: boolean;
}

export interface EpisodeSummary {
  slug: string;
  title: string;
  pillar?: number | string | null;
  pillar_name: string;
  tier: string;
  episode_type: string;
  agent: string;
  publish_day: string;
  updated_at: string;
  stages: StageStatus[];
  completed_stages: number;
  total_stages: number;
  progress_pct: number;
  has_timing_manifest: boolean;
  has_master_mix: boolean;
  has_video: boolean;
  has_short: boolean;
  episode_dir: string;
  export_dir: string | null;
}

export interface ChannelSummary {
  id: string;
  name: string;
  handle: string;
  niche: string;
  visual_style: string;
  accent_color: string;
  palette: PaletteSwatch[];
  voice_engine: string;
  kokoro_voice: string | null;
  is_kokoro_locked: boolean;
  sponsors_enabled: boolean;
  affiliates_enabled: boolean;
  requires_altered_content_disclosure: boolean;
  avatar_placement: string;
  episode_count: number;
  active_episode_count: number;
  completed_episode_count: number;
  channel_dir: string;
}

export interface VoiceRefInfo {
  exists: boolean;
  path: string;
  filename: string;
  size_bytes: number;
  duration_seconds: number | null;
  sample_rate: number | null;
  channels: number | null;
}

export interface AvatarRefInfo {
  exists: boolean;
  path: string;
  filename: string;
  size_bytes: number;
  width: number | null;
  height: number | null;
  aspect_ratio: number | null;
}

export interface RuleOrPersonaFile {
  name: string;
  path: string;
  ext: string;
  content: string;
}

export interface ChannelDetail extends ChannelSummary {
  art_direction: string;
  voice_delivery: string;
  cadence: Record<string, unknown>;
  packaging: {
    requires_altered_content_disclosure: boolean;
    description_boilerplate: string;
    hashtags: string[];
    playlist_links: string[];
  };
  assets: {
    assets_dir: string;
    voice_ref: VoiceRefInfo | null;
    avatar_ref: AvatarRefInfo | null;
  };
  config_raw: string;
  config_path: string;
  rules: RuleOrPersonaFile[];
  personas: RuleOrPersonaFile[];
  episodes: EpisodeSummary[];
}

export interface MediaFileItem {
  filename: string;
  path: string;
  size_bytes: number;
  source?: string;
}

export interface ThumbnailItem {
  filename: string;
  path: string;
  size_bytes: number;
  width: number | null;
  height: number | null;
  is_1280x720: boolean;
}

export interface ChapterItem {
  timestamp: string;
  start_seconds: number;
  label: string;
}

export interface QaCheckItem {
  id: string;
  label: string;
  status: 'pass' | 'warn' | 'fail' | 'info';
  detail: string;
}

export interface StillItem {
  filename: string;
  path: string;
  size_bytes: number;
}

export interface EpisodeGatesResponse {
  channel_id: string;
  slug: string;
  is_kokoro_locked: boolean;
  voice_engine: string;
  kokoro_voice: string | null;
  cli: {
    audio_mix_command: string;
    init_flag: string | null;
    has_kit: boolean;
    has_kaggle_avatar_script: boolean;
  };
  artifacts: {
    has_script: boolean;
    has_narration_manifest: boolean;
    scene_wav_count: number;
    has_timing_manifest: boolean;
    has_master_mix: boolean;
    has_render_mjs: boolean;
    stills: StillItem[];
    chapter_segment_count: number;
    chapter_segments: string[];
    has_avatar_clip: boolean;
    avatar_clip_path: string | null;
    has_short_dir: boolean;
    has_short_render_mjs: boolean;
  };
  gates: {
    humanizer_passed: boolean;
    humanizer_last_exit: number | null;
    audio_first_unlocked: boolean;
    stills_approved: boolean;
    full_render_unlocked: boolean;
    voiceover_unlocked: boolean;
    export_unlocked: boolean;
    avatar_enabled: boolean;
    avatar_unlocked: boolean;
  };
}

export interface JobRecord {
  id: string;
  channel_id: string;
  slug: string | null;
  stage: string;
  label: string;
  command: string;
  cwd: string;
  is_video_render: boolean;
  is_kaggle: boolean;
  status: 'queued' | 'running' | 'complete' | 'error' | 'canceled';
  exit_code: number | null;
  created_at: number;
  started_at: number | null;
  finished_at: number | null;
  log_count: number;
  logs?: string[];
}

export interface SaturationResult {
  exit_code: number;
  saturated: boolean;
  clear: boolean;
  output: string;
}

export interface AiProviderInfo {
  id: string;
  name: string;
  available: boolean;
  mode: string;
  detail: string;
  models?: string[];
}

export interface ContextBadgeItem {
  type: 'global' | 'channel' | 'rules' | 'episode' | 'error_log';
  label: string;
}

export interface StudioContextResponse {
  channel_id: string | null;
  slug: string | null;
  attached: ContextBadgeItem[];
  context_text: string;
}

export interface ProposedEdit {
  id: string;
  relative_path: string;
  abs_path: string;
  exists: boolean;
  diff: string;
  proposed_content: string;
  applied?: boolean;
  dismissed?: boolean;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  provider?: string;
  mode?: string;
  proposed_edits?: ProposedEdit[];
}

export interface AppSettings {
  workspace_root: string;
  launch_dir: string;
  launch_dir_configured: boolean;
}

export interface StagedLaunchFile {
  kind: 'video' | 'launch_details' | 'thumbnail';
  filename: string;
  path: string;
  size_bytes: number;
}

export interface LaunchStageResponse {
  ok: boolean;
  bundle_dir: string;
  launch_root: string;
  file_count: number;
  has_thumbnail: boolean;
  files: StagedLaunchFile[];
}

export interface EpisodeOutputs {
  channel_id: string;
  slug: string;
  export_dir: string;
  episode_dir: string | null;
  long_videos: MediaFileItem[];
  short_videos: MediaFileItem[];
  thumbnails: ThumbnailItem[];
  titles: string[];
  titles_raw: string;
  description: string;
  tags: string;
  pinned_comment: string;
  subtitles_srt: string;
  subtitles_summary: {
    cue_count: number;
    end_seconds: number | null;
  };
  video_probe: Record<string, unknown> | null;
  chapters: ChapterItem[];
  requires_altered_content_disclosure: boolean;
  qa_checks: QaCheckItem[];
}

export type ExplorerCategory = 'videos' | 'youtube_kit' | 'pipeline';
export type ExplorerFileType =
  | 'folder'
  | 'video'
  | 'image'
  | 'audio'
  | 'text'
  | 'code'
  | 'json'
  | 'other';

export interface ExplorerNode {
  id: string;
  name: string;
  kind: 'folder' | 'file';
  category: ExplorerCategory;
  path: string;
  rel_path: string;
  size_bytes: number | null;
  modified_at: number | null;
  ext: string;
  file_type: ExplorerFileType;
  slug: string | null;
  item_count?: number;
  children?: ExplorerNode[];
}

export interface ChannelExplorerResponse {
  channel_id: string;
  channel_dir: string;
  videos_dir: string;
  roots: ExplorerNode[];
}

export interface TextFilePreviewResponse {
  path: string;
  filename: string;
  size_bytes: number;
  truncated: boolean;
  content: string;
}

declare global {
  interface Window {
    studioDesktop?: {
      isElectron: boolean;
      openFolder: (targetPath: string) => Promise<{ ok: boolean; error?: string }>;
      selectFolder: (defaultPath?: string) => Promise<{ canceled: boolean; path: string | null }>;
    };
  }
}
