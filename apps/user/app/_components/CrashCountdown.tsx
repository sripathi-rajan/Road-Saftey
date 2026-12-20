'use client';
import { Siren } from 'lucide-react';

/** Full-screen crash countdown. Rendered above header, tab bar and modals. */
export default function CrashCountdown({ seconds, onCancel }: { seconds: number; onCancel: () => void }) {
  return (
    <div
      className="fixed inset-0 z-[1300] flex flex-col items-center justify-center bg-neutral-950 px-6 pb-10 text-center text-white"
      role="alertdialog"
      aria-modal="true"
      aria-label="Crash detected"
    >
      <div className="relative flex h-60 w-60 items-center justify-center">
        <span className="absolute inset-0 rounded-full bg-red-600/30 animate-pulse-ring" aria-hidden="true" />
        <span
          className="absolute inset-5 rounded-full bg-red-600/25 animate-pulse-ring"
          style={{ animationDelay: '0.6s' }}
          aria-hidden="true"
        />
        <div className="relative flex h-44 w-44 flex-col items-center justify-center rounded-full border-4 border-red-500 bg-red-600/15 shadow-[0_0_60px_-10px_rgba(220,38,38,0.85)]">
          <Siren size={26} className="mb-1 text-red-400" />
          <span className="text-7xl font-black leading-none tabular-nums">{seconds}</span>
        </div>
      </div>

      <h2 className="mt-8 text-2xl font-black tracking-tight">Crash detected</h2>
      <p className="mt-1.5 text-sm font-medium text-neutral-400">SOS will be sent in {seconds}s</p>

      <button
        type="button"
        onClick={onCancel}
        className="mt-10 min-h-[64px] w-full max-w-xs rounded-2xl bg-white px-6 text-lg font-extrabold text-red-600 shadow-xl transition active:scale-[0.98] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-white/30"
      >
        {"I'm OK — Cancel"}
      </button>
    </div>
  );
}
