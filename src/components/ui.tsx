import { useEffect, type ReactNode } from 'react';
import { X, Inbox, type LucideIcon } from 'lucide-react';
import type { AlertLevel } from '../types';
import { LEVEL_LABEL } from '../utils/maintenance';

export function PageHeader({ title, subtitle, actions, icon: Icon }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode; icon?: LucideIcon }) {
  return (
    <div className="mb-4 flex flex-col gap-3 md:mb-6 md:flex-row md:items-center md:justify-between">
      <div className="flex items-center gap-3">
        {Icon && (
          <div className="hidden h-11 w-11 items-center justify-center rounded-xl bg-navy-900 text-brand-500 md:flex">
            <Icon className="h-6 w-6" />
          </div>
        )}
        <div>
          <h1 className="text-xl font-bold text-navy-900 md:text-2xl">{title}</h1>
          {subtitle && <div className="text-sm text-slate-500">{subtitle}</div>}
        </div>
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function Card({ children, className = '', title, actions }: { children: ReactNode; className?: string; title?: ReactNode; actions?: ReactNode }) {
  return (
    <section className={`card ${className}`}>
      {(title || actions) && (
        <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
          <h2 className="text-sm font-bold uppercase tracking-wide text-navy-800">{title}</h2>
          {actions && <div className="flex gap-2">{actions}</div>}
        </div>
      )}
      <div className="p-4">{children}</div>
    </section>
  );
}

export function Field({ label, children, hint, className = '' }: { label: string; children: ReactNode; hint?: ReactNode; className?: string }) {
  return (
    <label className={`block ${className}`}>
      <span className="label">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-slate-500">{hint}</span>}
    </label>
  );
}

const BADGE: Record<string, string> = {
  green: 'bg-emerald-100 text-emerald-800 ring-emerald-600/20',
  yellow: 'bg-amber-100 text-amber-800 ring-amber-600/20',
  red: 'bg-red-100 text-red-800 ring-red-600/20',
  blue: 'bg-sky-100 text-sky-800 ring-sky-600/20',
  gray: 'bg-slate-100 text-slate-700 ring-slate-500/20',
  navy: 'bg-navy-900 text-white ring-navy-900',
  orange: 'bg-orange-100 text-orange-800 ring-orange-600/20',
};

export function Badge({ children, color = 'gray', className = '' }: { children: ReactNode; color?: keyof typeof BADGE | string; className?: string }) {
  return <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ring-inset ${BADGE[color] ?? BADGE.gray} ${className}`}>{children}</span>;
}

export const LEVEL_COLOR: Record<AlertLevel, string> = { ok: 'green', warn: 'yellow', due: 'red', done: 'green' };
const DOT: Record<AlertLevel, string> = { ok: 'bg-emerald-500', warn: 'bg-amber-400', due: 'bg-red-500 animate-pulse', done: 'bg-emerald-500' };

export function Light({ level, label, showText = false }: { level: AlertLevel; label?: string; showText?: boolean }) {
  return (
    <span className="inline-flex items-center gap-1.5" title={label ?? LEVEL_LABEL[level]}>
      <span className={`inline-block h-3 w-3 rounded-full ring-2 ring-white ${DOT[level]}`} />
      {showText && <span className="text-xs font-semibold text-slate-700">{label ?? LEVEL_LABEL[level]}</span>}
    </span>
  );
}

export function LevelBadge({ level, children }: { level: AlertLevel; children?: ReactNode }) {
  return (
    <Badge color={LEVEL_COLOR[level]}>
      <span className={`h-2 w-2 rounded-full ${DOT[level]}`} />
      {children ?? LEVEL_LABEL[level]}
    </Badge>
  );
}

export function Modal({ open, onClose, title, children, footer, size = 'md' }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; footer?: ReactNode; size?: 'sm' | 'md' | 'lg' | 'xl' }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [open, onClose]);
  if (!open) return null;
  const width = { sm: 'md:max-w-md', md: 'md:max-w-xl', lg: 'md:max-w-3xl', xl: 'md:max-w-5xl' }[size];
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-navy-950/60 backdrop-blur-sm md:items-center md:p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`flex max-h-[92vh] w-full flex-col rounded-t-3xl bg-white shadow-2xl md:rounded-2xl ${width}`}>
        <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-5 py-4">
          <h3 className="text-lg font-bold text-navy-900">{title}</h3>
          <button className="btn-ghost btn-sm" onClick={onClose} aria-label="Cerrar">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer && <div className="pb-safe flex flex-wrap justify-end gap-2 border-t border-slate-200 px-5 py-3">{footer}</div>}
      </div>
    </div>
  );
}

export function EmptyState({ title, children, icon: Icon = Inbox }: { title: string; children?: ReactNode; icon?: LucideIcon }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-4 py-10 text-center text-slate-500">
      <Icon className="h-10 w-10 text-slate-300" />
      <p className="font-semibold text-slate-700">{title}</p>
      {children}
    </div>
  );
}

export function StatCard({ label, value, sub, icon: Icon, tone = 'navy', onClick }: { label: string; value: ReactNode; sub?: ReactNode; icon: LucideIcon; tone?: 'navy' | 'amber' | 'red' | 'green' | 'blue'; onClick?: () => void }) {
  const tones = {
    navy: 'bg-navy-900 text-brand-500',
    amber: 'bg-amber-100 text-amber-700',
    red: 'bg-red-100 text-red-700',
    green: 'bg-emerald-100 text-emerald-700',
    blue: 'bg-sky-100 text-sky-700',
  };
  const Comp = onClick ? 'button' : 'div';
  return (
    <Comp onClick={onClick} className={`card flex items-start gap-3 p-4 text-left ${onClick ? 'transition hover:border-brand-500 hover:shadow-md' : ''}`}>
      <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${tones[tone]}`}>
        <Icon className="h-6 w-6" />
      </div>
      <div className="min-w-0">
        <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</div>
        <div className="truncate text-xl font-bold text-navy-900 md:text-2xl">{value}</div>
        {sub && <div className="text-xs text-slate-500">{sub}</div>}
      </div>
    </Comp>
  );
}

export function Spinner({ label = 'Cargando…' }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-3 p-10 text-slate-500">
      <span className="h-6 w-6 animate-spin rounded-full border-4 border-slate-200 border-t-brand-500" />
      {label}
    </div>
  );
}

export function SearchInput({ value, onChange, placeholder = 'Buscar…', autoFocus }: { value: string; onChange: (v: string) => void; placeholder?: string; autoFocus?: boolean }) {
  return (
    <div className="relative flex-1">
      <svg className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <circle cx="11" cy="11" r="7" />
        <path d="m20 20-3.5-3.5" />
      </svg>
      <input className="input pl-10" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} autoFocus={autoFocus} type="search" />
    </div>
  );
}

export function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} className={`chip ${active ? 'border-navy-900 bg-navy-900 text-white' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'}`}>
      {children}
    </button>
  );
}

export function InfoRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex justify-between gap-4 border-b border-slate-100 py-2 text-sm last:border-0">
      <span className="text-slate-500">{label}</span>
      <span className="text-right font-medium text-slate-900">{children || '—'}</span>
    </div>
  );
}

export function NumberInput({ value, onChange, placeholder, min, step = 'any', className = '' }: { value: number | null; onChange: (v: number | null) => void; placeholder?: string; min?: number; step?: string; className?: string }) {
  return (
    <input
      className={`input ${className}`}
      type="number"
      inputMode="decimal"
      min={min}
      step={step}
      value={value ?? ''}
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value === '' ? null : Number(e.target.value))}
    />
  );
}
