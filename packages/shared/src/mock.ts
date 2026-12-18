// Mock dataset — Madurai area. Swap for Supabase later.
export const HOSPITALS = [
  { id: 'h1', name: 'Govt. Rajaji Hospital', lat: 9.939, lng: 78.121, trauma_level: 'L1', icu_beds: 24, ot_ready: true, ct_ready: true, blood_ready: true, pm_rahat_active: true, last_heartbeat: Date.now() - 60000 },
  { id: 'h2', name: 'MRI Hospital', lat: 9.919, lng: 78.109, trauma_level: 'L1', icu_beds: 30, ot_ready: true, ct_ready: true, blood_ready: true, pm_rahat_active: true, last_heartbeat: Date.now() - 120000 },
  { id: 'h3', name: 'Meenakshi Mission', lat: 9.931, lng: 78.133, trauma_level: 'L2', icu_beds: 12, ot_ready: true, ct_ready: true, blood_ready: false, pm_rahat_active: true, last_heartbeat: Date.now() - 30000 },
  { id: 'h4', name: 'Devadoss Multispeciality', lat: 9.910, lng: 78.135, trauma_level: 'L2', icu_beds: 8, ot_ready: true, ct_ready: false, blood_ready: true, pm_rahat_active: false, last_heartbeat: Date.now() - 240000 },
  { id: 'h5', name: 'Anna Medical College PHC', lat: 9.945, lng: 78.095, trauma_level: 'PHC', icu_beds: 2, ot_ready: false, ct_ready: false, blood_ready: false, pm_rahat_active: false, last_heartbeat: Date.now() - 40000 },
  { id: 'h6', name: 'Koodal Alagappa Hospital', lat: 9.895, lng: 78.155, trauma_level: 'PHC', icu_beds: 1, ot_ready: false, ct_ready: false, blood_ready: true, pm_rahat_active: false, last_heartbeat: Date.now() - 3600000 },
];

export const DOCTORS: { hospital_id: string; specialty: string; available_count: number }[] =
  ['h1', 'h2', 'h3', 'h4'].flatMap(h => [
    { hospital_id: h, specialty: 'Trauma Surgeon', available_count: 1 },
    { hospital_id: h, specialty: 'Orthopedic', available_count: 2 },
    { hospital_id: h, specialty: 'Neurosurgeon', available_count: h === 'h4' ? 0 : 1 },
    { hospital_id: h, specialty: 'Anesthetist', available_count: 2 },
    { hospital_id: h, specialty: 'Emergency Physician', available_count: 2 },
  ]).concat(['h5', 'h6'].flatMap(h => [
    { hospital_id: h, specialty: 'Emergency Physician', available_count: 1 },
    { hospital_id: h, specialty: 'Anesthetist', available_count: 1 },
  ]));

export const AMBULANCES = [
  { id: 'a1', unit_code: 'AMB-101', type: 'ALS', driver_name: 'R. Kumar', lat: 9.928, lng: 78.115, status: 'idle' },
  { id: 'a2', unit_code: 'AMB-102', type: 'ALS', driver_name: 'S. Devi', lat: 9.935, lng: 78.128, status: 'idle' },
  { id: 'a3', unit_code: 'AMB-103', type: 'ALS', driver_name: 'M. Khan', lat: 9.915, lng: 78.120, status: 'idle' },
  { id: 'a4', unit_code: 'AMB-104', type: 'BLS', driver_name: 'P. Nair', lat: 9.930, lng: 78.105, status: 'idle' },
  { id: 'a5', unit_code: 'AMB-105', type: 'BLS', driver_name: 'A. Joseph', lat: 9.900, lng: 78.140, status: 'offline' },
];

export const INCIDENTS = [
  {
    id: 'inc-8f3a21', lat: 9.921, lng: 78.118, source: 'auto_crash', status: 'Dispatched',
    severity: 'critical', units_required: 2, victims_count: 1,
    triage: { avpu: 'V', airway: 'clear', bleeding: 'controlled', hr: 102, sbp: 110, spo2: 96 },
    shock_index: 0.93, mist: {}, assigned_ambulance_ids: ['a1'], assigned_hospital_id: 'h1',
    required_specialties: ['Trauma Surgeon', 'Neurosurgeon', 'Emergency Physician'],
    timestamps: { crash: new Date(Date.now() - 14 * 60000).toISOString(), dispatch: new Date(Date.now() - 12 * 60000).toISOString() },
    patient_snapshot: { full_name: 'Arun Kumar', blood_group: 'O+', aadhaar_last4: '4821', conditions: 'None', allergies: 'Penicillin', medications: 'None' },
    crash_telemetry: { peak_g: 5.8, rotation_delta: 3.1, speed_before: 62, speed_after: 0 },
    created_at: new Date(Date.now() - 14 * 60000).toISOString(),
  },
  {
    id: 'inc-2c91d0', lat: 9.947, lng: 78.110, source: 'manual_sos', status: 'Reported',
    severity: 'moderate', units_required: 1, victims_count: 2,
    triage: {}, shock_index: null, mist: {}, assigned_ambulance_ids: [], assigned_hospital_id: null,
    required_specialties: ['Emergency Physician'],
    timestamps: { crash: new Date(Date.now() - 3 * 60000).toISOString() },
    patient_snapshot: { full_name: 'Meena S', blood_group: 'B+', aadhaar_last4: '9034', conditions: 'Asthma', allergies: 'None', medications: 'Inhaler' },
    crash_telemetry: {}, created_at: new Date(Date.now() - 3 * 60000).toISOString(),
  },
  {
    id: 'inc-77be04', lat: 9.905, lng: 78.130, source: 'auto_crash', status: 'En Route',
    severity: 'moderate', units_required: 1, victims_count: 1,
    triage: { avpu: 'A', airway: 'clear', bleeding: 'none', hr: 88, sbp: 124, spo2: 98 },
    shock_index: 0.71, mist: { mechanism: '4W collision', injuries: 'Right leg fracture', signs: 'HR 88 SBP 124 SpO2 98 SI 0.71', treatment: 'Splint, IV' },
    assigned_ambulance_ids: ['a4'], assigned_hospital_id: 'h3',
    required_specialties: ['Orthopedic', 'Emergency Physician'],
    timestamps: { crash: new Date(Date.now() - 32 * 60000).toISOString(), dispatch: new Date(Date.now() - 30 * 60000).toISOString(), on_scene: new Date(Date.now() - 24 * 60000).toISOString(), pickup: new Date(Date.now() - 18 * 60000).toISOString() },
    patient_snapshot: { full_name: 'Vikram R', blood_group: 'A-', aadhaar_last4: '2210', conditions: 'None', allergies: 'None', medications: 'None' },
    crash_telemetry: { peak_g: 4.6, rotation_delta: 2.8, speed_before: 48, speed_after: 0 },
    created_at: new Date(Date.now() - 32 * 60000).toISOString(),
  },
];

export const REPORTS = [
  { id: 'r1', category: 'Pothole', description: 'Large pothole near bus stand, cars swerving', status: 'new', lat: 9.936, lng: 78.122, created_at: new Date(Date.now() - 40 * 60000).toISOString() },
  { id: 'r2', category: 'Signal fault', description: 'Traffic signal dead at 4-way junction', status: 'reviewed', lat: 9.905, lng: 78.130, created_at: new Date(Date.now() - 3 * 3600000).toISOString() },
  { id: 'r3', category: 'Road hazard', description: 'Fallen tree branch blocking half the road', status: 'resolved', lat: 9.952, lng: 78.088, created_at: new Date(Date.now() - 26 * 3600000).toISOString() },
];

export const PACKETS = [
  { id: 'p1', incident_id: 'inc-77be04', hospital_id: 'h3', status: 'ready', eligible: { pm_rahat: true, abha: true, tms_claim: true, edar: true, insurance_claim: true } },
  { id: 'p2', incident_id: 'inc-8f3a21', hospital_id: 'h1', status: 'draft', eligible: { pm_rahat: true, abha: true, tms_claim: false, edar: true, insurance_claim: true } },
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

export const NOTIFICATIONS = [
  { incident_id: 'inc-8f3a21', recipient: 'Wife (+91 98xxx x210)', channel: 'sms', status: 'sent' },
  { incident_id: 'inc-8f3a21', recipient: 'AMB-101 driver', channel: 'push', status: 'sent' },
  { incident_id: 'inc-8f3a21', recipient: 'Rajaji Hospital ER', channel: 'push', status: 'sent' },
  { incident_id: 'inc-2c91d0', recipient: 'Father (+91 97xxx x552)', channel: 'sms', status: 'mock' },
];
