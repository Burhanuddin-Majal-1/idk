import crypto from 'crypto';

export interface RateLimitDecision {
  allowed: boolean;
  remaining: number;
  resetMs: number;
  retryAfterSeconds: number;
}

export class SlidingWindowRateLimiter {
  private readonly windowMs: number;
  private readonly maxRequests: number;
  private readonly buckets: Map<string, number[]> = new Map();

  constructor(maxRequests = 20, windowMs = 60_000) {
    this.maxRequests = Math.max(1, maxRequests);
    this.windowMs = Math.max(1000, windowMs);
  }

  check(key: string, now = Date.now()): RateLimitDecision {
    const bucketKey = key || 'anonymous';
    const cutoff = now - this.windowMs;
    const prev = this.buckets.get(bucketKey) || [];
    const active = prev.filter((ts) => ts > cutoff);

    if (active.length >= this.maxRequests) {
      const oldest = active[0];
      const resetMs = Math.max(0, oldest + this.windowMs - now);
      this.buckets.set(bucketKey, active);
      return {
        allowed: false,
        remaining: 0,
        resetMs,
        retryAfterSeconds: Math.max(1, Math.ceil(resetMs / 1000)),
      };
    }

    active.push(now);
    this.buckets.set(bucketKey, active);

    // Opportunistically prune idle buckets when map grows large
    if (this.buckets.size > 2000) {
      this.prune(now);
    }

    return {
      allowed: true,
      remaining: Math.max(0, this.maxRequests - active.length),
      resetMs: this.windowMs,
      retryAfterSeconds: 0,
    };
  }

  prune(now = Date.now()): void {
    const cutoff = now - this.windowMs;
    for (const [k, timestamps] of this.buckets.entries()) {
      const active = timestamps.filter((ts) => ts > cutoff);
      if (active.length === 0) {
        this.buckets.delete(k);
      } else {
        this.buckets.set(k, active);
      }
    }
  }

  stats(now = Date.now()): { activeBuckets: number; requestsLastMinute: number; limitPerMinute: number } {
    this.prune(now);
    let requestsLastMinute = 0;
    for (const timestamps of this.buckets.values()) {
      requestsLastMinute += timestamps.length;
    }
    return {
      activeBuckets: this.buckets.size,
      requestsLastMinute,
      limitPerMinute: this.maxRequests,
    };
  }
}

export function maskApiKey(key: string | null | undefined): string | null {
  if (!key) return null;
  const trimmed = key.trim();
  if (trimmed.length < 10) return '••••••••';
  const prefix = trimmed.slice(0, 8);
  const suffix = trimmed.slice(-4);
  return `${prefix}••••••••${suffix}`;
}

export function isValidOpenRouterKeyFormat(key: unknown): key is string {
  if (typeof key !== 'string') return false;
  const trimmed = key.trim();
  return /^sk-or-[a-zA-Z0-9_-]{12,240}$/.test(trimmed);
}

export function safeEqualString(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function suggestHandleServer(modelId: string): string {
  const segment = modelId.split('/').pop() || modelId;
  const base = segment
    .replace(/:free$/i, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .slice(0, 14);
  return base && /^[a-z0-9]/.test(base) ? base : 'assistant';
}

export interface NormalizedModel {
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

export const CURATED_OPENROUTER_MODELS: NormalizedModel[] = [
  {
    id: 'meta-llama/llama-3.3-70b-instruct:free',
    name: 'Llama 3.3 70B Instruct',
    provider: 'Meta',
    contextLength: 131072,
    promptPrice: '0',
    completionPrice: '0',
    isFree: true,
    description: 'High-capability open-weights model suited for fast group brainstorming and reasoning.',
    suggestedHandle: 'llama33',
  },
  {
    id: 'deepseek/deepseek-r1:free',
    name: 'DeepSeek R1',
    provider: 'DeepSeek',
    contextLength: 163840,
    promptPrice: '0',
    completionPrice: '0',
    isFree: true,
    description: 'Strong multi-step reasoning model available on the OpenRouter free tier.',
    suggestedHandle: 'deepseekr1',
  },
  {
    id: 'google/gemini-2.0-flash-exp:free',
    name: 'Gemini 2.0 Flash',
    provider: 'Google',
    contextLength: 1048576,
    promptPrice: '0',
    completionPrice: '0',
    isFree: true,
    description: 'Ultra-long context model ideal for summarizing active group conversations.',
    suggestedHandle: 'gemini',
  },
  {
    id: 'mistralai/mistral-small-3.1-24b-instruct:free',
    name: 'Mistral Small 3.1 24B',
    provider: 'Mistral',
    contextLength: 128000,
    promptPrice: '0',
    completionPrice: '0',
    isFree: true,
    description: 'Crisp, low-latency instruction model with balanced multilingual quality.',
    suggestedHandle: 'mistral',
  },
  {
    id: 'anthropic/claude-sonnet-4',
    name: 'Claude Sonnet 4',
    provider: 'Anthropic',
    contextLength: 200000,
    promptPrice: '0.000003',
    completionPrice: '0.000015',
    isFree: false,
    description: 'Balanced coding, architecture, and clear editorial prose for group reviews.',
    suggestedHandle: 'claude',
  },
  {
    id: 'openai/gpt-4o-mini',
    name: 'GPT-4o mini',
    provider: 'OpenAI',
    contextLength: 128000,
    promptPrice: '0.00000015',
    completionPrice: '0.0000006',
    isFree: false,
    description: 'Fast, cost-efficient model for everyday Q&A and high-volume @all rooms.',
    suggestedHandle: 'gpt4omini',
  },
  {
    id: 'openai/gpt-4o',
    name: 'GPT-4o',
    provider: 'OpenAI',
    contextLength: 128000,
    promptPrice: '0.0000025',
    completionPrice: '0.00001',
    isFree: false,
    description: 'Generalist frontier model across analysis, writing, and technical problem solving.',
    suggestedHandle: 'gpt4o',
  },
  {
    id: 'qwen/qwen-2.5-coder-32b-instruct:free',
    name: 'Qwen 2.5 Coder 32B',
    provider: 'Qwen',
    contextLength: 32768,
    promptPrice: '0',
    completionPrice: '0',
    isFree: true,
    description: 'Dedicated code generation and debugging model on the free tier.',
    suggestedHandle: 'qwen',
  },
  {
    id: 'x-ai/grok-3-mini-beta',
    name: 'Grok 3 Mini',
    provider: 'xAI',
    contextLength: 131072,
    promptPrice: '0.0000003',
    completionPrice: '0.0000005',
    isFree: false,
    description: 'Compact reasoning model with sharp direct answers.',
    suggestedHandle: 'grok',
  },
  {
    id: 'google/gemini-2.5-pro-preview',
    name: 'Gemini 2.5 Pro',
    provider: 'Google',
    contextLength: 1048576,
    promptPrice: '0.00000125',
    completionPrice: '0.00001',
    isFree: false,
    description: 'Deep synthesis and coding model with a 1M token context window.',
    suggestedHandle: 'gemini25pro',
  },
];
