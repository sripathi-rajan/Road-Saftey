// Demo case seeding for the hospital app (dummy backend). Idempotent per hospital.
'use client';
import { getDb } from './db';
import { rpc } from './rpc';
import type { PatientCase } from './types';

export function seedDemoCases(hospitalId: string): PatientCase[] {
  const existing = () => getDb<PatientCase[]>('cases').filter(c => c.hospital_id === hospitalId);
  if (existing().length) return existing();

  const trySelect = (incident_id: string, eta_min: number): PatientCase | null => {
    try { return rpc.selectHospital({ incident_id, hospital_id: hospitalId, eta_min }); } catch { return null; }
  };

  if (hospitalId === 'h1') {
    // Critical crash en route to Govt. Rajaji Hospital — trauma team requests from the ambulance.
    const c = trySelect('inc-8f3a21', 12);
    if (c) {
      try { rpc.sendRequest({ case_id: c.id, type: 'blood', detail: { blood_group: 'O+', units: 2 }, priority: 'urgent' }); } catch { /* */ }
      try { rpc.sendRequest({ case_id: c.id, type: 'ct', detail: { region: 'Head' }, priority: 'normal' }); } catch { /* */ }
      try { rpc.sendRequest({ case_id: c.id, type: 'specialist', detail: { specialty: 'Neurosurgeon' }, priority: 'urgent' }); } catch { /* */ }
    }
  }

  if (hospitalId === 'h3') {
    // Moderate crash arriving at Meenakshi Mission.
    const c = trySelect('inc-77be04', 6);
    if (c) {
      try { rpc.sendRequest({ case_id: c.id, type: 'blood', detail: { blood_group: 'A-', units: 2, standby: true }, priority: 'normal' }); } catch { /* */ }
      try { rpc.sendRequest({ case_id: c.id, type: 'ct', detail: { region: 'Pelvis' }, priority: 'normal' }); } catch { /* */ }
    }
  }

  if (hospitalId === 'h2') {
    // Low-severity patient already admitted at MRI Hospital.
    const c = trySelect('inc-4d0e11', 4);
    if (c) {
      try { rpc.setCaseStatus({ case_id: c.id, status: 'arrived' }); } catch { /* */ }
      try { rpc.setCaseStatus({ case_id: c.id, status: 'admitted' }); } catch { /* */ }
      try { rpc.sendRequest({ case_id: c.id, type: 'icu_bed', detail: { note: 'Observation for 24h' }, priority: 'normal' }); } catch { /* */ }
    }
  }

  return existing();
}
