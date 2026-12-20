'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Badge, rpc, sevLabel, sevTone, shockIndex, siSeverity, toast, useDb,
  type CareReportData, type PatientCareReport,
} from '@setu/shared';
import type { Incident } from '@setu/shared';
import { Check, ClipboardList, Send, Stethoscope } from 'lucide-react';
import { Btn, ChipBtn, Empty, NumberField, Panel, Seg, Tag, TextField, timeAgo } from './dark';

type Avpu = 'A' | 'V' | 'P' | 'U';
type Airway = 'clear' | 'compromised';
type Bleeding = 'none' | 'controlled' | 'severe';
type Sex = 'M' | 'F' | 'O' | 'Unknown';

const BODY_PARTS = ['Head', 'Face', 'Neck', 'Chest', 'Abdomen', 'Pelvis', 'Spine', 'Upper limb', 'Lower limb'];
const INJURY_TYPES = ['Fracture', 'Laceration', 'Burn', 'Amputation'];
const MECHANISMS = ['2W skid', '2W vs 4W', '4W collision', 'Pedestrian hit', 'Fall from vehicle'];
const BREATHING = ['Normal', 'Labored', 'Shallow', 'Absent'];
const TREATMENTS = ['Bleeding control', 'Splint', 'Oxygen', 'IV fluid', 'Airway support', 'CPR', 'Cervical collar'];

const RESOURCE_LABEL: Record<string, string> = {
  blood: 'Blood', ct: 'CT', ot: 'OT', icu_bed: 'ICU bed', ventilator: 'Ventilator',
};

function suggestResources(d: {
  bleeding: Bleeding; avpu: Avpu; airway: Airway; injuries: string[];
  hr: number | null; sbp: number | null; severity: string;
}): string[] {
  const out = new Set<string>();
  const si = d.hr != null && d.sbp ? d.hr / d.sbp : 0;
  const head = d.injuries.some(i => /head|face|neck/i.test(i));
  if (d.bleeding === 'severe' || si > 1) out.add('blood');
  if (head || d.avpu !== 'A') out.add('ct');
  if (d.injuries.some(i => /fracture/i.test(i))) out.add('ot');
  if (d.severity === 'critical' || si > 1.2) {
    out.add('icu_bed');
    out.add('ventilator');
    out.add('specialist:Trauma Surgeon');
  }
  if (head || d.avpu !== 'A') out.add('specialist:Neurosurgeon');
  if (d.airway === 'compromised') out.add('specialist:Anaesthetist');
  return Array.from(out);
}

export function PatientCareTab({ active, assessedBy }: { active?: Incident; assessedBy?: string }) {
  const [reports] = useDb<PatientCareReport[]>('care_reports');
  const report = useMemo(() => reports.find(r => r.incident_id === active?.id), [reports, active?.id]);

  const [name, setName] = useState('');
  const [age, setAge] = useState('');
  const [sex, setSex] = useState<Sex>('Unknown');
  const [avpu, setAvpu] = useState<Avpu>('A');
  const [airway, setAirway] = useState<Airway>('clear');
  const [breathing, setBreathing] = useState('Normal');
  const [bleeding, setBleeding] = useState<Bleeding>('none');
  const [hr, setHr] = useState('');
  const [sbp, setSbp] = useState('');
  const [spo2, setSpo2] = useState('');
  const [parts, setParts] = useState<string[]>([]);
  const [injTypes, setInjTypes] = useState<string[]>([]);
  const [injOther, setInjOther] = useState('');
  const [mech, setMech] = useState<string[]>([]);
  const [mechOther, setMechOther] = useState('');
  const [treatment, setTreatment] = useState<string[]>([]);
  const [notes, setNotes] = useState('');
  const [resources, setResources] = useState<string[]>([]);
  const [by, setBy] = useState('');
  const loadedRef = useRef<string | null>(null);

  // Prefill once per incident: latest care-report version wins, else patient snapshot.
  useEffect(() => {
    const inc = active;
    if (!inc) { loadedRef.current = null; return; }
    if (loadedRef.current === inc.id) return;
    loadedRef.current = inc.id;

    const latest = reports.find(r => r.incident_id === inc.id)?.versions.at(-1)?.data ?? null;
    const snap = (inc.patient_snapshot ?? {}) as Record<string, unknown>;
    const t = (inc.triage ?? {}) as Record<string, unknown>;
    const m = (inc.mist ?? {}) as Record<string, unknown>;

    setName(latest?.patient_name ?? (typeof snap.full_name === 'string' ? snap.full_name : ''));
    setAge(latest?.age != null ? String(latest.age) : '');
    setSex((latest?.sex as Sex) ?? 'Unknown');
    const tAvpu = latest?.avpu ?? (t.avpu === 'V' || t.avpu === 'P' || t.avpu === 'U' ? t.avpu : 'A');
    setAvpu(tAvpu as Avpu);
    setAirway((latest?.airway ?? (t.airway === 'compromised' ? 'compromised' : 'clear')) as Airway);
    setBreathing(typeof latest?.breathing === 'string' ? latest.breathing : 'Normal');
    const tBleed = latest?.bleeding ?? (t.bleeding === 'controlled' || t.bleeding === 'severe' ? t.bleeding : 'none');
    setBleeding(tBleed as Bleeding);
    setHr(latest?.hr != null ? String(latest.hr) : typeof t.hr === 'number' ? String(Math.round(t.hr)) : '');
    setSbp(latest?.sbp != null ? String(latest.sbp) : typeof t.sbp === 'number' ? String(Math.round(t.sbp)) : '');
    setSpo2(latest?.spo2 != null ? String(latest.spo2) : typeof t.spo2 === 'number' ? String(Math.round(t.spo2)) : '');

    const inj = latest?.injuries ?? (Array.isArray(m.injuries) ? m.injuries.filter((x): x is string => typeof x === 'string') : []);
    setParts(BODY_PARTS.filter(p => inj.some(i => i.toLowerCase().startsWith(p.toLowerCase()))));
    setInjTypes(INJURY_TYPES.filter(x => inj.some(i => i.toLowerCase().includes(x.toLowerCase()))));
    setInjOther(typeof latest?.injury_detail === 'string' ? latest.injury_detail : '');

    const mechArr = typeof latest?.mechanism === 'string' && latest.mechanism
      ? latest.mechanism.split(',').map(s => s.trim()).filter(Boolean)
      : Array.isArray(m.mechanism) ? m.mechanism.filter((x): x is string => typeof x === 'string') : [];
    setMech(MECHANISMS.filter(x => mechArr.includes(x)));
    setMechOther(mechArr.filter(x => !MECHANISMS.includes(x)).join(', '));

    const tr = latest?.treatment ?? (Array.isArray(m.treatment) ? m.treatment.filter((x): x is string => typeof x === 'string') : []);
    setTreatment(TREATMENTS.filter(x => tr.some(y => y.toLowerCase().includes(x.toLowerCase()))));
    setNotes(typeof latest?.notes === 'string' ? latest.notes : '');
    setResources(latest?.required_resources ?? (Array.isArray(inc.required_resources) ? inc.required_resources : []));
    setBy(latest ? '' : (assessedBy ?? ''));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active?.id]);

  if (!active) {
    return (
      <Empty
        icon={ClipboardList}
        title="No active mission"
        hint="The Patient Care Report becomes available once you accept a dispatch offer and reach the patient."
      />
    );
  }

  const hrNum = hr === '' ? null : Number(hr);
  const sbpNum = sbp === '' ? null : Number(sbp);
  const si = shockIndex({ hr: hrNum ?? 0, sbp: sbpNum ?? 0 });
  const sev = siSeverity(si, { avpu, airway, bleeding });

  const injuries = (() => {
    const list = parts.map(p => `${p}${injTypes.length ? ` — ${injTypes.join(', ')}` : ''}`);
    const extra = injOther.split(',').map(s => s.trim()).filter(Boolean);
    return [...list, ...extra];
  })();

  const mechanism = (() => {
    const extra = mechOther.split(',').map(s => s.trim()).filter(Boolean);
    return [...mech, ...extra].join(', ') || null;
  })();

  const suggested = suggestResources({
    bleeding, avpu, airway, injuries, hr: hrNum, sbp: sbpNum, severity: sev,
  });

  const snap = (active.patient_snapshot ?? {}) as Record<string, unknown>;
  const snapBlood = typeof snap.blood_group === 'string' && snap.blood_group ? snap.blood_group : 'Unknown';
  const snapAllergies = typeof snap.allergies === 'string' && snap.allergies ? snap.allergies : 'None recorded';
  const snapMeds = typeof snap.medications === 'string' && snap.medications ? snap.medications : 'None recorded';

  const toggle = (list: string[], set: (v: string[]) => void, item: string) =>
    set(list.includes(item) ? list.filter(x => x !== item) : [...list, item]);

  const buildData = (): CareReportData => ({
    patient_name: name.trim() || null,
    age: age === '' ? null : Number(age),
    sex,
    avpu, airway, breathing, bleeding,
    hr: hrNum, sbp: sbpNum,
    spo2: spo2 === '' ? null : Number(spo2),
    injuries,
    injury_detail: injOther.trim() || null,
    mechanism,
    treatment,
    notes: notes.trim() || null,
    required_resources: resources,
  });

  const send = (update: boolean) => {
    try {
      // Keep triage/severity/specialties in sync for routing + hospital views.
      const specialists = resources.filter(r => r.startsWith('specialist:')).map(r => r.slice('specialist:'.length));
      rpc.submitTriage({
        incident_id: active.id,
        triage: {
          avpu, airway, breathing, bleeding,
          hr: hrNum, sbp: sbpNum, spo2: spo2 === '' ? null : Number(spo2),
          patient_name: name.trim() || null,
        },
        severity: sev,
        shock_index: si,
        required_specialties: Array.from(new Set(['Emergency Physician', ...(sev === 'critical' ? ['Trauma Surgeon'] : []), ...specialists])),
      });
      const rep = rpc.submitCareReport({
        incident_id: active.id,
        assessed_by: by.trim() || assessedBy || 'crew',
        data: buildData() as unknown as Record<string, unknown>,
      });
      toast(update ? `Care report v${rep.versions.length} sent — hospital updated` : 'Care report sent to hospital', 'success');
    } catch (e: any) {
      toast(e?.message ?? 'Something went wrong', 'error');
    }
  };

  const version = report?.versions.length ?? 0;

  return (
    <div className="space-y-3">
      {/* ------------------------------------------------------- assessed by */}
      <Panel>
        <div className="flex items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-sm font-black tracking-tight text-neutral-900">
            <Stethoscope size={16} className="text-red-600" /> Patient Care Report
          </h2>
          {version > 0 && <Tag tone="green">v{version} sent</Tag>}
        </div>
        <div className="mt-2.5 grid grid-cols-2 gap-2">
          <TextField label="Patient name" value={name} onChange={setName} placeholder="Unknown" />
          <TextField label="Age" value={age} onChange={v => setAge(v.replace(/[^0-9]/g, '').slice(0, 3))} placeholder="—" inputMode="numeric" />
        </div>
        <div className="mt-3">
          <span className="mb-1.5 block text-xs font-semibold text-neutral-500">Sex</span>
          <Seg<Sex>
            value={sex}
            onChange={setSex}
            options={[
              { value: 'M', label: 'M' },
              { value: 'F', label: 'F' },
              { value: 'O', label: 'O' },
              { value: 'Unknown', label: 'Unknown' },
            ]}
          />
        </div>
        <div className="mt-3">
          <TextField label="Assessed by (nurse / paramedic)" value={by} onChange={setBy} placeholder={assessedBy || 'Name / role'} />
        </div>
        <div className="mt-3 rounded-2xl border border-neutral-200 bg-neutral-50 px-3.5 py-2.5 text-[11px] font-semibold text-neutral-500">
          Snapshot: blood <span className="text-neutral-600">{snapBlood}</span> · allergies <span className="text-neutral-600">{snapAllergies}</span> · meds <span className="text-neutral-600">{snapMeds}</span>
        </div>
      </Panel>

      {/* -------------------------------------------------------------- AVPU */}
      <Panel>
        <h2 className="text-sm font-black tracking-tight text-neutral-900">AVPU</h2>
        <Seg<Avpu>
          className="mt-2.5"
          value={avpu}
          onChange={setAvpu}
          options={[
            { value: 'A', label: 'A', sub: 'Alert' },
            { value: 'V', label: 'V', sub: 'Voice' },
            { value: 'P', label: 'P', sub: 'Pain' },
            { value: 'U', label: 'U', sub: 'Unresponsive' },
          ]}
        />
        <h2 className="mt-4 text-sm font-black tracking-tight text-neutral-900">Airway</h2>
        <Seg<Airway>
          className="mt-2.5"
          value={airway}
          onChange={setAirway}
          options={[{ value: 'clear', label: 'Clear' }, { value: 'compromised', label: 'Compromised' }]}
        />
        <h2 className="mt-4 text-sm font-black tracking-tight text-neutral-900">Breathing</h2>
        <div className="mt-2 flex flex-wrap gap-2">
          {BREATHING.map(b => (
            <ChipBtn key={b} active={breathing === b} onClick={() => setBreathing(b)}>{b}</ChipBtn>
          ))}
        </div>
        <h2 className="mt-4 text-sm font-black tracking-tight text-neutral-900">Bleeding</h2>
        <Seg<Bleeding>
          className="mt-2.5"
          value={bleeding}
          onChange={setBleeding}
          options={[
            { value: 'none', label: 'None' },
            { value: 'controlled', label: 'Controlled' },
            { value: 'severe', label: 'Severe' },
          ]}
        />
      </Panel>

      {/* -------------------------------------------------------------- vitals */}
      <Panel>
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-black tracking-tight text-neutral-900">Vitals</h2>
          <div className="flex items-center gap-2">
            <span className="text-[10px] font-bold uppercase tracking-wide text-neutral-500">SI</span>
            <span className={`text-xl font-black leading-none tabular-nums ${si == null ? 'text-neutral-600' : 'text-neutral-900'}`}>
              {si != null ? si.toFixed(2) : '—'}
            </span>
            <Badge tone={sevTone[sev]} dot>{sevLabel[sev]}</Badge>
          </div>
        </div>
        <div className="mt-3 grid grid-cols-3 gap-2">
          <NumberField label="HR" unit="bpm" value={hr} onChange={setHr} />
          <NumberField label="SBP" unit="mmHg" value={sbp} onChange={setSbp} />
          <NumberField label="SpO2" unit="%" value={spo2} onChange={setSpo2} />
        </div>
      </Panel>

      {/* ------------------------------------------------------------ injuries */}
      <Panel>
        <h2 className="text-sm font-black tracking-tight text-neutral-900">Injuries</h2>
        <div className="mt-2.5 flex flex-wrap gap-2">
          {BODY_PARTS.map(p => (
            <ChipBtn key={p} active={parts.includes(p)} onClick={() => toggle(parts, setParts, p)}>{p}</ChipBtn>
          ))}
        </div>
        {parts.length > 0 && (
          <>
            <div className="mt-3 text-xs font-semibold text-neutral-500">Type (applies to selected parts)</div>
            <div className="mt-2 flex flex-wrap gap-2">
              {INJURY_TYPES.map(x => (
                <ChipBtn key={x} tone="emerald" active={injTypes.includes(x)} onClick={() => toggle(injTypes, setInjTypes, x)}>{x}</ChipBtn>
              ))}
            </div>
          </>
        )}
        <div className="mt-3">
          <TextField label="Other injuries (comma separated)" value={injOther} onChange={setInjOther} placeholder="e.g. Road rash, burns to hands" />
        </div>
      </Panel>

      {/* ----------------------------------------------------------- mechanism */}
      <Panel>
        <h2 className="text-sm font-black tracking-tight text-neutral-900">Mechanism</h2>
        <div className="mt-2.5 flex flex-wrap gap-2">
          {MECHANISMS.map(m => (
            <ChipBtn key={m} active={mech.includes(m)} onClick={() => toggle(mech, setMech, m)}>{m}</ChipBtn>
          ))}
        </div>
        <div className="mt-2">
          <TextField value={mechOther} onChange={setMechOther} placeholder="Other mechanism" />
        </div>
      </Panel>

      {/* ----------------------------------------------------------- treatment */}
      <Panel>
        <h2 className="text-sm font-black tracking-tight text-neutral-900">Treatment en route</h2>
        <div className="mt-2.5 flex flex-wrap gap-2">
          {TREATMENTS.map(x => (
            <ChipBtn key={x} tone="emerald" active={treatment.includes(x)} onClick={() => toggle(treatment, setTreatment, x)}>{x}</ChipBtn>
          ))}
        </div>
      </Panel>

      {/* ------------------------------------------------ required resources */}
      <Panel>
        <h2 className="text-sm font-black tracking-tight text-neutral-900">Required resources</h2>
        <p className="mt-1 text-[11px] font-medium text-neutral-500">Suggested from this report — tap to confirm; drives Tier-1/Tier-2 hospital ranking.</p>
        <div className="mt-2.5 flex flex-wrap gap-2">
          {Array.from(new Set([...suggested, ...resources])).map(r => {
            const on = resources.includes(r);
            const label = r.startsWith('specialist:') ? r.slice('specialist:'.length) : RESOURCE_LABEL[r] ?? r;
            return (
              <ChipBtn key={r} tone="emerald" active={on} onClick={() => toggle(resources, setResources, r)}>
                {on && <Check size={13} strokeWidth={3} />}
                {label}
              </ChipBtn>
            );
          })}
        </div>
      </Panel>

      {/* ---------------------------------------------------------------- notes */}
      <Panel>
        <TextField label="Notes" value={notes} onChange={setNotes} placeholder="Anything the ER should know…" />
      </Panel>

      {/* --------------------------------------------------------------- send */}
      {version > 0 && report && (
        <div className="rounded-2xl border border-neutral-200 bg-white px-3.5 py-2.5 text-[11px] font-semibold text-neutral-500">
          Latest: v{report.versions.length} · {timeAgo(report.versions.at(-1)?.at, Date.now())} · by {report.versions.at(-1)?.by}
        </div>
      )}
      <Btn variant="primary" full icon={Send} onClick={() => send(version > 0)}>
        {version > 0 ? `Send update — v${version + 1}` : 'Send report to hospital'}
      </Btn>
    </div>
  );
}
