export const ID_PATTERN = /^[a-zA-Z0-9_-]+$/;
export const HANDLE_PATTERN = /^[a-z0-9][a-z0-9_-]*$/;
export const MODEL_ID_PATTERN = /^[a-zA-Z0-9._:/-]+$/;

export const MAX_GROUP_NAME = 80;
export const MAX_GROUP_DESCRIPTION = 240;
export const MAX_HANDLE_LENGTH = 24;
export const MAX_AI_DISPLAY_NAME = 80;
export const MAX_SYSTEM_PROMPT = 2000;
export const MAX_MESSAGE_CONTENT = 16000;
export const MAX_TARGET_HANDLES = 20;
export const MAX_DISPLAY_NAME = 60;

export function sanitizeHandle(raw: string): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/^@+/, '')
    .replace(/[^a-z0-9_-]/g, '')
    .replace(/^[-_]+/, '')
    .slice(0, MAX_HANDLE_LENGTH);
  return cleaned;
}

export function suggestHandleFromModelId(modelId: string): string {
  const segment = modelId.split('/').pop() || modelId;
  const base = segment
    .replace(/:free$/i, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .slice(0, 14);
  if (!base || !/^[a-z0-9]/.test(base)) return 'assistant';
  return base;
}

export function extractMentionTokens(text: string): string[] {
  const tokens: string[] = [];
  const seen = new Set<string>();
  const regex = /(?:^|[\s(])@([a-zA-Z0-9_-]+)/g;
  let match: RegExpExecArray | null = null;
  while ((match = regex.exec(text)) !== null) {
    const token = match[1].toLowerCase();
    if (!seen.has(token)) {
      seen.add(token);
      tokens.push(token);
    }
  }
  return tokens.slice(0, MAX_TARGET_HANDLES);
}

export function resolveMentionedAIs<T extends { handle: string }>(
  text: string,
  groupAIs: T[]
): { isAll: boolean; targets: T[]; tokens: string[] } {
  const tokens = extractMentionTokens(text);
  if (tokens.includes('all')) {
    return {
      isAll: true,
      targets: [...groupAIs],
      tokens: ['all'],
    };
  }
  if (tokens.length === 0) {
    return { isAll: false, targets: [], tokens: [] };
  }
  const tokenSet = new Set(tokens);
  const targets = groupAIs.filter((ai) => tokenSet.has(ai.handle.toLowerCase()));
  return {
    isAll: false,
    targets,
    tokens: targets.map((ai) => ai.handle.toLowerCase()),
  };
}

export interface ActiveMentionQuery {
  query: string;
  startIndex: number;
  endIndex: number;
}

export function getActiveMentionQuery(
  text: string,
  caretPos?: number
): ActiveMentionQuery | null {
  const cursor = typeof caretPos === 'number' ? caretPos : text.length;
  const before = text.slice(0, cursor);
  const match = /(^|[\s(])@([a-zA-Z0-9_-]*)$/.exec(before);
  if (!match) return null;
  const prefixLen = match[1].length;
  return {
    query: match[2].toLowerCase(),
    startIndex: match.index + prefixLen,
    endIndex: cursor,
  };
}

export function replaceActiveMention(
  text: string,
  handle: string,
  caretPos?: number
): { nextText: string; nextCaret: number } {
  const active = getActiveMentionQuery(text, caretPos);
  const cleanHandle = sanitizeHandle(handle) || 'all';
  if (!active) {
    const spacer = text.length > 0 && !/\s$/.test(text) ? ' ' : '';
    const nextText = `${text}${spacer}@${cleanHandle} `;
    return { nextText, nextCaret: nextText.length };
  }
  const before = text.slice(0, active.startIndex);
  const after = text.slice(active.endIndex);
  const insertion = `@${cleanHandle} `;
  const nextText = `${before}${insertion}${after.replace(/^\s/, '')}`;
  return { nextText, nextCaret: before.length + insertion.length };
}

export interface ContextMessageInput {
  senderType: 'user' | 'ai';
  senderName: string;
  content: string;
}

export interface ChatCompletionMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export function buildGroupChatContext(
  ai: { handle: string; displayName: string; systemPrompt: string },
  history: ContextMessageInput[],
  maxMessages = 24
): ChatCompletionMessage[] {
  const trimmedHistory = history.slice(-Math.max(1, maxMessages));
  const ownTag = `@${ai.handle.toLowerCase()}`;
  const baseInstructions = ai.systemPrompt.trim() || 'You are a helpful AI participating in a multi-AI group chat. Keep responses clear, concise, and grounded.';
  const systemMessage: ChatCompletionMessage = {
    role: 'system',
    content: `${baseInstructions}\n\nYour handle in this group chat is @${ai.handle} (${ai.displayName}). Other human participants and AI models are also in the room. Address the latest question directly and do not prefix your response with your own handle.`,
  };

  const formatted: ChatCompletionMessage[] = trimmedHistory.map((msg) => {
    const isSelf =
      msg.senderType === 'ai' && msg.senderName.trim().toLowerCase() === ownTag;
    if (isSelf) {
      return {
        role: 'assistant',
        content: msg.content,
      };
    }
    return {
      role: 'user',
      content: `[${msg.senderName}]: ${msg.content}`,
    };
  });

  return [systemMessage, ...formatted];
}

export function formatPricingPerMillion(pricePerToken?: string | number | null): string {
  if (pricePerToken === undefined || pricePerToken === null || pricePerToken === '') {
    return 'Free';
  }
  const num = Number(pricePerToken);
  if (!Number.isFinite(num) || num <= 0) return 'Free';
  const perMillion = num * 1_000_000;
  if (perMillion < 0.01) return '<$0.01 / 1M';
  if (perMillion >= 10) return `$${perMillion.toFixed(1)} / 1M`;
  return `$${perMillion.toFixed(2)} / 1M`;
}

export function formatContextWindow(tokens?: number): string {
  if (!tokens || !Number.isFinite(tokens) || tokens <= 0) return '—';
  if (tokens >= 1_000_000) return `${(tokens / 1_000_000).toFixed(tokens % 1_000_000 === 0 ? 0 : 1)}M`;
  if (tokens >= 1000) return `${Math.round(tokens / 1000)}K`;
  return String(tokens);
}

export function validateModelId(modelId: string): boolean {
  const trimmed = modelId.trim();
  return trimmed.length >= 3 && trimmed.length <= 120 && MODEL_ID_PATTERN.test(trimmed);
}

export function validateGroupName(name: string): string | null {
  const trimmed = name.trim();
  if (!trimmed) return 'Enter a group name.';
  if (trimmed.length > MAX_GROUP_NAME) return `Keep the name under ${MAX_GROUP_NAME} characters.`;
  return null;
}

export function validateAIHandle(handle: string, existingHandles: string[]): string | null {
  const normalized = sanitizeHandle(handle);
  if (!normalized) return 'Use letters, numbers, hyphens, or underscores for the @handle.';
  if (normalized === 'all') return 'The handle @all is reserved for broadcasting to every AI.';
  if (!HANDLE_PATTERN.test(normalized)) return 'Handle must start with a letter or number.';
  if (existingHandles.some((h) => h.toLowerCase() === normalized)) {
    return `@${normalized} is already in this group.`;
  }
  return null;
}

export function generateDocId(prefix = 'id'): string {
  const cleanPrefix = prefix.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 12) || 'id';
  const rand =
    typeof globalThis.crypto?.randomUUID === 'function'
      ? globalThis.crypto.randomUUID().replace(/-/g, '').slice(0, 16)
      : Math.random().toString(36).slice(2, 14);
  return `${cleanPrefix}_${rand}`;
}

export function getProviderAccentIndex(provider: string): number {
  let hash = 0;
  for (let i = 0; i < provider.length; i += 1) {
    hash = (hash * 31 + provider.charCodeAt(i)) % 6;
  }
  return Math.abs(hash);
}

export function getModelInitials(name: string): string {
  const parts = name
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'AI';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}
