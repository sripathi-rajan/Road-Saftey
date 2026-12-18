'use client';
import { ReactNode } from 'react';
import { LucideIcon } from 'lucide-react';

export function Btn({ children, onClick, variant = 'primary', className = '', disabled, icon: Icon }: {
  children: ReactNode; onClick?: () => void; variant?: 'primary' | 'ghost' | 'danger' | 'dark';
  className?: string; disabled?: boolean; icon?: LucideIcon;
}) {
  const base = 'flex items-center justify-center gap-2 rounded-2xl font-semibold transition active:scale-[0.98] disabled:opacity-40 disabled:active:scale-100';
  const styles = {
    primary: 'bg-red-600 text-white min-h-[56px] px-6 text-lg',
    dark: 'bg-neutral-900 text-white min-h-[56px] px-6 text-lg',
    ghost: 'bg-neutral-100 text-neutral-900 min-h-[48px] px-5',
    danger: 'bg-red-100 text-red-700 min-h-[44px] px-4',
  }[variant];
  return (
    <button onClick={onClick} disabled={disabled} className={`${base} ${styles} ${className}`}>
      {Icon && <Icon size={variant === 'primary' || variant === 'dark' ? 22 : 18} />}
      {children}
    </button>
  );
}

export function Chip({ label, active, onClick }: { label: string; active?: boolean; onClick?: () => void }) {
  return (
    <button onClick={onClick} className={`rounded-full px-4 py-2.5 text-sm font-semibold border transition ${
      active ? 'bg-neutral-900 text-white border-neutral-900' : 'bg-white text-neutral-700 border-neutral-200'
    }`}>
      {label}
    </button>
  );
}

export function Stepper({ label, value, onChange, min = 0, max = 300, step = 1, unit }: {
  label: string; value: number; onChange: (v: number) => void; min?: number; max?: number; step?: number; unit?: string;
}) {
  return (
    <div className="flex items-center justify-between rounded-xl bg-neutral-100 px-3 py-2.5">
      <span className="text-sm font-medium text-neutral-600">{label}</span>
      <div className="flex items-center gap-3">
        <button onClick={() => onChange(Math.max(min, value - step))} className="h-9 w-9 rounded-full bg-white shadow text-lg font-bold">−</button>
        <span className="w-14 text-center font-bold tabular-nums">{value}{unit}</span>
        <button onClick={() => onChange(Math.min(max, value + step))} className="h-9 w-9 rounded-full bg-white shadow text-lg font-bold">+</button>
      </div>
    </div>
  );
}

export function Badge({ children, tone = 'neutral' }: { children: ReactNode; tone?: 'neutral' | 'green' | 'amber' | 'red' | 'blue' }) {
  const tones = {
    neutral: 'bg-neutral-100 text-neutral-700', green: 'bg-emerald-100 text-emerald-700',
    amber: 'bg-amber-100 text-amber-700', red: 'bg-red-100 text-red-700', blue: 'bg-sky-100 text-sky-700',
  }[tone];
  return <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-bold ${tones}`}>{children}</span>;
}

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-2xl bg-white border border-neutral-200 p-4 ${className}`}>{children}</div>;
}

export function Field({ label, value, onChange, type = 'text', placeholder }: {
  label: string; value: string; onChange: (v: string) => void; type?: string; placeholder?: string;
}) {
  return (
    <label className="block">
      <span className="text-xs font-semibold text-neutral-500">{label}</span>
      <input type={type} value={value} placeholder={placeholder} onChange={e => onChange(e.target.value)}
        className="mt-1 w-full rounded-xl border border-neutral-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-neutral-400" />
    </label>
  );
}

export function Ring({ pct, size = 84, stroke = 8, color = '#dc2626', label }: { pct: number; size?: number; stroke?: number; color?: string; label?: string }) {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r;
  return (
    <div className="relative inline-flex items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} stroke="#e5e5e5" strokeWidth={stroke} fill="none" />
        <circle cx={size / 2} cy={size / 2} r={r} stroke={color} strokeWidth={stroke} fill="none"
          strokeDasharray={c} strokeDashoffset={c * (1 - Math.min(100, pct) / 100)} strokeLinecap="round" />
      </svg>
      <div className="absolute text-center">
        <div className="text-lg font-bold">{pct}%</div>
        {label && <div className="text-[10px] text-neutral-500">{label}</div>}
      </div>
    </div>
  );
}
