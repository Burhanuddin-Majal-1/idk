export type GroupVisibility = 'public' | 'private';

export interface Group {
  id: string;
  name: string;
  description: string;
  ownerId: string;
  ownerName: string;
  visibility: GroupVisibility;
  aiCount: number;
  messageCount: number;
  createdAt?: Date | null;
  updatedAt?: Date | null;
}

export interface GroupMember {
  uid: string;
  displayName: string;
  role: 'owner' | 'member';
  joinedAt?: Date | null;
}

export interface GroupAI {
  id: string;
  groupId: string;
  modelId: string;
  handle: string;
  displayName: string;
  systemPrompt: string;
  addedBy: string;
  createdAt?: Date | null;
}

export interface GroupMessage {
  id: string;
  groupId: string;
  senderType: 'user' | 'ai';
  senderId: string;
  senderName: string;
  modelId: string;
  targetHandles: string[];
  content: string;
  createdAt?: Date | null;
}

export interface OpenRouterModel {
  id: string;
  name: string;
  provider: string;
  contextLength: number;
  promptPrice: string;
  completionPrice: string;
  isFree: boolean;
  description: string;
  suggestedHandle: string;
}

export interface StreamingReply {
  handle: string;
  displayName: string;
  modelId: string;
  content: string;
  status: 'streaming' | 'error' | 'done';
  errorMessage?: string;
}

export interface ServerConfigStatus {
  openRouterConfigured: boolean;
  source: 'env' | 'runtime' | 'none';
  rateLimitPerMinute: number;
  catalogCount: number;
  catalogSource: 'live' | 'curated';
  cacheAgeSeconds: number;
}

export interface CredentialStatus {
  configured: boolean;
  source: 'env' | 'runtime' | 'none';
  maskedKey: string | null;
  updatedAt: string | null;
  rateLimitPerMinute: number;
  activeBuckets: number;
  requestsLastMinute: number;
  catalogCount: number;
  catalogSource: 'live' | 'curated';
  cacheAgeSeconds: number;
  adminEmail: string;
}

export interface OpenRouterKeyInfo {
  label?: string;
  usage?: number;
  limit?: number | null;
  isFreeTier?: boolean;
}

export type AppView = 'chat' | 'models' | 'credentials';
