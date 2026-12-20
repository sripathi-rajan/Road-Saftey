'use client';
import { useState } from 'react';
import {
  Brand, Btn, Card, Chip, Field, toast, authenticate, accountsForApp, writeStore,
  type DemoAccount,
} from '@setu/shared';
import { ChevronRight, Info, Siren } from 'lucide-react';

export default function LoginScreen({ onLogin }: { onLogin: (account: DemoAccount) => void }) {
  const admin = accountsForApp('control')[0];
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');

  const quickFill = () => {
    if (!admin) return;
    setEmail(admin.email);
    setPassword(admin.password);
    setError('');
  };

  const submit = () => {
    if (!email.trim() || !password) {
      setError('Enter your email and password to continue.');
      return;
    }
    try {
      const res = authenticate('control', email, password);
      if (!res.ok) {
        setError(res.error);
        toast(res.error, 'error');
        return;
      }
      setError('');
      writeStore('control_session', { accountId: res.account.id });
      toast(`Welcome, ${res.account.full_name}`, 'success');
      onLogin(res.account);
    } catch (e: any) {
      toast(e?.message ?? 'Something went wrong', 'error');
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-neutral-50">
      <header className="bg-neutral-900 px-4 py-3.5 text-white">
        <div className="mx-auto w-full max-w-6xl">
          <Brand size="sm" onDark subtitle="Control Room" />
        </div>
      </header>

      <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-10">
        <div className="mb-6">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-red-50 text-red-600">
            <Siren size={24} strokeWidth={2.2} />
          </div>
          <h1 className="mt-4 text-2xl font-extrabold tracking-tight text-neutral-900">Control room sign in</h1>
          <p className="mt-1 text-sm text-neutral-500">
            Monitor live incidents, dispatch units, coordinate hospitals and keep the roads clear.
          </p>
        </div>

        <Card className="!p-5">
          <form
            onSubmit={(e) => { e.preventDefault(); submit(); }}
            className="space-y-3"
            noValidate
          >
            <Field
              label="Email"
              value={email}
              onChange={(v) => { setEmail(v); if (error) setError(''); }}
              type="email"
              placeholder="control@safedrive.demo"
              autoComplete="username"
              inputMode="email"
            />
            <Field
              label="Password"
              value={password}
              onChange={(v) => { setPassword(v); if (error) setError(''); }}
              type="password"
              placeholder="Enter password"
              autoComplete="current-password"
            />
            {error && (
              <p className="rounded-xl bg-red-50 px-3 py-2 text-xs font-semibold text-red-700" role="alert">{error}</p>
            )}
            <Btn type="submit" variant="dark" className="w-full" icon={ChevronRight}>Sign in</Btn>
          </form>

          <div className="mt-4 flex items-center justify-between gap-3 rounded-2xl border border-neutral-200 bg-neutral-50 px-3.5 py-3">
            <div className="min-w-0">
              <div className="text-[11px] font-semibold text-neutral-500">Demo admin account</div>
              <div className="truncate font-mono text-xs font-semibold text-neutral-800">
                {admin?.email ?? 'control@safedrive.demo'}
              </div>
            </div>
            <Chip label="Quick fill" onClick={quickFill} />
          </div>
        </Card>

        <p className="mt-4 flex items-start justify-center gap-1.5 text-center text-[11px] text-neutral-400">
          <Info size={13} className="mt-px shrink-0" />
          <span>Demo password for all accounts is <span className="font-mono text-neutral-500">demo1234</span></span>
        </p>
      </div>
    </div>
  );
}
