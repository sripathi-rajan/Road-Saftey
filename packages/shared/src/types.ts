// Row types matching supabase schema (minimal base + hospital module).
export type Role = 'user' | 'driver' | 'hospital_staff' | 'admin';
export type StaffRole = 'doctor' | 'nurse' | 'billing' | 'admin';
export type TraumaLevel = 'L1' | 'L2' | 'PHC';
export type IncidentStatus = 'Pending verification' | 'Reported' | 'Rejected' | 'Dispatched' | 'On Scene' | 'En Route' | 'Admitted' | 'Closed';
export type IncidentSource = 'auto_crash' | 'manual_sos' | 'bystander_report' | 'phone_call';
export type VerificationMethod = 'call_confirmed' | 'photo_only' | 'operator_call' | 'unverified_dispatch';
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

export interface IncidentVerification {
  status: 'pending' | 'confirmed' | 'rejected' | 'dispatched_unverified';
  waiting_since: string;
  verified_at?: string;
  verified_by?: string;
  method?: VerificationMethod;
  duplicate_of?: string | null;
  call_attempts?: number;
  call_unanswered?: boolean;
  escalation?: boolean;
  reject_reason?: string | null;
}

export interface Incident {
  id: string; user_id: string | null; lat: number; lng: number;
  source: IncidentSource; status: IncidentStatus; severity: Severity;
  reporter_name?: string | null; reporter_phone?: string | null;
  reporter_key?: string | null; report_note?: string | null; photo_url?: string | null;
  verification?: IncidentVerification;
  merged_into?: string | null; merged_from?: string[];
  required_resources?: string[];
  units_required: number; victims_count: number | null;
  triage: Record<string, unknown>; shock_index: number | null;
  mist: Record<string, unknown>;
  assigned_ambulance_ids: string[]; assigned_hospital_id: string | null;
  required_specialties: string[];
  timestamps: Record<string, string>;
  patient_snapshot: Record<string, unknown>;
  crash_telemetry: Record<string, unknown>;
  accuracy?: number;
  broadcast?: IncidentBroadcast;
  client_id?: string;
  created_at: string; updated_at: string;
}

export interface BroadcastOffer { ambulance_id: string; offered_at: string; expires_at: string; wave: number }
export interface IncidentBroadcast {
  wave: number;
  offers: BroadcastOffer[];
  declined?: { ambulance_id: string; reason: string; at: string }[];
  expired?: string[];
}

export type HazardZoneType = 'festival' | 'procession' | 'heavy_traffic' | 'road_work' | 'closure' | 'accident_blockage' | 'other';
export type HazardSeverity = 'advisory' | 'slow' | 'blocked';
export type HazardSource = 'control' | 'citizen' | 'driver';
export type HazardStatus = 'active' | 'pending' | 'expired' | 'rejected';

export interface HazardZone {
  id: string; type: HazardZoneType; lat: number; lng: number; radius_m: number;
  severity: HazardSeverity; note: string;
  starts_at: string; ends_at: string;
  source: HazardSource; status: HazardStatus;
  created_by: string; created_at: string;
  promoted_from?: string | null;
}

/** @deprecated use HazardZone — kept for type compatibility during migration */
export type RoadClosure = HazardZone;

export interface AppNotification {
  id: string; incident_id: string | null;
  recipient_type: 'relative' | 'ambulance' | 'hospital' | 'control' | 'citizen' | '112';
  recipient: string; channel: 'sms' | 'push' | 'call' | 'inapp';
  status: 'sent' | 'mock' | 'queued' | 'delivered' | 'failed';
  created_at: string;
}

export interface MockPacket {
  id: string; incident_id: string; hospital_id: string | null; scheme: string;
  status: PacketStatus; updated_at: string;
}

export interface RpcEvent { id: string; type: string; payload: Record<string, unknown>; created_at: string }

export interface Relative { name: string; relation: string; phone: string; notify: boolean; insurance?: string }

/** Local citizen emergency profile (dummy-auth mode). */
export interface CitizenProfile {
  full_name: string; blood_group: string; dob: string; aadhaar: string;
  phone?: string;
  conditions: string; allergies: string; meds: string;
  vehicle: { number: string; make_model: string };
  vehicle_insurance: { provider: string; policy_no: string; expiry: string };
  health_insurance: { provider: string; policy_no: string; sum_insured: string };
  relatives: Relative[];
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

/* ------------------------------------------------------- patient care report */

export interface CareReportData {
  patient_name?: string | null;
  age?: number | string | null;
  sex?: 'M' | 'F' | 'O' | 'Unknown' | null;
  avpu?: 'A' | 'V' | 'P' | 'U' | null;
  airway?: 'clear' | 'compromised' | null;
  breathing?: string | null;
  bleeding?: 'none' | 'controlled' | 'severe' | null;
  hr?: number | null;
  sbp?: number | null;
  spo2?: number | null;
  injuries?: string[];
  injury_detail?: string | null;
  mechanism?: string | null;
  treatment?: string[];
  notes?: string | null;
  required_resources?: string[];
}

export interface CareReportVersion {
  version: number; at: string; by: string; data: CareReportData;
}

export interface PatientCareReport {
  incident_id: string;
  versions: CareReportVersion[];
  created_at: string;
  updated_at: string;
}

export interface AuditLog {
  id: string; incident_id: string | null; role: string; action: string; created_at: string;
}

export interface CitizenReport {
  id: string; user_id: string | null; lat: number | null; lng: number | null;
  category: string; description: string | null; photo_url: string | null;
  status: 'new' | 'reviewed' | 'resolved'; created_at: string;
}

export const SPECIALTIES = ['Trauma Surgeon', 'Orthopaedic', 'Neurosurgeon', 'Anaesthetist', 'Emergency Physician'];
export const PREP_ITEMS = ['blood_standby', 'ot', 'ct', 'icu_bed', 'ventilator', 'specialist_alert', 'scheme_preauth'] as const;
export const CASE_STATUS_ORDER: CaseStatus[] = ['incoming', 'arrived', 'admitted', 'in_treatment', 'in_ot_icu', 'discharged', 'transferred'];
