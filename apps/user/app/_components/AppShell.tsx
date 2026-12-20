'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Brand, StatusDot, drainQueue, rpc, toast, useOnline, useQueueCount, useStore, writeStore,
  type CitizenProfile, type DemoAccount,
} from '@setu/shared';
import { ClipboardList, HeartPulse, Home, User, WifiOff } from 'lucide-react';
import FirstAidTab from './FirstAidTab';
import HomeTab from './HomeTab';
import ProfileTab from './ProfileTab';
import ReportTab from './ReportTab';
import { EMPTY_PROFILE, normalizeProfile } from './helpers';

type Tab = 'home' | 'report' | 'firstaid' | 'profile';

const TABS: { id: Tab; label: string; icon: typeof Home }[] = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'report', label: 'Report', icon: ClipboardList },
  { id: 'firstaid', label: 'First Aid', icon: HeartPulse },
  { id: 'profile', label: 'Profile', icon: User },
];

export default function AppShell({ account }: { account: DemoAccount }) {
  const [tab, setTab] = useState<Tab>('home');
  const online = useOnline();
  const queueCount = useQueueCount();

  const fallback = account.profile ?? EMPTY_PROFILE;
  const storedProfile = useStore<CitizenProfile>(`user_profile_${account.id}`, fallback);
  const profile = normalizeProfile(storedProfile, fallback);
  const firstName = (profile.full_name || account.full_name || '').trim().split(/\s+/)[0] || 'there';

  /* ------------------------------------------- offline queue drain (U6/U7) */
  const drainingRef = useRef(false);
  const drain = useCallback(async () => {
    if (drainingRef.current) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    drainingRef.current = true;
    try {
      await drainQueue(async a => {
        if (a.kind === 'create_incident') {
          const inc = rpc.createIncident(a.payload as any);
          writeStore(`user_queued_sos_${account.id}`, false);
          writeStore(`user_active_${account.id}`, inc.id);
          toast('SOS sent — help is on the way', 'success');
        } else if (a.kind === 'create_report') {
          rpc.createReport(a.payload as any);
        } else {
          throw new Error(`Unsupported queued action: ${a.kind}`);
        }
      });
    } catch (e: any) {
      toast(e?.message ?? 'Something went wrong', 'error');
    } finally {
      drainingRef.current = false;
    }
  }, [account.id]);

  useEffect(() => {
    void drain();
    const onOnline = () => {
      void drain();
    };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [drain]);

  useEffect(() => {
    try {
      window.scrollTo(0, 0);
    } catch {
      /* ignore */
    }
  }, [tab]);

  const signOut = () => {
    try {
      writeStore('user_session', null);
    } catch (e: any) {
      toast(e?.message ?? 'Something went wrong', 'error');
    }
  };

  return (
    <div className="min-h-[100dvh] bg-neutral-50 text-neutral-900">
      {/* Sticky header */}
      <header className="sticky top-0 z-30 border-b border-neutral-200/70 bg-neutral-50/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-md items-center gap-2.5 px-4 py-2.5">
          <Brand size="sm" />
          <p className="min-w-0 flex-1 truncate text-sm font-semibold text-neutral-700">Hi, {firstName}</p>
          <div className="flex shrink-0 items-center gap-1.5">
            {queueCount > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-1 text-[11px] font-bold leading-none text-amber-800">
                <WifiOff size={12} />
                {queueCount} queued
              </span>
            )}
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-[11px] font-bold leading-none ${
                online ? 'bg-emerald-50 text-emerald-700' : 'bg-neutral-200 text-neutral-700'
              }`}
            >
              <StatusDot tone={online ? 'green' : 'neutral'} />
              {online ? 'Online' : 'Offline'}
            </span>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-md px-4 pb-28 pt-4">
        {tab === 'home' && <HomeTab account={account} onGoProfile={() => setTab('profile')} onReportAccident={() => setTab('report')} />}
        {tab === 'report' && <ReportTab account={account} profile={profile} />}
        {tab === 'firstaid' && <FirstAidTab onReportAccident={() => setTab('report')} />}
        {tab === 'profile' && <ProfileTab account={account} onSignOut={signOut} />}
      </main>

      {/* Bottom tab bar */}
      <nav
        aria-label="Primary"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-neutral-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md"
      >
        <div className="mx-auto grid max-w-md grid-cols-4">
          {TABS.map(t => {
            const active = tab === t.id;
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                aria-current={active ? 'page' : undefined}
                className={`flex min-h-[56px] flex-col items-center justify-center gap-1 pb-1 pt-1.5 text-[11px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-red-500 ${
                  active ? 'text-red-600' : 'text-neutral-500 hover:text-neutral-800'
                }`}
              >
                <Icon size={22} strokeWidth={active ? 2.5 : 2} />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
