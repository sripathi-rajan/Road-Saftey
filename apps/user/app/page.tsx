'use client';
import { useEffect, useState } from 'react';
import { Brand, Skeleton, Toaster, accountsForApp, useStore } from '@setu/shared';
import AppShell from './_components/AppShell';
import Login from './_components/Login';

interface Session {
  accountId?: string;
}

function Splash() {
  return (
    <div className="min-h-[100dvh] bg-neutral-50">
      <div className="mx-auto flex min-h-[100dvh] max-w-md flex-col gap-4 px-4 py-6">
        <Brand size="md" />
        <Skeleton className="h-24 w-full rounded-3xl" />
        <Skeleton className="h-44 w-full rounded-3xl" />
        <Skeleton className="h-36 w-full rounded-3xl" />
      </div>
    </div>
  );
}

export default function UserAppPage() {
  // Wait for mount before choosing login vs app (avoids login flash while stores hydrate).
  const [ready, setReady] = useState(false);
  const session = useStore<Session | null>('user_session', null);
  useEffect(() => {
    setReady(true);
  }, []);

  // PWA: register the service worker relative to the manifest base path.
  useEffect(() => {
    try {
      if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
      const href = document.querySelector('link[rel="manifest"]')?.getAttribute('href') ?? '';
      const base = href ? href.split('manifest.webmanifest')[0] : '/';
      const url = `${base.endsWith('/') ? base : `${base}/`}sw.js`;
      navigator.serviceWorker.register(url).catch(() => {});
    } catch {
      /* ignore */
    }
  }, []);

  if (!ready) return <Splash />;

  const accountId = session && typeof session.accountId === 'string' ? session.accountId : null;
  const account = accountId ? (accountsForApp('user').find(a => a.id === accountId) ?? null) : null;

  return (
    <>
      {account ? <AppShell key={account.id} account={account} /> : <Login />}
      <Toaster />
    </>
  );
}
