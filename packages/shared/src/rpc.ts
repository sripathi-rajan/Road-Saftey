// Cross-app RPC contract running on the client-side dummy database (localStorage).
// Every mutation: zod-validated, audited, event-logged; key actions are idempotent.
'use client';
import { z } from 'zod';
import { getDb, mutateDb } from './db';
import { ROUTING } from './routing/config';
import { haversineKm, isCriticalIncident } from './routing/tdc';
import {
  CASE_STATUS_ORDER, SPECIALTIES,
  type AccidentRecord, type Ambulance, type AppNotification, type BroadcastOffer, type CaseDocument, type CaseNote,
  type CaseStatus, type CitizenReport, type DoctorOnDuty, type HazardZone, type Hospital, type HospitalRequest, type Incident, type IncidentStatus,
  type MockPacket, type PacketStatus, type PatientCase, type PatientCareReport, type CareReportData, type RequestPriority, type RequestStatus, type RequestType,
  type RpcEvent,
} from './types';

export const CASE_STATUS_LABEL: Record<CaseStatus, string> = {
  incoming: 'Incoming', arrived: 'Arrived', admitted: 'Admitted', in_treatment: 'In treatment',
  in_ot_icu: 'In OT / ICU', discharged: 'Discharged', transferred: 'Transferred',
};

const iso = (ms = Date.now()) => new Date(ms).toISOString();
const rid = (p: string) => `${p}-${Math.random().toString(36).slice(2, 10)}`;

function emit(type: string, payload: Record<string, unknown>) {
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new CustomEvent('setu112-rpc', { detail: { type, payload } }));
  }
}

function logEvent(type: string, payload: Record<string, unknown>) {
  const ev: RpcEvent = { id: rid('ev'), type, payload, created_at: iso() };
  mutateDb<RpcEvent[]>('events', list => [...list, ev].slice(-400));
  emit(type, payload);
  return ev;
}

function audit(incident_id: string | null, role: string, action: string, at?: number) {
  const entry = { id: rid('au'), incident_id, role, action, created_at: iso(at) };
  mutateDb('audits', list => [...list, entry]);
  return entry;
}

function notify(input: {
  incident_id: string | null; recipient_type: AppNotification['recipient_type']; recipient: string;
  channel: AppNotification['channel']; status?: AppNotification['status'];
}): AppNotification {
  const n: AppNotification = {
    id: rid('n'), incident_id: input.incident_id, recipient_type: input.recipient_type, recipient: input.recipient,
    channel: input.channel, status: input.status ?? 'mock', created_at: iso(),
  };
  mutateDb<AppNotification[]>('notifications', list => [...list, n]);
  return n;
}

// ---------- input schemas ----------
export const CreateIncidentInput = z.object({
  client_id: z.string().optional(),
  user_id: z.string().nullable().optional(),
  lat: z.number(), lng: z.number(), accuracy: z.number().optional(),
  source: z.enum(['auto_crash', 'manual_sos', 'bystander_report', 'phone_call']),
  severity: z.enum(['low', 'moderate', 'critical']).default('moderate'),
  units_required: z.number().int().min(1).max(5).default(1),
  victims_count: z.number().int().min(0).nullable().optional(),
  crash_telemetry: z.record(z.unknown()).default({}),
  patient_snapshot: z.record(z.unknown()).default({}),
  required_specialties: z.array(z.string()).optional(),
  reporter_name: z.string().max(120).nullable().optional(),
  reporter_phone: z.string().max(32).nullable().optional(),
  reporter_key: z.string().max(120).nullable().optional(),
  report_note: z.string().max(500).nullable().optional(),
  photo_url: z.string().max(200000).nullable().optional(),
  actor: z.string().max(120).optional(),
});
export const BroadcastInput = z.object({ incident_id: z.string().min(1), now: z.number().optional() });
export const AcceptIncidentInput = z.object({ incident_id: z.string().min(1), ambulance_id: z.string().min(1), now: z.number().optional() });
export const DeclineIncidentInput = z.object({ incident_id: z.string().min(1), ambulance_id: z.string().min(1), reason: z.string().max(200).optional(), now: z.number().optional() });
export const ExpireOffersInput = z.object({ now: z.number().optional() }).optional();
export const SelectHospitalInput = z.object({ incident_id: z.string().min(1), hospital_id: z.string().min(1), eta_min: z.number().positive().optional(), now: z.number().optional() });
export const ChangeHospitalInput = z.object({ incident_id: z.string().min(1), hospital_id: z.string().min(1), reason: z.string().max(200).optional(), eta_min: z.number().positive().optional(), now: z.number().optional() });
export const SendRequestInput = z.object({
  case_id: z.string().min(1),
  type: z.enum(['blood', 'ct', 'ot', 'icu_bed', 'ventilator', 'specialist', 'custom']),
  detail: z.record(z.unknown()).default({}),
  priority: z.enum(['normal', 'urgent']).default('normal'),
  now: z.number().optional(),
});
export const AnswerRequestInput = z.object({
  request_id: z.string().min(1),
  answer: z.enum(['accepted', 'ready', 'cannot_do']),
  reason: z.string().max(200).optional(),
  now: z.number().optional(),
});
export const SetCaseStatusInput = z.object({ case_id: z.string().min(1), status: z.string(), now: z.number().optional() });
export const SetIncidentStatusInput = z.object({ incident_id: z.string().min(1), status: z.string(), role: z.string().optional(), now: z.number().optional() });
export const StampIncidentInput = z.object({ incident_id: z.string().min(1), key: z.string().min(1), now: z.number().optional() });
export const SubmitTriageInput = z.object({
  incident_id: z.string().min(1),
  triage: z.record(z.unknown()),
  severity: z.enum(['low', 'moderate', 'critical']).optional(),
  shock_index: z.number().nullable().optional(),
  required_specialties: z.array(z.string()).optional(),
  units_required: z.number().int().min(1).max(5).optional(),
  now: z.number().optional(),
});
export const SaveMistInput = z.object({ incident_id: z.string().min(1), mist: z.record(z.unknown()), now: z.number().optional() });
export const VerifyPatientInput = z.object({ case_id: z.string().min(1), identity_status: z.enum(['verified', 'unknown']), now: z.number().optional() });
export const AddNoteInput = z.object({ case_id: z.string().min(1), text: z.string().min(1).max(500), author_id: z.string().optional(), now: z.number().optional() });
export const AddDocumentInput = z.object({ case_id: z.string().min(1), kind: z.string().min(1), filename: z.string().min(1), uploaded_by: z.string().optional(), now: z.number().optional() });
export const UpsertAccidentRecordInput = z.object({
  case_id: z.string().min(1),
  fields: z.object({
    mechanism: z.string().nullable().optional(), injuries: z.string().nullable().optional(),
    brought_by: z.string().nullable().optional(), police_informed: z.boolean().nullable().optional(),
    notes: z.string().nullable().optional(), witnesses: z.array(z.record(z.unknown())).optional(),
  }).optional(),
  addendum: z.string().max(500).optional(),
  actor: z.string().optional(),
  now: z.number().optional(),
});
export const LockAccidentRecordInput = z.object({ case_id: z.string().min(1), now: z.number().optional() });
export const EnsurePacketsInput = z.object({ incident_id: z.string().min(1), hospital_id: z.string().min(1), schemes: z.array(z.string().min(1)) });
export const SetPacketStatusInput = z.object({ packet_id: z.string().min(1), status: z.enum(['draft', 'ready', 'submitted']), now: z.number().optional() });
export const AssignAmbulanceInput = z.object({ incident_id: z.string().min(1), ambulance_id: z.string().min(1), role: z.string().optional(), now: z.number().optional() });
export const SetUnitStatusInput = z.object({ ambulance_id: z.string().min(1), status: z.enum(['idle', 'offline', 'assigned', 'on_scene', 'en_route']), now: z.number().optional() });
export const MoveUnitInput = z.object({ ambulance_id: z.string().min(1), lat: z.number(), lng: z.number() });
export const AddUnitInput = z.object({ unit_code: z.string().optional(), type: z.enum(['ALS', 'BLS']).optional(), driver_name: z.string().optional(), lat: z.number().optional(), lng: z.number().optional(), now: z.number().optional() });
export const VerifyIncidentInput = z.object({
  incident_id: z.string().min(1),
  action: z.enum(['confirm', 'reject', 'merge', 'dispatch_unverified']),
  reason: z.string().max(300).optional(),
  merge_into: z.string().optional(),
  method: z.enum(['call_confirmed', 'photo_only', 'operator_call']).optional(),
  actor: z.string().max(120).optional(),
  now: z.number().optional(),
});
export const CreatePhoneIncidentInput = z.object({
  caller_phone: z.string().min(3).max(32),
  lat: z.number(), lng: z.number(),
  note: z.string().max(500).optional(),
  severity: z.enum(['low', 'moderate', 'critical']).optional(),
  actor: z.string().max(120).optional(),
  now: z.number().optional(),
});
export const SubmitCareReportInput = z.object({
  incident_id: z.string().min(1),
  assessed_by: z.string().max(120).optional(),
  data: z.record(z.unknown()),
  now: z.number().optional(),
});
export const CreateHazardZoneInput = z.object({
  type: z.enum(['festival', 'procession', 'heavy_traffic', 'road_work', 'closure', 'accident_blockage', 'other']).default('other'),
  lat: z.number(), lng: z.number(),
  radius_m: z.number().min(10).max(5000).optional(),
  severity: z.enum(['advisory', 'slow', 'blocked']).default('advisory'),
  note: z.string().max(200).optional(),
  duration_min: z.number().min(5).max(10080).optional(),
  source: z.enum(['control', 'citizen', 'driver']).default('control'),
  status: z.enum(['active', 'pending']).optional(),
  promoted_from: z.string().optional(),
  actor: z.string().max(120).optional(),
  now: z.number().optional(),
});
export const UpdateHazardZoneInput = z.object({
  zone_id: z.string().min(1),
  patch: z.object({
    type: z.enum(['festival', 'procession', 'heavy_traffic', 'road_work', 'closure', 'accident_blockage', 'other']).optional(),
    severity: z.enum(['advisory', 'slow', 'blocked']).optional(),
    note: z.string().max(200).optional(),
    radius_m: z.number().min(10).max(5000).optional(),
    ends_at: z.string().optional(),
  }),
  actor: z.string().max(120).optional(),
  now: z.number().optional(),
});
export const SetHazardZoneStatusInput = z.object({
  zone_id: z.string().min(1),
  status: z.enum(['active', 'expired', 'rejected']),
  actor: z.string().max(120).optional(),
  now: z.number().optional(),
});
export const CreateReportInput = z.object({ user_id: z.string().nullable().optional(), category: z.string().min(1), description: z.string().max(300).optional(), lat: z.number().nullable().optional(), lng: z.number().nullable().optional(), photo_url: z.string().nullable().optional(), now: z.number().optional() });
export const SetReportStatusInput = z.object({ report_id: z.string().min(1), status: z.enum(['new', 'reviewed', 'resolved']), now: z.number().optional() });
export const LogNotificationInput = z.object({
  incident_id: z.string().nullable().optional(), recipient_type: z.enum(['relative', 'ambulance', 'hospital', 'control', 'citizen', '112']),
  recipient: z.string().min(1), channel: z.enum(['sms', 'push', 'call', 'inapp']), status: z.enum(['sent', 'mock', 'queued', 'delivered', 'failed']).default('mock'),
});
export const HospitalHeartbeatInput = z.object({ hospital_id: z.string().min(1), now: z.number().optional() });
export const UpdateReadinessInput = z.object({
  hospital_id: z.string().min(1),
  patch: z.object({
    ct_ready: z.boolean().optional(),
    ot_ready: z.boolean().optional(),
    blood_ready: z.boolean().optional(),
    pm_rahat_active: z.boolean().optional(),
    icu_beds: z.number().int().min(0).max(500).optional(),
    ventilators: z.number().int().min(0).max(500).optional(),
  }),
  actor: z.string().optional(),
  now: z.number().optional(),
});
export const SetDoctorCountInput = z.object({
  hospital_id: z.string().min(1),
  specialty: z.string().min(1),
  available_count: z.number().int().min(0).max(100),
  actor: z.string().optional(),
  now: z.number().optional(),
});

export type RoutingInvalidated = { incident_id: string; hospital_id: string; reason: string; request_id?: string; source?: 'request' | 'readiness' };

// ---------- read helpers ----------
export function listCases(hospitalId?: string): PatientCase[] {
  const all = getDb<PatientCase[]>('cases');
  return hospitalId ? all.filter(c => c.hospital_id === hospitalId) : all;
}
export function listRequests(caseId?: string): HospitalRequest[] {
  const all = getDb<HospitalRequest[]>('requests');
  return caseId ? all.filter(r => r.case_id === caseId) : all;
}
export function listNotes(caseId: string): CaseNote[] {
  return getDb<CaseNote[]>('notes').filter(n => n.case_id === caseId);
}
export function listDocuments(caseId: string): CaseDocument[] {
  return getDb<CaseDocument[]>('documents').filter(d => d.case_id === caseId);
}
export function listPackets(incidentId?: string, hospitalId?: string): MockPacket[] {
  const all = getDb<MockPacket[]>('packets');
  return all.filter(p => (!incidentId || p.incident_id === incidentId) && (!hospitalId || p.hospital_id === hospitalId || p.hospital_id == null));
}
export function listAudits(incidentId?: string) {
  const all = getDb<{ id: string; incident_id: string | null; role: string; action: string; created_at: string }[]>('audits');
  return incidentId ? all.filter(a => a.incident_id === incidentId) : all;
}
export function listNotifications(incidentId?: string): AppNotification[] {
  const all = getDb<AppNotification[]>('notifications');
  return incidentId ? all.filter(n => n.incident_id === incidentId) : all;
}
export function getAccidentRecord(caseId: string): AccidentRecord | null {
  return getDb<AccidentRecord[]>('accident_records').find(r => r.case_id === caseId) ?? null;
}

// ---------- ambulance broadcast ----------
function nextWave(incidentId: string, now = Date.now()): Incident | null {
  const inc = getDb<Incident[]>('incidents').find(i => i.id === incidentId);
  if (!inc) return null;
  if (inc.status !== 'Reported') return inc;
  const b = inc.broadcast;
  if (b?.offers?.some(o => new Date(o.expires_at).getTime() > now)) return inc; // still waiting on a wave
  const ambulances = getDb<Ambulance[]>('ambulances');
  const excluded = new Set<string>([
    ...(b?.offers ?? []).map(o => o.ambulance_id),
    ...(b?.declined ?? []).map(d => d.ambulance_id),
    ...(b?.expired ?? []),
    ...(inc.assigned_ambulance_ids ?? []),
  ]);
  const available = ambulances.filter(a => a.status === 'idle' && !excluded.has(a.id));
  const wave = (b?.wave ?? 0) + 1;
  if (!available.length || wave > 4) {
    logEvent('broadcast_exhausted', { incident_id: incidentId, wave: b?.wave ?? 0 });
    return inc;
  }
  const inRange = available.filter(a => haversineKm(inc.lat, inc.lng, a.lat, a.lng) <= ROUTING.offerRadiusKm);
  const pool = inRange.length ? inRange : available;
  const picked = [...pool]
    .sort((x, y) => haversineKm(inc.lat, inc.lng, x.lat, x.lng) - haversineKm(inc.lat, inc.lng, y.lat, y.lng))
    .slice(0, ROUTING.offerWaveSize);
  const expires = now + ROUTING.offerWindowSec * 1000;
  const offers: BroadcastOffer[] = picked.map(a => ({ ambulance_id: a.id, offered_at: iso(now), expires_at: iso(expires), wave }));
  const next = mutateDb<Incident[]>('incidents', list => list.map(i => i.id === incidentId ? {
    ...i,
    broadcast: { wave, offers, declined: b?.declined ?? [], expired: b?.expired ?? [] },
    updated_at: iso(now),
  } : i)).find(i => i.id === incidentId)!;
  for (const a of picked) {
    notify({ incident_id: incidentId, recipient_type: 'ambulance', recipient: `${a.unit_code} driver${a.driver_name ? ` (${a.driver_name})` : ''}`, channel: 'push', status: 'sent' });
  }
  audit(incidentId, 'control', `Wave ${wave}: offered to ${picked.map(a => a.unit_code).join(', ')}`, now);
  logEvent('broadcast_sent', { incident_id: incidentId, wave, offers: picked.map(a => a.id), expires_at: iso(expires) });
  return next;
}

// ---------- incidents ----------
function createIncident(input: z.input<typeof CreateIncidentInput>): Incident {
  const p = CreateIncidentInput.parse(input);
  const incidents = getDb<Incident[]>('incidents');
  if (p.client_id) {
    const existing = incidents.find(i => i.client_id === p.client_id);
    if (existing) return existing; // idempotent retry
  }
  const now = Date.now();
  const id = rid('inc');
  const snapshot = p.patient_snapshot ?? {};
  const required = p.required_specialties ?? (p.severity === 'critical' ? ['Trauma Surgeon', 'Emergency Physician'] : ['Emergency Physician']);
  const isBystander = p.source === 'bystander_report';
  const isPhone = p.source === 'phone_call';
  // Golden Hour starts at report time; for C3/C4 that is the moment the report/call arrived.
  const timestamps: Record<string, string> = { crash: iso(now), report_received: iso(now) };
  // Duplicate check for pending-verification reports: open incidents within 150 m and 3 min.
  let duplicateOf: string | null = null;
  if (isBystander) {
    duplicateOf = incidents.find(o =>
      o.id !== id &&
      ['Pending verification', 'Reported', 'Dispatched', 'On Scene', 'En Route'].includes(o.status) &&
      haversineKm(p.lat, p.lng, o.lat, o.lng) * 1000 <= 150 &&
      Math.abs(Date.parse(o.created_at) - now) <= 180000,
    )?.id ?? null;
  }
  const inc: Incident = {
    id, client_id: p.client_id, user_id: p.user_id ?? null,
    lat: p.lat, lng: p.lng, accuracy: p.accuracy,
    source: p.source,
    status: isBystander ? 'Pending verification' : 'Reported',
    severity: p.severity,
    reporter_name: p.reporter_name ?? null, reporter_phone: p.reporter_phone ?? null,
    reporter_key: p.reporter_key ?? null, report_note: p.report_note ?? null, photo_url: p.photo_url ?? null,
    ...(isBystander ? { verification: { status: 'pending' as const, waiting_since: iso(now), duplicate_of: duplicateOf } } : {}),
    ...(isPhone ? { verification: { status: 'confirmed' as const, waiting_since: iso(now), verified_at: iso(now), verified_by: p.actor ?? 'control', method: 'operator_call' as const } } : {}),
    merged_into: null, merged_from: [], required_resources: [],
    units_required: p.units_required, victims_count: p.victims_count ?? 1,
    triage: {}, shock_index: null, mist: {},
    assigned_ambulance_ids: [], assigned_hospital_id: null,
    required_specialties: required,
    timestamps,
    patient_snapshot: snapshot, crash_telemetry: p.crash_telemetry,
    created_at: iso(now), updated_at: iso(now),
  };
  mutateDb<Incident[]>('incidents', list => [...list, inc]);
  audit(id, isPhone ? 'control' : 'citizen', isPhone ? 'Phone call incident logged — operator verified' : isBystander ? 'report_received' : p.source === 'auto_crash' ? 'Crash detected — SOS escalated' : 'Manual SOS triggered', now);
  notify({ incident_id: id, recipient_type: '112', recipient: '112 Emergency Control', channel: 'call', status: 'mock' });
  if (isBystander) notify({ incident_id: id, recipient_type: 'control', recipient: 'Control Room — verification queue', channel: 'inapp', status: 'sent' });
  const rels = Array.isArray((snapshot as { relatives?: unknown }).relatives) ? ((snapshot as { relatives: unknown[] }).relatives) : [];
  for (const raw of rels) {
    const r = raw as { name?: string; relation?: string; phone?: string; notify?: boolean };
    if (r && r.notify !== false && r.phone) {
      notify({ incident_id: id, recipient_type: 'relative', recipient: `${r.name ?? 'Relative'}${r.relation ? ` (${r.relation})` : ''} · ${r.phone}`, channel: 'sms', status: 'mock' });
    }
  }
  logEvent('incident_created', { incident_id: id, source: p.source, severity: p.severity, lat: p.lat, lng: p.lng, duplicate_of: duplicateOf });
  if (isBystander) return inc; // C3: not broadcast until control confirms
  return nextWave(id, now) ?? inc;
}

const IncidentTransitions: Record<IncidentStatus, IncidentStatus[]> = {
  'Pending verification': ['Reported', 'Rejected'],
  Reported: ['Dispatched', 'Closed'],
  Rejected: [],
  Dispatched: ['On Scene', 'Closed'],
  'On Scene': ['En Route', 'Closed'],
  'En Route': ['Admitted', 'Closed'],
  Admitted: ['Closed'],
  Closed: [],
};
const INCIDENT_STAMP: Partial<Record<IncidentStatus, string>> = {
  Dispatched: 'dispatch', 'On Scene': 'on_scene', 'En Route': 'pickup', Admitted: 'admitted', Closed: 'closed',
};
const AMB_STATUS_FOR: Partial<Record<IncidentStatus, Ambulance['status']>> = {
  Dispatched: 'assigned', 'On Scene': 'on_scene', 'En Route': 'en_route', Admitted: 'idle', Closed: 'idle',
};

function setIncidentStatus(input: z.input<typeof SetIncidentStatusInput>): Incident {
  const p = SetIncidentStatusInput.parse(input);
  const now = p.now ?? Date.now();
  const cur = getDb<Incident[]>('incidents').find(i => i.id === p.incident_id);
  if (!cur) throw new Error('Incident not found');
  const next = p.status as IncidentStatus;
  if (!(next in IncidentTransitions)) throw new Error(`Unknown incident status: ${p.status}`);
  if (cur.status === next) return cur;
  if (!IncidentTransitions[cur.status].includes(next)) throw new Error(`Invalid status transition: ${cur.status} → ${next}`);
  const stampKey = INCIDENT_STAMP[next];
  const timestamps = { ...cur.timestamps };
  if (stampKey && !timestamps[stampKey]) timestamps[stampKey] = iso(now);
  const updated = mutateDb<Incident[]>('incidents', list => list.map(i => i.id === cur.id ? {
    ...i, status: next, timestamps, updated_at: iso(now),
  } : i)).find(i => i.id === cur.id)!;
  const ambStatus = AMB_STATUS_FOR[next];
  if (ambStatus && cur.assigned_ambulance_ids.length) {
    mutateDb<Ambulance[]>('ambulances', list => list.map(a => (
      cur.assigned_ambulance_ids.includes(a.id) && a.status !== 'offline' ? { ...a, status: ambStatus } : a
    )));
  }
  audit(cur.id, p.role ?? (next === 'Closed' ? 'control' : 'ambulance'), next === 'Closed' ? 'Incident closed' : `Status → ${next}`, now);
  logEvent('incident_status', { incident_id: cur.id, from: cur.status, to: next, by: p.role ?? 'ambulance' });
  return updated;
}

function stampIncident(input: z.input<typeof StampIncidentInput>): Incident {
  const p = StampIncidentInput.parse(input);
  const now = p.now ?? Date.now();
  const cur = getDb<Incident[]>('incidents').find(i => i.id === p.incident_id);
  if (!cur) throw new Error('Incident not found');
  if (cur.timestamps[p.key]) return cur; // idempotent
  const updated = mutateDb<Incident[]>('incidents', list => list.map(i => i.id === cur.id ? {
    ...i, timestamps: { ...i.timestamps, [p.key]: iso(now) }, updated_at: iso(now),
  } : i)).find(i => i.id === cur.id)!;
  audit(cur.id, 'ambulance', `Stamped ${p.key}`, now);
  logEvent('incident_stamped', { incident_id: cur.id, key: p.key });
  return updated;
}

function submitTriage(input: z.input<typeof SubmitTriageInput>): Incident {
  const p = SubmitTriageInput.parse(input);
  const now = p.now ?? Date.now();
  const cur = getDb<Incident[]>('incidents').find(i => i.id === p.incident_id);
  if (!cur) throw new Error('Incident not found');
  const updated = mutateDb<Incident[]>('incidents', list => list.map(i => i.id === cur.id ? {
    ...i,
    triage: p.triage,
    shock_index: p.shock_index !== undefined ? p.shock_index : i.shock_index,
    severity: p.severity ?? i.severity,
    required_specialties: p.required_specialties ?? i.required_specialties,
    units_required: p.units_required ?? i.units_required,
    timestamps: { ...i.timestamps, triage: iso(now) },
    updated_at: iso(now),
  } : i)).find(i => i.id === cur.id)!;
  audit(cur.id, 'ambulance', `Triage recorded — ${updated.severity}${p.shock_index != null ? `, SI ${p.shock_index}` : ''}`, now);
  logEvent('triage_recorded', { incident_id: cur.id, severity: updated.severity, shock_index: updated.shock_index, required_specialties: updated.required_specialties });
  return updated;
}

function saveMist(input: z.input<typeof SaveMistInput>): Incident {
  const p = SaveMistInput.parse(input);
  const now = p.now ?? Date.now();
  const cur = getDb<Incident[]>('incidents').find(i => i.id === p.incident_id);
  if (!cur) throw new Error('Incident not found');
  const updated = mutateDb<Incident[]>('incidents', list => list.map(i => i.id === cur.id ? {
    ...i, mist: p.mist, timestamps: { ...i.timestamps, mist: iso(now) }, updated_at: iso(now),
  } : i)).find(i => i.id === cur.id)!;
  audit(cur.id, 'ambulance', 'MIST handoff saved', now);
  logEvent('mist_saved', { incident_id: cur.id });
  return updated;
}

// ---------- C3 verification queue (control is the verifier) ----------
function verifyIncident(input: z.input<typeof VerifyIncidentInput>): Incident {
  const p = VerifyIncidentInput.parse(input);
  const now = p.now ?? Date.now();
  const cur = getDb<Incident[]>('incidents').find(i => i.id === p.incident_id);
  if (!cur) throw new Error('Incident not found');
  if (cur.status !== 'Pending verification') throw new Error(`Incident is ${cur.status}, not pending verification`);
  const actor = p.actor ?? 'control';
  const ver = cur.verification ?? { status: 'pending' as const, waiting_since: cur.created_at };

  const finish = (status: IncidentStatus, verification: Incident['verification'], action: string, extra?: Partial<Incident>) => {
    const updated = mutateDb<Incident[]>('incidents', list => list.map(i => i.id !== cur.id ? i : {
      ...i, status, verification, updated_at: iso(now),
      timestamps: { ...i.timestamps, ...(status === 'Reported' ? { reported: i.timestamps.reported ?? iso(now) } : {}) },
      ...extra,
    })).find(i => i.id === cur.id)!;
    audit(cur.id, 'control', action, now);
    logEvent('incident_verified', { incident_id: cur.id, action: p.action, by: actor, verification });
    return updated;
  };
  const notifyReporter = (text: string) => {
    if (cur.reporter_phone || cur.reporter_key) {
      notify({ incident_id: cur.id, recipient_type: 'citizen', recipient: cur.reporter_name ?? cur.reporter_phone ?? 'Bystander reporter', channel: 'inapp', status: 'sent' });
      void text;
    }
  };

  if (p.action === 'confirm') {
    const method = p.method ?? 'call_confirmed';
    const updated = finish('Reported', {
      ...ver, status: 'confirmed', verified_at: iso(now), verified_by: actor, method,
    }, `verified_at — ${method} by ${actor}`);
    const dispatched = nextWave(cur.id, now);
    notifyReporter('Your report was verified — help is on the way.');
    return dispatched ?? updated;
  }

  if (p.action === 'reject') {
    const reason = p.reason?.trim() || 'Rejected by control';
    const updated = finish('Rejected', {
      ...ver, status: 'rejected', verified_at: iso(now), verified_by: actor, reject_reason: reason,
    }, `Report rejected — ${reason}`);
    notifyReporter('Your accident report could not be verified.');
    return updated;
  }

  if (p.action === 'dispatch_unverified') {
    const reason = p.reason?.trim();
    if (!reason) throw new Error('Dispatch unverified requires a reason');
    const updated = finish('Reported', {
      ...ver, status: 'dispatched_unverified', verified_at: iso(now), verified_by: actor,
      method: 'unverified_dispatch', call_unanswered: true,
    }, `Dispatch unverified (call unanswered) — ${reason} — flagged`);
    const dispatched = nextWave(cur.id, now);
    notifyReporter('An ambulance has been dispatched to the reported location.');
    return dispatched ?? updated;
  }

  // merge
  const targetId = p.merge_into?.trim();
  if (!targetId) throw new Error('merge requires merge_into incident id');
  const target = getDb<Incident[]>('incidents').find(i => i.id === targetId);
  if (!target) throw new Error('Merge target incident not found');
  if (['Rejected', 'Closed'].includes(target.status)) throw new Error('Merge target is closed');
  const updated = finish('Rejected', {
    ...ver, status: 'rejected', verified_at: iso(now), verified_by: actor, reject_reason: `Merged into ${target.id}`,
  }, `Merged into ${target.id}`, { merged_into: target.id });
  mutateDb<Incident[]>('incidents', list => list.map(i => i.id === target.id ? {
    ...i,
    merged_from: [...(i.merged_from ?? []), cur.id],
    report_note: i.report_note ?? cur.report_note ?? null,
    photo_url: i.photo_url ?? cur.photo_url ?? null,
    updated_at: iso(now),
  } : i));
  audit(target.id, 'control', `Merged report ${cur.id} (earliest timestamps kept)`, now);
  notifyReporter('Your report was merged with an existing incident — help is already on the way.');
  return updated;
}

// ---------- C4 phone-call incident (operator is the verifier) ----------
function createPhoneIncident(input: z.input<typeof CreatePhoneIncidentInput>): Incident {
  const p = CreatePhoneIncidentInput.parse(input);
  return createIncident({
    lat: p.lat, lng: p.lng, source: 'phone_call',
    severity: p.severity ?? 'moderate',
    reporter_phone: p.caller_phone, reporter_key: `phone:${p.caller_phone}`,
    reporter_name: 'Phone caller', report_note: p.note ?? null,
    actor: p.actor,
    patient_snapshot: {},
    crash_telemetry: { channel: 'phone_call' },
    client_id: `phone-${p.caller_phone}-${p.lat.toFixed(4)}-${p.lng.toFixed(4)}-${p.now ?? Date.now()}`,
  });
}

// ---------- unified patient care report ----------
export function getCareReport(incidentId: string): PatientCareReport | null {
  return getDb<PatientCareReport[]>('care_reports').find(r => r.incident_id === incidentId) ?? null;
}

function submitCareReport(input: z.input<typeof SubmitCareReportInput>): PatientCareReport {
  const p = SubmitCareReportInput.parse(input);
  const now = p.now ?? Date.now();
  const inc = getDb<Incident[]>('incidents').find(i => i.id === p.incident_id);
  if (!inc) throw new Error('Incident not found');
  if (['Closed', 'Rejected'].includes(inc.status)) throw new Error(`Incident is ${inc.status}`);
  const list = getDb<PatientCareReport[]>('care_reports');
  const cur = list.find(r => r.incident_id === inc.id);
  // Versions are cumulative snapshots: a later submission only needs to carry the changed fields.
  const prevData = cur?.versions[cur.versions.length - 1]?.data ?? {};
  const data = { ...prevData, ...(p.data as unknown as CareReportData) };
  const version = (cur?.versions.length ?? 0) + 1;
  const by = p.assessed_by?.trim() || 'crew';
  const report: PatientCareReport = cur
    ? { ...cur, versions: [...cur.versions, { version, at: iso(now), by, data }], updated_at: iso(now) }
    : { incident_id: inc.id, versions: [{ version: 1, at: iso(now), by, data }], created_at: iso(now), updated_at: iso(now) };
  mutateDb<PatientCareReport[]>('care_reports', l => cur ? l.map(r => r.incident_id === inc.id ? report : r) : [...l, report]);

  // Mirror vitals into the incident triage so hospital views and routing keep working.
  const hr = typeof data.hr === 'number' ? data.hr : null;
  const sbp = typeof data.sbp === 'number' ? data.sbp : null;
  const shock_index = hr != null && sbp ? Math.round((hr / sbp) * 100) / 100 : inc.shock_index;
  const injuries = Array.isArray(data.injuries) ? data.injuries.filter(x => typeof x === 'string') : [];
  const treatment = Array.isArray(data.treatment) ? data.treatment.filter(x => typeof x === 'string') : [];
  const requiredResources = Array.isArray(data.required_resources) ? data.required_resources.filter(x => typeof x === 'string') : undefined;
  mutateDb<Incident[]>('incidents', l => l.map(i => i.id !== inc.id ? i : {
    ...i,
    triage: {
      ...i.triage,
      ...(data.avpu ? { avpu: data.avpu } : {}),
      ...(data.airway ? { airway: data.airway } : {}),
      ...(data.bleeding ? { bleeding: data.bleeding } : {}),
      ...(hr != null ? { hr } : {}),
      ...(sbp != null ? { sbp } : {}),
      ...(data.spo2 != null ? { spo2: data.spo2 } : {}),
      ...(data.patient_name ? { patient_name: data.patient_name } : {}),
    },
    shock_index,
    mist: {
      ...i.mist,
      ...(data.mechanism ? { mechanism: data.mechanism } : {}),
      ...(injuries.length ? { injuries } : {}),
      ...(treatment.length ? { treatment } : {}),
      signs: { hr, sbp, spo2: data.spo2 ?? null, avpu: data.avpu ?? null, si: shock_index },
    },
    ...(requiredResources ? { required_resources: requiredResources } : {}),
    timestamps: { ...i.timestamps, care_report: iso(now), triage: i.timestamps.triage ?? iso(now) },
    updated_at: iso(now),
  }));
  audit(inc.id, 'ambulance', `Patient care report v${version} sent${version > 1 ? ' (update)' : ''} — assessed by ${by}`, now);
  logEvent('care_report_sent', { incident_id: inc.id, version, by });
  // The hospital receives it instantly.
  const cs = getDb<PatientCase[]>('cases').find(c => c.incident_id === inc.id);
  if (cs) {
    const hosp = getDb<Hospital[]>('hospitals').find(h => h.id === cs.hospital_id);
    notify({ incident_id: inc.id, recipient_type: 'hospital', recipient: `${hosp?.name ?? 'Hospital'} ER`, channel: 'push', status: 'sent' });
    logEvent('care_report_delivered', { incident_id: inc.id, case_id: cs.id, version });
  }
  return report;
}

// ---------- hazard zones (replace road closures) ----------
const ZONE_LABEL: Record<HazardZone['type'], string> = {
  festival: 'Festival', procession: 'Procession', heavy_traffic: 'Heavy traffic', road_work: 'Road work',
  closure: 'Closure', accident_blockage: 'Accident blockage', other: 'Other',
};

function zoneChanged(zone: HazardZone, action: string, now: number) {
  audit(null, zone.source === 'driver' ? 'ambulance' : 'control', action, now);
  // Any zone change invalidates cached routing: ambulance + control recompute TDC every tick.
  logEvent('hazard_zone_changed', { zone_id: zone.id, action });
}

function createHazardZone(input: z.input<typeof CreateHazardZoneInput>): HazardZone {
  const p = CreateHazardZoneInput.parse(input);
  const now = p.now ?? Date.now();
  const z: HazardZone = {
    id: rid('hz'), type: p.type, lat: p.lat, lng: p.lng, radius_m: p.radius_m ?? 150,
    severity: p.severity, note: p.note?.trim() || ZONE_LABEL[p.type],
    starts_at: iso(now), ends_at: iso(now + (p.duration_min ?? 120) * 60000),
    source: p.source, status: p.status ?? (p.source === 'driver' || p.source === 'citizen' ? 'pending' : 'active'),
    created_by: p.actor ?? p.source, created_at: iso(now),
    promoted_from: p.promoted_from ?? null,
  };
  mutateDb<HazardZone[]>('zones', list => [...list, z]);
  zoneChanged(z, `Hazard zone ${ZONE_LABEL[z.type].toLowerCase()} (${z.severity}) ${z.status === 'pending' ? 'flagged — pending approval' : 'created'}`, now);
  return z;
}

function updateHazardZone(input: z.input<typeof UpdateHazardZoneInput>): HazardZone {
  const p = UpdateHazardZoneInput.parse(input);
  const now = p.now ?? Date.now();
  const cur = getDb<HazardZone[]>('zones').find(z => z.id === p.zone_id);
  if (!cur) throw new Error('Hazard zone not found');
  if (cur.status === 'expired' || cur.status === 'rejected') throw new Error(`Zone is ${cur.status}`);
  const updated: HazardZone = { ...cur, ...Object.fromEntries(Object.entries(p.patch).filter(([, v]) => v !== undefined)) } as HazardZone;
  mutateDb<HazardZone[]>('zones', list => list.map(z => z.id === cur.id ? updated : z));
  zoneChanged(updated, `Hazard zone updated`, now);
  return updated;
}

function setHazardZoneStatus(input: z.input<typeof SetHazardZoneStatusInput>): HazardZone {
  const p = SetHazardZoneStatusInput.parse(input);
  const now = p.now ?? Date.now();
  const cur = getDb<HazardZone[]>('zones').find(z => z.id === p.zone_id);
  if (!cur) throw new Error('Hazard zone not found');
  if (cur.status === p.status) return cur;
  const updated: HazardZone = { ...cur, status: p.status };
  mutateDb<HazardZone[]>('zones', list => list.map(z => z.id === cur.id ? updated : z));
  zoneChanged(updated, `Hazard zone ${p.status}`, now);
  return updated;
}

/** P1: one-tap "Flag hazard here" from the ambulance — creates a pending zone for control approval. */
function flagHazardHere(input: { ambulance_id: string; lat?: number; lng?: number; type?: HazardZone['type']; severity?: HazardZone['severity']; note?: string; now?: number }): HazardZone {
  const now = input.now ?? Date.now();
  const amb = getDb<Ambulance[]>('ambulances').find(a => a.id === input.ambulance_id);
  if (!amb) throw new Error('Unit not found');
  const lat = input.lat ?? amb.lat;
  const lng = input.lng ?? amb.lng;
  const z = createHazardZone({
    type: input.type ?? 'other', lat, lng, radius_m: 150,
    severity: input.severity ?? 'advisory', note: input.note,
    duration_min: 120, source: 'driver', status: 'pending',
    actor: amb.unit_code, now,
  });
  notify({ incident_id: null, recipient_type: 'control', recipient: 'Control Room — hazard approval', channel: 'inapp', status: 'sent' });
  return z;
}

// ---------- ambulance offers ----------
function broadcastToUnits(input: z.input<typeof BroadcastInput>): Incident | null {
  const p = BroadcastInput.parse(input);
  return nextWave(p.incident_id, p.now ?? Date.now());
}

function acceptIncident(input: z.input<typeof AcceptIncidentInput>): { ok: true; incident: Incident } | { ok: false; error: string } {
  const p = AcceptIncidentInput.parse(input);
  const now = p.now ?? Date.now();
  const inc = getDb<Incident[]>('incidents').find(i => i.id === p.incident_id);
  if (!inc) return { ok: false, error: 'Incident not found' };
  const amb = getDb<Ambulance[]>('ambulances').find(a => a.id === p.ambulance_id);
  if (!amb) return { ok: false, error: 'Unit not found' };
  if (amb.status === 'offline') return { ok: false, error: 'Unit is offline' };
  if (inc.status !== 'Reported') {
    if (inc.assigned_ambulance_ids.includes(p.ambulance_id)) return { ok: true, incident: inc }; // idempotent
    return { ok: false, error: 'Offer no longer available' };
  }
  const offer = inc.broadcast?.offers.find(o => o.ambulance_id === p.ambulance_id);
  if (!offer) return { ok: false, error: 'No active offer for this unit' };
  if (new Date(offer.expires_at).getTime() <= now) return { ok: false, error: 'Offer expired' };
  const next = mutateDb<Incident[]>('incidents', list => list.map(i => i.id !== inc.id ? i : {
    ...i, status: 'Dispatched',
    assigned_ambulance_ids: [p.ambulance_id, ...i.assigned_ambulance_ids.filter(x => x !== p.ambulance_id)],
    broadcast: { wave: i.broadcast?.wave ?? 1, offers: [], declined: [], expired: [] },
    timestamps: { ...i.timestamps, dispatch: i.timestamps.dispatch ?? iso(now) },
    updated_at: iso(now),
  })).find(i => i.id === inc.id)!;
  mutateDb<Ambulance[]>('ambulances', list => list.map(a => a.id === p.ambulance_id ? { ...a, status: 'assigned' } : a));
  audit(inc.id, 'ambulance', `${amb.unit_code} accepted dispatch`, now);
  notify({ incident_id: inc.id, recipient_type: 'control', recipient: 'Control Room', channel: 'push', status: 'sent' });
  logEvent('offer_accepted', { incident_id: inc.id, ambulance_id: p.ambulance_id, unit_code: amb.unit_code });
  return { ok: true, incident: next };
}

function declineIncident(input: z.input<typeof DeclineIncidentInput>): Incident {
  const p = DeclineIncidentInput.parse(input);
  const now = p.now ?? Date.now();
  const inc = getDb<Incident[]>('incidents').find(i => i.id === p.incident_id);
  if (!inc) throw new Error('Incident not found');
  if (inc.status !== 'Reported' || !inc.broadcast) return inc;
  const amb = getDb<Ambulance[]>('ambulances').find(a => a.id === p.ambulance_id);
  const b = inc.broadcast;
  const reason = p.reason?.trim() || 'Declined';
  const next = mutateDb<Incident[]>('incidents', list => list.map(i => i.id !== inc.id ? i : {
    ...i,
    broadcast: {
      ...b,
      offers: b.offers.filter(o => o.ambulance_id !== p.ambulance_id),
      declined: [...(b.declined ?? []).filter(d => d.ambulance_id !== p.ambulance_id), { ambulance_id: p.ambulance_id, reason, at: iso(now) }],
    },
    updated_at: iso(now),
  })).find(i => i.id === inc.id)!;
  audit(inc.id, 'ambulance', `${amb?.unit_code ?? p.ambulance_id} declined — ${reason}`, now);
  logEvent('offer_declined', { incident_id: inc.id, ambulance_id: p.ambulance_id, reason });
  if (!next.broadcast?.offers.length) return nextWave(inc.id, now) ?? next;
  return next;
}

function expireOffers(input?: z.input<typeof ExpireOffersInput>): { expired: number; changed: Incident[] } {
  const now = ExpireOffersInput.parse(input ?? {})?.now ?? Date.now();
  const incidents = getDb<Incident[]>('incidents');
  let expired = 0;
  const changed: Incident[] = [];
  for (const inc of incidents) {
    if (inc.status !== 'Reported' || !inc.broadcast?.offers?.length) continue;
    const b = inc.broadcast;
    const gone = b.offers.filter(o => new Date(o.expires_at).getTime() <= now);
    if (!gone.length) continue;
    const stillActive = b.offers.filter(o => new Date(o.expires_at).getTime() > now);
    expired += gone.length;
    const nextB = { ...b, offers: stillActive, expired: [...(b.expired ?? []), ...gone.map(o => o.ambulance_id)] };
    mutateDb<Incident[]>('incidents', list => list.map(i => i.id === inc.id ? { ...i, broadcast: nextB, updated_at: iso(now) } : i));
    audit(inc.id, 'control', `Wave ${b.wave} expired — ${gone.length} unit${gone.length > 1 ? 's' : ''} did not respond`, now);
    logEvent('offers_expired', { incident_id: inc.id, wave: b.wave, ambulance_ids: gone.map(o => o.ambulance_id) });
    if (!stillActive.length) {
      const after = nextWave(inc.id, now);
      if (after) changed.push(after);
    } else {
      changed.push({ ...inc, broadcast: nextB });
    }
  }
  return { expired, changed };
}

// ---------- hospital selection + requests ----------
function selectHospital(input: z.input<typeof SelectHospitalInput>): PatientCase {
  const p = SelectHospitalInput.parse(input);
  const now = p.now ?? Date.now();
  const inc = getDb<Incident[]>('incidents').find(i => i.id === p.incident_id);
  if (!inc) throw new Error('Incident not found');
  const hosp = getDb<Hospital[]>('hospitals').find(h => h.id === p.hospital_id);
  if (!hosp) throw new Error('Hospital not found');
  const existing = getDb<PatientCase[]>('cases').find(c => c.incident_id === inc.id);
  if (existing) {
    if (existing.hospital_id === p.hospital_id) return existing; // idempotent
    throw new Error('Another hospital is already selected for this incident');
  }
  const snapshot = inc.patient_snapshot as { full_name?: string };
  const named = typeof snapshot.full_name === 'string' && snapshot.full_name.trim().length > 0;
  const etaMin = p.eta_min ?? 12;
  const c: PatientCase = {
    id: rid('case'), incident_id: inc.id, hospital_id: hosp.id, status: 'incoming',
    eta_at: iso(now + etaMin * 60000), arrived_at: null, admitted_at: null,
    identity_status: named ? 'verified' : 'unknown', version: 1,
  };
  mutateDb<PatientCase[]>('cases', list => [...list, c]);
  mutateDb<Incident[]>('incidents', list => list.map(i => i.id === inc.id ? {
    ...i, assigned_hospital_id: hosp.id, timestamps: { ...i.timestamps, hospital_selected: iso(now) }, updated_at: iso(now),
  } : i));
  audit(inc.id, 'ambulance', `Hospital selected: ${hosp.name}`, now);
  notify({ incident_id: inc.id, recipient_type: 'hospital', recipient: `${hosp.name} ER`, channel: 'push', status: 'sent' });
  logEvent('case_created', { case_id: c.id, incident_id: inc.id, hospital_id: hosp.id });
  return c;
}

/** Re-route an existing (or not yet created) case to a different hospital. Idempotent. */
function changeHospital(input: z.input<typeof ChangeHospitalInput>): PatientCase {
  const p = ChangeHospitalInput.parse(input);
  const now = p.now ?? Date.now();
  const inc = getDb<Incident[]>('incidents').find(i => i.id === p.incident_id);
  if (!inc) throw new Error('Incident not found');
  const hospitals = getDb<Hospital[]>('hospitals');
  const hosp = hospitals.find(h => h.id === p.hospital_id);
  if (!hosp) throw new Error('Hospital not found');
  const existing = getDb<PatientCase[]>('cases').find(c => c.incident_id === inc.id);
  if (existing && existing.hospital_id === p.hospital_id) return existing; // idempotent
  const etaMin = p.eta_min ?? 12;
  let updated: PatientCase;
  if (existing) {
    updated = { ...existing, hospital_id: hosp.id, eta_at: iso(now + etaMin * 60000), version: existing.version + 1 };
    mutateDb<PatientCase[]>('cases', list => list.map(c => c.id === existing.id ? updated : c));
  } else {
    const snapshot = inc.patient_snapshot as { full_name?: string };
    const named = typeof snapshot.full_name === 'string' && snapshot.full_name.trim().length > 0;
    updated = {
      id: rid('case'), incident_id: inc.id, hospital_id: hosp.id, status: 'incoming',
      eta_at: iso(now + etaMin * 60000), arrived_at: null, admitted_at: null,
      identity_status: named ? 'verified' : 'unknown', version: 1,
    };
    mutateDb<PatientCase[]>('cases', list => [...list, updated]);
  }
  const prevHosp = inc.assigned_hospital_id ? hospitals.find(h => h.id === inc.assigned_hospital_id) : undefined;
  mutateDb<Incident[]>('incidents', list => list.map(i => i.id === inc.id ? {
    ...i, assigned_hospital_id: hosp.id,
    timestamps: {
      ...i.timestamps,
      hospital_selected: i.timestamps.hospital_selected ?? iso(now),
      ...(prevHosp ? { hospital_changed: iso(now) } : {}),
    },
    updated_at: iso(now),
  } : i));
  const reason = p.reason?.trim();
  audit(inc.id, 'ambulance', `Hospital changed${prevHosp ? ` from ${prevHosp.name}` : ''} to ${hosp.name}${reason ? ` — ${reason}` : ''}`, now);
  notify({ incident_id: inc.id, recipient_type: 'hospital', recipient: `${hosp.name} ER`, channel: 'push', status: 'sent' });
  logEvent('hospital_changed', { incident_id: inc.id, case_id: updated.id, from_hospital_id: prevHosp?.id ?? null, to_hospital_id: hosp.id, reason: reason ?? null });
  return updated;
}

// ---------- hospital live readiness ----------
/** 60 s liveness ping from the hospital portal. Freshness (Online / Offline after 5 min) is always computed on read. */
function hospitalHeartbeat(input: z.input<typeof HospitalHeartbeatInput>): Hospital {
  const p = HospitalHeartbeatInput.parse(input);
  const now = p.now ?? Date.now();
  const cur = getDb<Hospital[]>('hospitals').find(h => h.id === p.hospital_id);
  if (!cur) throw new Error('Hospital not found');
  return mutateDb<Hospital[]>('hospitals', list => list.map(h => h.id === cur.id ? { ...h, last_heartbeat: iso(now) } : h)).find(h => h.id === cur.id)!;
}

const READINESS_LABEL: Record<string, string> = {
  ct_ready: 'CT', ot_ready: 'OT', blood_ready: 'Blood', pm_rahat_active: 'PM-RAHAT',
};

/** Flags every critical, still-incoming case at this hospital whose routing is invalidated by a readiness loss. */
function invalidateForReadiness(hospitalId: string, reason: string, now: number, specialty?: string) {
  const cases = getDb<PatientCase[]>('cases').filter(c => c.hospital_id === hospitalId && c.status === 'incoming');
  if (!cases.length) return;
  const incidents = getDb<Incident[]>('incidents');
  for (const cs of cases) {
    const inc = incidents.find(i => i.id === cs.incident_id);
    if (!inc || !isCriticalIncident(inc)) continue;
    if (specialty && !(inc.required_specialties ?? []).includes(specialty)) continue;
    audit(inc.id, 'hospital', `Routing invalidated — ${reason}`, now);
    notify({ incident_id: inc.id, recipient_type: 'ambulance', recipient: 'Ambulance crew', channel: 'push', status: 'sent' });
    logEvent('routing_invalidated', {
      incident_id: inc.id, case_id: cs.id, hospital_id: hospitalId, reason, source: 'readiness',
    } satisfies RoutingInvalidated & { case_id: string });
  }
}

function updateHospitalReadiness(input: z.input<typeof UpdateReadinessInput>): Hospital {
  const p = UpdateReadinessInput.parse(input);
  const now = p.now ?? Date.now();
  const cur = getDb<Hospital[]>('hospitals').find(h => h.id === p.hospital_id);
  if (!cur) throw new Error('Hospital not found');
  const patch = p.patch;
  const next: Hospital = {
    ...cur,
    ...(patch.ct_ready !== undefined ? { ct_ready: patch.ct_ready } : {}),
    ...(patch.ot_ready !== undefined ? { ot_ready: patch.ot_ready } : {}),
    ...(patch.blood_ready !== undefined ? { blood_ready: patch.blood_ready } : {}),
    ...(patch.pm_rahat_active !== undefined ? { pm_rahat_active: patch.pm_rahat_active } : {}),
    ...(patch.icu_beds !== undefined ? { icu_beds: patch.icu_beds } : {}),
    ...(patch.ventilators !== undefined ? { ventilators: patch.ventilators } : {}),
  };
  const keys = ['ct_ready', 'ot_ready', 'blood_ready', 'pm_rahat_active', 'icu_beds', 'ventilators'] as const;
  const changed = keys.filter(k => cur[k] !== next[k]);
  if (!changed.length) return cur; // idempotent no-op
  mutateDb<Hospital[]>('hospitals', list => list.map(h => h.id === cur.id ? next : h));
  const actor = p.actor ?? 'hospital';
  const summary = changed.map(k => {
    if (k === 'icu_beds' || k === 'ventilators') return `${k === 'icu_beds' ? 'ICU beds' : 'Ventilators'} ${cur[k]} → ${next[k]}`;
    return `${READINESS_LABEL[k]} ${next[k] ? 'on' : 'off'}`;
  });
  audit(null, actor, `Readiness updated — ${summary.join(', ')}`, now);
  logEvent('hospital_readiness', {
    hospital_id: cur.id, changed,
    readiness: {
      ct_ready: next.ct_ready, ot_ready: next.ot_ready, blood_ready: next.blood_ready,
      pm_rahat_active: next.pm_rahat_active, icu_beds: next.icu_beds, ventilators: next.ventilators ?? 0,
    },
  });
  const reasons: string[] = [];
  if (cur.ct_ready && !next.ct_ready) reasons.push('CT not ready');
  if (cur.ot_ready && !next.ot_ready) reasons.push('OT not ready');
  if (cur.blood_ready && !next.blood_ready) reasons.push('Blood bank not ready');
  if (cur.icu_beds > 0 && next.icu_beds <= 0) reasons.push('No ICU bed');
  if (reasons.length) invalidateForReadiness(cur.id, reasons.join(', '), now);
  return next;
}

function setDoctorCount(input: z.input<typeof SetDoctorCountInput>): DoctorOnDuty {
  const p = SetDoctorCountInput.parse(input);
  const now = p.now ?? Date.now();
  if (!SPECIALTIES.includes(p.specialty)) throw new Error(`Unknown specialty: ${p.specialty}`);
  if (!getDb<Hospital[]>('hospitals').some(h => h.id === p.hospital_id)) throw new Error('Hospital not found');
  const rows = getDb<DoctorOnDuty[]>('doctors') ?? [];
  const cur = rows.find(d => d.hospital_id === p.hospital_id && d.specialty === p.specialty);
  const prevCount = cur?.available_count ?? 0;
  if (cur && prevCount === p.available_count) return cur; // idempotent
  const nowIso = iso(now);
  const row: DoctorOnDuty = {
    id: cur?.id ?? rid('doc'), hospital_id: p.hospital_id, specialty: p.specialty,
    available_count: p.available_count, shift_end: cur?.shift_end ?? iso(now + 8 * 3600000), updated_at: nowIso,
  };
  mutateDb<DoctorOnDuty[]>('doctors', list => {
    const exists = list.some(d => d.hospital_id === p.hospital_id && d.specialty === p.specialty);
    return exists
      ? list.map(d => d.hospital_id === p.hospital_id && d.specialty === p.specialty ? { ...d, ...row } : d)
      : [...list, row];
  });
  const actor = p.actor ?? 'hospital';
  audit(null, actor, `${p.specialty} on duty ${prevCount} → ${p.available_count}`, now);
  logEvent('hospital_doctors', { hospital_id: p.hospital_id, specialty: p.specialty, available_count: p.available_count, previous: prevCount });
  if (prevCount > 0 && p.available_count <= 0) invalidateForReadiness(p.hospital_id, `No ${p.specialty} on duty`, now, p.specialty);
  return row;
}

function requestLabel(type: RequestType, detail: Record<string, unknown>): string {
  if (type === 'specialist' && typeof detail?.specialty === 'string' && detail.specialty) return `specialist (${detail.specialty})`;
  return type.replace('_', ' ');
}

function sendRequest(input: z.input<typeof SendRequestInput>): HospitalRequest {
  const p = SendRequestInput.parse(input);
  const now = p.now ?? Date.now();
  const cs = getDb<PatientCase[]>('cases').find(c => c.id === p.case_id);
  if (!cs) throw new Error('Case not found');
  const req: HospitalRequest = {
    id: rid('req'), case_id: cs.id, type: p.type as RequestType, detail: p.detail,
    priority: p.priority as RequestPriority, status: 'sent', reason: null, sent_at: iso(now), answered_at: null,
  };
  mutateDb<HospitalRequest[]>('requests', list => [...list, req]);
  const label = requestLabel(req.type, req.detail);
  audit(cs.incident_id, 'ambulance', `Requested ${label}${p.priority === 'urgent' ? ' — URGENT' : ''}`, now);
  const hosp = getDb<Hospital[]>('hospitals').find(h => h.id === cs.hospital_id);
  notify({ incident_id: cs.incident_id, recipient_type: 'hospital', recipient: `${hosp?.name ?? 'Hospital'} ER`, channel: 'push', status: 'sent' });
  logEvent('request_sent', { request_id: req.id, case_id: cs.id, incident_id: cs.incident_id, type: req.type, priority: req.priority, detail: req.detail });
  return req;
}

const RequestTransitions: Record<RequestStatus, RequestStatus[]> = {
  sent: ['accepted', 'ready', 'cannot_do'],
  accepted: ['ready', 'cannot_do'],
  ready: [],
  cannot_do: [],
};

function answerRequest(input: z.input<typeof AnswerRequestInput>): HospitalRequest {
  const p = AnswerRequestInput.parse(input);
  const now = p.now ?? Date.now();
  const cur = getDb<HospitalRequest[]>('requests').find(r => r.id === p.request_id);
  if (!cur) throw new Error('Request not found');
  if (cur.status === p.answer) return cur; // idempotent
  if (!RequestTransitions[cur.status].includes(p.answer)) throw new Error(`Invalid request transition: ${cur.status} → ${p.answer}`);
  const updated: HospitalRequest = {
    ...cur, status: p.answer,
    reason: p.answer === 'cannot_do' ? (p.reason?.trim() || 'Not available') : (p.reason ?? cur.reason ?? null),
    answered_at: iso(now),
  };
  mutateDb<HospitalRequest[]>('requests', list => list.map(r => r.id === updated.id ? updated : r));
  const cs = getDb<PatientCase[]>('cases').find(c => c.id === cur.case_id);
  const inc = cs ? getDb<Incident[]>('incidents').find(i => i.id === cs.incident_id) : undefined;
  const label = requestLabel(cur.type, cur.detail);
  if (cs) {
    audit(cs.incident_id, 'hospital', `${label}: ${updated.status === 'cannot_do' ? 'cannot do' : updated.status}${updated.status === 'cannot_do' && updated.reason ? ` — ${updated.reason}` : ''}`, now);
    notify({ incident_id: cs.incident_id, recipient_type: 'ambulance', recipient: 'Ambulance crew', channel: 'push', status: 'sent' });
  }
  logEvent('request_answered', { request_id: updated.id, case_id: cur.case_id, answer: updated.status, reason: updated.reason });
  if (p.answer === 'cannot_do' && cs) {
    const critical = cur.priority === 'urgent' || inc?.severity === 'critical';
    if (critical) {
      const reason = updated.reason || `${label} cannot be provided`;
      audit(cs.incident_id, 'hospital', `Routing invalidated — ${reason}`, now);
      notify({ incident_id: cs.incident_id, recipient_type: 'ambulance', recipient: 'Ambulance crew', channel: 'push', status: 'sent' });
      logEvent('routing_invalidated', {
        incident_id: cs.incident_id, case_id: cs.id, hospital_id: cs.hospital_id, request_id: updated.id, reason,
      } satisfies RoutingInvalidated & { case_id: string });
    }
  }
  return updated;
}

// ---------- hospital case workflow ----------
const CaseTransitions: Record<CaseStatus, CaseStatus[]> = {
  incoming: ['arrived'],
  arrived: ['admitted'],
  admitted: ['in_treatment'],
  in_treatment: ['in_ot_icu', 'discharged', 'transferred'],
  in_ot_icu: ['discharged', 'transferred'],
  discharged: [],
  transferred: [],
};

function lockRecordInternal(caseId: string, now: number) {
  const list = getDb<AccidentRecord[]>('accident_records');
  const rec = list.find(r => r.case_id === caseId);
  if (!rec || rec.locked) return;
  mutateDb<AccidentRecord[]>('accident_records', l => l.map(r => r.case_id === caseId ? { ...r, locked: true } : r));
  auditAfterCase(caseId, 'hospital', 'Accident record locked on discharge', now);
}
function auditAfterCase(caseId: string, role: string, action: string, now: number) {
  const cs = getDb<PatientCase[]>('cases').find(c => c.id === caseId);
  audit(cs?.incident_id ?? null, role, action, now);
}

function setCaseStatus(input: z.input<typeof SetCaseStatusInput>): PatientCase {
  const p = SetCaseStatusInput.parse(input);
  const now = p.now ?? Date.now();
  const cur = getDb<PatientCase[]>('cases').find(c => c.id === p.case_id);
  if (!cur) throw new Error('Case not found');
  const next = p.status as CaseStatus;
  if (!CASE_STATUS_ORDER.includes(next)) throw new Error(`Unknown case status: ${p.status}`);
  if (cur.status === next) return cur; // idempotent
  if (!CaseTransitions[cur.status].includes(next)) throw new Error(`Invalid case transition: ${cur.status} → ${next}`);
  const updated: PatientCase = {
    ...cur, status: next, version: cur.version + 1,
    arrived_at: next === 'arrived' ? (cur.arrived_at ?? iso(now)) : cur.arrived_at,
    admitted_at: next === 'admitted' ? (cur.admitted_at ?? iso(now)) : cur.admitted_at,
  };
  mutateDb<PatientCase[]>('cases', list => list.map(c => c.id === cur.id ? updated : c));
  const inc = getDb<Incident[]>('incidents').find(i => i.id === cur.incident_id);
  if (inc) {
    const timestamps = { ...inc.timestamps };
    if (next === 'arrived' && !timestamps.er_arrival) timestamps.er_arrival = iso(now);
    if (next === 'admitted' && !timestamps.admitted) timestamps.admitted = iso(now);
    if ((next === 'discharged' || next === 'transferred') && !timestamps.closed) timestamps.closed = iso(now);
    let status = inc.status;
    if (next === 'admitted' && inc.status === 'En Route') status = 'Admitted';
    if ((next === 'discharged' || next === 'transferred') && inc.status !== 'Closed') status = 'Closed';
    mutateDb<Incident[]>('incidents', list => list.map(i => i.id === inc.id ? { ...i, status, timestamps, updated_at: iso(now) } : i));
    if (status !== inc.status) {
      logEvent('incident_status', { incident_id: inc.id, from: inc.status, to: status, by: 'hospital' });
    }
  }
  audit(cur.incident_id, 'hospital', `Case status → ${CASE_STATUS_LABEL[next]}`, now);
  logEvent('case_status', { case_id: cur.id, incident_id: cur.incident_id, status: next });
  if (next === 'admitted') importCaseRecord(cur.id, now);
  if (next === 'discharged' || next === 'transferred') lockRecordInternal(cur.id, now);
  return updated;
}

function verifyPatient(input: z.input<typeof VerifyPatientInput>): PatientCase {
  const p = VerifyPatientInput.parse(input);
  const now = p.now ?? Date.now();
  const cur = getDb<PatientCase[]>('cases').find(c => c.id === p.case_id);
  if (!cur) throw new Error('Case not found');
  if (cur.identity_status === p.identity_status) return cur;
  const updated: PatientCase = { ...cur, identity_status: p.identity_status, version: cur.version + 1 };
  mutateDb<PatientCase[]>('cases', list => list.map(c => c.id === cur.id ? updated : c));
  audit(cur.incident_id, 'hospital', p.identity_status === 'verified' ? 'Patient identity verified' : 'Patient identity unknown', now);
  logEvent('patient_verified', { case_id: cur.id, identity_status: p.identity_status });
  return updated;
}

function addNote(input: z.input<typeof AddNoteInput>): CaseNote {
  const p = AddNoteInput.parse(input);
  const now = p.now ?? Date.now();
  const cs = getDb<PatientCase[]>('cases').find(c => c.id === p.case_id);
  if (!cs) throw new Error('Case not found');
  const note: CaseNote = { id: rid('note'), case_id: cs.id, author_id: p.author_id ?? 'staff', text: p.text.trim(), created_at: iso(now) };
  mutateDb<CaseNote[]>('notes', list => [...list, note]);
  audit(cs.incident_id, 'hospital', 'Clinical note added', now);
  logEvent('note_added', { note_id: note.id, case_id: cs.id, incident_id: cs.incident_id });
  return note;
}

function addDocument(input: z.input<typeof AddDocumentInput>): CaseDocument {
  const p = AddDocumentInput.parse(input);
  const now = p.now ?? Date.now();
  const cs = getDb<PatientCase[]>('cases').find(c => c.id === p.case_id);
  if (!cs) throw new Error('Case not found');
  const doc: CaseDocument = {
    id: rid('doc'), case_id: cs.id, kind: p.kind, storage_path: p.filename, uploaded_by: p.uploaded_by ?? 'staff', created_at: iso(now),
  };
  mutateDb<CaseDocument[]>('documents', list => [...list, doc]);
  audit(cs.incident_id, 'hospital', `Uploaded ${p.kind}: ${p.filename}`, now);
  logEvent('document_added', { document_id: doc.id, case_id: cs.id, kind: doc.kind });
  return doc;
}

// ---------- accident record ----------
function upsertAccidentRecord(input: z.input<typeof UpsertAccidentRecordInput>): AccidentRecord {
  const p = UpsertAccidentRecordInput.parse(input);
  const now = p.now ?? Date.now();
  const cs = getDb<PatientCase[]>('cases').find(c => c.id === p.case_id);
  if (!cs) throw new Error('Case not found');
  const existing = getDb<AccidentRecord[]>('accident_records').find(r => r.case_id === cs.id);
  if (existing?.locked) {
    if (!p.addendum?.trim()) throw new Error('Accident record is locked — add an addendum instead');
    const updated: AccidentRecord = {
      ...existing,
      addenda: [...existing.addenda, { text: p.addendum.trim(), by: p.actor ?? 'hospital', at: iso(now) }],
    };
    mutateDb<AccidentRecord[]>('accident_records', list => list.map(r => r.id === existing.id ? updated : r));
    audit(cs.incident_id, 'hospital', 'Accident record addendum added', now);
    logEvent('accident_record_updated', { case_id: cs.id, addendum: true });
    return updated;
  }
  const f = p.fields ?? {};
  if (existing) {
    const updated: AccidentRecord = {
      ...existing,
      mechanism: f.mechanism !== undefined ? f.mechanism : existing.mechanism,
      injuries: f.injuries !== undefined ? f.injuries : existing.injuries,
      brought_by: f.brought_by !== undefined ? f.brought_by : existing.brought_by,
      police_informed: f.police_informed !== undefined ? f.police_informed : existing.police_informed,
      notes: f.notes !== undefined ? f.notes : existing.notes,
      witnesses: f.witnesses !== undefined ? f.witnesses : existing.witnesses,
    };
    mutateDb<AccidentRecord[]>('accident_records', list => list.map(r => r.id === existing.id ? updated : r));
    audit(cs.incident_id, 'hospital', 'Accident record updated', now);
    logEvent('accident_record_updated', { case_id: cs.id });
    return updated;
  }
  const inc = getDb<Incident[]>('incidents').find(i => i.id === cs.incident_id);
  const snap = (inc?.patient_snapshot ?? {}) as Record<string, unknown>;
  const created: AccidentRecord = {
    id: rid('ar'), case_id: cs.id,
    auto_data: {
      incident_id: cs.incident_id, hospital_id: cs.hospital_id, crash_time: inc?.timestamps?.crash ?? null,
      lat: inc?.lat ?? null, lng: inc?.lng ?? null, source: inc?.source ?? null, severity: inc?.severity ?? null,
      vehicle: snap.vehicle ?? {}, patient_name: snap.full_name ?? null, blood_group: snap.blood_group ?? null,
      aadhaar_last4: snap.aadhaar_last4 ?? null, telemetry: inc?.crash_telemetry ?? {}, triage: inc?.triage ?? {},
      shock_index: inc?.shock_index ?? null, assigned_unit: inc?.assigned_ambulance_ids?.[0] ?? null,
      mist: inc?.mist ?? {}, timestamps: inc?.timestamps ?? {},
    },
    mechanism: f.mechanism ?? null, injuries: f.injuries ?? null, brought_by: f.brought_by ?? null,
    police_informed: f.police_informed ?? null, notes: f.notes ?? null, witnesses: f.witnesses ?? [],
    locked: false, addenda: [],
  };
  mutateDb<AccidentRecord[]>('accident_records', list => [...list, created]);
  audit(cs.incident_id, 'hospital', 'Accident record created (auto-filled)', now);
  logEvent('accident_record_updated', { case_id: cs.id, created: true });
  return created;
}

function lockAccidentRecord(input: z.input<typeof LockAccidentRecordInput>): AccidentRecord | null {
  const p = LockAccidentRecordInput.parse(input);
  const now = p.now ?? Date.now();
  const cur = getDb<AccidentRecord[]>('accident_records').find(r => r.case_id === p.case_id);
  if (!cur) throw new Error('Accident record not found');
  if (cur.locked) return cur;
  const updated = { ...cur, locked: true };
  mutateDb<AccidentRecord[]>('accident_records', list => list.map(r => r.id === cur.id ? updated : r));
  auditAfterCase(p.case_id, 'hospital', 'Accident record locked', now);
  logEvent('accident_record_updated', { case_id: p.case_id, locked: true });
  return updated;
}

// ---------- scheme packets ----------
const PACKET_ORDER: PacketStatus[] = ['draft', 'ready', 'submitted'];

function ensurePackets(input: z.input<typeof EnsurePacketsInput>): MockPacket[] {
  const p = EnsurePacketsInput.parse(input);
  const now = Date.now();
  const list = getDb<MockPacket[]>('packets');
  const added: MockPacket[] = [];
  for (const scheme of p.schemes) {
    const exists = list.some(x => x.incident_id === p.incident_id && x.scheme === scheme && (x.hospital_id === p.hospital_id || x.hospital_id == null));
    if (exists) continue;
    added.push({ id: rid('pk'), incident_id: p.incident_id, hospital_id: p.hospital_id, scheme, status: 'draft', updated_at: iso(now) });
  }
  if (added.length) {
    mutateDb<MockPacket[]>('packets', l => [...l, ...added]);
    logEvent('packets_ensured', { incident_id: p.incident_id, hospital_id: p.hospital_id, schemes: added.map(a => a.scheme) });
  }
  const all = [...list, ...added].filter(x => x.incident_id === p.incident_id && p.schemes.includes(x.scheme) && (x.hospital_id === p.hospital_id || x.hospital_id == null));
  return p.schemes.map(s => all.find(x => x.scheme === s)).filter((x): x is MockPacket => !!x);
}

function setPacketStatus(input: z.input<typeof SetPacketStatusInput>): MockPacket {
  const p = SetPacketStatusInput.parse(input);
  const now = p.now ?? Date.now();
  const cur = getDb<MockPacket[]>('packets').find(x => x.id === p.packet_id);
  if (!cur) throw new Error('Packet not found');
  if (cur.status === p.status) return cur; // idempotent
  if (PACKET_ORDER.indexOf(p.status) < PACKET_ORDER.indexOf(cur.status)) throw new Error(`Invalid packet transition: ${cur.status} → ${p.status}`);
  const updated: MockPacket = { ...cur, status: p.status, updated_at: iso(now) };
  mutateDb<MockPacket[]>('packets', list => list.map(x => x.id === cur.id ? updated : x));
  audit(cur.incident_id, 'hospital', `Packet ${cur.scheme}: ${cur.status} → ${p.status}`, now);
  logEvent('packet_status', { packet_id: cur.id, incident_id: cur.incident_id, scheme: cur.scheme, status: p.status });
  return updated;
}

// ---------- control room ----------
function assignAmbulance(input: z.input<typeof AssignAmbulanceInput>): Incident {
  const p = AssignAmbulanceInput.parse(input);
  const now = p.now ?? Date.now();
  const inc = getDb<Incident[]>('incidents').find(i => i.id === p.incident_id);
  if (!inc) throw new Error('Incident not found');
  if (inc.status === 'Closed') throw new Error('Incident is closed');
  const amb = getDb<Ambulance[]>('ambulances').find(a => a.id === p.ambulance_id);
  if (!amb) throw new Error('Unit not found');
  if (amb.status === 'offline' && !inc.assigned_ambulance_ids.includes(amb.id)) throw new Error('Unit is offline');
  const wasDispatched = inc.status !== 'Reported';
  if (wasDispatched && inc.assigned_ambulance_ids[0] === amb.id) return inc; // idempotent
  const prevIds = inc.assigned_ambulance_ids;
  const reassign = wasDispatched && prevIds.length > 0 && !prevIds.includes(amb.id);
  const status: IncidentStatus = wasDispatched ? inc.status : 'Dispatched';
  const timestamps = { ...inc.timestamps };
  if (!timestamps.dispatch) timestamps.dispatch = iso(now);
  const next = mutateDb<Incident[]>('incidents', list => list.map(i => i.id !== inc.id ? i : {
    ...i, status, assigned_ambulance_ids: [amb.id], timestamps,
    broadcast: i.broadcast ? { ...i.broadcast, offers: [] } : i.broadcast,
    updated_at: iso(now),
  })).find(i => i.id === inc.id)!;
  const freed = prevIds.filter(id => id !== amb.id);
  mutateDb<Ambulance[]>('ambulances', list => list.map(a => {
    if (a.id === amb.id) return { ...a, status: inc.status === 'On Scene' ? 'on_scene' : inc.status === 'En Route' ? 'en_route' : 'assigned' };
    if (freed.includes(a.id) && a.status !== 'offline') return { ...a, status: 'idle' };
    return a;
  }));
  const prevCodes = freed.map(id => getDb<Ambulance[]>('ambulances').find(a => a.id === id)?.unit_code ?? id);
  audit(inc.id, p.role ?? 'control', reassign ? `Reassigned ${prevCodes.join(', ')} → ${amb.unit_code}` : `Assigned ${amb.unit_code}`, now);
  notify({ incident_id: inc.id, recipient_type: 'ambulance', recipient: `${amb.unit_code} driver${amb.driver_name ? ` (${amb.driver_name})` : ''}`, channel: 'push', status: 'sent' });
  logEvent('unit_assigned', { incident_id: inc.id, ambulance_id: amb.id, unit_code: amb.unit_code, reassign });
  return next;
}

function addUnit(input: z.input<typeof AddUnitInput>): Ambulance {
  const p = AddUnitInput.parse(input);
  const now = p.now ?? Date.now();
  const existing = getDb<Ambulance[]>('ambulances');
  let code = p.unit_code?.trim();
  if (!code) {
    let n = 101;
    while (existing.some(a => a.unit_code === `AMB-${n}`)) n += 1;
    code = `AMB-${n}`;
  }
  if (existing.some(a => a.unit_code === code)) throw new Error(`Unit ${code} already exists`);
  const base = existing[0] ?? { lat: 9.925, lng: 78.12 };
  const a: Ambulance = {
    id: rid('a'), unit_code: code, type: p.type ?? 'ALS', driver_id: null, driver_name: p.driver_name?.trim() || 'Reserve crew',
    lat: p.lat ?? base.lat + 0.004, lng: p.lng ?? base.lng + 0.004, status: 'idle',
  };
  mutateDb<Ambulance[]>('ambulances', list => [...list, a]);
  audit(null, 'control', `Unit ${code} added to fleet`, now);
  logEvent('unit_added', { ambulance_id: a.id, unit_code: code });
  return a;
}

function setUnitStatus(input: z.input<typeof SetUnitStatusInput>): Ambulance {
  const p = SetUnitStatusInput.parse(input);
  const cur = getDb<Ambulance[]>('ambulances').find(a => a.id === p.ambulance_id);
  if (!cur) throw new Error('Unit not found');
  if (cur.status === p.status) return cur;
  const updated = { ...cur, status: p.status };
  mutateDb<Ambulance[]>('ambulances', list => list.map(a => a.id === cur.id ? updated : a));
  audit(null, 'ambulance', `${cur.unit_code} → ${p.status === 'idle' ? 'available' : p.status}`, p.now ?? Date.now());
  logEvent('unit_status', { ambulance_id: cur.id, unit_code: cur.unit_code, status: p.status });
  return updated;
}

function moveUnit(input: z.input<typeof MoveUnitInput>): Ambulance {
  const p = MoveUnitInput.parse(input);
  const cur = getDb<Ambulance[]>('ambulances').find(a => a.id === p.ambulance_id);
  if (!cur) throw new Error('Unit not found');
  const updated = mutateDb<Ambulance[]>('ambulances', list => list.map(a => a.id === cur.id ? { ...a, lat: p.lat, lng: p.lng } : a)).find(a => a.id === cur.id)!;
  emit('unit_moved', { ambulance_id: cur.id, lat: p.lat, lng: p.lng });
  return updated;
}

/** Auto-import incident data, care-report versions and bystander note into the case record on admission. */
function importCaseRecord(caseId: string, now: number) {
  const cs = getDb<PatientCase[]>('cases').find(c => c.id === caseId);
  if (!cs) return;
  const inc = getDb<Incident[]>('incidents').find(i => i.id === cs.incident_id);
  if (!inc) return;
  const care = getDb<PatientCareReport[]>('care_reports').find(r => r.incident_id === inc.id) ?? null;
  const latest = care?.versions[care.versions.length - 1]?.data ?? null;
  const existing = getDb<AccidentRecord[]>('accident_records').find(r => r.case_id === cs.id);
  if (existing) {
    // Keep the record fresh: refresh auto_data + prefill still-empty clinical fields.
    const auto_data = {
      ...existing.auto_data,
      care_report: care?.versions ?? [],
      bystander_note: inc.report_note ?? null,
      bystander_photo: inc.photo_url ?? null,
      reporter: inc.reporter_name ? { name: inc.reporter_name, phone: inc.reporter_phone ?? null } : null,
      verification: inc.verification ?? null,
    };
    const prefill = {
      mechanism: existing.mechanism ?? (latest?.mechanism ?? null),
      injuries: existing.injuries ?? (latest?.injuries?.join(', ') || null),
    };
    mutateDb<AccidentRecord[]>('accident_records', l => l.map(r => r.case_id === cs.id ? { ...r, auto_data, ...prefill } : r));
    return;
  }
  const snap = (inc.patient_snapshot ?? {}) as Record<string, unknown>;
  const created: AccidentRecord = {
    id: rid('ar'), case_id: cs.id,
    auto_data: {
      incident_id: cs.incident_id, hospital_id: cs.hospital_id, crash_time: inc.timestamps?.crash ?? null,
      lat: inc.lat, lng: inc.lng, source: inc.source, severity: inc.severity,
      vehicle: snap.vehicle ?? {}, patient_name: snap.full_name ?? inc.reporter_name ?? null, blood_group: snap.blood_group ?? null,
      aadhaar_last4: snap.aadhaar_last4 ?? null, telemetry: inc.crash_telemetry ?? {}, triage: inc.triage ?? {},
      shock_index: inc.shock_index ?? null, assigned_unit: inc.assigned_ambulance_ids?.[0] ?? null,
      mist: inc.mist ?? {}, timestamps: inc.timestamps ?? {},
      care_report: care?.versions ?? [],
      bystander_note: inc.report_note ?? null,
      bystander_photo: inc.photo_url ?? null,
      reporter: inc.reporter_name ? { name: inc.reporter_name, phone: inc.reporter_phone ?? null } : null,
      verification: inc.verification ?? null,
    },
    mechanism: latest?.mechanism ?? null,
    injuries: latest?.injuries?.length ? latest.injuries.join(', ') : null,
    brought_by: null, police_informed: null, notes: null, witnesses: [],
    locked: false, addenda: [],
  };
  mutateDb<AccidentRecord[]>('accident_records', l => [...l, created]);
  audit(inc.id, 'hospital', 'Accident record auto-imported on admission', now);
  logEvent('accident_record_updated', { case_id: cs.id, auto_import: true });
}

function createReport(input: z.input<typeof CreateReportInput>): CitizenReport {
  const p = CreateReportInput.parse(input);
  const now = p.now ?? Date.now();
  const rep: CitizenReport = {
    id: rid('r'), user_id: p.user_id ?? null, lat: p.lat ?? null, lng: p.lng ?? null,
    category: p.category, description: p.description?.trim() || null, photo_url: p.photo_url ?? null,
    status: 'new', created_at: iso(now),
  };
  mutateDb<CitizenReport[]>('reports', list => [rep, ...list]);
  logEvent('report_created', { report_id: rep.id, category: rep.category });
  return rep;
}

function setReportStatus(input: z.input<typeof SetReportStatusInput>): CitizenReport {
  const p = SetReportStatusInput.parse(input);
  const cur = getDb<CitizenReport[]>('reports').find(r => r.id === p.report_id);
  if (!cur) throw new Error('Report not found');
  if (cur.status === p.status) return cur;
  const updated = { ...cur, status: p.status };
  mutateDb<CitizenReport[]>('reports', list => list.map(r => r.id === cur.id ? updated : r));
  audit(null, 'control', `Report (${cur.category}) → ${p.status}`, p.now ?? Date.now());
  logEvent('report_updated', { report_id: cur.id, status: p.status });
  return updated;
}

function logNotification(input: z.input<typeof LogNotificationInput>): AppNotification {
  const p = LogNotificationInput.parse(input);
  const n = notify({ incident_id: p.incident_id ?? null, recipient_type: p.recipient_type, recipient: p.recipient, channel: p.channel, status: p.status });
  logEvent('notification_logged', { notification_id: n.id, incident_id: n.incident_id, recipient_type: n.recipient_type, channel: n.channel });
  return n;
}

export { SPECIALTIES as RPC_SPECIALTIES };

export const rpc = {
  hospitalHeartbeat, updateHospitalReadiness, setDoctorCount,
  createIncident, broadcastToUnits, acceptIncident, declineIncident, expireOffers,
  selectHospital, changeHospital, sendRequest, answerRequest,
  setCaseStatus, setIncidentStatus, stampIncident, submitTriage, saveMist,
  verifyIncident, createPhoneIncident, submitCareReport, getCareReport,
  createHazardZone, updateHazardZone, setHazardZoneStatus, flagHazardHere,
  verifyPatient, addNote, addDocument,
  upsertAccidentRecord, lockAccidentRecord,
  ensurePackets, setPacketStatus,
  assignAmbulance, addUnit, setUnitStatus, moveUnit,
  createReport, setReportStatus, logNotification,
};

/** Subscribe to cross-app RPC events (e.g. ambulance listens for routing_invalidated). */
export function onRpcEvent(handler: (e: { type: string; payload: Record<string, unknown> }) => void): () => void {
  if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') return () => {};
  let seen = new Set(getDb<RpcEvent[]>('events').map(e => e.id));
  const fn = (ev: Event) => {
    handler((ev as CustomEvent).detail);
    seen = new Set(getDb<RpcEvent[]>('events').map(e => e.id));
  };
  // Same-tab emits arrive as CustomEvents; other tabs only write to the shared event log.
  const onStorage = (ev: StorageEvent) => {
    if (ev.key !== 'setu112_events') return;
    let list: RpcEvent[] = [];
    try { list = ev.newValue ? JSON.parse(ev.newValue) : []; } catch { return; }
    const fresh = list.filter(e => e && !seen.has(e.id));
    seen = new Set(list.map(e => e.id));
    for (const e of fresh) handler({ type: e.type, payload: e.payload ?? {} });
  };
  window.addEventListener('setu112-rpc', fn);
  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener('setu112-rpc', fn);
    window.removeEventListener('storage', onStorage);
  };
}
