// Cross-app RPC contract (A2). Real impls live in supabase/migrations/0003_rpc.sql.
// These stubs run against an in-memory/localStorage store so the hospital app
// can be demoed without the ambulance app or a live Supabase project.
'use client';
import { z } from 'zod';
import { readStore, writeStore } from './store';
import type { HospitalRequest, PatientCase, RequestType, RequestPriority, RequestStatus } from './types';

// ---------- zod input schemas ----------
export const SelectHospitalInput = z.object({ incident_id: z.string().min(1), hospital_id: z.string().min(1) });
export const SendRequestInput = z.object({
  case_id: z.string().min(1),
  type: z.enum(['blood', 'ct', 'ot', 'icu_bed', 'ventilator', 'specialist', 'custom']),
  detail: z.record(z.unknown()).default({}),
  priority: z.enum(['normal', 'urgent']).default('normal'),
});
export const AnswerRequestInput = z.object({
  request_id: z.string().min(1),
  answer: z.enum(['accepted', 'ready', 'cannot_do']),
  reason: z.string().max(200).optional(),
});
export const SetCaseStatusInput = z.object({ case_id: z.string().min(1), status: z.string() });
export const VerifyPatientInput = z.object({ case_id: z.string().min(1), identity_status: z.enum(['verified', 'unknown']) });
export const AddNoteInput = z.object({ case_id: z.string().min(1), text: z.string().min(1).max(500) });
export const SetPacketStatusInput = z.object({ packet_id: z.string().min(1), status: z.enum(['draft', 'ready', 'submitted']) });

export type RoutingInvalidated = { incident_id: string; hospital_id: string; reason: string };

// ---------- mock store ----------
const LS_CASES = 'rpc_cases';
const LS_REQUESTS = 'rpc_requests';
const LS_NOTES = 'rpc_notes';

export function listCases(): PatientCase[] { return readStore<PatientCase[]>(LS_CASES, []); }
export function listRequests(caseId?: string): HospitalRequest[] {
  const all = readStore<HospitalRequest[]>(LS_REQUESTS, []);
  return caseId ? all.filter(r => r.case_id === caseId) : all;
}
export function listNotes(caseId: string) { return readStore<{ id: string; case_id: string; author_id: string; text: string; created_at: string }[]>(LS_NOTES, []).filter(n => n.case_id === caseId); }

function emit(type: string, payload: unknown) {
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('setu112-rpc', { detail: { type, payload } }));
}

/** RPC stubs — same signatures as the SQL functions. Mock mode unless Supabase configured. */
export const rpc = {
  async selectHospital(input: z.infer<typeof SelectHospitalInput>): Promise<PatientCase | null> {
    const p = SelectHospitalInput.parse(input);
    const cases = listCases();
    const existing = cases.find(c => c.incident_id === p.incident_id && c.hospital_id === p.hospital_id);
    if (existing) return existing; // idempotent
    const c: PatientCase = {
      id: crypto.randomUUID(), incident_id: p.incident_id, hospital_id: p.hospital_id,
      status: 'incoming', eta_at: new Date(Date.now() + 12 * 60000).toISOString(),
      arrived_at: null, admitted_at: null, identity_status: 'verified', version: 1,
    };
    writeStore(LS_CASES, [...cases, c]);
    emit('case_created', c);
    return c;
  },

  async sendRequest(input: z.infer<typeof SendRequestInput>): Promise<HospitalRequest | null> {
    const p = SendRequestInput.parse(input);
    const req: HospitalRequest = {
      id: crypto.randomUUID(), case_id: p.case_id, type: p.type as RequestType,
      detail: p.detail, priority: p.priority as RequestPriority, status: 'sent' as RequestStatus,
      reason: null, sent_at: new Date().toISOString(), answered_at: null,
    };
    writeStore(LS_REQUESTS, [...listRequests(), req]);
    emit('request_sent', req);
    return req;
  },

  async answerRequest(input: z.infer<typeof AnswerRequestInput>): Promise<HospitalRequest | null> {
    const p = AnswerRequestInput.parse(input);
    const all = listRequests();
    const i = all.findIndex(r => r.id === p.request_id);
    if (i < 0) return null;
    const updated: HospitalRequest = { ...all[i], status: p.answer as RequestStatus, reason: p.reason ?? null, answered_at: new Date().toISOString() };
    all[i] = updated;
    writeStore(LS_REQUESTS, all);
    emit('request_answered', updated);
    // A2: cannot_do on critical -> routing_invalidated event for ambulance app
    if (p.answer === 'cannot_do') {
      const cs = listCases(); const c = cs.find(x => x.id === updated.case_id);
      if (c) emit('routing_invalidated', { incident_id: c.incident_id, hospital_id: c.hospital_id, reason: p.reason ?? `${updated.type} cannot be provided` });
    }
    return updated;
  },

  async setCaseStatus(input: z.infer<typeof SetCaseStatusInput>) {
    const p = SetCaseStatusInput.parse(input);
    const cases = listCases();
    const c = cases.find(x => x.id === p.case_id);
    if (!c) return null;
    const ts: Record<string, string> = { arrived: 'arrived_at', admitted: 'admitted_at' };
    const next = { ...c, status: p.status as PatientCase['status'], version: c.version + 1 } as PatientCase & Record<string, unknown>;
    if (ts[p.status]) (next as Record<string, unknown>)[ts[p.status]] = new Date().toISOString();
    writeStore(LS_CASES, cases.map(x => x.id === p.case_id ? next : x));
    emit('case_status', next);
    return next;
  },

  async verifyPatient(input: z.infer<typeof VerifyPatientInput>) {
    const p = VerifyPatientInput.parse(input);
    const cases = listCases();
    const next = cases.map(c => c.id === p.case_id ? { ...c, identity_status: p.identity_status, version: c.version + 1 } : c);
    writeStore(LS_CASES, next);
    emit('patient_verified', next.find(c => c.id === p.case_id));
    return next.find(c => c.id === p.case_id);
  },

  async addNote(input: z.infer<typeof AddNoteInput>) {
    const p = AddNoteInput.parse(input);
    const notes = readStore<any[]>(LS_NOTES, []);
    const n = { id: crypto.randomUUID(), case_id: p.case_id, author_id: 'staff-demo', text: p.text, created_at: new Date().toISOString() };
    writeStore(LS_NOTES, [...notes, n]);
    emit('note_added', n);
    return n;
  },

  async setPacketStatus(input: z.infer<typeof SetPacketStatusInput>) {
    return input; // UI-only stub
  },
};

/** Subscribe to cross-app RPC events (ambulance listens for routing_invalidated). */
export function onRpcEvent(handler: (e: { type: string; payload: unknown }) => void) {
  const fn = (ev: Event) => handler((ev as CustomEvent).detail);
  window.addEventListener('setu112-rpc', fn);
  return () => window.removeEventListener('setu112-rpc', fn);
}
