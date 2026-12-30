import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowUp,
  ChevronDown,
  ChevronRight,
  Copy,
  Cpu,
  File,
  FileAudio,
  FileCode,
  FileJson,
  FileText,
  Film,
  Folder,
  FolderOpen,
  HardDrive,
  Image as ImageIcon,
  LayoutGrid,
  List,
  Package,
  RefreshCw,
  Rocket,
  Search,
  X,
} from 'lucide-react';
import {
  getChannelExplorer,
  getTextFilePreview,
  mediaUrl,
  openFolderInExplorer,
} from '../api';
import type {
  ChannelDetail,
  ChannelExplorerResponse,
  ExplorerCategory,
  ExplorerNode,
  TextFilePreviewResponse,
} from '../types';
import type { LaunchTarget } from './LaunchModal';

interface OutputsKitTabProps {
  channel: ChannelDetail;
  selectedSlug: string | null;
  onSelectSlug: (slug: string) => void;
  fsTick?: number;
  onLaunchVideo: (target: LaunchTarget) => void;
}

function formatBytes(bytes: number | null | undefined): string {
  if (bytes == null) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function formatDate(ts: number | null | undefined): string {
  if (!ts) return '—';
  try {
    return new Date(ts * 1000).toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '—';
  }
}

function categoryMeta(category: ExplorerCategory): {
  label: string;
  subtitle: string;
  accentClass: string;
  badgeClass: string;
} {
  switch (category) {
    case 'videos':
      return {
        label: 'Videos',
        subtitle: 'Exported 16:9 masters, 9:16 shorts & renders',
        accentClass: 'text-cyan-400',
        badgeClass: 'bg-cyan-500/15 text-cyan-300 ring-cyan-500/30',
      };
    case 'youtube_kit':
      return {
        label: 'YouTube Kit',
        subtitle: 'Titles, descriptions, tags, SRTs & thumbnails',
        accentClass: 'text-amber-400',
        badgeClass: 'bg-amber-500/15 text-amber-300 ring-amber-500/30',
      };
    case 'pipeline':
      return {
        label: 'Pipeline',
        subtitle: 'Channel config, scripts, assets & episode stages',
        accentClass: 'text-purple-400',
        badgeClass: 'bg-purple-500/15 text-purple-300 ring-purple-500/30',
      };
  }
}

function NodeIcon({
  node,
  open = false,
  className = 'h-4 w-4',
}: {
  node: ExplorerNode;
  open?: boolean;
  className?: string;
}) {
  if (node.kind === 'folder') {
    if (node.id === 'root:videos') return <Film className={`${className} text-cyan-400`} />;
    if (node.id === 'root:youtube_kit') return <Package className={`${className} text-amber-400`} />;
    if (node.id === 'root:pipeline') return <Cpu className={`${className} text-purple-400`} />;
    const color = categoryMeta(node.category).accentClass;
    return open ? (
      <FolderOpen className={`${className} ${color}`} />
    ) : (
      <Folder className={`${className} ${color}`} />
    );
  }
  switch (node.file_type) {
    case 'video':
      return <Film className={`${className} text-cyan-400`} />;
    case 'image':
      return <ImageIcon className={`${className} text-emerald-400`} />;
    case 'audio':
      return <FileAudio className={`${className} text-pink-400`} />;
    case 'json':
      return <FileJson className={`${className} text-amber-300`} />;
    case 'code':
      return <FileCode className={`${className} text-indigo-300`} />;
    case 'text':
      return <FileText className={`${className} text-slate-300`} />;
    default:
      return <File className={`${className} text-slate-400`} />;
  }
}

function getParentDir(absPath: string): string {
  const idx = Math.max(absPath.lastIndexOf('\\'), absPath.lastIndexOf('/'));
  return idx > 0 ? absPath.slice(0, idx) : absPath;
}

function buildIndex(roots: ExplorerNode[]): {
  byId: Map<string, ExplorerNode>;
  parentById: Map<string, string | null>;
  allNodes: ExplorerNode[];
} {
  const byId = new Map<string, ExplorerNode>();
  const parentById = new Map<string, string | null>();
  const allNodes: ExplorerNode[] = [];

  const walk = (nodes: ExplorerNode[], parentId: string | null) => {
    for (const node of nodes) {
      byId.set(node.id, node);
      parentById.set(node.id, parentId);
      allNodes.push(node);
      if (node.children && node.children.length > 0) {
        walk(node.children, node.id);
      }
    }
  };
  walk(roots, null);
  return { byId, parentById, allNodes };
}

function findSiblingThumbnail(
  node: ExplorerNode,
  roots: ExplorerNode[]
): string | null {
  if (!node.slug) return null;
  const kitRoot = roots.find((r) => r.id === 'root:youtube_kit');
  const epKit = kitRoot?.children?.find((c) => c.slug === node.slug);
  const thumb = epKit?.children?.find((f) => f.file_type === 'image');
  return thumb?.path || null;
}

export const OutputsKitTab: React.FC<OutputsKitTabProps> = ({
  channel,
  selectedSlug,
  onSelectSlug,
  fsTick = 0,
  onLaunchVideo,
}) => {
  const [tree, setTree] = useState<ChannelExplorerResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Explorer navigation state (null = virtual Channel Root showing Videos / YouTube Kit / Pipeline)
  const [currentFolderId, setCurrentFolderId] = useState<string | null>(null);
  const [history, setHistory] = useState<(string | null)[]>([]);
  const [expandedIds, setExpandedIds] = useState<Set<string>>(
    () => new Set(['root:videos', 'root:youtube_kit', 'root:pipeline'])
  );
  const [selectedFileId, setSelectedFileId] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'list' | 'grid'>('list');
  const [searchQuery, setSearchQuery] = useState('');

  // Inline text preview state
  const [textPreview, setTextPreview] = useState<TextFilePreviewResponse | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const loadExplorer = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await getChannelExplorer(channel.id);
      setTree(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load channel explorer');
    } finally {
      setLoading(false);
    }
  }, [channel.id]);

  // Reset navigation when switching channels
  useEffect(() => {
    setCurrentFolderId(null);
    setHistory([]);
    setSelectedFileId(null);
    setSearchQuery('');
    setExpandedIds(new Set(['root:videos', 'root:youtube_kit', 'root:pipeline']));
  }, [channel.id]);

  useEffect(() => {
    loadExplorer();
  }, [loadExplorer, fsTick]);

  const { byId, parentById, allNodes } = useMemo(
    () => buildIndex(tree?.roots || []),
    [tree]
  );

  // If user jumped here from Episodes tab with a selectedSlug, auto-expand matching folders
  useEffect(() => {
    if (!tree || !selectedSlug) return;
    const videoMatch = allNodes.find(
      (n) => n.kind === 'folder' && n.category === 'videos' && n.slug === selectedSlug
    );
    const kitMatch = allNodes.find(
      (n) => n.kind === 'folder' && n.category === 'youtube_kit' && n.slug === selectedSlug
    );
    if (videoMatch || kitMatch) {
      setExpandedIds((prev) => {
        const next = new Set(prev);
        next.add('root:videos');
        next.add('root:youtube_kit');
        if (videoMatch) next.add(videoMatch.id);
        if (kitMatch) next.add(kitMatch.id);
        return next;
      });
    }
  }, [tree, selectedSlug, allNodes]);

  const currentFolder = currentFolderId ? byId.get(currentFolderId) || null : null;
  const selectedFile = selectedFileId ? byId.get(selectedFileId) || null : null;

  // Load text preview when a text/code/json file is selected
  useEffect(() => {
    if (
      !selectedFile ||
      selectedFile.kind !== 'file' ||
      !['text', 'code', 'json'].includes(selectedFile.file_type)
    ) {
      setTextPreview(null);
      setPreviewError(null);
      setLoadingPreview(false);
      return;
    }

    let cancelled = false;
    setLoadingPreview(true);
    setPreviewError(null);
    getTextFilePreview(selectedFile.path)
      .then((res) => {
        if (!cancelled) setTextPreview(res);
      })
      .catch((err) => {
        if (!cancelled) {
          setTextPreview(null);
          setPreviewError(err instanceof Error ? err.message : 'Failed to preview file');
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingPreview(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedFile]);

  const navigateToFolder = useCallback(
    (folderId: string | null) => {
      if (folderId === currentFolderId) return;
      setHistory((prev) => [...prev.slice(-25), currentFolderId]);
      setCurrentFolderId(folderId);
      setSelectedFileId(null);
      if (folderId) {
        const target = byId.get(folderId);
        if (target?.slug) {
          onSelectSlug(target.slug);
        }
        // Expand ancestors so sidebar stays in sync
        setExpandedIds((prev) => {
          const next = new Set(prev);
          let cur: string | null = folderId;
          while (cur) {
            next.add(cur);
            cur = parentById.get(cur) ?? null;
          }
          return next;
        });
      }
    },
    [currentFolderId, byId, parentById, onSelectSlug]
  );

  const handleBack = () => {
    if (history.length === 0) return;
    const prev = history[history.length - 1];
    setHistory((h) => h.slice(0, -1));
    setCurrentFolderId(prev);
    setSelectedFileId(null);
  };

  const handleUp = () => {
    if (!currentFolderId) return;
    const parentId = parentById.get(currentFolderId) ?? null;
    navigateToFolder(parentId);
  };

  const toggleExpand = (folderId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(folderId)) next.delete(folderId);
      else next.add(folderId);
      return next;
    });
  };

  const handleCopy = (key: string, text: string) => {
    navigator.clipboard?.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1400);
  };

  // Breadcrumb trail from root to currentFolder
  const breadcrumbs = useMemo(() => {
    const chain: ExplorerNode[] = [];
    let cur = currentFolderId;
    while (cur) {
      const node = byId.get(cur);
      if (!node) break;
      chain.unshift(node);
      cur = parentById.get(cur) ?? null;
    }
    return chain;
  }, [currentFolderId, byId, parentById]);

  // Visible entries in the center pane
  const displayedItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (q) {
      return allNodes.filter(
        (n) =>
          n.name.toLowerCase().includes(q) || n.rel_path.toLowerCase().includes(q)
      );
    }
    if (!currentFolder) {
      return tree?.roots || [];
    }
    return currentFolder.children || [];
  }, [searchQuery, allNodes, currentFolder, tree]);

  const activeOsPath =
    selectedFile?.kind === 'file'
      ? getParentDir(selectedFile.path)
      : currentFolder?.path || tree?.channel_dir || channel.channel_dir;

  // Recursive left sidebar tree renderer (folders only)
  const renderSidebarNode = (node: ExplorerNode, depth: number) => {
    if (node.kind !== 'folder') return null;
    const childFolders = (node.children || []).filter((c) => c.kind === 'folder');
    const isExpanded = expandedIds.has(node.id);
    const isActive = currentFolderId === node.id;

    return (
      <div key={node.id}>
        <button
          onClick={() => navigateToFolder(node.id)}
          style={{ paddingLeft: `${depth * 14 + 8}px` }}
          className={`group flex w-full items-center gap-1.5 rounded-lg py-1.5 pr-2 text-left text-xs transition ${
            isActive
              ? 'bg-cyan-500/15 font-semibold text-white ring-1 ring-cyan-500/30'
              : 'text-slate-300 hover:bg-studio-panel hover:text-white'
          }`}
        >
          <span
            onClick={(e) => childFolders.length > 0 && toggleExpand(node.id, e)}
            className={`flex h-4 w-4 shrink-0 items-center justify-center rounded ${
              childFolders.length > 0 ? 'hover:bg-white/10' : 'opacity-0'
            }`}
          >
            {isExpanded ? (
              <ChevronDown className="h-3 w-3 text-studio-muted" />
            ) : (
              <ChevronRight className="h-3 w-3 text-studio-muted" />
            )}
          </span>
          <NodeIcon node={node} open={isExpanded || isActive} className="h-3.5 w-3.5 shrink-0" />
          <span className="min-w-0 flex-1 truncate">{node.name}</span>
          {typeof node.item_count === 'number' && (
            <span className="rounded bg-studio-bg/80 px-1.5 py-0.5 font-mono text-[10px] text-studio-muted">
              {node.item_count}
            </span>
          )}
        </button>

        {isExpanded && childFolders.length > 0 && (
          <div className="mt-0.5 space-y-0.5">
            {childFolders.map((child) => renderSidebarNode(child, depth + 1))}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="flex h-[calc(100vh-195px)] min-h-[540px] flex-col overflow-hidden rounded-2xl border border-studio-border bg-studio-surface shadow-xl">
      {/* Top Explorer Chrome / Toolbar */}
      <div className="flex flex-wrap items-center gap-2 border-b border-studio-border bg-studio-panel/60 px-3 py-2.5">
        {/* Back & Up buttons */}
        <div className="flex items-center gap-1">
          <button
            onClick={handleBack}
            disabled={history.length === 0}
            title="Back"
            className="rounded-lg border border-studio-border bg-studio-bg p-1.5 text-slate-300 transition hover:bg-slate-800 hover:text-white disabled:cursor-not-allowed disabled:opacity-35"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={handleUp}
            disabled={!currentFolderId}
            title="Up one folder"
            className="rounded-lg border border-studio-border bg-studio-bg p-1.5 text-slate-300 transition hover:bg-slate-800 hover:text-white disabled:cursor-not-allowed disabled:opacity-35"
          >
            <ArrowUp className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Breadcrumb Address Bar */}
        <div className="flex min-w-[200px] flex-1 items-center gap-1 overflow-x-auto rounded-lg border border-studio-border bg-studio-bg px-2.5 py-1.5 text-xs">
          <button
            onClick={() => navigateToFolder(null)}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded px-1.5 py-0.5 transition ${
              currentFolderId === null
                ? 'font-semibold text-cyan-300'
                : 'text-slate-300 hover:bg-studio-panel hover:text-white'
            }`}
          >
            <HardDrive className="h-3.5 w-3.5 text-cyan-400" />
            {channel.name}
          </button>

          {breadcrumbs.map((crumb, idx) => {
            const isLast = idx === breadcrumbs.length - 1;
            return (
              <React.Fragment key={crumb.id}>
                <ChevronRight className="h-3 w-3 shrink-0 text-studio-muted" />
                <button
                  onClick={() => navigateToFolder(crumb.id)}
                  className={`shrink-0 rounded px-1.5 py-0.5 transition ${
                    isLast
                      ? 'font-semibold text-white'
                      : 'text-slate-300 hover:bg-studio-panel hover:text-white'
                  }`}
                >
                  {crumb.name}
                </button>
              </React.Fragment>
            );
          })}
        </div>

        {/* Search input */}
        <div className="relative w-52">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-studio-muted" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search channel files..."
            className="w-full rounded-lg border border-studio-border bg-studio-bg py-1.5 pl-8 pr-7 text-xs text-white placeholder:text-studio-muted focus:border-cyan-500 focus:outline-none"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-studio-muted hover:text-white"
            >
              <X className="h-3 w-3" />
            </button>
          )}
        </div>

        {/* View Toggle, Refresh, Open in OS Explorer */}
        <div className="flex items-center gap-1.5">
          <div className="flex rounded-lg border border-studio-border bg-studio-bg p-0.5">
            <button
              onClick={() => setViewMode('list')}
              title="List view"
              className={`rounded p-1 transition ${
                viewMode === 'list'
                  ? 'bg-studio-panel text-white'
                  : 'text-studio-muted hover:text-white'
              }`}
            >
              <List className="h-3.5 w-3.5" />
            </button>
            <button
              onClick={() => setViewMode('grid')}
              title="Grid view"
              className={`rounded p-1 transition ${
                viewMode === 'grid'
                  ? 'bg-studio-panel text-white'
                  : 'text-studio-muted hover:text-white'
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
            </button>
          </div>

          <button
            onClick={loadExplorer}
            title="Refresh files"
            className="rounded-lg border border-studio-border bg-studio-bg p-1.5 text-slate-300 transition hover:bg-slate-800 hover:text-white"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>

          <button
            onClick={() => openFolderInExplorer(activeOsPath)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-500/15 px-2.5 py-1.5 text-xs font-semibold text-cyan-300 ring-1 ring-cyan-500/30 transition hover:bg-cyan-500/25"
          >
            <FolderOpen className="h-3.5 w-3.5" />
            Open in Explorer
          </button>
        </div>
      </div>

      {error && (
        <div className="border-b border-rose-500/30 bg-rose-500/10 px-4 py-2 text-xs text-rose-300">
          {error}
        </div>
      )}

      {/* Main 3-Pane Explorer Body */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Left Pane: Structured Folder Tree */}
        <aside className="w-60 shrink-0 overflow-y-auto border-r border-studio-border bg-studio-bg/50 p-2.5">
          <button
            onClick={() => navigateToFolder(null)}
            className={`mb-2 flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-semibold transition ${
              currentFolderId === null
                ? 'bg-cyan-500/15 text-cyan-200 ring-1 ring-cyan-500/30'
                : 'text-slate-200 hover:bg-studio-panel'
            }`}
          >
            <HardDrive className="h-3.5 w-3.5 text-cyan-400" />
            <span className="truncate">{channel.name}</span>
          </button>

          <div className="space-y-1">
            {(tree?.roots || []).map((root) => renderSidebarNode(root, 0))}
          </div>
        </aside>

        {/* Center Pane: Folder Contents */}
        <section className="flex min-w-0 flex-1 flex-col overflow-hidden bg-studio-bg/20">
          {/* Quick Category Summary Strip when at Channel Root */}
          {currentFolderId === null && !searchQuery && (
            <div className="border-b border-studio-border/60 bg-studio-surface/40 px-4 py-2.5 text-xs text-studio-muted">
              Browse structured folders for <span className="font-semibold text-white">{channel.name}</span>:
              exported videos, YouTube launch kits, and full pipeline stages.
            </div>
          )}

          <div className="flex-1 overflow-y-auto p-3">
            {loading && !tree ? (
              <div className="py-16 text-center text-xs text-studio-muted">
                Scanning channel folders...
              </div>
            ) : displayedItems.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center py-16 text-center">
                <Folder className="mb-2 h-8 w-8 text-studio-muted/40" />
                <p className="text-xs font-medium text-slate-300">
                  {searchQuery ? `No files matching "${searchQuery}"` : 'This folder is empty'}
                </p>
                <p className="mt-1 text-[11px] text-studio-muted">
                  {searchQuery
                    ? 'Try a different filename or clear the search filter.'
                    : 'Files generated by the pipeline will appear here automatically.'}
                </p>
              </div>
            ) : viewMode === 'list' ? (
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-studio-border/70 text-[11px] font-semibold uppercase tracking-wider text-studio-muted">
                    <th className="py-2 pl-2 pr-3">Name</th>
                    <th className="w-28 py-2 px-2">Type</th>
                    <th className="w-24 py-2 px-2 text-right">Size</th>
                    <th className="w-36 py-2 pl-2 pr-2 text-right">Modified</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-studio-border/40">
                  {displayedItems.map((item) => {
                    const isSelected = selectedFileId === item.id;
                    const meta = categoryMeta(item.category);
                    const isTopRoot =
                      item.id === 'root:videos' ||
                      item.id === 'root:youtube_kit' ||
                      item.id === 'root:pipeline';

                    return (
                      <tr
                        key={item.id}
                        onClick={() => {
                          if (item.kind === 'folder') {
                            navigateToFolder(item.id);
                          } else {
                            setSelectedFileId(item.id);
                            if (item.slug) onSelectSlug(item.slug);
                          }
                        }}
                        className={`cursor-pointer transition ${
                          isSelected
                            ? 'bg-cyan-500/15 text-white'
                            : 'text-slate-200 hover:bg-studio-panel/70'
                        }`}
                      >
                        <td className="py-2.5 pl-2 pr-3">
                          <div className="flex items-center gap-2.5">
                            <NodeIcon node={item} className="h-4 w-4 shrink-0" />
                            <div className="min-w-0">
                              <div className="truncate font-medium text-white">{item.name}</div>
                              {isTopRoot && (
                                <div className="truncate text-[11px] text-studio-muted">
                                  {meta.subtitle}
                                </div>
                              )}
                              {searchQuery && (
                                <div className="truncate font-mono text-[10px] text-studio-muted">
                                  {item.rel_path}
                                </div>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="px-2 py-2.5">
                          <span
                            className={`inline-flex rounded px-1.5 py-0.5 text-[10px] font-medium ring-1 ${
                              item.kind === 'folder'
                                ? meta.badgeClass
                                : 'bg-studio-panel text-slate-300 ring-studio-border'
                            }`}
                          >
                            {item.kind === 'folder'
                              ? `Folder (${item.item_count ?? 0})`
                              : item.ext
                              ? item.ext.replace('.', '').toUpperCase()
                              : 'FILE'}
                          </span>
                        </td>
                        <td className="px-2 py-2.5 text-right font-mono text-[11px] text-studio-muted">
                          {item.kind === 'folder' ? '—' : formatBytes(item.size_bytes)}
                        </td>
                        <td className="py-2.5 pl-2 pr-2 text-right font-mono text-[11px] text-studio-muted">
                          {formatDate(item.modified_at)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            ) : (
              /* Grid View */
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {displayedItems.map((item) => {
                  const isSelected = selectedFileId === item.id;
                  const meta = categoryMeta(item.category);
                  const isTopRoot =
                    item.id === 'root:videos' ||
                    item.id === 'root:youtube_kit' ||
                    item.id === 'root:pipeline';

                  return (
                    <button
                      key={item.id}
                      onClick={() => {
                        if (item.kind === 'folder') {
                          navigateToFolder(item.id);
                        } else {
                          setSelectedFileId(item.id);
                          if (item.slug) onSelectSlug(item.slug);
                        }
                      }}
                      className={`group flex flex-col overflow-hidden rounded-xl border p-3 text-left transition ${
                        isSelected
                          ? 'border-cyan-400 bg-cyan-500/10'
                          : 'border-studio-border bg-studio-surface/70 hover:border-slate-600 hover:bg-studio-panel/70'
                      }`}
                    >
                      {item.file_type === 'image' ? (
                        <div className="mb-2.5 aspect-video w-full overflow-hidden rounded-lg bg-black/50">
                          <img
                            src={mediaUrl(item.path)}
                            alt={item.name}
                            className="h-full w-full object-cover transition group-hover:scale-105"
                          />
                        </div>
                      ) : (
                        <div className="mb-2.5 flex h-16 items-center justify-center rounded-lg bg-studio-bg/70">
                          <NodeIcon node={item} className="h-8 w-8" />
                        </div>
                      )}
                      <div className="truncate text-xs font-semibold text-white">
                        {item.name}
                      </div>
                      <div className="mt-1 flex items-center justify-between text-[11px] text-studio-muted">
                        <span className="truncate">
                          {isTopRoot
                            ? meta.subtitle
                            : item.kind === 'folder'
                            ? `${item.item_count ?? 0} item(s)`
                            : formatBytes(item.size_bytes)}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Bottom Explorer Status Bar */}
          <div className="flex items-center justify-between border-t border-studio-border bg-studio-panel/40 px-3 py-1.5 font-mono text-[11px] text-studio-muted">
            <span>
              {displayedItems.length} item{displayedItems.length === 1 ? '' : 's'}
              {searchQuery ? ' (filtered)' : ''}
            </span>
            <span className="truncate pl-4">{activeOsPath}</span>
          </div>
        </section>

        {/* Right Pane: Inline File Preview & Inspector */}
        {selectedFile && selectedFile.kind === 'file' && (
          <aside className="flex w-96 shrink-0 flex-col border-l border-studio-border bg-studio-surface/90">
            <div className="flex items-start justify-between gap-2 border-b border-studio-border px-4 py-3">
              <div className="flex min-w-0 items-center gap-2">
                <NodeIcon node={selectedFile} className="h-4 w-4 shrink-0" />
                <div className="min-w-0">
                  <div className="truncate text-xs font-semibold text-white">
                    {selectedFile.name}
                  </div>
                  <div className="font-mono text-[10px] text-studio-muted">
                    {formatBytes(selectedFile.size_bytes)} · {formatDate(selectedFile.modified_at)}
                  </div>
                </div>
              </div>
              <button
                onClick={() => setSelectedFileId(null)}
                className="rounded p-1 text-studio-muted hover:bg-studio-panel hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            {/* Action Buttons */}
            <div className="flex flex-wrap items-center gap-1.5 border-b border-studio-border px-4 py-2">
              {selectedFile.file_type === 'video' && selectedFile.slug && (
                <button
                  onClick={() =>
                    onLaunchVideo({
                      channelId: channel.id,
                      slug: selectedFile.slug!,
                      videoPath: selectedFile.path,
                      videoFilename: selectedFile.name,
                      thumbnailPath: findSiblingThumbnail(selectedFile, tree?.roots || []),
                    })
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-2.5 py-1 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400"
                >
                  <Rocket className="h-3.5 w-3.5" />
                  Launch
                </button>
              )}

              <button
                onClick={() => openFolderInExplorer(getParentDir(selectedFile.path))}
                className="inline-flex items-center gap-1.5 rounded-lg border border-studio-border bg-studio-panel px-2.5 py-1 text-xs text-slate-200 transition hover:bg-slate-800"
              >
                <FolderOpen className="h-3.5 w-3.5" />
                Reveal Folder
              </button>

              <button
                onClick={() => handleCopy('path', selectedFile.path)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-studio-border bg-studio-panel px-2.5 py-1 text-xs text-slate-200 transition hover:bg-slate-800"
              >
                <Copy className="h-3.5 w-3.5" />
                {copiedKey === 'path' ? 'Copied!' : 'Copy Path'}
              </button>

              {textPreview && (
                <button
                  onClick={() => handleCopy('content', textPreview.content)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-studio-border bg-studio-panel px-2.5 py-1 text-xs text-slate-200 transition hover:bg-slate-800"
                >
                  <Copy className="h-3.5 w-3.5" />
                  {copiedKey === 'content' ? 'Copied!' : 'Copy Text'}
                </button>
              )}
            </div>

            {/* Preview Content */}
            <div className="flex-1 overflow-auto p-4">
              {selectedFile.file_type === 'video' && (
                <div className="overflow-hidden rounded-xl bg-black">
                  <video
                    key={selectedFile.path}
                    controls
                    src={mediaUrl(selectedFile.path)}
                    className="max-h-72 w-full"
                  />
                </div>
              )}

              {selectedFile.file_type === 'image' && (
                <div className="overflow-hidden rounded-xl border border-studio-border bg-black/40">
                  <img
                    src={mediaUrl(selectedFile.path)}
                    alt={selectedFile.name}
                    className="w-full object-contain"
                  />
                </div>
              )}

              {selectedFile.file_type === 'audio' && (
                <div className="rounded-xl border border-studio-border bg-studio-bg p-4">
                  <audio
                    key={selectedFile.path}
                    controls
                    src={mediaUrl(selectedFile.path)}
                    className="w-full"
                  />
                </div>
              )}

              {['text', 'code', 'json'].includes(selectedFile.file_type) && (
                <div className="rounded-xl border border-studio-border bg-studio-bg p-3">
                  {loadingPreview && (
                    <div className="text-xs text-studio-muted">Loading preview...</div>
                  )}
                  {previewError && (
                    <div className="text-xs text-rose-300">{previewError}</div>
                  )}
                  {textPreview && !loadingPreview && (
                    <>
                      {textPreview.truncated && (
                        <div className="mb-2 rounded bg-amber-500/15 px-2 py-1 text-[11px] text-amber-300">
                          Preview truncated at 256 KB.
                        </div>
                      )}
                      <pre className="whitespace-pre-wrap break-words font-mono text-[11px] leading-relaxed text-slate-200">
                        {textPreview.content || '(Empty file)'}
                      </pre>
                    </>
                  )}
                </div>
              )}

              {selectedFile.file_type === 'other' && (
                <div className="rounded-xl border border-dashed border-studio-border p-6 text-center text-xs text-studio-muted">
                  No inline preview available for <code className="text-slate-300">{selectedFile.ext || 'this file'}</code>.
                  Use <strong>Reveal Folder</strong> to open it externally.
                </div>
              )}

              <div className="mt-4 rounded-xl border border-studio-border bg-studio-bg/60 p-3 font-mono text-[10px] text-studio-muted break-all">
                <div className="mb-1 font-sans text-[11px] font-semibold text-slate-300">
                  Full Path
                </div>
                {selectedFile.path}
              </div>
            </div>
          </aside>
        )}
      </div>
    </div>
  );
};
