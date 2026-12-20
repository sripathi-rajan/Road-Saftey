'use client';
import { useEffect } from 'react';
import type { ReactNode } from 'react';
import { Minus, Plus, X } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

/* -------------------------------------------------------------------- Panel */

export function Panel({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-3xl border border-neutral-200 bg-white p-4 shadow-sm ${className}`}>{children}</div>;
}

/* ------------------------------------------------------------------- Button */

type BtnVariant = 'primary' | 'success' | 'ghost' | 'outline' | 'danger' | 'amber';

export function Btn({
  children, onClick, variant = 'primary', className = '', disabled, icon: Icon, type = 'button', size = 'md', ariaLabel, full,
}: {
  children: ReactNode;
  onClick?: () => void;
  variant?: BtnVariant;
  className?: string;
  disabled?: boolean;
  icon?: LucideIcon;
  type?: 'button' | 'submit';
  size?: 'md' | 'sm';
  ariaLabel?: string;
  full?: boolean;
}) {
  const base =
    'inline-flex select-none items-center justify-center gap-2 rounded-2xl font-semibold transition-all duration-150 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 focus-visible:ring-offset-2';
  const variants: Record<BtnVariant, string> = {
    primary: 'bg-red-600 text-white shadow-sos hover:bg-red-700',
    success: 'bg-emerald-600 text-white shadow-[0_10px_24px_-8px_rgba(5,150,105,0.5)] hover:bg-emerald-700',
    ghost: 'border border-neutral-300 bg-neutral-100 text-neutral-800 hover:border-neutral-400 hover:bg-neutral-200',
    outline: 'border border-neutral-300 bg-white text-neutral-800 hover:bg-neutral-50',
    danger: 'border border-red-300 bg-red-50 text-red-700 hover:bg-red-100',
    amber: 'bg-amber-500 text-neutral-950 hover:bg-amber-400',
  };
  const sizes = size === 'md' ? 'min-h-[52px] px-5 text-[15px]' : 'min-h-[44px] px-4 text-sm';
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      aria-label={ariaLabel}
      className={`${base} ${variants[variant]} ${sizes} ${full ? 'w-full' : ''} ${className}`}
    >
      {Icon && <Icon size={size === 'md' ? 19 : 16} strokeWidth={2.2} className="shrink-0" />}
      {children}
    </button>
  );
}

/* --------------------------------------------------------------- Segmented */

export interface SegOption<T extends string> {
  value: T;
  label: string;
  sub?: string;
}

export function Seg<T extends string>({
  options, value, onChange, tone = 'red', className = '',
}: {
  options: SegOption<T>[];
  value: T;
  onChange: (v: T) => void;
  tone?: 'red' | 'neutral';
  className?: string;
}) {
  const wrap = options.length > 4;
  return (
    <div
      role="tablist"
      className={`${wrap ? 'grid grid-cols-3' : 'grid'} gap-1 rounded-2xl border border-neutral-200 bg-neutral-100 p-1 ${className}`}
      style={wrap ? undefined : { gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
    >
      {options.map(o => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(o.value)}
            className={`inline-flex min-h-[48px] flex-col items-center justify-center rounded-xl py-1 leading-tight transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 ${
              o.sub ? 'px-1' : 'px-2'
            } ${active ? (tone === 'red' ? 'bg-red-600 text-white shadow-sos' : 'bg-white text-neutral-900 shadow-sm') : 'text-neutral-500 hover:bg-white/70 hover:text-neutral-800'}`}
          >
            <span className={o.sub ? 'text-[15px] font-black' : 'text-[13px] font-bold'}>{o.label}</span>
            {o.sub && <span className="mt-0.5 text-[9px] font-semibold leading-none opacity-75">{o.sub}</span>}
          </button>
        );
      })}
    </div>
  );
}

/* ----------------------------------------------------------------- Stepper */

export function Stepper({
  label, value, onChange, min = 0, max = 10, step = 1,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
  step?: number;
}) {
  return (
    <div className="flex min-h-[52px] items-center justify-between gap-2 rounded-2xl border border-neutral-200 bg-neutral-50 px-3 py-2">
      <span className="text-[13px] font-semibold text-neutral-700">{label}</span>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          aria-label={`Decrease ${label}`}
          disabled={value <= min}
          onClick={() => onChange(Math.max(min, value - step))}
          className="flex h-9 w-9 items-center justify-center rounded-xl border border-neutral-300 bg-white text-neutral-700 transition hover:bg-neutral-100 active:scale-95 disabled:opacity-30"
        >
          <Minus size={15} strokeWidth={2.6} />
        </button>
        <span className="min-w-[2.5rem] text-center text-base font-black tabular-nums text-neutral-900">{value}</span>
        <button
          type="button"
          aria-label={`Increase ${label}`}
          disabled={value >= max}
          onClick={() => onChange(Math.min(max, value + step))}
          className="flex h-9 w-9 items-center justify-center rounded-xl border border-neutral-300 bg-white text-neutral-700 transition hover:bg-neutral-100 active:scale-95 disabled:opacity-30"
        >
          <Plus size={15} strokeWidth={2.6} />
        </button>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------- Inputs */

export function TextField({
  label, value, onChange, placeholder, type = 'text', inputMode, autoComplete, hint, className = '', onSubmit,
}: {
  label?: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  type?: string;
  inputMode?: 'text' | 'numeric' | 'tel' | 'email' | 'search' | 'decimal';
  autoComplete?: string;
  hint?: string;
  className?: string;
  onSubmit?: () => void;
}) {
  return (
    <label className={`block ${className}`}>
      {label && <span className="mb-1.5 block text-xs font-semibold text-neutral-600">{label}</span>}
      <input
        type={type}
        value={value}
        onChange={e => onChange(e.target.value)}
        placeholder={placeholder}
        inputMode={inputMode}
        autoComplete={autoComplete}
        onKeyDown={e => {
          if (e.key === 'Enter' && onSubmit) {
            e.preventDefault();
            onSubmit();
          }
        }}
        className="min-h-[48px] w-full rounded-xl border border-neutral-300 bg-white px-3.5 py-3 text-[15px] text-neutral-900 outline-none transition placeholder:text-neutral-400 focus:border-red-500 focus:ring-2 focus:ring-red-500/25"
      />
      {hint && <span className="mt-1 block text-[11px] text-neutral-500">{hint}</span>}
    </label>
  );
}

export function NumberField({
  label, unit, value, onChange, placeholder = '—', maxLength = 3,
}: {
  label: string;
  unit?: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  maxLength?: number;
}) {
  return (
    <label className="block">
      <span className="mb-1.5 flex items-baseline justify-between gap-1 text-[11px] font-bold uppercase tracking-wide text-neutral-500">
        <span>{label}</span>
        {unit && <span className="text-[10px] font-semibold normal-case tracking-normal text-neutral-400">{unit}</span>}
      </span>
      <input
        type="text"
        inputMode="numeric"
        value={value}
        placeholder={placeholder}
        maxLength={maxLength}
        onChange={e => onChange(e.target.value.replace(/[^0-9]/g, '').slice(0, maxLength))}
        className="min-h-[52px] w-full rounded-xl border border-neutral-300 bg-white px-2 py-2 text-center text-xl font-black tabular-nums text-neutral-900 outline-none transition placeholder:text-neutral-300 focus:border-red-500 focus:ring-2 focus:ring-red-500/25"
      />
    </label>
  );
}

/* ------------------------------------------------------------------- Modal */

export function Modal({
  open, onClose, title, children,
}: {
  open: boolean;
  onClose: () => void;
  title?: string;
  children: ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[1400] flex items-end justify-center sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label={title ?? 'Dialog'}>
      <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={onClose} />
      <div className="relative z-10 max-h-[90dvh] w-full animate-slide-up overflow-y-auto rounded-t-3xl border border-neutral-200 bg-white p-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-sheet sm:max-w-md sm:animate-fade-up sm:rounded-3xl sm:pb-5">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h3 className="min-w-0 truncate text-base font-black tracking-tight text-neutral-900">{title ?? ''}</h3>
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-neutral-200 bg-neutral-50 text-neutral-500 transition hover:bg-neutral-100 hover:text-neutral-800"
          >
            <X size={16} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- Tag/Pill */

export type TagTone = 'neutral' | 'red' | 'green' | 'amber' | 'blue' | 'purple';

const TAG_TONE: Record<TagTone, string> = {
  neutral: 'border-neutral-300 bg-neutral-100 text-neutral-600',
  red: 'border-red-300 bg-red-50 text-red-700',
  green: 'border-emerald-300 bg-emerald-50 text-emerald-700',
  amber: 'border-amber-300 bg-amber-50 text-amber-800',
  blue: 'border-sky-300 bg-sky-50 text-sky-700',
  purple: 'border-violet-300 bg-violet-50 text-violet-700',
};

export function Tag({ children, tone = 'neutral', className = '' }: { children: ReactNode; tone?: TagTone; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2.5 py-1 text-[11px] font-bold leading-none ${TAG_TONE[tone]} ${className}`}>
      {children}
    </span>
  );
}

/* --------------------------------------------------------------- Chip button */

export function ChipBtn({
  children, active, onClick, disabled, tone = 'red', className = '',
}: {
  children: ReactNode;
  active?: boolean;
  onClick?: () => void;
  disabled?: boolean;
  tone?: 'red' | 'emerald';
  className?: string;
}) {
  const cls = active
    ? disabled
      ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
      : tone === 'red'
        ? 'border-red-600 bg-red-600 text-white shadow-sos'
        : 'border-emerald-600 bg-emerald-600 text-white'
    : `border-neutral-300 bg-white text-neutral-700 ${disabled ? 'opacity-50' : 'hover:border-neutral-400 hover:text-neutral-900'}`;
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={!!active}
      className={`inline-flex min-h-[40px] select-none items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-[13px] font-semibold transition-colors active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 disabled:cursor-default ${cls} ${className}`}
    >
      {children}
    </button>
  );
}

/* --------------------------------------------------------------------- Ring */

export function Ring({
  pct, size = 84, stroke = 8, color = '#dc2626', track = '#e5e5e5', children, label,
}: {
  pct: number;
  size?: number;
  stroke?: number;
  color?: string;
  track?: string;
  children?: ReactNode;
  label?: string;
}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const clamped = Math.max(0, Math.min(100, pct));
  return (
    <div className="relative inline-flex shrink-0 items-center justify-center" style={{ width: size, height: size }} role="img" aria-label={label}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={track} strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c - (clamped / 100) * c}
          style={{ transition: 'stroke-dashoffset 0.4s linear' }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">{children}</div>
    </div>
  );
}

/* ------------------------------------------------------------------ States */

export function Empty({ icon: Icon, title, hint, children }: { icon?: LucideIcon; title: string; hint?: string; children?: ReactNode }) {
  return (
    <div className="rounded-3xl border border-dashed border-neutral-300 bg-neutral-50 px-5 py-12 text-center">
      {Icon && (
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-white text-neutral-400 ring-1 ring-inset ring-neutral-200">
          <Icon size={22} />
        </div>
      )}
      <div className="mt-3 text-sm font-black text-neutral-800">{title}</div>
      {hint && <div className="mx-auto mt-1 max-w-[240px] text-xs font-medium leading-relaxed text-neutral-500">{hint}</div>}
      {children && <div className="mt-4">{children}</div>}
    </div>
  );
}

export function LoadingScreen() {
  return (
    <div className="flex min-h-[100dvh] items-center justify-center bg-neutral-50 text-neutral-900">
      <div className="flex flex-col items-center gap-4">
        <div className="h-9 w-9 animate-spin rounded-full border-2 border-neutral-200 border-t-red-500" />
        <div className="text-[10px] font-black uppercase tracking-[0.25em] text-neutral-400">SafeDrive</div>
      </div>
    </div>
  );
}

/* ----------------------------------------------------------------- Helpers */

export function timeAgo(iso: string | null | undefined, now: number): string {
  const t = iso ? Date.parse(iso) : NaN;
  if (!Number.isFinite(t)) return '—';
  const sec = Math.max(0, Math.floor((now - t) / 1000));
  if (sec < 60) return 'just now';
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h ${String(min % 60).padStart(2, '0')}m ago`;
  return `${Math.floor(hr / 24)}d ago`;
}

export function minutesSince(iso: string | null | undefined, now: number): number | null {
  const t = iso ? Date.parse(iso) : NaN;
  if (!Number.isFinite(t)) return null;
  return Math.max(0, Math.floor((now - t) / 60000));
}
