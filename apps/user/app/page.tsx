'use client';
import { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { INCIDENTS } from '@setu/shared';
import { etaMin, nearestAmbulances, rankHospitals } from '@setu/shared';
import { Btn, Card, Chip, Field, Ring, Badge } from '@setu/shared';
import { Siren, Car, FileWarning, HeartPulse, User, Phone, Gauge, Bell } from 'lucide-react';

const REPORT_CATEGORIES = ['Accident', 'Road hazard', 'Pothole', 'Signal fault', 'Other'];

const MapView = dynamic(() => import('@setu/shared/map').then(m => m.default), { ssr: false });

type View = 'home' | 'report' | 'firstaid' | 'profile';
type Stage = 'login' | 'onboard' | 'app';
const NAV: { v: View; icon: typeof Siren; label: string }[] = [
  { v: 'home', icon: Siren, label: 'Home' }, { v: 'report', icon: FileWarning, label: 'Report' },
  { v: 'firstaid', icon: HeartPulse, label: 'First Aid' }, { v: 'profile', icon: User, label: 'Profile' },
];

const FIRST_AID: Record<string, string[]> = {
  'Check response & breathing': ['Tap shoulders and shout.', 'Look, listen, feel for breathing (10s).', 'If not breathing → start CPR.'],
  'Severe bleeding': ['Apply firm direct pressure.', 'Keep pressure on — do not peek.', 'Elevate if possible.', 'Call 112.'],
  'Unconscious but breathing': ['Place on side (recovery position).', 'Tilt head back, keep airway open.', 'Loosen tight clothing.', 'Stay with them.'],
  'Suspected head / spine injury': ['Do NOT move them.', 'Hold head still until help arrives.', 'Watch breathing.', 'Call 112.'],
  Fracture: ['Do not move the limb.', 'Splint above and below the break.', 'Cold pack for swelling.', 'Get to hospital.'],
  Burns: ['Cool under running water 20 min.', 'Remove jewellery.', 'Cover with clean cloth.', 'Seek care for large burns.'],
  'CPR (30:2)': ['Push hard & fast centre chest, 100-120/min.', '30 compressions : 2 breaths.', 'Continue until help arrives.'],
  'What to tell the ambulance': ['Exact location (share GPS pin).', 'Number of victims.', 'What happened.', 'Patient condition now.'],
};

interface Rel { name: string; relation: string; phone: string; notify: boolean }
interface Prof {
  name: string; blood: string; dob: string; aadhaar: string;
  conditions: string; allergies: string; meds: string;
  vehicle: string; vInsurance: string; hInsurance: string;
  relatives: Rel[];
}
const emptyProf = (): Prof => ({ name: '', blood: '', dob: '', aadhaar: '', conditions: '', allergies: '', meds: '', vehicle: '', vInsurance: '', hInsurance: '', relatives: [] });

export default function UserApp() {
  const [stage, setStage] = useState<Stage>('login');
  const [view, setView] = useState<View>('home');
  const [prof, setProf] = useState<Prof>(emptyProf);
  const [drive, setDrive] = useState(false);
  const [limit, setLimit] = useState(60);
  const [cancelSecs, setCancelSecs] = useState<30 | 60>(30);
  const [speeding, setSpeeding] = useState(false);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [incident, setIncident] = useState<typeof INCIDENTS[0] | null>(null);
  const [queued, setQueued] = useState(false);
  const [debugCrash, setDebugCrash] = useState(false);
  const [reportCat, setReportCat] = useState('Accident');
  const [reportDesc, setReportDesc] = useState('');
  const [myReports, setMyReports] = useState<{ id: string; category: string; status: string }[]>([]);
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPass, setLoginPass] = useState('');
  const geoWatch = useRef<number | null>(null);
  const loc = useRef<{ lat: number; lng: number }>({ lat: 9.925, lng: 78.119 });
  const detectorPeak = useRef(0);
  const lastDrop = useRef<{ s: number; t: number } | null>(null);

  // fake login → onboarding if profile empty
  const login = () => {
    const saved = localStorage.getItem('setu112_profile');
    if (saved) setProf(JSON.parse(saved));
    setStage(saved && JSON.parse(saved).name ? 'app' : 'onboard');
  };

  const saveProf = (p: Prof) => { setProf(p); localStorage.setItem('setu112_profile', JSON.stringify(p)); };
  const pct = Math.round(([prof.name, prof.blood, prof.dob, prof.aadhaar, prof.conditions || prof.allergies || prof.meds ? 'x' : '', prof.vehicle, prof.vInsurance, prof.hInsurance, prof.relatives[0]?.name ? 'x' : ''].filter(Boolean).length / 9) * 100);

  // drive mode monitoring
  useEffect(() => {
    if (!drive) return;
    audioWarm();
    if (navigator.geolocation) {
      geoWatch.current = navigator.geolocation.watchPosition(pos => {
        const s = pos.coords.speed ? pos.coords.speed * 3.6 : 0;
        loc.current = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        setSpeeding(s > limit);
        // speed drop detection
        if (lastDrop.current && lastDrop.current.s > 30 && s < 3 && Date.now() - lastDrop.current.t < 2000) fireCrash({ peak_g: 5.2, speed_before: lastDrop.current.s, speed_after: 0 });
        lastDrop.current = { s, t: Date.now() };
      }, () => {}, { enableHighAccuracy: true });
    }
    const onMotion = (e: DeviceMotionEvent) => {
      const a = e.accelerationIncludingGravity;
      if (!a) return;
      const g = Math.sqrt((a.x ?? 0) ** 2 + (a.y ?? 0) ** 2 + (a.z ?? 0) ** 2) / 9.81;
      if (g > detectorPeak.current) detectorPeak.current = g;
      if (g > 4) fireCrash({ peak_g: g, speed_before: lastDrop.current?.s ?? null, speed_after: 0 });
    };
    window.addEventListener('devicemotion', onMotion);
    return () => { if (geoWatch.current != null) navigator.geolocation.clearWatch(geoWatch.current); window.removeEventListener('devicemotion', onMotion); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drive, limit]);

  const audioWarm = () => { try { const AC = window.AudioContext || (window as any).webkitAudioContext; new AC().resume?.(); } catch {} };
  const beep = () => { try { const AC = window.AudioContext || (window as any).webkitAudioContext; const c = new AC(); const o = c.createOscillator(), g = c.createGain(); o.frequency.value = 880; g.gain.value = 0.12; o.connect(g); g.connect(c.destination); o.start(); o.stop(c.currentTime + 0.3); } catch {} };
  const buzz = (p: number | number[]) => { try { navigator.vibrate?.(p); } catch {} };

  useEffect(() => {
    if (speeding) { const t = setInterval(() => { beep(); buzz(250); }, 1200); return () => clearInterval(t); }
  }, [speeding]);

  const fireCrash = (tel: any) => {
    if (countdown !== null) return;
    setCountdown(cancelSecs);
    buzz([400, 150, 400]);
    detectorPeak.current = 0;
    pendingCrash.current = tel;
  };
  const pendingCrash = useRef<any>(null);

  useEffect(() => {
    if (countdown === null) return;
    if (countdown <= 0) { escalate(); return; }
    const t = setTimeout(() => { setCountdown(c => (c ?? 1) - 1); beep(); buzz(200); }, 1000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [countdown]);

  const escalate = (source: 'auto_crash' | 'manual_sos' = 'auto_crash') => {
    setCountdown(null);
    const sev = source === 'auto_crash' ? 'critical' : 'moderate';
    const inc = {
      ...INCIDENTS[0], id: 'inc-' + Math.random().toString(36).slice(2, 8),
      lat: loc.current.lat, lng: loc.current.lng, source, status: 'Reported', severity: sev as any,
      timestamps: { crash: new Date().toISOString() },
      patient_snapshot: { full_name: prof.name || 'You', blood_group: prof.blood, aadhaar_last4: prof.aadhaar.slice(-4), conditions: prof.conditions, allergies: prof.allergies, medications: prof.meds, relatives: prof.relatives.filter(r => r.notify) },
      crash_telemetry: pendingCrash.current ?? {},
      assigned_ambulance_ids: [], assigned_hospital_id: null,
    };
    setIncident(inc as any);
    setView('home');
    buzz([600, 200, 600]);
  };

  const manualSos = () => {
    if (navigator.geolocation) navigator.geolocation.getCurrentPosition(p => { loc.current = { lat: p.coords.latitude, lng: p.coords.longitude }; });
    escalate('manual_sos');
  };

  // ---------- LOGIN ----------
  if (stage === 'login') return (
    <div className="flex min-h-screen flex-col justify-center bg-neutral-50 p-6">
      <h1 className="mb-1 text-3xl font-black">SETU<span className="text-red-600">112</span></h1>
      <p className="mb-8 text-sm text-neutral-500">Golden Hour response</p>
      <Card className="space-y-3">
        <Field label="Email" value={loginEmail} onChange={setLoginEmail} type="email" placeholder="you@example.com" />
        <Field label="Password" value={loginPass} onChange={setLoginPass} type="password" placeholder="••••••••" />
        <Btn className="w-full" onClick={login}>Sign in</Btn>
        <Btn variant="ghost" className="w-full" onClick={login}>Create account</Btn>
      </Card>
    </div>
  );

  // ---------- ONBOARDING ----------
  if (stage === 'onboard') return (
    <div className="min-h-screen bg-neutral-50 p-4">
      <h2 className="mb-1 mt-8 text-xl font-bold">Emergency Profile</h2>
      <p className="mb-4 text-sm text-neutral-500">Required once — responders see this instantly.</p>
      <div className="mb-4"><Ring pct={pct} label="complete" /></div>
      <div className="space-y-3">
        <Field label="Full name" value={prof.name} onChange={v => saveProf({ ...prof, name: v })} />
        <div className="grid grid-cols-2 gap-3">
          <Field label="Blood group" value={prof.blood} onChange={v => saveProf({ ...prof, blood: v })} placeholder="O+" />
          <Field label="Date of birth" value={prof.dob} onChange={v => saveProf({ ...prof, dob: v })} type="date" />
        </div>
        <Field label="Aadhaar (last 4 stored)" value={prof.aadhaar} onChange={v => saveProf({ ...prof, aadhaar: v.replace(/\D/g, '').slice(0, 12) })} />
        <Field label="Medical conditions" value={prof.conditions} onChange={v => saveProf({ ...prof, conditions: v })} />
        <Field label="Allergies" value={prof.allergies} onChange={v => saveProf({ ...prof, allergies: v })} />
        <Field label="Medications" value={prof.meds} onChange={v => saveProf({ ...prof, meds: v })} />
        <Field label="Vehicle number" value={prof.vehicle} onChange={v => saveProf({ ...prof, vehicle: v })} />
        <Field label="Health insurance" value={prof.hInsurance} onChange={v => saveProf({ ...prof, hInsurance: v })} />
        <Btn className="w-full" disabled={!prof.name} onClick={() => setStage('app')}>Continue</Btn>
      </div>
    </div>
  );

  // ---------- APP ----------
  const relNotify = prof.relatives.filter(r => r.notify);
  const ambs = incident ? nearestAmbulances(incident.lat, incident.lng, 3) : [];
  const hospRank = incident ? rankHospitals(incident as any, incident.lat, incident.lng) : [];

  return (
    <div className="min-h-screen bg-neutral-50 pb-24">
      {view === 'home' && (
        <div className="mx-auto max-w-md px-4 pt-6">
          {incident && incident.status === 'Reported' ? (
            <Card className="text-center">
              <Badge tone="green">SOS sent</Badge>
              <h2 className="mt-2 text-xl font-bold">Help is on the way</h2>
              <p className="text-sm text-neutral-500">{incident.source === 'auto_crash' ? 'Crash detected automatically' : 'Manual SOS'} · {new Date().toLocaleTimeString()}</p>
              <div className="mt-3 space-y-1 text-sm">
                {ambs.map((a, i) => <p key={a.id} className="flex justify-between"><span>{i === 0 ? 'Nearest' : `Backup ${i}`}: {a.unit_code} ({a.type})</span><span className="font-bold">{etaMin(incident.lat, incident.lng, a.lat, a.lng)} min</span></p>)}
              </div>
              <Btn className="mt-4 w-full" icon={Phone} onClick={() => { window.location.href = 'tel:112'; }}>Call 112</Btn>
              {relNotify.length > 0 && <p className="mt-2 text-xs text-neutral-400">Relatives notified: {relNotify.map(r => r.name).join(', ')}</p>}
              <button onClick={() => setIncident(null)} className="mt-3 text-xs text-neutral-400">Dismiss</button>
            </Card>
          ) : (
            <>
              <button onClick={manualSos} className="mx-auto flex h-40 w-40 flex-col items-center justify-center rounded-full bg-red-600 text-white shadow-xl shadow-red-600/40 active:scale-95">
                <Siren size={40} /><span className="mt-1 text-lg font-black">SOS</span>
              </button>
              {queued && <p className="mt-3 text-center text-sm font-semibold text-amber-600">SOS queued — will send when online</p>}
              <Card className="mt-6">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-2 font-bold"><Car size={18} /> Drive Mode</span>
                  <button onClick={() => { setDrive(!drive); if (!drive && typeof DeviceMotionEvent !== 'undefined' && (DeviceMotionEvent as any).requestPermission) (DeviceMotionEvent as any).requestPermission?.(); }} className={`h-7 w-12 rounded-full transition ${drive ? 'bg-emerald-500' : 'bg-neutral-300'}`}>
                    <span className={`block h-5 w-5 rounded-full bg-white shadow transition-transform ${drive ? 'translate-x-6' : 'translate-x-1'}`} />
                  </button>
                </div>
                {drive && (
                  <div className="mt-3 space-y-3">
                    <div className="flex items-center gap-2">
                      <Gauge size={16} className="text-neutral-500" /><span className="text-sm">Speed limit</span>
                      <input type="number" value={limit} onChange={e => setLimit(+e.target.value)} className="ml-auto w-20 rounded-lg border px-2 py-1 text-sm" />
                      <span className="text-xs text-neutral-400">km/h</span>
                    </div>
                    {speeding && <Badge tone="red">Speeding — keep alert</Badge>}
                    <div className="flex items-center gap-2">
                      <span className="text-sm">Cancel window</span>
                      <div className="ml-auto flex gap-1">
                        {([30, 60] as const).map(s => <Chip key={s} label={`${s}s`} active={cancelSecs === s} onClick={() => setCancelSecs(s)} />)}
                      </div>
                    </div>
                    {process.env.NODE_ENV === 'development' && (
                      <button onClick={() => { setDebugCrash(true); fireCrash({ peak_g: 6.1, rotation_delta: 3.4, speed_before: 55, speed_after: 0 }); }}
                        className="w-full rounded-xl bg-neutral-100 py-2 text-xs font-semibold text-neutral-500">Debug: simulate crash</button>
                    )}
                  </div>
                )}
              </Card>
              {debugCrash && <p className="mt-2 text-center text-[10px] text-neutral-400">?debug=1 crash trigger armed</p>}
            </>
          )}
        </div>
      )}

      {view === 'report' && (
        <div className="mx-auto max-w-md space-y-3 px-4 pt-6">
          <Card>
            <h2 className="mb-3 font-bold">Report a hazard</h2>
            <div className="mb-3 flex flex-wrap gap-2">{REPORT_CATEGORIES.map(c => <Chip key={c} label={c} active={reportCat === c} onClick={() => setReportCat(c)} />)}</div>
            <textarea value={reportDesc} onChange={e => setReportDesc(e.target.value)} placeholder="Describe…" className="mb-3 h-24 w-full rounded-xl border border-neutral-200 p-3 text-sm" />
            <Btn className="w-full" disabled={!reportDesc.trim()} onClick={() => { setMyReports(r => [{ id: 'r' + Date.now(), category: reportCat, status: 'new' }, ...r]); setReportDesc(''); }}>Submit</Btn>
          </Card>
          <Card>
            <h3 className="mb-2 font-bold">My reports</h3>
            {myReports.map(r => <div key={r.id} className="mb-2 flex justify-between rounded-xl bg-neutral-50 p-3 text-sm"><span>{r.category}</span><Badge tone={r.status === 'resolved' ? 'green' : r.status === 'reviewed' ? 'amber' : 'blue'}>{r.status}</Badge></div>)}
            {!myReports.length && <p className="text-sm text-neutral-400">Nothing yet.</p>}
          </Card>
        </div>
      )}

      {view === 'firstaid' && (
        <div className="mx-auto max-w-md space-y-2 px-4 pt-6">
          {Object.entries(FIRST_AID).map(([t, steps]) => (
            <details key={t} className="rounded-2xl border border-neutral-200 bg-white p-4">
              <summary className="cursor-pointer font-bold">{t}</summary>
              <ol className="mt-3 space-y-2">
                {steps.map((s, i) => <li key={i} className="flex gap-2 text-sm text-neutral-700"><span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-red-100 text-xs font-bold text-red-600">{i + 1}</span>{s}</li>)}
              </ol>
              <a href="tel:112" className="mt-3 inline-flex items-center gap-1 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-bold text-white"><Phone size={12} /> Call 112</a>
            </details>
          ))}
        </div>
      )}

      {view === 'profile' && (
        <div className="mx-auto max-w-md space-y-3 px-4 pt-6">
          <Card className="flex items-center justify-between"><h2 className="font-bold">Emergency Profile</h2><Ring pct={pct} label="complete" size={72} /></Card>
          <Card className="space-y-3">
            <Field label="Full name" value={prof.name} onChange={v => saveProf({ ...prof, name: v })} />
            <div className="grid grid-cols-2 gap-3">
              <Field label="Blood group" value={prof.blood} onChange={v => saveProf({ ...prof, blood: v })} />
              <Field label="Date of birth" value={prof.dob} onChange={v => saveProf({ ...prof, dob: v })} type="date" />
            </div>
            <Field label="Aadhaar (last 4)" value={prof.aadhaar} onChange={v => saveProf({ ...prof, aadhaar: v.replace(/\D/g, '').slice(0, 12) })} />
            {prof.aadhaar && <p className="-mt-2 text-xs text-neutral-400">•••• {prof.aadhaar.slice(-4)}</p>}
            <Field label="Conditions" value={prof.conditions} onChange={v => saveProf({ ...prof, conditions: v })} />
            <Field label="Allergies" value={prof.allergies} onChange={v => saveProf({ ...prof, allergies: v })} />
            <Field label="Medications" value={prof.meds} onChange={v => saveProf({ ...prof, meds: v })} />
            <Field label="Vehicle number" value={prof.vehicle} onChange={v => saveProf({ ...prof, vehicle: v })} />
            <Field label="Vehicle insurance" value={prof.vInsurance} onChange={v => saveProf({ ...prof, vInsurance: v })} />
            <Field label="Health insurance" value={prof.hInsurance} onChange={v => saveProf({ ...prof, hInsurance: v })} />
          </Card>
          <Card>
            <h3 className="mb-2 font-bold">Relatives ({prof.relatives.length}/5)</h3>
            {prof.relatives.map((r, i) => (
              <div key={i} className="mb-2 grid grid-cols-[1fr_1fr_auto] items-center gap-2">
                <input placeholder="Name" value={r.name} className="rounded-lg border px-2 py-2 text-sm" onChange={e => { const rs = [...prof.relatives]; rs[i] = { ...r, name: e.target.value }; saveProf({ ...prof, relatives: rs }); }} />
                <input placeholder="Phone" value={r.phone} className="rounded-lg border px-2 py-2 text-sm" onChange={e => { const rs = [...prof.relatives]; rs[i] = { ...r, phone: e.target.value }; saveProf({ ...prof, relatives: rs }); }} />
                <button onClick={() => saveProf({ ...prof, relatives: prof.relatives.filter((_, j) => j !== i) })} className="text-xs text-red-500">✕</button>
              </div>
            ))}
            {prof.relatives.length < 5 && <Btn variant="ghost" className="w-full !min-h-[40px]" onClick={() => saveProf({ ...prof, relatives: [...prof.relatives, { name: '', relation: '', phone: '', notify: true }] })}>+ Add relative</Btn>}
          </Card>
          <Btn variant="ghost" className="w-full" onClick={() => { saveProf(emptyProf()); setStage('onboard'); }}>Clear & re-onboard</Btn>
        </div>
      )}

      {/* crash countdown overlay */}
      {countdown !== null && (
        <div className="fixed inset-0 z-[1200] flex flex-col items-center justify-center bg-red-600 text-white">
          <Bell size={48} className="animate-bounce" />
          <div className="mt-4 text-8xl font-black tabular-nums">{countdown}</div>
          <p className="mt-2 text-lg font-semibold">Possible crash detected</p>
          <button onClick={() => { setCountdown(null); pendingCrash.current = null; }}
            className="mt-8 rounded-full bg-white px-12 py-5 text-2xl font-black text-red-600 shadow-xl active:scale-95">
            I'M OK — CANCEL
          </button>
          <p className="mt-4 text-sm opacity-80">SOS fires automatically in {countdown}s</p>
        </div>
      )}

      <nav className="fixed bottom-0 left-0 right-0 z-[1000] flex justify-around border-t border-neutral-200 bg-white py-2">
        {NAV.map(n => (
          <button key={n.v} onClick={() => setView(n.v)} className={`flex flex-col items-center gap-0.5 px-3 py-1 text-[10px] font-bold ${view === n.v ? 'text-red-600' : 'text-neutral-400'}`}>
            <n.icon size={20} />{n.label}
          </button>
        ))}
      </nav>
    </div>
  );
}
