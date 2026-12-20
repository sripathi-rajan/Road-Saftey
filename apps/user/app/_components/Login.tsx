'use client';
import { useState } from 'react';
import { Brand, Btn, Card, Field, accountsForApp, authenticate, toast, writeStore } from '@setu/shared';
import { ChevronRight } from 'lucide-react';

const ACCOUNTS = accountsForApp('user');

export default function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');

  const signIn = () => {
    setError('');
    try {
      const res = authenticate('user', email, password);
      if (!res.ok) {
        setError(res.error);
        toast(res.error, 'error');
        return;
      }
      writeStore('user_session', { accountId: res.account.id });
    } catch (e: any) {
      toast(e?.message ?? 'Something went wrong', 'error');
    }
  };

  const quickFill = (accEmail: string, accPassword: string) => {
    setEmail(accEmail);
    setPassword(accPassword);
    setError('');
  };

  return (
    <div className="min-h-[100dvh] bg-neutral-50 text-neutral-900">
      <div className="mx-auto flex min-h-[100dvh] max-w-md flex-col justify-center px-5 py-10">
        <div className="mb-8">
          <Brand size="lg" />
          <h1 className="mt-6 text-2xl font-black tracking-tight text-neutral-900">Sign in</h1>
          <p className="mt-1 text-sm text-neutral-500">Crash detection, SOS and golden-hour response.</p>
        </div>

        <Card className="!p-5">
          <form
            className="space-y-3.5"
            noValidate
            onSubmit={e => {
              e.preventDefault();
              signIn();
            }}
          >
            <Field
              label="Email"
              value={email}
              onChange={setEmail}
              type="email"
              inputMode="email"
              placeholder="you@example.com"
              autoComplete="username"
            />
            <Field
              label="Password"
              value={password}
              onChange={setPassword}
              type="password"
              placeholder="••••••••"
              autoComplete="current-password"
              error={error || undefined}
            />
            <Btn type="submit" className="w-full" icon={ChevronRight}>
              Sign in
            </Btn>
          </form>
        </Card>

        <div className="mt-6">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-neutral-500">Demo accounts</p>
          <div className="space-y-2">
            {ACCOUNTS.map(a => (
              <button
                key={a.id}
                type="button"
                onClick={() => quickFill(a.email, a.password)}
                className="flex min-h-[56px] w-full items-center gap-3 rounded-2xl border border-neutral-200 bg-white px-4 py-2.5 text-left shadow-card transition hover:border-neutral-300 hover:bg-neutral-50 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 focus-visible:ring-offset-1"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-neutral-900 text-xs font-black text-white">
                  {(a.full_name || '?').trim().charAt(0).toUpperCase()}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-bold text-neutral-900">{a.full_name}</span>
                  <span className="block truncate text-xs text-neutral-500">{a.email}</span>
                </span>
                <ChevronRight size={16} className="shrink-0 text-neutral-400" />
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
