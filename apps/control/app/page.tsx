'use client';
import { useCallback, useEffect, useState } from 'react';
import {
  Brand, Skeleton, Toaster, useOnline, rpc, accountsForApp, readStore, writeStore,
  type DemoAccount,
} from '@setu/shared';
import { Activity, BarChart3, ClipboardList, LogOut, Plus } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import LoginScreen from './_components/LoginScreen';
import OpsTab from './_components/OpsTab';
import ReportsTab from './_components/ReportsTab';
import AnalyticsTab from './_components/AnalyticsTab';
import AddUnitModal from './_components/AddUnitModal';
import { fmtClock } from './_components/utils';

type TabId = 'ops' | 'reports' | 'analytics';

const TABS: { id: TabId; label: string; icon: LucideIcon }[] = [
  { id: 'ops', label: 'Ops', icon: Activity },
  { id: 'reports', label: 'Reports', icon: ClipboardList },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
];

/* ------------------------------------------------------------------ splash */

function Splash() {
  return (
    <div className="flex min-h-screen flex-col bg-neutral-50">
      <header className="bg-neutral-900 px-4 py-3.5">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between">
          <Brand size="sm" onDark subtitle="Control Room" />
          <Skeleton className="h-8 w-24 !bg-white/10" />
        </div>
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-4">
        <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
          {[0, 1, 2, 3].map(i => (
            <Skeleton key={i} className="h-[74px] rounded-2xl" />
          ))}
        </div>
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_400px]">
          <div className="space-y-2.5">
            <Skeleton className="h-[300px] rounded-3xl lg:h-[560px]" />
            <Skeleton className="h-10 w-full rounded-2xl" />
          </div>
          <div className="space-y-3">
            <Skeleton className="h-16 w-full rounded-2xl" />
            <Skeleton className="h-14 w-full rounded-2xl" />
            <Skeleton className="h-72 w-full rounded-3xl" />
          </div>
        </div>
      </main>
    </div>
  );
}

/* ------------------------------------------------------------------- shell */

function Shell({ account, onLogout }: { account: DemoAccount; onLogout: () => void }) {
  const [tab, setTab] = useState<TabId>('ops');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [addUnitOpen, setAddUnitOpen] = useState(false);
  const [now, setNow] = useState<number>(() => Date.now());
  const online = useOnline();

  // Control is the only writer of wave advances: expire stale broadcast offers every 4 s.
  useEffect(() => {
    const t = setInterval(() => {
      try { rpc.expireOffers(); } catch { /* ignore */ }
    }, 4000);
    return () => clearInterval(t);
  }, []);

  // Live wall clock.
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const logout = () => {
    try { writeStore('control_session', null); } catch { /* ignore */ }
    onLogout();
  };

  const handleReset = useCallback(() => {
    setSelectedId(null);
    try {
      // resetDemoData() wipes every setu112_* key, so restore this session right away.
      writeStore('control_session', { accountId: account.id });
    } catch { /* ignore */ }
  }, [account.id]);

  return (
    <div className="min-h-screen bg-neutral-50">
      {/* ------------------------------------------------------------ header */}
      <header className="sticky top-0 z-[1000] bg-neutral-900 text-white shadow-bar">
        <div className="mx-auto flex h-14 w-full max-w-6xl items-center gap-2 px-4 sm:gap-3">
          <Brand size="sm" onDark subtitle="Control Room" />

          {/* desktop pill tabs */}
          <nav className="ml-5 hidden items-center gap-1 rounded-full bg-white/10 p-1 lg:flex" aria-label="Sections">
            {TABS.map(t => {
              const Icon = t.icon;
              const active = tab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  aria-current={active ? 'page' : undefined}
                  className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-sm font-semibold transition-colors ${
                    active ? 'bg-white text-neutral-900 shadow-sm' : 'text-neutral-300 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <Icon size={15} />
                  {t.label}
                </button>
              );
            })}
          </nav>

          <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
            <span
              className="font-mono text-[11px] tabular-nums tracking-tight text-neutral-300 sm:text-xs"
              aria-label="Current time"
            >
              {fmtClock(now)}
            </span>

            <span
              className={`inline-flex h-8 items-center gap-1.5 rounded-full px-2.5 text-xs font-semibold ${
                online ? 'bg-emerald-500/15 text-emerald-300' : 'bg-red-500/15 text-red-300'
              }`}
              title={online ? 'Online' : 'Offline'}
            >
              <span className={`h-1.5 w-1.5 rounded-full ${online ? 'bg-emerald-400' : 'bg-red-400'}`} />
              <span className="hidden sm:inline">{online ? 'Online' : 'Offline'}</span>
            </span>

            <button
              type="button"
              onClick={() => setAddUnitOpen(true)}
              aria-label="Add unit"
              title="Add unit"
              className="inline-flex h-9 items-center justify-center gap-1.5 rounded-full bg-white px-2.5 text-xs font-bold text-neutral-900 transition hover:bg-neutral-200 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 focus-visible:ring-offset-2 focus-visible:ring-offset-neutral-900"
            >
              <Plus size={16} strokeWidth={2.5} />
              <span className="hidden sm:inline">Add unit</span>
            </button>

            <button
              type="button"
              onClick={logout}
              aria-label="Sign out"
              title={`Sign out — ${account.full_name}`}
              className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-neutral-200 transition hover:bg-white/20 hover:text-white active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 focus-visible:ring-offset-2 focus-visible:ring-offset-neutral-900"
            >
              <LogOut size={16} />
            </button>
          </div>
        </div>
      </header>

      {/* -------------------------------------------------------------- main */}
      <main className="mx-auto w-full max-w-6xl px-4 pb-28 pt-4 lg:pb-12">
        <div key={tab} className="animate-fade-up">
          {tab === 'ops' && <OpsTab now={now} selectedId={selectedId} onSelect={setSelectedId} />}
          {tab === 'reports' && <ReportsTab now={now} />}
          {tab === 'analytics' && <AnalyticsTab onReset={handleReset} />}
        </div>
      </main>

      {/* ------------------------------------------------- mobile bottom nav */}
      <nav
        className="fixed inset-x-0 bottom-0 z-[1000] border-t border-neutral-200 bg-white/95 backdrop-blur safe-bottom lg:hidden"
        aria-label="Sections"
      >
        <div className="mx-auto grid w-full max-w-6xl grid-cols-3 px-4 pt-1.5">
          {TABS.map(t => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                aria-current={active ? 'page' : undefined}
                className={`flex flex-col items-center justify-center gap-0.5 py-1 text-[10px] font-bold transition-colors ${
                  active ? 'text-neutral-900' : 'text-neutral-400'
                }`}
              >
                <span
                  className={`flex h-8 w-14 items-center justify-center rounded-full transition-colors ${
                    active ? 'bg-neutral-900 text-white' : 'bg-transparent'
                  }`}
                >
                  <Icon size={17} />
                </span>
                {t.label}
              </button>
            );
          })}
        </div>
      </nav>

      <AddUnitModal open={addUnitOpen} onClose={() => setAddUnitOpen(false)} />
    </div>
  );
}

/* -------------------------------------------------------------------- root */

export default function ControlApp() {
  const [ready, setReady] = useState(false);
  const [account, setAccount] = useState<DemoAccount | null>(null);

  useEffect(() => {
    try {
      const saved = readStore<{ accountId?: string } | null>('control_session', null);
      if (saved && typeof saved.accountId === 'string') {
        const acc = accountsForApp('control').find(a => a.id === saved.accountId) ?? null;
        if (acc) setAccount(acc);
      }
    } catch { /* ignore */ }
    setReady(true);
  }, []);

  if (!ready) {
    return (
      <>
        <Splash />
        <Toaster />
      </>
    );
  }

  if (!account) {
    return (
      <>
        <LoginScreen onLogin={setAccount} />
        <Toaster />
      </>
    );
  }

  return (
    <>
      <Shell account={account} onLogout={() => setAccount(null)} />
      <Toaster />
    </>
  );
}
