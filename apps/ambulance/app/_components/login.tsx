'use client';
import { useState } from 'react';
import type { FormEvent } from 'react';
import { accountsForApp, authenticate, Brand } from '@setu/shared';
import type { DemoAccount } from '@setu/shared';
import { AlertTriangle, ChevronRight } from 'lucide-react';
import { Btn, Panel, TextField } from './dark';

function initials(name: string): string {
  return name.replace(/[^A-Za-z ]/g, '').split(/\s+/).filter(Boolean).slice(0, 2).map(p => p[0]?.toUpperCase() ?? '').join('') || 'DR';
}

export function LoginScreen({ onLogin }: { onLogin: (acc: DemoAccount) => void }) {
  const accounts = accountsForApp('ambulance');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);

  const signIn = () => {
    if (!email.trim() || !password) {
      setError('Enter your email and password');
      return;
    }
    const res = authenticate('ambulance', email.trim(), password);
    if (res.ok) {
      setError(null);
      onLogin(res.account);
    } else {
      setError(res.error);
    }
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    signIn();
  };

  const quick = (acc: DemoAccount) => {
    const res = authenticate('ambulance', acc.email, acc.password);
    if (res.ok) {
      setEmail(acc.email);
      setPassword(acc.password);
      setError(null);
      onLogin(res.account);
    } else {
      setError(res.error);
    }
  };

  return (
    <div className="min-h-[100dvh] bg-neutral-50 text-neutral-800">
      <div className="mx-auto flex min-h-[100dvh] w-full max-w-md flex-col justify-center px-5 py-10">
        <div className="mb-7">
          <Brand size="lg" onDark subtitle="Ambulance" />
          <h1 className="mt-6 text-[26px] font-black leading-tight tracking-tight text-neutral-900">Crew sign in</h1>
          <p className="mt-1 text-sm font-medium text-neutral-500">Unit console for crash dispatch and golden-hour transport.</p>
        </div>

        <Panel className="space-y-3">
          <form onSubmit={submit} className="space-y-3">
            <TextField
              label="Email"
              value={email}
              onChange={v => {
                setEmail(v);
                setError(null);
              }}
              type="email"
              inputMode="email"
              autoComplete="username"
              placeholder="driver1@safedrive.demo"
            />
            <TextField
              label="Password"
              value={password}
              onChange={v => {
                setPassword(v);
                setError(null);
              }}
              type="password"
              autoComplete="current-password"
              placeholder="••••••••"
              onSubmit={signIn}
            />
            {error && (
              <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-xs font-semibold text-red-700" role="alert">
                <AlertTriangle size={14} className="shrink-0" />
                {error}
              </div>
            )}
            <Btn type="submit" variant="primary" full icon={ChevronRight}>
              Sign in
            </Btn>
          </form>
        </Panel>

        <div className="mt-7">
          <div className="mb-2 px-1 text-[11px] font-bold uppercase tracking-[0.16em] text-neutral-500">On-duty crews</div>
          <div className="space-y-2">
            {accounts.map(acc => (
              <button
                key={acc.id}
                type="button"
                onClick={() => quick(acc)}
                className="flex min-h-[56px] w-full items-center justify-between gap-3 rounded-2xl border border-neutral-200 bg-white px-4 py-2.5 text-left transition hover:border-neutral-300 hover:bg-neutral-100 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500"
              >
                <span className="flex min-w-0 items-center gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-neutral-100 text-[11px] font-black text-neutral-500">
                    {initials(acc.full_name)}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-bold text-neutral-900">{acc.full_name}</span>
                    <span className="block truncate text-[11px] font-medium text-neutral-500">{acc.email}</span>
                  </span>
                </span>
                <ChevronRight size={16} className="shrink-0 text-neutral-600" />
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
