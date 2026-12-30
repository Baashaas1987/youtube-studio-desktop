import React, { useEffect, useRef, useState } from 'react';
import {
  Bot,
  Check,
  CheckCircle2,
  ClipboardCopy,
  FileDiff,
  Loader2,
  MessageSquare,
  Send,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  applySafeEdit,
  getAiContext,
  getAiProviders,
  sendAiChat,
} from '../api';
import type {
  AiProviderInfo,
  ChatMessage,
  ProposedEdit,
  StudioContextResponse,
} from '../types';

interface AiChatDrawerProps {
  open: boolean;
  onToggleOpen: () => void;
  channelId: string | null;
  slug: string | null;
  failedJobId: string | null;
  prefillPrompt: string | null;
  onClearPrefill: () => void;
  onFilesEdited: () => Promise<void>;
}

export const AiChatDrawer: React.FC<AiChatDrawerProps> = ({
  open,
  onToggleOpen,
  channelId,
  slug,
  failedJobId,
  prefillPrompt,
  onClearPrefill,
  onFilesEdited,
}) => {
  const [providers, setProviders] = useState<AiProviderInfo[]>([]);
  const [provider, setProvider] = useState<string>('claude');
  const [ollamaModel, setOllamaModel] = useState<string>('');
  const [context, setContext] = useState<StudioContextResponse | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [copiedCtx, setCopiedCtx] = useState(false);
  const [applyingEditId, setApplyingEditId] = useState<string | null>(null);

  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    getAiProviders()
      .then((res) => {
        setProviders(res.providers);
        const firstAvailable = res.providers.find((p) => p.available);
        if (firstAvailable) {
          setProvider(firstAvailable.id);
          if (firstAvailable.id === 'ollama' && firstAvailable.models?.length) {
            setOllamaModel(firstAvailable.models[0]);
          }
        }
      })
      .catch(() => {});
  }, []);

  // Automatically refresh context badge whenever active channel, episode, or failed job changes
  useEffect(() => {
    getAiContext(channelId, slug, failedJobId)
      .then(setContext)
      .catch(() => {});
  }, [channelId, slug, failedJobId, open]);

  // Apply prefilled prompt (e.g. "Explain Error" or guided "+ New Channel" prompt)
  useEffect(() => {
    if (prefillPrompt) {
      setInput(prefillPrompt);
      onClearPrefill();
    }
  }, [prefillPrompt, onClearPrefill]);

  useEffect(() => {
    if (open) {
      endRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages.length, open]);

  const activeProvider = providers.find((p) => p.id === provider);

  const handleCopyPromptWithContext = () => {
    const promptText = `${context?.context_text || ''}\n\n### User Request\n${
      input.trim() || '(Describe your request here)'
    }`;
    navigator.clipboard?.writeText(promptText);
    setCopiedCtx(true);
    setTimeout(() => setCopiedCtx(false), 1600);
  };

  const handleSend = async (overrideText?: string) => {
    const text = (overrideText ?? input).trim();
    if (!text || sending) return;

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: text,
    };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    if (!overrideText) setInput('');
    setSending(true);

    try {
      const res = await sendAiChat({
        provider,
        model: provider === 'ollama' ? ollamaModel || null : null,
        message: text,
        history: messages.map((m) => ({ role: m.role, content: m.content })),
        channel_id: channelId,
        slug,
        failed_job_id: failedJobId,
      });

      const assistantMsg: ChatMessage = {
        id: `a-${Date.now()}`,
        role: 'assistant',
        content: res.reply,
        provider: res.provider,
        mode: res.mode,
        proposed_edits: res.proposed_edits,
      };
      setMessages((prev) => [...prev, assistantMsg]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: 'assistant',
          content: `Error: ${err instanceof Error ? err.message : 'Failed to contact provider'}`,
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  const handleApproveEdit = async (msgId: string, edit: ProposedEdit) => {
    setApplyingEditId(`${msgId}:${edit.id}`);
    try {
      await applySafeEdit(edit.relative_path, edit.proposed_content);
      setMessages((prev) =>
        prev.map((m) =>
          m.id !== msgId
            ? m
            : {
                ...m,
                proposed_edits: m.proposed_edits?.map((e) =>
                  e.id === edit.id ? { ...e, applied: true } : e
                ),
              }
        )
      );
      await onFilesEdited();
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Failed to write file');
    } finally {
      setApplyingEditId(null);
    }
  };

  const handleDismissEdit = (msgId: string, editId: string) => {
    setMessages((prev) =>
      prev.map((m) =>
        m.id !== msgId
          ? m
          : {
              ...m,
              proposed_edits: m.proposed_edits?.map((e) =>
                e.id === editId ? { ...e, dismissed: true } : e
              ),
            }
      )
    );
  };

  return (
    <>
      {/* Floating Chat Bubble Toggle Button */}
      {!open && (
        <button
          onClick={onToggleOpen}
          title="Open AI Studio Assistant"
          className="fixed bottom-14 right-6 z-40 flex items-center gap-2 rounded-full bg-gradient-to-r from-cyan-500 to-blue-600 px-4 py-3 text-xs font-semibold text-slate-950 shadow-xl shadow-cyan-950/50 transition hover:scale-105 hover:from-cyan-400 hover:to-blue-500"
        >
          <MessageSquare className="h-4 w-4" />
          <span>Studio AI</span>
        </button>
      )}

      {/* Slide-Over Right Drawer */}
      {open && (
        <aside className="fixed inset-y-0 right-0 z-40 flex w-full max-w-md flex-col border-l border-studio-border bg-studio-surface shadow-2xl">
          {/* Drawer Header */}
          <div className="flex items-center justify-between border-b border-studio-border px-4 py-3">
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-cyan-500/15 text-cyan-400">
                <Bot className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-white">Studio AI Assistant</h2>
                <p className="text-[10px] text-studio-muted">
                  Desktop Subscription &amp; Local Agent Bridge (Zero API Keys)
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1">
              <button
                onClick={() => setMessages([])}
                title="Clear conversation"
                className="rounded-lg p-1.5 text-studio-muted hover:bg-studio-panel hover:text-white"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
              <button
                onClick={onToggleOpen}
                className="rounded-lg p-1.5 text-studio-muted hover:bg-studio-panel hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Provider Selector & Copy-with-Context Bar */}
          <div className="space-y-2 border-b border-studio-border bg-studio-bg/60 px-4 py-2.5">
            <div className="flex items-center gap-2">
              <select
                value={provider}
                onChange={(e) => setProvider(e.target.value)}
                className="flex-1 rounded-lg border border-studio-border bg-studio-surface px-2.5 py-1.5 text-xs font-medium text-white focus:border-cyan-500 focus:outline-none"
              >
                {providers.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.available ? '● ' : '○ '}
                    {p.name}
                  </option>
                ))}
              </select>

              <button
                onClick={handleCopyPromptWithContext}
                title="Copy full studio context + prompt to clipboard for desktop chat apps"
                className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-studio-border bg-studio-panel px-2.5 py-1.5 text-[11px] font-medium text-slate-200 hover:bg-slate-800"
              >
                {copiedCtx ? (
                  <>
                    <Check className="h-3 w-3 text-emerald-400" />
                    Copied
                  </>
                ) : (
                  <>
                    <ClipboardCopy className="h-3 w-3" />
                    Copy Context
                  </>
                )}
              </button>
            </div>

            {provider === 'ollama' && activeProvider?.models && activeProvider.models.length > 0 && (
              <select
                value={ollamaModel}
                onChange={(e) => setOllamaModel(e.target.value)}
                className="w-full rounded-lg border border-studio-border bg-studio-surface px-2.5 py-1 font-mono text-[11px] text-slate-200"
              >
                {activeProvider.models.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            )}

            {/* Automatic Context Injection Badge */}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-studio-muted">
                <Sparkles className="h-3 w-3 text-cyan-400" />
                Context:
              </span>
              {context?.attached.map((item, idx) => (
                <span
                  key={`${item.label}-${idx}`}
                  className={`rounded px-1.5 py-0.5 font-mono text-[10px] ${
                    item.type === 'error_log'
                      ? 'bg-rose-500/20 text-rose-300 ring-1 ring-rose-500/30'
                      : item.type === 'channel'
                      ? 'bg-cyan-500/15 text-cyan-300'
                      : 'bg-studio-panel text-slate-300'
                  }`}
                >
                  {item.label}
                </span>
              ))}
            </div>
          </div>

          {/* Messages List */}
          <div className="flex-1 space-y-3 overflow-y-auto p-4">
            {messages.length === 0 && (
              <div className="space-y-3 rounded-xl border border-studio-border bg-studio-bg/50 p-4 text-xs text-studio-muted">
                <p className="font-medium text-slate-200">
                  Context-aware studio assistant ready for{' '}
                  <code className="text-cyan-300">{channelId || 'your workspace'}</code>.
                </p>
                <p className="text-[11px] leading-relaxed">
                  Proposed edits to <code className="text-slate-300">config.yaml</code>,{' '}
                  <code className="text-slate-300">rules/</code>, or{' '}
                  <code className="text-slate-300">personas/</code> render a diff card requiring
                  your explicit approval before touching disk.
                </p>
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {[
                    'Review my channel rules and suggest 3 fresh episode angles.',
                    'Audit config.yaml for hard studio rule compliance.',
                    'Suggest tighter YouTube titles under 60 chars for this episode.',
                  ].map((q) => (
                    <button
                      key={q}
                      onClick={() => handleSend(q)}
                      className="rounded-lg border border-studio-border bg-studio-panel px-2.5 py-1.5 text-left text-[11px] text-slate-200 transition hover:border-cyan-500/50 hover:text-white"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex flex-col ${
                  msg.role === 'user' ? 'items-end' : 'items-start'
                }`}
              >
                <div
                  className={`max-w-[92%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap ${
                    msg.role === 'user'
                      ? 'bg-cyan-500/20 text-cyan-50 ring-1 ring-cyan-500/30'
                      : 'border border-studio-border bg-studio-panel text-slate-200'
                  }`}
                >
                  {msg.content}
                </div>

                {/* Safe Edit Diff / Confirmation Cards */}
                {msg.proposed_edits && msg.proposed_edits.length > 0 && (
                  <div className="mt-2 w-full space-y-2">
                    {msg.proposed_edits.map((edit) => (
                      <div
                        key={edit.id}
                        className="overflow-hidden rounded-xl border border-amber-500/40 bg-studio-bg"
                      >
                        <div className="flex items-center justify-between border-b border-studio-border px-3 py-2">
                          <div className="flex items-center gap-1.5 font-mono text-[11px] font-semibold text-amber-300">
                            <FileDiff className="h-3.5 w-3.5" />
                            <span className="truncate">{edit.relative_path}</span>
                          </div>
                          <span className="rounded bg-studio-panel px-1.5 py-0.5 text-[10px] text-slate-300">
                            {edit.exists ? 'Modify' : 'Create'}
                          </span>
                        </div>

                        <pre className="max-h-48 overflow-auto p-2.5 font-mono text-[10px] leading-relaxed">
                          {edit.diff.split('\n').map((line, i) => (
                            <div
                              key={i}
                              className={
                                line.startsWith('+') && !line.startsWith('+++')
                                  ? 'bg-emerald-500/15 text-emerald-300'
                                  : line.startsWith('-') && !line.startsWith('---')
                                  ? 'bg-rose-500/15 text-rose-300'
                                  : 'text-slate-400'
                              }
                            >
                              {line}
                            </div>
                          ))}
                        </pre>

                        <div className="flex items-center justify-end gap-2 border-t border-studio-border px-3 py-2">
                          {edit.applied ? (
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-400">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Written to disk
                            </span>
                          ) : edit.dismissed ? (
                            <span className="text-[11px] text-studio-muted">Dismissed</span>
                          ) : (
                            <>
                              <button
                                onClick={() => handleDismissEdit(msg.id, edit.id)}
                                className="rounded-md border border-studio-border px-2.5 py-1 text-[11px] text-slate-300 hover:bg-studio-panel"
                              >
                                Dismiss
                              </button>
                              <button
                                onClick={() => handleApproveEdit(msg.id, edit)}
                                disabled={applyingEditId === `${msg.id}:${edit.id}`}
                                className="rounded-md bg-emerald-500 px-3 py-1 text-[11px] font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
                              >
                                {applyingEditId === `${msg.id}:${edit.id}`
                                  ? 'Writing...'
                                  : 'Approve & Write to Disk'}
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}

            {sending && (
              <div className="flex items-center gap-2 text-xs text-studio-muted">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-cyan-400" />
                Waiting for {activeProvider?.name || provider}...
              </div>
            )}
            <div ref={endRef} />
          </div>

          {/* Input Composer */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSend();
            }}
            className="border-t border-studio-border bg-studio-bg/80 p-3"
          >
            <div className="flex items-end gap-2">
              <textarea
                rows={2}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleSend();
                  }
                }}
                placeholder="Ask about this channel, debug a stage, or propose a config edit..."
                className="flex-1 resize-none rounded-xl border border-studio-border bg-studio-surface px-3 py-2 text-xs text-white focus:border-cyan-500 focus:outline-none"
              />
              <button
                type="submit"
                disabled={sending || !input.trim()}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-cyan-500 text-slate-950 transition hover:bg-cyan-400 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Send className="h-4 w-4" />
              </button>
            </div>
          </form>
        </aside>
      )}
    </>
  );
};
