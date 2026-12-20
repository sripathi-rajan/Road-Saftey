'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import {
  accountsForApp, readStore, writeStore, useDb, rpc, onRpcEvent, rankHospitalsTDC, decideReplan, ROUTING,
  haversineKm, toast, Toaster, Brand,
} from '@setu/shared';
import type {
  Ambulance, Incident, Hospital, DoctorOnDuty, PatientCase, CitizenReport, HazardZone, AppNotification,
  DemoAccount, ReplanState, ReplanDecision, RankResult,
} from '@setu/shared';
import type { LucideIcon } from 'lucide-react';
import { ClipboardList, FileText, LogOut, Route as RouteIcon, Siren } from 'lucide-react';
import { LoadingScreen, Tag } from './_components/dark';
import type { TagTone } from './_components/dark';
import { LoginScreen } from './_components/login';
import { DispatchTab } from './_components/dispatch';
import { OfferTakeover } from './_components/offer';
import { RouteTab } from './_components/route';
import type { PendingSuggestion } from './_components/route';
import { PatientCareTab } from './_components/triage';
import { HandoffTab } from './_components/handoff';

type Tab = 'dispatch' | 'triage' | 'route' | 'handoff';

const TABS: { key: Tab; label: string; icon: LucideIcon }[] = [
  { key: 'dispatch', label: 'Dispatch', icon: Siren },
  { key: 'triage', label: 'Care report', icon: ClipboardList },
  { key: 'route', label: 'Route', icon: RouteIcon },
  { key: 'handoff', label: 'Handoff', icon: FileText },
];

const MISSION_TONE: Record<string, TagTone> = {
  Dispatched: 'blue',
  'On Scene': 'amber',
  'En Route': 'red',
  Admitted: 'green',
  Reported: 'neutral',
  Closed: 'neutral',
};

const MISSION_LABEL: Record<string, string> = {
  Dispatched: 'Assigned',
  'On Scene': 'On scene',
  'En Route': 'En route',
  Admitted: 'Admitted',
  Reported: 'Assigned',
  Closed: 'Closed',
};

export default function AmbulanceApp() {
  const [ready, setReady] = useState(false);
  const [account, setAccount] = useState<DemoAccount | null>(null);
  const [tab, setTab] = useState<Tab>('dispatch');
  const [now, setNow] = useState<number>(() => Date.now());

  // Routing brain state
  const [replanState, setReplanState] = useState<ReplanState>({ hospitalId: null, currentTdcMin: null, lastChangeAt: null });
  const [suggestion, setSuggestion] = useState<PendingSuggestion | null>(null);
  const [dismissed, setDismissed] = useState<{ hospitalId: string; until: number } | null>(null);
  const [invalidation, setInvalidation] = useState<{ reason: string } | null>(null);

  // Live DB slices
  const [incidents] = useDb<Incident[]>('incidents');
  const [ambulances] = useDb<Ambulance[]>('ambulances');
  const [hospitals] = useDb<Hospital[]>('hospitals');
  const [doctors] = useDb<DoctorOnDuty[]>('doctors');
  const [reports] = useDb<CitizenReport[]>('reports');
  const [zones] = useDb<HazardZone[]>('zones');
  const [cases] = useDb<PatientCase[]>('cases');
  const [notifications] = useDb<AppNotification[]>('notifications');

  /* ------------------------------------------------------------ derived unit */
  const unit = useMemo(
    () => (account?.ambulance_id ? ambulances.find(a => a.id === account.ambulance_id) : undefined),
    [ambulances, account],
  );
  const unitId = unit?.id ?? '';
  const driverName = account?.full_name ?? '';

  const active = useMemo(() => {
    if (!unitId) return undefined;
    return incidents
      .filter(i => Array.isArray(i.assigned_ambulance_ids) && i.assigned_ambulance_ids.includes(unitId) && i.status !== 'Closed')
      .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))[0];
  }, [incidents, unitId]);

  const caseRow = useMemo(
    () => (active ? cases.find(c => c.incident_id === active.id) : undefined),
    [cases, active],
  );
  const hospitalName = active?.assigned_hospital_id
    ? hospitals.find(h => h.id === active.assigned_hospital_id)?.name
    : undefined;

  /* ------------------------------------------------------------ global effects */
  // Mount: restore session.
  useEffect(() => {
    try {
      const sess = readStore<{ accountId?: string | null }>('ambulance_session', {});
      const acc = accountsForApp('ambulance').find(a => a.id === sess?.accountId) ?? null;
      setAccount(acc);
    } catch {
      /* ignore */
    }
    setNow(Date.now());
    setReady(true);
  }, []);

  // 1s clock for countdowns, ETAs and elapsed timers.
  useEffect(() => {
    if (!ready) return;
    const iv = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(iv);
  }, [ready]);

  // Offer waves are advanced only by the control app (sole writer of expireOffers).

  // Release the unit automatically when its mission was closed by another app.
  useEffect(() => {
    if (!ready || !unit || active) return;
    if (unit.status === 'assigned' || unit.status === 'on_scene' || unit.status === 'en_route') {
      try {
        rpc.setUnitStatus({ ambulance_id: unit.id, status: 'idle' });
      } catch {
        /* ignore */
      }
    }
  }, [ready, unit, active]);

  /* ------------------------------------------------------ offers (incoming) */
  const offer = useMemo(() => {
    if (!unit || !unitId || unit.status === 'offline') return null;
    const withOffer = incidents.filter(i => {
      if (i.status !== 'Reported') return false;
      const offers = i.broadcast?.offers ?? [];
      return offers.some(o => o.ambulance_id === unitId && Date.parse(o.expires_at) > now);
    });
    withOffer.sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
    const inc = withOffer[0];
    if (!inc) return null;
    const o = (inc.broadcast?.offers ?? []).find(x => x.ambulance_id === unitId);
    if (!o) return null;
    const expiresAt = Date.parse(o.expires_at);
    if (!Number.isFinite(expiresAt)) return null;
    return { inc, expiresAt };
  }, [incidents, unit, unitId, now]);

  /* ------------------------------------------------------------ TDC + replan */
  const mappedHospitals = useMemo(
    () => hospitals.map((h: any) => ({ ...h, last_heartbeat: typeof h.last_heartbeat === 'number' ? h.last_heartbeat : Date.parse(h.last_heartbeat) })),
    [hospitals],
  );

  const tdc = useMemo<RankResult | null>(() => {
    if (!active || !unit) return null;
    try {
      return rankHospitalsTDC({
        incident: active,
        ambulancePos: { lat: unit.lat, lng: unit.lng },
        hospitals: mappedHospitals as any,
        doctors: doctors as any,
        reports: reports as any,
        hazardZones: zones as any,
        now,
      });
    } catch {
      return null;
    }
  }, [active, unit, mappedHospitals, doctors, reports, zones, now]);

  const activeIdRef = useRef<string | null>(null);
  useEffect(() => {
    activeIdRef.current = active?.id ?? null;
  }, [active?.id]);

  // Hospital-side invalidation (urgent request answered "cannot do") — also clears any pending suggestion.
  useEffect(() => {
    const off = onRpcEvent(e => {
      if (!e || e.type !== 'routing_invalidated') return;
      setSuggestion(null);
      const incId = activeIdRef.current;
      if (incId && e.payload?.incident_id === incId) {
        setInvalidation({ reason: String(e.payload?.reason ?? 'Hospital cannot provide a requested resource') });
      }
    });
    return off;
  }, []);

  // Reset per-mission routing UI when the mission changes.
  useEffect(() => {
    setInvalidation(null);
    setSuggestion(null);
    setDismissed(null);
  }, [active?.id]);

  // Keep replan state in sync with the assigned hospital + live TDC.
  useEffect(() => {
    if (!active) {
      setReplanState(prev =>
        prev.hospitalId === null && prev.currentTdcMin === null && prev.lastChangeAt === null
          ? prev
          : { hospitalId: null, currentTdcMin: null, lastChangeAt: null },
      );
      return;
    }
    const hid = active.assigned_hospital_id ?? null;
    const tdcMin = hid && tdc ? tdc.all.find(x => x.id === hid)?.tdcMin ?? null : null;
    setReplanState(prev => {
      if (prev.hospitalId === hid) {
        if (prev.currentTdcMin === tdcMin) return prev;
        return { ...prev, currentTdcMin: tdcMin };
      }
      let lastChangeAt: number | null = null;
      if (hid) {
        if (prev.hospitalId === null) {
          const parsed = Date.parse(active.timestamps?.hospital_selected ?? '');
          lastChangeAt = Number.isFinite(parsed) && parsed > 0 ? parsed : Date.now();
        } else {
          lastChangeAt = Date.now();
        }
      }
      return { hospitalId: hid, currentTdcMin: tdcMin, lastChangeAt };
    });
  }, [active, tdc]);

  const decision: ReplanDecision = useMemo(() => {
    if (!active || !tdc) return { action: 'none' };
    try {
      return decideReplan(replanState, tdc.ranked, tdc.all, now);
    } catch {
      return { action: 'none' };
    }
  }, [active, tdc, replanState, now]);

  // Guard against duplicate side effects (StrictMode double-invoke).
  const actionGuardRef = useRef<{ key: string; at: number } | null>(null);
  const allowAction = useCallback((key: string, withinMs = 1200) => {
    const t = Date.now();
    const prev = actionGuardRef.current;
    if (prev && prev.key === key && t - prev.at < withinMs) return false;
    actionGuardRef.current = { key, at: t };
    return true;
  }, []);

  // Act on the replanner decision (auto re-route / suggest a faster hospital).
  useEffect(() => {
    if (!active || !tdc) return;
    const handedOver = !!caseRow && caseRow.status !== 'incoming';
    const settled = active.status === 'Admitted' || active.status === 'Closed';

    if (decision.action === 'none') {
      setSuggestion(prev => (prev ? null : prev));
      return;
    }

    if (decision.action === 'switch') {
      setSuggestion(prev => (prev ? null : prev));
      if (active.assigned_hospital_id === decision.hospitalId) return;
      if (handedOver || settled) return;
      if (!allowAction(`switch:${active.id}:${decision.hospitalId}`)) return;
      try {
        rpc.changeHospital({
          incident_id: active.id,
          hospital_id: decision.hospitalId,
          reason: decision.reason.slice(0, 200),
          eta_min: Math.max(1, Math.round(decision.newTdcMin)),
        });
        toast(decision.reason, 'warning');
        setInvalidation(null);
        setDismissed(null);
      } catch (e: any) {
        toast(e?.message ?? 'Something went wrong', 'error');
      }
      return;
    }

    // decision.action === 'suggest'
    if (handedOver || settled) {
      setSuggestion(prev => (prev ? null : prev));
      return;
    }
    if (dismissed && dismissed.hospitalId === decision.hospitalId && now < dismissed.until) return;
    const name =
      tdc.ranked.find(r => r.id === decision.hospitalId)?.name ??
      tdc.all.find(r => r.id === decision.hospitalId)?.name ??
      decision.hospitalId;
    setSuggestion(prev => {
      if (
        prev &&
        prev.hospitalId === decision.hospitalId &&
        prev.reason === decision.reason &&
        prev.prevTdcMin === decision.prevTdcMin &&
        prev.newTdcMin === decision.newTdcMin
      ) {
        return prev;
      }
      return {
        hospitalId: decision.hospitalId,
        hospitalName: name,
        reason: decision.reason,
        prevTdcMin: decision.prevTdcMin,
        newTdcMin: decision.newTdcMin,
        gainMin: decision.gainMin,
      };
    });
  }, [decision, active, tdc, caseRow, dismissed, now, allowAction]);

  /* ---------------------------------------------------- simulated movement */
  const moveRef = useRef<{
    unitId: string;
    activeId: string | null;
    target: { lat: number; lng: number } | null;
    pos: { lat: number; lng: number } | null;
  }>({ unitId: '', activeId: null, target: null, pos: null });

  useEffect(() => {
    let target: { lat: number; lng: number } | null = null;
    if (active && unit) {
      if (active.status === 'En Route' && active.assigned_hospital_id) {
        const h = mappedHospitals.find((x: any) => x.id === active.assigned_hospital_id);
        if (h) target = { lat: h.lat, lng: h.lng };
      } else if (active.status === 'Dispatched' || active.status === 'On Scene') {
        target = { lat: active.lat, lng: active.lng };
      }
    }
    moveRef.current = {
      unitId: unit?.id ?? '',
      activeId: active?.id ?? null,
      target,
      pos: unit ? { lat: unit.lat, lng: unit.lng } : null,
    };
  }, [unit, active, mappedHospitals]);

  useEffect(() => {
    if (!ready) return;
    const iv = setInterval(() => {
      const m = moveRef.current;
      if (!m.unitId || !m.activeId || !m.target || !m.pos) return;
      const { lat, lng } = m.pos;
      const t = m.target;
      if (!(haversineKm(lat, lng, t.lat, t.lng) > 0.05)) return;
      try {
        rpc.moveUnit({
          ambulance_id: m.unitId,
          lat: lat + (t.lat - lat) * 0.22,
          lng: lng + (t.lng - lng) * 0.22,
        });
      } catch {
        /* ignore */
      }
    }, 2500);
    return () => clearInterval(iv);
  }, [ready]);

  /* ------------------------------------------------ cache last ranked plan */
  const lastPlanSigRef = useRef('');
  useEffect(() => {
    if (!active || !tdc) return;
    const top = tdc.ranked.slice(0, 3).map(r => ({ id: r.id, name: r.name, tdcMin: r.tdcMin }));
    const sig = JSON.stringify({ incident_id: active.id, top });
    if (sig === lastPlanSigRef.current) return;
    lastPlanSigRef.current = sig;
    try {
      writeStore('ambulance_last_plan', { incident_id: active.id, top, saved_at: new Date().toISOString() });
    } catch {
      /* ignore */
    }
  }, [active, tdc]);

  /* ------------------------------------------------------------- callbacks */
  const handleLogin = useCallback((acc: DemoAccount) => {
    setAccount(acc);
    setTab('dispatch');
    try {
      writeStore('ambulance_session', { accountId: acc.id });
    } catch {
      /* ignore */
    }
  }, []);

  const logout = useCallback(() => {
    setAccount(null);
    try {
      writeStore('ambulance_session', { accountId: null });
    } catch {
      /* ignore */
    }
  }, []);

  const setUnitAvailability = useCallback((status: 'idle' | 'offline') => {
    if (!unit) return;
    try {
      rpc.setUnitStatus({ ambulance_id: unit.id, status });
      toast(status === 'idle' ? 'You are available for dispatch' : 'You are offline', status === 'idle' ? 'success' : 'neutral');
    } catch (e: any) {
      toast(e?.message ?? 'Something went wrong', 'error');
    }
  }, [unit]);

  const acceptOffer = useCallback((inc: Incident) => {
    try {
      const r = rpc.acceptIncident({ incident_id: inc.id, ambulance_id: unitId });
      if (r.ok) {
        toast('Dispatch accepted', 'success');
        setTab('route');
      } else {
        toast(r.error, 'error');
      }
    } catch (e: any) {
      toast(e?.message ?? 'Something went wrong', 'error');
    }
  }, [unitId]);

  const declineOffer = useCallback((inc: Incident, reason: string) => {
    try {
      rpc.declineIncident({ incident_id: inc.id, ambulance_id: unitId, reason: reason.slice(0, 200) });
      toast('Dispatch declined', 'warning');
    } catch (e: any) {
      toast(e?.message ?? 'Something went wrong', 'error');
    }
  }, [unitId]);

  const onSelectHospital = useCallback((recId: string) => {
    if (!active || !tdc) return;
    const rec = tdc.all.find(x => x.id === recId) ?? tdc.ranked.find(x => x.id === recId);
    if (!rec) return;
    const same = active.assigned_hospital_id === rec.id;
    if (same && caseRow) return;
    if (!same && caseRow && caseRow.status !== 'incoming') {
      toast('Patient already handed over — cannot switch hospital', 'error');
      return;
    }
    try {
      rpc.changeHospital({
        incident_id: active.id,
        hospital_id: rec.id,
        reason: same ? undefined : active.assigned_hospital_id ? 'Crew choice' : 'Selected',
        eta_min: Math.max(1, Math.round(rec.etaHospitalMin)),
      });
      if (!same) toast(`Heading to ${rec.name}`, 'success');
      setSuggestion(null);
      setDismissed(null);
      setInvalidation(null);
      setReplanState(prev => ({ ...prev, lastChangeAt: Date.now() }));
    } catch (e: any) {
      toast(e?.message ?? 'Something went wrong', 'error');
    }
  }, [active, tdc, caseRow]);

  const onReroute = useCallback(() => {
    if (!active || !tdc || !invalidation) return;
    const target = tdc.ranked.find(r => r.id !== active.assigned_hospital_id) ?? null;
    if (!target) {
      toast('No alternative hospital available', 'error');
      return;
    }
    try {
      rpc.changeHospital({
        incident_id: active.id,
        hospital_id: target.id,
        reason: ('Re-routed: ' + invalidation.reason).slice(0, 200),
        eta_min: Math.max(1, Math.round(target.etaHospitalMin)),
      });
      toast('Re-routed to ' + target.name, 'success');
      setInvalidation(null);
      setSuggestion(null);
      setDismissed(null);
      setReplanState(prev => ({ ...prev, lastChangeAt: Date.now() }));
    } catch (e: any) {
      toast(e?.message ?? 'Something went wrong', 'error');
    }
  }, [active, tdc, invalidation]);

  const onAcceptSuggestion = useCallback(() => {
    if (!active || !suggestion) return;
    try {
      rpc.changeHospital({
        incident_id: active.id,
        hospital_id: suggestion.hospitalId,
        reason: suggestion.reason.slice(0, 200),
        eta_min: Math.max(1, Math.round(suggestion.newTdcMin)),
      });
      setSuggestion(null);
      setDismissed(null);
      setInvalidation(null);
      toast('Re-routed to ' + suggestion.hospitalName, 'success');
      setReplanState(prev => ({ ...prev, lastChangeAt: Date.now() }));
    } catch (e: any) {
      toast(e?.message ?? 'Something went wrong', 'error');
    }
  }, [active, suggestion]);

  const onKeepSuggestion = useCallback(() => {
    if (!suggestion) return;
    setDismissed({ hospitalId: suggestion.hospitalId, until: Date.now() + ROUTING.replan.suggestDismissSec * 1000 });
    setSuggestion(null);
  }, [suggestion]);

  /* ---------------------------------------------------------------- render */
  if (!ready) return <LoadingScreen />;

  if (!account) {
    return (
      <>
        <LoginScreen onLogin={handleLogin} />
        <Toaster />
      </>
    );
  }

  if (!unit) {
    return (
      <>
        <div className="flex min-h-[100dvh] items-center justify-center bg-neutral-50 px-5 text-neutral-900">
          <div className="w-full max-w-md rounded-3xl border border-neutral-200 bg-white p-6 text-center">
            <div className="text-base font-black text-neutral-900">Unit unavailable</div>
            <div className="mt-1 text-xs font-medium text-neutral-500">No ambulance is linked to this account.</div>
            <button
              type="button"
              onClick={logout}
              className="mt-4 inline-flex min-h-[48px] w-full items-center justify-center rounded-2xl bg-neutral-900 text-sm font-semibold text-white hover:bg-neutral-800"
            >
              Sign out
            </button>
          </div>
        </div>
        <Toaster />
      </>
    );
  }

  /* ------------------------------------------------------------ header control */
  let headerControl: ReactNode;
  if (active) {
    headerControl = (
      <Tag tone={MISSION_TONE[active.status] ?? 'blue'} className="!px-3 !py-1.5 !text-xs">
        <span className="h-1.5 w-1.5 rounded-full bg-current" />
        {MISSION_LABEL[active.status] ?? active.status}
      </Tag>
    );
  } else if (unit.status === 'idle' || unit.status === 'offline') {
    const available = unit.status !== 'offline';
    headerControl = (
      <button
        type="button"
        role="switch"
        aria-checked={available}
        aria-label="Availability"
        onClick={() => setUnitAvailability(available ? 'offline' : 'idle')}
        className={`inline-flex min-h-[40px] items-center gap-2 rounded-full border px-2 py-1.5 text-xs font-bold transition-colors ${
          available ? 'border-emerald-300 bg-emerald-50 text-emerald-700' : 'border-neutral-300 bg-white text-neutral-500'
        }`}
      >
        <span className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${available ? 'bg-emerald-500' : 'bg-neutral-700'}`}>
          <span
            className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform ${
              available ? 'translate-x-[18px]' : 'translate-x-0.5'
            }`}
          />
        </span>
        <span className="pr-1.5">{available ? 'Available' : 'Offline'}</span>
      </button>
    );
  } else {
    headerControl = (
      <span className="flex items-center gap-1.5">
        <Tag tone="amber" className="!px-2.5 !py-1.5 !text-[11px]">On mission</Tag>
        <button
          type="button"
          onClick={() => setUnitAvailability('idle')}
          className="min-h-[36px] rounded-full border border-neutral-300 px-3 text-[11px] font-bold text-neutral-600 transition hover:bg-neutral-100"
        >
          Go available
        </button>
      </span>
    );
  }

  /* --------------------------------------------------------------- tab body */
  let content: ReactNode;
  if (tab === 'dispatch') {
    content = (
      <DispatchTab
        unit={unit}
        driverName={driverName}
        active={active}
        caseRow={caseRow}
        hospitalName={hospitalName}
        notifications={notifications}
        now={now}
        offline={!active && unit.status === 'offline'}
        onOpenRoute={() => setTab('route')}
        onOpenTriage={() => setTab('triage')}
        onOpenHandoff={() => setTab('handoff')}
        onGoAvailable={() => setUnitAvailability('idle')}
      />
    );
  } else if (tab === 'triage') {
    content = <PatientCareTab active={active} assessedBy={driverName} />;
  } else if (tab === 'route') {
    content = (
      <RouteTab
        unit={unit}
        active={active}
        caseRow={caseRow}
        tdc={tdc}
        reports={reports}
        zones={zones}
        now={now}
        invalidation={invalidation}
        suggestion={suggestion}
        onDismissInvalidation={() => setInvalidation(null)}
        onReroute={onReroute}
        onAcceptSuggestion={onAcceptSuggestion}
        onKeepSuggestion={onKeepSuggestion}
        onSelectHospital={onSelectHospital}
      />
    );
  } else {
    content = <HandoffTab active={active} caseRow={caseRow} now={now} />;
  }

  /* ------------------------------------------------------------------ shell */
  return (
    <div className="min-h-[100dvh] bg-neutral-50 text-neutral-900">
      <div className="mx-auto flex min-h-[100dvh] w-full max-w-md flex-col">
        <header className="sticky top-0 z-[1000] border-b border-neutral-200 bg-white/95 backdrop-blur-md">
          <div className="flex items-center justify-between gap-2 px-4 pt-3">
            <Brand size="sm" onDark={false} subtitle="Ambulance" />
            <button
              type="button"
              onClick={logout}
              aria-label="Sign out"
              title="Sign out"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-neutral-200 bg-white text-neutral-500 transition hover:bg-neutral-100 hover:text-neutral-900 active:scale-95"
            >
              <LogOut size={17} />
            </button>
          </div>
          <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-neutral-100 px-4 py-2.5">
            <div className="flex min-w-0 items-center gap-2">
              <span className="text-sm font-black tracking-tight text-neutral-900">{unit.unit_code}</span>
              <span
                className={`rounded-md px-1.5 py-0.5 text-[10px] font-black ${
                  unit.type === 'ALS'
                    ? 'bg-red-50 text-red-700 ring-1 ring-inset ring-red-200'
                    : 'bg-sky-50 text-sky-700 ring-1 ring-inset ring-sky-200'
                }`}
              >
                {unit.type}
              </span>
              <span className="truncate text-[11px] font-medium text-neutral-500">{driverName}</span>
            </div>
            <div className="shrink-0">{headerControl}</div>
          </div>
        </header>

        <main className="flex-1 px-4 pb-36 pt-4">{content}</main>
      </div>

      <nav
        className="safe-bottom fixed inset-x-0 bottom-0 z-[1000] border-t border-neutral-200 bg-white/95 backdrop-blur-md"
        aria-label="Primary"
      >
        <div className="mx-auto grid max-w-md grid-cols-4">
          {TABS.map(t => {
            const Icon = t.icon;
            const activeTab = tab === t.key;
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => setTab(t.key)}
                aria-current={activeTab ? 'page' : undefined}
                className={`flex min-h-[58px] flex-col items-center justify-center gap-1 pt-1.5 text-[11px] font-bold transition-colors ${
                  activeTab ? 'text-red-600' : 'text-neutral-400 hover:text-neutral-700'
                }`}
              >
                <Icon size={21} strokeWidth={activeTab ? 2.5 : 2} />
                {t.label}
                <span className={`mt-0.5 h-0.5 w-7 rounded-full ${activeTab ? 'bg-red-600' : 'bg-transparent'}`} />
              </button>
            );
          })}
        </div>
      </nav>

      {offer && (
        <OfferTakeover
          inc={offer.inc}
          expiresAt={offer.expiresAt}
          now={now}
          unit={unit}
          onAccept={() => acceptOffer(offer.inc)}
          onDecline={reason => declineOffer(offer.inc, reason)}
        />
      )}

      <Toaster />
    </div>
  );
}
