'use client';
import { useMemo, useState } from 'react';
import {
  Badge, Btn, Card, Modal, SectionTitle, StatusDot, Stepper, Toggle, toast,
  ROUTING, SPECIALTIES, isCriticalIncident, isHeartbeatFresh, rpc, sevLabel, sevTone,
} from '@setu/shared';
import type { DoctorOnDuty, Hospital, Incident, PatientCase } from '@setu/shared';
import { caseSeverity, patientName } from './shared';

type Sev = 'low' | 'moderate' | 'critical';

interface ReadinessPatch {
  ct_ready?: boolean;
  ot_ready?: boolean;
  blood_ready?: boolean;
  pm_rahat_active?: boolean;
  icu_beds?: number;
  ventilators?: number;
}

interface Affected {
  caseId: string;
  name: string;
  severity: Sev;
  reason: string;
}

interface Pending {
  detail: string;
  affected: Affected[];
  apply: () => void;
}

interface Props {
  hospital: Hospital;
  doctors: DoctorOnDuty[];
  cases: PatientCase[];
  incidents: Incident[];
  now: number;
  actor: string;
}

const SERVICES: { key: 'ct_ready' | 'ot_ready' | 'blood_ready' | 'pm_rahat_active'; label: string }[] = [
  { key: 'ct_ready', label: 'CT scan' },
  { key: 'ot_ready', label: 'Operation theatre' },
  { key: 'blood_ready', label: 'Blood bank' },
  { key: 'pm_rahat_active', label: 'PM-RAHAT' },
];

function describePatch(patch: ReadinessPatch): string {
  const parts: string[] = [];
  for (const s of SERVICES) if (patch[s.key] !== undefined) parts.push(`${s.label} ${patch[s.key] ? 'on' : 'off'}`);
  if (patch.icu_beds !== undefined) parts.push(`ICU beds → ${patch.icu_beds}`);
  if (patch.ventilators !== undefined) parts.push(`Ventilators → ${patch.ventilators}`);
  return parts.join(' · ');
}

export default function ReadinessTab({ hospital, doctors, cases, incidents, now, actor }: Props) {
  const [pending, setPending] = useState<Pending | null>(null);

  const beat = typeof (hospital.last_heartbeat as unknown) === 'number'
    ? (hospital.last_heartbeat as unknown as number)
    : Date.parse(String(hospital.last_heartbeat));
  const fresh = isHeartbeatFresh(hospital.last_heartbeat as unknown as string | number, now);
  const beatAgo = Number.isFinite(beat) ? Math.max(0, Math.floor((now - beat) / 1000)) : null;

  const enRoute = useMemo(
    () => cases
      .filter(c => c.status === 'incoming')
      .map(c => ({ cs: c, inc: incidents.find(i => i.id === c.incident_id) ?? null })),
    [cases, incidents],
  );
  const criticalIncoming = useMemo(
    () => enRoute.filter((r): r is { cs: PatientCase; inc: Incident } => !!r.inc && isCriticalIncident(r.inc)),
    [enRoute],
  );

  const commitHospitalPatch = (patch: ReadinessPatch) => {
    try {
      rpc.updateHospitalReadiness({ hospital_id: hospital.id, patch, actor });
      toast(`${describePatch(patch)} — ambulance routing updated`, 'success');
    } catch (e: any) {
      toast(e?.message ?? 'Update failed', 'error');
    }
  };

  const requestHospitalPatch = (patch: ReadinessPatch) => {
    const reasons: string[] = [];
    if (patch.ct_ready === false && hospital.ct_ready) reasons.push('CT not ready');
    if (patch.ot_ready === false && hospital.ot_ready) reasons.push('OT not ready');
    if (patch.blood_ready === false && hospital.blood_ready) reasons.push('Blood bank not ready');
    if (patch.icu_beds === 0 && hospital.icu_beds > 0) reasons.push('No ICU bed');
    if (!reasons.length || !criticalIncoming.length) {
      commitHospitalPatch(patch);
      return;
    }
    const reason = reasons.join(', ');
    const affected: Affected[] = criticalIncoming.map(({ cs, inc }) => ({
      caseId: cs.id, name: patientName(inc), severity: caseSeverity(inc), reason,
    }));
    setPending({
      detail: `${reason}. ${affected.length} critical en-route patient${affected.length === 1 ? '' : 's'} will be invalidated — the ambulance crew is notified and re-plans immediately.`,
      affected,
      apply: () => commitHospitalPatch(patch),
    });
  };

  const doctorCount = (specialty: string) =>
    doctors.find(d => d.hospital_id === hospital.id && d.specialty === specialty)?.available_count ?? 0;

  const commitDoctorCount = (specialty: string, next: number) => {
    try {
      rpc.setDoctorCount({ hospital_id: hospital.id, specialty, available_count: next, actor });
      toast(`${specialty} on duty → ${next}`, 'success');
    } catch (e: any) {
      toast(e?.message ?? 'Update failed', 'error');
    }
  };

  const requestDoctorCount = (specialty: string, next: number) => {
    const prev = doctorCount(specialty);
    if (prev > 0 && next === 0 && criticalIncoming.length) {
      const affected: Affected[] = criticalIncoming
        .filter(({ inc }) => (inc.required_specialties ?? []).includes(specialty))
        .map(({ cs, inc }) => ({ caseId: cs.id, name: patientName(inc), severity: caseSeverity(inc), reason: `No ${specialty} on duty` }));
      if (affected.length) {
        setPending({
          detail: `No ${specialty} on duty. ${affected.length} critical en-route patient${affected.length === 1 ? '' : 's'} will be invalidated — the ambulance crew is notified and re-plans immediately.`,
          affected,
          apply: () => commitDoctorCount(specialty, next),
        });
        return;
      }
    }
    commitDoctorCount(specialty, next);
  };

  const sendHeartbeat = () => {
    try {
      rpc.hospitalHeartbeat({ hospital_id: hospital.id });
      toast('Heartbeat sent', 'success');
    } catch (e: any) {
      toast(e?.message ?? 'Heartbeat failed', 'error');
    }
  };

  return (
    <div className="space-y-4">
      <Card>
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <StatusDot tone={fresh ? 'green' : 'red'} pulse={fresh} />
            <div className="min-w-0">
              <div className="text-sm font-bold text-neutral-900">{fresh ? 'Online' : 'Offline'}</div>
              <div className="truncate text-xs tabular-nums text-neutral-500">
                {beatAgo == null
                  ? 'No heartbeat yet'
                  : fresh
                    ? `Last heartbeat ${beatAgo}s ago`
                    : `No heartbeat for ${Math.floor(beatAgo / 60)} min`}
              </div>
            </div>
          </div>
          {!fresh && (
            <Btn variant="dark" onClick={sendHeartbeat} className="shrink-0">Send heartbeat</Btn>
          )}
        </div>
        <p className="mt-3 text-xs text-neutral-500">
          Auto heartbeat every {ROUTING.heartbeatIntervalSec} s while this portal is open. Offline after {ROUTING.heartbeatStaleMin} min without one — excluded from ambulance routing.
        </p>
      </Card>

      <div className="space-y-4 lg:grid lg:grid-cols-2 lg:items-start lg:gap-4 lg:space-y-0">
        <section>
          <SectionTitle title="Services" />
          <Card className="!p-0">
            <div className="divide-y divide-neutral-100">
              {SERVICES.map(s => (
                <div key={s.key} className="flex items-center justify-between gap-3 px-4 py-2.5">
                  <span className="text-sm font-semibold text-neutral-900">{s.label}</span>
                  <Toggle
                    checked={!!hospital[s.key]}
                    onChange={v => requestHospitalPatch({ [s.key]: v } as ReadinessPatch)}
                    label={`${s.label} ready`}
                    tone="neutral"
                  />
                </div>
              ))}
            </div>
          </Card>
        </section>

        <section>
          <SectionTitle title="Capacity" />
          <div className="space-y-2">
            <Stepper
              label="ICU beds"
              value={hospital.icu_beds}
              min={0}
              max={300}
              onChange={v => requestHospitalPatch({ icu_beds: v })}
            />
            <Stepper
              label="Ventilators"
              value={hospital.ventilators ?? 0}
              min={0}
              max={300}
              onChange={v => requestHospitalPatch({ ventilators: v })}
            />
          </div>
        </section>
      </div>

      <section>
        <SectionTitle title="Doctors on duty" />
        <div className="space-y-2 lg:grid lg:grid-cols-2 lg:gap-2 lg:space-y-0">
          {SPECIALTIES.map(spec => (
            <Stepper
              key={spec}
              label={spec}
              value={doctorCount(spec)}
              min={0}
              max={50}
              onChange={v => requestDoctorCount(spec, v)}
            />
          ))}
        </div>
      </section>

      {enRoute.length > 0 && (
        <section>
          <SectionTitle title="En route now" />
          <Card className="!p-0">
            <div className="divide-y divide-neutral-100">
              {enRoute.map(({ cs, inc }) => {
                const sev = caseSeverity(inc);
                const critical = !!inc && isCriticalIncident(inc);
                return (
                  <div key={cs.id} className="flex items-center justify-between gap-2 px-4 py-2.5">
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold text-neutral-900">{patientName(inc)}</div>
                      <div className="truncate text-xs text-neutral-500">
                        {critical ? 'Critical — routing depends on readiness' : 'En route'}
                      </div>
                    </div>
                    <Badge tone={sevTone[sev]} dot>{sevLabel[sev]}</Badge>
                  </div>
                );
              })}
            </div>
          </Card>
        </section>
      )}

      <Modal
        open={!!pending}
        onClose={() => setPending(null)}
        title="Reduce readiness?"
        footer={
          <div className="flex gap-2">
            <Btn variant="outline" className="flex-1" onClick={() => setPending(null)}>Keep current</Btn>
            <Btn
              variant="dark"
              className="flex-1"
              onClick={() => {
                const p = pending;
                setPending(null);
                p?.apply();
              }}
            >
              Apply change
            </Btn>
          </div>
        }
      >
        {pending && (
          <div className="space-y-3">
            <p className="text-sm text-neutral-600">{pending.detail}</p>
            <div className="space-y-2">
              {pending.affected.map(a => (
                <div key={a.caseId} className="flex items-center justify-between gap-2 rounded-xl bg-neutral-50 px-3 py-2">
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold text-neutral-900">{a.name}</div>
                    <div className="truncate text-xs text-neutral-500">{a.reason}</div>
                  </div>
                  <Badge tone={sevTone[a.severity]} dot>{sevLabel[a.severity]}</Badge>
                </div>
              ))}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
