'use client';
import { useEffect, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import { INCIDENTS, HOSPITALS, AMBULANCES, REPORTS, NOTIFICATIONS, PREPARATIONS, PACKETS } from '@setu/shared';
import { useStore, writeStore } from '@setu/shared';
import { Btn, Card, Chip, Badge } from '@setu/shared';
import { Radio, AlertTriangle } from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts';

const MapView = dynamic(() => import('@setu/shared/map').then(m => m.default), { ssr: false });
const STATUS_COLOR: Record<string, string> = { Reported: '#f59e0b', Dispatched: '#3b82f6', 'On Scene': '#8b5cf6', 'En Route': '#f97316', Admitted: '#10b981', Closed: '#6b7280' };
const GOLDEN = 60, PLATINUM = 30;

export default function ControlApp() {
  const [stage, setStage] = useState<'login' | 'app'>('login');
  const [tab, setTab] = useState<'ops' | 'analytics'>('ops');
  const [showReports, setShowReports] = useState(true);
  const [selId, setSelId] = useState(INCIDENTS[0].id);
  const [reports, setReports] = useState(REPORTS);
  const incStatus = useStore<Record<string, string>>('inc_status', {});
  const incHosp = useStore<Record<string, string>>('inc_hosp', {});
  const ambStatus = useStore<Record<string, string>>('amb_status', {});
  const hospCt = useStore<Record<string, boolean>>('hosp_ct', {});
  const [now, setNow] = useState(Date.now());

  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);

  const incidents: any[] = INCIDENTS.map(i => ({ ...i, status: incStatus[i.id] ?? i.status, assigned_hospital_id: incHosp[i.id] ?? i.assigned_hospital_id }));
  const ambs = AMBULANCES.map(a => ({ ...a, status: ambStatus[a.id] ?? a.status }));
  const hospitals = HOSPITALS.map(h => ({ ...h, ct_ready: hospCt[h.id] ?? h.ct_ready }));

  const sel = incidents.find(i => i.id === selId) ?? incidents[0];
  const noAccept = incidents.filter(i => i.status === 'Reported' && now - new Date(i.timestamps.crash ?? i.created_at).getTime() > 60000);

  const markers = useMemo(() => [
    ...incidents.map(i => ({ id: i.id, lat: i.lat, lng: i.lng, color: STATUS_COLOR[i.status] ?? '#999', label: '!', popup: `${i.status} · ${i.severity}` })),
    ...ambs.filter(a => a.status !== 'offline').map(a => ({ id: a.id, lat: a.lat, lng: a.lng, color: a.type === 'ALS' ? '#dc2626' : '#0ea5e9', label: 'A', popup: `${a.unit_code} ${a.type}` })),
    ...hospitals.map(h => ({ id: h.id, lat: h.lat, lng: h.lng, color: h.icu_beds > 4 ? '#10b981' : h.icu_beds > 0 ? '#f59e0b' : '#ef4444', label: 'H', popup: `${h.name} ICU ${h.icu_beds}` })),
    ...(showReports ? reports.filter(r => r.status === 'new' && r.lat).map(r => ({ id: r.id, lat: r.lat!, lng: r.lng!, color: '#a855f7', label: 'R', popup: `Report: ${r.category}` })) : []),
  ], [incidents, ambs, hospitals, reports, showReports]);

  const golden = sel?.timestamps?.crash ? (() => {
    const el = (now - new Date(sel.timestamps.crash).getTime()) / 60000;
    return { el: Math.round(el), left: Math.round(GOLDEN - el), platinum: el >= PLATINUM, breached: el > GOLDEN };
  })() : null;

  const auditFor = (id: string) => {
    const ts: any = sel.timestamps;
    return [
      { t: ts.crash, role: 'citizen', action: 'Crash/SOS detected' },
      { t: ts.dispatch, role: 'control', action: `Dispatched ${sel.assigned_ambulance_ids?.[0] ?? 'nearest unit'}` },
      { t: ts.on_scene, role: 'ambulance', action: 'On scene' },
      { t: ts.pickup, role: 'ambulance', action: 'Patient picked up' },
      { t: ts.er_arrival, role: 'ambulance', action: 'Arrived at ER' },
      { t: ts.admitted, role: 'hospital', action: 'Admitted' },
    ].filter(x => x.t).sort((a, b) => new Date(a.t!).getTime() - new Date(b.t!).getTime());
  };

  const analytics = useMemo(() => {
    const admitted = incidents.filter(i => i.timestamps.admitted);
    const within = admitted.filter(i => (new Date(i.timestamps.admitted!).getTime() - new Date(i.timestamps.crash!).getTime()) / 60000 <= GOLDEN).length;
    const dispatchMin = incidents.map(i => i.timestamps.crash && i.timestamps.dispatch ? (new Date(i.timestamps.dispatch).getTime() - new Date(i.timestamps.crash).getTime()) / 60000 : null).filter((x): x is number => x != null);
    const admitMin = admitted.map(i => (new Date(i.timestamps.admitted!).getTime() - new Date(i.timestamps.crash!).getTime()) / 60000);
    return {
      avgDispatch: dispatchMin.length ? (dispatchMin.reduce((a, b) => a + b, 0) / dispatchMin.length).toFixed(1) : '—',
      avgAdmit: admitMin.length ? (admitMin.reduce((a, b) => a + b, 0) / admitMin.length).toFixed(1) : '—',
      pctGolden: admitted.length ? Math.round((within / admitted.length) * 100) : 0,
      cancelled: 0,
      byClass: [{ name: '2W', count: 2 }, { name: '4W', count: 1 }, { name: 'Auto', count: 0 }, { name: 'Heavy', count: 0 }, { name: 'Ped', count: 0 }],
      byCat: ['Accident', 'Road hazard', 'Pothole', 'Signal fault', 'Other'].map(c => ({ name: c, count: reports.filter(r => r.category === c).length })),
      pkt: ['draft', 'ready', 'submitted'].map(s => ({ name: s, count: PACKETS.filter(p => p.status === s).length })),
    };
  }, [incidents, reports]);

  const prepItems = PREPARATIONS.filter(p => incidents.some(i => i.id === p.incident_id));
  const notifs = NOTIFICATIONS.filter(n => n.incident_id === sel?.id);

  const resetDemo = () => {
    if (!confirm('Reset demo data?')) return;
    ['inc_status', 'inc_hosp', 'inc_ts', 'amb_status', 'hosp_state', 'hosp_ct'].forEach(k => localStorage.removeItem(`setu112_${k}`));
    location.reload();
  };

  if (stage === 'login') return (
    <div className="flex min-h-screen flex-col justify-center bg-neutral-950 p-6 text-white">
      <h1 className="mb-1 text-3xl font-black">SETU<span className="text-red-500">112</span></h1>
      <p className="mb-8 text-sm text-neutral-400">Control room</p>
      <Card className="space-y-3 border-neutral-800 bg-neutral-900">
        <input placeholder="Admin email" className="w-full rounded-xl border border-neutral-700 bg-neutral-800 px-3 py-2.5 text-sm" />
        <input placeholder="Password" type="password" className="w-full rounded-xl border border-neutral-700 bg-neutral-800 px-3 py-2.5 text-sm" />
        <Btn className="w-full" onClick={() => setStage('app')}>Sign in</Btn>
      </Card>
    </div>
  );

  return (
    <div className="min-h-screen bg-neutral-100 pb-8">
      <header className="sticky top-0 z-[1000] flex items-center justify-between bg-neutral-900 px-6 py-3 text-white">
        <div className="flex items-center gap-2 font-bold"><Radio size={18} className="text-red-500" /> Control Room</div>
        <div className="flex items-center gap-2">
          {noAccept.length > 0 && <Badge tone="red"><AlertTriangle size={12} className="mr-1" />{noAccept.length} unaccepted &gt;60s</Badge>}
          <button onClick={resetDemo} className="rounded-lg bg-neutral-700 px-3 py-1.5 text-sm">Reset Demo Data</button>
        </div>
      </header>

      <div className="mx-auto max-w-[1400px] px-4 pt-4">
        <div className="mb-3 flex gap-2">
          <Chip label="Ops" active={tab === 'ops'} onClick={() => setTab('ops')} />
          <Chip label="Analytics" active={tab === 'analytics'} onClick={() => setTab('analytics')} />
          <Chip label={showReports ? 'Reports ✓' : 'Reports'} active={showReports} onClick={() => setShowReports(!showReports)} />
        </div>

        {tab === 'ops' ? (
          <div className="grid gap-4 xl:grid-cols-[1fr_380px]">
            <div>
              <div className="h-[480px] overflow-hidden rounded-2xl border border-neutral-200">
                <MapView markers={markers} className="h-full w-full" />
              </div>
              <div className="mt-3 grid gap-3 md:grid-cols-2">
                {/* incident list */}
                <Card>
                  <h3 className="mb-2 font-bold">Incidents</h3>
                  <div className="space-y-1.5">
                    {incidents.map(i => (
                      <button key={i.id} onClick={() => setSelId(i.id)}
                        className={`flex w-full items-center justify-between rounded-xl border p-2.5 text-left text-sm ${sel?.id === i.id ? 'border-red-400 bg-red-50' : 'border-neutral-200 bg-white'}`}>
                        <span className="flex items-center gap-2"><Badge tone={i.status === 'Admitted' ? 'green' : i.status === 'Reported' ? 'amber' : 'blue'}>{i.status}</Badge><b>{i.severity}</b><span className="text-neutral-500">{i.id}</span></span>
                        <span className="text-xs text-neutral-400">{i.assigned_ambulance_ids?.length ?? 0} unit(s)</span>
                      </button>
                    ))}
                  </div>
                </Card>
                {/* selected incident detail */}
                {sel && (
                  <Card>
                    <div className="flex items-center justify-between">
                      <h3 className="font-bold">{sel.id}</h3>
                      {golden && <Badge tone={golden.breached ? 'red' : golden.platinum ? 'amber' : 'green'}>{golden.breached ? 'Golden Hour breached' : `${golden.left}m left`}</Badge>}
                    </div>
                    {golden && (
                      <div className="mt-2">
                        <div className="relative h-2 rounded-full bg-neutral-100">
                          <div className={`h-full rounded-full ${golden.breached ? 'bg-red-500' : 'bg-emerald-500'}`} style={{ width: `${Math.min(100, (golden.el / GOLDEN) * 100)}%` }} />
                          <div className="absolute top-0 h-full w-0.5 bg-red-500" style={{ left: `${(PLATINUM / GOLDEN) * 100}%` }} />
                        </div>
                        <div className="mt-1 flex justify-between text-[10px] text-neutral-400"><span>Crash</span><span>Platinum 30m</span><span>Golden 60m</span></div>
                      </div>
                    )}
                    <div className="mt-3 space-y-1">
                      {auditFor(sel.id).map((a, i) => (
                        <div key={i} className="flex justify-between text-sm"><span><b>{a.role}</b> {a.action}</span><span className="text-neutral-400">{a.t ? new Date(a.t).toLocaleTimeString() : ''}</span></div>
                      ))}
                    </div>
                    {/* reassign */}
                    {sel.status !== 'Admitted' && sel.status !== 'Closed' && (
                      <div className="mt-3">
                        <p className="mb-1 text-xs font-bold text-neutral-500">Assign / reassign unit</p>
                        <div className="flex flex-wrap gap-1.5">
                          {ambs.filter(a => a.status === 'idle' || a.status === 'offline').map(a => (
                            <button key={a.id} onClick={() => { writeStore('inc_status', { ...incStatus, [sel.id]: 'Dispatched' }); }}
                              className="rounded-full border border-neutral-200 bg-white px-3 py-1.5 text-xs font-semibold">{a.unit_code} {a.type}</button>
                          ))}
                        </div>
                      </div>
                    )}
                    {/* notifications */}
                    <div className="mt-3 border-t pt-2">
                      <p className="mb-1 text-xs font-bold text-neutral-500">Notifications</p>
                      {notifs.map((n, i) => <p key={i} className="text-xs text-neutral-600">→ {n.recipient} via {n.channel} <Badge tone={n.status === 'sent' ? 'green' : 'neutral'}>{n.status}</Badge></p>)}
                      {!notifs.length && <p className="text-xs text-neutral-400">None logged.</p>}
                    </div>
                  </Card>
                )}
              </div>
              {/* preparation tracker */}
              <Card className="mt-3">
                <h3 className="mb-2 font-bold">Pre-admission preparations</h3>
                <div className="grid gap-1.5 sm:grid-cols-2">
                  {prepItems.slice(0, 8).map((p, i) => {
                    const inc = incidents.find(x => x.id === p.incident_id);
                    const h = hospitals.find(x => x.id === (inc?.assigned_hospital_id));
                    return (
                      <div key={i} className="flex items-center justify-between rounded-lg bg-neutral-50 px-3 py-2 text-xs">
                        <span>{inc?.id} · {p.item.replace('_', ' ')}</span>
                        <span className="text-neutral-500">{h?.name ?? '—'}</span>
                        <Badge tone={p.status === 'ready' ? 'green' : 'amber'}>{p.status}</Badge>
                      </div>
                    );
                  })}
                </div>
              </Card>
            </div>

            {/* right column */}
            <div className="space-y-3">
              {showReports && (
                <Card>
                  <h3 className="mb-2 font-bold">Citizen reports</h3>
                  <div className="space-y-1.5">
                    {reports.map(r => (
                      <div key={r.id} className="flex items-center justify-between rounded-xl bg-neutral-50 p-2.5 text-sm">
                        <span><Badge tone={r.status === 'resolved' ? 'green' : r.status === 'reviewed' ? 'amber' : 'blue'}>{r.status}</Badge> <b>{r.category}</b> <span className="text-neutral-500">{r.description}</span></span>
                        {r.status !== 'resolved' && (
                          <div className="flex gap-1">
                            {r.status === 'new' && <button className="text-xs font-bold text-amber-600" onClick={() => setReports(rs => rs.map(x => x.id === r.id ? { ...x, status: 'reviewed' } : x))}>Review</button>}
                            <button className="text-xs font-bold text-emerald-600" onClick={() => setReports(rs => rs.map(x => x.id === r.id ? { ...x, status: 'resolved' } : x))}>Resolve</button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </Card>
              )}
            </div>
          </div>
        ) : (
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
            {([
              ['Avg dispatch', `${analytics.avgDispatch}m`], ['Avg time-to-admission', `${analytics.avgAdmit}m`],
              ['% within Golden Hour', `${analytics.pctGolden}%`], ['False alarms cancelled', analytics.cancelled],
              ['Re-route count', '1'],
            ] as const).map(([k, v]) => (
              <Card key={k} className="text-center"><div className="text-2xl font-bold">{v}</div><div className="text-xs text-neutral-500">{k}</div></Card>
            ))}
            {([['Incidents by class', analytics.byClass, '#dc2626'], ['Reports by category', analytics.byCat, '#8b5cf6'], ['Scheme packets', analytics.pkt, '#0ea5e9']] as const).map(([title, data, color]) => (
              <Card key={title}>
                <h3 className="mb-2 font-bold">{title}</h3>
                <div className="h-44">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={[...data]}>
                      <XAxis dataKey="name" tick={{ fontSize: 10 }} interval={0} angle={-20} textAnchor="end" height={50} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 10 }} width={24} />
                      <Tooltip /><Bar dataKey="count" fill={color} radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </Card>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
