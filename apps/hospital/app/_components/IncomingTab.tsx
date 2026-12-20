'use client';
import { useMemo } from 'react';
import { Badge, Card, EmptyState, SectionTitle, StatusDot, CASE_STATUS_LABEL, sevLabel, sevTone } from '@setu/shared';
import type { Ambulance, CaseStatus, Hospital, HospitalRequest, Incident, PatientCase } from '@setu/shared';
import { Inbox, ListChecks, Siren } from 'lucide-react';
import CareReportPanel from './CareReportPanel';
import { PREP_STATUS_META, STATUS_TONE, caseSeverity, joinList, patientName, prepChecklist, snapshotOf } from './shared';

interface Props {
  cases: PatientCase[];
  incidents: Incident[];
  ambulances: Ambulance[];
  requests: HospitalRequest[];
  hospital: Hospital;
  now: number;
}

interface Row {
  c: PatientCase;
  inc: Incident | null;
}

const GROUP_ORDER: Record<CaseStatus, number> = {
  incoming: 0, arrived: 1, admitted: 2, in_treatment: 3, in_ot_icu: 4, discharged: 5, transferred: 5,
};

function tsOf(inc: Incident | null): number {
  const t = inc ? Date.parse(inc.created_at ?? '') : NaN;
  return Number.isFinite(t) ? t : 0;
}

function compareRows(a: Row, b: Row): number {
  return GROUP_ORDER[a.c.status] - GROUP_ORDER[b.c.status] || tsOf(b.inc) - tsOf(a.inc);
}

function etaInfo(c: PatientCase, now: number): { text: string; cls: string } {
  if (c.status !== 'incoming' || c.arrived_at) return { text: 'Arrived', cls: 'text-emerald-600' };
  if (!c.eta_at) return { text: 'ETA —', cls: 'text-neutral-900' };
  const ms = Date.parse(c.eta_at) - now;
  if (!Number.isFinite(ms)) return { text: 'ETA —', cls: 'text-neutral-900' };
  if (ms <= 0) return { text: 'Arriving now', cls: 'text-red-600 animate-pulse' };
  const min = Math.max(1, Math.ceil(ms / 60000));
  return {
    text: `ETA ${min} min`,
    cls: min <= 3 ? 'text-red-600' : min <= 8 ? 'text-amber-600' : 'text-neutral-900',
  };
}

export default function IncomingTab({ cases, incidents, ambulances, requests, hospital, now }: Props) {
  const rows = useMemo<Row[]>(
    () => cases.map(c => ({ c, inc: incidents.find(i => i.id === c.incident_id) ?? null })),
    [cases, incidents],
  );

  const incoming = useMemo(
    () => rows.filter(r => r.c.status === 'incoming' || r.c.status === 'arrived').sort(compareRows),
    [rows],
  );
  const others = useMemo(
    () => rows.filter(r => r.c.status !== 'incoming' && r.c.status !== 'arrived').sort(compareRows),
    [rows],
  );

  const unitCodeOf = (inc: Incident | null): string => {
    const id = inc?.assigned_ambulance_ids?.[0];
    if (!id) return '';
    const amb = ambulances.find(a => a.id === id);
    return amb ? `${amb.unit_code} · ${amb.type}` : '';
  };

  return (
    <div className="space-y-4">
      <div>
        <SectionTitle title="Incoming" />
        {incoming.length ? (
          <div className="space-y-3 lg:grid lg:grid-cols-2 lg:items-start lg:gap-3 lg:space-y-0">
            {incoming.map(({ c, inc }) => {
              const snap = snapshotOf(inc);
              const t = (inc?.triage ?? {}) as any;
              const sev = caseSeverity(inc);
              const si = inc?.shock_index ?? null;
              const eta = etaInfo(c, now);
              const unit = unitCodeOf(inc);
              const name = patientName(inc);
              const specs = Array.isArray(inc?.required_specialties) ? inc!.required_specialties : [];
              const showTrauma = sev === 'critical' || specs.length > 0;
              const siVal = si ?? 0;
              const severeBleed = t.bleeding === 'severe';
              const bloodStandby = siVal > 1.0 || severeBleed;
              const bloodDanger = siVal > 1.2 || severeBleed;
              const allergy = typeof snap.allergies === 'string' && snap.allergies.trim() && snap.allergies.trim().toLowerCase() !== 'none' ? snap.allergies.trim() : '';
              const condition = typeof snap.conditions === 'string' && snap.conditions.trim() && snap.conditions.trim().toLowerCase() !== 'none' ? snap.conditions.trim() : '';
              const mist = (inc?.mist ?? {}) as any;
              const mistLine = [joinList(mist.mechanism) || joinList(mist.mechanism_other), joinList(mist.injuries)].filter(Boolean).join(' · ');
              const siTone = si == null ? 'text-neutral-900' : sev === 'critical' ? 'text-red-600' : sev === 'moderate' ? 'text-amber-600' : 'text-emerald-600';
              const prep = prepChecklist(c, inc, requests, hospital);
              return (
                <Card key={c.id}
                  className={sev === 'critical' ? 'border-red-300' : ''}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge tone={sevTone[sev]} dot>{sevLabel[sev]}</Badge>
                      <Badge tone={STATUS_TONE[c.status]}>{CASE_STATUS_LABEL[c.status]}</Badge>
                    </div>
                  </div>

                  <div className="mt-3 flex items-end justify-between gap-2">
                    <div className="min-w-0">
                      <div className="truncate text-lg font-bold tracking-tight text-neutral-900">{name}</div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-neutral-500">
                        {snap.blood_group ? <span className="font-bold text-neutral-900">{snap.blood_group}</span> : null}
                        {unit ? <span>{unit}</span> : null}
                      </div>
                    </div>
                    <div className={`shrink-0 text-right text-xl font-extrabold leading-none tabular-nums ${eta.cls}`}>{eta.text}</div>
                  </div>

                  {(allergy || condition) && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {allergy && <Badge tone="red">Allergy: {allergy}</Badge>}
                      {condition && <Badge tone="amber">{condition}</Badge>}
                    </div>
                  )}

                  <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl bg-neutral-50 px-3 py-2 text-xs">
                    <span><span className="text-neutral-500">HR </span><b className="tabular-nums text-neutral-900">{t.hr != null ? t.hr : '—'}</b></span>
                    <span><span className="text-neutral-500">SBP </span><b className="tabular-nums text-neutral-900">{t.sbp != null ? t.sbp : '—'}</b></span>
                    <span><span className="text-neutral-500">SpO2 </span><b className="tabular-nums text-neutral-900">{t.spo2 != null ? `${t.spo2}%` : '—'}</b></span>
                    <span><span className="text-neutral-500">SI </span><b className={`tabular-nums ${siTone}`}>{si != null ? si : '—'}</b></span>
                  </div>

                  {showTrauma && (
                    <div className="mt-2 flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
                      <Siren size={14} className="shrink-0" />
                      <span className="min-w-0 truncate">{specs.length ? `Trauma team: ${specs.join(' · ')}` : 'Trauma team required'}</span>
                    </div>
                  )}

                  {bloodStandby && (
                    <div className={`mt-2 rounded-xl border px-3 py-2 text-xs font-semibold ${
                      bloodDanger ? 'border-red-200 bg-red-50 text-red-700' : 'border-amber-200 bg-amber-50 text-amber-700'
                    }`}>
                      Blood standby suggested — {[siVal > 1.0 ? `SI ${si}` : '', severeBleed ? 'severe bleeding' : ''].filter(Boolean).join(' · ')}
                    </div>
                  )}

                  {mistLine && (
                    <div className="mt-2 truncate text-xs text-neutral-600">
                      <span className="font-semibold text-neutral-500">MIST</span> · {mistLine}
                    </div>
                  )}

                  {/* care report (received instantly from the crew) */}
                  <CareReportPanel incident={inc} now={now} compact />

                  {/* preparation checklist */}
                  {prep.length > 0 && (
                    <div className="mt-2">
                      <div className="mb-1 flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide text-neutral-400">
                        <ListChecks size={11} /> Prepare
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {prep.map(p => (
                          <span key={p.key} className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${PREP_STATUS_META[p.status].cls}`}>
                            {p.label} · {PREP_STATUS_META[p.status].label}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </Card>
              );
            })}
          </div>
        ) : (
          <EmptyState icon={Inbox} title="No incoming patients" hint="New cases appear here when the ambulance crew selects this hospital." />
        )}
      </div>

      {others.length > 0 && (
        <div>
          <SectionTitle title="In care / Closed" />
          <div className="space-y-2 lg:grid lg:grid-cols-2 lg:gap-2 lg:space-y-0">
            {others.map(({ c, inc }) => {
              const sev = caseSeverity(inc);
              const unit = unitCodeOf(inc);
              return (
                <Card key={c.id} className="flex items-center gap-3 !p-3">
                  <StatusDot tone={sev === 'critical' ? 'red' : sev === 'moderate' ? 'amber' : 'green'} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-semibold text-neutral-900">{patientName(inc)}</div>
                    <div className="truncate text-xs text-neutral-500">{unit || c.incident_id}</div>
                  </div>
                  <Badge tone={STATUS_TONE[c.status]}>{CASE_STATUS_LABEL[c.status]}</Badge>
                </Card>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
