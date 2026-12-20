'use client';
import { ReactNode, useEffect, useState } from 'react';
import { LucideIcon, Siren, X, CheckCircle2, AlertTriangle, Info, XCircle } from 'lucide-react';

/* ------------------------------------------------------------------ Brand */

export function Brand({ size = 'md', onDark = false, subtitle }: { size?: 'sm' | 'md' | 'lg'; onDark?: boolean; subtitle?: string }) {
  const d = {
    sm: { box: 'h-8 w-8 rounded-[10px]', icon: 16, text: 'text-base' },
    md: { box: 'h-10 w-10 rounded-xl', icon: 20, text: 'text-xl' },
    lg: { box: 'h-12 w-12 rounded-2xl', icon: 24, text: 'text-2xl' },
  }[size];
  return (
    <div className="flex items-center gap-2.5">
      <div className={`${d.box} flex shrink-0 items-center justify-center bg-red-600 text-white shadow-sos`}>
        <Siren size={d.icon} strokeWidth={2.5} />
      </div>
      <div className="leading-tight">
        <div className={`${d.text} font-black tracking-tight ${onDark ? 'text-white' : 'text-neutral-900'}`}>
          Safe<span className={onDark ? 'text-red-500' : 'text-red-600'}>Drive</span>
        </div>
        {subtitle && <div className={`text-[11px] font-medium ${onDark ? 'text-neutral-400' : 'text-neutral-500'}`}>{subtitle}</div>}
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- Buttons */

type BtnVariant = 'primary' | 'dark' | 'ghost' | 'danger' | 'success' | 'outline';

export function Btn({ children, onClick, variant = 'primary', className = '', disabled, icon: Icon, type = 'button', active }: {
  children: ReactNode; onClick?: () => void; variant?: BtnVariant; className?: string; disabled?: boolean;
  icon?: LucideIcon; type?: 'button' | 'submit'; active?: boolean;
}) {
  const base = 'inline-flex items-center justify-center gap-2 rounded-2xl font-semibold transition-all duration-150 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-red-500';
  const styles: Record<BtnVariant, string> = {
    primary: 'bg-red-600 text-white min-h-[52px] px-6 text-base shadow-sos hover:bg-red-700',
    dark: 'bg-neutral-900 text-white min-h-[52px] px-6 text-base hover:bg-neutral-800',
    success: 'bg-emerald-600 text-white min-h-[52px] px-6 text-base shadow-[0_10px_24px_-8px_rgba(5,150,105,0.5)] hover:bg-emerald-700',
    ghost: 'bg-neutral-100 text-neutral-900 min-h-[46px] px-5 hover:bg-neutral-200/80',
    outline: 'border border-neutral-200 bg-white text-neutral-800 min-h-[46px] px-5 hover:bg-neutral-50',
    danger: 'bg-red-50 text-red-700 border border-red-200 min-h-[44px] px-4 hover:bg-red-100',
  };
  const big = variant === 'primary' || variant === 'dark' || variant === 'success';
  return (
    <button type={type} onClick={onClick} disabled={disabled} aria-pressed={active}
      className={`${base} ${styles[variant]} ${active ? 'ring-2 ring-neutral-900 ring-offset-2' : ''} ${className}`}>
      {Icon && <Icon size={big ? 20 : 17} strokeWidth={2.2} />}
      {children}
    </button>
  );
}

/* ------------------------------------------------------------------ Chips */

export function Chip({ label, active, onClick, icon: Icon, tone = 'neutral' }: {
  label: string; active?: boolean; onClick?: () => void; icon?: LucideIcon; tone?: 'neutral' | 'red';
}) {
  const activeCls = tone === 'red' ? 'bg-red-600 text-white border-red-600 shadow-sos' : 'bg-neutral-900 text-white border-neutral-900';
  return (
    <button type="button" onClick={onClick} aria-pressed={active}
      className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-[13px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 focus-visible:ring-offset-1 ${
        active ? activeCls : 'border-neutral-200 bg-white text-neutral-700 hover:border-neutral-300 hover:bg-neutral-50'
      }`}>
      {Icon && <Icon size={14} />}
      {label}
    </button>
  );
}

/* --------------------------------------------------------------- Toggles */

export function Toggle({ checked, onChange, disabled, tone = 'emerald', label }: {
  checked: boolean; onChange?: (v: boolean) => void; disabled?: boolean; tone?: 'emerald' | 'red' | 'neutral'; label?: string;
}) {
  const on = { emerald: 'bg-emerald-500', red: 'bg-red-600', neutral: 'bg-neutral-900' }[tone];
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} disabled={disabled}
      onClick={() => onChange?.(!checked)}
      className={`relative h-7 w-12 shrink-0 rounded-full transition-colors disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 focus-visible:ring-offset-2 ${checked ? on : 'bg-neutral-300'}`}>
      <span className={`absolute top-1 block h-5 w-5 rounded-full bg-white shadow transition-transform ${checked ? 'translate-x-6' : 'translate-x-1'}`} />
    </button>
  );
}

/* ---------------------------------------------------------------- Stepper */

export function Stepper({ label, value, onChange, min = 0, max = 300, step = 1, unit }: {
  label: string; value: number; onChange: (v: number) => void; min?: number; max?: number; step?: number; unit?: string;
}) {
  return (
    <div className="flex items-center justify-between gap-2 rounded-2xl bg-neutral-100 px-3 py-2.5">
      <span className="text-xs font-semibold text-neutral-500">{label}</span>
      <div className="flex items-center gap-1.5">
        <button type="button" aria-label={`Decrease ${label}`} onClick={() => onChange(Math.max(min, value - step))}
          className="flex h-8 w-8 items-center justify-center rounded-full border border-neutral-200 bg-white text-lg font-bold text-neutral-700 shadow-sm transition active:scale-95 hover:bg-neutral-50">−</button>
        <span className="w-12 text-center text-sm font-bold tabular-nums text-neutral-900">{value}{unit}</span>
        <button type="button" aria-label={`Increase ${label}`} onClick={() => onChange(Math.min(max, value + step))}
          className="flex h-8 w-8 items-center justify-center rounded-full border border-neutral-200 bg-white text-lg font-bold text-neutral-700 shadow-sm transition active:scale-95 hover:bg-neutral-50">+</button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ Badge */

export type BadgeTone = 'neutral' | 'green' | 'amber' | 'red' | 'blue' | 'purple' | 'slate';

export function Badge({ children, tone = 'neutral', dot }: { children: ReactNode; tone?: BadgeTone; dot?: boolean }) {
  const tones: Record<BadgeTone, string> = {
    neutral: 'bg-neutral-100 text-neutral-700',
    green: 'bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-600/15',
    amber: 'bg-amber-50 text-amber-700 ring-1 ring-inset ring-amber-600/15',
    red: 'bg-red-50 text-red-700 ring-1 ring-inset ring-red-600/15',
    blue: 'bg-sky-50 text-sky-700 ring-1 ring-inset ring-sky-600/15',
    purple: 'bg-violet-50 text-violet-700 ring-1 ring-inset ring-violet-600/15',
    slate: 'bg-neutral-800 text-neutral-100',
  };
  const dots: Record<BadgeTone, string> = {
    neutral: 'bg-neutral-400', green: 'bg-emerald-500', amber: 'bg-amber-500', red: 'bg-red-500',
    blue: 'bg-sky-500', purple: 'bg-violet-500', slate: 'bg-neutral-300',
  };
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-bold leading-none ${tones[tone]}`}>
      {dot && <span className={`h-1.5 w-1.5 rounded-full ${dots[tone]}`} />}
      {children}
    </span>
  );
}

export function StatusDot({ tone = 'green', pulse }: { tone?: 'green' | 'amber' | 'red' | 'neutral' | 'blue'; pulse?: boolean }) {
  const c = { green: 'bg-emerald-500', amber: 'bg-amber-500', red: 'bg-red-500', neutral: 'bg-neutral-400', blue: 'bg-sky-500' }[tone];
  return (
    <span className="relative inline-flex h-2.5 w-2.5">
      {pulse && <span className={`absolute inline-flex h-full w-full animate-ping rounded-full opacity-60 ${c}`} />}
      <span className={`relative inline-flex h-2.5 w-2.5 rounded-full ${c}`} />
    </span>
  );
}

/* ------------------------------------------------------------------- Card */

export function Card({ children, className = '', onClick }: { children: ReactNode; className?: string; onClick?: () => void }) {
  return (
    <div onClick={onClick} className={`rounded-3xl border border-neutral-200/80 bg-white p-4 shadow-card ${onClick ? 'cursor-pointer transition-shadow hover:shadow-card-hover' : ''} ${className}`}>
      {children}
    </div>
  );
}

export function SectionTitle({ title, sub, action }: { title: string; sub?: string; action?: ReactNode }) {
  return (
    <div className="mb-2 flex items-end justify-between gap-2">
      <div>
        <h2 className="text-[15px] font-bold tracking-tight text-neutral-900">{title}</h2>
        {sub && <p className="text-xs text-neutral-500">{sub}</p>}
      </div>
      {action}
    </div>
  );
}

/* ----------------------------------------------------------------- Fields */

export function Field({ label, value, onChange, type = 'text', placeholder, hint, error, inputMode, maxLength, autoComplete }: {
  label: string; value: string; onChange: (v: string) => void; type?: string; placeholder?: string;
  hint?: string; error?: string; inputMode?: 'text' | 'numeric' | 'tel' | 'email' | 'decimal'; maxLength?: number; autoComplete?: string;
}) {
  return (
    <label className="block">
      <span className="text-xs font-semibold text-neutral-600">{label}</span>
      <input type={type} value={value} placeholder={placeholder} onChange={e => onChange(e.target.value)}
        inputMode={inputMode} maxLength={maxLength} autoComplete={autoComplete}
        className={`mt-1 w-full rounded-xl border bg-white px-3.5 py-2.5 text-sm text-neutral-900 outline-none transition placeholder:text-neutral-400 focus:ring-4 ${
          error ? 'border-red-300 focus:border-red-400 focus:ring-red-500/10' : 'border-neutral-200 focus:border-neutral-400 focus:ring-neutral-900/5'
        }`} />
      {error ? <span className="mt-1 block text-[11px] font-medium text-red-600">{error}</span>
        : hint ? <span className="mt-1 block text-[11px] text-neutral-400">{hint}</span> : null}
    </label>
  );
}

export function TextArea({ label, value, onChange, placeholder, rows = 3, hint, maxLength }: {
  label?: string; value: string; onChange: (v: string) => void; placeholder?: string; rows?: number; hint?: string; maxLength?: number;
}) {
  return (
    <label className="block">
      {label && <span className="text-xs font-semibold text-neutral-600">{label}</span>}
      <textarea value={value} placeholder={placeholder} rows={rows} maxLength={maxLength} onChange={e => onChange(e.target.value)}
        className="mt-1 w-full resize-none rounded-xl border border-neutral-200 bg-white px-3.5 py-2.5 text-sm text-neutral-900 outline-none transition placeholder:text-neutral-400 focus:border-neutral-400 focus:ring-4 focus:ring-neutral-900/5" />
      {hint && <span className="mt-1 block text-[11px] text-neutral-400">{hint}</span>}
    </label>
  );
}

/* ------------------------------------------------------------------- Ring */

export function Ring({ pct, size = 84, stroke = 8, color = '#dc2626', label, children }: {
  pct: number; size?: number; stroke?: number; color?: string; label?: string; children?: ReactNode;
}) {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r;
  const clamped = Math.max(0, Math.min(100, pct));
  return (
    <div className="relative inline-flex items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} stroke="#e7e5e4" strokeWidth={stroke} fill="none" />
        <circle cx={size / 2} cy={size / 2} r={r} stroke={color} strokeWidth={stroke} fill="none"
          strokeDasharray={c} strokeDashoffset={c * (1 - clamped / 100)} strokeLinecap="round"
          style={{ transition: 'stroke-dashoffset 0.6s cubic-bezier(0.4,0,0.2,1)' }} />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center leading-none">
        {children ?? <div className="text-lg font-bold text-neutral-900">{Math.round(pct)}%</div>}
        {label && <div className="mt-0.5 text-[10px] font-medium text-neutral-500">{label}</div>}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------- Feedback UI */

export function Skeleton({ className = '' }: { className?: string }) {
  return <div className={`animate-pulse rounded-xl bg-neutral-200/70 ${className}`} />;
}

export function EmptyState({ icon: Icon, title, hint }: { icon?: LucideIcon; title: string; hint?: string }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-neutral-200 bg-neutral-50/60 px-6 py-10 text-center">
      {Icon && (
        <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-white text-neutral-400 shadow-card">
          <Icon size={20} />
        </div>
      )}
      <p className="text-sm font-semibold text-neutral-700">{title}</p>
      {hint && <p className="mt-1 max-w-xs text-xs text-neutral-500">{hint}</p>}
    </div>
  );
}

export function Stat({ icon: Icon, label, value, sub, tone = 'neutral' }: {
  icon?: LucideIcon; label: string; value: ReactNode; sub?: string; tone?: 'neutral' | 'red' | 'green' | 'amber' | 'blue' | 'purple';
}) {
  const tones = {
    neutral: 'bg-neutral-100 text-neutral-700',
    red: 'bg-red-50 text-red-600',
    green: 'bg-emerald-50 text-emerald-600',
    amber: 'bg-amber-50 text-amber-600',
    blue: 'bg-sky-50 text-sky-600',
    purple: 'bg-violet-50 text-violet-600',
  }[tone];
  return (
    <Card className="flex items-start gap-3 !p-3.5">
      {Icon && <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${tones}`}><Icon size={17} /></div>}
      <div className="min-w-0">
        <div className="truncate text-[11px] font-semibold uppercase tracking-wide text-neutral-500">{label}</div>
        <div className="text-xl font-extrabold tabular-nums leading-tight text-neutral-900">{value}</div>
        {sub && <div className="truncate text-[11px] text-neutral-500">{sub}</div>}
      </div>
    </Card>
  );
}

/* ------------------------------------------------------------------ Modal */

export function Modal({ open, onClose, title, children, footer, size = 'md' }: {
  open: boolean; onClose: () => void; title?: ReactNode; children: ReactNode; footer?: ReactNode; size?: 'sm' | 'md' | 'lg';
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  const width = { sm: 'sm:max-w-sm', md: 'sm:max-w-md', lg: 'sm:max-w-2xl' }[size];
  return (
    <div className="fixed inset-0 z-[1400] flex items-end justify-center sm:items-center sm:p-4" role="dialog" aria-modal="true">
      <div className="absolute inset-0 animate-fade-in bg-neutral-950/45 backdrop-blur-[2px]" onClick={onClose} />
      <div className={`relative z-10 max-h-[90vh] w-full overflow-y-auto rounded-t-3xl bg-white p-5 shadow-sheet animate-slide-up sm:rounded-3xl sm:animate-fade-up ${width}`}>
        <div className="mb-3 flex items-start justify-between gap-3">
          {title && <h3 className="text-base font-bold tracking-tight text-neutral-900">{title}</h3>}
          <button type="button" onClick={onClose} aria-label="Close"
            className="-mr-1 -mt-1 ml-auto flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-neutral-400 transition hover:bg-neutral-100 hover:text-neutral-700">
            <X size={18} />
          </button>
        </div>
        {children}
        {footer && <div className="mt-4">{footer}</div>}
      </div>
    </div>
  );
}

/* ----------------------------------------------------------------- Toasts */

type ToastTone = 'neutral' | 'success' | 'error' | 'warning' | 'info';
interface ToastItem { id: number; msg: string; tone: ToastTone }
let toastItems: ToastItem[] = [];
const toastListeners = new Set<(v: ToastItem[]) => void>();
function emitToasts() { toastListeners.forEach(l => l(toastItems)); }

export function toast(msg: string, tone: ToastTone = 'neutral') {
  const item: ToastItem = { id: Date.now() + Math.random(), msg, tone };
  toastItems = [...toastItems.slice(-3), item];
  emitToasts();
  setTimeout(() => { toastItems = toastItems.filter(t => t.id !== item.id); emitToasts(); }, 3400);
}

export function Toaster() {
  const [list, setList] = useState<ToastItem[]>([]);
  useEffect(() => {
    toastListeners.add(setList);
    setList(toastItems);
    return () => { toastListeners.delete(setList); };
  }, []);
  if (!list.length) return null;
  const meta: Record<ToastTone, { icon: LucideIcon; cls: string }> = {
    neutral: { icon: Info, cls: 'bg-neutral-900 text-white' },
    success: { icon: CheckCircle2, cls: 'bg-emerald-600 text-white' },
    error: { icon: XCircle, cls: 'bg-red-600 text-white' },
    warning: { icon: AlertTriangle, cls: 'bg-amber-500 text-white' },
    info: { icon: Info, cls: 'bg-neutral-900 text-white' },
  };
  return (
    <div className="pointer-events-none fixed inset-x-0 top-3 z-[1600] flex flex-col items-center gap-2 px-4">
      {list.map(t => {
        const M = meta[t.tone];
        return (
          <div key={t.id} className={`pointer-events-auto flex max-w-sm items-center gap-2 rounded-2xl px-4 py-2.5 text-sm font-semibold shadow-card-hover animate-fade-up ${M.cls}`}>
            <M.icon size={16} className="shrink-0" />
            <span>{t.msg}</span>
          </div>
        );
      })}
    </div>
  );
}
