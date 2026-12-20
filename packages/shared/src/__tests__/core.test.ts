import { beforeEach, describe, expect, it } from 'vitest';
import { resetDemoData, getDb } from '../db';
import { estimateSeverity } from '../severity';
import { computeEligibility } from '../schemes';
import { isHeartbeatFresh, rankHospitalsTDC, type HospitalLike, type HospitalRecommendation, type DoctorLike } from '../routing/tdc';
import { ROUTING } from '../routing/config';
import { decideReplan } from '../routing/replanner';
import { buildPdf, buildAccidentRecordPdf, buildSchemePacketPdf } from '../pdf';
import {
  rpc, listNotifications, listRequests, listCases, onRpcEvent, getAccidentRecord,
} from '../rpc';
import type { Ambulance, Hospital, Incident, RpcEvent } from '../types';

const NOW = new Date(2026, 2, 10, 11, 0, 0).getTime(); // Tuesday 11:00 — normal traffic

const hosp = (over: Partial<HospitalLike> & { id: string }): HospitalLike => ({
  name: over.id, lat: 9.93, lng: 78.12, trauma_level: 'L2', icu_beds: 10, ventilators: 4,
  ot_ready: true, ct_ready: true, blood_ready: true, pm_rahat_active: true,
  last_heartbeat: NOW - 60000, ...over,
});
const scene = { lat: 9.92, lng: 78.12 };
const doc = (hospital_id: string, specialty: string, available_count = 1): DoctorLike => ({ hospital_id, specialty, available_count });

const rec = (id: string, tdcMin: number, excluded = false): HospitalRecommendation => ({
  id, name: id, trauma_level: 'L2', lat: 0, lng: 0, etaSceneMin: 0, etaHospitalMin: tdcMin,
  readinessDelayMin: 0, tdcMin, chips: [], warnings: [], penalties: [], whyChosen: [], whyNot: [],
  excluded, excludeReason: excluded ? 'excluded: stale heartbeat' : undefined,
  tier: 1, missingCapabilities: [], goldenHourBreach: false, estimated: true,
});

const pdfMagic = (bytes: Uint8Array) => new TextDecoder().decode(bytes.slice(0, 5));

describe('severity estimator', () => {
  it('classifies telemetry deterministically', () => {
    const crit = estimateSeverity({ peak_g: 5.8, rotation_delta: 3.1, speed_before: 62, speed_after: 0 });
    expect(crit.severity).toBe('critical');
    expect(crit.units_required).toBe(2);
    expect(crit.reasons.length).toBeGreaterThan(0);

    const mod = estimateSeverity({ peak_g: 3.6, speed_before: 20, speed_after: 10 });
    expect(mod.severity).toBe('moderate');
    expect(mod.units_required).toBe(1);

    const low = estimateSeverity({ peak_g: 1.2, speed_before: 20, speed_after: 18 });
    expect(low.severity).toBe('low');
    expect(low.units_required).toBe(1);
  });
});

describe('TDC routing engine', () => {
  it('CT offline lowers rank and explains why (+8 min)', () => {
    const res = rankHospitalsTDC({
      now: NOW,
      incident: { ...scene, severity: 'moderate' },
      hospitals: [hosp({ id: 'noct', ct_ready: false }), hosp({ id: 'ct' })],
      doctors: [], reports: [], closures: [],
    });
    expect(res.ranked.map(r => r.id)).toEqual(['ct', 'noct']);
    const a = res.all.find(r => r.id === 'noct')!;
    const b = res.all.find(r => r.id === 'ct')!;
    expect(a.tdcMin - b.tdcMin).toBeCloseTo(8, 1);
    expect(a.penalties).toContain('CT not ready +8');
    expect(a.whyNot.join(' ')).toContain('CT not ready +8');
    expect(res.all.every(r => r.estimated)).toBe(true);
    expect(res.ranked[0].whyChosen[0]).toMatch(/^TDC /);
  });

  it('critical incident excludes PHCs and hospitals without required specialist', () => {
    const res = rankHospitalsTDC({
      now: NOW,
      incident: { ...scene, severity: 'critical', required_specialties: ['Neurosurgeon'] },
      hospitals: [
        hosp({ id: 'phc', trauma_level: 'PHC' }),
        hosp({ id: 'l2', lat: 9.93 }),
        hosp({ id: 'l1', lat: 9.94, trauma_level: 'L1' }),
      ],
      doctors: [doc('l2', 'Neurosurgeon', 0), doc('l1', 'Neurosurgeon', 1)],
      reports: [], closures: [],
    });
    expect(res.all.find(r => r.id === 'phc')!.excludeReason).toBe('excluded: PHC cannot take critical');
    expect(res.all.find(r => r.id === 'l2')!.excluded).toBe(true);
    expect(res.all.find(r => r.id === 'l2')!.excludeReason).toContain('excluded: no Neurosurgeon on duty');
    expect(res.ranked.map(r => r.id)).toEqual(['l1']);
  });

  it('stale heartbeat (>5 min) excludes a hospital', () => {
    const res = rankHospitalsTDC({
      now: NOW,
      incident: { ...scene, severity: 'moderate' },
      hospitals: [hosp({ id: 'stale', last_heartbeat: NOW - 6 * 60000 }), hosp({ id: 'fresh', lat: 9.93 })],
      doctors: [], reports: [], closures: [],
    });
    expect(res.all.find(r => r.id === 'stale')!.excludeReason).toBe('excluded: stale heartbeat');
    expect(res.ranked.map(r => r.id)).toEqual(['fresh']);
  });

  it('road closure on the route excludes that hospital; open route wins', () => {
    const res = rankHospitalsTDC({
      now: NOW,
      incident: { ...scene, severity: 'moderate' },
      hospitals: [hosp({ id: 'north', lat: 9.93, lng: 78.12 }), hosp({ id: 'east', lat: 9.92, lng: 78.13 })],
      doctors: [], reports: [],
      closures: [{ lat: 9.925, lng: 78.12, radius_m: 50, expires_at: new Date(NOW + 3600000).toISOString(), reason: 'Water main repair' }],
    });
    const north = res.all.find(r => r.id === 'north')!;
    expect(north.excluded).toBe(true);
    expect(north.excludeReason).toContain('blocked hazard zone on route');
    expect(res.ranked[0].id).toBe('east');
  });

  it('accident report on route adds +6 min; hazard reports add +0.5 each', () => {
    const res = rankHospitalsTDC({
      now: NOW,
      incident: { ...scene, severity: 'moderate' },
      hospitals: [hosp({ id: 'h', lat: 9.93, lng: 78.12 })],
      doctors: [],
      reports: [
        { lat: 9.925, lng: 78.12, category: 'Accident', created_at: new Date(NOW - 10 * 60000).toISOString(), status: 'new' },
        { lat: 9.926, lng: 78.12, category: 'Pothole', created_at: new Date(NOW - 10 * 60000).toISOString(), status: 'new' },
      ],
      closures: [],
    });
    const h = res.ranked[0];
    expect(h.warnings.join(' ')).toContain('Accident report on route +6 min');
    expect(h.warnings.join(' ')).toContain('minor hazard on route +0.5 min');
    expect(h.etaHospitalMin).toBeCloseTo(h.etaSceneMin + 2.7 + 6.5, 0);
  });

  it('Golden Hour: detects breach and prefers a trauma centre over a closer PHC', () => {
    const crash = new Date(NOW - 58 * 60000).toISOString(); // 2 min left in Golden Hour
    const res = rankHospitalsTDC({
      now: NOW,
      incident: { ...scene, severity: 'moderate', timestamps: { crash } },
      hospitals: [
        hosp({ id: 'phc', trauma_level: 'PHC', lat: 9.93, lng: 78.12 }),
        hosp({ id: 'l2', lat: 9.912, lng: 78.12 }),
      ],
      doctors: [], reports: [], closures: [],
    });
    expect(res.remainingMin).toBeCloseTo(2, 0);
    expect(res.goldenHourWarning).toBe(true);
    expect(res.ranked[0].id).toBe('l2');
    expect(res.ranked[0].goldenHourBreach).toBe(true);
  });

  it('falls back to the nearest facility when everything is excluded (still marked estimated)', () => {
    const res = rankHospitalsTDC({
      now: NOW,
      incident: { ...scene, severity: 'moderate' },
      hospitals: [
        hosp({ id: 's1', lat: 9.93, last_heartbeat: NOW - 600000 }),
        hosp({ id: 's2', lat: 9.92, lng: 78.13, last_heartbeat: NOW - 600000 }),
      ],
      doctors: [], reports: [], closures: [],
    });
    expect(res.ranked.length).toBe(1);
    expect(res.ranked[0].excluded).toBe(true);
    expect(res.ranked[0].estimated).toBe(true);
    expect(res.best).not.toBeNull();
  });
});

describe('replanner hysteresis', () => {
  it('ignores a 2-minute gain', () => {
    const d = decideReplan({ hospitalId: 'h1', currentTdcMin: 12, lastChangeAt: NOW - 60000 }, [rec('h2', 10), rec('h1', 12)], [rec('h1', 12), rec('h2', 10)], NOW);
    expect(d.action).toBe('none');
  });

  it('suggests a switch for a 5-minute gain', () => {
    const d = decideReplan({ hospitalId: 'h1', currentTdcMin: 12, lastChangeAt: NOW - 60000 }, [rec('h2', 7), rec('h1', 12)], [rec('h1', 12), rec('h2', 7)], NOW);
    expect(d.action).toBe('suggest');
    if (d.action === 'suggest') {
      expect(d.hospitalId).toBe('h2');
      expect(d.gainMin).toBe(5);
    }
  });

  it('respects the 20 s cooldown after the last change', () => {
    const d = decideReplan({ hospitalId: 'h1', currentTdcMin: 12, lastChangeAt: NOW - 10000 }, [rec('h2', 5), rec('h1', 12)], [rec('h1', 12), rec('h2', 5)], NOW);
    expect(d.action).toBe('none');
  });

  it('forces a switch when the current hospital becomes invalid, even inside cooldown', () => {
    const d = decideReplan(
      { hospitalId: 'h1', currentTdcMin: 12, lastChangeAt: NOW - 5000 },
      [rec('h2', 11)],
      [rec('h1', 12, true), rec('h2', 11)],
      NOW,
    );
    expect(d.action).toBe('switch');
    if (d.action === 'switch') expect(d.hospitalId).toBe('h2');
  });

  it('switches when the assigned hospital disappears', () => {
    const d = decideReplan({ hospitalId: 'ghost', currentTdcMin: null, lastChangeAt: null }, [rec('h2', 11)], [rec('h2', 11)], NOW);
    expect(d.action).toBe('switch');
  });
});

describe('scheme eligibility rules', () => {
  it('evaluates eligible, needs_info and not_eligible fixtures', () => {
    const eligible = computeEligibility({
      snapshot: {
        aadhaar_last4: '4821', vehicle: { number: 'TN-58-AB-4821' },
        vehicle_insurance: { provider: 'ICICI Lombard', policy_no: 'MOT/2024/88112' },
        health_insurance: { provider: 'Star Health', policy_no: 'SH/2024/55410' },
      },
    });
    expect(eligible.map(e => e.status)).toEqual(['eligible', 'eligible', 'eligible', 'eligible', 'eligible', 'eligible']);

    const empty = computeEligibility({ snapshot: {} });
    const pm = empty.find(e => e.scheme === 'PM-RAHAT')!;
    expect(pm.status).toBe('needs_info');
    expect(pm.missing).toContain('aadhaar_last4');
    expect(empty.find(e => e.scheme === 'e-DAR')!.status).toBe('eligible');

    const rejected = computeEligibility({ snapshot: { vehicle_insurance: { provider: 'None', policy_no: 'x' } } });
    expect(rejected.find(e => e.scheme === 'Motor insurance')!.status).toBe('not_eligible');
    expect(rejected.find(e => e.scheme === 'Motor insurance')!.reason).toContain('No active motor insurance');
  });
});

describe('routing config timers', () => {
  it('exposes the spec timers (45 s offer window, 60 s no-accept, 90 s urgent flag, 60 s heartbeat, 5 min offline)', () => {
    expect(ROUTING.offerWindowSec).toBe(45);
    expect(ROUTING.noAcceptFlagSec).toBe(60);
    expect(ROUTING.urgentFlagSec).toBe(90);
    expect(ROUTING.heartbeatIntervalSec).toBe(60);
    expect(ROUTING.heartbeatStaleMin).toBe(5);
  });
});

describe('RPC contract on dummy backend', () => {
  beforeEach(() => { resetDemoData(); });

  it('createIncident is idempotent, broadcasts wave 1 and logs 112 + notify-on relatives only', () => {
    const input = {
      client_id: 'client-1', lat: 9.921, lng: 78.118, source: 'auto_crash' as const, severity: 'critical' as const,
      units_required: 2, crash_telemetry: { peak_g: 5.8 },
      patient_snapshot: {
        full_name: 'Test User', aadhaar_last4: '4821',
        relatives: [
          { name: 'Asha', relation: 'Wife', phone: '900001', notify: true },
          { name: 'Bala', relation: 'Brother', phone: '900002', notify: false },
          { name: 'NoPhone', relation: 'Friend', phone: '', notify: true },
        ],
      },
    };
    const inc = rpc.createIncident(input);
    expect(inc.status).toBe('Reported');
    expect(inc.broadcast?.wave).toBe(1);
    expect(inc.broadcast?.offers.length).toBe(3);
    // expired-offer timestamps are ~45 s ahead
    const expiresIn = new Date(inc.broadcast!.offers[0].expires_at).getTime() - new Date(inc.broadcast!.offers[0].offered_at).getTime();
    expect(expiresIn).toBe(45000);

    const again = rpc.createIncident(input); // duplicate retry
    expect(again.id).toBe(inc.id);
    expect(getDb<Incident[]>('incidents').filter(i => i.client_id === 'client-1').length).toBe(1);

    const notifs = listNotifications(inc.id);
    expect(notifs.filter(n => n.recipient_type === '112' && n.channel === 'call').length).toBe(1);
    const rel = notifs.filter(n => n.recipient_type === 'relative');
    expect(rel.length).toBe(1);
    expect(rel[0].recipient).toContain('Asha');
    expect(rel[0].channel).toBe('sms');
  });

  it('first accept wins; second accept is rejected; retry is idempotent', () => {
    const inc = rpc.createIncident({ lat: 9.921, lng: 78.118, source: 'auto_crash', severity: 'critical' });
    const offers = inc.broadcast!.offers;
    const now = Date.now();
    const first = rpc.acceptIncident({ incident_id: inc.id, ambulance_id: offers[0].ambulance_id, now });
    expect(first.ok).toBe(true);
    const second = rpc.acceptIncident({ incident_id: inc.id, ambulance_id: offers[1].ambulance_id, now });
    expect(second.ok).toBe(false);
    const retry = rpc.acceptIncident({ incident_id: inc.id, ambulance_id: offers[0].ambulance_id, now });
    expect(retry.ok).toBe(true);
    if (first.ok) {
      expect(first.incident.status).toBe('Dispatched');
      expect(first.incident.assigned_ambulance_ids).toEqual([offers[0].ambulance_id]);
      expect(first.incident.timestamps.dispatch).toBeTruthy();
    }
    const amb = getDb<Ambulance[]>('ambulances').find(a => a.id === offers[0].ambulance_id)!;
    expect(amb.status).toBe('assigned');
  });

  it('expired wave auto re-broadcasts to remaining idle units, never the same ones', () => {
    const inc = rpc.createIncident({ lat: 9.921, lng: 78.118, source: 'manual_sos', severity: 'moderate' });
    const wave1 = inc.broadcast!.offers.map(o => o.ambulance_id);
    const t0 = Date.now();
    const res = rpc.expireOffers({ now: t0 + 46000 });
    expect(res.expired).toBe(3);
    const after = getDb<Incident[]>('incidents').find(i => i.id === inc.id)!;
    expect(after.status).toBe('Reported');
    expect(after.broadcast?.wave).toBe(2);
    const wave2 = (after.broadcast?.offers ?? []).map(o => o.ambulance_id);
    expect(wave2.length).toBeGreaterThanOrEqual(1); // a5 is offline, so only the leftover idle unit
    for (const id of wave2) expect(wave1).not.toContain(id);
    const acc = rpc.acceptIncident({ incident_id: inc.id, ambulance_id: wave2[0], now: t0 + 46100 });
    expect(acc.ok).toBe(true);
  });

  it('declining every offer moves to the next wave', () => {
    const inc = rpc.createIncident({ lat: 9.921, lng: 78.118, source: 'manual_sos', severity: 'moderate' });
    let cur = inc;
    for (const o of inc.broadcast!.offers) {
      cur = rpc.declineIncident({ incident_id: inc.id, ambulance_id: o.ambulance_id, reason: 'On another call' });
    }
    expect(cur.broadcast?.wave).toBe(2);
    expect(cur.broadcast?.offers.length).toBe(1);
    expect(cur.broadcast?.declined?.length).toBe(3);
  });

  it('cannot_do on urgent/ critical request emits routing_invalidated; normal non-critical does not', () => {
    const events: string[] = [];
    const off = onRpcEvent(e => events.push(e.type));

    const inc = rpc.createIncident({ lat: 9.921, lng: 78.118, source: 'auto_crash', severity: 'critical' });
    const acc = rpc.acceptIncident({ incident_id: inc.id, ambulance_id: inc.broadcast!.offers[0].ambulance_id });
    expect(acc.ok).toBe(true);
    const cs = rpc.selectHospital({ incident_id: inc.id, hospital_id: 'h3', eta_min: 8 });
    expect(cs.status).toBe('incoming');
    expect(cs.identity_status).toBe('unknown');
    expect(rpc.selectHospital({ incident_id: inc.id, hospital_id: 'h3' }).id).toBe(cs.id); // idempotent

    const req = rpc.sendRequest({ case_id: cs.id, type: 'blood', detail: { units: 2 }, priority: 'urgent' });
    expect(req.status).toBe('sent');
    const ans = rpc.answerRequest({ request_id: req.id, answer: 'cannot_do', reason: 'No O- units' });
    expect(ans.status).toBe('cannot_do');
    expect(ans.reason).toBe('No O- units');
    expect(events).toContain('routing_invalidated');
    const inv = getDb<RpcEvent[]>('events').filter(e => e.type === 'routing_invalidated');
    expect(inv.length).toBe(1);
    expect(inv[0].payload.hospital_id).toBe('h3');
    expect(inv[0].payload.incident_id).toBe(inc.id);

    rpc.answerRequest({ request_id: req.id, answer: 'cannot_do', reason: 'No O- units' }); // idempotent
    expect(getDb<RpcEvent[]>('events').filter(e => e.type === 'routing_invalidated').length).toBe(1);

    // Normal priority request on a low-severity incident must NOT invalidate routing.
    const inc2 = rpc.createIncident({ lat: 9.92, lng: 78.12, source: 'manual_sos', severity: 'low' });
    const cs2 = rpc.selectHospital({ incident_id: inc2.id, hospital_id: 'h1' });
    const req2 = rpc.sendRequest({ case_id: cs2.id, type: 'ct', detail: {}, priority: 'normal' });
    rpc.answerRequest({ request_id: req2.id, answer: 'cannot_do', reason: 'CT busy' });
    expect(getDb<RpcEvent[]>('events').filter(e => e.type === 'routing_invalidated').length).toBe(1);

    // Urgent request on a low-severity incident DOES invalidate routing.
    const req3 = rpc.sendRequest({ case_id: cs2.id, type: 'blood', detail: { units: 1 }, priority: 'urgent' });
    rpc.answerRequest({ request_id: req3.id, answer: 'cannot_do', reason: 'No stock' });
    expect(getDb<RpcEvent[]>('events').filter(e => e.type === 'routing_invalidated').length).toBe(2);
    off();
  });

  it('changeHospital moves an existing case to a new hospital idempotently', () => {
    const inc = rpc.createIncident({ lat: 9.92, lng: 78.12, source: 'auto_crash', severity: 'critical' });
    const cs = rpc.selectHospital({ incident_id: inc.id, hospital_id: 'h1' });
    const moved = rpc.changeHospital({ incident_id: inc.id, hospital_id: 'h2', reason: 'No Neurosurgeon on duty', eta_min: 9 });
    expect(moved.id).toBe(cs.id);
    expect(moved.hospital_id).toBe('h2');
    expect(rpc.changeHospital({ incident_id: inc.id, hospital_id: 'h2' }).id).toBe(cs.id);
    const incAfter = getDb<Incident[]>('incidents').find(i => i.id === inc.id)!;
    expect(incAfter.assigned_hospital_id).toBe('h2');
    expect(incAfter.timestamps.hospital_changed).toBeTruthy();
    expect(getDb<RpcEvent[]>('events').some(e => e.type === 'hospital_changed')).toBe(true);
  });

  it('rejects illegal status transitions and syncs admitted → incident Admitted', () => {
    const inc = rpc.createIncident({ lat: 9.92, lng: 78.12, source: 'auto_crash', severity: 'moderate' });
    expect(() => rpc.setIncidentStatus({ incident_id: inc.id, status: 'Admitted' })).toThrow(/Invalid status transition/);
    const acc = rpc.acceptIncident({ incident_id: inc.id, ambulance_id: inc.broadcast!.offers[0].ambulance_id });
    expect(acc.ok).toBe(true);

    rpc.setIncidentStatus({ incident_id: inc.id, status: 'On Scene' });
    rpc.setIncidentStatus({ incident_id: inc.id, status: 'En Route' });
    const cs = rpc.selectHospital({ incident_id: inc.id, hospital_id: 'h2' });
    expect(() => rpc.setCaseStatus({ case_id: cs.id, status: 'discharged' })).toThrow(/Invalid case transition/);
    expect(() => rpc.setCaseStatus({ case_id: cs.id, status: 'bogus' })).toThrow();

    rpc.setCaseStatus({ case_id: cs.id, status: 'arrived' });
    rpc.setCaseStatus({ case_id: cs.id, status: 'admitted' });
    const incAfter = getDb<Incident[]>('incidents').find(i => i.id === inc.id)!;
    expect(incAfter.status).toBe('Admitted');
    expect(incAfter.timestamps.admitted).toBeTruthy();
    expect(incAfter.timestamps.er_arrival).toBeTruthy();

    rpc.setCaseStatus({ case_id: cs.id, status: 'in_treatment' });
    rpc.setCaseStatus({ case_id: cs.id, status: 'discharged' });
    const incClosed = getDb<Incident[]>('incidents').find(i => i.id === inc.id)!;
    expect(incClosed.status).toBe('Closed');
    expect(listCases('h2').some(c => c.id === cs.id && c.status === 'discharged')).toBe(true);
  });

  it('packet status is forward-only and ensurePackets is idempotent', () => {
    const inc = rpc.createIncident({ lat: 9.92, lng: 78.12, source: 'manual_sos', severity: 'moderate' });
    const pks = rpc.ensurePackets({ incident_id: inc.id, hospital_id: 'h2', schemes: ['PM-RAHAT', 'ABHA'] });
    expect(pks.length).toBe(2);
    expect(pks.every(p => p.status === 'draft')).toBe(true);
    expect(rpc.ensurePackets({ incident_id: inc.id, hospital_id: 'h2', schemes: ['PM-RAHAT', 'ABHA'] }).length).toBe(2);
    rpc.setPacketStatus({ packet_id: pks[0].id, status: 'ready' });
    rpc.setPacketStatus({ packet_id: pks[0].id, status: 'submitted' });
    expect(rpc.setPacketStatus({ packet_id: pks[0].id, status: 'submitted' }).status).toBe('submitted');
    expect(() => rpc.setPacketStatus({ packet_id: pks[0].id, status: 'draft' })).toThrow(/Invalid packet transition/);
  });

  it('accident record auto-fills, locks on discharge and accepts addenda afterwards', () => {
    const inc = rpc.createIncident({
      lat: 9.92, lng: 78.12, source: 'auto_crash', severity: 'moderate',
      patient_snapshot: { full_name: 'Arun Kumar', vehicle: { number: 'TN-58-AB-4821' } },
    });
    const cs = rpc.selectHospital({ incident_id: inc.id, hospital_id: 'h1' });
    expect(cs.identity_status).toBe('verified');
    const created = rpc.upsertAccidentRecord({
      case_id: cs.id,
      fields: { mechanism: 'Head-on', injuries: 'Fracture', police_informed: true, witnesses: [{ name: 'W1', phone: '1', statement: 'saw it' }] },
    });
    expect(created.locked).toBe(false);
    expect(created.auto_data.patient_name).toBe('Arun Kumar');
    rpc.setCaseStatus({ case_id: cs.id, status: 'arrived' });
    rpc.setCaseStatus({ case_id: cs.id, status: 'admitted' });
    rpc.setCaseStatus({ case_id: cs.id, status: 'in_treatment' });
    rpc.setCaseStatus({ case_id: cs.id, status: 'discharged' });
    const locked = getAccidentRecord(cs.id)!;
    expect(locked.locked).toBe(true);
    expect(() => rpc.upsertAccidentRecord({ case_id: cs.id, fields: { notes: 'edit' } })).toThrow(/locked/);
    const withAddendum = rpc.upsertAccidentRecord({ case_id: cs.id, addendum: 'Late lab result' });
    expect(withAddendum.addenda.length).toBe(1);
  });

  it('control can assign, reassign, add units, close roads and manage reports', () => {
    const inc = rpc.createIncident({ lat: 9.921, lng: 78.118, source: 'manual_sos', severity: 'moderate' });
    const a = rpc.assignAmbulance({ incident_id: inc.id, ambulance_id: 'a3' });
    expect(a.status).toBe('Dispatched');
    expect(a.assigned_ambulance_ids).toEqual(['a3']);
    const b = rpc.assignAmbulance({ incident_id: inc.id, ambulance_id: 'a4' });
    expect(b.assigned_ambulance_ids).toEqual(['a4']);
    const ambs = getDb<Ambulance[]>('ambulances');
    expect(ambs.find(x => x.id === 'a3')!.status).toBe('idle');
    expect(ambs.find(x => x.id === 'a4')!.status).toBe('assigned');

    const nu = rpc.addUnit({});
    expect(nu.unit_code).toBe('AMB-106');
    expect(nu.status).toBe('idle');

    const z = rpc.createHazardZone({ lat: 9.93, lng: 78.12, type: 'closure', severity: 'blocked', note: 'Test closure', duration_min: 30 });
    expect(getDb('zones').some((c: { id: string }) => c.id === z.id)).toBe(true);
    rpc.setHazardZoneStatus({ zone_id: z.id, status: 'expired' });
    expect(getDb('zones').find((c: { id: string }) => c.id === z.id)!.status).toBe('expired');

    const rep = rpc.createReport({ category: 'Pothole', description: 'Deep one', lat: 9.93, lng: 78.12 });
    expect(rep.status).toBe('new');
    expect(rpc.setReportStatus({ report_id: rep.id, status: 'resolved' }).status).toBe('resolved');
  });

  it('triage, MIST and unit location updates persist', () => {
    const inc = rpc.createIncident({ lat: 9.921, lng: 78.118, source: 'auto_crash', severity: 'moderate' });
    const t = rpc.submitTriage({
      incident_id: inc.id, triage: { avpu: 'V', hr: 118, sbp: 96, spo2: 93 }, severity: 'critical',
      shock_index: 1.23, required_specialties: ['Trauma Surgeon', 'Anaesthetist'], units_required: 2,
    });
    expect(t.severity).toBe('critical');
    expect(t.shock_index).toBe(1.23);
    expect(t.required_specialties).toEqual(['Trauma Surgeon', 'Anaesthetist']);
    const m = rpc.saveMist({ incident_id: inc.id, mist: { mechanism: '2W vs 4W', injuries: 'Head injury' } });
    expect(m.mist.mechanism).toBe('2W vs 4W');
    const moved = rpc.moveUnit({ ambulance_id: 'a1', lat: 9.99, lng: 78.19 });
    expect(moved.lat).toBe(9.99);
    expect(getDb<Ambulance[]>('ambulances').find(a => a.id === 'a1')!.lat).toBe(9.99);
  });

  it('heartbeat freshness is computed on read: 60 s pings stay online, >5 min goes offline and excludes from TDC', () => {
    const hb = rpc.hospitalHeartbeat({ hospital_id: 'h6', now: NOW });
    expect(hb.last_heartbeat).toBe(new Date(NOW).toISOString());
    expect(isHeartbeatFresh(hb.last_heartbeat, NOW + 5 * 60000)).toBe(true);
    expect(isHeartbeatFresh(hb.last_heartbeat, NOW + 5 * 60000 + 1)).toBe(false);
    expect(isHeartbeatFresh(hb.last_heartbeat, NOW + 4 * 60000)).toBe(true);

    const rankAt = (now: number) => rankHospitalsTDC({
      now,
      incident: { lat: 9.92, lng: 78.12, severity: 'moderate' },
      hospitals: getDb<Hospital[]>('hospitals').map(h => ({
        ...h,
        last_heartbeat: typeof h.last_heartbeat === 'number' ? h.last_heartbeat : Date.parse(h.last_heartbeat),
      })) as unknown as HospitalLike[],
      doctors: [], reports: [], closures: [],
    });
    expect(rankAt(NOW + 4 * 60000).all.find(r => r.id === 'h6')!.excluded).toBe(false);
    expect(rankAt(NOW + 5 * 60000 + 1000).all.find(r => r.id === 'h6')!.excludeReason).toBe('excluded: stale heartbeat');
  });

  it('readiness changes persist, are idempotent, re-rank TDC live and invalidate critical en-route cases', () => {
    const off = onRpcEvent(() => {});
    const inv = () => getDb<RpcEvent[]>('events').filter(e => e.type === 'routing_invalidated');
    const readinessEvents = () => getDb<RpcEvent[]>('events').filter(e => e.type === 'hospital_readiness');

    rpc.hospitalHeartbeat({ hospital_id: 'h3', now: NOW });
    const inc = rpc.createIncident({
      lat: 9.921, lng: 78.118, source: 'auto_crash', severity: 'critical',
      required_specialties: ['Trauma Surgeon', 'Neurosurgeon'],
    });
    const acc = rpc.acceptIncident({ incident_id: inc.id, ambulance_id: inc.broadcast!.offers[0].ambulance_id, now: NOW });
    expect(acc.ok).toBe(true);
    const cs = rpc.selectHospital({ incident_id: inc.id, hospital_id: 'h3', eta_min: 8, now: NOW });
    expect(cs.status).toBe('incoming');

    // Toggle CT off: persisted, logged, critical incoming case invalidated.
    const h3a = rpc.updateHospitalReadiness({ hospital_id: 'h3', patch: { ct_ready: false }, now: NOW });
    expect(h3a.ct_ready).toBe(false);
    expect(getDb<Hospital[]>('hospitals').find(h => h.id === 'h3')!.ct_ready).toBe(false);
    expect(readinessEvents().length).toBe(1);
    expect(inv().length).toBe(1);
    expect(inv()[0].payload).toMatchObject({ incident_id: inc.id, hospital_id: 'h3', reason: 'CT not ready', source: 'readiness' });

    // Same patch again is a no-op (no extra events/audits).
    rpc.updateHospitalReadiness({ hospital_id: 'h3', patch: { ct_ready: false }, now: NOW + 1000 });
    expect(readinessEvents().length).toBe(1);
    expect(inv().length).toBe(1);

    // ICU beds to 0 hard-excludes h3 for the critical incident on live re-rank.
    rpc.updateHospitalReadiness({ hospital_id: 'h3', patch: { icu_beds: 0 }, now: NOW });
    expect(inv().length).toBe(2);
    expect(inv()[1].payload.reason).toBe('No ICU bed');
    const ranked = rankHospitalsTDC({
      now: NOW,
      incident: inc,
      hospitals: getDb<Hospital[]>('hospitals').map(h => ({
        ...h,
        last_heartbeat: typeof h.last_heartbeat === 'number' ? h.last_heartbeat : Date.parse(h.last_heartbeat),
      })) as unknown as HospitalLike[],
      doctors: getDb<DoctorLike[]>('doctors'),
      reports: [], closures: [],
    });
    expect(ranked.all.find(r => r.id === 'h3')!.excluded).toBe(true);
    expect(ranked.all.find(r => r.id === 'h3')!.excludeReason).toBe('excluded: no ICU bed');

    // Doctors on duty: dropping a required specialty to 0 invalidates; dropping an unrequired one does not.
    const doc0 = rpc.setDoctorCount({ hospital_id: 'h3', specialty: 'Neurosurgeon', available_count: 0, now: NOW });
    expect(doc0.available_count).toBe(0);
    expect(inv().length).toBe(3);
    expect(inv()[2].payload.reason).toBe('No Neurosurgeon on duty');
    rpc.setDoctorCount({ hospital_id: 'h3', specialty: 'Neurosurgeon', available_count: 0, now: NOW }); // idempotent
    expect(inv().length).toBe(3);
    rpc.setDoctorCount({ hospital_id: 'h3', specialty: 'Orthopaedic', available_count: 0, now: NOW });
    expect(inv().length).toBe(3);
    const docBack = rpc.setDoctorCount({ hospital_id: 'h3', specialty: 'Neurosurgeon', available_count: 1, now: NOW });
    expect(docBack.available_count).toBe(1);
    expect(getDb<DoctorLike[]>('doctors').find(d => d.hospital_id === 'h3' && d.specialty === 'Neurosurgeon')!.available_count).toBe(1);

    // A moderate incoming case never triggers routing invalidation on readiness loss.
    const inc2 = rpc.createIncident({ lat: 9.92, lng: 78.12, source: 'manual_sos', severity: 'moderate', now: NOW } as any);
    rpc.selectHospital({ incident_id: inc2.id, hospital_id: 'h4', now: NOW });
    rpc.updateHospitalReadiness({ hospital_id: 'h4', patch: { blood_ready: false, icu_beds: 0 }, now: NOW });
    expect(getDb<Hospital[]>('hospitals').find(h => h.id === 'h4')!.icu_beds).toBe(0);
    expect(inv().length).toBe(3);
    off();
  });

  it('seedDemoCases seeds the hospital demo cases idempotently', async () => {
    const { seedDemoCases } = await import('../devseed');
    const h1 = seedDemoCases('h1');
    expect(h1.length).toBe(1);
    expect(seedDemoCases('h1').length).toBe(1);
    const reqs = listRequests(h1[0].id);
    expect(reqs.length).toBe(3);
    expect(reqs.some(r => r.type === 'blood' && r.priority === 'urgent')).toBe(true);
    const h2 = seedDemoCases('h2');
    expect(h2[0].status).toBe('admitted');
    const h3 = seedDemoCases('h3');
    expect(h3.length).toBe(1);
  });
});

describe('PDF documents', () => {
  it('builds accident record and scheme packet PDFs', async () => {
    const ar = await buildAccidentRecordPdf({
      caseId: 'case-1', incidentId: 'inc-1', hospitalName: 'Govt. Rajaji Hospital', patientName: 'Arun Kumar',
      record: {
        auto_data: { crash_time: new Date(NOW).toISOString(), lat: 9.92, lng: 78.12, triage: { avpu: 'V' }, telemetry: { peak_g: 5.8 }, vehicle: { number: 'TN-58-AB-4821' } },
        mechanism: 'Head-on', injuries: 'Fracture', police_informed: true, notes: 'Stable — ₹1000 advance waived',
        witnesses: [{ name: 'W1', phone: '1', statement: 'saw it' }], locked: true, addenda: [{ text: 'Late lab', by: 'Dr. X', at: new Date(NOW).toISOString() }],
      },
    });
    expect(pdfMagic(ar)).toBe('%PDF-');
    expect(ar.length).toBeGreaterThan(800);

    const elig = computeEligibility({ snapshot: { aadhaar_last4: '4821', vehicle_insurance: { provider: 'None', policy_no: '' } } });
    const sp = await buildSchemePacketPdf({
      incidentId: 'inc-1', hospitalName: 'Govt. Rajaji Hospital', patientName: 'Arun Kumar',
      eligibility: elig, packetStatuses: { 'PM-RAHAT': 'ready' }, snapshot: { aadhaar_last4: '4821' },
    });
    expect(pdfMagic(sp)).toBe('%PDF-');
    expect(sp.length).toBeGreaterThan(800);

    const simple = await buildPdf({ title: 'Test → ₹', sections: [{ heading: 'One', lines: ['hello world'] }] });
    expect(pdfMagic(simple)).toBe('%PDF-');
  });
});
