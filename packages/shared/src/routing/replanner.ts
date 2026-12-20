// Re-planning decisions with hysteresis. Pure functions.
import { ROUTING } from './config';
import type { HospitalRecommendation } from './tdc';

export interface ReplanState {
  hospitalId: string | null;
  currentTdcMin: number | null;
  lastChangeAt: number | null;
}

export type ReplanDecision =
  | { action: 'none' }
  | { action: 'switch'; hospitalId: string; reason: string; prevTdcMin: number | null; newTdcMin: number }
  | { action: 'suggest'; hospitalId: string; reason: string; prevTdcMin: number; newTdcMin: number; gainMin: number };

/**
 * Hysteresis rules:
 * - Current hospital invalid/excluded/missing -> switch automatically (no cooldown).
 * - Another hospital is >= 4 min faster -> suggest (Accept / Keep), never within 20 s of the last change.
 * - Gains below the threshold -> do nothing.
 */
export function decideReplan(
  state: ReplanState,
  ranked: HospitalRecommendation[],
  all: HospitalRecommendation[],
  now: number,
): ReplanDecision {
  const best = ranked.find(r => !r.excluded);
  if (!best) return { action: 'none' };
  if (!state.hospitalId) return { action: 'none' };

  const current = all.find(h => h.id === state.hospitalId);
  const invalid = !current || current.excluded;
  if (invalid) {
    if (current && current.id === best.id) return { action: 'none' };
    const reason = !current
      ? 'Assigned hospital unavailable'
      : (current.excludeReason ?? 'Hospital excluded');
    return {
      action: 'switch',
      hospitalId: best.id,
      reason: `Re-routed: ${best.name} — ${reason}`,
      prevTdcMin: current?.tdcMin ?? null,
      newTdcMin: best.tdcMin,
    };
  }

  const gain = Math.round((current.tdcMin - best.tdcMin) * 10) / 10;
  if (gain >= ROUTING.replan.suggestGainMin) {
    const sinceChangeSec = state.lastChangeAt != null ? (now - state.lastChangeAt) / 1000 : Infinity;
    if (sinceChangeSec < ROUTING.replan.cooldownSec) return { action: 'none' };
    return {
      action: 'suggest',
      hospitalId: best.id,
      reason: `${best.name} is ${Math.round(gain)} min faster now`,
      prevTdcMin: current.tdcMin,
      newTdcMin: best.tdcMin,
      gainMin: gain,
    };
  }
  return { action: 'none' };
}
