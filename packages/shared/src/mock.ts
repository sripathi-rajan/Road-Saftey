// Seed dataset — Madurai area. Dummy (client-side) backend: persisted into localStorage by db.ts.
import type { HazardZone } from './types';

const ago = (min: number) => new Date(Date.now() - min * 60000).toISOString();

export const HOSPITALS = [
  { id: 'h1', name: 'Govt. Rajaji Hospital', lat: 9.939, lng: 78.121, trauma_level: 'L1', icu_beds: 24, ventilators: 12, ot_ready: true, ct_ready: true, blood_ready: true, pm_rahat_active: true, last_heartbeat: Date.now() - 60000 },
  { id: 'h2', name: 'MRI Hospital', lat: 9.919, lng: 78.109, trauma_level: 'L1', icu_beds: 30, ventilators: 16, ot_ready: true, ct_ready: true, blood_ready: true, pm_rahat_active: true, last_heartbeat: Date.now() - 120000 },
  { id: 'h3', name: 'Meenakshi Mission', lat: 9.931, lng: 78.133, trauma_level: 'L2', icu_beds: 12, ventilators: 6, ot_ready: true, ct_ready: true, blood_ready: false, pm_rahat_active: true, last_heartbeat: Date.now() - 30000 },
  { id: 'h4', name: 'Devadoss Multispeciality', lat: 9.910, lng: 78.135, trauma_level: 'L2', icu_beds: 8, ventilators: 4, ot_ready: true, ct_ready: false, blood_ready: true, pm_rahat_active: false, last_heartbeat: Date.now() - 240000 },
  { id: 'h5', name: 'Anna Medical College PHC', lat: 9.945, lng: 78.095, trauma_level: 'PHC', icu_beds: 2, ventilators: 1, ot_ready: false, ct_ready: false, blood_ready: false, pm_rahat_active: false, last_heartbeat: Date.now() - 40000 },
  { id: 'h6', name: 'Koodal Alagappa Hospital', lat: 9.895, lng: 78.155, trauma_level: 'PHC', icu_beds: 1, ventilators: 0, ot_ready: false, ct_ready: false, blood_ready: true, pm_rahat_active: false, last_heartbeat: Date.now() - 3600000 },
];

export const DOCTORS: { hospital_id: string; specialty: string; available_count: number; shift_end?: string }[] =
  ['h1', 'h2', 'h3', 'h4'].flatMap(h => [
    { hospital_id: h, specialty: 'Trauma Surgeon', available_count: 1 },
    { hospital_id: h, specialty: 'Orthopaedic', available_count: 2 },
    { hospital_id: h, specialty: 'Neurosurgeon', available_count: h === 'h4' ? 0 : 1 },
    { hospital_id: h, specialty: 'Anaesthetist', available_count: 2 },
    { hospital_id: h, specialty: 'Emergency Physician', available_count: 2 },
  ]).concat(['h5', 'h6'].flatMap(h => [
    { hospital_id: h, specialty: 'Emergency Physician', available_count: 1 },
    ...(h === 'h5' ? [{ hospital_id: h, specialty: 'Anaesthetist', available_count: 1 }] : []),
  ]));

export const AMBULANCES = [
  { id: 'a1', unit_code: 'AMB-101', type: 'ALS', driver_id: 'd1', driver_name: 'R. Kumar', lat: 9.928, lng: 78.115, status: 'idle' },
  { id: 'a2', unit_code: 'AMB-102', type: 'ALS', driver_id: 'd2', driver_name: 'S. Devi', lat: 9.935, lng: 78.128, status: 'idle' },
  { id: 'a3', unit_code: 'AMB-103', type: 'ALS', driver_id: 'd3', driver_name: 'M. Khan', lat: 9.915, lng: 78.120, status: 'idle' },
  { id: 'a4', unit_code: 'AMB-104', type: 'BLS', driver_id: 'd4', driver_name: 'P. Nair', lat: 9.930, lng: 78.105, status: 'idle' },
  { id: 'a5', unit_code: 'AMB-105', type: 'BLS', driver_id: 'd5', driver_name: 'A. Joseph', lat: 9.900, lng: 78.140, status: 'offline' },
];

const vehicleArun = { number: 'TN-58-AB-4821', make_model: 'Honda Activa 6G' };
const insArun = { provider: 'ICICI Lombard', policy_no: 'MOT/2024/88112', expiry: '2027-03-31' };
const healthArun = { provider: 'Star Health', policy_no: 'SH/2024/55410', sum_insured: '₹5 lakh' };

export const INCIDENTS = [
  {
    id: 'inc-8f3a21', user_id: 'u1', lat: 9.921, lng: 78.118, accuracy: 8, source: 'auto_crash', status: 'Dispatched',
    severity: 'critical', units_required: 2, victims_count: 1,
    triage: { avpu: 'V', airway: 'clear', bleeding: 'controlled', hr: 102, sbp: 110, spo2: 96 },
    shock_index: 0.93, mist: {}, assigned_ambulance_ids: ['a1'], assigned_hospital_id: 'h1',
    required_specialties: ['Trauma Surgeon', 'Neurosurgeon', 'Emergency Physician'],
    timestamps: { crash: ago(14), dispatch: ago(12) },
    patient_snapshot: {
      full_name: 'Arun Kumar', blood_group: 'O+', aadhaar_last4: '4821', conditions: 'None', allergies: 'Penicillin', medications: 'None',
      relatives: [{ name: 'Kavitha Kumar', relation: 'Wife', phone: '+91 98xxx x210', notify: true }],
      vehicle: vehicleArun, vehicle_insurance: insArun, health_insurance: healthArun,
    },
    crash_telemetry: { peak_g: 5.8, rotation_delta: 3.1, speed_before: 62, speed_after: 0 },
    created_at: ago(14), updated_at: ago(12),
  },
  {
    id: 'inc-2c91d0', user_id: 'u2', lat: 9.947, lng: 78.110, accuracy: 12, source: 'manual_sos', status: 'Reported',
    severity: 'moderate', units_required: 1, victims_count: 2,
    triage: {}, shock_index: null, mist: {}, assigned_ambulance_ids: [], assigned_hospital_id: null,
    required_specialties: ['Emergency Physician'],
    timestamps: { crash: ago(3) },
    patient_snapshot: {
      full_name: 'Meena S', blood_group: 'B+', aadhaar_last4: '9034', conditions: 'Asthma', allergies: 'None', medications: 'Inhaler',
      relatives: [{ name: 'Ravi S', relation: 'Father', phone: '+91 97xxx x552', notify: true }],
      vehicle: {}, vehicle_insurance: {}, health_insurance: {},
    },
    crash_telemetry: {}, created_at: ago(3), updated_at: ago(3),
  },
  {
    id: 'inc-77be04', user_id: 'u3', lat: 9.905, lng: 78.130, accuracy: 10, source: 'auto_crash', status: 'En Route',
    severity: 'moderate', units_required: 1, victims_count: 1,
    triage: { avpu: 'A', airway: 'clear', bleeding: 'none', hr: 88, sbp: 124, spo2: 98 },
    shock_index: 0.71, mist: { mechanism: '4W collision', injuries: 'Right leg fracture', signs: 'HR 88 SBP 124 SpO2 98 SI 0.71', treatment: 'Splint, IV' },
    assigned_ambulance_ids: ['a4'], assigned_hospital_id: 'h3',
    required_specialties: ['Orthopaedic', 'Emergency Physician'],
    timestamps: { crash: ago(32), dispatch: ago(30), on_scene: ago(24), pickup: ago(18) },
    patient_snapshot: {
      full_name: 'Vikram R', blood_group: 'A-', aadhaar_last4: '2210', conditions: 'None', allergies: 'None', medications: 'None',
      relatives: [{ name: 'Anitha R', relation: 'Mother', phone: '+91 90xxx x118', notify: true }],
      vehicle: {}, vehicle_insurance: {}, health_insurance: {},
    },
    crash_telemetry: { peak_g: 4.6, rotation_delta: 2.8, speed_before: 48, speed_after: 0 },
    created_at: ago(32), updated_at: ago(18),
  },
  {
    id: 'inc-4d0e11', user_id: null, lat: 9.933, lng: 78.121, accuracy: 9, source: 'auto_crash', status: 'Admitted',
    severity: 'low', units_required: 1, victims_count: 1,
    triage: { avpu: 'A', airway: 'clear', bleeding: 'none', hr: 82, sbp: 128, spo2: 99 },
    shock_index: 0.64, mist: { mechanism: '2W skid', injuries: 'Road rash, wrist sprain', signs: 'HR 82 SBP 128 SpO2 99 SI 0.64', treatment: 'Dressing, sling' },
    assigned_ambulance_ids: ['a3'], assigned_hospital_id: 'h2',
    required_specialties: ['Emergency Physician'],
    timestamps: { crash: ago(48), dispatch: ago(46), on_scene: ago(41), pickup: ago(36), er_arrival: ago(27), admitted: ago(20) },
    patient_snapshot: {
      full_name: 'Lakshmi N', blood_group: 'O-', aadhaar_last4: '7734', conditions: 'None', allergies: 'None', medications: 'None',
      relatives: [{ name: 'Ganesh N', relation: 'Brother', phone: '+91 98xxx x401', notify: true }],
      vehicle: { number: 'TN-58-CD-1190', make_model: 'TVS Jupiter' },
      vehicle_insurance: { provider: 'New India Assurance', policy_no: 'NIA/24/11907', expiry: '2026-12-31' },
      health_insurance: {},
    },
    crash_telemetry: { peak_g: 3.4, rotation_delta: 2.1, speed_before: 38, speed_after: 0 },
    created_at: ago(48), updated_at: ago(20),
  },
  {
    id: 'inc-9a55c2', user_id: null, lat: 9.912, lng: 78.141, accuracy: 14, source: 'manual_sos', status: 'Closed',
    severity: 'low', units_required: 1, victims_count: 1,
    triage: { avpu: 'A', airway: 'clear', bleeding: 'none', hr: 76, sbp: 122, spo2: 98 },
    shock_index: 0.62, mist: { mechanism: 'Pedestrian trip', injuries: 'Minor abrasions', signs: 'HR 76 SBP 122 SpO2 98 SI 0.62', treatment: 'First aid' },
    assigned_ambulance_ids: ['a2'], assigned_hospital_id: 'h3',
    required_specialties: ['Emergency Physician'],
    timestamps: { crash: ago(186), dispatch: ago(184), on_scene: ago(179), pickup: ago(174), er_arrival: ago(165), admitted: ago(150), closed: ago(120) },
    patient_snapshot: {
      full_name: 'Suresh M', blood_group: 'B+', aadhaar_last4: '1042', conditions: 'Hypertension', allergies: 'None', medications: 'Amlodipine 5mg',
      relatives: [], vehicle: {}, vehicle_insurance: {}, health_insurance: {},
    },
    crash_telemetry: {}, created_at: ago(186), updated_at: ago(120),
  },
];

export const REPORTS = [
  { id: 'r1', user_id: 'u1', category: 'Pothole', description: 'Large pothole near Periyar bus stand, cars swerving', status: 'new', lat: 9.936, lng: 78.122, photo_url: null, created_at: ago(28) },
  { id: 'r2', user_id: null, category: 'Signal fault', description: 'Traffic signal dead at 4-way junction', status: 'reviewed', lat: 9.905, lng: 78.130, photo_url: null, created_at: ago(180) },
  { id: 'r3', user_id: null, category: 'Road hazard', description: 'Fallen tree branch blocking half the road', status: 'resolved', lat: 9.952, lng: 78.088, photo_url: null, created_at: ago(1560) },
  { id: 'r4', user_id: 'u2', category: 'Accident', description: 'Two-wheeler skid near Mattuthavani, oil spill on road', status: 'new', lat: 9.948, lng: 78.112, photo_url: null, created_at: ago(18) },
  { id: 'r5', user_id: null, category: 'Pothole', description: 'Deep pothole on bypass service road', status: 'reviewed', lat: 9.919, lng: 78.104, photo_url: null, created_at: ago(320) },
  { id: 'r6', user_id: null, category: 'Other', description: 'Street light not working on bridge approach', status: 'resolved', lat: 9.926, lng: 78.136, photo_url: null, created_at: ago(2400) },
  { id: 'r7', user_id: null, category: 'Signal fault', description: 'Signal blinking yellow at school zone', status: 'resolved', lat: 9.940, lng: 78.115, photo_url: null, created_at: ago(2880) },
  { id: 'r8', user_id: 'u3', category: 'Road hazard', description: 'Open manhole cover in middle lane', status: 'new', lat: 9.901, lng: 78.126, photo_url: null, created_at: ago(42) },
  { id: 'r9', user_id: null, category: 'Accident', description: 'Auto rickshaw toppled at roundabout', status: 'resolved', lat: 9.929, lng: 78.108, photo_url: null, created_at: ago(960) },
  { id: 'r10', user_id: null, category: 'Pothole', description: 'Pothole cluster near railway underpass', status: 'resolved', lat: 9.944, lng: 78.131, photo_url: null, created_at: ago(1920) },
];

/** Seed hazard zones — evaluated lazily so starts_at/ends_at are relative to load time. */
export const hazardZoneSeeds = (): HazardZone[] => [
  { id: 'hz1', type: 'festival', lat: 9.9255, lng: 78.1195, radius_m: 300, severity: 'slow', note: 'Temple festival procession — expect heavy traffic', starts_at: ago(-60), ends_at: ago(-300), source: 'control', status: 'active', created_by: 'control', created_at: ago(70) },
  { id: 'hz2', type: 'road_work', lat: 9.934, lng: 78.127, radius_m: 120, severity: 'advisory', note: 'Road resurfacing — single lane open', starts_at: ago(-120), ends_at: ago(-1440), source: 'control', status: 'active', created_by: 'control', created_at: ago(130) },
  { id: 'hz3', type: 'heavy_traffic', lat: 9.918, lng: 78.112, radius_m: 250, severity: 'slow', note: 'Market day congestion near bus stand', starts_at: ago(-30), ends_at: ago(-120), source: 'control', status: 'active', created_by: 'control', created_at: ago(40) },
  { id: 'hz4', type: 'closure', lat: 9.9295, lng: 78.1245, radius_m: 70, severity: 'blocked', note: 'Water main repair — road blocked', starts_at: ago(-300), ends_at: ago(-600), source: 'control', status: 'active', created_by: 'control', created_at: ago(310) },
];

export const PACKETS = [
  { id: 'pk1', incident_id: 'inc-77be04', hospital_id: 'h3', scheme: 'PM-RAHAT', status: 'ready', updated_at: ago(20) },
  { id: 'pk2', incident_id: 'inc-77be04', hospital_id: 'h3', scheme: 'ABHA', status: 'submitted', updated_at: ago(16) },
  { id: 'pk3', incident_id: 'inc-77be04', hospital_id: 'h3', scheme: 'TMS 2.0', status: 'ready', updated_at: ago(15) },
  { id: 'pk4', incident_id: 'inc-77be04', hospital_id: 'h3', scheme: 'e-DAR', status: 'submitted', updated_at: ago(14) },
  { id: 'pk5', incident_id: 'inc-8f3a21', hospital_id: 'h1', scheme: 'ABHA', status: 'ready', updated_at: ago(6) },
  { id: 'pk6', incident_id: 'inc-4d0e11', hospital_id: 'h2', scheme: 'PM-RAHAT', status: 'submitted', updated_at: ago(18) },
];

export const NOTIFICATIONS = [
  { id: 'n1', incident_id: 'inc-8f3a21', recipient_type: '112', recipient: '112 Emergency Control', channel: 'call', status: 'sent', created_at: ago(14) },
  { id: 'n2', incident_id: 'inc-8f3a21', recipient_type: 'relative', recipient: 'Kavitha Kumar (+91 98xxx x210)', channel: 'sms', status: 'sent', created_at: ago(14) },
  { id: 'n3', incident_id: 'inc-8f3a21', recipient_type: 'ambulance', recipient: 'AMB-101 driver', channel: 'push', status: 'sent', created_at: ago(14) },
  { id: 'n4', incident_id: 'inc-8f3a21', recipient_type: 'hospital', recipient: 'Govt. Rajaji Hospital ER', channel: 'push', status: 'sent', created_at: ago(12) },
  { id: 'n5', incident_id: 'inc-2c91d0', recipient_type: '112', recipient: '112 Emergency Control', channel: 'call', status: 'sent', created_at: ago(3) },
  { id: 'n6', incident_id: 'inc-2c91d0', recipient_type: 'relative', recipient: 'Ravi S (+91 97xxx x552)', channel: 'sms', status: 'mock', created_at: ago(3) },
  { id: 'n7', incident_id: 'inc-77be04', recipient_type: 'relative', recipient: 'Anitha R (+91 90xxx x118)', channel: 'sms', status: 'sent', created_at: ago(32) },
  { id: 'n8', incident_id: 'inc-77be04', recipient_type: 'hospital', recipient: 'Meenakshi Mission ER', channel: 'push', status: 'sent', created_at: ago(30) },
];

export const PREPARATIONS = [
  { incident_id: 'inc-8f3a21', item: 'blood_standby', status: 'ready' },
  { incident_id: 'inc-8f3a21', item: 'ct', status: 'pending' },
  { incident_id: 'inc-8f3a21', item: 'icu_bed', status: 'pending' },
  { incident_id: 'inc-8f3a21', item: 'specialist_alert', status: 'ready' },
  { incident_id: 'inc-8f3a21', item: 'scheme_preauth', status: 'pending' },
  { incident_id: 'inc-77be04', item: 'blood_standby', status: 'ready' },
  { incident_id: 'inc-77be04', item: 'ot', status: 'pending' },
  { incident_id: 'inc-77be04', item: 'ct', status: 'ready' },
];

/** audit_logs seeded from incident timestamps */
export const SEED_AUDITS = INCIDENTS.flatMap(i => {
  const map: [string, string, string][] = [
    ['crash', 'citizen', i.source === 'auto_crash' ? 'Crash detected — SOS escalated' : 'Manual SOS triggered'],
    ['dispatch', 'control', i.assigned_ambulance_ids?.[0] ? `Dispatched ${AMBULANCES.find(a => a.id === i.assigned_ambulance_ids[0])?.unit_code ?? 'unit'}` : 'Dispatched unit'],
    ['on_scene', 'ambulance', 'On scene'],
    ['pickup', 'ambulance', 'Patient picked up'],
    ['er_arrival', 'ambulance', 'Arrived at ER'],
    ['admitted', 'hospital', 'Patient admitted'],
    ['closed', 'control', 'Incident closed'],
  ];
  return map.filter(([k]) => (i.timestamps as Record<string, string>)[k]).map(([k, role, action]) => ({
    id: `au-${i.id}-${k}`, incident_id: i.id, role, action, created_at: (i.timestamps as Record<string, string>)[k],
  }));
});
