import React, { useCallback, useEffect, useState } from 'react';
import { Check, Copy, Eye, EyeOff, KeyRound, Lock, ShieldCheck, Trash2 } from 'lucide-react';
import type { User } from 'firebase/auth';
import type { CredentialStatus, OpenRouterKeyInfo, ServerConfigStatus } from '../types';
import { ADMIN_EMAIL } from '../lib/firebase';

const VERCEL_ENV_SNIPPET = `OPENROUTER_API_KEY="sk-or-v1-..."
ADMIN_EMAIL="you@example.com"
ADMIN_SECRET="replace-with-a-long-random-passcode"
RATE_LIMIT_PER_MINUTE="20"
APP_URL="https://your-domain.vercel.app"`;

export function CredentialsPanel({
  user,
  configStatus,
  onSignIn,
  onStatusChanged,
}: {
  user: User | null;
  configStatus: ServerConfigStatus | null;
  onSignIn: () => void;
  onStatusChanged: () => void;
}) {
  const [credStatus, setCredStatus] = useState<CredentialStatus | null>(null);
  const [keyInput, setKeyInput] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [keyInfo, setKeyInfo] = useState<OpenRouterKeyInfo | null>(null);
  const [copiedEnv, setCopiedEnv] = useState(false);

  const isAdminUser = Boolean(
    user?.emailVerified && user.email?.toLowerCase() === ADMIN_EMAIL.toLowerCase()
  );

  const loadAdminStatus = useCallback(async () => {
    if (!user || !isAdminUser) {
      setCredStatus(null);
      return;
    }
    try {
      const idToken = await user.getIdToken();
      const res = await fetch('/api/admin/credentials', {
        headers: { Authorization: `Bearer ${idToken}` },
      });
      if (res.ok) {
        setCredStatus((await res.json()) as CredentialStatus);
      }
    } catch {
      // Public configStatus remains available
    }
  }, [user, isAdminUser]);

  useEffect(() => {
    void loadAdminStatus();
  }, [loadAdminStatus]);

  const handleSaveKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const trimmed = keyInput.trim();
    if (!trimmed.startsWith('sk-or-')) {
      setFeedback({
        kind: 'error',
        text: 'OpenRouter API keys start with sk-or-. Paste the full key from openrouter.ai/keys.',
      });
      return;
    }
    setBusy(true);
    setFeedback(null);
    setKeyInfo(null);
    try {
      const idToken = await user.getIdToken();
      const res = await fetch('/api/admin/credentials', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ openrouterKey: trimmed }),
      });
      const body = (await res.json()) as { message?: string };
      if (!res.ok) {
        setFeedback({ kind: 'error', text: body.message || 'Could not save credentials.' });
      } else {
        setKeyInput('');
        setFeedback({
          kind: 'ok',
          text:
            body.message ||
            'Saved in server memory. Also set OPENROUTER_API_KEY in Vercel or Settings → Secrets for persistence across restarts.',
        });
        await loadAdminStatus();
        onStatusChanged();
      }
    } catch {
      setFeedback({ kind: 'error', text: 'Network error while saving credentials.' });
    } finally {
      setBusy(false);
    }
  };

  const handleTestKey = async () => {
    if (!user) return;
    setBusy(true);
    setFeedback(null);
    setKeyInfo(null);
    try {
      const idToken = await user.getIdToken();
      const res = await fetch('/api/admin/credentials/test', {
        method: 'POST',
        headers: { Authorization: `Bearer ${idToken}` },
      });
      const body = (await res.json()) as {
        ok?: boolean;
        message?: string;
        keyInfo?: OpenRouterKeyInfo;
      };
      if (!res.ok || !body.ok) {
        setFeedback({ kind: 'error', text: body.message || 'OpenRouter rejected the key.' });
      } else {
        setKeyInfo(body.keyInfo || null);
        setFeedback({ kind: 'ok', text: 'Connection verified with OpenRouter.' });
      }
    } catch {
      setFeedback({ kind: 'error', text: 'Could not reach the server to test OpenRouter.' });
    } finally {
      setBusy(false);
    }
  };

  const handleClearKey = async () => {
    if (!user) return;
    setBusy(true);
    setFeedback(null);
    setKeyInfo(null);
    try {
      const idToken = await user.getIdToken();
      const res = await fetch('/api/admin/credentials', {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${idToken}` },
      });
      if (res.ok) {
        setFeedback({ kind: 'ok', text: 'Cleared runtime credential override.' });
        await loadAdminStatus();
        onStatusChanged();
      }
    } finally {
      setBusy(false);
    }
  };

  const copyEnvSnippet = async () => {
    try {
      await navigator.clipboard.writeText(VERCEL_ENV_SNIPPET);
      setCopiedEnv(true);
      setTimeout(() => setCopiedEnv(false), 1800);
    } catch {
      // Clipboard blocked in some headless contexts
    }
  };

  const configured = credStatus?.configured ?? configStatus?.openRouterConfigured ?? false;
  const source = credStatus?.source ?? configStatus?.source ?? 'none';
  const rateLimit = credStatus?.rateLimitPerMinute ?? configStatus?.rateLimitPerMinute ?? 20;
  const catalogCount = credStatus?.catalogCount ?? configStatus?.catalogCount ?? 0;

  return (
    <div className="flex-1 overflow-y-auto scroll-subtle bg-slate-50">
      <div className="max-w-4xl mx-auto px-5 sm:px-8 py-6 sm:py-8 space-y-6">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            OpenRouter credentials & deployment
          </h1>
          <p className="text-sm text-slate-600 max-w-2xl">
            Keys stay strictly on the server and are never sent to browser clients. Rate limiting
            and catalog caching protect your OpenRouter balance under high traffic.
          </p>
        </div>

        {/* Clean hairline status strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
          <div className="p-4 space-y-1">
            <div className="text-xs text-slate-500">Credential state</div>
            <div
              className={`text-sm font-semibold ${
                configured ? 'text-emerald-700' : 'text-amber-700'
              }`}
            >
              {configured ? 'Configured' : 'Not configured'}
            </div>
            <div className="text-xs text-slate-500">
              {source === 'env'
                ? 'From environment'
                : source === 'runtime'
                ? 'Runtime override'
                : 'Awaiting key'}
            </div>
          </div>

          <div className="p-4 space-y-1">
            <div className="text-xs text-slate-500">Rate limit</div>
            <div className="text-sm font-semibold text-slate-900 font-mono tabular-nums">
              {rateLimit} / min
            </div>
            <div className="text-xs text-slate-500">Sliding window per user</div>
          </div>

          <div className="p-4 space-y-1">
            <div className="text-xs text-slate-500">Model catalog</div>
            <div className="text-sm font-semibold text-slate-900 font-mono tabular-nums">
              {catalogCount} models
            </div>
            <div className="text-xs text-slate-500">Cached 1 hour on server</div>
          </div>

          <div className="p-4 space-y-1">
            <div className="text-xs text-slate-500">Active minute load</div>
            <div className="text-sm font-semibold text-slate-900 font-mono tabular-nums">
              {credStatus ? credStatus.requestsLastMinute : '—'}
            </div>
            <div className="text-xs text-slate-500">
              {credStatus ? `${credStatus.activeBuckets} active buckets` : 'Admin view only'}
            </div>
          </div>
        </div>

        {/* Admin Credential Form */}
        <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
          <div className="flex items-start justify-between gap-4">
            <div className="space-y-1">
              <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-slate-500" />
                Server OpenRouter API key
              </h2>
              <p className="text-xs text-slate-500">
                All <code className="font-mono">@all</code> and <code className="font-mono">@handle</code>{' '}
                streaming calls route through <code className="font-mono">POST /api/chat</code> using
                this server key.
              </p>
            </div>
            {credStatus?.maskedKey ? (
              <span className="text-xs font-mono text-slate-600 shrink-0 hidden sm:inline">
                {credStatus.maskedKey}
              </span>
            ) : null}
          </div>

          {!user ? (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-3 border-t border-slate-100">
              <div className="flex items-start gap-2.5 text-sm text-slate-600">
                <Lock className="w-4 h-4 text-slate-400 mt-0.5 shrink-0" />
                <span>
                  Sign in with the workspace administrator Google account to add, test, or rotate
                  server OpenRouter credentials.
                </span>
              </div>
              <button
                type="button"
                onClick={onSignIn}
                className="px-4 py-2 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                Sign in with Google
              </button>
            </div>
          ) : !isAdminUser ? (
            <div className="pt-3 border-t border-slate-100 text-sm text-slate-600 flex items-start gap-2.5">
              <Lock className="w-4 h-4 text-slate-400 mt-0.5 shrink-0" />
              <span>
                Signed in as <strong className="font-medium text-slate-900">{user.email}</strong>.
                Only the workspace administrator can update or test server credentials.
              </span>
            </div>
          ) : (
            <form onSubmit={handleSaveKey} className="space-y-3 pt-2 border-t border-slate-100">
              {credStatus?.maskedKey ? (
                <div className="text-xs text-slate-600 sm:hidden font-mono">
                  Active key: {credStatus.maskedKey}
                </div>
              ) : null}

              <div className="space-y-1.5">
                <label htmlFor="openrouter-key-input" className="block text-sm font-medium text-slate-700">
                  {configured ? 'Replace OpenRouter API key' : 'Add OpenRouter API key'}
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <div className="relative flex-1">
                    <input
                      id="openrouter-key-input"
                      type={showKey ? 'text' : 'password'}
                      value={keyInput}
                      onChange={(e) => setKeyInput(e.target.value)}
                      placeholder="sk-or-v1-..."
                      autoComplete="off"
                      className="w-full pr-10 pl-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                    />
                    <button
                      type="button"
                      onClick={() => setShowKey((v) => !v)}
                      aria-label={showKey ? 'Hide API key' : 'Show API key'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-1"
                    >
                      {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  <button
                    type="submit"
                    disabled={busy || !keyInput.trim()}
                    className="px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    Save key
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={busy || !configured}
                  onClick={handleTestKey}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Test connection
                </button>
                {credStatus?.source === 'runtime' ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleClearKey}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-red-700 hover:bg-red-50 rounded-lg transition-colors whitespace-nowrap"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Clear override
                  </button>
                ) : null}
              </div>

              {feedback ? (
                <p
                  className={`text-sm rounded-lg px-3 py-2 border ${
                    feedback.kind === 'ok'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : 'bg-red-50 border-red-200 text-red-700'
                  }`}
                >
                  {feedback.text}
                </p>
              ) : null}

              {keyInfo ? (
                <div className="text-xs text-slate-600 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono tabular-nums pt-1">
                  {keyInfo.label ? <span>Label: {keyInfo.label}</span> : null}
                  {typeof keyInfo.usage === 'number' ? (
                    <span>Usage: ${keyInfo.usage.toFixed(4)}</span>
                  ) : null}
                  {keyInfo.limit !== undefined ? (
                    <span>
                      Limit: {keyInfo.limit === null ? 'Unlimited' : `$${keyInfo.limit.toFixed(2)}`}
                    </span>
                  ) : null}
                  {typeof keyInfo.isFreeTier === 'boolean' ? (
                    <span>{keyInfo.isFreeTier ? 'Free tier account' : 'Paid credit account'}</span>
                  ) : null}
                </div>
              ) : null}
            </form>
          )}
        </section>

        {/* Vercel & High-Scale Deployment Guide */}
        <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
          <div className="flex items-start justify-between gap-4">
            <div className="space-y-1">
              <h2 className="text-base font-semibold text-slate-900">
                Vercel environment variables
              </h2>
              <p className="text-xs text-slate-500">
                For durable multi-region scaling on Vercel, set these variables in your project
                settings instead of relying on single-instance memory.
              </p>
            </div>
            <button
              type="button"
              onClick={copyEnvSnippet}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              {copiedEnv ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedEnv ? 'Copied' : 'Copy env'}
            </button>
          </div>

          <pre className="p-4 rounded-lg bg-slate-900 text-slate-100 text-xs font-mono leading-relaxed overflow-x-auto">
            <code>{VERCEL_ENV_SNIPPET}</code>
          </pre>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-slate-100 text-xs text-slate-600 leading-relaxed">
            <div className="space-y-1">
              <div className="font-semibold text-slate-900">1. Set a spend cap</div>
              <p>
                Configure a monthly credit limit directly inside OpenRouter before sharing public
                rooms so traffic spikes cannot drain your balance.
              </p>
            </div>
            <div className="space-y-1">
              <div className="font-semibold text-slate-900">2. Cache model lists</div>
              <p>
                The model directory caches upstream responses for 1 hour so high page-view volume
                avoids hitting OpenRouter rate limits.
              </p>
            </div>
            <div className="space-y-1">
              <div className="font-semibold text-slate-900">3. Parallel streaming</div>
              <p>
                When a message includes <code className="font-mono">@all</code>, the browser streams
                each AI independently in parallel so rooms stay responsive without function timeouts.
              </p>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
