import { HOSPITALS, DOCTORS, AMBULANCES } from './mock';

export function haversineKm(aLat: number, aLng: number, bLat: number, bLng: number) {
  const R = 6371, dLat = (bLat - aLat) * Math.PI / 180, dLng = (bLng - aLng) * Math.PI / 180;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(aLat * Math.PI / 180) * Math.cos(bLat * Math.PI / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

export function etaMin(fromLat: number, fromLng: number, toLat: number, toLng: number) {
  return Math.max(2, Math.round(haversineKm(fromLat, fromLng, toLat, toLng) * 3));
}

export interface Ranked { id: string; etaMin: number; score: number; reasons: string[] }

export function rankHospitals(inc: { lat: number; lng: number; severity?: string; shock_index?: number | null; triage?: any; required_specialties?: string[]; victims_count?: number | null }, fromLat: number, fromLng: number, ctOverride?: Record<string, boolean>): Ranked[] {
  const critical = inc.severity === 'critical' || (inc.shock_index ?? 0) > 1 || inc.triage?.bleeding === 'severe';
  return HOSPITALS.map(h => {
    const e = etaMin(fromLat, fromLng, h.lat, h.lng);
    let score = 100 - e * 1.5;
    const reasons: string[] = [];
    const ctReady = ctOverride?.[h.id] ?? h.ct_ready;
    if (critical && h.trauma_level === 'PHC') return { id: h.id, etaMin: e, score: -Infinity, reasons: ['excluded: PHC cannot take critical'] };
    if (critical) { score += 30; reasons.push(`trauma fit ${h.trauma_level}`); }
    if (ctReady) { score += 12; reasons.push('CT ready'); } else if (critical) { score -= 20; reasons.push('CT offline'); }
    if (h.icu_beds > 0) { score += 10 + Math.min(h.icu_beds, 10); reasons.push(`ICU ${h.icu_beds}`); } else if (critical) { score -= 25; reasons.push('no ICU'); }
    if (h.blood_ready) { score += 8; reasons.push('blood bank'); }
    if (h.pm_rahat_active) { score += 5; reasons.push('PM-RAHAT'); }
    if (Date.now() - h.last_heartbeat > 5 * 60000) { score -= 15; reasons.push('stale heartbeat'); }
    const specs = DOCTORS.filter(d => d.hospital_id === h.id && d.available_count > 0).map(d => d.specialty);
    for (const s of inc.required_specialties ?? []) {
      if (specs.includes(s)) { score += 12; reasons.push(`${s} on duty`); }
      else if (critical) { score -= 8; reasons.push(`no ${s}`); }
    }
    if (!reasons.length) reasons.push(`${h.trauma_level}, ${e} min`);
    return { id: h.id, etaMin: e, score: Math.round(score), reasons };
  }).filter(r => r.score > -Infinity).sort((a, b) => b.score - a.score).slice(0, 3);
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
