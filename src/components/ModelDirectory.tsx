import { useMemo, useState } from 'react';
import { Plus, RefreshCw, Search } from 'lucide-react';
import type { OpenRouterModel } from '../types';
import { formatContextWindow, formatPricingPerMillion } from '../utils/mentions';
import { ModelAvatar } from './ModelAvatar';

export function ModelDirectory({
  models,
  catalogSource,
  cacheAgeSeconds,
  loading,
  activeGroupName,
  onRefresh,
  onAddModel,
}: {
  models: OpenRouterModel[];
  catalogSource: 'live' | 'curated';
  cacheAgeSeconds: number;
  loading: boolean;
  activeGroupName: string | null;
  onRefresh: () => void;
  onAddModel: (model: OpenRouterModel) => void;
}) {
  const [search, setSearch] = useState('');
  const [pricingFilter, setPricingFilter] = useState<'all' | 'free' | 'paid'>('all');
  const [providerFilter, setProviderFilter] = useState('all');

  const providers = useMemo(() => {
    const set = new Set<string>();
    models.forEach((m) => set.add(m.provider));
    return ['all', ...Array.from(set).sort((a, b) => a.localeCompare(b))];
  }, [models]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return models.filter((m) => {
      if (pricingFilter === 'free' && !m.isFree) return false;
      if (pricingFilter === 'paid' && m.isFree) return false;
      if (providerFilter !== 'all' && m.provider !== providerFilter) return false;
      if (!q) return true;
      return (
        m.name.toLowerCase().includes(q) ||
        m.id.toLowerCase().includes(q) ||
        m.provider.toLowerCase().includes(q) ||
        m.description.toLowerCase().includes(q)
      );
    });
  }, [models, search, pricingFilter, providerFilter]);

  const cacheMinutes = Math.max(0, Math.round(cacheAgeSeconds / 60));

  return (
    <div className="flex-1 overflow-y-auto scroll-subtle bg-slate-50">
      <div className="max-w-5xl mx-auto px-5 sm:px-8 py-6 sm:py-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-1">
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
              OpenRouter model directory
            </h1>
            <p className="text-sm text-slate-600">
              <span className="tabular-nums">
                {filtered.length !== models.length
                  ? `${filtered.length} of ${models.length} models`
                  : `${models.length} models indexed`}
              </span>
              <span aria-hidden="true"> · </span>
              <span>
                {catalogSource === 'live' ? 'Live OpenRouter catalog' : 'Curated catalog'}
              </span>
              <span aria-hidden="true"> · </span>
              <span className="tabular-nums">
                {cacheMinutes === 0 ? 'Cached just now' : `Cached ${cacheMinutes}m ago`}
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="inline-flex items-center justify-center gap-2 px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            Refresh catalog
          </button>
        </div>

        {/* Filter bar */}
        <div className="flex flex-col md:flex-row md:items-center gap-3">
          <div className="relative flex-1">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              aria-label="Search OpenRouter models"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by model, provider, or ID (e.g. llama, claude, gpt)..."
              className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />
          </div>

          <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
            <div
              className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg"
              role="group"
              aria-label="Filter by pricing"
            >
              {(['all', 'free', 'paid'] as const).map((tier) => (
                <button
                  key={tier}
                  type="button"
                  onClick={() => setPricingFilter(tier)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap capitalize ${
                    pricingFilter === tier
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tier === 'all' ? 'All tiers' : tier === 'free' ? 'Free tier' : 'Paid'}
                </button>
              ))}
            </div>

            <select
              aria-label="Filter by provider"
              value={providerFilter}
              onChange={(e) => setProviderFilter(e.target.value)}
              className="px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:border-blue-600"
            >
              {providers.map((p) => (
                <option key={p} value={p}>
                  {p === 'all' ? 'All providers' : p}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* High-density hairline table */}
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="hidden md:grid grid-cols-[minmax(0,1fr)_110px_120px_120px_132px] gap-4 px-5 py-3 border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
            <span>Model</span>
            <span>Provider</span>
            <span className="text-right">Context</span>
            <span className="text-right">Input price</span>
            <span className="text-right">Action</span>
          </div>

          {loading && models.length === 0 ? (
            <div className="divide-y divide-slate-100">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="px-5 py-4 flex items-center gap-3 animate-pulse">
                  <div className="w-8 h-8 rounded-lg bg-slate-200 shrink-0" />
                  <div className="space-y-2 flex-1">
                    <div className="h-3.5 bg-slate-200 rounded w-48" />
                    <div className="h-3 bg-slate-100 rounded w-72" />
                  </div>
                </div>
              ))}
            </div>
          ) : filtered.length === 0 ? (
            <div className="px-6 py-12 text-center space-y-2">
              <p className="text-sm font-medium text-slate-900">No matching models</p>
              <p className="text-xs text-slate-500">
                Adjust your search query or pricing filter to browse other OpenRouter models.
              </p>
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setPricingFilter('all');
                  setProviderFilter('all');
                }}
                className="mt-2 px-3.5 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-50 rounded-lg transition-colors"
              >
                Clear filters
              </button>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {filtered.map((model) => (
                <div
                  key={model.id}
                  className="px-5 py-3.5 flex flex-col md:grid md:grid-cols-[minmax(0,1fr)_110px_120px_120px_132px] md:items-center gap-3 md:gap-4 hover:bg-slate-50/70 transition-colors"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <ModelAvatar name={model.name} provider={model.provider} />
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-900 truncate">
                        {model.name}
                      </div>
                      <div className="text-xs font-mono text-slate-500 truncate">{model.id}</div>
                      {model.description ? (
                        <p className="text-xs text-slate-500 mt-0.5 line-clamp-1">
                          {model.description}
                        </p>
                      ) : null}
                    </div>
                  </div>

                  <div className="text-xs text-slate-600 hidden md:block truncate">
                    {model.provider}
                  </div>

                  <div className="text-xs text-slate-700 font-mono tabular-nums hidden md:block text-right">
                    {formatContextWindow(model.contextLength)}
                  </div>

                  <div className="text-xs font-mono tabular-nums hidden md:block text-right">
                    <span className={model.isFree ? 'text-emerald-700 font-medium' : 'text-slate-700'}>
                      {formatPricingPerMillion(model.promptPrice)}
                    </span>
                  </div>

                  <div className="flex items-center justify-between md:justify-end gap-2">
                    <span className="md:hidden text-xs text-slate-500 font-mono tabular-nums">
                      {model.provider} · {formatContextWindow(model.contextLength)} ·{' '}
                      {formatPricingPerMillion(model.promptPrice)}
                    </span>
                    <button
                      type="button"
                      onClick={() => onAddModel(model)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-900 bg-white border border-slate-300 hover:border-blue-600 hover:text-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      {activeGroupName ? 'Add to room' : 'Add to group'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
