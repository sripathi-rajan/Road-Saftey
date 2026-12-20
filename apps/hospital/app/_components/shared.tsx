'use client';
import { CASE_STATUS_LABEL, siSeverity } from '@setu/shared';
import type { BadgeTone, CaseStatus, Hospital, HospitalRequest, Incident, PatientCase } from '@setu/shared';

export type Sev = 'low' | 'moderate' | 'critical';
export const SEV_ORDER: Record<Sev, number> = { low: 0, moderate: 1, critical: 2 };

export const STATUS_TONE: Record<CaseStatus, BadgeTone> = {
  incoming: 'amber',
  arrived: 'blue',
  admitted: 'green',
  in_treatment: 'green',
  in_ot_icu: 'purple',
  discharged: 'neutral',
  transferred: 'neutral',
};

export function snapshotOf(inc?: Incident | null): any {
  return (inc?.patient_snapshot ?? {}) as any;
}

export function patientName(inc?: Incident | null): string {
  const snap = snapshotOf(inc);
  const n = typeof snap.full_name === 'string' ? snap.full_name.trim() : '';
  return n || 'Unknown patient';
}

export function caseSeverity(inc?: Incident | null): Sev {
  const base: Sev = inc?.severity === 'critical' ? 'critical' : inc?.severity === 'moderate' ? 'moderate' : 'low';
  const derived = siSeverity(inc?.shock_index ?? null, (inc?.triage ?? {}) as any);
  return SEV_ORDER[derived] > SEV_ORDER[base] ? derived : base;
}

const REQ_TYPE_LABEL: Record<string, string> = {
  ct: 'CT', ot: 'OT', icu_bed: 'ICU bed', ventilator: 'Ventilator', custom: 'Custom request',
};

export function reqLabel(r: { type: string; detail?: Record<string, unknown> | null }): string {
  const d = (r.detail ?? {}) as any;
  if (r.type === 'blood') {
    const group = typeof d.group === 'string' && d.group ? d.group : typeof d.blood_group === 'string' ? d.blood_group : '';
    const units = d.units ?? d.quantity;
    return `Blood${group ? ` ${group}` : ''}${units != null && units !== '' ? ` ×${units}` : ''}`;
  }
  if (r.type === 'specialist') {
    return `Specialist — ${typeof d.specialty === 'string' && d.specialty ? d.specialty : 'on call'}`;
  }
  const base = REQ_TYPE_LABEL[r.type] ?? String(r.type).replace(/_/g, ' ');
  const region = r.type === 'ct' && typeof d.region === 'string' && d.region ? ` (${d.region})` : '';
  const note = typeof d.note === 'string' && d.note.trim() ? ` — ${d.note.trim()}` : '';
  return `${base}${region}${note}`;
}

export function elapsedLabel(sentAt: string, now: number): string {
  const ms = Math.max(0, now - Date.parse(sentAt));
  return ms < 120000 ? `${Math.floor(ms / 1000)}s` : `${Math.floor(ms / 60000)}m`;
}

export function timeAgo(iso: string, now: number): string {
  const ms = Math.max(0, now - Date.parse(iso));
  if (ms < 60000) return `${Math.floor(ms / 1000)}s ago`;
  if (ms < 3600000) return `${Math.floor(ms / 60000)}m ago`;
  if (ms < 86400000) return `${Math.floor(ms / 3600000)}h ago`;
  return `${Math.floor(ms / 86400000)}d ago`;
}

export function fmtTime(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function fmtDateTime(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString([], { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
}

export function joinList(v: unknown): string {
  if (Array.isArray(v)) return v.map(x => String(x ?? '').trim()).filter(Boolean).join(', ');
  if (typeof v === 'string') return v.trim();
  return '';
}

export function formatSigns(signs: unknown): string {
  if (!signs) return '';
  if (typeof signs === 'string') return signs.trim();
  if (typeof signs !== 'object') return '';
  const s = signs as any;
  return [
    s.hr != null ? `HR ${s.hr}` : '',
    s.sbp != null ? `SBP ${s.sbp}` : '',
    s.spo2 != null ? `SpO2 ${s.spo2}` : '',
    s.avpu != null ? `AVPU ${s.avpu}` : '',
    s.si != null ? `SI ${s.si}` : '',
  ].filter(Boolean).join(' · ');
}

const MISSING_LABELS: Record<string, string> = {
  aadhaar_last4: 'Aadhaar last 4',
  'vehicle.number': 'Vehicle number',
  'vehicle_insurance.provider': 'Motor insurer',
  'vehicle_insurance.policy_no': 'Motor policy no.',
  'health_insurance.provider': 'Health insurer',
  'health_insurance.policy_no': 'Health policy no.',
};

export function missingLabel(key: string): string {
  return MISSING_LABELS[key] ?? key.replace(/[._]/g, ' ');
}

/* ------------------------------------------------------- prep checklist */

export type PrepStatus = 'ready' | 'accepted' | 'sent' | 'needed' | 'covered';
export interface PrepItem { key: string; label: string; status: PrepStatus }

const PREP_LABEL: Record<string, string> = {
  blood: 'Blood standby', ct: 'CT', ot: 'OT', icu_bed: 'ICU bed', ventilator: 'Ventilator', specialist_alert: 'Specialist alert',
};

function capCovers(h: Hospital, key: string): boolean {
  switch (key) {
    case 'blood': return !!h.blood_ready;
    case 'ct': return !!h.ct_ready;
    case 'ot': return !!h.ot_ready;
    case 'icu_bed': return (h.icu_beds ?? 0) > 0;
    case 'ventilator': return (h.ventilators ?? 0) > 0;
    default: return false;
  }
}

/** Preparation checklist for an incoming case: care-report resources + crew requests vs hospital capability. */
export function prepChecklist(caseRow: PatientCase, incident: Incident | null, requests: HospitalRequest[], hospital: Hospital): PrepItem[] {
  if (!incident) return [];
  const caseReqs = requests.filter(r => r.case_id === caseRow.id);
  const reqTypes = new Set(caseReqs.map(r => r.type));
  const resources = Array.isArray(incident.required_resources) ? incident.required_resources : [];

  const keys = new Set<string>();
  for (const raw of resources) {
    const k = String(raw).toLowerCase();
    if (k.startsWith('specialist')) keys.add('specialist_alert');
    else if (k === 'blood' || k === 'ct' || k === 'ot' || k === 'icu' || k === 'icu_bed' || k === 'ventilator') keys.add(k === 'icu' ? 'icu_bed' : k);
  }
  const reqTypeList: HospitalRequest['type'][] = [];
  reqTypes.forEach(t => reqTypeList.push(t));
  for (const t of reqTypeList) {
    if (t === 'specialist') keys.add('specialist_alert');
    else if (t !== 'custom') keys.add(t);
  }
  if (incident.severity === 'critical') { keys.add('icu_bed'); keys.add('specialist_alert'); }

  const keyList: string[] = [];
  keys.forEach(k => keyList.push(k));
  return keyList.map(key => {
    const matching = caseReqs.filter(r =>
      (key === 'specialist_alert' && r.type === 'specialist') || r.type === key,
    ).sort((a, b) => Date.parse(b.sent_at) - Date.parse(a.sent_at));
    const latest = matching[0];
    let status: PrepStatus;
    if (latest?.status === 'ready') status = 'ready';
    else if (latest?.status === 'accepted') status = 'accepted';
    else if (latest?.status === 'sent') status = 'sent';
    else if (latest?.status === 'cannot_do') status = 'needed';
    else status = capCovers(hospital, key) ? 'covered' : 'needed';
    const spec = latest?.type === 'specialist' ? ((latest.detail as any)?.specialty ?? '') : '';
    return { key, label: spec ? `${PREP_LABEL[key]} — ${spec}` : PREP_LABEL[key] ?? key, status };
  });
}

export const PREP_STATUS_META: Record<PrepStatus, { label: string; cls: string }> = {
  ready: { label: 'Ready', cls: 'border-emerald-300 bg-emerald-50 text-emerald-700' },
  accepted: { label: 'Accepted', cls: 'border-sky-300 bg-sky-50 text-sky-700' },
  sent: { label: 'Sent', cls: 'border-amber-300 bg-amber-50 text-amber-700' },
  needed: { label: 'Needed', cls: 'border-red-300 bg-red-50 text-red-700' },
  covered: { label: 'Covered', cls: 'border-neutral-200 bg-neutral-50 text-neutral-500' },
};

/** Horizontal scrollable patient-case selector used by Patient and Schemes tabs. */
export function CaseSwitcher({ cases, incidents, selectedId, onSelect }: {
  cases: PatientCase[];
  incidents: Incident[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  if (cases.length <= 1) return null;
  return (
    <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
      {cases.map(c => {
        const inc = incidents.find(i => i.id === c.incident_id) ?? null;
        const active = c.id === selectedId;
        return (
          <button key={c.id} type="button" onClick={() => onSelect(c.id)}
            className={`flex shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-2 text-[13px] font-semibold transition-colors ${
              active ? 'border-neutral-900 bg-neutral-900 text-white' : 'border-neutral-200 bg-white text-neutral-700 hover:border-neutral-300'
            }`}>
            <span className="max-w-[140px] truncate">{patientName(inc)}</span>
            <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${active ? 'bg-white/15 text-white' : 'bg-neutral-100 text-neutral-500'}`}>
              {CASE_STATUS_LABEL[c.status]}
            </span>
          </button>
        );
      })}
    </div>
  );
}
