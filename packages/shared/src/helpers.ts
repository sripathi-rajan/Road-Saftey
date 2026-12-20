import { AMBULANCES, HOSPITALS } from './mock';
import { haversineKm, rankHospitalsTDC } from './routing/tdc';

export { haversineKm };

export function etaMin(fromLat: number, fromLng: number, toLat: number, toLng: number) {
  return Math.max(2, Math.round(haversineKm(fromLat, fromLng, toLat, toLng) * 3));
}

export interface Ranked { id: string; etaMin: number; score: number; reasons: string[] }

/** Legacy compact ranking (TDC engine wrapper). New code should call rankHospitalsTDC directly. */
export function rankHospitals(
  inc: { lat: number; lng: number; severity?: string; shock_index?: number | null; triage?: any; required_specialties?: string[]; victims_count?: number | null },
  fromLat: number, fromLng: number, ctOverride?: Record<string, boolean>,
): Ranked[] {
  const hospitals = ctOverride
    ? HOSPITALS.map(h => (ctOverride[h.id] !== undefined ? { ...h, ct_ready: ctOverride[h.id] } : h))
    : HOSPITALS;
  const res = rankHospitalsTDC({
    incident: inc,
    ambulancePos: { lat: fromLat, lng: fromLng },
    hospitals: hospitals as any,
  });
  return res.ranked.map(r => ({
    id: r.id,
    etaMin: Math.round(r.tdcMin),
    score: r.excluded ? -Infinity : Math.round(100 - r.tdcMin),
    reasons: [...r.whyChosen, ...r.warnings],
  }));
}

export function nearestAmbulances(lat: number, lng: number, n = 3) {
  return [...AMBULANCES].filter(a => a.status !== 'offline')
    .sort((a, b) => haversineKm(lat, lng, a.lat, a.lng) - haversineKm(lat, lng, b.lat, b.lng))
    .slice(0, n);
}

export function shockIndex(t: any): number | null {
  if (!t?.hr || !t?.sbp) return null;
  return Math.round((t.hr / t.sbp) * 100) / 100;
}

export type Sev = 'low' | 'moderate' | 'critical';
export const sevColor: Record<Sev, string> = { low: 'bg-emerald-500', moderate: 'bg-amber-500', critical: 'bg-red-600' };
export const sevTone: Record<Sev, 'green' | 'amber' | 'red'> = { low: 'green', moderate: 'amber', critical: 'red' };
export const sevLabel: Record<Sev, string> = { low: 'Stable', moderate: 'Guarded', critical: 'Critical' };

export function siSeverity(si: number | null, t?: any): Sev {
  if (t?.avpu === 'U' || t?.airway === 'compromised' || t?.bleeding === 'severe') return 'critical';
  if (si == null) return 'low';
  if (si > 1.2) return 'critical';
  if (si > 1.0) return 'moderate';
  return 'low';
}
