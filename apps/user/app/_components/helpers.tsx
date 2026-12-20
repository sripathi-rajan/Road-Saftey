'use client';
import type { CitizenProfile, Relative } from '@setu/shared';

/* ------------------------------------------------------------- shared types */

export interface LatLng {
  lat: number;
  lng: number;
  accuracy?: number;
}

/** Default map centre (Madurai) used when GPS is unavailable or times out. */
export const FALLBACK_LAT = 9.925;
export const FALLBACK_LNG = 78.119;

export const EMPTY_PROFILE: CitizenProfile = {
  full_name: '',
  blood_group: '',
  dob: '',
  aadhaar: '',
  conditions: '',
  allergies: '',
  meds: '',
  vehicle: { number: '', make_model: '' },
  vehicle_insurance: { provider: '', policy_no: '', expiry: '' },
  health_insurance: { provider: '', policy_no: '', sum_insured: '' },
  relatives: [],
};

/* ------------------------------------------------------------------ helpers */

const s = (v: unknown): string => (typeof v === 'string' ? v : v == null ? '' : String(v));

/** Coerce any stored/partial profile into a complete CitizenProfile. Never loses stored values. */
export function normalizeProfile(raw: any, fallback?: CitizenProfile | null): CitizenProfile {
  const r = raw && typeof raw === 'object' ? raw : {};
  const fb = fallback ?? EMPTY_PROFILE;

  const relSource = Array.isArray(r.relatives) ? r.relatives : fb.relatives;
  const relatives: Relative[] = (Array.isArray(relSource) ? relSource : [])
    .filter((x: any) => x && typeof x === 'object')
    .slice(0, 5)
    .map((x: any) => {
      const rel: Relative = {
        name: s(x.name),
        relation: s(x.relation),
        phone: s(x.phone),
        notify: x.notify !== false,
      };
      if (typeof x.insurance === 'string' && x.insurance.trim()) rel.insurance = x.insurance;
      return rel;
    });

  return {
    full_name: s(r.full_name ?? fb.full_name),
    blood_group: s(r.blood_group ?? fb.blood_group),
    dob: s(r.dob ?? fb.dob),
    aadhaar: s(r.aadhaar ?? fb.aadhaar),
    phone: s(r.phone ?? fb.phone),
    conditions: s(r.conditions ?? fb.conditions),
    allergies: s(r.allergies ?? fb.allergies),
    meds: s(r.meds ?? fb.meds),
    vehicle: {
      number: s(r.vehicle?.number ?? fb.vehicle?.number),
      make_model: s(r.vehicle?.make_model ?? fb.vehicle?.make_model),
    },
    vehicle_insurance: {
      provider: s(r.vehicle_insurance?.provider ?? fb.vehicle_insurance?.provider),
      policy_no: s(r.vehicle_insurance?.policy_no ?? fb.vehicle_insurance?.policy_no),
      expiry: s(r.vehicle_insurance?.expiry ?? fb.vehicle_insurance?.expiry),
    },
    health_insurance: {
      provider: s(r.health_insurance?.provider ?? fb.health_insurance?.provider),
      policy_no: s(r.health_insurance?.policy_no ?? fb.health_insurance?.policy_no),
      sum_insured: s(r.health_insurance?.sum_insured ?? fb.health_insurance?.sum_insured),
    },
    relatives,
  };
}

/** Deep copy (JSON round-trip) so stored profiles are never mutated by reference. */
export function cloneProfile(p: CitizenProfile): CitizenProfile {
  return JSON.parse(JSON.stringify(p)) as CitizenProfile;
}

export interface Completeness {
  pct: number;
  done: number;
  total: number;
  missing: string[];
}

/** Profile completeness across the 11 emergency-profile checks. */
export function completeness(p: CitizenProfile): Completeness {
  const c = normalizeProfile(p, EMPTY_PROFILE);
  const digits = c.aadhaar.replace(/\D/g, '');
  const checks: [string, boolean][] = [
    ['Name', c.full_name.trim().length > 0],
    ['Blood group', c.blood_group.trim().length > 0],
    ['Date of birth', c.dob.trim().length > 0],
    ['Aadhaar', digits.length >= 12],
    ['Conditions', c.conditions.trim().length > 0],
    ['Allergies', c.allergies.trim().length > 0],
    ['Medications', c.meds.trim().length > 0],
    ['Vehicle number', c.vehicle.number.trim().length > 0],
    ['Vehicle insurance', c.vehicle_insurance.policy_no.trim().length > 0],
    ['Health insurance', c.health_insurance.policy_no.trim().length > 0],
    ['Emergency contact', c.relatives.length >= 1],
  ];
  const missing = checks.filter(([, ok]) => !ok).map(([label]) => label);
  const done = checks.length - missing.length;
  return { pct: Math.round((done / checks.length) * 100), done, total: checks.length, missing };
}

/**
 * Patient snapshot attached to SOS incidents. Only the LAST 4 digits of Aadhaar are ever included.
 */
export function buildSnapshot(p: CitizenProfile) {
  const c = normalizeProfile(p, EMPTY_PROFILE);
  return {
    full_name: c.full_name,
    blood_group: c.blood_group,
    aadhaar_last4: c.aadhaar.replace(/\D/g, '').slice(-4),
    conditions: c.conditions,
    allergies: c.allergies,
    medications: c.meds,
    vehicle: c.vehicle,
    vehicle_insurance: c.vehicle_insurance,
    health_insurance: c.health_insurance,
    relatives: c.relatives
      .filter(r => r.notify !== false && !!r.phone && r.phone.trim().length > 0)
      .map(r => ({ name: r.name, relation: r.relation, phone: r.phone, notify: true, insurance: r.insurance })),
  };
}

export function randomId(): string {
  return `${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`;
}

/** Current position as a promise; always resolves. Falls back to Madurai after `timeoutMs`. */
export function getPosition(timeoutMs = 3000): Promise<LatLng> {
  return new Promise(resolve => {
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const finish = (p: LatLng) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      resolve(p);
    };
    const fallback = () => finish({ lat: FALLBACK_LAT, lng: FALLBACK_LNG, accuracy: undefined });

    timer = setTimeout(fallback, timeoutMs);
    try {
      if (typeof navigator === 'undefined' || !navigator.geolocation) {
        fallback();
        return;
      }
      navigator.geolocation.getCurrentPosition(
        pos =>
          finish({
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            accuracy: typeof pos.coords.accuracy === 'number' ? pos.coords.accuracy : undefined,
          }),
        fallback,
        { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 30000 },
      );
    } catch {
      fallback();
    }
  });
}

/* ------------------------------------------------------------------- prefs */

export const CANCEL_WINDOW_OPTIONS = [30, 60] as const;
export type CancelWindowSec = (typeof CANCEL_WINDOW_OPTIONS)[number];
/** Countdown used only behind ?debug=1 (simulate crash / testing). */
export const DEBUG_CANCEL_WINDOW_SEC = 10;

export interface UserPrefs {
  cancelWindowSec: CancelWindowSec;
}

export const DEFAULT_PREFS: UserPrefs = { cancelWindowSec: 30 };
export const prefsKey = (id: string) => `user_prefs_${id}`;

export function normalizePrefs(raw: unknown): UserPrefs {
  const v = raw && typeof raw === 'object' ? (raw as { cancelWindowSec?: unknown }).cancelWindowSec : null;
  return { cancelWindowSec: v === 60 ? 60 : 30 };
}

/* ---------------------------------------------------------------- formatting */

export function timeAgo(iso?: string | null): string {
  if (!iso) return '';
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t)) return '';
  const sec = Math.max(0, Math.floor((Date.now() - t) / 1000));
  if (sec < 45) return 'just now';
  const min = Math.floor(sec / 60);
  if (min < 60) return `${Math.max(1, min)}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h ago`;
  const day = Math.floor(hr / 24);
  return `${day}d ago`;
}

export function fmtTime(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return '';
  try {
    return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  } catch {
    return '';
  }
}
