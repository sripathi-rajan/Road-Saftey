// Data-driven scheme eligibility rules (sandbox / mock government APIs).
// Rules are plain data — editable without touching the evaluator.

export const SCHEME_NAMES = ['PM-RAHAT', 'ABHA', 'TMS 2.0', 'e-DAR', 'Motor insurance', 'Health insurance'] as const;
export type SchemeName = typeof SCHEME_NAMES[number];

export interface SchemeRequirement {
  path: string;
  label: string;
  /** Values that make this requirement a hard "not eligible" (e.g. provider: 'None'). */
  rejectValues?: (string | boolean | number)[];
}

export interface EligibilityRule {
  scheme: string;
  note: string;
  requires: SchemeRequirement[];
  rejectReason?: string;
}

export const SCHEME_RULES: EligibilityRule[] = [
  {
    scheme: 'PM-RAHAT',
    note: 'Cashless up to ₹1.5 lakh',
    requires: [{ path: 'snapshot.aadhaar_last4', label: 'aadhaar_last4' }],
  },
  {
    scheme: 'ABHA',
    note: 'ABHA resolvable from Aadhaar',
    requires: [{ path: 'snapshot.aadhaar_last4', label: 'aadhaar_last4' }],
  },
  {
    scheme: 'TMS 2.0',
    note: 'Motor accident claim (Tamil Nadu scheme)',
    requires: [{ path: 'snapshot.vehicle.number', label: 'vehicle.number' }],
  },
  {
    scheme: 'e-DAR',
    note: 'Police intimation for road crash',
    requires: [],
  },
  {
    scheme: 'Motor insurance',
    note: 'Motor accident insurance claim',
    requires: [
      { path: 'snapshot.vehicle_insurance.provider', label: 'vehicle_insurance.provider', rejectValues: ['none', 'nil', 'no'] },
      { path: 'snapshot.vehicle_insurance.policy_no', label: 'vehicle_insurance.policy_no' },
    ],
    rejectReason: 'No active motor insurance on file',
  },
  {
    scheme: 'Health insurance',
    note: 'Health insurance claim',
    requires: [
      { path: 'snapshot.health_insurance.provider', label: 'health_insurance.provider', rejectValues: ['none', 'nil', 'no'] },
      { path: 'snapshot.health_insurance.policy_no', label: 'health_insurance.policy_no' },
    ],
    rejectReason: 'No active health insurance on file',
  },
];

export type SchemeStatus = 'eligible' | 'not_eligible' | 'needs_info';

export interface SchemeEligibility {
  scheme: string;
  note: string;
  status: SchemeStatus;
  reason: string;
  missing: string[];
}

function getPath(obj: any, path: string): unknown {
  return path.split('.').reduce((acc, k) => (acc == null ? undefined : acc[k]), obj);
}

export function computeEligibility(data: { snapshot?: Record<string, unknown> | null; record?: Record<string, unknown> | null }, rules: EligibilityRule[] = SCHEME_RULES): SchemeEligibility[] {
  return rules.map(rule => {
    const missing: string[] = [];
    for (const req of rule.requires) {
      const value = getPath(data, req.path);
      if (req.rejectValues && typeof value === 'string' && req.rejectValues.some(rv => String(rv).toLowerCase() === value.trim().toLowerCase())) {
        return { scheme: rule.scheme, note: rule.note, status: 'not_eligible' as SchemeStatus, reason: rule.rejectReason ?? `${req.label} not available`, missing: [] };
      }
      if (req.rejectValues && typeof value === 'boolean' && req.rejectValues.includes(false)) {
        return { scheme: rule.scheme, note: rule.note, status: 'not_eligible' as SchemeStatus, reason: rule.rejectReason ?? `${req.label} not available`, missing: [] };
      }
      if (value === undefined || value === null || value === '' || value === 'None') missing.push(req.label);
    }
    if (missing.length) return { scheme: rule.scheme, note: rule.note, status: 'needs_info' as SchemeStatus, reason: `Missing: ${missing.join(', ')}`, missing };
    return { scheme: rule.scheme, note: rule.note, status: 'eligible' as SchemeStatus, reason: rule.note, missing: [] };
  });
}
