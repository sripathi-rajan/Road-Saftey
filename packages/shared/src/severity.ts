// Deterministic severity + units estimator from crash telemetry (no AI).
import type { Severity } from './types';

export interface CrashTelemetry {
  peak_g?: number | null;
  rotation_delta?: number | null;
  speed_before?: number | null;
  speed_after?: number | null;
}

export interface SeverityEstimate {
  severity: Severity;
  units_required: number;
  reasons: string[];
}

export function estimateSeverity(t: CrashTelemetry): SeverityEstimate {
  const peak = t.peak_g ?? 0;
  const rot = Math.abs(t.rotation_delta ?? 0);
  const speedBefore = t.speed_before ?? 0;
  const speedDrop = Math.max(0, speedBefore - (t.speed_after ?? 0));

  const reasons: string[] = [];
  let critical = false;
  let moderate = false;

  if (peak >= 5.5) { critical = true; reasons.push(`high impact ${peak.toFixed(1)}g`); }
  if (speedBefore >= 60 && speedDrop >= 30) { critical = true; reasons.push(`high-speed deceleration ${Math.round(speedBefore)}→${Math.round(t.speed_after ?? 0)} km/h`); }
  if (peak >= 4.5 && rot >= 2.5) { critical = true; reasons.push(`impact with rotation ${rot.toFixed(1)} rad`); }

  if (critical) return { severity: 'critical', units_required: 2, reasons };

  if (peak >= 3.5) { moderate = true; reasons.push(`impact ${peak.toFixed(1)}g`); }
  if (speedBefore >= 35 && speedDrop >= 20) { moderate = true; reasons.push(`speed drop ${Math.round(speedBefore)}→${Math.round(t.speed_after ?? 0)} km/h`); }
  if (peak >= 3.0 && rot >= 1.5) { moderate = true; reasons.push('impact with rotation'); }

  if (moderate) return { severity: 'moderate', units_required: 1, reasons };
  return { severity: 'low', units_required: 1, reasons: reasons.length ? reasons : ['low-energy impact'] };
}
