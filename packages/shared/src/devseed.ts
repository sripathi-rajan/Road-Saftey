// Dev-only fake ambulance: seeds patient_cases + requests so the hospital
// portal demo runs end-to-end without the ambulance app (A2).
'use client';
import { rpc, listCases, listRequests } from './rpc';
import { INCIDENTS } from './mock';

let seeded = false;

export async function seedDemoCases(hospitalId: string) {
  if (typeof window === 'undefined' || seeded) return;
  if (listCases().length) { seeded = true; return; }
  seeded = true;
  const inc = INCIDENTS[0]; // critical 2W crash
  const c = await rpc.selectHospital({ incident_id: inc.id, hospital_id: hospitalId });
  if (!c) return;
  await rpc.sendRequest({ case_id: c.id, type: 'blood', detail: { group: 'O+', units: 2 }, priority: 'urgent' });
  await rpc.sendRequest({ case_id: c.id, type: 'ct', detail: {}, priority: 'normal' });
  await rpc.sendRequest({ case_id: c.id, type: 'specialist', detail: { specialty: 'Neurosurgeon' }, priority: 'urgent' });
  // second case further along
  const inc2 = INCIDENTS[2];
  const c2 = await rpc.selectHospital({ incident_id: inc2.id, hospital_id: hospitalId });
  if (c2) {
    await rpc.sendRequest({ case_id: c2.id, type: 'icu_bed', detail: {}, priority: 'normal' });
    await rpc.setCaseStatus({ case_id: c2.id, status: 'arrived' });
    await rpc.setCaseStatus({ case_id: c2.id, status: 'admitted' });
  }
}
