'use client';
import { Badge, Card, SectionTitle } from '@setu/shared';
import type { CaseStatus, DoctorOnDuty, Hospital, Incident, PatientCase } from '@setu/shared';
import { Activity, BedDouble, Droplets, Scan, Stethoscope, Syringe, Wind } from 'lucide-react';
import { patientName } from './shared';

const CAP_ROWS: { key: string; label: string; icon: any; get: (h: Hospital) => string; ok: (h: Hospital) => boolean }[] = [
  { key: 'ct', label: 'CT scan', icon: Scan, get: h => (h.ct_ready ? 'Ready' : 'Not ready'), ok: h => !!h.ct_ready },
  { key: 'ot', label: 'Operation theatre', icon: Syringe, get: h => (h.ot_ready ? 'Ready' : 'Not ready'), ok: h => !!h.ot_ready },
  { key: 'blood', label: 'Blood bank', icon: Droplets, get: h => (h.blood_ready ? 'Ready' : 'Not ready'), ok: h => !!h.blood_ready },
  { key: 'icu', label: 'ICU beds', icon: BedDouble, get: h => `${h.icu_beds ?? 0} available`, ok: h => (h.icu_beds ?? 0) > 0 },
  { key: 'vent', label: 'Ventilators', icon: Wind, get: h => `${h.ventilators ?? 0} available`, ok: h => (h.ventilators ?? 0) > 0 },
];

export default function OverviewTab({
  hospital, doctors, cases, incidents, now,
}: {
  hospital: Hospital;
  doctors: DoctorOnDuty[];
  cases: PatientCase[];
  incidents: Incident[];
  now: number;
}) {
  const myDoctors = doctors.filter(d => d.hospital_id === hospital.id);
  const onDuty = myDoctors.filter(d => d.available_count > 0);
  const bySpecialty = new Map<string, number>();
  for (const d of onDuty) bySpecialty.set(d.specialty, (bySpecialty.get(d.specialty) ?? 0) + d.available_count);

  const countBy = (s: CaseStatus) => cases.filter(c => c.status === s).length;
  const incoming = countBy('incoming') + countBy('arrived');
  const inCare = countBy('admitted') + countBy('in_treatment') + countBy('in_ot_icu');

  const beat = typeof hospital.last_heartbeat === 'number' ? hospital.last_heartbeat : Date.parse(String(hospital.last_heartbeat));
  const beatFresh = Number.isFinite(beat) && now - beat <= 5 * 60000;

  return (
    <div className="space-y-4">
      <div>
        <SectionTitle title="Facility readiness" />
        <Card>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Activity size={16} className="text-neutral-500" />
              <span className="text-sm font-bold text-neutral-900">{hospital.name}</span>
            </div>
            <div className="flex items-center gap-1.5">
              <Badge tone={hospital.trauma_level === 'L1' ? 'red' : hospital.trauma_level === 'L2' ? 'amber' : 'neutral'}>{hospital.trauma_level}</Badge>
              <Badge tone={beatFresh ? 'green' : 'red'}>{beatFresh ? 'Online' : 'Offline'}</Badge>
            </div>
          </div>
          {hospital.pm_rahat_active && <div className="mt-2 text-xs font-semibold text-neutral-600">PM-RAHAT scheme active</div>}

          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
            {CAP_ROWS.map(r => {
              const Icon = r.icon;
              const ok = r.ok(hospital);
              return (
                <div key={r.key} className={`flex items-center gap-2.5 rounded-2xl border px-3 py-2.5 ${ok ? 'border-emerald-200 bg-emerald-50' : 'border-neutral-200 bg-neutral-50'}`}>
                  <Icon size={16} className={ok ? 'text-emerald-600' : 'text-neutral-400'} />
                  <div className="min-w-0">
                    <div className="text-[10px] font-bold uppercase tracking-wide text-neutral-500">{r.label}</div>
                    <div className={`truncate text-[13px] font-bold ${ok ? 'text-emerald-700' : 'text-neutral-600'}`}>{r.get(hospital)}</div>
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      </div>

      <div>
        <SectionTitle title="Doctors on duty" />
        {onDuty.length ? (
          <Card>
            <div className="flex flex-wrap gap-1.5">
              {Array.from(bySpecialty.entries()).map(([spec, n]) => (
                <Badge key={spec} tone="blue">{spec} · {n}</Badge>
              ))}
            </div>
            <ul className="mt-3 divide-y divide-neutral-100">
              {onDuty.map(d => (
                <li key={d.id} className="flex items-center justify-between gap-2 py-2">
                  <span className="flex min-w-0 items-center gap-2 text-[13px] font-semibold text-neutral-800">
                    <Stethoscope size={14} className="shrink-0 text-neutral-400" />
                    <span className="truncate">{d.specialty}</span>
                  </span>
                  <span className="shrink-0 text-[11px] font-bold text-neutral-500">{d.available_count} on duty</span>
                </li>
              ))}
            </ul>
          </Card>
        ) : (
          <Card>
            <div className="py-4 text-center text-sm font-semibold text-neutral-500">No doctors currently on duty</div>
          </Card>
        )}
      </div>

      <div>
        <SectionTitle title="Caseload" />
        <div className="grid grid-cols-3 gap-2">
          {[
            { label: 'Incoming', value: incoming, cls: 'text-amber-600' },
            { label: 'In care', value: inCare, cls: 'text-red-600' },
            { label: 'Total cases', value: cases.length, cls: 'text-neutral-900' },
          ].map(s => (
            <Card key={s.label} className="!p-3 text-center">
              <div className={`text-2xl font-black tabular-nums ${s.cls}`}>{s.value}</div>
              <div className="mt-0.5 text-[10px] font-bold uppercase tracking-wide text-neutral-500">{s.label}</div>
            </Card>
          ))}
        </div>
        {cases.length > 0 && (
          <Card className="mt-2">
            <ul className="divide-y divide-neutral-100">
              {[...cases]
                .sort((a, b) => {
                  const ta = Date.parse(incidents.find(i => i.id === a.incident_id)?.created_at ?? '') || 0;
                  const tb = Date.parse(incidents.find(i => i.id === b.incident_id)?.created_at ?? '') || 0;
                  return tb - ta;
                })
                .slice(0, 8)
                .map(c => {
                  const inc = incidents.find(i => i.id === c.incident_id) ?? null;
                  return (
                    <li key={c.id} className="flex items-center justify-between gap-2 py-2">
                      <span className="min-w-0 truncate text-[13px] font-semibold text-neutral-800">{patientName(inc)}</span>
                      <Badge tone="neutral">{c.status.replace(/_/g, ' ')}</Badge>
                    </li>
                  );
                })}
            </ul>
          </Card>
        )}
      </div>
    </div>
  );
}
