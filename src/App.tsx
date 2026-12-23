import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  KeyRound,
  Layers,
  LogIn,
  LogOut,
  Menu,
  MessageSquare,
  Plus,
  Search,
  X,
} from 'lucide-react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import { auth, googleProvider, testConnection } from './lib/firebase';
import {
  addAIToGroup,
  createGroup,
  createGroupMessage,
  deleteGroupById,
  fetchGroupById,
  joinGroupAsMember,
  loadAccessibleGroups,
  loadUserDisplayName,
  removeAIFromGroup,
  saveUserDisplayName,
  subscribeGroupAIs,
  subscribeGroupMessages,
  updateGroupAI,
  updateGroupDetails,
} from './lib/firestoreApi';
import type {
  AppView,
  Group,
  GroupAI,
  GroupMessage,
  GroupVisibility,
  OpenRouterModel,
  ServerConfigStatus,
  StreamingReply,
} from './types';
import {
  generateDocId,
  resolveMentionedAIs,
  sanitizeHandle,
} from './utils/mentions';
import { ChatWorkspace, WelcomeCanvas } from './components/ChatWorkspace';
import { ModelDirectory } from './components/ModelDirectory';
import { CredentialsPanel } from './components/CredentialsPanel';
import {
  AddAIModal,
  CreateGroupModal,
  EditAIModal,
  GroupSettingsModal,
} from './components/GroupModals';
import { ErrorBoundary } from './components/ErrorBoundary';

const PREVIEW_GROUP_ID = 'preview-launch-room';

function createInitialPreviewData(): {
  groups: Group[];
  ais: Record<string, GroupAI[]>;
  messages: Record<string, GroupMessage[]>;
} {
  return {
    groups: [
      {
        id: PREVIEW_GROUP_ID,
        name: 'Architecture Sandbox',
        description:
          'Local preview room. Try typing @all or @claude to see parallel mention routing before signing in.',
        ownerId: 'local-preview',
        ownerName: 'Preview',
        visibility: 'public',
        aiCount: 3,
        messageCount: 1,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ],
    ais: {
      [PREVIEW_GROUP_ID]: [
        {
          id: 'claude',
          groupId: PREVIEW_GROUP_ID,
          modelId: 'anthropic/claude-sonnet-4',
          handle: 'claude',
          displayName: 'Claude Sonnet 4',
          systemPrompt: 'Focus on clear architecture tradeoffs and concise explanations.',
          addedBy: 'local-preview',
          createdAt: new Date(),
        },
        {
          id: 'llama33',
          groupId: PREVIEW_GROUP_ID,
          modelId: 'meta-llama/llama-3.3-70b-instruct:free',
          handle: 'llama33',
          displayName: 'Llama 3.3 70B Instruct',
          systemPrompt: 'Offer practical open-weights perspectives and quick checklists.',
          addedBy: 'local-preview',
          createdAt: new Date(),
        },
        {
          id: 'gemini',
          groupId: PREVIEW_GROUP_ID,
          modelId: 'google/gemini-2.0-flash-exp:free',
          handle: 'gemini',
          displayName: 'Gemini 2.0 Flash',
          systemPrompt: 'Summarize key points clearly and spot missing edge cases.',
          addedBy: 'local-preview',
          createdAt: new Date(),
        },
      ],
    },
    messages: {
      [PREVIEW_GROUP_ID]: [],
    },
  };
}

function WorkspaceApp() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [displayName, setDisplayName] = useState('Guest');
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState('');

  const [view, setView] = useState<AppView>('chat');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [groupFilter, setGroupFilter] = useState('');

  // Server config + OpenRouter model catalog
  const [configStatus, setConfigStatus] = useState<ServerConfigStatus | null>(null);
  const [models, setModels] = useState<OpenRouterModel[]>([]);
  const [catalogSource, setCatalogSource] = useState<'live' | 'curated'>('curated');
  const [cacheAgeSeconds, setCacheAgeSeconds] = useState(0);
  const [loadingModels, setLoadingModels] = useState(true);

  // Firestore-backed live state (when authenticated)
  const [groups, setGroups] = useState<Group[]>([]);
  const [activeGroupId, setActiveGroupId] = useState<string | null>(null);
  const [groupAIs, setGroupAIs] = useState<GroupAI[]>([]);
  const [messages, setMessages] = useState<GroupMessage[]>([]);
  const [loadingRoom, setLoadingRoom] = useState(false);
  const [streamingReplies, setStreamingReplies] = useState<Record<string, StreamingReply>>({});

  // Local preview state (when signed out)
  const [previewState, setPreviewState] = useState(() => createInitialPreviewData());

  // Modals & notices
  const [showCreateGroup, setShowCreateGroup] = useState(false);
  const [addAIModalModel, setAddAIModalModel] = useState<OpenRouterModel | null | undefined>(
    undefined
  );
  const [editingAI, setEditingAI] = useState<GroupAI | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [notice, setNotice] = useState<{
    kind: 'info' | 'error';
    text: string;
    cta?: 'credentials' | 'signin';
  } | null>(null);

  const isAuthenticated = Boolean(user);

  const fetchConfigStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/config/status');
      if (res.ok) {
        setConfigStatus((await res.json()) as ServerConfigStatus);
      }
    } catch {
      // Ignore transient network issue
    }
  }, []);

  const fetchModels = useCallback(async (force = false) => {
    setLoadingModels(true);
    try {
      const res = await fetch(force ? '/api/models?refresh=1' : '/api/models');
      if (res.ok) {
        const data = (await res.json()) as {
          models?: OpenRouterModel[];
          source?: 'live' | 'curated';
          cacheAgeSeconds?: number;
        };
        setModels(Array.isArray(data.models) ? data.models : []);
        setCatalogSource(data.source === 'live' ? 'live' : 'curated');
        setCacheAgeSeconds(Number(data.cacheAgeSeconds || 0));
      }
    } finally {
      setLoadingModels(false);
    }
  }, []);

  useEffect(() => {
    void testConnection();
    void fetchConfigStatus();
    void fetchModels(false);

    const params = new URLSearchParams(window.location.search);
    const requestedGroup = params.get('group');
    if (requestedGroup) {
      setActiveGroupId(requestedGroup);
    } else if (params.get('autostart') === '1') {
      setActiveGroupId(PREVIEW_GROUP_ID);
    }
  }, [fetchConfigStatus, fetchModels]);

  useEffect(() => {
    return onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (nextUser) {
        const saved = await loadUserDisplayName(nextUser.uid);
        setDisplayName(saved || nextUser.displayName || nextUser.email?.split('@')[0] || 'Member');
      } else {
        setDisplayName('Guest');
        setGroups([]);
        setGroupAIs([]);
        setMessages([]);
        setStreamingReplies({});
      }
    });
  }, []);

  const refreshGroups = useCallback(async () => {
    if (!user) return;
    try {
      const list = await loadAccessibleGroups(user.uid);
      setGroups(list);
      const urlGroup = new URLSearchParams(window.location.search).get('group');
      if (urlGroup && !list.some((g) => g.id === urlGroup)) {
        const linked = await fetchGroupById(urlGroup).catch(() => null);
        if (linked) {
          setGroups((prev) => [linked, ...prev.filter((g) => g.id !== linked.id)]);
          setActiveGroupId(linked.id);
          return;
        }
      }
      if (activeGroupId === PREVIEW_GROUP_ID) {
        setActiveGroupId(list[0]?.id || null);
      } else if (activeGroupId && !list.some((g) => g.id === activeGroupId) && !urlGroup) {
        setActiveGroupId(list[0]?.id || null);
      }
    } catch (err) {
      setNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Could not load rooms from Firestore.',
      });
    }
  }, [user, activeGroupId]);

  useEffect(() => {
    if (authReady && user) {
      void refreshGroups();
    }
  }, [authReady, user, refreshGroups]);

  // Real-time subscriptions for active authenticated Firestore room
  useEffect(() => {
    if (!authReady || !user || !activeGroupId || activeGroupId === PREVIEW_GROUP_ID) {
      return;
    }

    const activeMeta = groups.find((g) => g.id === activeGroupId);
    if (activeMeta) {
      void joinGroupAsMember(
        activeGroupId,
        user.uid,
        displayName,
        activeMeta.ownerId === user.uid
      );
    }

    setLoadingRoom(true);
    let aiLoaded = false;
    let msgLoaded = false;
    const finishIfReady = () => {
      if (aiLoaded && msgLoaded) setLoadingRoom(false);
    };

    const unsubAIs = subscribeGroupAIs(
      activeGroupId,
      (ais) => {
        setGroupAIs(ais);
        aiLoaded = true;
        finishIfReady();
      },
      (err) => {
        setLoadingRoom(false);
        setNotice({ kind: 'error', text: err.message });
      }
    );

    const unsubMsgs = subscribeGroupMessages(
      activeGroupId,
      (msgs) => {
        setMessages(msgs);
        msgLoaded = true;
        finishIfReady();
      },
      (err) => {
        setLoadingRoom(false);
        setNotice({ kind: 'error', text: err.message });
      }
    );

    return () => {
      unsubAIs();
      unsubMsgs();
    };
  }, [authReady, user, activeGroupId, groups.length, displayName]);

  const handleSignIn = async () => {
    try {
      setNotice(null);
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sign-in was cancelled.';
      if (!msg.includes('popup-closed-by-user')) {
        setNotice({ kind: 'error', text: `Could not sign in: ${msg}` });
      }
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
    setActiveGroupId(null);
    setView('chat');
  };

  const handleSaveName = async () => {
    const trimmed = nameDraft.trim();
    setEditingName(false);
    if (!trimmed) return;
    setDisplayName(trimmed);
    if (user) {
      await saveUserDisplayName(user.uid, trimmed);
    }
  };

  const displayedGroups = isAuthenticated ? groups : previewState.groups;
  const filteredGroups = useMemo(() => {
    const q = groupFilter.trim().toLowerCase();
    if (!q) return displayedGroups;
    return displayedGroups.filter(
      (g) => g.name.toLowerCase().includes(q) || g.description.toLowerCase().includes(q)
    );
  }, [displayedGroups, groupFilter]);

  const activeGroup = useMemo(
    () => displayedGroups.find((g) => g.id === activeGroupId) || null,
    [displayedGroups, activeGroupId]
  );

  const activeAIs = isAuthenticated
    ? groupAIs
    : activeGroup
    ? previewState.ais[activeGroup.id] || []
    : [];

  const activeMessages = isAuthenticated
    ? messages
    : activeGroup
    ? previewState.messages[activeGroup.id] || []
    : [];

  const selectGroup = (groupId: string) => {
    setActiveGroupId(groupId);
    setView('chat');
    setSidebarOpen(false);
    setNotice(null);
    setStreamingReplies({});
    const url = new URL(window.location.href);
    url.searchParams.set('group', groupId);
    window.history.replaceState({}, '', url.toString());
  };

  const handleCreateGroup = async (payload: {
    name: string;
    description: string;
    visibility: GroupVisibility;
    starterModels: OpenRouterModel[];
  }) => {
    if (user) {
      const created = await createGroup({
        name: payload.name,
        description: payload.description,
        visibility: payload.visibility,
        ownerId: user.uid,
        ownerName: displayName,
      });

      const usedHandles: string[] = [];
      for (const m of payload.starterModels) {
        let handle = sanitizeHandle(m.suggestedHandle) || 'ai';
        if (handle === 'all') handle = 'model';
        let unique = handle;
        let idx = 2;
        while (usedHandles.includes(unique)) {
          unique = `${handle}${idx++}`;
        }
        usedHandles.push(unique);
        await addAIToGroup({
          groupId: created.id,
          modelId: m.id,
          handle: unique,
          displayName: m.name,
          systemPrompt:
            'You are a thoughtful AI participating in a group chat. Keep responses concise and practical.',
          addedBy: user.uid,
        });
      }

      const refreshed = await loadAccessibleGroups(user.uid);
      setGroups(refreshed);
      selectGroup(created.id);
      return;
    }

    // Local preview room
    const id = generateDocId('preview');
    const usedHandles: string[] = [];
    const starterAIs: GroupAI[] = payload.starterModels.map((m) => {
      let handle = sanitizeHandle(m.suggestedHandle) || 'ai';
      if (handle === 'all') handle = 'model';
      let unique = handle;
      let idx = 2;
      while (usedHandles.includes(unique)) unique = `${handle}${idx++}`;
      usedHandles.push(unique);
      return {
        id: unique,
        groupId: id,
        modelId: m.id,
        handle: unique,
        displayName: m.name,
        systemPrompt:
          'You are a thoughtful AI participating in a group chat. Keep responses concise and practical.',
        addedBy: 'local-preview',
        createdAt: new Date(),
      };
    });

    const newGroup: Group = {
      id,
      name: payload.name,
      description: payload.description,
      ownerId: 'local-preview',
      ownerName: displayName,
      visibility: payload.visibility,
      aiCount: starterAIs.length,
      messageCount: 0,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    setPreviewState((prev) => ({
      groups: [newGroup, ...prev.groups],
      ais: { ...prev.ais, [id]: starterAIs },
      messages: { ...prev.messages, [id]: [] },
    }));
    selectGroup(id);
  };

  const handleAddAI = async (payload: {
    modelId: string;
    handle: string;
    displayName: string;
    systemPrompt: string;
  }) => {
    if (!activeGroup) return;
    if (user) {
      await addAIToGroup({
        groupId: activeGroup.id,
        modelId: payload.modelId,
        handle: payload.handle,
        displayName: payload.displayName,
        systemPrompt: payload.systemPrompt,
        addedBy: user.uid,
      });
      setGroups((prev) =>
        prev.map((g) => (g.id === activeGroup.id ? { ...g, aiCount: g.aiCount + 1 } : g))
      );
      return;
    }

    const newAI: GroupAI = {
      id: payload.handle,
      groupId: activeGroup.id,
      modelId: payload.modelId,
      handle: payload.handle,
      displayName: payload.displayName,
      systemPrompt: payload.systemPrompt,
      addedBy: 'local-preview',
      createdAt: new Date(),
    };
    setPreviewState((prev) => ({
      ...prev,
      groups: prev.groups.map((g) =>
        g.id === activeGroup.id ? { ...g, aiCount: g.aiCount + 1 } : g
      ),
      ais: {
        ...prev.ais,
        [activeGroup.id]: [...(prev.ais[activeGroup.id] || []), newAI],
      },
    }));
  };

  const handleEditAI = async (
    ai: GroupAI,
    updates: { displayName: string; systemPrompt: string }
  ) => {
    if (!activeGroup) return;
    if (user) {
      await updateGroupAI(activeGroup.id, ai.handle, updates);
      return;
    }
    setPreviewState((prev) => ({
      ...prev,
      ais: {
        ...prev.ais,
        [activeGroup.id]: (prev.ais[activeGroup.id] || []).map((item) =>
          item.handle === ai.handle ? { ...item, ...updates } : item
        ),
      },
    }));
  };

  const handleRemoveAI = async (ai: GroupAI) => {
    if (!activeGroup) return;
    if (user) {
      await removeAIFromGroup(activeGroup.id, ai.handle);
      setGroups((prev) =>
        prev.map((g) =>
          g.id === activeGroup.id ? { ...g, aiCount: Math.max(0, g.aiCount - 1) } : g
        )
      );
      return;
    }
    setPreviewState((prev) => ({
      ...prev,
      groups: prev.groups.map((g) =>
        g.id === activeGroup.id ? { ...g, aiCount: Math.max(0, g.aiCount - 1) } : g
      ),
      ais: {
        ...prev.ais,
        [activeGroup.id]: (prev.ais[activeGroup.id] || []).filter(
          (item) => item.handle !== ai.handle
        ),
      },
    }));
  };

  const handleSaveGroupSettings = async (updates: {
    name: string;
    description: string;
    visibility: GroupVisibility;
  }) => {
    if (!activeGroup) return;
    if (user) {
      await updateGroupDetails(activeGroup.id, updates);
      setGroups((prev) =>
        prev.map((g) => (g.id === activeGroup.id ? { ...g, ...updates } : g))
      );
      return;
    }
    setPreviewState((prev) => ({
      ...prev,
      groups: prev.groups.map((g) => (g.id === activeGroup.id ? { ...g, ...updates } : g)),
    }));
  };

  const handleDeleteGroup = async () => {
    if (!activeGroup) return;
    if (user) {
      await deleteGroupById(activeGroup.id);
      const next = groups.filter((g) => g.id !== activeGroup.id);
      setGroups(next);
      setActiveGroupId(next[0]?.id || null);
      return;
    }
    const next = previewState.groups.filter((g) => g.id !== activeGroup.id);
    setPreviewState((prev) => ({ ...prev, groups: next }));
    setActiveGroupId(next[0]?.id || null);
  };

  const handleSendMessage = async (text: string) => {
    if (!activeGroup) return;
    setNotice(null);

    const routing = resolveMentionedAIs(text, activeAIs);

    // Local preview mode: store message locally & show honest routing notice (no fake AI replies)
    if (!user) {
      const msg: GroupMessage = {
        id: generateDocId('msg'),
        groupId: activeGroup.id,
        senderType: 'user',
        senderId: 'local-preview',
        senderName: displayName,
        modelId: '',
        targetHandles: routing.tokens,
        content: text,
        createdAt: new Date(),
      };
      setPreviewState((prev) => ({
        ...prev,
        groups: prev.groups.map((g) =>
          g.id === activeGroup.id ? { ...g, messageCount: g.messageCount + 1 } : g
        ),
        messages: {
          ...prev.messages,
          [activeGroup.id]: [...(prev.messages[activeGroup.id] || []), msg],
        },
      }));
      if (routing.targets.length > 0) {
        setNotice({
          kind: 'info',
          text: `Routing matched ${routing.targets
            .map((a) => `@${a.handle}`)
            .join(', ')}. Sign in with Google to stream live OpenRouter replies.`,
          cta: 'signin',
        });
      }
      return;
    }

    // Authenticated Firestore message save
    await createGroupMessage({
      groupId: activeGroup.id,
      senderType: 'user',
      senderId: user.uid,
      senderName: displayName,
      modelId: '',
      targetHandles: routing.tokens,
      content: text,
    });

    if (routing.targets.length === 0) return;

    const historyForContext = [
      ...activeMessages.map((m) => ({
        senderType: m.senderType,
        senderName: m.senderName,
        content: m.content,
      })),
      { senderType: 'user' as const, senderName: displayName, content: text },
    ];

    const idToken = await user.getIdToken();

    // Stream every targeted AI concurrently in parallel
    await Promise.all(
      routing.targets.map(async (ai) => {
        setStreamingReplies((prev) => ({
          ...prev,
          [ai.handle]: {
            handle: ai.handle,
            displayName: ai.displayName,
            modelId: ai.modelId,
            content: '',
            status: 'streaming',
          },
        }));

        try {
          const res = await fetch('/api/chat', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${idToken}`,
            },
            body: JSON.stringify({
              modelId: ai.modelId,
              handle: ai.handle,
              displayName: ai.displayName,
              systemPrompt: ai.systemPrompt,
              history: historyForContext,
            }),
          });

          if (!res.ok || !res.body) {
            let errMsg = `OpenRouter error (HTTP ${res.status})`;
            let errCode = '';
            try {
              const errJson = (await res.json()) as { error?: string; message?: string };
              if (errJson.message) errMsg = errJson.message;
              if (errJson.error) errCode = errJson.error;
            } catch {
              // Ignore parse failure
            }
            if (errCode === 'OPENROUTER_KEY_MISSING') {
              setNotice({
                kind: 'error',
                text: errMsg,
                cta: 'credentials',
              });
            }
            setStreamingReplies((prev) => ({
              ...prev,
              [ai.handle]: {
                ...prev[ai.handle],
                status: 'error',
                errorMessage: errMsg,
              },
            }));
            return;
          }

          const reader = res.body.getReader();
          const decoder = new TextDecoder();
          let fullText = '';

          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            const chunk = decoder.decode(value, { stream: true });
            fullText += chunk;
            setStreamingReplies((prev) => ({
              ...prev,
              [ai.handle]: {
                ...prev[ai.handle],
                content: fullText,
                status: 'streaming',
              },
            }));
          }

          if (fullText.trim()) {
            await createGroupMessage({
              groupId: activeGroup.id,
              senderType: 'ai',
              senderId: user.uid,
              senderName: `@${ai.handle}`,
              modelId: ai.modelId,
              targetHandles: [],
              content: fullText,
            });
          }

          setStreamingReplies((prev) => {
            const next = { ...prev };
            delete next[ai.handle];
            return next;
          });
        } catch (err) {
          setStreamingReplies((prev) => ({
            ...prev,
            [ai.handle]: {
              ...prev[ai.handle],
              status: 'error',
              errorMessage: err instanceof Error ? err.message : 'Streaming failed.',
            },
          }));
        }
      })
    );
  };

  const handleAddFromDirectory = (model: OpenRouterModel) => {
    if (!activeGroup) {
      setShowCreateGroup(true);
      return;
    }
    setAddAIModalModel(model);
  };

  const renderSidebar = () => (
    <div className="flex flex-col h-full bg-white border-r border-slate-200">
      {/* Brand Lockup — clean single-line */}
      <div className="h-14 px-4 border-b border-slate-200 flex items-center justify-between gap-2 shrink-0">
        <button
          type="button"
          onClick={() => {
            setView('chat');
            setActiveGroupId(null);
            setSidebarOpen(false);
          }}
          className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 font-display"
        >
          Polylogue
        </button>
        <button
          type="button"
          onClick={() => setSidebarOpen(false)}
          aria-label="Close navigation menu"
          className="md:hidden p-1.5 text-slate-500 hover:text-slate-900 rounded-md"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Primary navigation */}
      <nav className="p-2.5 space-y-0.5 border-b border-slate-100 shrink-0" aria-label="Primary">
        <button
          type="button"
          onClick={() => {
            setView('chat');
            setSidebarOpen(false);
          }}
          className={`w-full flex items-center gap-2.5 px-3 py-2 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
            view === 'chat'
              ? 'bg-slate-100 text-slate-900'
              : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
          }`}
        >
          <MessageSquare className="w-4 h-4 shrink-0" />
          Rooms
        </button>
        <button
          type="button"
          onClick={() => {
            setView('models');
            setSidebarOpen(false);
          }}
          className={`w-full flex items-center gap-2.5 px-3 py-2 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
            view === 'models'
              ? 'bg-slate-100 text-slate-900'
              : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
          }`}
        >
          <Layers className="w-4 h-4 shrink-0" />
          Model directory
        </button>
        <button
          type="button"
          onClick={() => {
            setView('credentials');
            setSidebarOpen(false);
          }}
          className={`w-full flex items-center gap-2.5 px-3 py-2 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
            view === 'credentials'
              ? 'bg-slate-100 text-slate-900'
              : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
          }`}
        >
          <KeyRound className="w-4 h-4 shrink-0" />
          Credentials
        </button>
      </nav>

      {/* Groups Section */}
      <div className="flex-1 flex flex-col min-h-0 p-2.5 gap-2">
        <div className="flex items-center justify-between px-2 pt-1">
          <span className="text-xs font-medium text-slate-500">
            {isAuthenticated ? 'Shared rooms' : 'Preview rooms'}
          </span>
          <button
            type="button"
            onClick={() => {
              setShowCreateGroup(true);
              setSidebarOpen(false);
            }}
            aria-label="Create new group"
            className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-blue-700 hover:bg-blue-50 rounded-md transition-colors whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            New
          </button>
        </div>

        {displayedGroups.length > 3 ? (
          <div className="relative px-1">
            <Search
              className="w-3.5 h-3.5 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              aria-label="Filter rooms"
              value={groupFilter}
              onChange={(e) => setGroupFilter(e.target.value)}
              placeholder="Filter rooms..."
              className="w-full pl-8 pr-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-600"
            />
          </div>
        ) : null}

        <div className="flex-1 overflow-y-auto scroll-subtle space-y-0.5">
          {filteredGroups.length === 0 ? (
            <p className="px-3 py-4 text-xs text-slate-500">
              {isAuthenticated
                ? 'No rooms yet. Create one to invite AI models.'
                : 'No matching preview rooms.'}
            </p>
          ) : (
            filteredGroups.map((g) => {
              const selected = view === 'chat' && g.id === activeGroupId;
              return (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => selectGroup(g.id)}
                  className={`w-full text-left px-3 py-2 rounded-lg transition-colors space-y-0.5 ${
                    selected
                      ? 'bg-blue-50 text-blue-900'
                      : 'text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <div className="text-sm font-medium truncate">{g.name}</div>
                  <div className="text-[11px] text-slate-500 tabular-nums">
                    {g.aiCount} {g.aiCount === 1 ? 'AI' : 'AIs'}
                    <span aria-hidden="true"> · </span>
                    {g.id === PREVIEW_GROUP_ID
                      ? 'Sandbox'
                      : g.visibility === 'public'
                      ? 'Public'
                      : 'Private'}
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* Account Footer */}
      <div className="p-3 border-t border-slate-200 shrink-0">
        {user ? (
          <div className="space-y-2">
            {editingName ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleSaveName();
                }}
                className="flex items-center gap-1.5"
              >
                <input
                  aria-label="Your chat display name"
                  type="text"
                  value={nameDraft}
                  maxLength={60}
                  onChange={(e) => setNameDraft(e.target.value)}
                  autoFocus
                  className="flex-1 min-w-0 px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-md focus:outline-none focus:border-blue-600"
                />
                <button
                  type="submit"
                  className="px-2 py-1.5 text-xs font-medium text-white bg-blue-700 rounded-md"
                >
                  Save
                </button>
              </form>
            ) : (
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setNameDraft(displayName);
                    setEditingName(true);
                  }}
                  className="min-w-0 text-left group"
                  title="Click to edit your display name"
                >
                  <div className="text-xs font-semibold text-slate-900 truncate group-hover:text-blue-700">
                    {displayName}
                  </div>
                  <div className="text-[11px] text-slate-500 truncate">{user.email}</div>
                </button>
                <button
                  type="button"
                  onClick={() => void handleSignOut()}
                  aria-label="Sign out"
                  className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-md transition-colors shrink-0"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>
        ) : (
          <button
            type="button"
            onClick={() => void handleSignIn()}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
          >
            <LogIn className="w-4 h-4" />
            Sign in with Google
          </button>
        )}
      </div>
    </div>
  );

  return (
    <div className="h-screen w-screen overflow-hidden flex bg-slate-50">
      {/* Desktop Sidebar */}
      <aside className="hidden md:block w-64 shrink-0 h-full">{renderSidebar()}</aside>

      {/* Mobile Drawer */}
      {sidebarOpen ? (
        <div
          className="md:hidden fixed inset-0 z-40 flex bg-slate-900/35 backdrop-blur-[1px]"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setSidebarOpen(false);
          }}
        >
          <aside className="w-72 max-w-[85vw] h-full shadow-xl">{renderSidebar()}</aside>
        </div>
      ) : null}

      {/* Main Content Area */}
      <main className="flex-1 flex flex-col min-w-0 min-h-0">
        {/* Compact Mobile Header (< md only) */}
        <div className="md:hidden h-12 px-3 bg-white border-b border-slate-200 flex items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setSidebarOpen(true)}
            aria-label="Open navigation menu"
            className="p-2 text-slate-700 hover:bg-slate-100 rounded-lg"
          >
            <Menu className="w-5 h-5" />
          </button>
          <span className="font-display font-bold text-base text-slate-900 truncate">
            Polylogue
          </span>
          <button
            type="button"
            onClick={() => setShowCreateGroup(true)}
            aria-label="Create new group"
            className="p-2 text-blue-700 hover:bg-blue-50 rounded-lg"
          >
            <Plus className="w-5 h-5" />
          </button>
        </div>

        {view === 'models' ? (
          <ModelDirectory
            models={models}
            catalogSource={catalogSource}
            cacheAgeSeconds={cacheAgeSeconds}
            loading={loadingModels}
            activeGroupName={activeGroup?.name || null}
            onRefresh={() => void fetchModels(true)}
            onAddModel={handleAddFromDirectory}
          />
        ) : view === 'credentials' ? (
          <CredentialsPanel
            user={user}
            configStatus={configStatus}
            onSignIn={() => void handleSignIn()}
            onStatusChanged={() => void fetchConfigStatus()}
          />
        ) : activeGroup ? (
          <ChatWorkspace
            group={activeGroup}
            ais={activeAIs}
            messages={activeMessages}
            streamingReplies={streamingReplies}
            isLocalPreview={!isAuthenticated}
            isOwner={Boolean(user && activeGroup.ownerId === user.uid)}
            isAuthenticated={isAuthenticated}
            configStatus={configStatus}
            loadingRoom={loadingRoom}
            notice={notice}
            onClearNotice={() => setNotice(null)}
            onSendMessage={handleSendMessage}
            onOpenAddAI={() => setAddAIModalModel(null)}
            onEditAI={(ai) => setEditingAI(ai)}
            onOpenSettings={() => setShowSettings(true)}
            onOpenModels={() => setView('models')}
            onOpenCredentials={() => setView('credentials')}
            onSignIn={() => void handleSignIn()}
          />
        ) : (
          <WelcomeCanvas
            isAuthenticated={isAuthenticated}
            configStatus={configStatus}
            onCreateGroup={() => setShowCreateGroup(true)}
            onOpenModels={() => setView('models')}
            onOpenCredentials={() => setView('credentials')}
            onSignIn={() => void handleSignIn()}
          />
        )}
      </main>

      {/* Modals */}
      {showCreateGroup ? (
        <CreateGroupModal
          models={models}
          isAuthenticated={isAuthenticated}
          onClose={() => setShowCreateGroup(false)}
          onCreate={handleCreateGroup}
        />
      ) : null}

      {addAIModalModel !== undefined && activeGroup ? (
        <AddAIModal
          models={models}
          existingHandles={activeAIs.map((a) => a.handle)}
          initialModel={addAIModalModel}
          groupName={activeGroup.name}
          onClose={() => setAddAIModalModel(undefined)}
          onAdd={handleAddAI}
        />
      ) : null}

      {editingAI && activeGroup ? (
        <EditAIModal
          ai={editingAI}
          canDelete={
            !user ||
            editingAI.addedBy === user.uid ||
            activeGroup.ownerId === user.uid
          }
          onClose={() => setEditingAI(null)}
          onSave={(updates) => handleEditAI(editingAI, updates)}
          onRemove={() => handleRemoveAI(editingAI)}
        />
      ) : null}

      {showSettings && activeGroup ? (
        <GroupSettingsModal
          group={activeGroup}
          onClose={() => setShowSettings(false)}
          onSave={handleSaveGroupSettings}
          onDelete={handleDeleteGroup}
        />
      ) : null}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <WorkspaceApp />
    </ErrorBoundary>
  );
}
