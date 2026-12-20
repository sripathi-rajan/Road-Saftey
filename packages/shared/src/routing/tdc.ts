// Time-to-Definitive-Care hospital ranking. Deterministic, pure functions, config-driven.
import { ROUTING } from './config';
import { HOSPITALS, DOCTORS } from '../mock';

export interface HospitalLike {
  id: string; name: string; lat: number; lng: number; trauma_level: string;
  icu_beds: number; ventilators?: number; ot_ready: boolean; ct_ready: boolean;
  blood_ready: boolean; pm_rahat_active: boolean; last_heartbeat: number;
}
export interface DoctorLike { hospital_id: string; specialty: string; available_count: number }
export interface ReportLike { lat?: number | null; lng?: number | null; category: string; created_at: string; status: string }
export interface HazardZoneLike {
  lat: number; lng: number; radius_m: number;
  type?: string;
  severity?: 'advisory' | 'slow' | 'blocked' | string;
  note?: string; reason?: string;
  starts_at?: string; ends_at?: string; expires_at?: string;
  status?: string;
}
/** @deprecated renamed — kept so old call sites still compile */
export type ClosureLike = HazardZoneLike;

export interface RankInput {
  incident: {
    lat: number; lng: number;
    severity?: string; shock_index?: number | null; triage?: any;
    required_specialties?: string[]; timestamps?: Record<string, string>;
    required_resources?: string[];
  };
  ambulancePos?: { lat: number; lng: number } | null;
  hospitals?: HospitalLike[];
  doctors?: DoctorLike[];
  reports?: ReportLike[];
  hazardZones?: HazardZoneLike[];
  closures?: HazardZoneLike[];
  now?: number;
}

export interface ReadinessChip { label: string; ok: boolean }

export interface HospitalRecommendation {
  id: string; name: string; trauma_level: string; lat: number; lng: number;
  etaSceneMin: number; etaHospitalMin: number; readinessDelayMin: number; tdcMin: number;
  chips: ReadinessChip[];
  warnings: string[];
  penalties: string[];
  whyChosen: string[];
  whyNot: string[];
  excluded: boolean;
  excludeReason?: string;
  tier: 1 | 2;
  missingCapabilities: string[];
  goldenHourBreach: boolean;
  estimated: true;
}

export interface RankResult {
  ranked: HospitalRecommendation[];
  all: HospitalRecommendation[];
  best: HospitalRecommendation | null;
  goldenHourWarning: boolean;
  elapsedMin: number;
  remainingMin: number;
  critical: boolean;
}

const r1 = (n: number) => Math.round(n * 10) / 10;

export function haversineKm(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const R = 6371;
  const dLat = ((bLat - aLat) * Math.PI) / 180;
  const dLng = ((bLng - aLng) * Math.PI) / 180;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos((aLat * Math.PI) / 180) * Math.cos((bLat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

/** Time-of-day / weekday congestion estimate (no paid API). */
export function trafficFactorFor(now: number): number {
  const d = new Date(now);
  const day = d.getDay();
  const h = d.getHours() + d.getMinutes() / 60;
  if (day === 0 || day === 6) return ROUTING.traffic.weekendFactor;
  for (const [s, e] of ROUTING.traffic.peaks) if (h >= s && h < e) return ROUTING.traffic.peakFactor;
  return ROUTING.traffic.normalFactor;
}

/** Human-readable traffic condition for display: 'peak' | 'normal' | 'weekend'. */
export function trafficCondition(now: number): 'peak' | 'normal' | 'weekend' {
  const d = new Date(now);
  if (d.getDay() === 0 || d.getDay() === 6) return 'weekend';
  const h = d.getHours() + d.getMinutes() / 60;
  for (const [s, e] of ROUTING.traffic.peaks) if (h >= s && h < e) return 'peak';
  return 'normal';
}

/** Estimated drive time (minutes): straight-line × 1.4 at 35 km/h × traffic factor. Always labelled "estimated". */
export function estimateDriveMin(fromLat: number, fromLng: number, toLat: number, toLng: number, opts: { now?: number; trafficFactor?: number; speedKmh?: number } = {}): number {
  const km = haversineKm(fromLat, fromLng, toLat, toLng) * ROUTING.straightLineFactor;
  const tf = opts.trafficFactor ?? trafficFactorFor(opts.now ?? Date.now());
  const speed = opts.speedKmh ?? ROUTING.ambulanceSpeedKmh;
  return (km / speed) * 60 * tf;
}

/** Distance (km) from point P to segment A→B using a local equirectangular projection. */
export function pointToSegmentKm(pLat: number, pLng: number, aLat: number, aLng: number, bLat: number, bLng: number): number {
  const kx = 111.32 * Math.cos((aLat * Math.PI) / 180);
  const ky = 110.57;
  const px = (pLng - aLng) * kx;
  const py = (pLat - aLat) * ky;
  const bx = (bLng - aLng) * kx;
  const by = (bLat - aLat) * ky;
  const len2 = bx * bx + by * by;
  let t = len2 === 0 ? 0 : (px * bx + py * by) / len2;
  t = Math.max(0, Math.min(1, t));
  const dx = px - bx * t;
  const dy = py - by * t;
  return Math.sqrt(dx * dx + dy * dy);
}

export function isCriticalIncident(inc: RankInput['incident']): boolean {
  return inc.severity === 'critical' || (inc.shock_index ?? 0) > 1 || inc.triage?.bleeding === 'severe';
}

const CAP_LABELS: Record<string, string> = {
  ct: 'CT', ot: 'OT', blood: 'Blood', icu_bed: 'ICU bed', icu: 'ICU bed', ventilator: 'Ventilator',
};

/** Capability set a hospital must satisfy for Tier-1 routing: care-report resources + required specialists (+ ICU for critical). */
export function requiredCapabilities(inc: RankInput['incident']): string[] {
  const caps = new Set<string>();
  for (const s of inc.required_specialties ?? []) caps.add(`specialist:${s}`);
  for (const raw of inc.required_resources ?? []) {
    const key = String(raw).toLowerCase().trim();
    if (!key) continue;
    if (key.startsWith('specialist')) {
      const name = key.includes(':') ? key.split(':').slice(1).join(':') : '';
      caps.add(name ? `specialist:${name}` : 'specialist');
    } else if (CAP_LABELS[key]) {
      caps.add(key === 'icu' ? 'icu_bed' : key);
    }
  }
  if (isCriticalIncident(inc)) caps.add('icu_bed');
  const out: string[] = [];
  caps.forEach(c => out.push(c));
  return out;
}

/** Heartbeat freshness, computed on read: Offline once the last heartbeat is older than `staleMin`. */
export function isHeartbeatFresh(lastHeartbeat: number | string, now: number, staleMin: number = ROUTING.heartbeatStaleMin): boolean {
  const beat = typeof lastHeartbeat === 'number' ? lastHeartbeat : Date.parse(String(lastHeartbeat));
  return Number.isFinite(beat) && now - beat <= staleMin * 60000;
}

export function rankHospitalsTDC(input: RankInput): RankResult {
  const now = input.now ?? Date.now();
  const hospitals = (input.hospitals ?? (HOSPITALS as unknown as HospitalLike[]));
  const doctors = (input.doctors ?? (DOCTORS as unknown as DoctorLike[]));
  const reports = (input.reports ?? []).filter(r => r.status !== 'resolved');
  // Hazard zones replace road closures: active, started, not expired. Pending/rejected zones do not affect routing.
  const rawZones = input.hazardZones ?? input.closures ?? [];
  const zones = rawZones.filter(z => {
    if (z.status && z.status !== 'active') return false;
    const start = z.starts_at ? new Date(z.starts_at).getTime() : -Infinity;
    const end = z.ends_at ?? z.expires_at;
    if (start > now) return false;
    if (end && new Date(end).getTime() <= now) return false;
    return true;
  });
  const inc = input.incident;
  const critical = isCriticalIncident(inc);
  const required = inc.required_specialties ?? [];
  const tf = trafficFactorFor(now);
  const etaSceneRaw = input.ambulancePos ? estimateDriveMin(input.ambulancePos.lat, input.ambulancePos.lng, inc.lat, inc.lng, { now, trafficFactor: tf }) : 0;
  const crashTs = inc.timestamps?.crash ? new Date(inc.timestamps.crash).getTime() : now;
  const elapsedMin = Math.max(0, (now - crashTs) / 60000);
  const remainingMin = ROUTING.goldenHourMin - elapsedMin;

  const capsNeeded = requiredCapabilities(inc);
  const hasCapability = (h: HospitalLike, cap: string, hasSpec: (s: string) => boolean): boolean => {
    if (cap.startsWith('specialist:')) return hasSpec(cap.slice('specialist:'.length));
    if (cap === 'specialist') return doctors.some(d => d.hospital_id === h.id && d.available_count > 0);
    switch (cap) {
      case 'ct': return !!h.ct_ready;
      case 'ot': return !!h.ot_ready;
      case 'blood': return !!h.blood_ready;
      case 'icu_bed': return h.icu_beds > 0;
      case 'ventilator': return (h.ventilators ?? 0) > 0;
      default: return true;
    }
  };
  const capLabel = (cap: string): string =>
    cap.startsWith('specialist:') ? cap.slice('specialist:'.length) : CAP_LABELS[cap] ?? cap;

  const allRecs: HospitalRecommendation[] = hospitals.map(h => {
    const hasSpec = (spec: string) => doctors.some(d => d.hospital_id === h.id && d.specialty === spec && d.available_count > 0);
    const missingCaps = capsNeeded.filter(c => !hasCapability(h, c, hasSpec));
    const tier: 1 | 2 = missingCaps.length === 0 ? 1 : 2;
    const chips: ReadinessChip[] = [
      { label: 'CT', ok: !!h.ct_ready },
      { label: 'OT', ok: !!h.ot_ready },
      { label: 'Blood', ok: !!h.blood_ready },
      { label: `ICU ${h.icu_beds}`, ok: h.icu_beds > 0 },
      { label: 'PM-RAHAT', ok: !!h.pm_rahat_active },
      ...required.map(s => ({ label: s, ok: hasSpec(s) })),
    ];
    const base: HospitalRecommendation = {
      id: h.id, name: h.name, trauma_level: h.trauma_level, lat: h.lat, lng: h.lng,
      etaSceneMin: r1(etaSceneRaw), etaHospitalMin: 0, readinessDelayMin: 0, tdcMin: 0,
      chips, warnings: [], penalties: [], whyChosen: [], whyNot: [],
      excluded: false, tier, missingCapabilities: missingCaps.map(capLabel), goldenHourBreach: false, estimated: true,
    };
    const etaHospitalRaw = estimateDriveMin(inc.lat, inc.lng, h.lat, h.lng, { now, trafficFactor: tf });
    const exclude = (reason: string): HospitalRecommendation => ({
      ...base, excluded: true, excludeReason: reason,
      etaHospitalMin: r1(etaHospitalRaw), tdcMin: r1(etaSceneRaw + etaHospitalRaw),
    });

    // ---- Hard exclusions (recorded reasons) ----
    if (haversineKm(inc.lat, inc.lng, h.lat, h.lng) > ROUTING.candidateRadiusKm) return exclude('excluded: beyond 40 km');
    if (!isHeartbeatFresh(h.last_heartbeat, now)) return exclude('excluded: stale heartbeat');
    if (critical && h.trauma_level === 'PHC') return exclude('excluded: PHC cannot take critical');
    if (critical && h.icu_beds <= 0) return exclude('excluded: no ICU bed');
    if (critical) {
      for (const spec of required) if (!hasSpec(spec)) return exclude(`excluded: no ${spec} on duty`);
    }

    // ---- Hazard zones on the route ----
    const warnings: string[] = [];
    let hazardZonePenalty = 0;
    for (const z of zones) {
      const d = pointToSegmentKm(z.lat, z.lng, inc.lat, inc.lng, h.lat, h.lng);
      if (d * 1000 > z.radius_m + ROUTING.roadCheckMeters) continue;
      const label = z.note ?? z.reason ?? z.type ?? 'hazard zone';
      if (z.severity === 'blocked' || (!z.severity && (z as any).reason)) {
        return exclude(`excluded: blocked hazard zone on route (${label})`);
      }
      if (z.severity === 'slow') {
        warnings.push(`Slow zone on route +${ROUTING.hazardZone.slowMin} min`);
        hazardZonePenalty += ROUTING.hazardZone.slowMin;
      } else {
        warnings.push(`Advisory zone on route +${ROUTING.hazardZone.advisoryMin} min`);
        hazardZonePenalty += ROUTING.hazardZone.advisoryMin;
      }
    }
    let blockPenalty = 0;
    let hazardRaw = 0;
    let hazardCount = 0;
    for (const rp of reports) {
      if (rp.lat == null || rp.lng == null) continue;
      const d = pointToSegmentKm(rp.lat, rp.lng, inc.lat, inc.lng, h.lat, h.lng);
      if (d * 1000 > ROUTING.roadCheckMeters) continue;
      const ageMin = (now - new Date(rp.created_at).getTime()) / 60000;
      const cat = rp.category.toLowerCase();
      if ((cat === 'accident' || cat === 'road hazard') && ageMin <= ROUTING.roadPenalty.accidentMaxAgeMin) {
        blockPenalty += ROUTING.roadPenalty.accident;
        warnings.push(`${rp.category} report on route +${ROUTING.roadPenalty.accident} min`);
      } else if (cat === 'pothole' || cat === 'signal fault' || cat === 'other') {
        hazardRaw += ROUTING.roadPenalty.hazardEach;
        hazardCount += 1;
      }
    }
    const hazardPenalty = Math.min(ROUTING.roadPenalty.hazardCap, hazardRaw);
    if (hazardCount > 0) warnings.push(`${hazardCount} minor hazard${hazardCount > 1 ? 's' : ''} on route +${r1(hazardPenalty)} min`);
    const roadPenalty = blockPenalty + hazardPenalty;

    // ---- Readiness penalties (minutes) ----
    const penalties: string[] = [];
    let delay = 0;
    if (!h.ct_ready) { delay += ROUTING.readinessPenalty.ctOff; penalties.push(`CT not ready +${ROUTING.readinessPenalty.ctOff}`); }
    if (h.icu_beds <= 0) { delay += ROUTING.readinessPenalty.noIcu; penalties.push(`No ICU bed +${ROUTING.readinessPenalty.noIcu}`); }
    if (!h.ot_ready) { delay += ROUTING.readinessPenalty.otOff; penalties.push(`OT not ready +${ROUTING.readinessPenalty.otOff}`); }
    if (!h.blood_ready) { delay += ROUTING.readinessPenalty.bloodOff; penalties.push(`Blood not ready +${ROUTING.readinessPenalty.bloodOff}`); }
    const missingSpecs = required.filter(s => !hasSpec(s));
    if (missingSpecs.length) { delay += ROUTING.readinessPenalty.specialistMissing; penalties.push(`No ${missingSpecs.join(', ')} on duty +${ROUTING.readinessPenalty.specialistMissing}`); }
    if (!h.pm_rahat_active) { delay += ROUTING.readinessPenalty.pmRahatOff; penalties.push(`PM-RAHAT inactive +${ROUTING.readinessPenalty.pmRahatOff}`); }

    const etaHospitalMin = etaHospitalRaw + roadPenalty + hazardZonePenalty;
    const tdcMin = etaSceneRaw + etaHospitalMin + delay;
    return {
      ...base,
      etaHospitalMin: r1(etaHospitalMin),
      readinessDelayMin: delay,
      tdcMin: r1(tdcMin),
      warnings,
      penalties,
      goldenHourBreach: tdcMin > remainingMin,
    };
  });

  // Capability tiers: Tier 1 = every required capability present, listed first; Tier 2 after, missing items named.
  const active = allRecs.filter(r => !r.excluded).sort((a, b) => (a.tier - b.tier) || (a.tdcMin - b.tdcMin));
  let ranked = active.slice(0, 3);
  let best: HospitalRecommendation | null = ranked[0] ?? null;

  // Never leave the driver without a destination: fall back to the nearest facility.
  if (!active.length) {
    const fb = [...allRecs].sort((a, b) => a.tdcMin - b.tdcMin)[0];
    if (fb) { ranked = [fb]; best = fb; }
  }

  // Golden Hour check
  let goldenHourWarning = false;
  const tier1Active = active.filter(r => r.tier === 1);
  const noTier1InsideGH = tier1Active.length === 0 || tier1Active.every(r => r.tdcMin > remainingMin);
  if (best && !best.excluded) {
    goldenHourWarning = best.tdcMin > remainingMin || (best.tier === 2 && noTier1InsideGH && active.some(r => r.tier === 2));
    if (best.tier === 2 && noTier1InsideGH) {
      for (const r of active.filter(x => x.tier === 2)) {
        r.warnings.push('No Tier-1 hospital reachable inside the remaining Golden Hour — crew may choose');
      }
    }
    if (goldenHourWarning && best.tier === 1) {
      const tertiary = active.filter(r => r.trauma_level === 'L1' || r.trauma_level === 'L2');
      if (tertiary.length) {
        const pref = tertiary[0];
        ranked = [pref, ...ranked.filter(r => r.id !== pref.id)].slice(0, 3);
      }
    }
  }

  // Why chosen / why not
  const chosen = ranked[0] && !ranked[0].excluded ? ranked[0] : null;
  for (const r of allRecs) {
    if (r.excluded) { r.whyNot = [r.excludeReason ?? 'excluded']; continue; }
    const h = hospitals.find(x => x.id === r.id)!;
    if (chosen && r.id === chosen.id) {
      const traits: string[] = [];
      traits.push(`${r.trauma_level} trauma centre`);
      if (h.ct_ready && h.ot_ready && h.blood_ready) traits.push('CT, OT & blood ready');
      else if (h.ct_ready) traits.push('CT ready');
      if (h.icu_beds > 0) traits.push(`${h.icu_beds} ICU beds`);
      for (const s of required) if (r.chips.some(c => c.label === s && c.ok)) traits.push(`${s} on duty`);
      if (h.pm_rahat_active) traits.push('PM-RAHAT cashless');
      r.whyChosen = [`TDC ${r1(r.tdcMin)} min`, ...traits].slice(0, 3);
    } else if (chosen) {
      r.whyNot = [`+${r1(r.tdcMin - chosen.tdcMin)} min vs ${chosen.name}`, ...r.penalties.slice(0, 2)];
    }
  }

  const tierThenTdc = (a: HospitalRecommendation, b: HospitalRecommendation) => (a.tier - b.tier) || (a.tdcMin - b.tdcMin);
  const all = [
    ...allRecs.filter(r => !r.excluded).sort(tierThenTdc),
    ...allRecs.filter(r => r.excluded).sort((a, b) => a.tdcMin - b.tdcMin),
  ];

  return {
    ranked,
    all,
    best: ranked[0] ?? null,
    goldenHourWarning,
    elapsedMin: r1(elapsedMin),
    remainingMin: r1(remainingMin),
    critical,
  };
}
