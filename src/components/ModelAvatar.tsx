import { getModelInitials, getProviderAccentIndex } from '../utils/mentions';

const PALETTE = [
  'bg-blue-50 text-blue-700 border-blue-200',
  'bg-slate-100 text-slate-700 border-slate-200',
  'bg-emerald-50 text-emerald-700 border-emerald-200',
  'bg-amber-50 text-amber-800 border-amber-200',
  'bg-indigo-50 text-indigo-700 border-indigo-200',
  'bg-rose-50 text-rose-700 border-rose-200',
];

export function ModelAvatar({
  name,
  provider,
  size = 'md',
}: {
  name: string;
  provider?: string;
  size?: 'sm' | 'md';
}) {
  const key = provider || name.split('/')[0] || name;
  const color = PALETTE[getProviderAccentIndex(key)];
  const initials = getModelInitials(name);
  const dims = size === 'sm' ? 'w-7 h-7 text-[11px]' : 'w-8 h-8 text-xs';

  return (
    <span
      className={`${dims} ${color} inline-flex items-center justify-center rounded-lg border font-mono font-semibold shrink-0 select-none`}
      aria-hidden="true"
    >
      {initials}
    </span>
  );
}
