'use client';
import {
  ROUTING, isHeartbeatFresh,
  type Ambulance, type AppNotification, type BadgeTone, type CaseStatus, type CitizenReport, type Hospital,
  type HospitalRequest, type Incident, type IncidentStatus, type PacketStatus, type RequestStatus, type Severity,
} from '@setu/shared';

/** Parse a timestamp that may be stored as an epoch number OR an ISO string. */
export const ts = (v: any): number => (typeof v === 'number' ? v : Date.parse(String(v ?? '')));

const pad2 = (n: number) => String(n).padStart(2, '0');

/** HH:MM:SS wall clock. */
export function fmtClock(ms: number): string {
  const d = new Date(ms);
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
}

/** HH:MM for a timestamp-ish value. */
export function fmtHM(v: any): string {
  const n = ts(v);
  if (!Number.isFinite(n)) return '—';
  const d = new Date(n);
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

/** Compact relative time, e.g. "just now", "14m ago", "2h 6m ago". */
export function timeAgo(ms: number, now: number): string {
  if (!Number.isFinite(ms)) return '—';
  const diff = Math.max(0, now - ms);
  const m = Math.floor(diff / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ${m % 60}m ago`;
  return `${Math.floor(h / 24)}d ago`;
}

/* --------------------------------------------------------------- incidents */

export const STATUS_TONE: Record<IncidentStatus, BadgeTone> = {
  'Pending verification': 'amber',
  Reported: 'amber',
  Rejected: 'neutral',
  Dispatched: 'blue',
  'On Scene': 'purple',
  'En Route': 'blue',
  Admitted: 'green',
  Closed: 'neutral',
};

export const SEV_COLOR: Record<Severity, string> = {
  low: '#10b981',
  moderate: '#f59e0b',
  critical: '#dc2626',
};

export const SEV_DOT: Record<Severity, string> = {
  low: 'bg-emerald-500',
  moderate: 'bg-amber-500',
  critical: 'bg-red-600',
};

export const SEV_TEXT: Record<Severity, string> = {
  low: 'Low',
  moderate: 'Moderate',
  critical: 'Critical',
};

export function patientName(inc: Incident): string {
  const snap = (inc?.patient_snapshot ?? {}) as Record<string, any>;
  const n = snap.full_name;
  return typeof n === 'string' && n.trim() ? n.trim() : 'Unknown patient';
}

/** True when a free-text medical field carries useful info (not blank / "None"). */
export function meaningful(v: any): boolean {
  if (typeof v !== 'string') return false;
  const s = v.trim().toLowerCase();
  return s.length > 0 && !['none', 'nil', 'no', 'n/a', 'na', 'nothing'].includes(s);
}

/* -------------------------------------------------------------- ambulances */

export const AMB_STATUS_LABEL: Record<Ambulance['status'], string> = {
  idle: 'Available',
  assigned: 'Assigned',
  on_scene: 'On scene',
  en_route: 'En route',
  offline: 'Offline',
};

export const AMB_TONE: Record<Ambulance['status'], BadgeTone> = {
  idle: 'green',
  assigned: 'blue',
  on_scene: 'purple',
  en_route: 'blue',
  offline: 'neutral',
};

/* --------------------------------------------------------------- hospitals */

export type HospState = 'ready' | 'limited' | 'stale';

export function isFreshHeartbeat(h: Pick<Hospital, 'last_heartbeat'>, now: number): boolean {
  return isHeartbeatFresh(h?.last_heartbeat as unknown as string | number, now, ROUTING.heartbeatStaleMin);
}

export function hospitalState(h: Hospital, now: number): HospState {
  if (!isFreshHeartbeat(h, now)) return 'stale';
  return h.ct_ready && h.ot_ready && h.blood_ready && h.icu_beds > 0 ? 'ready' : 'limited';
}

/* ----------------------------------------------------------------- reports */

export const REPORT_STATUS_LABEL: Record<CitizenReport['status'], string> = {
  new: 'New',
  reviewed: 'Reviewed',
  resolved: 'Resolved',
};

export const REPORT_STATUS_TONE: Record<CitizenReport['status'], BadgeTone> = {
  new: 'amber',
  reviewed: 'blue',
  resolved: 'green',
};

export function reportCatTone(category: string): BadgeTone {
  const c = String(category ?? '').toLowerCase();
  if (c.includes('accident')) return 'red';
  if (c.includes('pothole') || c.includes('hazard')) return 'amber';
  if (c.includes('signal')) return 'blue';
  return 'neutral';
}

/* ------------------------------------------------------- hospital workflow */

export const CASE_TONE: Record<CaseStatus, BadgeTone> = {
  incoming: 'amber',
  arrived: 'blue',
  admitted: 'green',
  in_treatment: 'green',
  in_ot_icu: 'purple',
  discharged: 'neutral',
  transferred: 'neutral',
};

export const REQ_TONE: Record<RequestStatus, BadgeTone> = {
  sent: 'amber',
  accepted: 'blue',
  ready: 'green',
  cannot_do: 'red',
};

export const REQ_LABEL: Record<RequestStatus, string> = {
  sent: 'Sent',
  accepted: 'Accepted',
  ready: 'Ready',
  cannot_do: 'Cannot do',
};

const REQ_TYPE_LABEL: Record<string, string> = {
  blood: 'Blood',
  ct: 'CT scan',
  ot: 'Operation theatre',
  icu_bed: 'ICU bed',
  ventilator: 'Ventilator',
  specialist: 'Specialist',
  custom: 'Custom request',
};

export function reqLabel(r: HospitalRequest): string {
  const detail = (r.detail ?? {}) as Record<string, any>;
  if (r.type === 'specialist' && typeof detail.specialty === 'string' && detail.specialty) {
    return `Specialist · ${detail.specialty}`;
  }
  return REQ_TYPE_LABEL[r.type] ?? String(r.type).replace('_', ' ');
}

export function reqDetail(r: HospitalRequest): string {
  const d = (r.detail ?? {}) as Record<string, any>;
  const parts: string[] = [];
  if (typeof d.blood_group === 'string' && d.blood_group) parts.push(d.blood_group);
  if (d.units != null) parts.push(`${d.units} unit${Number(d.units) === 1 ? '' : 's'}`);
  if (typeof d.region === 'string' && d.region) parts.push(`${d.region} region`);
  if (d.standby === true) parts.push('standby');
  if (typeof d.note === 'string' && d.note.trim()) parts.push(d.note.trim());
  if (typeof d.specialty === 'string' && d.specialty && r.type !== 'specialist') parts.push(d.specialty);
  return parts.join(' · ');
}

export const PACKET_TONE: Record<PacketStatus, BadgeTone> = {
  draft: 'amber',
  ready: 'blue',
  submitted: 'green',
};

export const NOTIF_TONE: Record<AppNotification['status'], BadgeTone> = {
  sent: 'green',
  delivered: 'green',
  mock: 'neutral',
  queued: 'amber',
  failed: 'red',
};
