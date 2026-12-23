import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  Copy,
  KeyRound,
  PanelRight,
  Plus,
  Send,
  Settings,
  Share2,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import type {
  Group,
  GroupAI,
  GroupMessage,
  ServerConfigStatus,
  StreamingReply,
} from '../types';
import {
  getActiveMentionQuery,
  MAX_MESSAGE_CONTENT,
  replaceActiveMention,
  resolveMentionedAIs,
} from '../utils/mentions';
import { MessageContent } from '../utils/markdown';
import { ModelAvatar } from './ModelAvatar';

const HERO_IMAGE_PATH = '/src/assets/images/polylogue_hero_studio_1798029747331.jpg';

function formatTime(date?: Date | null): string {
  if (!date) return '';
  try {
    return date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  } catch {
    return '';
  }
}

export function WelcomeCanvas({
  isAuthenticated,
  configStatus,
  onCreateGroup,
  onOpenModels,
  onOpenCredentials,
  onSignIn,
}: {
  isAuthenticated: boolean;
  configStatus: ServerConfigStatus | null;
  onCreateGroup: () => void;
  onOpenModels: () => void;
  onOpenCredentials: () => void;
  onSignIn: () => void;
}) {
  const [imgFailed, setImgFailed] = useState(false);

  return (
    <div className="flex-1 overflow-y-auto scroll-subtle bg-slate-50">
      <div className="max-w-5xl mx-auto px-5 sm:px-8 py-8 sm:py-12 space-y-10">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center space-y-6">
            <div className="space-y-3">
              <p className="text-xs font-medium text-blue-700 tracking-wide">
                Shared multi-AI rooms via OpenRouter
              </p>
              <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight text-slate-900 leading-[1.12]">
                Put every AI model in one room.
              </h1>
              <p className="text-[15px] text-slate-600 leading-relaxed max-w-md">
                Create a group chat, invite any OpenRouter model under its own{' '}
                <code className="font-mono text-sm text-slate-800">@handle</code>, then broadcast
                to everyone with <code className="font-mono text-sm text-amber-700">@all</code> or
                mention a single specialist.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={onCreateGroup}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                Create a group
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={onOpenModels}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                Browse models
              </button>
            </div>

            <div className="pt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500">
              <span className="whitespace-nowrap">
                {configStatus?.openRouterConfigured
                  ? 'OpenRouter ready'
                  : 'OpenRouter key pending'}
              </span>
              <span aria-hidden="true">·</span>
              <button
                type="button"
                onClick={onOpenCredentials}
                className="text-blue-700 hover:underline font-medium whitespace-nowrap"
              >
                Manage credentials
              </button>
              {!isAuthenticated ? (
                <>
                  <span aria-hidden="true">·</span>
                  <button
                    type="button"
                    onClick={onSignIn}
                    className="text-slate-700 hover:underline font-medium whitespace-nowrap"
                  >
                    Sign in to sync
                  </button>
                </>
              ) : null}
            </div>
          </div>

          <div className="lg:col-span-6 min-h-[260px] lg:min-h-[340px] rounded-xl overflow-hidden border border-slate-200 bg-slate-100 relative">
            {!imgFailed ? (
              <img
                src={HERO_IMAGE_PATH}
                alt="Minimalist daylight studio with translucent layered glass panels representing parallel AI conversations"
                referrerPolicy="no-referrer"
                onError={() => setImgFailed(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full bg-gradient-to-br from-slate-100 via-blue-50 to-slate-200 flex items-center justify-center p-8 text-center">
                <p className="text-sm font-medium text-slate-600">
                  Parallel multi-AI workspace
                </p>
              </div>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 border-t border-slate-200 pt-8 gap-6">
          <div className="space-y-1.5">
            <h2 className="text-sm font-semibold text-slate-900">01. Create public or private rooms</h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              Every room syncs in real time so teammates can join from a shareable link and follow
              the same thread.
            </p>
          </div>
          <div className="space-y-1.5">
            <h2 className="text-sm font-semibold text-slate-900">02. Add any OpenRouter model</h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              Pick free-tier or frontier models from the cached directory, assign a short{' '}
              <code className="font-mono text-xs">@handle</code>, and tailor its role instructions.
            </p>
          </div>
          <div className="space-y-1.5">
            <h2 className="text-sm font-semibold text-slate-900">03. Stream replies in parallel</h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              Tag <code className="font-mono text-xs">@all</code> to hear from every AI at once, or
              target specific handles with zero cross-talk.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

export function ChatWorkspace({
  group,
  ais,
  messages,
  streamingReplies,
  isLocalPreview,
  isOwner,
  isAuthenticated,
  configStatus,
  loadingRoom,
  notice,
  onClearNotice,
  onSendMessage,
  onOpenAddAI,
  onEditAI,
  onOpenSettings,
  onOpenModels,
  onOpenCredentials,
  onSignIn,
}: {
  group: Group;
  ais: GroupAI[];
  messages: GroupMessage[];
  streamingReplies: Record<string, StreamingReply>;
  isLocalPreview: boolean;
  isOwner: boolean;
  isAuthenticated: boolean;
  configStatus: ServerConfigStatus | null;
  loadingRoom: boolean;
  notice: { kind: 'info' | 'error'; text: string; cta?: 'credentials' | 'signin' } | null;
  onClearNotice: () => void;
  onSendMessage: (text: string) => Promise<void>;
  onOpenAddAI: () => void;
  onEditAI: (ai: GroupAI) => void;
  onOpenSettings: () => void;
  onOpenModels: () => void;
  onOpenCredentials: () => void;
  onSignIn: () => void;
}) {
  const [input, setInput] = useState('');
  const [caretPos, setCaretPos] = useState(0);
  const [highlightedIdx, setHighlightedIdx] = useState(0);
  const [dismissedMentionKey, setDismissedMentionKey] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [copiedShare, setCopiedShare] = useState(false);
  const [rosterOpen, setRosterOpen] = useState(true);
  const [mobileRosterOpen, setMobileRosterOpen] = useState(false);

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  const streamingList = Object.values(streamingReplies);
  const activeStreamingCount = streamingList.filter((s) => s.status === 'streaming').length;

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, streamingList.length, activeStreamingCount]);

  useEffect(() => {
    setInput('');
    setDismissedMentionKey(null);
  }, [group.id]);

  const activeMention = useMemo(
    () => getActiveMentionQuery(input, caretPos),
    [input, caretPos]
  );

  const mentionOptions = useMemo(() => {
    if (!activeMention) return [];
    const q = activeMention.query;
    const allOption = {
      handle: 'all',
      label: '@all',
      sublabel:
        ais.length > 0
          ? `Broadcast to all ${ais.length} AI${ais.length === 1 ? '' : 's'} in parallel`
          : 'Broadcast to all AIs in the group',
      isAll: true,
    };
    const aiOptions = ais
      .filter(
        (ai) =>
          !q ||
          ai.handle.toLowerCase().includes(q) ||
          ai.displayName.toLowerCase().includes(q) ||
          ai.modelId.toLowerCase().includes(q)
      )
      .map((ai) => ({
        handle: ai.handle,
        label: `@${ai.handle}`,
        sublabel: ai.displayName,
        isAll: false,
      }));
    const list = [];
    if (!q || 'all'.startsWith(q)) list.push(allOption);
    list.push(...aiOptions);
    return list;
  }, [activeMention, ais]);

  const mentionKey = activeMention ? `${activeMention.startIndex}:${activeMention.query}` : null;
  const showMentionPopover = Boolean(
    activeMention && mentionOptions.length > 0 && dismissedMentionKey !== mentionKey
  );

  useEffect(() => {
    setHighlightedIdx(0);
  }, [mentionKey]);

  const routingPreview = useMemo(() => resolveMentionedAIs(input, ais), [input, ais]);

  const insertHandle = (handle: string) => {
    const result = replaceActiveMention(input, handle, caretPos);
    setInput(result.nextText);
    setCaretPos(result.nextCaret);
    setDismissedMentionKey(null);
    requestAnimationFrame(() => {
      if (textareaRef.current) {
        textareaRef.current.focus();
        textareaRef.current.setSelectionRange(result.nextCaret, result.nextCaret);
      }
    });
  };

  const quickAppendMention = (handle: string) => {
    const token = `@${handle}`;
    if (new RegExp(`(^|\\s)@${handle}\\b`, 'i').test(input)) {
      textareaRef.current?.focus();
      return;
    }
    const spacer = input.length === 0 ? '' : /\s$/.test(input) ? '' : ' ';
    const next = `${input}${spacer}${token} `;
    setInput(next);
    setCaretPos(next.length);
    requestAnimationFrame(() => {
      if (textareaRef.current) {
        textareaRef.current.focus();
        textareaRef.current.setSelectionRange(next.length, next.length);
      }
    });
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || sending) return;
    setSending(true);
    setInput('');
    setCaretPos(0);
    setDismissedMentionKey(null);
    try {
      await onSendMessage(trimmed);
    } finally {
      setSending(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (showMentionPopover) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setHighlightedIdx((idx) => (idx + 1) % mentionOptions.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setHighlightedIdx((idx) => (idx - 1 + mentionOptions.length) % mentionOptions.length);
        return;
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        const picked = mentionOptions[highlightedIdx] || mentionOptions[0];
        if (picked) insertHandle(picked.handle);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setDismissedMentionKey(mentionKey);
        return;
      }
    }
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void handleSubmit();
    }
  };

  const copyMessage = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1500);
    } catch {
      // Ignore clipboard failures
    }
  };

  const copyShareUrl = async () => {
    const url = new URL(window.location.href);
    url.searchParams.set('group', group.id);
    try {
      await navigator.clipboard.writeText(url.toString());
      setCopiedShare(true);
      setTimeout(() => setCopiedShare(false), 1800);
    } catch {
      // Ignore
    }
  };

  const renderRosterContent = () => (
    <div className="flex flex-col h-full">
      <div className="h-14 px-4 border-b border-slate-200 flex items-center justify-between gap-2 shrink-0">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-slate-900 truncate">
            AI participants
            <span className="text-slate-400 font-normal ml-1.5 tabular-nums">{ais.length}</span>
          </h2>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={onOpenAddAI}
            aria-label="Add AI to group"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-50 rounded-md transition-colors whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Add
          </button>
          <button
            type="button"
            onClick={() => setMobileRosterOpen(false)}
            aria-label="Close participants panel"
            className="lg:hidden p-1.5 text-slate-500 hover:text-slate-800 rounded-md"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto scroll-subtle p-3 space-y-1.5">
        {ais.length === 0 ? (
          <div className="p-4 text-center space-y-3 rounded-lg bg-slate-50 border border-dashed border-slate-300">
            <p className="text-xs text-slate-600 leading-relaxed">
              No AI models in this room yet. Add one from OpenRouter so you can mention it.
            </p>
            <button
              type="button"
              onClick={onOpenAddAI}
              className="px-3 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors"
            >
              Add first AI
            </button>
          </div>
        ) : (
          ais.map((ai) => (
            <div
              key={ai.id}
              className="group p-2.5 rounded-lg hover:bg-slate-50 border border-transparent hover:border-slate-200 transition-colors space-y-2"
            >
              <div className="flex items-start gap-2.5">
                <ModelAvatar name={ai.displayName} provider={ai.modelId.split('/')[0]} size="sm" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-xs font-mono font-semibold text-blue-700 truncate">
                      @{ai.handle}
                    </span>
                    <button
                      type="button"
                      onClick={() => onEditAI(ai)}
                      aria-label={`Edit @${ai.handle}`}
                      className="p-1 text-slate-400 hover:text-slate-700 rounded transition-colors shrink-0"
                    >
                      <SlidersHorizontal className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="text-xs font-medium text-slate-800 truncate">{ai.displayName}</div>
                  <div className="text-[11px] font-mono text-slate-500 truncate">{ai.modelId}</div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  quickAppendMention(ai.handle);
                  setMobileRosterOpen(false);
                }}
                className="w-full py-1 px-2 text-[11px] font-medium text-slate-600 hover:text-blue-700 bg-slate-100/80 hover:bg-blue-50 rounded-md transition-colors text-left"
              >
                Mention @{ai.handle}
              </button>
            </div>
          ))
        )}
      </div>

      <div className="p-3 border-t border-slate-200 space-y-2 shrink-0">
        <button
          type="button"
          onClick={onOpenModels}
          className="w-full py-2 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors"
        >
          Browse full catalog
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex-1 flex min-w-0 min-h-0 overflow-hidden bg-slate-50">
      {/* Main Conversation Column */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0">
        {/* Clean single-row room header */}
        <header className="h-14 px-4 sm:px-6 bg-white border-b border-slate-200 flex items-center justify-between gap-4 shrink-0">
          <div className="min-w-0 flex items-baseline gap-2.5">
            <h1 className="text-base font-semibold text-slate-900 truncate">{group.name}</h1>
            <span className="hidden sm:inline text-xs text-slate-500 whitespace-nowrap shrink-0 tabular-nums">
              {isLocalPreview ? 'Local preview' : group.visibility === 'public' ? 'Public' : 'Private'}
              <span aria-hidden="true"> · </span>
              {ais.length} {ais.length === 1 ? 'AI' : 'AIs'}
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {!isLocalPreview ? (
              <button
                type="button"
                onClick={copyShareUrl}
                aria-label="Copy room invite link"
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-lg transition-colors whitespace-nowrap"
              >
                {copiedShare ? (
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                ) : (
                  <Share2 className="w-3.5 h-3.5" />
                )}
                <span className="hidden sm:inline">{copiedShare ? 'Copied' : 'Share'}</span>
              </button>
            ) : null}

            {isOwner || isLocalPreview ? (
              <button
                type="button"
                onClick={onOpenSettings}
                aria-label="Open group settings"
                className="p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors"
              >
                <Settings className="w-4 h-4" />
              </button>
            ) : null}

            <button
              type="button"
              onClick={() => {
                if (window.innerWidth < 1024) {
                  setMobileRosterOpen(true);
                } else {
                  setRosterOpen((v) => !v);
                }
              }}
              aria-label="Toggle AI participants panel"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-lg transition-colors whitespace-nowrap"
            >
              <PanelRight className="w-4 h-4" />
              <span className="hidden sm:inline tabular-nums">AIs ({ais.length})</span>
            </button>
          </div>
        </header>

        {/* Inline informational/error banner */}
        {notice ? (
          <div
            className={`px-4 sm:px-6 py-2.5 border-b flex items-center justify-between gap-3 text-xs ${
              notice.kind === 'error'
                ? 'bg-red-50 border-red-200 text-red-800'
                : 'bg-blue-50 border-blue-200 text-blue-900'
            }`}
          >
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 min-w-0">
              <span>{notice.text}</span>
              {notice.cta === 'credentials' ? (
                <button
                  type="button"
                  onClick={onOpenCredentials}
                  className="inline-flex items-center gap-1 font-semibold underline underline-offset-2 whitespace-nowrap"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  Open Credentials
                </button>
              ) : null}
              {notice.cta === 'signin' ? (
                <button
                  type="button"
                  onClick={onSignIn}
                  className="font-semibold underline underline-offset-2 whitespace-nowrap"
                >
                  Sign in with Google
                </button>
              ) : null}
            </div>
            <button
              type="button"
              onClick={onClearNotice}
              aria-label="Dismiss notice"
              className="p-1 rounded hover:bg-black/5 shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : null}

        {/* Messages Feed */}
        <div className="flex-1 overflow-y-auto scroll-subtle px-4 sm:px-6 py-6">
          <div className="max-w-3xl mx-auto space-y-5">
            {isLocalPreview ? (
              <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 text-xs text-slate-600 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <span>
                  Preview room in local session. Mention routing works immediately; sign in with
                  Google to sync rooms across users and stream live OpenRouter replies.
                </span>
                <button
                  type="button"
                  onClick={onSignIn}
                  className="text-blue-700 font-semibold hover:underline whitespace-nowrap shrink-0 text-left sm:text-right"
                >
                  Sign in
                </button>
              </div>
            ) : null}

            {!isLocalPreview && !configStatus?.openRouterConfigured ? (
              <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 text-xs text-amber-900 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <span>
                  OpenRouter API credentials are not configured on the server yet. Add your key in
                  Credentials to enable live AI replies.
                </span>
                <button
                  type="button"
                  onClick={onOpenCredentials}
                  className="font-semibold underline underline-offset-2 whitespace-nowrap shrink-0 text-left sm:text-right"
                >
                  Configure key
                </button>
              </div>
            ) : null}

            {loadingRoom ? (
              <div className="space-y-4 animate-pulse">
                {Array.from({ length: 3 }).map((_, i) => (
                  <div key={i} className="bg-white border border-slate-200 rounded-xl p-4 space-y-2">
                    <div className="h-3 bg-slate-200 rounded w-28" />
                    <div className="h-3.5 bg-slate-100 rounded w-3/4" />
                  </div>
                ))}
              </div>
            ) : messages.length === 0 && streamingList.length === 0 ? (
              <div className="py-12 text-center space-y-4">
                <div className="space-y-1.5 max-w-md mx-auto">
                  <h2 className="text-lg font-semibold text-slate-900">
                    Start the conversation in {group.name}
                  </h2>
                  <p className="text-sm text-slate-600 leading-relaxed">
                    {group.description ||
                      'Ask a question and tag @all to have every AI reply in parallel, or mention a specific @handle.'}
                  </p>
                </div>
                {ais.length > 0 ? (
                  <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => quickAppendMention('all')}
                      className="px-3.5 py-2 text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 hover:bg-amber-100 rounded-lg transition-colors font-mono"
                    >
                      Try @all
                    </button>
                    {ais.slice(0, 3).map((ai) => (
                      <button
                        key={ai.id}
                        type="button"
                        onClick={() => quickAppendMention(ai.handle)}
                        className="px-3.5 py-2 text-xs font-medium text-blue-700 bg-white border border-slate-200 hover:border-blue-400 rounded-lg transition-colors font-mono"
                      >
                        Try @{ai.handle}
                      </button>
                    ))}
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={onOpenAddAI}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors"
                  >
                    <Plus className="w-4 h-4" />
                    Add an AI model
                  </button>
                )}
              </div>
            ) : (
              messages.map((msg) => {
                const isAI = msg.senderType === 'ai';
                return (
                  <article
                    key={msg.id}
                    className={`rounded-xl border px-4 py-3.5 space-y-2 transition-colors ${
                      isAI
                        ? 'bg-white border-slate-200'
                        : 'bg-slate-100/80 border-slate-200/80'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2 min-w-0 text-xs">
                        {isAI ? (
                          <ModelAvatar
                            name={msg.senderName.replace(/^@/, '')}
                            provider={msg.modelId.split('/')[0]}
                            size="sm"
                          />
                        ) : null}
                        <span
                          className={`font-semibold truncate ${
                            isAI ? 'font-mono text-blue-700' : 'text-slate-900'
                          }`}
                        >
                          {msg.senderName}
                        </span>
                        {isAI && msg.modelId ? (
                          <>
                            <span className="text-slate-300 hidden sm:inline" aria-hidden="true">
                              ·
                            </span>
                            <span className="font-mono text-slate-500 truncate hidden sm:inline">
                              {msg.modelId}
                            </span>
                          </>
                        ) : null}
                        {msg.createdAt ? (
                          <>
                            <span className="text-slate-300" aria-hidden="true">
                              ·
                            </span>
                            <span className="text-slate-500 tabular-nums shrink-0">
                              {formatTime(msg.createdAt)}
                            </span>
                          </>
                        ) : null}
                      </div>

                      <button
                        type="button"
                        onClick={() => copyMessage(msg.id, msg.content)}
                        aria-label={`Copy message from ${msg.senderName}`}
                        className="p-1 text-slate-400 hover:text-slate-700 rounded transition-colors shrink-0"
                      >
                        {copiedId === msg.id ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>

                    <MessageContent content={msg.content} />
                  </article>
                );
              })
            )}

            {/* Active Parallel Streaming Replies */}
            {streamingList.map((stream) => (
              <article
                key={`stream-${stream.handle}`}
                className={`rounded-xl border px-4 py-3.5 space-y-2 ${
                  stream.status === 'error'
                    ? 'bg-red-50/70 border-red-200'
                    : 'bg-white border-blue-200'
                }`}
              >
                <div className="flex items-center gap-2 text-xs">
                  <ModelAvatar
                    name={stream.displayName}
                    provider={stream.modelId.split('/')[0]}
                    size="sm"
                  />
                  <span className="font-mono font-semibold text-blue-700">@{stream.handle}</span>
                  <span className="text-slate-300" aria-hidden="true">
                    ·
                  </span>
                  <span className="text-slate-500">
                    {stream.status === 'streaming'
                      ? 'Streaming reply...'
                      : stream.status === 'error'
                      ? 'Reply failed'
                      : 'Saving...'}
                  </span>
                </div>

                {stream.status === 'error' ? (
                  <p className="text-sm text-red-700">{stream.errorMessage || 'Request failed.'}</p>
                ) : stream.content ? (
                  <MessageContent content={stream.content} />
                ) : (
                  <div className="flex items-center gap-1.5 text-xs text-slate-500 py-1">
                    <span className="inline-block w-1.5 h-3.5 bg-blue-600 animate-pulse rounded-[1px]" />
                    Waiting for first token from {stream.modelId}...
                  </div>
                )}
              </article>
            ))}

            <div ref={bottomRef} />
          </div>
        </div>

        {/* Composer + @mention autocomplete */}
        <div className="bg-white border-t border-slate-200 px-4 sm:px-6 py-3 shrink-0">
          <div className="max-w-3xl mx-auto relative">
            {showMentionPopover ? (
              <div
                className="absolute bottom-full left-0 right-0 sm:right-auto sm:w-80 mb-2 bg-white border border-slate-200 rounded-xl shadow-lg p-1.5 z-20"
                role="listbox"
                aria-label="Mention suggestions"
              >
                {mentionOptions.map((opt, idx) => (
                  <button
                    key={opt.handle}
                    type="button"
                    role="option"
                    aria-selected={idx === highlightedIdx}
                    onMouseEnter={() => setHighlightedIdx(idx)}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      insertHandle(opt.handle);
                    }}
                    className={`w-full text-left px-3 py-2 rounded-lg transition-colors flex flex-col ${
                      idx === highlightedIdx ? 'bg-blue-50' : 'hover:bg-slate-50'
                    }`}
                  >
                    <span
                      className={`text-xs font-mono font-semibold ${
                        opt.isAll ? 'text-amber-700' : 'text-blue-700'
                      }`}
                    >
                      {opt.label}
                    </span>
                    <span className="text-[11px] text-slate-500 truncate">{opt.sublabel}</span>
                  </button>
                ))}
              </div>
            ) : null}

            {/* Quick Mention Bar + Live Routing Readout */}
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2">
              <div className="flex items-center gap-1.5 overflow-x-auto max-w-full">
                <button
                  type="button"
                  onClick={() => quickAppendMention('all')}
                  className="px-2 py-1 text-[11px] font-mono font-medium text-amber-800 hover:bg-amber-50 rounded transition-colors whitespace-nowrap shrink-0"
                >
                  @all
                </button>
                {ais.slice(0, 5).map((ai) => (
                  <button
                    key={ai.id}
                    type="button"
                    onClick={() => quickAppendMention(ai.handle)}
                    className="px-2 py-1 text-[11px] font-mono text-slate-600 hover:text-blue-700 hover:bg-blue-50 rounded transition-colors whitespace-nowrap shrink-0"
                  >
                    @{ai.handle}
                  </button>
                ))}
              </div>

              {routingPreview.targets.length > 0 ? (
                <div className="text-[11px] text-slate-600 whitespace-nowrap" data-testid="mention-routing-preview">
                  {routingPreview.isAll
                    ? `Targets all ${routingPreview.targets.length} AIs in parallel`
                    : `Targets ${routingPreview.targets.map((a) => `@${a.handle}`).join(', ')}`}
                </div>
              ) : null}
            </div>

            <form onSubmit={handleSubmit} className="flex items-end gap-2">
              <label htmlFor="chat-composer" className="sr-only">
                Message the group
              </label>
              <textarea
                id="chat-composer"
                ref={textareaRef}
                value={input}
                maxLength={MAX_MESSAGE_CONTENT}
                onChange={(e) => {
                  setInput(e.target.value);
                  setCaretPos(e.target.selectionStart ?? e.target.value.length);
                }}
                onClick={(e) => setCaretPos((e.target as HTMLTextAreaElement).selectionStart ?? input.length)}
                onKeyUp={(e) => setCaretPos((e.target as HTMLTextAreaElement).selectionStart ?? input.length)}
                onKeyDown={handleKeyDown}
                rows={2}
                placeholder={
                  ais.length > 0
                    ? 'Message the group. Type @all or @handle to summon AIs...'
                    : 'Write a message or add an AI model from the right panel...'
                }
                className="flex-1 px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:bg-white focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 resize-none leading-relaxed"
              />
              <button
                type="submit"
                disabled={!input.trim() || sending}
                aria-label="Send message"
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 h-[44px] text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-45 rounded-xl transition-colors whitespace-nowrap shrink-0"
              >
                <Send className="w-4 h-4" />
                <span className="hidden sm:inline">Send</span>
              </button>
            </form>

            {!isAuthenticated ? (
              <p className="hidden sm:block text-[11px] text-slate-400 mt-1.5">
                Press Enter to send, Shift+Enter for a new line. Type <code className="font-mono">@</code> to autocomplete handles.
              </p>
            ) : null}
          </div>
        </div>
      </div>

      {/* Desktop Right Sidebar: Group AI Roster */}
      {rosterOpen ? (
        <aside className="hidden lg:flex w-72 border-l border-slate-200 bg-white flex-col shrink-0">
          {renderRosterContent()}
        </aside>
      ) : null}

      {/* Mobile Slide-Over AI Roster Drawer */}
      {mobileRosterOpen ? (
        <div
          className="lg:hidden fixed inset-0 z-40 flex justify-end bg-slate-900/35 backdrop-blur-[1px]"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setMobileRosterOpen(false);
          }}
        >
          <aside className="w-80 max-w-[85vw] h-full bg-white border-l border-slate-200 shadow-xl flex flex-col">
            {renderRosterContent()}
          </aside>
        </div>
      ) : null}
    </div>
  );
}
