import React, { useEffect, useMemo, useState } from 'react';
import { Trash2, X } from 'lucide-react';
import type { Group, GroupAI, GroupVisibility, OpenRouterModel } from '../types';
import {
  formatContextWindow,
  formatPricingPerMillion,
  MAX_AI_DISPLAY_NAME,
  MAX_GROUP_DESCRIPTION,
  MAX_GROUP_NAME,
  MAX_HANDLE_LENGTH,
  MAX_SYSTEM_PROMPT,
  sanitizeHandle,
  suggestHandleFromModelId,
  validateAIHandle,
  validateGroupName,
  validateModelId,
} from '../utils/mentions';

function ModalFrame({
  title,
  subtitle,
  onClose,
  children,
}: {
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/35 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className="w-full max-w-lg bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden">
        <div className="flex items-start justify-between gap-4 px-5 py-4 border-b border-slate-200">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-slate-900">{title}</h2>
            {subtitle ? <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p> : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={`Close ${title}`}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5 max-h-[80vh] overflow-y-auto scroll-subtle">{children}</div>
      </div>
    </div>
  );
}

export function CreateGroupModal({
  models,
  isAuthenticated,
  onClose,
  onCreate,
}: {
  models: OpenRouterModel[];
  isAuthenticated: boolean;
  onClose: () => void;
  onCreate: (payload: {
    name: string;
    description: string;
    visibility: GroupVisibility;
    starterModels: OpenRouterModel[];
  }) => Promise<void>;
}) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [visibility, setVisibility] = useState<GroupVisibility>('public');
  const [selectedIds, setSelectedIds] = useState<string[]>(() =>
    models.filter((m) => m.isFree).slice(0, 2).map((m) => m.id)
  );
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const starterChoices = useMemo(() => {
    const free = models.filter((m) => m.isFree).slice(0, 3);
    const paid = models.filter((m) => !m.isFree).slice(0, 3);
    const combined = [...free, ...paid];
    return combined.length > 0 ? combined : models.slice(0, 6);
  }, [models]);

  const toggleModel = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : prev.length >= 6 ? prev : [...prev, id]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const validationError = validateGroupName(name);
    if (validationError) {
      setError(validationError);
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      const starterModels = models.filter((m) => selectedIds.includes(m.id));
      await onCreate({
        name: name.trim(),
        description: description.trim(),
        visibility,
        starterModels,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create group.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalFrame
      title="Create a group"
      subtitle={
        isAuthenticated
          ? 'Synced in real time via Firestore so anyone invited can collaborate.'
          : 'Creates a local preview room in this browser session.'
      }
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-1.5">
          <label htmlFor="group-name-input" className="block text-sm font-medium text-slate-700">
            Group name
          </label>
          <input
            id="group-name-input"
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={MAX_GROUP_NAME}
            placeholder="e.g. Product Architecture Review"
            autoFocus
            className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="group-desc-input" className="block text-sm font-medium text-slate-700">
            Topic <span className="text-slate-400 font-normal">(optional)</span>
          </label>
          <textarea
            id="group-desc-input"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            maxLength={MAX_GROUP_DESCRIPTION}
            rows={2}
            placeholder="Briefly describe what this group collaborates on..."
            className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 resize-none"
          />
        </div>

        <div className="space-y-1.5">
          <span className="block text-sm font-medium text-slate-700">Room visibility</span>
          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setVisibility('public')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                visibility === 'public'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Public room
            </button>
            <button
              type="button"
              onClick={() => setVisibility('private')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                visibility === 'private'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Private room
            </button>
          </div>
          <p className="text-xs text-slate-500">
            {visibility === 'public'
              ? 'Signed-in users can discover this room and mention its AIs.'
              : 'Only you can open and manage this room.'}
          </p>
        </div>

        {starterChoices.length > 0 ? (
          <div className="space-y-2 pt-1">
            <div className="flex items-baseline justify-between">
              <span className="text-sm font-medium text-slate-700">Starter AI models</span>
              <span className="text-xs text-slate-500 tabular-nums">
                {selectedIds.length} selected
              </span>
            </div>
            <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg overflow-hidden">
              {starterChoices.map((model) => {
                const checked = selectedIds.includes(model.id);
                return (
                  <label
                    key={model.id}
                    className={`flex items-center gap-3 px-3 py-2.5 cursor-pointer transition-colors ${
                      checked ? 'bg-blue-50/60' : 'hover:bg-slate-50'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleModel(model.id)}
                      className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-medium text-slate-900 truncate">
                          {model.name}
                        </span>
                        <span className="text-xs font-mono text-slate-500 shrink-0">
                          @{model.suggestedHandle}
                        </span>
                      </div>
                      <div className="text-xs text-slate-500 truncate">
                        {model.provider} · {formatPricingPerMillion(model.promptPrice)} ·{' '}
                        {formatContextWindow(model.contextLength)} ctx
                      </div>
                    </div>
                  </label>
                );
              })}
            </div>
          </div>
        ) : null}

        {error ? (
          <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
            {error}
          </p>
        ) : null}

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg transition-colors"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
          >
            {submitting ? 'Creating...' : 'Create group'}
          </button>
        </div>
      </form>
    </ModalFrame>
  );
}

export function AddAIModal({
  models,
  existingHandles,
  initialModel,
  groupName,
  onClose,
  onAdd,
}: {
  models: OpenRouterModel[];
  existingHandles: string[];
  initialModel?: OpenRouterModel | null;
  groupName: string;
  onClose: () => void;
  onAdd: (payload: {
    modelId: string;
    handle: string;
    displayName: string;
    systemPrompt: string;
  }) => Promise<void>;
}) {
  const defaultModel = initialModel || models[0];
  const [search, setSearch] = useState('');
  const [modelId, setModelId] = useState(defaultModel?.id || '');
  const [customModelMode, setCustomModelMode] = useState(false);
  const [handle, setHandle] = useState(
    defaultModel ? defaultModel.suggestedHandle : 'assistant'
  );
  const [displayName, setDisplayName] = useState(defaultModel?.name || '');
  const [systemPrompt, setSystemPrompt] = useState(
    'You are a thoughtful contributor in a multi-AI group chat. Be concise, direct, and build on what others said.'
  );
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const filteredModels = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return models.slice(0, 80);
    return models
      .filter(
        (m) =>
          m.name.toLowerCase().includes(q) ||
          m.id.toLowerCase().includes(q) ||
          m.provider.toLowerCase().includes(q)
      )
      .slice(0, 80);
  }, [models, search]);

  const handleSelectModel = (id: string) => {
    setModelId(id);
    const found = models.find((m) => m.id === id);
    if (found) {
      setDisplayName(found.name);
      const base = found.suggestedHandle;
      if (!existingHandles.includes(base)) {
        setHandle(base);
      } else {
        let suffix = 2;
        while (existingHandles.includes(`${base}${suffix}`) && suffix < 99) {
          suffix += 1;
        }
        setHandle(`${base}${suffix}`);
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanModelId = modelId.trim();
    if (!validateModelId(cleanModelId)) {
      setError('Enter a valid OpenRouter model ID (for example: openai/gpt-4o-mini).');
      return;
    }
    const handleErr = validateAIHandle(handle, existingHandles);
    if (handleErr) {
      setError(handleErr);
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      await onAdd({
        modelId: cleanModelId,
        handle: sanitizeHandle(handle),
        displayName: (displayName.trim() || cleanModelId).slice(0, MAX_AI_DISPLAY_NAME),
        systemPrompt: systemPrompt.trim().slice(0, MAX_SYSTEM_PROMPT),
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add AI to group.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalFrame
      title="Add AI to group"
      subtitle={`Joining ${groupName}. Summon it anytime with @${sanitizeHandle(handle) || 'handle'}.`}
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm font-medium text-slate-700">OpenRouter model</span>
          <button
            type="button"
            onClick={() => setCustomModelMode((v) => !v)}
            className="text-xs font-medium text-blue-700 hover:underline whitespace-nowrap"
          >
            {customModelMode ? 'Pick from catalog' : 'Enter custom model ID'}
          </button>
        </div>

        {customModelMode ? (
          <input
            aria-label="Custom OpenRouter model ID"
            type="text"
            value={modelId}
            onChange={(e) => {
              setModelId(e.target.value);
              const suggested = suggestHandleFromModelId(e.target.value);
              if (!handle) setHandle(suggested);
            }}
            placeholder="e.g. anthropic/claude-sonnet-4"
            className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
          />
        ) : (
          <div className="space-y-2">
            <input
              aria-label="Filter models"
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter by model name, provider, or ID..."
              className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-600"
            />
            <select
              aria-label="Select OpenRouter model"
              value={modelId}
              onChange={(e) => handleSelectModel(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            >
              {filteredModels.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} ({m.isFree ? 'Free' : formatPricingPerMillion(m.promptPrice)}) — {m.id}
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <label htmlFor="ai-handle-input" className="block text-sm font-medium text-slate-700">
              Mention handle
            </label>
            <div className="relative">
              <span
                className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 font-mono text-sm"
                aria-hidden="true"
              >
                @
              </span>
              <input
                id="ai-handle-input"
                type="text"
                value={handle}
                maxLength={MAX_HANDLE_LENGTH}
                onChange={(e) => setHandle(sanitizeHandle(e.target.value))}
                placeholder="claude"
                className="w-full pl-7 pr-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="ai-display-input" className="block text-sm font-medium text-slate-700">
              Display name
            </label>
            <input
              id="ai-display-input"
              type="text"
              value={displayName}
              maxLength={MAX_AI_DISPLAY_NAME}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Claude Sonnet"
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="ai-prompt-input" className="block text-sm font-medium text-slate-700">
            Role instructions <span className="text-slate-400 font-normal">(optional)</span>
          </label>
          <textarea
            id="ai-prompt-input"
            value={systemPrompt}
            maxLength={MAX_SYSTEM_PROMPT}
            onChange={(e) => setSystemPrompt(e.target.value)}
            rows={3}
            className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 resize-none"
          />
        </div>

        {error ? (
          <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
            {error}
          </p>
        ) : null}

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg transition-colors"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
          >
            {submitting ? 'Adding...' : 'Add AI'}
          </button>
        </div>
      </form>
    </ModalFrame>
  );
}

export function EditAIModal({
  ai,
  canDelete,
  onClose,
  onSave,
  onRemove,
}: {
  ai: GroupAI;
  canDelete: boolean;
  onClose: () => void;
  onSave: (updates: { displayName: string; systemPrompt: string }) => Promise<void>;
  onRemove: () => Promise<void>;
}) {
  const [displayName, setDisplayName] = useState(ai.displayName);
  const [systemPrompt, setSystemPrompt] = useState(ai.systemPrompt);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await onSave({
        displayName: (displayName.trim() || ai.handle).slice(0, MAX_AI_DISPLAY_NAME),
        systemPrompt: systemPrompt.trim().slice(0, MAX_SYSTEM_PROMPT),
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update AI.');
    } finally {
      setBusy(false);
    }
  };

  const handleRemove = async () => {
    setBusy(true);
    setError(null);
    try {
      await onRemove();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not remove AI.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <ModalFrame
      title={`Edit @${ai.handle}`}
      subtitle={ai.modelId}
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-1.5">
          <label htmlFor="edit-ai-name" className="block text-sm font-medium text-slate-700">
            Display name
          </label>
          <input
            id="edit-ai-name"
            type="text"
            value={displayName}
            maxLength={MAX_AI_DISPLAY_NAME}
            onChange={(e) => setDisplayName(e.target.value)}
            className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="edit-ai-prompt" className="block text-sm font-medium text-slate-700">
            Role instructions
          </label>
          <textarea
            id="edit-ai-prompt"
            value={systemPrompt}
            maxLength={MAX_SYSTEM_PROMPT}
            onChange={(e) => setSystemPrompt(e.target.value)}
            rows={4}
            className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 resize-none"
          />
        </div>

        {error ? (
          <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
            {error}
          </p>
        ) : null}

        <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
          {canDelete ? (
            <button
              type="button"
              disabled={busy}
              onClick={handleRemove}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-red-700 hover:bg-red-50 rounded-lg transition-colors"
            >
              <Trash2 className="w-4 h-4" />
              Remove
            </button>
          ) : (
            <span />
          )}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg transition-colors"
            >
              Save changes
            </button>
          </div>
        </div>
      </form>
    </ModalFrame>
  );
}

export function GroupSettingsModal({
  group,
  onClose,
  onSave,
  onDelete,
}: {
  group: Group;
  onClose: () => void;
  onSave: (updates: { name: string; description: string; visibility: GroupVisibility }) => Promise<void>;
  onDelete: () => Promise<void>;
}) {
  const [name, setName] = useState(group.name);
  const [description, setDescription] = useState(group.description);
  const [visibility, setVisibility] = useState<GroupVisibility>(group.visibility);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const validationErr = validateGroupName(name);
    if (validationErr) {
      setError(validationErr);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onSave({ name: name.trim(), description: description.trim(), visibility });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update group settings.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <ModalFrame title="Group settings" subtitle={group.name} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-1.5">
          <label htmlFor="settings-group-name" className="block text-sm font-medium text-slate-700">
            Group name
          </label>
          <input
            id="settings-group-name"
            type="text"
            value={name}
            maxLength={MAX_GROUP_NAME}
            onChange={(e) => setName(e.target.value)}
            className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="settings-group-desc" className="block text-sm font-medium text-slate-700">
            Topic
          </label>
          <textarea
            id="settings-group-desc"
            value={description}
            maxLength={MAX_GROUP_DESCRIPTION}
            onChange={(e) => setDescription(e.target.value)}
            rows={2}
            className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 resize-none"
          />
        </div>

        <div className="space-y-1.5">
          <span className="block text-sm font-medium text-slate-700">Visibility</span>
          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setVisibility('public')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                visibility === 'public' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              Public room
            </button>
            <button
              type="button"
              onClick={() => setVisibility('private')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                visibility === 'private' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              Private room
            </button>
          </div>
        </div>

        {error ? (
          <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
            {error}
          </p>
        ) : null}

        <div className="flex items-center justify-between gap-2 pt-3 border-t border-slate-100">
          {confirmDelete ? (
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await onDelete();
                  onClose();
                } catch (err) {
                  setError(err instanceof Error ? err.message : 'Could not delete group.');
                  setBusy(false);
                }
              }}
              className="px-3 py-2 text-sm font-medium text-white bg-red-600 hover:bg-red-700 rounded-lg transition-colors whitespace-nowrap"
            >
              Confirm delete
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-red-700 hover:bg-red-50 rounded-lg transition-colors whitespace-nowrap"
            >
              <Trash2 className="w-4 h-4" />
              Delete group
            </button>
          )}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg transition-colors"
            >
              Save
            </button>
          </div>
        </div>
      </form>
    </ModalFrame>
  );
}
