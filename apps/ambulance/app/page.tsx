'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { INCIDENTS, HOSPITALS, DOCTORS, AMBULANCES } from '@setu/shared';
import { rankHospitals, shockIndex, siSeverity, sevTone } from '@setu/shared';
import { useStore, writeStore } from '@setu/shared';
import { Btn, Card, Chip, Badge, Stepper } from '@setu/shared';
import { Siren, Navigation, CheckCircle2, QrCode, Send, Moon, Plus, Flame } from 'lucide-react';
import { QrPassport } from '@setu/shared';

const MapView = dynamic(() => import('@setu/shared/map').then(m => m.default), { ssr: false });
const STATUS_COLOR: Record<string, string> = { Reported: '#f59e0b', Dispatched: '#3b82f6', 'On Scene': '#8b5cf6', 'En Route': '#f97316', Admitted: '#10b981', Closed: '#6b7280' };

export default function AmbulanceApp() {
  const [stage, setStage] = useState<'login' | 'unit' | 'app'>('login');
  const [unitId, setUnitId] = useState('a1');
  const [tab, setTab] = useState<'dispatch' | 'triage' | 'route' | 'handoff'>('dispatch');
  const [inc, setInc] = useState<any>(INCIDENTS[0]);
  const [unitsReq, setUnitsReq] = useState(INCIDENTS[0].units_required);
  const [accepted, setAccepted] = useState(false);
  const [triage, setTriage] = useState<any>({ avpu: 'V', airway: 'clear', bleeding: 'controlled', hr: 102, sbp: 110, spo2: 96 });
  const [mist, setMist] = useState<any>({});
  const [showQr, setShowQr] = useState(false);
  const [reroute, setReroute] = useState<string | null>(null);
  const ctOverride = useStore<Record<string, boolean>>('hosp_ct', {});
  const ambStatus = useStore<Record<string, string>>('amb_status', {});
  const incStatus = useStore<Record<string, string>>('inc_status', {});
  const incHosp = useStore<Record<string, string>>('inc_hosp', {});
  const audioRef = useRef<AudioContext | null>(null);
  const lastSeen = useRef<string | null>(null);

  const me = AMBULANCES.find(a => a.id === unitId)!;
  const status = ambStatus[unitId] ?? me.status;
  const effectiveInc = { ...inc, status: incStatus[inc.id] ?? inc.status };

  // alert sound on new dispatch
  useEffect(() => {
    if (effectiveInc.status === 'Dispatched' && effectiveInc.assigned_ambulance_ids?.includes(unitId) && lastSeen.current !== effectiveInc.id) {
      lastSeen.current = effectiveInc.id;
      try {
        const AC = window.AudioContext || (window as any).webkitAudioContext;
        audioRef.current = audioRef.current ?? new AC();
        [0, 0.25, 0.5].forEach(t => {
          const o = audioRef.current!.createOscillator(), g = audioRef.current!.createGain();
          o.frequency.value = 660; o.type = 'square';
          g.gain.setValueAtTime(0.08, audioRef.current!.currentTime + t);
          g.gain.exponentialRampToValueAtTime(0.001, audioRef.current!.currentTime + t + 0.2);
          o.connect(g); g.connect(audioRef.current!.destination); o.start(audioRef.current!.currentTime + t); o.stop(audioRef.current!.currentTime + t + 0.22);
        });
        navigator.vibrate?.([200, 100, 200]);
      } catch {}
    }
  }, [effectiveInc.status, effectiveInc.id, unitId]);

  const si = shockIndex(triage);
  const sev = siSeverity(si, triage);

  const ranked = useMemo(() => {
    const incLike = { ...effectiveInc, triage, shock_index: si, severity: sev };
    return rankHospitals(incLike as any, effectiveInc.lat, effectiveInc.lng, ctOverride);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [effectiveInc, ctOverride, triage, si]);

  // reroute banner: if assigned hospital falls out of top-3
  const prevTop = useRef<string | null>(null);
  useEffect(() => {
    if (!ranked.length) return;
    if (prevTop.current && prevTop.current !== ranked[0].id && effectiveInc.assigned_hospital_id === prevTop.current) {
      const h = HOSPITALS.find(x => x.id === ranked[0].id);
      setReroute(`Re-routed: ${h?.name} — ${ranked[0].reasons.join(', ')}`);
      setTimeout(() => setReroute(null), 8000);
    }
    prevTop.current = ranked[0].id;
  }, [ranked, effectiveInc.assigned_hospital_id]);

  const setIncStatus = (s: string, tsKey?: string) => {
    writeStore('inc_status', { ...incStatus, [inc.id]: s });
    setInc((i: any) => ({ ...i, status: s, timestamps: { ...i.timestamps, ...(tsKey ? { [tsKey]: new Date().toISOString() } : {}) } }));
  };

  const accept = () => {
    setAccepted(true);
    writeStore('amb_status', { ...ambStatus, [unitId]: 'en_route' });
    setIncStatus('Dispatched');
  };

  const saveTriage = () => {
    const specs = [triage.bleeding === 'severe' ? 'Trauma Surgeon' : null, triage.airway === 'compromised' || triage.avpu === 'U' ? 'Anesthetist' : null, 'Emergency Physician'].filter(Boolean);
    setInc((i: any) => ({ ...i, triage, shock_index: si, required_specialties: specs }));
    setTab('route');
  };

  const markers = useMemo(() => {
    const m = [{ id: me.id, lat: me.lat, lng: me.lng, color: '#dc2626', label: 'A', popup: me.unit_code }];
    m.push({ id: inc.id, lat: inc.lat, lng: inc.lng, color: '#f59e0b', label: '!', popup: 'Scene' });
    const h = HOSPITALS.find(x => x.id === (inc.assigned_hospital_id ?? ranked[0]?.id));
    if (h) m.push({ id: h.id, lat: h.lat, lng: h.lng, color: '#10b981', label: 'H', popup: h.name });
    return m;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me, inc, ranked]);

  const route = useMemo(() => {
    const h = HOSPITALS.find(x => x.id === (inc.assigned_hospital_id ?? ranked[0]?.id));
    if (!h) return undefined;
    return [[me.lat, me.lng], [h.lat, h.lng]] as [number, number][];
  }, [me, inc.assigned_hospital_id, ranked]);
  const eta = ranked[0] ? ranked[0].etaMin : null;

  const qrData = { incident: inc.id, status: effectiveInc.status, triage, si, mist, patient: inc.patient_snapshot, units: unitsReq };

  // ---------- LOGIN ----------
  if (stage === 'login') return (
    <div className="flex min-h-screen flex-col justify-center bg-neutral-950 p-6 text-white">
      <h1 className="mb-1 text-3xl font-black">SETU<span className="text-red-500">112</span></h1>
      <p className="mb-8 text-sm text-neutral-400">Ambulance driver console</p>
      <Card className="space-y-3 border-neutral-800 bg-neutral-900">
        <input placeholder="Driver email" className="w-full rounded-xl border border-neutral-700 bg-neutral-800 px-3 py-2.5 text-sm" />
        <input placeholder="Password" type="password" className="w-full rounded-xl border border-neutral-700 bg-neutral-800 px-3 py-2.5 text-sm" />
        <Btn className="w-full" onClick={() => setStage('unit')}>Sign in</Btn>
      </Card>
    </div>
  );

  // ---------- UNIT SELECT ----------
  if (stage === 'unit') return (
    <div className="min-h-screen bg-neutral-950 p-4 text-white">
      <h1 className="mb-4 mt-6 text-xl font-bold">Select unit</h1>
      <div className="space-y-2">
        {AMBULANCES.map(a => (
          <button key={a.id} onClick={() => { setUnitId(a.id); setStage('app'); }}
            className="flex w-full items-center justify-between rounded-2xl bg-neutral-800 p-4 text-left">
            <div><div className="font-bold">{a.unit_code}</div><div className="text-sm text-neutral-400">{a.driver_name}</div></div>
            <Badge tone={a.type === 'ALS' ? 'red' : 'blue'}>{a.type}</Badge>
          </button>
        ))}
      </div>
    </div>
  );

  // ---------- CONSOLE ----------
  return (
    <div className="min-h-screen bg-neutral-950 pb-24 text-white">
      <header className="sticky top-0 z-[1000] flex items-center justify-between bg-neutral-900 px-4 py-3">
        <div className="flex items-center gap-2 font-bold"><Siren size={18} className="text-red-500" />{me.unit_code} <Badge tone={me.type === 'ALS' ? 'red' : 'blue'}>{me.type}</Badge></div>
        <button onClick={() => { const ns = status === 'offline' ? 'idle' : 'offline'; writeStore('amb_status', { ...ambStatus, [unitId]: ns }); }}
          className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-semibold ${status === 'offline' ? 'bg-neutral-700' : 'bg-emerald-600'}`}>
          <Moon size={14} />{status === 'offline' ? 'Offline' : 'Available'}
        </button>
      </header>

      {effectiveInc.status === 'Dispatched' && !accepted && (
        <div className="mx-3 mt-3 animate-pulse rounded-2xl border-2 border-red-500 bg-red-950/60 p-4">
          <div className="flex items-center gap-2 font-bold text-red-300"><Siren size={18} /> Incoming dispatch</div>
          <p className="mt-1 text-sm text-neutral-300">Severity: <b className="uppercase">{effectiveInc.severity}</b> · Units required: <b>{unitsReq}</b> · Victims: {effectiveInc.victims_count ?? '—'}</p>
          <p className="mt-1 text-xs text-neutral-400">{(effectiveInc.patient_snapshot as any)?.full_name} · {(effectiveInc.patient_snapshot as any)?.blood_group}</p>
          <Btn className="mt-3 w-full bg-red-600" onClick={accept}>Accept</Btn>
        </div>
      )}
      {reroute && <div className="mx-3 mt-3 rounded-xl border border-amber-500 bg-amber-500/20 p-3 text-sm font-semibold text-amber-300">{reroute}</div>}

      <div className="mx-3 mt-3 h-52 overflow-hidden rounded-2xl border border-neutral-800">
        <MapView markers={markers} route={route} className="h-full w-full" />
      </div>
      {eta != null && <p className="mx-3 mt-1 text-xs text-neutral-400">ETA to recommended hospital: <b className="text-white">{eta} min</b></p>}

      <nav className="fixed bottom-0 left-0 right-0 z-[1000] flex justify-around border-t border-neutral-800 bg-neutral-900 py-2">
        {(['dispatch', 'triage', 'route', 'handoff'] as const).map(t => (
          <button key={t} onClick={() => setTab(t)} className={`px-3 py-1.5 text-xs font-bold capitalize ${tab === t ? 'text-red-400' : 'text-neutral-400'}`}>{t}</button>
        ))}
      </nav>

      <div className="mx-3 mt-3 space-y-3">
        {tab === 'dispatch' && (
          <>
            <Card className="border-neutral-800 bg-neutral-900">
              <div className="flex items-center justify-between">
                <h3 className="font-bold">Units required: {unitsReq}</h3>
                <div className="flex gap-1">
                  <button onClick={() => setUnitsReq(u => u + 1)} className="flex items-center gap-1 rounded-lg bg-neutral-800 px-2 py-1 text-xs"><Plus size={12} /> ALS</button>
                  <button onClick={() => setUnitsReq(u => u + 1)} className="flex items-center gap-1 rounded-lg bg-neutral-800 px-2 py-1 text-xs"><Plus size={12} /> BLS</button>
                  <button onClick={() => setUnitsReq(u => u + 1)} className="flex items-center gap-1 rounded-lg bg-orange-900/60 px-2 py-1 text-xs text-orange-300"><Flame size={12} /> Fire</button>
                </div>
              </div>
              <p className="mt-1 text-xs text-neutral-500">Nearby assigned: {AMBULANCES.filter(a => a.id !== unitId && a.status !== 'offline').slice(0, 2).map(a => a.unit_code).join(', ') || 'none'}</p>
            </Card>
            <div className="grid grid-cols-3 gap-2">
              <Btn variant="ghost" className="!bg-neutral-800 !text-white !min-h-[52px]" onClick={() => setIncStatus('On Scene', 'on_scene')}>On Scene</Btn>
              <Btn variant="ghost" className="!bg-neutral-800 !text-white !min-h-[52px]" onClick={() => setIncStatus('En Route', 'pickup')}>Picked Up</Btn>
              <Btn variant="ghost" className="!bg-neutral-800 !text-white !min-h-[52px]" onClick={() => { setIncStatus('En Route'); writeStore('inc_ts', { er_arrival: new Date().toISOString() }); }}>Arrived</Btn>
            </div>
            <Card className="border-neutral-800 bg-neutral-900">
              <h3 className="mb-2 font-bold">Incident</h3>
              <div className="space-y-1 text-sm text-neutral-300">
                <p>Location: {inc.lat.toFixed(4)}, {inc.lng.toFixed(4)}</p>
                <p>Severity: <Badge tone={sevTone[sev]}>{sev}</Badge> · SI {si ?? '—'}</p>
                <p>Crash telemetry: peak {inc.crash_telemetry?.peak_g ?? '—'}g · {inc.crash_telemetry?.speed_before ?? '—'}→{inc.crash_telemetry?.speed_after ?? '—'} km/h</p>
                <p>Status: <b className="text-white">{effectiveInc.status}</b></p>
              </div>
            </Card>
          </>
        )}

        {tab === 'triage' && (
          <Card className="border-neutral-800 bg-neutral-900">
            <h3 className="mb-3 font-bold">Visual Triage</h3>
            <div className="mb-3 flex gap-2">{(['A', 'V', 'P', 'U'] as const).map(v => <Chip key={v} label={v} active={triage.avpu === v} onClick={() => setTriage((t: any) => ({ ...t, avpu: v }))} />)}</div>
            <div className="mb-3 flex gap-2">
              <Chip label="Airway clear" active={triage.airway === 'clear'} onClick={() => setTriage((t: any) => ({ ...t, airway: 'clear' }))} />
              <Chip label="Compromised" active={triage.airway === 'compromised'} onClick={() => setTriage((t: any) => ({ ...t, airway: 'compromised' }))} />
            </div>
            <div className="mb-3 flex gap-2">{(['none', 'controlled', 'severe'] as const).map(b => <Chip key={b} label={b} active={triage.bleeding === b} onClick={() => setTriage((t: any) => ({ ...t, bleeding: b }))} />)}</div>
            <div className="grid grid-cols-3 gap-2">
              <Stepper label="HR" value={triage.hr} onChange={v => setTriage((t: any) => ({ ...t, hr: v }))} max={220} />
              <Stepper label="SBP" value={triage.sbp} onChange={v => setTriage((t: any) => ({ ...t, sbp: v }))} max={260} />
              <Stepper label="SpO2" value={triage.spo2} onChange={v => setTriage((t: any) => ({ ...t, spo2: v }))} max={100} unit="%" />
            </div>
            {si != null && <div className="mt-3 flex items-center justify-between rounded-xl bg-neutral-800 p-3"><span className="text-sm text-neutral-400">Shock Index</span><Badge tone={sevTone[siSeverity(si, triage)]}>{si} · {sev === 'critical' ? 'Critical' : sev === 'moderate' ? 'Guarded' : 'Stable'}</Badge></div>}
            <Btn className="mt-3 w-full" onClick={saveTriage}>Save & Route</Btn>
          </Card>
        )}

        {tab === 'route' && (
          <>
            {eta != null && <Card className="flex items-center gap-3 border-neutral-800 bg-neutral-900"><Navigation size={22} className="text-red-400" /><div><div className="text-xl font-bold">{eta} min</div><div className="text-xs text-neutral-400">ETA to recommended hospital</div></div></Card>}
            <Card className="border-neutral-800 bg-neutral-900">
              <h3 className="mb-2 font-bold">Recommended hospitals</h3>
              <div className="space-y-2">
                {ranked.map((r, i) => {
                  const h = HOSPITALS.find(x => x.id === r.id)!;
                  const ctOff = ctOverride[h.id] === false;
                  return (
                    <button key={r.id} onClick={() => { setInc((i2: any) => ({ ...i2, assigned_hospital_id: h.id })); writeStore('inc_hosp', { ...incHosp, [inc.id]: h.id }); }}
                      className={`w-full rounded-xl border p-3 text-left ${inc.assigned_hospital_id === h.id ? 'border-red-500 bg-red-950/40' : 'border-neutral-700 bg-neutral-800'}`}>
                      <div className="flex items-center justify-between">
                        <span className="font-bold">{i + 1}. {h.name}</span>
                        <Badge tone={h.trauma_level === 'L1' ? 'red' : h.trauma_level === 'L2' ? 'amber' : 'neutral'}>{h.trauma_level} · {r.etaMin}m</Badge>
                      </div>
                      <p className="mt-1 text-xs text-neutral-400">{r.reasons.join(' · ')}</p>
                      {ctOff && <p className="mt-1 text-xs font-bold text-red-400">CT offline</p>}
                    </button>
                  );
                })}
              </div>
            </Card>
            <Card className="border-neutral-800 bg-neutral-900">
              <h3 className="mb-2 font-bold">All hospitals (live)</h3>
              <div className="space-y-1.5">
                {HOSPITALS.map(h => {
                  const ctOff = ctOverride[h.id] === false;
                  const hbAge = Math.round((Date.now() - h.last_heartbeat) / 60000);
                  return (
                    <div key={h.id} className="flex items-center justify-between rounded-lg bg-neutral-800 px-3 py-2 text-sm">
                      <span className="truncate">{h.name}</span>
                      <span className="text-xs text-neutral-400">ICU {h.icu_beds} · CT {ctOff ? '✗' : '✓'} · Blood {h.blood_ready ? '✓' : '✗'} · {hbAge < 6 ? 'live' : `${hbAge}m`}</span>
                    </div>
                  );
                })}
              </div>
            </Card>
          </>
        )}

        {tab === 'handoff' && (
          <>
            <Card className="border-neutral-800 bg-neutral-900">
              <h3 className="mb-2 font-bold">MIST Summary</h3>
              {[['Mechanism', mist.mechanism ?? 'Road collision'], ['Injuries', mist.injuries ?? '—'], ['Signs', `HR ${triage.hr} · SBP ${triage.sbp} · SpO2 ${triage.spo2} · SI ${si ?? '—'}`], ['Treatment', mist.treatment ?? '—']].map(([k, v]) => (
                <div key={k} className="mb-2"><div className="text-xs font-bold text-neutral-400">{k}</div>
                  <input defaultValue={v} onBlur={e => setMist((m: any) => ({ ...m, [k.toLowerCase()]: e.target.value }))} className="w-full rounded-lg bg-neutral-800 px-3 py-2 text-sm outline-none" /></div>
              ))}
              <Btn className="w-full" icon={Send} onClick={() => { setInc((i: any) => ({ ...i, mist: { ...mist, signs: `HR ${triage.hr} SBP ${triage.sbp} SpO2 ${triage.spo2} SI ${si}` } })); alert('MIST sent to ER'); }}>Send MIST to ER</Btn>
            </Card>
            <div className="flex gap-2">
              <Btn variant="ghost" className="flex-1 !bg-neutral-800 !text-white" onClick={() => setShowQr(!showQr)} icon={QrCode}>QR Passport</Btn>
              <Btn variant="ghost" className="flex-1 !bg-neutral-800 !text-white" icon={CheckCircle2} onClick={() => setIncStatus('Admitted')}>Admit</Btn>
            </div>
            {showQr && <QrPassport data={qrData} />}
          </>
        )}
      </div>
    </div>
  );
}
