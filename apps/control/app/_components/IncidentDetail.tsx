'use client';
import { useState, type ReactNode } from 'react';
import {
  Badge, Btn, Card, Modal, Ring, toast, rpc, ROUTING, CASE_STATUS_LABEL, haversineKm, sevLabel, sevTone,
  type Incident, type Ambulance, type Hospital, type PatientCase, type HospitalRequest, type MockPacket,
  type AppNotification, type AuditLog,
} from '@setu/shared';
import {
  Activity, AlertTriangle, Bell, Building2, Check, CheckCircle2, Clock, FileText, Info, Radio, Timer, Truck, Users,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import {
  ts, fmtHM, timeAgo, STATUS_TONE, AMB_STATUS_LABEL, AMB_TONE, CASE_TONE, REQ_TONE, REQ_LABEL,
  PACKET_TONE, NOTIF_TONE, reqLabel, reqDetail, meaningful, patientName, hospitalState,
} from './utils';

interface Props {
  incident: Incident;
  ambulances: Ambulance[];
  hospitals: Hospital[];
  cases: PatientCase[];
  requests: HospitalRequest[];
  packets: MockPacket[];
  notifications: AppNotification[];
  audits: AuditLog[];
  now: number;
}

const LIFECYCLE: { key: string; label: string }[] = [
  { key: 'crash', label: 'Crash' },
  { key: 'dispatch', label: 'Dispatched' },
  { key: 'on_scene', label: 'On scene' },
  { key: 'pickup', label: 'Picked up' },
  { key: 'hospital_selected', label: 'Hospital selected' },
  { key: 'hospital_changed', label: 'Hospital changed' },
  { key: 'er_arrival', label: 'ER arrival' },
  { key: 'admitted', label: 'Admitted' },
  { key: 'closed', label: 'Closed' },
];

const AVPU_TEXT: Record<string, string> = {
  A: 'A · Alert',
  V: 'V · Voice',
  P: 'P · Pain',
  U: 'U · Unresp.',
};

function avpuText(v: any): string {
  const k = String(v ?? '').trim().toUpperCase();
  return AVPU_TEXT[k] ?? String(v ?? '—');
}

function SectionHead({ icon: Icon, children, right }: { icon: LucideIcon; children: ReactNode; right?: ReactNode }) {
  return (
    <div className="mb-2.5 flex items-center justify-between gap-2">
      <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-neutral-400">
        <Icon size={13} />
        <span>{children}</span>
      </div>
      {right}
    </div>
  );
}

export default function IncidentDetail({ incident, ambulances, hospitals, cases, requests, packets, notifications, audits, now }: Props) {
  const [assignOpen, setAssignOpen] = useState(false);
  const [closeOpen, setCloseOpen] = useState(false);

  const snap = (incident.patient_snapshot ?? {}) as Record<string, any>;
  const tri = (incident.triage ?? {}) as Record<string, any>;
  const mist = (incident.mist ?? {}) as Record<string, any>;

  const isClosed = incident.status === 'Closed';

  /* ---------------------------------------------------------- golden hour */
  const crashTs = ts(incident.timestamps?.crash ?? incident.created_at);
  const elapsedMin = Number.isFinite(crashTs) ? Math.max(0, (now - crashTs) / 60000) : 0;
  const golden = ROUTING.goldenHourMin;
  const platinum = ROUTING.platinumMin;
  const remaining = golden - elapsedMin;
  const ringPct = (remaining / golden) * 100;
  const ringColor = remaining <= 0 ? '#dc2626' : remaining <= 20 ? '#f59e0b' : '#10b981';

  /* ------------------------------------------------------------- units */
  const assigned = (incident.assigned_ambulance_ids ?? [])
    .map(id => ambulances.find(a => a.id === id))
    .filter((a): a is Ambulance => !!a);
  const unitCode = (id: string) => ambulances.find(a => a.id === id)?.unit_code ?? id;
  const noAccept = incident.status === 'Reported' && now - ts(incident.created_at) > ROUTING.noAcceptFlagSec * 1000;

  const broadcast = incident.broadcast;
  const allOffers = broadcast?.offers ?? [];
  // Offer expiry is derived from timestamps on read, before the next poll persists the wave advance.
  const offers = allOffers.filter(o => ts(o.expires_at) > now);
  const timedOut = allOffers.filter(o => ts(o.expires_at) <= now).map(o => o.ambulance_id);
  const declined = broadcast?.declined ?? [];
  const expired = Array.from(new Set([...(broadcast?.expired ?? []), ...timedOut]));

  const unitOptions = [...ambulances]
    .map(a => ({ a, km: haversineKm(incident.lat, incident.lng, a.lat, a.lng) }))
    .sort((x, y) => x.km - y.km);

  /* ----------------------------------------------------------- hospital */
  const hosp = incident.assigned_hospital_id
    ? hospitals.find(h => h.id === incident.assigned_hospital_id) ?? null
    : null;
  const hospState = hosp ? hospitalState(hosp, now) : null;

  const kase = cases.find(c => c.incident_id === incident.id) ?? null;
  const reqs = kase ? requests.filter(r => r.case_id === kase.id) : [];
  const readyCount = reqs.filter(r => r.status === 'ready').length;
  const allReady = reqs.length > 0 && readyCount === reqs.length;
  const readySummary = reqs.length ? (allReady ? 'All ready' : `${readyCount}/${reqs.length} requests ready`) : '';

  let etaText = '';
  if (kase) {
    if (kase.arrived_at) {
      etaText = `Arrived ${fmtHM(kase.arrived_at)}`;
    } else if (kase.eta_at) {
      const etaMs = ts(kase.eta_at);
      etaText = etaMs > now ? `ETA in ${Math.max(1, Math.ceil((etaMs - now) / 60000))} min` : 'ETA passed';
    }
  }

  const incPackets = packets.filter(p => p.incident_id === incident.id);
  const incNotifs = notifications
    .filter(n => n.incident_id === incident.id)
    .sort((a, b) => ts(b.created_at) - ts(a.created_at));
  const incAudits = audits
    .filter(a => a.incident_id === incident.id)
    .sort((a, b) => ts(b.created_at) - ts(a.created_at))
    .slice(0, 15);

  /* ------------------------------------------------------------- patient */
  const vitals: { k: string; v: string }[] = [];
  if (tri.hr != null && tri.hr !== '') vitals.push({ k: 'HR', v: `${tri.hr} bpm` });
  if (tri.sbp != null && tri.sbp !== '') vitals.push({ k: 'SBP', v: `${tri.sbp} mmHg` });
  if (tri.spo2 != null && tri.spo2 !== '') vitals.push({ k: 'SpO2', v: `${tri.spo2}%` });
  if (tri.avpu != null && tri.avpu !== '') vitals.push({ k: 'AVPU', v: avpuText(tri.avpu) });
  if (tri.bleeding != null && tri.bleeding !== '') vitals.push({ k: 'Bleeding', v: String(tri.bleeding) });
  if (tri.airway != null && tri.airway !== '') vitals.push({ k: 'Airway', v: String(tri.airway) });

  const mistRows = ([
    ['Mechanism', mist.mechanism],
    ['Injuries', mist.injuries],
    ['Signs', mist.signs],
    ['Treatment', mist.treatment],
  ] as [string, any][])
    .filter(([, v]) => typeof v === 'string' && v.trim().length > 0)
    .map(([k, v]) => ({ k, v: String(v) }));

  /* ------------------------------------------------------------ handlers */
  const assignUnit = (ambulanceId: string) => {
    try {
      rpc.assignAmbulance({ incident_id: incident.id, ambulance_id: ambulanceId, role: 'control' });
      toast('Unit assigned', 'success');
      setAssignOpen(false);
    } catch (e: any) {
      toast(e?.message ?? 'Something went wrong', 'error');
    }
  };

  const sendNextWave = () => {
    try {
      const before = incident.broadcast?.wave ?? 0;
      const res = rpc.broadcastToUnits({ incident_id: incident.id });
      const after = res?.broadcast?.wave ?? 0;
      if (res?.broadcast?.offers?.length) {
        if (after > before) toast(`Broadcast wave sent · wave ${after}`, 'success');
        else toast('Current wave is still awaiting driver responses', 'info');
      } else {
        toast('No idle units available for next wave', 'warning');
      }
    } catch (e: any) {
      toast(e?.message ?? 'Something went wrong', 'error');
    }
  };

  const closeIncident = () => {
    try {
      rpc.setIncidentStatus({ incident_id: incident.id, status: 'Closed', role: 'control' });
      toast('Incident closed', 'success');
      setCloseOpen(false);
    } catch (e: any) {
      toast(e?.message ?? 'Something went wrong', 'error');
    }
  };

  const hospTone = hospState === 'ready' ? 'green' : hospState === 'limited' ? 'amber' : 'red';
  const hospLabel = hospState === 'ready' ? 'Ready' : hospState === 'limited' ? 'Limited' : 'Heartbeat stale';

  return (
    <>
      <Card className="overflow-hidden !p-0">
        {/* ------------------------------------------------------ a. header */}
        <div className="p-4">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-mono text-sm font-extrabold tracking-tight text-neutral-900">{incident.id}</span>
            <Badge tone={sevTone[incident.severity]} dot>{sevLabel[incident.severity]}</Badge>
            <Badge tone={STATUS_TONE[incident.status]}>{incident.status}</Badge>
            <span className="ml-auto inline-flex items-center gap-1 text-[11px] font-semibold text-neutral-500">
              <Clock size={12} />{timeAgo(crashTs, now)}
            </span>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-neutral-500">
            <span className="font-semibold text-neutral-700">{patientName(incident)}</span>
            <span>
              {incident.source === 'auto_crash' ? 'Auto crash'
                : incident.source === 'manual_sos' ? 'Manual SOS'
                : incident.source === 'bystander_report' ? 'Bystander report'
                : 'Phone call'}
            </span>
            <span className="font-mono">{incident.lat.toFixed(4)}, {incident.lng.toFixed(4)}</span>
            {incident.accuracy != null && <span>±{incident.accuracy} m</span>}
          </div>

          {/* C3/C4 intake detail: reporter, verification, photo, duplicates */}
          {(incident.reporter_phone || incident.reporter_name || incident.report_note || incident.photo_url || incident.verification) && (
            <div className="mt-3 space-y-2 rounded-2xl border border-neutral-200 bg-neutral-50/70 p-3">
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge tone={STATUS_TONE[incident.status]} dot>{incident.status}</Badge>
                {incident.verification?.duplicate_of && (
                  <Badge tone="purple">possible duplicate of {incident.verification.duplicate_of}</Badge>
                )}
                {incident.verification?.call_unanswered && <Badge tone="red">call unanswered</Badge>}
                {incident.merged_into && <Badge tone="neutral">merged into {incident.merged_into}</Badge>}
                {(incident.merged_from ?? []).length > 0 && <Badge tone="neutral">+{incident.merged_from!.length} merged</Badge>}
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-neutral-500">
                {incident.reporter_name && <span>Reporter: <b className="text-neutral-700">{incident.reporter_name}</b></span>}
                {incident.reporter_phone && <span>Phone: <b className="font-mono text-neutral-700">{incident.reporter_phone}</b></span>}
                {incident.verification?.method && (
                  <span>Verified: <b className="text-neutral-700">{incident.verification.method.replace(/_/g, ' ')}{incident.verification.verified_by ? ` · ${incident.verification.verified_by}` : ''}</b></span>
                )}
                {incident.verification?.status === 'rejected' && incident.verification.reject_reason && (
                  <span className="text-red-600">Rejected: {incident.verification.reject_reason}</span>
                )}
              </div>
              {incident.report_note && (
                <p className="text-xs font-medium text-neutral-700">“{incident.report_note}”</p>
              )}
              {incident.photo_url && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={incident.photo_url} alt="Bystander photo" className="h-28 w-full rounded-xl object-cover" />
              )}
            </div>
          )}
        </div>

        {/* ------------------------------------------------ b. golden hour */}
        <section className="border-t border-neutral-100 p-4">
          <div className="flex items-center gap-4">
            <Ring pct={ringPct} size={92} stroke={9} color={ringColor} label="Golden Hour">
              <div className="text-xl font-extrabold leading-none tabular-nums text-neutral-900">
                {Math.max(0, Math.ceil(remaining))}m
              </div>
            </Ring>
            <div className="min-w-0 flex-1">
              <div className="text-sm font-bold text-neutral-900">{Math.round(elapsedMin)} min elapsed</div>
              <div className="mt-0.5 text-[11px] text-neutral-500">
                Crash {fmtHM(crashTs)} · golden hour ends {fmtHM(crashTs + golden * 60000)}
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {remaining <= 0 && <Badge tone="red" dot>Golden Hour breached</Badge>}
                {remaining > 0 && remaining <= platinum && <Badge tone="purple" dot>Platinum window</Badge>}
                {remaining > platinum && <Badge tone="green" dot>Inside golden hour</Badge>}
              </div>
            </div>
          </div>
        </section>

        {/* ------------------------------------------------- c. lifecycle */}
        <section className="border-t border-neutral-100 p-4">
          <SectionHead icon={Activity}>Lifecycle</SectionHead>
          <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 sm:grid-cols-3 lg:grid-cols-2">
            {LIFECYCLE.map(step => {
              const at = incident.timestamps?.[step.key];
              const atMs = ts(at);
              const done = !!at && Number.isFinite(atMs);
              return (
                <div key={step.key} className={`flex items-center gap-1.5 text-xs ${done ? 'text-neutral-800' : 'text-neutral-300'}`}>
                  {done
                    ? <CheckCircle2 size={13} className="shrink-0 text-emerald-600" />
                    : <span className="mx-[1px] h-[11px] w-[11px] shrink-0 rounded-full border border-neutral-200" />}
                  <span className={`truncate font-medium ${done ? '' : 'text-neutral-300'}`}>{step.label}</span>
                  <span className={`ml-auto font-mono text-[10px] tabular-nums ${done ? 'text-neutral-500' : 'text-neutral-300'}`}>
                    {done ? fmtHM(at) : '—'}
                  </span>
                </div>
              );
            })}
          </div>
        </section>

        {/* --------------------------------------------------- d. patient */}
        <section className="border-t border-neutral-100 p-4">
          <SectionHead
            icon={Users}
            right={
              <Badge tone={incident.shock_index != null ? sevTone[incident.severity] : 'neutral'}>
                SI {incident.shock_index != null ? Number(incident.shock_index).toFixed(2) : '—'}
              </Badge>
            }
          >
            Patient
          </SectionHead>

          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="text-sm font-bold text-neutral-900">{patientName(incident)}</span>
            {typeof snap.blood_group === 'string' && snap.blood_group && (
              <Badge tone="neutral">{snap.blood_group}</Badge>
            )}
            {typeof snap.aadhaar_last4 === 'string' && snap.aadhaar_last4 && (
              <span className="text-[11px] text-neutral-400">ID ••••{snap.aadhaar_last4}</span>
            )}
          </div>

          {(meaningful(snap.allergies) || meaningful(snap.conditions) || meaningful(snap.medications)) && (
            <dl className="mt-2 space-y-1 rounded-2xl bg-neutral-50 px-3 py-2.5 text-xs">
              {meaningful(snap.allergies) && (
                <div className="flex gap-2">
                  <dt className="w-24 shrink-0 font-semibold text-neutral-500">Allergies</dt>
                  <dd className="min-w-0 flex-1 text-neutral-800">{snap.allergies}</dd>
                </div>
              )}
              {meaningful(snap.conditions) && (
                <div className="flex gap-2">
                  <dt className="w-24 shrink-0 font-semibold text-neutral-500">Conditions</dt>
                  <dd className="min-w-0 flex-1 text-neutral-800">{snap.conditions}</dd>
                </div>
              )}
              {meaningful(snap.medications) && (
                <div className="flex gap-2">
                  <dt className="w-24 shrink-0 font-semibold text-neutral-500">Medications</dt>
                  <dd className="min-w-0 flex-1 text-neutral-800">{snap.medications}</dd>
                </div>
              )}
            </dl>
          )}

          <div className="mt-3">
            <div className="mb-1.5 text-[11px] font-semibold text-neutral-500">Triage vitals</div>
            {vitals.length ? (
              <div className="grid grid-cols-3 gap-2">
                {vitals.map(v => (
                  <div key={v.k} className="rounded-xl bg-neutral-50 px-2.5 py-2">
                    <div className="text-[10px] font-bold uppercase tracking-wide text-neutral-400">{v.k}</div>
                    <div className="truncate text-[13px] font-bold text-neutral-900">{v.v}</div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="rounded-xl bg-neutral-50 px-3 py-2 text-xs text-neutral-400">
                No vitals recorded yet — awaiting crew triage.
              </p>
            )}
          </div>

          {mistRows.length > 0 && (
            <div className="mt-3 rounded-2xl border border-neutral-200 p-3">
              <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-neutral-400">
                <FileText size={12} /> MIST handoff
              </div>
              <dl className="space-y-1 text-xs">
                {mistRows.map(row => (
                  <div key={row.k} className="flex gap-2">
                    <dt className="w-20 shrink-0 font-semibold text-neutral-500">{row.k}</dt>
                    <dd className="min-w-0 flex-1 text-neutral-800">{row.v}</dd>
                  </div>
                ))}
              </dl>
            </div>
          )}

          {(incident.required_specialties ?? []).length > 0 && (
            <div className="mt-3">
              <div className="mb-1.5 text-[11px] font-semibold text-neutral-500">Specialties needed</div>
              <div className="flex flex-wrap gap-1.5">
                {(incident.required_specialties ?? []).map(s => <Badge key={s} tone="neutral">{s}</Badge>)}
              </div>
            </div>
          )}
        </section>

        {/* ------------------------------------------ e. units & assignment */}
        <section className="border-t border-neutral-100 p-4">
          <SectionHead
            icon={Truck}
            right={assigned.length > 0
              ? <span className="text-[11px] font-semibold text-neutral-400">{assigned.length} unit{assigned.length > 1 ? 's' : ''}</span>
              : undefined}
          >
            Units &amp; assignment
          </SectionHead>

          {noAccept && (
            <div className="mb-3 flex flex-wrap items-center gap-2.5 rounded-2xl border border-red-300 bg-red-50 p-3">
              <AlertTriangle size={17} className="shrink-0 text-red-600" />
              <div className="min-w-0 flex-1">
                <div className="text-xs font-bold text-red-800">
                  No unit accepted in {ROUTING.noAcceptFlagSec} s — assign manually
                </div>
                <div className="text-[11px] text-red-600">Dispatch is still waiting on a driver response.</div>
              </div>
              <button
                type="button"
                onClick={() => setAssignOpen(true)}
                className="shrink-0 rounded-xl bg-red-600 px-3 py-2 text-xs font-bold text-white transition hover:bg-red-700"
              >
                Assign unit
              </button>
            </div>
          )}

          {assigned.length ? (
            <div className="space-y-2">
              {assigned.map(a => (
                <div key={a.id} className="flex items-center gap-2.5 rounded-2xl border border-neutral-200 px-3 py-2.5">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                    <Truck size={16} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono text-sm font-bold text-neutral-900">{a.unit_code}</span>
                      <Badge tone="neutral">{a.type}</Badge>
                    </div>
                    <div className="truncate text-[11px] text-neutral-500">{a.driver_name || 'Reserve crew'}</div>
                  </div>
                  <Badge tone={AMB_TONE[a.status]} dot>{AMB_STATUS_LABEL[a.status]}</Badge>
                </div>
              ))}
            </div>
          ) : (
            <div className="rounded-2xl border border-dashed border-neutral-200 px-3 py-3 text-center text-xs text-neutral-400">
              No unit assigned yet
            </div>
          )}

          {!isClosed && (
            <Btn
              variant={assigned.length ? 'outline' : 'dark'}
              icon={Truck}
              onClick={() => setAssignOpen(true)}
              className="mt-3 w-full !min-h-[44px] !text-sm"
            >
              {assigned.length ? 'Reassign unit' : 'Assign unit'}
            </Btn>
          )}

          {incident.status === 'Reported' && (
            <div className="mt-3 rounded-2xl border border-neutral-200 bg-neutral-50/70 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-neutral-800">
                  <Radio size={14} className="text-neutral-500" /> Broadcast · Wave {broadcast?.wave ?? 0}
                </div>
                <Btn variant="outline" icon={Radio} onClick={sendNextWave} className="!min-h-[34px] !px-3 !text-[11px]">
                  Next wave
                </Btn>
              </div>

              {offers.length > 0 ? (
                <div className="mt-2.5 space-y-1.5">
                  {offers.map(o => {
                    const left = Math.max(0, Math.ceil((ts(o.expires_at) - now) / 1000));
                    const total = Math.max(1, ROUTING.offerWindowSec);
                    const pct = Math.max(0, Math.min(100, (left / total) * 100));
                    const urgent = left <= 10;
                    return (
                      <div key={o.ambulance_id} className="rounded-xl border border-neutral-200 bg-white px-2.5 py-2">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-mono font-bold text-neutral-900">{unitCode(o.ambulance_id)}</span>
                          <span className={`font-mono text-[11px] font-bold tabular-nums ${urgent ? 'text-red-600' : 'text-neutral-600'}`}>
                            {left}s left
                          </span>
                        </div>
                        <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-neutral-100">
                          <div
                            className={`h-full rounded-full ${urgent ? 'bg-red-500' : 'bg-neutral-800'}`}
                            style={{ width: `${pct}%`, transition: 'width 0.9s linear' }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="mt-2 text-[11px] text-neutral-500">
                  No active offers — send the next wave to reach idle units.
                </p>
              )}

              {declined.length > 0 && (
                <div className="mt-2.5">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-neutral-400">Declined</div>
                  <div className="mt-1 space-y-1">
                    {declined.map(d => (
                      <div key={`${d.ambulance_id}-${d.at}`} className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="shrink-0 font-mono font-semibold text-neutral-700">{unitCode(d.ambulance_id)}</span>
                        <span className="min-w-0 truncate text-right text-neutral-500">{d.reason}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {expired.length > 0 && (
                <div className="mt-2.5">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-neutral-400">Expired · no response</div>
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    {expired.map((id, idx) => (
                      <Badge key={`${id}-${idx}`} tone="neutral">{unitCode(id)}</Badge>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </section>

        {/* -------------------------------------------------- f. hospital */}
        <section className="border-t border-neutral-100 p-4">
          <SectionHead
            icon={Building2}
            right={hosp && hospState ? <Badge tone={hospTone} dot>{hospLabel}</Badge> : undefined}
          >
            Hospital
          </SectionHead>

          <div className="min-w-0">
            <div className="truncate text-sm font-bold text-neutral-900">{hosp?.name ?? 'Not selected yet'}</div>
            {hosp && (
              <div className="mt-0.5 text-[11px] text-neutral-500">
                {hosp.trauma_level} · ICU {hosp.icu_beds} · CT {hosp.ct_ready ? 'on' : 'off'} · OT {hosp.ot_ready ? 'on' : 'off'} · Blood {hosp.blood_ready ? 'on' : 'off'}
              </div>
            )}
          </div>

          {kase ? (
            <div className="mt-3 rounded-2xl bg-neutral-50 p-3">
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge tone={CASE_TONE[kase.status]} dot>{CASE_STATUS_LABEL[kase.status] ?? kase.status}</Badge>
                {etaText && (
                  <span className={`inline-flex items-center gap-1 text-[11px] font-semibold ${etaText === 'ETA passed' ? 'text-amber-600' : 'text-neutral-600'}`}>
                    <Timer size={12} />{etaText}
                  </span>
                )}
                <span className="ml-auto">
                  <Badge tone={kase.identity_status === 'verified' ? 'green' : 'amber'} dot>
                    {kase.identity_status === 'verified' ? 'Identity verified' : 'Identity unknown'}
                  </Badge>
                </span>
              </div>
              {kase.admitted_at && (
                <div className="mt-1.5 text-[11px] text-neutral-500">Admitted {fmtHM(kase.admitted_at)}</div>
              )}
            </div>
          ) : (
            <p className="mt-3 rounded-2xl bg-neutral-50 px-3 py-2.5 text-xs text-neutral-400">
              No hospital case opened yet — the crew selects a destination en route.
            </p>
          )}

          {kase && (
            <div className="mt-3">
              <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-neutral-500">Hospital requests</span>
                {readySummary && (
                  <span className={`inline-flex items-center gap-1 text-[11px] font-bold ${allReady ? 'text-emerald-600' : 'text-neutral-600'}`}>
                    <CheckCircle2 size={12} />{readySummary}
                  </span>
                )}
              </div>
              {reqs.length ? (
                <div className="space-y-1.5">
                  {reqs.map(r => {
                    const extra = reqDetail(r);
                    return (
                      <div key={r.id} className="rounded-xl border border-neutral-200 px-2.5 py-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs font-bold text-neutral-900">{reqLabel(r)}</span>
                          {r.priority === 'urgent' && <Badge tone="red" dot>Urgent</Badge>}
                          <span className="ml-auto"><Badge tone={REQ_TONE[r.status]} dot>{REQ_LABEL[r.status]}</Badge></span>
                        </div>
                        {extra && <div className="mt-0.5 text-[11px] text-neutral-500">{extra}</div>}
                        {r.status === 'cannot_do' && r.reason && (
                          <div className="mt-1 text-[11px] font-medium text-red-600">Reason: {r.reason}</div>
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="text-xs text-neutral-400">No requests sent to the hospital.</p>
              )}
            </div>
          )}

          <div className="mt-3">
            <div className="mb-1.5 text-[11px] font-semibold text-neutral-500">Scheme packets</div>
            {incPackets.length ? (
              <div className="flex flex-wrap gap-1.5">
                {incPackets.map(p => (
                  <span
                    key={p.id}
                    className="inline-flex items-center gap-1.5 rounded-full border border-neutral-200 bg-white py-1 pl-2.5 pr-1 text-[11px] font-bold text-neutral-800"
                  >
                    {p.scheme}
                    <Badge tone={PACKET_TONE[p.status]}>{p.status}</Badge>
                  </span>
                ))}
              </div>
            ) : (
              <p className="text-xs text-neutral-400">No scheme packets generated yet.</p>
            )}
          </div>

          <div className="mt-3">
            <div className="mb-1.5 text-[11px] font-semibold text-neutral-500">Notifications</div>
            {incNotifs.length ? (
              <div className="max-h-44 space-y-1.5 overflow-y-auto pr-1">
                {incNotifs.map(n => (
                  <div key={n.id} className="flex items-center gap-2 text-[11px]">
                    <Bell size={12} className="shrink-0 text-neutral-400" />
                    <span className="min-w-0 flex-1 truncate font-medium text-neutral-700">{n.recipient}</span>
                    <span className="shrink-0 font-mono text-[10px] uppercase text-neutral-400">{n.channel}</span>
                    <Badge tone={NOTIF_TONE[n.status] ?? 'neutral'}>{n.status}</Badge>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-neutral-400">No notifications logged for this incident.</p>
            )}
          </div>

          <div className="mt-3">
            <div className="mb-1.5 text-[11px] font-semibold text-neutral-500">Audit trail</div>
            {incAudits.length ? (
              <ol className="space-y-1.5 border-l border-neutral-200 pl-3">
                {incAudits.map(a => (
                  <li key={a.id} className="relative text-[11px]">
                    <span className="absolute -left-[17px] top-1 h-2 w-2 rounded-full border-2 border-white bg-neutral-300" />
                    <div className="flex items-start justify-between gap-2">
                      <span className="min-w-0 flex-1 text-neutral-700">
                        <span className="font-bold uppercase text-neutral-400">{a.role}</span> · {a.action}
                      </span>
                      <span className="shrink-0 font-mono text-[10px] text-neutral-400">{fmtHM(a.created_at)}</span>
                    </div>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="text-xs text-neutral-400">No audit entries yet.</p>
            )}
          </div>
        </section>

        {/* --------------------------------------------------- g. actions */}
        <section className="border-t border-neutral-100 bg-neutral-50/60 p-4">
          {isClosed ? (
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-neutral-500">
                <CheckCircle2 size={14} /> Incident closed — units released
              </span>
              <Badge tone="neutral" dot>Closed</Badge>
            </div>
          ) : (
            <Btn variant="danger" icon={AlertTriangle} onClick={() => setCloseOpen(true)} className="w-full">
              Close incident
            </Btn>
          )}
        </section>
      </Card>

      {/* ------------------------------------------------ assign unit modal */}
      <Modal
        open={assignOpen}
        onClose={() => setAssignOpen(false)}
        title={assigned.length ? 'Reassign unit' : 'Assign unit'}
        footer={
          <p className="text-[11px] text-neutral-400">
            Closest units are listed first. Offline units cannot be dispatched; assigning frees the previously assigned unit.
          </p>
        }
      >
        <div className="space-y-1.5">
          {unitOptions.map(({ a, km }) => {
            const isCurrent = incident.assigned_ambulance_ids?.[0] === a.id;
            const disabled = a.status === 'offline' && !isCurrent;
            return (
              <button
                key={a.id}
                type="button"
                disabled={disabled}
                onClick={() => assignUnit(a.id)}
                className={`flex w-full items-center gap-2.5 rounded-2xl border px-3 py-2.5 text-left transition ${
                  disabled
                    ? 'cursor-not-allowed border-neutral-100 bg-neutral-50 opacity-60'
                    : 'border-neutral-200 bg-white hover:border-neutral-400 hover:bg-neutral-50'
                }`}
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                  <Truck size={16} />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-mono text-sm font-bold text-neutral-900">{a.unit_code}</span>
                    <Badge tone="neutral">{a.type}</Badge>
                    {isCurrent && <Badge tone="green" dot>Current</Badge>}
                  </div>
                  <div className="truncate text-[11px] text-neutral-500">
                    {a.driver_name || 'Reserve crew'} · {km.toFixed(1)} km away
                  </div>
                </div>
                <Badge tone={AMB_TONE[a.status]} dot>{AMB_STATUS_LABEL[a.status]}</Badge>
              </button>
            );
          })}
          {unitOptions.length === 0 && (
            <p className="rounded-2xl border border-dashed border-neutral-200 px-3 py-4 text-center text-xs text-neutral-400">
              No units in the fleet yet — add one from the header.
            </p>
          )}
        </div>
      </Modal>

      {/* ---------------------------------------------- close confirm modal */}
      <Modal
        open={closeOpen}
        onClose={() => setCloseOpen(false)}
        title={`Close ${incident.id}?`}
        footer={
          <div className="flex gap-2">
            <Btn variant="outline" className="flex-1" onClick={() => setCloseOpen(false)}>Cancel</Btn>
            <Btn variant="primary" icon={Check} className="flex-1" onClick={closeIncident}>Close incident</Btn>
          </div>
        }
      >
        <p className="text-sm text-neutral-600">
          This marks the incident as <span className="font-semibold text-neutral-900">Closed</span> and releases any assigned
          units. The action is written to the audit trail and cannot be undone from the control room.
        </p>
        <div className="mt-3 flex items-center gap-2 rounded-2xl bg-neutral-50 px-3 py-2.5 text-xs text-neutral-600">
          <Info size={14} className="shrink-0 text-neutral-400" />
          <span>Patient: <span className="font-semibold text-neutral-800">{patientName(incident)}</span> · current status {incident.status}</span>
        </div>
      </Modal>
    </>
  );
}
