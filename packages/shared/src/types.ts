// Row types matching supabase schema (minimal base + hospital module).
export type Role = 'user' | 'driver' | 'hospital_staff' | 'admin';
export type StaffRole = 'doctor' | 'nurse' | 'billing' | 'admin';
export type TraumaLevel = 'L1' | 'L2' | 'PHC';
export type IncidentStatus = 'Reported' | 'Dispatched' | 'On Scene' | 'En Route' | 'Admitted' | 'Closed';
export type CaseStatus = 'incoming' | 'arrived' | 'admitted' | 'in_treatment' | 'in_ot_icu' | 'discharged' | 'transferred';
export type RequestType = 'blood' | 'ct' | 'ot' | 'icu_bed' | 'ventilator' | 'specialist' | 'custom';
export type RequestStatus = 'sent' | 'accepted' | 'ready' | 'cannot_do';
export type RequestPriority = 'normal' | 'urgent';
export type IdentityStatus = 'verified' | 'unknown';
export type PacketStatus = 'draft' | 'ready' | 'submitted';
export type Severity = 'low' | 'moderate' | 'critical';

export interface Profile {
  id: string; role: Role; full_name: string;
  blood_group: string | null; dob: string | null; aadhaar_last4: string | null;
  medical_conditions: string | null; allergies: string | null; medications: string | null;
  vehicle: Record<string, string>; vehicle_insurance: Record<string, string>;
  health_insurance: Record<string, string>; relatives: Record<string, unknown>[];
  insurance: Record<string, unknown>;
}

export interface Hospital {
  id: string; name: string; lat: number; lng: number;
  trauma_level: TraumaLevel; icu_beds: number; ventilators?: number;
  ot_ready: boolean; ct_ready: boolean; blood_ready: boolean;
  pm_rahat_active: boolean; last_heartbeat: string;
}

export interface DoctorOnDuty {
  id: string; hospital_id: string; specialty: string;
  available_count: number; shift_end: string; updated_at: string;
}

export interface Ambulance {
  id: string; unit_code: string; type: 'ALS' | 'BLS';
  driver_id: string | null; driver_name?: string;
  lat: number; lng: number; status: 'idle' | 'assigned' | 'on_scene' | 'en_route' | 'offline';
}

export interface Incident {
  id: string; user_id: string | null; lat: number; lng: number;
  source: 'auto_crash' | 'manual_sos'; status: IncidentStatus; severity: Severity;
  units_required: number; victims_count: number | null;
  triage: Record<string, unknown>; shock_index: number | null;
  mist: Record<string, unknown>;
  assigned_ambulance_ids: string[]; assigned_hospital_id: string | null;
  required_specialties: string[];
  timestamps: Record<string, string>;
  patient_snapshot: Record<string, unknown>;
  crash_telemetry: Record<string, unknown>;
  created_at: string; updated_at: string;
}

export interface HospitalStaff {
  user_id: string; hospital_id: string; name: string; role: StaffRole;
}

export interface PatientCase {
  id: string; incident_id: string; hospital_id: string;
  status: CaseStatus; eta_at: string | null;
  arrived_at: string | null; admitted_at: string | null;
  identity_status: IdentityStatus; version: number;
}

export interface HospitalRequest {
  id: string; case_id: string;
  type: RequestType; detail: Record<string, unknown>;
  priority: RequestPriority; status: RequestStatus;
  reason: string | null; sent_at: string; answered_at: string | null;
}

export interface CaseNote {
  id: string; case_id: string; author_id: string; text: string; created_at: string;
}

export interface CaseDocument {
  id: string; case_id: string; kind: string;
  storage_path: string; uploaded_by: string; created_at: string;
}

export interface AccidentRecord {
  id: string; case_id: string;
  auto_data: Record<string, unknown>;
  mechanism: string | null; injuries: string | null;
  brought_by: string | null; police_informed: boolean | null;
  notes: string | null; witnesses: Record<string, unknown>[];
  locked: boolean; addenda: Record<string, unknown>[];
}

export interface SchemePacket {
  id: string; incident_id: string; hospital_id: string | null;
  eligible_schemes: Record<string, { eligible: boolean; reason: string }>;
  pm_rahat: Record<string, unknown>; abha: Record<string, unknown>;
  tms_claim: Record<string, unknown>; edar: Record<string, unknown>;
  insurance_claim: Record<string, unknown>;
  documents: string[]; status: PacketStatus;
  created_at: string; updated_at: string;
}

export interface SchemeRule {
  id: string; scheme: string; rules: Record<string, unknown>; version: number;
}

export interface AuditLog {
  id: string; incident_id: string | null; role: string; action: string; created_at: string;
}

export interface CitizenReport {
  id: string; user_id: string | null; lat: number | null; lng: number | null;
  category: string; description: string | null; photo_url: string | null;
  status: 'new' | 'reviewed' | 'resolved'; created_at: string;
}

export const SPECIALTIES = ['Trauma Surgeon', 'Orthopedic', 'Neurosurgeon', 'Anesthetist', 'Emergency Physician'];
export const PREP_ITEMS = ['blood_standby', 'ot', 'ct', 'icu_bed', 'ventilator', 'specialist_alert', 'scheme_preauth'] as const;
export const CASE_STATUS_ORDER: CaseStatus[] = ['incoming', 'arrived', 'admitted', 'in_treatment', 'in_ot_icu', 'discharged', 'transferred'];
