// Dummy auth for the client-side demo backend. Each app only accepts its own role.
import type { Role, StaffRole, CitizenProfile } from './types';

export type AppKey = 'user' | 'ambulance' | 'hospital' | 'control';

export const APP_ROLE: Record<AppKey, Role> = {
  user: 'user',
  ambulance: 'driver',
  hospital: 'hospital_staff',
  control: 'admin',
};

export interface DemoAccount {
  id: string; email: string; password: string;
  role: Role; app: AppKey; full_name: string;
  hospital_id?: string; staff_role?: StaffRole; ambulance_id?: string;
  profile?: CitizenProfile;
}

const PASSWORD = 'demo1234';

const arunProfile: CitizenProfile = {
  full_name: 'Arun Kumar', blood_group: 'O+', dob: '1994-06-12', aadhaar: '234567894821', phone: '+91 98400 12101',
  conditions: 'None', allergies: 'Penicillin', meds: 'None',
  vehicle: { number: 'TN-58-AB-4821', make_model: 'Honda Activa 6G' },
  vehicle_insurance: { provider: 'ICICI Lombard', policy_no: 'MOT/2024/88112', expiry: '2027-03-31' },
  health_insurance: { provider: 'Star Health', policy_no: 'SH/2024/55410', sum_insured: '₹5 lakh' },
  relatives: [{ name: 'Kavitha Kumar', relation: 'Wife', phone: '+91 98xxx x210', notify: true }],
};

const meenaProfile: CitizenProfile = {
  full_name: 'Meena S', blood_group: 'B+', dob: '1999-02-03', aadhaar: '345678129034', phone: '+91 98400 13132',
  conditions: 'Asthma', allergies: 'None', meds: 'Inhaler (Salbutamol)',
  vehicle: { number: '', make_model: '' },
  vehicle_insurance: { provider: '', policy_no: '', expiry: '' },
  health_insurance: { provider: '', policy_no: '', sum_insured: '' },
  relatives: [{ name: 'Ravi S', relation: 'Father', phone: '+91 97xxx x552', notify: true }],
};

const vikramProfile: CitizenProfile = {
  full_name: 'Vikram R', blood_group: 'A-', dob: '1988-11-21', aadhaar: '456781232210', phone: '+91 98400 14143',
  conditions: 'None', allergies: 'None', meds: 'None',
  vehicle: { number: 'TN-58-EF-2210', make_model: 'Bajaj Pulsar 150' },
  vehicle_insurance: { provider: 'HDFC ERGO', policy_no: 'HE/2025/31002', expiry: '2027-01-15' },
  health_insurance: { provider: '', policy_no: '', sum_insured: '' },
  relatives: [{ name: 'Anitha R', relation: 'Mother', phone: '+91 90xxx x118', notify: true }],
};

export const DEMO_ACCOUNTS: DemoAccount[] = [
  // Citizens (apps/user)
  { id: 'u1', email: 'arun@safedrive.demo', password: PASSWORD, role: 'user', app: 'user', full_name: 'Arun Kumar', profile: arunProfile },
  { id: 'u2', email: 'meena@safedrive.demo', password: PASSWORD, role: 'user', app: 'user', full_name: 'Meena S', profile: meenaProfile },
  { id: 'u3', email: 'vikram@safedrive.demo', password: PASSWORD, role: 'user', app: 'user', full_name: 'Vikram R', profile: vikramProfile },

  // Ambulance drivers (apps/ambulance)
  { id: 'd1', email: 'driver1@safedrive.demo', password: PASSWORD, role: 'driver', app: 'ambulance', full_name: 'R. Kumar', ambulance_id: 'a1' },
  { id: 'd2', email: 'driver2@safedrive.demo', password: PASSWORD, role: 'driver', app: 'ambulance', full_name: 'S. Devi', ambulance_id: 'a2' },
  { id: 'd3', email: 'driver3@safedrive.demo', password: PASSWORD, role: 'driver', app: 'ambulance', full_name: 'M. Khan', ambulance_id: 'a3' },
  { id: 'd4', email: 'driver4@safedrive.demo', password: PASSWORD, role: 'driver', app: 'ambulance', full_name: 'P. Nair', ambulance_id: 'a4' },
  { id: 'd5', email: 'driver5@safedrive.demo', password: PASSWORD, role: 'driver', app: 'ambulance', full_name: 'A. Joseph', ambulance_id: 'a5' },

  // Hospital staff — one account per hospital (apps/hospital)
  { id: 's1', email: 'h1.staff@safedrive.demo', password: PASSWORD, role: 'hospital_staff', app: 'hospital', full_name: 'Dr. Priya Raman', hospital_id: 'h1', staff_role: 'doctor' },
  { id: 's2', email: 'h2.staff@safedrive.demo', password: PASSWORD, role: 'hospital_staff', app: 'hospital', full_name: 'Dr. Karthik S', hospital_id: 'h2', staff_role: 'doctor' },
  { id: 's3', email: 'h3.staff@safedrive.demo', password: PASSWORD, role: 'hospital_staff', app: 'hospital', full_name: 'Dr. Nandini V', hospital_id: 'h3', staff_role: 'doctor' },
  { id: 's4', email: 'h4.staff@safedrive.demo', password: PASSWORD, role: 'hospital_staff', app: 'hospital', full_name: 'Dr. Aravind M', hospital_id: 'h4', staff_role: 'doctor' },
  { id: 's5', email: 'h5.staff@safedrive.demo', password: PASSWORD, role: 'hospital_staff', app: 'hospital', full_name: 'Dr. Selvi K', hospital_id: 'h5', staff_role: 'doctor' },
  { id: 's6', email: 'h6.staff@safedrive.demo', password: PASSWORD, role: 'hospital_staff', app: 'hospital', full_name: 'Dr. Balaji T', hospital_id: 'h6', staff_role: 'doctor' },

  // Control room admin (apps/control)
  { id: 'ad1', email: 'control@safedrive.demo', password: PASSWORD, role: 'admin', app: 'control', full_name: 'Control Room Admin' },
];

export function accountsForApp(app: AppKey): DemoAccount[] {
  return DEMO_ACCOUNTS.filter(a => a.app === app);
}

export type AuthResult = { ok: true; account: DemoAccount } | { ok: false; error: string };

export function authenticate(app: AppKey, email: string, password: string): AuthResult {
  const acc = DEMO_ACCOUNTS.find(a => a.email.toLowerCase() === email.trim().toLowerCase());
  if (!acc || acc.password !== password) return { ok: false, error: 'Invalid email or password.' };
  if (acc.app !== app || acc.role !== APP_ROLE[app]) return { ok: false, error: 'This account is not allowed on this app.' };
  return { ok: true, account: acc };
}
