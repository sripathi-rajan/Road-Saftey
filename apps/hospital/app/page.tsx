'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Brand, Badge, Btn, Card, Chip, Field, Skeleton, Toaster, toast,
  ROUTING, rpc, useDb, useStore, writeStore, accountsForApp, authenticate, seedDemoCases,
} from '@setu/shared';
import type {
  Ambulance, DemoAccount, DoctorOnDuty, Hospital, HospitalRequest, Incident, PatientCase, StaffRole,
} from '@setu/shared';
import { Activity, Inbox, LogOut } from 'lucide-react';
import IncomingTab from './_components/IncomingTab';
import OverviewTab from './_components/OverviewTab';

interface HospitalSession {
  accountId: string;
  staffRole: StaffRole;
}

const STAFF_ROLES: { id: StaffRole; label: string }[] = [
  { id: 'doctor', label: 'Doctor' },
  { id: 'nurse', label: 'Nurse' },
  { id: 'billing', label: 'Billing' },
  { id: 'admin', label: 'Admin' },
];

const TABS = [
  { id: 'incoming', label: 'Incoming', icon: Inbox },
  { id: 'overview', label: 'Overview', icon: Activity },
] as const;

type TabId = typeof TABS[number]['id'];

function roleLabel(role: StaffRole): string {
  return STAFF_ROLES.find(r => r.id === role)?.label ?? role;
}

function Splash() {
  return (
    <div className="min-h-screen bg-neutral-50">
      <div className="mx-auto w-full max-w-md px-4 py-5">
        <Brand size="md" subtitle="Hospital portal" />
        <div className="mt-6 space-y-3">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-40 w-full" />
          <Skeleton className="h-40 w-full" />
        </div>
      </div>
    </div>
  );
}

export default function HospitalApp() {
  const [ready, setReady] = useState(false);
  useEffect(() => { setReady(true); }, []);

  const session = useStore<HospitalSession | null>('hospital_session', null);
  const accounts = useMemo(() => accountsForApp('hospital'), []);
  const account = session ? accounts.find(a => a.id === session.accountId) ?? null : null;
  const staffRole: StaffRole = session?.staffRole ?? 'doctor';

  const [hospitals] = useDb<Hospital[]>('hospitals');
  const [doctors] = useDb<DoctorOnDuty[]>('doctors');
  const [incidents] = useDb<Incident[]>('incidents');
  const [ambulances] = useDb<Ambulance[]>('ambulances');
  const [allCases] = useDb<PatientCase[]>('cases');
  const [allRequests] = useDb<HospitalRequest[]>('requests');

  const hospital = account ? hospitals.find(h => h.id === account.hospital_id) ?? null : null;
  const hospitalId = account?.hospital_id ?? null;

  // Login form
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loginRole, setLoginRole] = useState<StaffRole>('doctor');

  // App state — read-only information portal
  const [tab, setTab] = useState<TabId>('incoming');
  const [now, setNow] = useState<number>(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const seededRef = useRef<Set<string>>(new Set());
  const prevAccountRef = useRef<string | null>(null);

  // Seed demo cases once per hospital per mount (after login or on mount with session).
  useEffect(() => {
    if (!hospitalId) return;
    if (seededRef.current.has(hospitalId)) return;
    seededRef.current.add(hospitalId);
    try {
      seedDemoCases(hospitalId);
    } catch {
      /* non-fatal: demo seeding is best-effort */
    }
  }, [hospitalId]);

  // Live heartbeat: ping on sign-in/mount and every 60 s while this portal is open.
  useEffect(() => {
    if (!hospitalId) return;
    const beat = () => {
      try { rpc.hospitalHeartbeat({ hospital_id: hospitalId }); } catch { /* ignore */ }
    };
    beat();
    const t = setInterval(beat, ROUTING.heartbeatIntervalSec * 1000);
    const onVisible = () => { if (document.visibilityState === 'visible') beat(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [hospitalId]);

  const myCases = useMemo(
    () => (hospitalId ? allCases.filter(c => c.hospital_id === hospitalId) : []),
    [allCases, hospitalId],
  );

  // Reset tab on account change.
  useEffect(() => {
    const id = account?.id ?? null;
    if (prevAccountRef.current !== id) {
      prevAccountRef.current = id;
      setTab('incoming');
    }
  }, [account]);

  const fillDemo = (acc: DemoAccount) => {
    setEmail(acc.email);
    setPassword(acc.password);
    setLoginRole(acc.staff_role ?? 'doctor');
  };

  const submitLogin = () => {
    const res = authenticate('hospital', email, password);
    if (!res.ok) {
      toast(res.error, 'error');
      return;
    }
    const acc = res.account;
    const role: StaffRole = loginRole || acc.staff_role || 'doctor';
    const next: HospitalSession = { accountId: acc.id, staffRole: role };
    writeStore('hospital_session', next);
    setPassword('');
    const hid = acc.hospital_id ?? '';
    if (hid && !seededRef.current.has(hid)) {
      seededRef.current.add(hid);
      try {
        seedDemoCases(hid);
      } catch {
        /* non-fatal */
      }
    }
    toast(`Signed in — ${acc.full_name}`, 'success');
  };

  const signOut = () => {
    writeStore('hospital_session', null);
    setTab('incoming');
    toast('Signed out');
  };

  if (!ready) return <Splash />;

  if (!account || !hospital) {
    return (
      <div className="min-h-screen bg-neutral-50">
        <div className="mx-auto flex min-h-screen w-full max-w-md flex-col justify-center px-4 py-10">
          <div className="mb-6">
            <Brand size="lg" subtitle="Hospital portal" />
          </div>

          <Card className="space-y-4">
            <form onSubmit={e => { e.preventDefault(); submitLogin(); }} className="space-y-3">
              <Field label="Email" value={email} onChange={setEmail} type="email" placeholder="h1.staff@safedrive.demo" autoComplete="username" />
              <Field label="Password" value={password} onChange={setPassword} type="password" placeholder="demo1234" autoComplete="current-password" />
              <div>
                <p className="mb-1.5 text-xs font-semibold text-neutral-600">Sign in as</p>
                <div className="flex flex-wrap gap-1.5">
                  {STAFF_ROLES.map(r => (
                    <Chip key={r.id} label={r.label} active={loginRole === r.id} onClick={() => setLoginRole(r.id)} />
                  ))}
                </div>
              </div>
              <Btn type="submit" variant="primary" className="w-full">Sign in</Btn>
            </form>
          </Card>

          <div className="mt-5">
            <p className="mb-2 text-xs font-semibold text-neutral-600">Demo staff accounts</p>
            <div className="space-y-2">
              {accounts.map(acc => {
                const h = hospitals.find(x => x.id === acc.hospital_id);
                const active = email === acc.email;
                return (
                  <button key={acc.id} type="button" onClick={() => fillDemo(acc)}
                    className={`flex w-full items-center justify-between gap-2 rounded-2xl border px-3.5 py-2.5 text-left transition-colors ${
                      active ? 'border-neutral-900 bg-neutral-900 text-white' : 'border-neutral-200 bg-white text-neutral-800 hover:border-neutral-300'
                    }`}>
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-semibold">{acc.full_name}</span>
                      <span className={`block truncate text-[11px] ${active ? 'text-neutral-300' : 'text-neutral-500'}`}>
                        {h?.name ?? acc.hospital_id ?? ''}
                      </span>
                    </span>
                    {h && (
                      <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${active ? 'bg-white/15 text-white' : 'bg-neutral-100 text-neutral-600'}`}>
                        {h.trauma_level}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          <Toaster />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-neutral-50">
      <header className="sticky top-0 z-30 border-b border-neutral-200/70 bg-neutral-50/90 backdrop-blur">
        <div className="mx-auto flex w-full max-w-md items-center justify-between gap-2 px-4 py-2.5 lg:max-w-3xl">
          <div className="min-w-0 overflow-hidden">
            <Brand size="sm" subtitle={hospital.name} />
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <span className="hidden max-w-[140px] truncate text-xs font-semibold text-neutral-800 sm:block">{account.full_name}</span>
            <Badge tone="neutral">{roleLabel(staffRole)}</Badge>
            <button type="button" onClick={signOut} aria-label="Sign out"
              className="flex h-9 w-9 items-center justify-center rounded-full text-neutral-500 transition hover:bg-neutral-200/70 hover:text-neutral-900">
              <LogOut size={17} />
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-md px-4 pb-28 pt-4 lg:max-w-3xl">
        {tab === 'incoming' && (
          <IncomingTab
            cases={myCases}
            incidents={incidents}
            ambulances={ambulances}
            requests={allRequests}
            hospital={hospital}
            now={now}
          />
        )}
        {tab === 'overview' && (
          <OverviewTab
            hospital={hospital}
            doctors={doctors}
            cases={myCases}
            incidents={incidents}
            now={now}
          />
        )}
      </main>

      <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-neutral-200/80 bg-white/95 backdrop-blur">
        <div
          className="safe-bottom mx-auto grid w-full max-w-md px-2 pt-1.5 lg:max-w-3xl"
          style={{ gridTemplateColumns: `repeat(${TABS.length}, minmax(0, 1fr))` }}
        >
          {TABS.map(t => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button key={t.id} type="button" onClick={() => setTab(t.id)} aria-current={active ? 'page' : undefined}
                className={`flex min-h-[56px] flex-col items-center justify-center gap-1 rounded-2xl px-1 py-1.5 text-[11px] font-semibold transition-colors ${
                  active ? 'text-red-600' : 'text-neutral-400 hover:text-neutral-700'
                }`}>
                <Icon size={20} strokeWidth={active ? 2.4 : 2} />
                {t.label}
              </button>
            );
          })}
        </div>
      </nav>

      <Toaster />
    </div>
  );
}
