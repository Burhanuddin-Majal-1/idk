import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { initializeApp, getApps, getApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import {
  CURATED_OPENROUTER_MODELS,
  SlidingWindowRateLimiter,
  isValidOpenRouterKeyFormat,
  maskApiKey,
  safeEqualString,
  suggestHandleServer,
  type NormalizedModel,
} from './server/security.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const ADMIN_EMAIL = (process.env.ADMIN_EMAIL || 'thatonebirdguy52@gmail.com').trim().toLowerCase();
const RATE_LIMIT_PER_MINUTE = Math.max(
  1,
  Math.min(200, Number(process.env.RATE_LIMIT_PER_MINUTE || 20))
);
const MODEL_CACHE_TTL_MS = 60 * 60 * 1000; // 1 hour

// Read firebase project ID without relying on static JSON import assertions
let firebaseProjectId = '';
try {
  const cfgPath = path.join(__dirname, 'firebase-applet-config.json');
  if (fs.existsSync(cfgPath)) {
    const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
    if (typeof parsed.projectId === 'string') {
      firebaseProjectId = parsed.projectId;
    }
  }
} catch {
  firebaseProjectId = '';
}

if (firebaseProjectId) {
  if (!getApps().length) {
    initializeApp({ projectId: firebaseProjectId });
  } else {
    getApp();
  }
}

// Runtime OpenRouter credential override held strictly in server memory.
// Prefer process.env.OPENROUTER_API_KEY in Vercel / Settings -> Secrets for durability.
let runtimeOpenRouterKey: string | null = null;
let runtimeKeyUpdatedAt: string | null = null;

function getActiveOpenRouterKey(): { key: string | null; source: 'env' | 'runtime' | 'none' } {
  const envKey = process.env.OPENROUTER_API_KEY?.trim();
  if (runtimeOpenRouterKey) {
    return { key: runtimeOpenRouterKey, source: 'runtime' };
  }
  if (envKey) {
    return { key: envKey, source: 'env' };
  }
  return { key: null, source: 'none' };
}

// 1-hour cached OpenRouter model catalog
let modelCache: {
  models: NormalizedModel[];
  source: 'live' | 'curated';
  fetchedAt: number;
} = {
  models: CURATED_OPENROUTER_MODELS,
  source: 'curated',
  fetchedAt: 0,
};

async function loadOpenRouterModels(force = false): Promise<{
  models: NormalizedModel[];
  source: 'live' | 'curated';
  cacheAgeSeconds: number;
}> {
  const now = Date.now();
  if (!force && modelCache.fetchedAt > 0 && now - modelCache.fetchedAt < MODEL_CACHE_TTL_MS) {
    return {
      models: modelCache.models,
      source: modelCache.source,
      cacheAgeSeconds: Math.round((now - modelCache.fetchedAt) / 1000),
    };
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const res = await fetch('https://openrouter.ai/api/v1/models', {
      signal: controller.signal,
      headers: {
        'HTTP-Referer': process.env.APP_URL || 'http://localhost:3000',
        'X-Title': 'Polylogue',
      },
    });
    clearTimeout(timer);

    if (!res.ok) {
      throw new Error(`OpenRouter models returned ${res.status}`);
    }

    const payload = (await res.json()) as { data?: Array<Record<string, unknown>> };
    const rows = Array.isArray(payload.data) ? payload.data : [];
    const normalized: NormalizedModel[] = rows
      .filter((m) => typeof m.id === 'string' && typeof m.name === 'string')
      .slice(0, 350)
      .map((m) => {
        const id = String(m.id);
        const rawProvider = id.includes('/') ? id.split('/')[0].toLowerCase() : 'openrouter';
        const providerMap: Record<string, string> = {
          openai: 'OpenAI',
          'x-ai': 'xAI',
          deepseek: 'DeepSeek',
          mistralai: 'Mistral',
          'meta-llama': 'Meta',
          google: 'Google',
          anthropic: 'Anthropic',
          qwen: 'Qwen',
          cohere: 'Cohere',
          perplexity: 'Perplexity',
          openrouter: 'OpenRouter',
        };
        const provider =
          providerMap[rawProvider] ||
          rawProvider
            .split('-')
            .map((part) => (part ? part.charAt(0).toUpperCase() + part.slice(1) : ''))
            .join(' ');
        const pricing = (m.pricing && typeof m.pricing === 'object' ? m.pricing : {}) as Record<string, unknown>;
        const promptPrice = String(pricing.prompt ?? '0');
        const completionPrice = String(pricing.completion ?? '0');
        const isFree =
          id.endsWith(':free') ||
          (Number(promptPrice) === 0 && Number(completionPrice) === 0);
        const contextLength = Number(m.context_length ?? 0) || 0;
        const rawDesc = typeof m.description === 'string' ? m.description : '';
        return {
          id,
          name: String(m.name),
          provider,
          contextLength,
          promptPrice,
          completionPrice,
          isFree,
          description: rawDesc.slice(0, 220),
          suggestedHandle: suggestHandleServer(id),
        };
      });

    if (normalized.length > 0) {
      modelCache = {
        models: normalized,
        source: 'live',
        fetchedAt: now,
      };
      return { models: normalized, source: 'live', cacheAgeSeconds: 0 };
    }
  } catch {
    // Keep existing live cache if present, otherwise curated fallback
    if (modelCache.fetchedAt === 0) {
      modelCache = {
        models: CURATED_OPENROUTER_MODELS,
        source: 'curated',
        fetchedAt: now - (MODEL_CACHE_TTL_MS - 120_000), // retry upstream in 2 min
      };
    }
  }

  return {
    models: modelCache.models,
    source: modelCache.source,
    cacheAgeSeconds: Math.max(0, Math.round((now - modelCache.fetchedAt) / 1000)),
  };
}

const rateLimiter = new SlidingWindowRateLimiter(RATE_LIMIT_PER_MINUTE, 60_000);

interface VerifiedCaller {
  uid: string;
  email: string;
  emailVerified: boolean;
}

async function verifyBearerToken(req: express.Request): Promise<VerifiedCaller | null> {
  if (!firebaseProjectId) return null;
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice(7).trim();
  if (!token) return null;
  try {
    const decoded = await getAuth().verifyIdToken(token);
    return {
      uid: decoded.uid,
      email: (decoded.email || '').toLowerCase(),
      emailVerified: Boolean(decoded.email_verified),
    };
  } catch {
    return null;
  }
}

async function isAuthorizedAdmin(req: express.Request): Promise<{
  ok: boolean;
  via: 'firebase' | 'secret' | null;
  caller: VerifiedCaller | null;
}> {
  const adminSecretEnv = process.env.ADMIN_SECRET?.trim();
  const headerSecret = req.headers['x-admin-secret'];
  if (
    adminSecretEnv &&
    typeof headerSecret === 'string' &&
    safeEqualString(headerSecret.trim(), adminSecretEnv)
  ) {
    return { ok: true, via: 'secret', caller: null };
  }

  const caller = await verifyBearerToken(req);
  if (caller && caller.emailVerified && caller.email === ADMIN_EMAIL) {
    return { ok: true, via: 'firebase', caller };
  }

  return { ok: false, via: null, caller };
}

function getClientIp(req: express.Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.length > 0) {
    return forwarded.split(',')[0].trim();
  }
  return req.socket.remoteAddress || 'unknown';
}

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(express.json({ limit: '512kb' }));

app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

app.get('/api/config/status', async (_req, res) => {
  const { key, source } = getActiveOpenRouterKey();
  const rl = rateLimiter.stats();
  const cacheAgeSeconds =
    modelCache.fetchedAt > 0 ? Math.max(0, Math.round((Date.now() - modelCache.fetchedAt) / 1000)) : 0;

  res.json({
    openRouterConfigured: Boolean(key),
    source,
    rateLimitPerMinute: rl.limitPerMinute,
    catalogCount: modelCache.models.length,
    catalogSource: modelCache.source,
    cacheAgeSeconds,
  });
});

app.get('/api/models', async (req, res) => {
  const force = req.query.refresh === '1';
  const result = await loadOpenRouterModels(force);
  res.setHeader('Cache-Control', 'public, max-age=300, stale-while-revalidate=3600');
  res.json(result);
});

app.get('/api/admin/credentials', async (req, res) => {
  const authResult = await isAuthorizedAdmin(req);
  if (!authResult.ok) {
    res.status(authResult.caller ? 403 : 401).json({
      error: authResult.caller ? 'FORBIDDEN' : 'UNAUTHORIZED',
      message: authResult.caller
        ? 'Only the workspace administrator can view credential settings.'
        : 'Sign in with the administrator Google account to manage OpenRouter credentials.',
    });
    return;
  }

  const { key, source } = getActiveOpenRouterKey();
  const rl = rateLimiter.stats();
  const cacheAgeSeconds =
    modelCache.fetchedAt > 0 ? Math.max(0, Math.round((Date.now() - modelCache.fetchedAt) / 1000)) : 0;

  res.json({
    configured: Boolean(key),
    source,
    maskedKey: maskApiKey(key),
    updatedAt: source === 'runtime' ? runtimeKeyUpdatedAt : null,
    rateLimitPerMinute: rl.limitPerMinute,
    activeBuckets: rl.activeBuckets,
    requestsLastMinute: rl.requestsLastMinute,
    catalogCount: modelCache.models.length,
    catalogSource: modelCache.source,
    cacheAgeSeconds,
    adminEmail: ADMIN_EMAIL,
  });
});

app.post('/api/admin/credentials', async (req, res) => {
  const authResult = await isAuthorizedAdmin(req);
  if (!authResult.ok) {
    res.status(authResult.caller ? 403 : 401).json({
      error: authResult.caller ? 'FORBIDDEN' : 'UNAUTHORIZED',
      message: 'Administrator access is required to update OpenRouter credentials.',
    });
    return;
  }

  const openrouterKey = typeof req.body?.openrouterKey === 'string' ? req.body.openrouterKey.trim() : '';
  if (!isValidOpenRouterKeyFormat(openrouterKey)) {
    res.status(400).json({
      error: 'INVALID_KEY',
      message: 'Enter a valid OpenRouter API key starting with sk-or-.',
    });
    return;
  }

  runtimeOpenRouterKey = openrouterKey;
  runtimeKeyUpdatedAt = new Date().toISOString();

  res.json({
    configured: true,
    source: 'runtime',
    maskedKey: maskApiKey(runtimeOpenRouterKey),
    updatedAt: runtimeKeyUpdatedAt,
    message: 'OpenRouter credentials saved in server memory. Set OPENROUTER_API_KEY in Vercel or Settings → Secrets for persistence across restarts.',
  });
});

app.delete('/api/admin/credentials', async (req, res) => {
  const authResult = await isAuthorizedAdmin(req);
  if (!authResult.ok) {
    res.status(authResult.caller ? 403 : 401).json({
      error: authResult.caller ? 'FORBIDDEN' : 'UNAUTHORIZED',
      message: 'Administrator access is required to clear OpenRouter credentials.',
    });
    return;
  }

  runtimeOpenRouterKey = null;
  runtimeKeyUpdatedAt = null;
  const fallback = getActiveOpenRouterKey();

  res.json({
    configured: Boolean(fallback.key),
    source: fallback.source,
    maskedKey: maskApiKey(fallback.key),
    updatedAt: null,
  });
});

app.post('/api/admin/credentials/test', async (req, res) => {
  const authResult = await isAuthorizedAdmin(req);
  if (!authResult.ok) {
    res.status(authResult.caller ? 403 : 401).json({
      error: authResult.caller ? 'FORBIDDEN' : 'UNAUTHORIZED',
      message: 'Administrator access is required to test OpenRouter credentials.',
    });
    return;
  }

  const { key, source } = getActiveOpenRouterKey();
  if (!key) {
    res.status(400).json({
      error: 'MISSING_KEY',
      message: 'Add an OpenRouter API key before testing the connection.',
    });
    return;
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const orRes = await fetch('https://openrouter.ai/api/v1/auth/key', {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${key}`,
      },
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (!orRes.ok) {
      res.status(502).json({
        ok: false,
        error: 'OPENROUTER_AUTH_FAILED',
        message: `OpenRouter rejected this key (HTTP ${orRes.status}). Verify the key in your OpenRouter dashboard.`,
      });
      return;
    }

    const body = (await orRes.json()) as { data?: Record<string, unknown> };
    const data = body.data || {};
    res.json({
      ok: true,
      source,
      keyInfo: {
        label: typeof data.label === 'string' ? data.label : undefined,
        usage: typeof data.usage === 'number' ? data.usage : undefined,
        limit: typeof data.limit === 'number' || data.limit === null ? data.limit : undefined,
        isFreeTier: typeof data.is_free_tier === 'boolean' ? data.is_free_tier : undefined,
      },
    });
  } catch {
    res.status(502).json({
      ok: false,
      error: 'OPENROUTER_UNREACHABLE',
      message: 'Could not reach OpenRouter right now. Check network connectivity and try again.',
    });
  }
});

app.post('/api/chat', async (req, res) => {
  const caller = await verifyBearerToken(req);
  if (!caller || !caller.emailVerified) {
    res.status(401).json({
      error: 'UNAUTHORIZED',
      message: 'Sign in with a verified Google account to trigger AI responses.',
    });
    return;
  }

  const rateKey = `${caller.uid}:${getClientIp(req)}`;
  const decision = rateLimiter.check(rateKey);
  res.setHeader('X-RateLimit-Limit', String(RATE_LIMIT_PER_MINUTE));
  res.setHeader('X-RateLimit-Remaining', String(decision.remaining));
  if (!decision.allowed) {
    res.setHeader('Retry-After', String(decision.retryAfterSeconds));
    res.status(429).json({
      error: 'RATE_LIMITED',
      message: `Rate limit reached (${RATE_LIMIT_PER_MINUTE} AI calls/min). Try again in ${decision.retryAfterSeconds}s.`,
    });
    return;
  }

  const { key } = getActiveOpenRouterKey();
  if (!key) {
    res.status(503).json({
      error: 'OPENROUTER_KEY_MISSING',
      message: 'No OpenRouter API key is configured on the server yet. An admin can add credentials in the Credentials tab or set OPENROUTER_API_KEY.',
    });
    return;
  }

  const modelId = typeof req.body?.modelId === 'string' ? req.body.modelId.trim() : '';
  const handle = typeof req.body?.handle === 'string' ? req.body.handle.trim() : 'ai';
  const displayName = typeof req.body?.displayName === 'string' ? req.body.displayName.trim() : modelId;
  const systemPrompt = typeof req.body?.systemPrompt === 'string' ? req.body.systemPrompt.slice(0, 2000) : '';
  const rawHistory = Array.isArray(req.body?.history) ? req.body.history.slice(-24) : [];

  if (!modelId || modelId.length > 120 || !/^[a-zA-Z0-9._:/-]+$/.test(modelId)) {
    res.status(400).json({ error: 'INVALID_MODEL', message: 'Invalid OpenRouter model identifier.' });
    return;
  }
  if (!handle || handle.length > 24 || !/^[a-z0-9][a-z0-9_-]*$/.test(handle)) {
    res.status(400).json({ error: 'INVALID_HANDLE', message: 'Invalid AI handle.' });
    return;
  }

  const sanitizedHistory: Array<{ senderType: 'ai' | 'user'; senderName: string; content: string }> = rawHistory
    .filter(
      (item: unknown): item is { senderType: string; senderName: string; content: string } =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof (item as Record<string, unknown>).content === 'string' &&
        typeof (item as Record<string, unknown>).senderName === 'string'
    )
    .map((item: { senderType: string; senderName: string; content: string }) => ({
      senderType: item.senderType === 'ai' ? 'ai' : 'user',
      senderName: item.senderName.slice(0, 60),
      content: item.content.slice(0, 8000),
    }));

  const ownTag = `@${handle.toLowerCase()}`;
  const messages = [
    {
      role: 'system',
      content: `${
        systemPrompt.trim() ||
        'You are a helpful AI participating in a multi-AI group chat. Keep responses clear, concise, and practical.'
      }\n\nYour handle in this group chat is @${handle} (${displayName}). Other humans and AI models are also in the room. Reply directly without prefixing your message with your own handle.`,
    },
    ...sanitizedHistory.map((m: { senderType: 'ai' | 'user'; senderName: string; content: string }) =>
      m.senderType === 'ai' && m.senderName.toLowerCase() === ownTag
        ? { role: 'assistant', content: m.content }
        : { role: 'user', content: `[${m.senderName}]: ${m.content}` }
    ),
  ];

  const controller = new AbortController();
  res.on('close', () => {
    if (!res.writableEnded) {
      controller.abort();
    }
  });

  try {
    const orResponse = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${key}`,
        'HTTP-Referer': process.env.APP_URL || 'http://localhost:3000',
        'X-Title': 'Polylogue',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: modelId,
        messages,
        stream: true,
      }),
      signal: controller.signal,
    });

    if (!orResponse.ok || !orResponse.body) {
      const errText = await orResponse.text().catch(() => '');
      let message = `OpenRouter error (HTTP ${orResponse.status}).`;
      try {
        const parsed = JSON.parse(errText) as { error?: { message?: string } };
        if (parsed.error?.message) {
          message = parsed.error.message;
        }
      } catch {
        // Keep generic message
      }
      res.status(orResponse.status || 502).json({
        error: 'OPENROUTER_ERROR',
        message,
      });
      return;
    }

    res.status(200);
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('X-Accel-Buffering', 'no');

    const reader = orResponse.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith('data: ')) continue;
        const payload = trimmed.slice(6);
        if (payload === '[DONE]') continue;
        try {
          const parsed = JSON.parse(payload) as {
            choices?: Array<{ delta?: { content?: string } }>;
          };
          const token = parsed.choices?.[0]?.delta?.content;
          if (token) {
            res.write(token);
          }
        } catch {
          // Ignore partial SSE JSON chunks
        }
      }
    }

    res.end();
  } catch (err) {
    if (!res.headersSent) {
      const msg = err instanceof Error && err.name === 'AbortError' ? 'Request aborted.' : 'OpenRouter request failed.';
      res.status(502).json({ error: 'STREAM_FAILED', message: msg });
    } else {
      res.end();
    }
  }
});

// Mount Vite in dev or serve built SPA in production
async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Polylogue server listening on http://localhost:${PORT}`);
    void loadOpenRouterModels(false);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
