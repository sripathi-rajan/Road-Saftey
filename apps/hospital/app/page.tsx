'use client';
import { useEffect, useMemo, useState } from 'react';
import {
  HOSPITALS, INCIDENTS, DOCTORS, useStore, writeStore, readStore,
  rpc, listCases, listRequests, listNotes, onRpcEvent, seedDemoCases,
  Btn, Card, Chip, Badge, Stepper, siSeverity, sevTone, shockIndex,
  SPECIALTIES, CASE_STATUS_ORDER,
} from '@setu/shared';
import type { PatientCase, HospitalRequest, StaffRole, CaseStatus } from '@setu/shared';
import { Hospital as HospitalIcon, Inbox, User, ShieldCheck, Activity, ScanLine, Upload, Printer, FileText, Plus, CheckCircle2, XCircle, AlertTriangle } from 'lucide-react';
import { Html5Qrcode } from 'html5-qrcode';

const SCREENS = [
  { id: 'incoming', label: 'Incoming', icon: Inbox, roles: ['doctor', 'nurse', 'admin'] },
  { id: 'patient', label: 'Patient', icon: User, roles: ['doctor', 'nurse', 'admin'] },
  { id: 'schemes', label: 'Schemes', icon: ShieldCheck, roles: ['doctor', 'nurse', 'billing', 'admin'] },
  { id: 'readiness', label: 'Readiness', icon: Activity, roles: ['admin'] },
] as const;
type ScreenId = typeof SCREENS[number]['id'];

const REQ_LABELS: Record<string, string> = { blood: 'Blood', ct: 'CT', ot: 'OT', icu_bed: 'ICU bed', ventilator: 'Ventilator', specialist: 'Specialist', custom: 'Note' };
const CASE_LABELS: Record<CaseStatus, string> = { incoming: 'Incoming', arrived: 'Arrived', admitted: 'Admitted', in_treatment: 'In treatment', in_ot_icu: 'In OT / ICU', discharged: 'Discharged', transferred: 'Transferred' };

interface LocalCase extends PatientCase { incident?: any; requests?: HospitalRequest[] }

export default function HospitalApp() {
  const [stage, setStage] = useState<'login' | 'app'>('login');
  const [role, setRole] = useState<StaffRole>('doctor');
  const [hid, setHid] = useState('h1');
  const [screen, setScreen] = useState<ScreenId>('incoming');
  const [selCase, setSelCase] = useState<string | null>(null);
  const [ptTab, setPtTab] = useState<'overview' | 'timeline' | 'reports' | 'accident'>('overview');
  const [cases, setCases] = useState<LocalCase[]>([]);
  const [requests, setRequests] = useState<HospitalRequest[]>([]);
  const [notes, setNotes] = useState<any[]>([]);
  const [noteText, setNoteText] = useState('');
  const [hb, setHb] = useState(Date.now());
  const [now, setNow] = useState(Date.now());
  const [scanOpen, setScanOpen] = useState(false);
  const [rerouteBanner, setRerouteBanner] = useState<string | null>(null);
  const [ctConfirm, setCtConfirm] = useState(false);

  const hospState = useStore<Record<string, any>>('hosp_state', {});
  const ctMap = useStore<Record<string, boolean>>('hosp_ct', {});
  const state = hospState[hid] ?? {};
  const get = (k: string, d: any) => state[k] ?? d;
  const me = HOSPITALS.find(h => h.id === hid)!;
  const myDoctors = DOCTORS.filter(d => d.hospital_id === hid);

  // heartbeat 60s + clock
  useEffect(() => {
    const t1 = setInterval(() => setHb(Date.now()), 1000);
    const t2 = setInterval(() => { setHb(Date.now()); writeStore('hosp_hb', { [hid]: Date.now() }); }, 60000);
    return () => { clearInterval(t1); clearInterval(t2); };
  }, [hid]);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);

  const refresh = () => {
    const cs = listCases().filter(c => c.hospital_id === hid);
    setCases(cs.map(c => ({ ...c, incident: INCIDENTS.find(i => i.id === c.incident_id), requests: listRequests(c.id) })));
    setRequests(listRequests());
  };

  // seed demo cases once, listen for rpc events
  useEffect(() => {
    if (stage !== 'app') return;
    seedDemoCases(hid).then(refresh);
    const off = onRpcEvent(e => {
      if (e.type === 'routing_invalidated') {
        const p = e.payload as any;
        if (p?.hospital_id === hid) setRerouteBanner(`Cannot-do on critical request — ambulance may re-route (${p.reason})`);
      }
      refresh();
    });
    const iv = setInterval(refresh, 3000);
    refresh();
    return () => { off(); clearInterval(iv); };
  }, [stage, hid]);

  const hDoctors = useStore<Record<string, Record<string, number>>>('hosp_doctors', {});
  const docCount = (spec: string) => (hDoctors[hid]?.[spec] ?? myDoctors.find(d => d.specialty === spec)?.available_count ?? 0);
  const setDoc = (spec: string, v: number) => {
    const cur = { ...(hDoctors[hid] ?? {}) };
    SPECIALTIES.forEach(s => { if (!(s in cur)) cur[s] = myDoctors.find(d => d.specialty === s)?.available_count ?? 0; });
    cur[spec] = Math.max(0, v);
    writeStore('hosp_doctors', { ...hDoctors, [hid]: cur });
  };

  const setField = (k: string, v: any) => {
    writeStore('hosp_state', { ...hospState, [hid]: { ...state, [k]: v } });
    if (k === 'ct_ready') writeStore('hosp_ct', { ...ctMap, [hid]: v });
  };

  // F1 safety: confirm if disabling CT while head-injury incoming
  const toggleReadiness = (k: string) => {
    const v = !get(k, me[k as keyof typeof me]);
    if (k === 'ct_ready' && v === false) {
      const risky = cases.filter(c => c.status === 'incoming' || c.status === 'arrived');
      const headInjury = risky.some(c => JSON.stringify(c.incident?.triage ?? {}).match(/head|neuro/i) || (c.incident?.required_specialties ?? []).includes('Neurosurgeon'));
      if (headInjury) { setCtConfirm(true); return; }
    }
    setField(k, v);
  };

  const answer = async (r: HospitalRequest, a: 'accepted' | 'ready' | 'cannot_do', reason?: string) => {
    await rpc.answerRequest({ request_id: r.id, answer: a, reason });
    refresh();
  };
  const advance = async (c: LocalCase, s: CaseStatus) => { await rpc.setCaseStatus({ case_id: c.id, status: s }); refresh(); };
  const verify = async (c: LocalCase, s: 'verified' | 'unknown') => { await rpc.verifyPatient({ case_id: c.id, identity_status: s }); refresh(); };
  const addNote = async () => { if (!noteText.trim() || !selCase) return; await rpc.addNote({ case_id: selCase, text: noteText }); setNoteText(''); refresh(); };

  const sel = cases.find(c => c.id === selCase) ?? cases[0];
  const schemeCase = sel ?? cases[0];
  const selInc = schemeCase?.incident;
  const selReqs = sel ? requests.filter(r => r.case_id === sel.id) : [];
  const selNotes = sel ? listNotes(sel.id) : [];
  const urgentOverdue = (r: HospitalRequest) => r.priority === 'urgent' && r.status === 'sent' && now - new Date(r.sent_at).getTime() > 90000;

  const hbAgeMin = (Date.now() - new Date(hb).getTime()) / 60000; // local tick
  const lastSeen = readStore<Record<string, number>>('hosp_hb', {})[hid];
  const offline = lastSeen ? Date.now() - lastSeen > 5 * 60000 : false;

  const schemes = useMemo(() => {
    if (!selInc) return [];
    const snap = (selInc.patient_snapshot ?? {}) as any;
    const rules: [string, boolean, string, string[]][] = [
      ['PM-RAHAT', !!snap.aadhaar_last4, 'Cashless up to ₹1.5 lakh', snap.aadhaar_last4 ? [] : ['aadhaar_last4']],
      ['ABHA', !!snap.aadhaar_last4, 'ABHA resolvable from Aadhaar', snap.aadhaar_last4 ? [] : ['aadhaar_last4']],
      ['TMS 2.0', !!(snap.vehicle?.number), 'Motor accident claim', snap.vehicle?.number ? [] : ['vehicle.number']],
      ['e-DAR', true, 'Police intimation for road crash', []],
      ['Motor insurance', !!(snap.vehicle_insurance?.provider), snap.vehicle_insurance?.provider ?? 'No insurer on file', snap.vehicle_insurance?.provider ? [] : ['vehicle_insurance.provider']],
      ['Health insurance', !!(snap.health_insurance?.provider), snap.health_insurance?.provider ?? 'No insurer on file', snap.health_insurance?.provider ? [] : ['health_insurance.provider']],
    ];
    return rules.map(([name, elig, reason, missing]) => {
      const existing = (PACKETS_SAFE.find(p => p.incident_id === selInc.id) ?? null) as any;
      const status = existing?.status ?? 'draft';
      return { name, eligible: elig ? 'eligible' : missing.length ? 'needs_info' : 'not_eligible', reason, missing, status, packet: existing };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sel?.id, selInc]);

  // ---------- LOGIN ----------
  if (stage === 'login') return (
    <div className="flex min-h-screen flex-col justify-center bg-neutral-50 p-6">
      <h1 className="mb-1 text-3xl font-black">SETU<span className="text-red-600">112</span></h1>
      <p className="mb-6 text-sm text-neutral-500">Hospital portal</p>
      <Card className="space-y-3">
        <select value={role} onChange={e => setRole(e.target.value as StaffRole)} className="w-full rounded-xl border border-neutral-200 px-3 py-2.5 text-sm">
          <option value="doctor">Doctor</option><option value="nurse">Nurse</option>
          <option value="billing">Billing</option><option value="admin">Admin</option>
        </select>
        <input placeholder="Staff email" className="w-full rounded-xl border border-neutral-200 px-3 py-2.5 text-sm" />
        <input placeholder="Password" type="password" className="w-full rounded-xl border border-neutral-200 px-3 py-2.5 text-sm" />
        <Btn className="w-full" onClick={() => setStage('app')}>Sign in</Btn>
      </Card>
    </div>
  );

  const visibleScreens = SCREENS.filter(s => (s.roles as readonly string[]).includes(role));

  return (
    <div className="flex min-h-screen bg-neutral-50">
      {/* icon rail */}
      <nav className="flex w-16 flex-col items-center gap-2 border-r bg-white py-4">
        {visibleScreens.map(s => (
          <button key={s.id} onClick={() => setScreen(s.id)} title={s.label}
            className={`flex h-11 w-11 items-center justify-center rounded-xl ${screen === s.id ? 'bg-red-600 text-white' : 'text-neutral-400 hover:bg-neutral-100'}`}>
            <s.icon size={20} />
          </button>
        ))}
      </nav>

      <div className="flex-1 p-5">
        <header className="mb-4 flex items-center justify-between">
          <div>
            <div className="flex items-center gap-2 font-bold"><HospitalIcon size={18} /> {me.name}</div>
            <div className="flex items-center gap-1.5 text-xs text-neutral-500">
              <span className={`inline-block h-2.5 w-2.5 rounded-full ${offline ? 'bg-red-500' : hbAgeMin < 1 ? 'bg-emerald-500' : 'bg-amber-500'}`} />
              {me.trauma_level} · {offline ? 'Offline' : `last seen ${Math.round((Date.now() - (lastSeen ?? Date.now())) / 1000)}s ago`} · {role}
            </div>
          </div>
          <div className="flex gap-1">
            {HOSPITALS.map(h => (
              <button key={h.id} onClick={() => { setHid(h.id); setCases([]); }} className={`rounded-lg px-2 py-1 text-xs font-bold ${hid === h.id ? 'bg-neutral-900 text-white' : 'bg-neutral-100 text-neutral-500'}`}>{h.name.split(' ')[0]}</button>
            ))}
          </div>
        </header>

        {rerouteBanner && <div className="mb-3 flex items-center gap-2 rounded-xl border border-red-300 bg-red-50 p-3 text-sm font-semibold text-red-700"><AlertTriangle size={16} /> {rerouteBanner} <button className="ml-auto" onClick={() => setRerouteBanner(null)}>✕</button></div>}

        {/* ============ INCOMING ============ */}
        {screen === 'incoming' && (
          <div className="grid gap-3 lg:grid-cols-2">
            {cases.sort((a, b) => (a.eta_at ?? '').localeCompare(b.eta_at ?? '')).map(c => {
              const inc = c.incident; if (!inc) return null;
              const t = inc.triage ?? {};
              const si = inc.shock_index;
              const sev = siSeverity(si, t);
              const snap = (inc.patient_snapshot ?? {}) as any;
              const etaLeft = c.eta_at ? Math.max(0, Math.round((new Date(c.eta_at).getTime() - now) / 60000)) : null;
              const pending = (c.requests ?? []).filter(r => r.status === 'sent').length;
              return (
                <Card key={c.id} className={sev === 'critical' ? 'border-red-300' : ''}>
                  <div className="flex items-center justify-between">
                    <Badge tone={c.status === 'admitted' || c.status === 'in_treatment' || c.status === 'in_ot_icu' ? 'green' : c.status === 'incoming' ? 'amber' : 'blue'}>{CASE_LABELS[c.status]}</Badge>
                    <div className="flex gap-1.5">
                      <Badge tone={sevTone[sev]}>SI {si ?? '—'}</Badge>
                      {sev === 'critical' && <Badge tone="red">Trauma team</Badge>}
                    </div>
                  </div>
                  <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-sm">
                    <span className="text-neutral-500">Patient</span><span className="font-semibold">{snap.full_name ?? 'Unknown'}</span>
                    <span className="text-neutral-500">Blood</span><span>{snap.blood_group ?? '—'}</span>
                    <span className="text-neutral-500">ETA</span><span className="font-bold">{etaLeft != null ? `${etaLeft} min` : '—'}</span>
                    <span className="text-neutral-500">Requests</span><span>{pending} pending</span>
                  </div>
                  {/* requests */}
                  <div className="mt-3 space-y-1.5 border-t pt-2">
                    {(c.requests ?? []).map(r => (
                      <div key={r.id} className={`rounded-lg p-2 text-sm ${urgentOverdue(r) ? 'bg-red-50 ring-1 ring-red-300' : 'bg-neutral-50'}`}>
                        <div className="flex items-center justify-between">
                          <span className="font-semibold">{REQ_LABELS[r.type]} {r.priority === 'urgent' && <Badge tone="red">urgent</Badge>}</span>
                          <Badge tone={r.status === 'ready' || r.status === 'accepted' ? 'green' : r.status === 'cannot_do' ? 'red' : 'amber'}>{r.status}</Badge>
                        </div>
                        {r.status === 'sent' && (
                          <div className="mt-1.5 flex gap-1.5">
                            <button onClick={() => answer(r, 'ready')} className="flex-1 rounded-lg bg-emerald-600 py-1.5 text-xs font-bold text-white">Accept → Ready</button>
                            <button onClick={() => { const reason = prompt('Reason?'); if (reason != null) answer(r, 'cannot_do', reason); }} className="flex-1 rounded-lg bg-red-100 py-1.5 text-xs font-bold text-red-600">Cannot do</button>
                          </div>
                        )}
                        {r.reason && <p className="mt-1 text-xs text-neutral-500">Reason: {r.reason}</p>}
                      </div>
                    ))}
                    {!(c.requests ?? []).length && <p className="text-xs text-neutral-400">No requests yet.</p>}
                  </div>
                  <Btn variant="ghost" className="mt-3 w-full !min-h-[44px]" onClick={() => { setSelCase(c.id); setScreen('patient'); }}>Open patient</Btn>
                </Card>
              );
            })}
            {!cases.length && <p className="py-10 text-center text-neutral-400">No incoming patients. The ambulance selects a hospital to create a case.</p>}
          </div>
        )}

        {/* ============ PATIENT ============ */}
        {screen === 'patient' && sel && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              {(['overview', 'timeline', 'reports', 'accident'] as const).map(t => (
                <Chip key={t} label={t[0].toUpperCase() + t.slice(1)} active={ptTab === t} onClick={() => setPtTab(t)} />
              ))}
            </div>

            {ptTab === 'overview' && (
              <div className="grid gap-3 lg:grid-cols-2">
                <Card>
                  <h3 className="mb-2 font-bold">{CASE_LABELS[sel.status]} · {selInc?.id}</h3>
                  <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-sm">
                    {Object.entries((selInc?.patient_snapshot ?? {}) as any).filter(([k]) => !['relatives', 'vehicle', 'vehicle_insurance', 'health_insurance'].includes(k)).map(([k, v]) => (
                      <div key={k} className="contents"><span className="text-neutral-500">{k.replace(/_/g, ' ')}</span><span>{String(v ?? '—')}</span></div>
                    ))}
                  </div>
                  <div className="mt-2 rounded-lg bg-neutral-50 p-2 text-xs">
                    <b>Triage:</b> {JSON.stringify(selInc?.triage ?? {})} · SI {selInc?.shock_index ?? '—'}
                    {selInc?.mist && Object.keys(selInc.mist).length > 0 && <div className="mt-1"><b>MIST:</b> {JSON.stringify(selInc.mist)}</div>}
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Badge tone={sel.identity_status === 'verified' ? 'green' : 'amber'}>{sel.identity_status === 'unknown' ? 'Unknown patient' : 'Identity verified'}</Badge>
                    <button onClick={() => verify(sel, 'verified')} className="rounded-lg bg-neutral-100 px-3 py-1.5 text-xs font-bold">Verify</button>
                    <button onClick={() => verify(sel, 'unknown')} className="rounded-lg bg-neutral-100 px-3 py-1.5 text-xs font-bold">Admit as Unknown</button>
                    <button onClick={async () => {
                      setScanOpen(true);
                      try {
                        const scanner = new Html5Qrcode('qr-scanner');
                        await scanner.start({ facingMode: 'environment' }, { fps: 10, qrbox: 200 },
                          async () => { await verify(sel, 'verified'); scanner.stop().catch(() => {}); setScanOpen(false); }, () => {});
                      } catch { setScanOpen(false); }
                    }} className="flex items-center gap-1 rounded-lg bg-neutral-900 px-3 py-1.5 text-xs font-bold text-white"><ScanLine size={12} /> Scan QR</button>
                  </div>
                  {scanOpen && <div id="qr-scanner" className="mt-3 overflow-hidden rounded-xl" />}
                </Card>
                <Card>
                  <h3 className="mb-2 font-bold">Status</h3>
                  <div className="flex flex-wrap gap-1.5">
                    {CASE_STATUS_ORDER.map(s => {
                      const idx = CASE_STATUS_ORDER.indexOf(sel.status);
                      const sIdx = CASE_STATUS_ORDER.indexOf(s);
                      const allowed = sIdx === idx + 1 || (sel.status === 'incoming' && s === 'arrived') || (s === 'discharged' || s === 'transferred');
                      return (
                        <button key={s} disabled={!allowed && s !== sel.status}
                          onClick={() => advance(sel, s)}
                          className={`rounded-full px-3 py-1.5 text-xs font-bold ${s === sel.status ? 'bg-red-600 text-white' : allowed ? 'bg-neutral-100 text-neutral-700' : 'bg-neutral-50 text-neutral-300'}`}>
                          {CASE_LABELS[s]}
                        </button>
                      );
                    })}
                  </div>
                  {/* transfer gate for PHC */}
                  {me.trauma_level === 'PHC' && (sel.status === 'admitted' || sel.status === 'in_treatment') && (
                    <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3">
                      <p className="text-xs font-bold text-amber-700">Transfer gate — stability check</p>
                      <p className="mt-1 text-xs text-neutral-600">SI {selInc?.shock_index ?? '—'} · SpO2 {(selInc?.triage as any)?.spo2 ?? '—'} · Airway {(selInc?.triage as any)?.airway ?? '—'} · Bleeding {(selInc?.triage as any)?.bleeding ?? '—'}</p>
                      <div className="mt-2 flex gap-2">
                        <button onClick={() => advance(sel, 'transferred')} className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white">Allow transfer</button>
                        <button className="rounded-lg bg-neutral-200 px-3 py-1.5 text-xs font-bold">Block</button>
                      </div>
                    </div>
                  )}
                </Card>
              </div>
            )}

            {ptTab === 'timeline' && (
              <Card>
                <h3 className="mb-2 font-bold">Timeline & notes</h3>
                <div className="mb-3 space-y-1">
                  {[
                    { t: selInc?.timestamps?.crash, label: 'Crash detected' },
                    { t: selInc?.timestamps?.dispatch, label: 'Dispatched' },
                    { t: selInc?.timestamps?.pickup, label: 'Picked up' },
                    { t: sel?.arrived_at, label: 'Arrived' },
                    { t: sel?.admitted_at, label: 'Admitted' },
                  ].filter(x => x.t).map((x, i) => (
                    <div key={i} className="flex justify-between text-sm"><span>{x.label}</span><span className="text-neutral-400">{new Date(x.t!).toLocaleString()}</span></div>
                  ))}
                </div>
                <div className="space-y-1.5 border-t pt-2">
                  {selNotes.map(n => <p key={n.id} className="text-sm"><b>{n.author_id}:</b> {n.text} <span className="text-xs text-neutral-400">{new Date(n.created_at).toLocaleTimeString()}</span></p>)}
                  {!selNotes.length && <p className="text-xs text-neutral-400">No notes.</p>}
                </div>
                <div className="mt-2 flex gap-2">
                  <input value={noteText} onChange={e => setNoteText(e.target.value)} placeholder="Add note (e.g. CT done)" className="flex-1 rounded-xl border border-neutral-200 px-3 py-2 text-sm" />
                  <Btn variant="ghost" className="!min-h-[44px]" icon={Plus} onClick={addNote}>Add</Btn>
                </div>
              </Card>
            )}

            {ptTab === 'reports' && (
              <Card className="max-w-xl">
                <h3 className="mb-2 font-bold">Reports & documents</h3>
                {(['xray', 'ct', 'lab', 'bill', 'discharge'] as const).map(k => (
                  <label key={k} className="mb-2 flex cursor-pointer items-center justify-between rounded-xl bg-neutral-50 p-3 text-sm">
                    <span className="font-semibold uppercase">{k}</span>
                    <span className="flex items-center gap-1 text-xs text-neutral-500"><Upload size={12} /> upload</span>
                    <input type="file" className="hidden" onChange={e => { if (e.target.files?.[0]) alert(`${k}: ${e.target.files[0].name} uploaded (demo)`); }} />
                  </label>
                ))}
              </Card>
            )}

            {ptTab === 'accident' && (
              <Card className="max-w-2xl">
                <h3 className="mb-2 font-bold">Accident record</h3>
                <div className="grid grid-cols-2 gap-2 text-sm">
                  <span className="text-neutral-500">Date/time</span><span>{selInc?.timestamps?.crash ? new Date(selInc.timestamps.crash).toLocaleString() : '—'}</span>
                  <span className="text-neutral-500">Location</span><span>{selInc ? `${selInc.lat}, ${selInc.lng}` : '—'}</span>
                  <span className="text-neutral-500">Detected by</span><span>{selInc?.source === 'auto_crash' ? 'Automatic crash detection' : 'Manual SOS'}</span>
                  <span className="text-neutral-500">Severity</span><span className="uppercase">{selInc?.severity}</span>
                  <span className="text-neutral-500">SOS / pickup / arrival</span><span>{[selInc?.timestamps?.crash, selInc?.timestamps?.pickup, sel?.arrived_at].filter(Boolean).map(t => new Date(t!).toLocaleTimeString()).join(' · ') || '—'}</span>
                </div>
                <div className="mt-3 grid gap-2">
                  <input placeholder="Mechanism of injury" className="rounded-xl border border-neutral-200 px-3 py-2 text-sm" />
                  <input placeholder="Injuries found" className="rounded-xl border border-neutral-200 px-3 py-2 text-sm" />
                  <input placeholder="Brought by" className="rounded-xl border border-neutral-200 px-3 py-2 text-sm" />
                  <label className="flex items-center gap-2 text-sm"><input type="checkbox" /> Police informed</label>
                  <textarea placeholder="Notes" className="h-20 rounded-xl border border-neutral-200 p-3 text-sm" />
                </div>
                <div className="mt-3">
                  <p className="mb-1 text-xs font-bold text-neutral-500">Witnesses (voluntary)</p>
                  {[0, 1].map(i => (
                    <div key={i} className="mb-1 grid grid-cols-3 gap-2">
                      <input placeholder="Name" className="rounded-lg border border-neutral-200 px-2 py-1.5 text-sm" />
                      <input placeholder="Contact" className="rounded-lg border border-neutral-200 px-2 py-1.5 text-sm" />
                      <input placeholder="Statement" className="rounded-lg border border-neutral-200 px-2 py-1.5 text-sm" />
                    </div>
                  ))}
                </div>
                <div className="mt-3 flex gap-2">
                  <Btn variant="ghost" className="flex-1" icon={FileText} onClick={() => window.print()}>Accident Record PDF</Btn>
                  {sel.status === 'discharged' && <Badge tone="green">Locked — changes saved as addendum</Badge>}
                </div>
              </Card>
            )}
          </div>
        )}

        {/* ============ SCHEMES ============ */}
        {screen === 'schemes' && (
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {schemes.map((s, i) => (
              <Card key={i}>
                <div className="flex items-center justify-between">
                  <span className="font-bold">{s.name}</span>
                  <Badge tone="amber">Sandbox</Badge>
                </div>
                <div className="mt-2 flex items-center gap-2">
                  <Badge tone={s.eligible === 'eligible' ? 'green' : s.eligible === 'needs_info' ? 'amber' : 'neutral'}>{s.eligible.replace('_', ' ')}</Badge>
                  <Badge tone={s.status === 'submitted' ? 'green' : s.status === 'ready' ? 'amber' : 'neutral'}>{s.status}</Badge>
                </div>
                <p className="mt-1 text-xs text-neutral-500">{s.reason}</p>
                {s.missing?.length > 0 && <p className="text-xs font-semibold text-amber-600">Missing: {s.missing.join(', ')}</p>}
                <div className="mt-3 flex gap-2">
                  {s.status === 'draft' && <Btn variant="ghost" className="!min-h-[40px] flex-1" disabled={s.eligible !== 'eligible'} onClick={() => alert('Marked ready (demo)')}>Mark Ready</Btn>}
                  {s.status === 'ready' && <Btn variant="ghost" className="!min-h-[40px] flex-1" onClick={() => alert('Submitted (demo)')}>Submit</Btn>}
                  <button onClick={() => window.print()} className="rounded-lg bg-neutral-100 p-2.5"><Printer size={16} /></button>
                </div>
              </Card>
            ))}
            {!cases.length && <p className="py-10 text-center text-neutral-400">Packets appear once a patient is admitted.</p>}
          </div>
        )}

        {/* ============ READINESS ============ */}
        {screen === 'readiness' && (
          <Card className="max-w-2xl">
            <h3 className="mb-3 font-bold">Live readiness — {me.name}</h3>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {(['ct_ready', 'ot_ready', 'blood_ready', 'pm_rahat_active'] as const).map(f => (
                <button key={f} onClick={() => toggleReadiness(f)}
                  className={`rounded-xl p-3 text-sm font-bold ${get(f, me[f]) ? 'bg-emerald-100 text-emerald-700' : 'bg-neutral-100 text-neutral-500'}`}>
                  {f === 'pm_rahat_active' ? 'PM-RAHAT' : f.replace('_ready', '').toUpperCase()} {get(f, me[f]) ? 'ON' : 'OFF'}
                </button>
              ))}
            </div>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <Stepper label="ICU beds" value={get('icu_beds', me.icu_beds)} onChange={v => setField('icu_beds', v)} max={60} />
              <Stepper label="Ventilators" value={get('ventilators', (me as any).ventilators ?? 0)} onChange={v => setField('ventilators', v)} max={30} />
            </div>
            <h3 className="mb-2 mt-5 font-bold">Doctors on duty</h3>
            <div className="grid gap-2 sm:grid-cols-2">
              {SPECIALTIES.map(s => (
                <div key={s} className="flex items-center justify-between rounded-xl bg-neutral-50 px-3 py-2.5">
                  <span className="text-sm font-medium">{s}</span>
                  <div className="flex items-center gap-2">
                    <button onClick={() => setDoc(s, docCount(s) - 1)} className="h-8 w-8 rounded-full bg-white shadow font-bold">−</button>
                    <span className="w-6 text-center font-bold">{docCount(s)}</span>
                    <button onClick={() => setDoc(s, docCount(s) + 1)} className="h-8 w-8 rounded-full bg-white shadow font-bold">+</button>
                  </div>
                </div>
              ))}
            </div>
            {ctConfirm && (
              <div className="fixed inset-0 z-[1200] flex items-center justify-center bg-black/40 p-4">
                <Card className="max-w-sm">
                  <p className="font-bold">Disable CT?</p>
                  <p className="mt-1 text-sm text-neutral-600">Head-injury / neurosurgical cases are incoming. Ambulance will re-route.</p>
                  <div className="mt-3 flex gap-2">
                    <Btn variant="ghost" className="flex-1" onClick={() => setCtConfirm(false)}>Cancel</Btn>
                    <Btn className="flex-1" onClick={() => { setField('ct_ready', false); writeStore('hosp_ct', { ...ctMap, [hid]: false }); setCtConfirm(false); }}>Disable anyway</Btn>
                  </div>
                </Card>
              </div>
            )}
          </Card>
        )}
      </div>
    </div>
  );
}

// helpers hoisted
import { PACKETS as PACKETS_SAFE } from '@setu/shared';
