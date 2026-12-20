import { beforeEach, describe, expect, it } from 'vitest';
import { resetDemoData, getDb } from '../db';
import { rankHospitalsTDC, type HospitalLike, type DoctorLike } from '../routing/tdc';
import { ROUTING } from '../routing/config';
import { rpc, getCareReport, getAccidentRecord, listNotifications } from '../rpc';
import type { Ambulance, HazardZone, Hospital, Incident, PatientCase } from '../types';

const NOW = new Date(2026, 2, 10, 11, 0, 0).getTime(); // Tuesday 11:00 — normal traffic

const hosp = (over: Partial<HospitalLike> & { id: string }): HospitalLike => ({
  name: over.id, lat: 9.93, lng: 78.12, trauma_level: 'L2', icu_beds: 10, ventilators: 4,
  ot_ready: true, ct_ready: true, blood_ready: true, pm_rahat_active: true,
  last_heartbeat: NOW - 60000, ...over,
});
const scene = { lat: 9.92, lng: 78.12 };
const doc = (hospital_id: string, specialty: string, available_count = 1): DoctorLike => ({ hospital_id, specialty, available_count });

const seedAmbulances = () => getDb<Ambulance[]>('ambulances').map(a => ({ ...a, status: 'idle' as const }));
const liveHospitals = () => getDb<Hospital[]>('hospitals').map(h => ({
  ...h,
  last_heartbeat: typeof h.last_heartbeat === 'number' ? h.last_heartbeat : Date.parse(h.last_heartbeat),
})) as unknown as HospitalLike[];

describe('concept alignment', () => {
  beforeEach(() => { resetDemoData(); });

  it('1. bystander report waits for verification; confirm starts wave 1 and records verification time', () => {
    const rep = rpc.createIncident({
      lat: 9.921, lng: 78.118, source: 'bystander_report', severity: 'moderate',
      reporter_name: 'Kavitha', reporter_phone: '900001', report_note: 'Car hit a motorbike',
      photo_url: 'data:image/png;base64,AAA',
    });
    expect(rep.status).toBe('Pending verification');
    expect(rep.broadcast).toBeUndefined();
    expect(rep.timestamps.report_received).toBeTruthy();
    expect(rep.verification?.status).toBe('pending');

    const confirmed = rpc.verifyIncident({ incident_id: rep.id, action: 'confirm', method: 'call_confirmed', actor: 'ops-1' });
    expect(confirmed.status).toBe('Reported');
    expect(confirmed.broadcast?.wave).toBe(1);
    expect(confirmed.broadcast?.offers.length).toBeGreaterThan(0);
    expect(confirmed.verification?.status).toBe('confirmed');
    expect(confirmed.verification?.verified_at).toBeTruthy();
    expect(confirmed.verification?.method).toBe('call_confirmed');
    // verification time is recorded in audit
    const audits = getDb<{ action: string }[]>('audits').filter(a => a.incident_id === rep.id || true);
    expect(audits.some(a => /verified_at/.test(a.action))).toBe(true);
  });

  it('2. reject creates no dispatch and notifies the reporter', () => {
    const rep = rpc.createIncident({ lat: 9.921, lng: 78.118, source: 'bystander_report', reporter_phone: '900002' });
    const rej = rpc.verifyIncident({ incident_id: rep.id, action: 'reject', reason: 'Fake report', actor: 'ops-1' });
    expect(rej.status).toBe('Rejected');
    expect(rej.broadcast).toBeUndefined();
    expect(rej.verification?.reject_reason).toBe('Fake report');
    const notifs = listNotifications(rep.id);
    expect(notifs.some(n => n.recipient_type === 'citizen')).toBe(true);
  });

  it('3. dispatch unverified requires a reason and is flagged', () => {
    const rep = rpc.createIncident({ lat: 9.921, lng: 78.118, source: 'bystander_report', reporter_phone: '900003' });
    expect(() => rpc.verifyIncident({ incident_id: rep.id, action: 'dispatch_unverified', actor: 'ops-1' })).toThrow(/requires a reason/);
    const d = rpc.verifyIncident({ incident_id: rep.id, action: 'dispatch_unverified', reason: 'Caller unreachable after 2 attempts', actor: 'ops-1' });
    expect(d.status).toBe('Reported');
    expect(d.broadcast?.wave).toBe(1);
    expect(d.verification?.method).toBe('unverified_dispatch');
    const audits = getDb<{ incident_id: string | null; action: string }[]>('audits');
    expect(audits.some(a => a.incident_id === rep.id && /unverified/i.test(a.action))).toBe(true);
  });

  it('4. duplicate within 150 m / 3 min is badged; merge keeps the earliest timestamps', () => {
    const a = rpc.createIncident({ lat: 9.9210, lng: 78.1180, source: 'bystander_report', reporter_phone: '1' });
    const b = rpc.createIncident({ lat: 9.9211, lng: 78.1181, source: 'bystander_report', reporter_phone: '2' }); // ~15 m away
    expect(b.verification?.duplicate_of).toBe(a.id);
    // far away → no duplicate flag
    const c = rpc.createIncident({ lat: 9.95, lng: 78.15, source: 'bystander_report', reporter_phone: '3' });
    expect(c.verification?.duplicate_of).toBeNull();

    const merged = rpc.verifyIncident({ incident_id: b.id, action: 'merge', merge_into: a.id, actor: 'ops-1' });
    expect(merged.status).toBe('Rejected');
    expect(merged.merged_into).toBe(a.id);
    const target = getDb<Incident[]>('incidents').find(i => i.id === a.id)!;
    expect(target.merged_from).toContain(b.id);
    // earliest timestamps kept: target's crash/report_received are unchanged
    expect(target.timestamps.crash).toBe(a.timestamps.crash);
    expect(target.timestamps.report_received).toBe(a.timestamps.report_received);
  });

  it('5. phone-call incident dispatches immediately with operator_call verification', () => {
    const inc = rpc.createPhoneIncident({ caller_phone: '0414-234567', lat: 9.922, lng: 78.119, note: 'Bike vs bus', severity: 'critical', actor: 'ops-1' });
    expect(inc.source).toBe('phone_call');
    expect(inc.status).toBe('Reported');
    expect(inc.broadcast?.wave).toBe(1);
    expect(inc.verification?.method).toBe('operator_call');
    expect(inc.reporter_phone).toBe('0414-234567');
  });

  it('6. auto-detected crash after cancel expiry dispatches with no verification', () => {
    const inc = rpc.createIncident({ lat: 9.921, lng: 78.118, source: 'auto_crash', severity: 'critical' });
    expect(inc.status).toBe('Reported');
    expect(inc.broadcast?.wave).toBe(1);
    expect(inc.verification).toBeUndefined();
  });

  it('7. Tier 1 ranks above a faster Tier 2; Golden Hour breach shows both with a warning', () => {
    const slowTier1 = hosp({ id: 't1', lat: 9.94, lng: 78.12 }); // farther
    const fastTier2 = hosp({ id: 't2', lat: 9.925, lng: 78.12, ct_ready: false }); // closer but missing CT
    const res = rankHospitalsTDC({
      now: NOW,
      incident: { ...scene, severity: 'moderate', required_resources: ['ct'], timestamps: { crash: new Date(NOW).toISOString() } },
      hospitals: [fastTier2, slowTier1],
      doctors: [], reports: [], hazardZones: [],
    });
    expect(res.ranked[0].id).toBe('t1');
    expect(res.ranked[0].tier).toBe(1);
    const t2 = res.all.find(r => r.id === 't2')!;
    expect(t2.tier).toBe(2);
    expect(t2.missingCapabilities).toContain('CT');

    // Golden Hour nearly exhausted → both shown with red warning
    const breach = rankHospitalsTDC({
      now: NOW,
      incident: { ...scene, severity: 'moderate', required_resources: ['ct'], timestamps: { crash: new Date(NOW - 59 * 60000).toISOString() } },
      hospitals: [fastTier2, slowTier1],
      doctors: [], reports: [], hazardZones: [],
    });
    expect(breach.goldenHourWarning).toBe(true);
    expect(breach.ranked.length).toBeGreaterThanOrEqual(2);
    expect(breach.ranked.some(r => r.tier === 2)).toBe(true);
  });

  it('8. blocked zone rejects the fastest route; advisory adds minutes; expired zone has no effect; zone change emits re-plan event', () => {
    const base = {
      now: NOW,
      incident: { ...scene, severity: 'moderate' as const, timestamps: { crash: new Date(NOW).toISOString() } },
      hospitals: [hosp({ id: 'via', lat: 9.93, lng: 78.12 }), hosp({ id: 'around', lat: 9.92, lng: 78.135 })],
      doctors: [] as DoctorLike[], reports: [],
    };
    // midpoint of scene→via is ~(9.925, 78.12); 'around' route passes east of it
    const blocked: HazardZone = { id: 'z1', type: 'closure', lat: 9.925, lng: 78.12, radius_m: 80, severity: 'blocked', note: 'Blocked', starts_at: new Date(NOW - 60000).toISOString(), ends_at: new Date(NOW + 3600000).toISOString(), source: 'control', status: 'active', created_by: 'control', created_at: new Date(NOW - 60000).toISOString() };
    const res = rankHospitalsTDC({ ...base, hazardZones: [blocked] });
    expect(res.all.find(r => r.id === 'via')!.excluded).toBe(true);
    expect(res.ranked[0].id).toBe('around');

    const advisory: HazardZone = { ...blocked, id: 'z2', severity: 'advisory' };
    const noZone = rankHospitalsTDC({ ...base, hazardZones: [] });
    const withAdvisory = rankHospitalsTDC({ ...base, hazardZones: [advisory] });
    const viaNo = noZone.all.find(r => r.id === 'via')!;
    const viaAdv = withAdvisory.all.find(r => r.id === 'via')!;
    expect(viaAdv.etaHospitalMin - viaNo.etaHospitalMin).toBeCloseTo(ROUTING.hazardZone.advisoryMin, 1);
    expect(viaAdv.warnings.join(' ')).toContain('Advisory zone');

    const expired: HazardZone = { ...blocked, id: 'z3', ends_at: new Date(NOW - 1000).toISOString() };
    const resExpired = rankHospitalsTDC({ ...base, hazardZones: [expired] });
    expect(resExpired.all.find(r => r.id === 'via')!.excluded).toBe(false);

    // a zone change triggers the existing re-plan signal
    rpc.createHazardZone({ type: 'closure', lat: 9.925, lng: 78.12, radius_m: 80, severity: 'blocked', note: 'Live block', duration_min: 60 });
    expect(getDb<{ type: string }[]>('events').some(e => e.type === 'hazard_zone_changed')).toBe(true);
    const zones = getDb<HazardZone[]>('zones');
    const liveRank = rankHospitalsTDC({
      now: NOW,
      incident: { ...scene, severity: 'moderate' as const },
      hospitals: liveHospitals(), doctors: [], reports: [], hazardZones: zones,
      ambulancePos: { lat: 9.928, lng: 78.115 },
    });
    expect(liveRank.ranked.length).toBeGreaterThan(0);
  });

  it('9. care report reaches hospital instantly; update creates v2; admission imports record and prefills accident record', () => {
    const inc = rpc.createIncident({ lat: 9.921, lng: 78.118, source: 'auto_crash', severity: 'moderate' });
    const acc = rpc.acceptIncident({ incident_id: inc.id, ambulance_id: inc.broadcast!.offers[0].ambulance_id });
    expect(acc.ok).toBe(true);
    const cs = rpc.selectHospital({ incident_id: inc.id, hospital_id: 'h1', eta_min: 8 });

    const v1 = rpc.submitCareReport({
      incident_id: inc.id, assessed_by: 'Nurse Priya',
      data: { patient_name: 'Arun', age: 34, sex: 'M', avpu: 'V', hr: 120, sbp: 90, spo2: 94, airway: 'clear', bleeding: 'controlled', injuries: ['fracture'], mechanism: '2W vs car', treatment: ['splint', 'oxygen'], notes: 'stable' },
    });
    expect(v1.versions.length).toBe(1);
    expect(v1.versions[0].by).toBe('Nurse Priya');
    // hospital receives instantly: notification + care_report_delivered event
    expect(listNotifications(inc.id).some(n => n.recipient_type === 'hospital')).toBe(true);
    expect(getDb<{ type: string }[]>('events').some(e => e.type === 'care_report_delivered')).toBe(true);
    // incident triage mirrored (auto shock index)
    const after1 = getDb<Incident[]>('incidents').find(i => i.id === inc.id)!;
    expect(after1.triage.hr).toBe(120);
    expect(after1.shock_index).toBeCloseTo(1.33, 2);

    const v2 = rpc.submitCareReport({ incident_id: inc.id, assessed_by: 'Nurse Priya', data: { hr: 110, sbp: 100, notes: 'improved' } });
    expect(v2.versions.length).toBe(2);
    expect(v2.versions[1].version).toBe(2);
    expect(getCareReport(inc.id)!.versions.length).toBe(2);

    // advance to admission → record auto-imported with care report versions + prefill
    rpc.setIncidentStatus({ incident_id: inc.id, status: 'On Scene' });
    rpc.setIncidentStatus({ incident_id: inc.id, status: 'En Route' });
    rpc.setCaseStatus({ case_id: cs.id, status: 'arrived' });
    rpc.setCaseStatus({ case_id: cs.id, status: 'admitted' });
    const rec = getAccidentRecord(cs.id)!;
    expect(rec).not.toBeNull();
    expect((rec.auto_data as any).care_report.length).toBe(2);
    expect(rec.mechanism).toBe('2W vs car');
    expect(rec.injuries).toContain('fracture');
  });
});
