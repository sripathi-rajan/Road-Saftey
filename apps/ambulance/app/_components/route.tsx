'use client';
import { useState } from 'react';
import dynamic from 'next/dynamic';
import { Badge, CASE_STATUS_LABEL, estimateDriveMin, haversineKm, rpc, toast, trafficCondition } from '@setu/shared';
import type { BadgeTone } from '@setu/shared';
import type { Ambulance, CaseStatus, CitizenReport, Incident, IncidentStatus, PatientCase, RankResult, HazardZone, HazardSeverity } from '@setu/shared';
import type { MapCircle, MapMarker } from '@setu/shared/map';
import { AlertTriangle, Building2, Check, ChevronDown, Clock, MapPin, Navigation, RefreshCw, Route as RouteIcon, Timer, X, Zap } from 'lucide-react';
import { Btn, Empty, Panel, Tag } from './dark';
import type { TagTone } from './dark';

const MapView = dynamic(() => import('@setu/shared/map').then(m => m.default), { ssr: false });

export interface PendingSuggestion {
  hospitalId: string;
  hospitalName: string;
  reason: string;
  prevTdcMin: number;
  newTdcMin: number;
  gainMin: number;
}

const INC_TONE: Record<IncidentStatus, TagTone> = {
  'Pending verification': 'neutral',
  Reported: 'neutral',
  Rejected: 'neutral',
  Dispatched: 'blue',
  'On Scene': 'amber',
  'En Route': 'red',
  Admitted: 'green',
  Closed: 'neutral',
};

const INC_LABEL: Record<IncidentStatus, string> = {
  'Pending verification': 'Verifying',
  Reported: 'Reported',
  Rejected: 'Rejected',
  Dispatched: 'Assigned',
  'On Scene': 'On scene',
  'En Route': 'En route',
  Admitted: 'Admitted',
  Closed: 'Closed',
};

const CASE_TONE: Record<CaseStatus, TagTone> = {
  incoming: 'amber',
  arrived: 'blue',
  admitted: 'green',
  in_treatment: 'green',
  in_ot_icu: 'green',
  discharged: 'neutral',
  transferred: 'neutral',
};

function zoneColor(sev: HazardSeverity | string | undefined, status?: string): string {
  if (status === 'pending') return '#a855f7';
  if (sev === 'blocked') return '#dc2626';
  if (sev === 'slow') return '#f59e0b';
  return '#0ea5e9';
}

function levelTone(level: string): BadgeTone {
  if (level === 'L1') return 'red';
  if (level === 'L2') return 'amber';
  return 'neutral';
}

export function RouteTab({
  unit, active, caseRow, tdc, reports, zones, now, invalidation, suggestion,
  onDismissInvalidation, onReroute, onAcceptSuggestion, onKeepSuggestion, onSelectHospital,
}: {
  unit: Ambulance;
  active?: Incident;
  caseRow?: PatientCase;
  tdc: RankResult | null;
  reports: CitizenReport[];
  zones: HazardZone[];
  now: number;
  invalidation: { reason: string } | null;
  suggestion: PendingSuggestion | null;
  onDismissInvalidation: () => void;
  onReroute: () => void;
  onAcceptSuggestion: () => void;
  onKeepSuggestion: () => void;
  onSelectHospital: (hospitalId: string) => void;
}) {
  const [phaseOpen, setPhaseOpen] = useState(true);
  const [showAll, setShowAll] = useState(false);

  if (!active || !tdc) {
    return (
      <Empty
        icon={RouteIcon}
        title="No active mission"
        hint="Accept a dispatch offer to see live routing, ETAs and ranked hospitals."
      />
    );
  }

  const chosenId = active.assigned_hospital_id;
  const chosenRec = chosenId ? tdc.all.find(r => r.id === chosenId) ?? tdc.ranked.find(r => r.id === chosenId) : undefined;

  const headingToHospital = active.status === 'On Scene' || active.status === 'En Route' || active.status === 'Admitted';
  const chosenHosp = chosenRec ? { lat: chosenRec.lat, lng: chosenRec.lng, name: chosenRec.name } : undefined;
  const etaTarget = headingToHospital
    ? chosenHosp
      ? { lat: chosenHosp.lat, lng: chosenHosp.lng }
      : null
    : { lat: active.lat, lng: active.lng };
  const etaMin = etaTarget ? Math.max(0, Math.round(estimateDriveMin(unit.lat, unit.lng, etaTarget.lat, etaTarget.lng, { now }))) : null;

  // Two-leg routing: unit → scene, then scene → hospital — distance, ETA and traffic for each.
  const sceneKm = Math.round(haversineKm(unit.lat, unit.lng, active.lat, active.lng) * 1.4 * 10) / 10;
  const sceneEtaMin = Math.max(0, Math.round(estimateDriveMin(unit.lat, unit.lng, active.lat, active.lng, { now })));
  const legRec = headingToHospital ? chosenRec : tdc.ranked[0] ?? tdc.all[0];
  const hospEtaMin = legRec ? Math.max(0, Math.round(legRec.etaHospitalMin)) : null;
  const hospKm = legRec ? Math.round(haversineKm(active.lat, active.lng, legRec.lat, legRec.lng) * 1.4 * 10) / 10 : null;
  const hospLegLabel = headingToHospital
    ? chosenHosp
      ? chosenHosp.name
      : 'hospital'
    : legRec
      ? legRec.name
      : 'hospital';
  const traffic = trafficCondition(now);
  const trafficText = traffic === 'peak' ? 'Peak traffic' : traffic === 'weekend' ? 'Light traffic (weekend)' : 'Normal traffic';

  /* ------------------------------------------------------------ map layers */
  const markers: MapMarker[] = [];
  markers.push({ id: `unit-${unit.id}`, lat: unit.lat, lng: unit.lng, color: '#3b82f6', label: 'U', popup: `${unit.unit_code} (you)` });
  markers.push({ id: 'scene', lat: active.lat, lng: active.lng, color: '#dc2626', label: '!', popup: 'Crash scene' });
  for (const rec of tdc.all) {
    if (rec.excluded && rec.id !== chosenId) continue;
    const isChosen = rec.id === chosenId;
    markers.push({
      id: `hosp-${rec.id}`,
      lat: rec.lat,
      lng: rec.lng,
      color: isChosen ? '#10b981' : '#737373',
      label: `H${rec.id.replace(/^h/i, '')}`,
      popup: rec.name,
    });
  }
  for (const r of reports) {
    if (r.lat == null || r.lng == null) continue;
    markers.push({
      id: `rep-${r.id}`,
      lat: r.lat,
      lng: r.lng,
      color: '#f59e0b',
      label: 'R',
      popup: `${r.category}${r.description ? ` — ${r.description}` : ''}`,
    });
  }

  const circles: MapCircle[] = zones
    .filter(z => (z.status === 'active' || z.status === 'pending') && Date.parse(z.ends_at) > now)
    .map(z => ({
      id: `hz-${z.id}`, lat: z.lat, lng: z.lng, radius: z.radius_m,
      color: zoneColor(z.severity, z.status),
      fillOpacity: z.status === 'pending' ? 0.08 : 0.14,
    }));

  let route: [number, number][] | undefined;
  let routeColor = '#10b981';
  if (active.status === 'En Route' && chosenHosp) {
    route = [[active.lat, active.lng], [chosenHosp.lat, chosenHosp.lng]];
    routeColor = '#dc2626';
  } else if (active.status === 'Dispatched' || active.status === 'On Scene') {
    route = [[unit.lat, unit.lng], [active.lat, active.lng]];
    routeColor = '#10b981';
  }

  /* ---------------------------------------------------------------- actions */
  const advanceStatus = (status: IncidentStatus) => {
    try {
      rpc.setIncidentStatus({ incident_id: active.id, status, role: 'ambulance' });
      toast(status === 'On Scene' ? 'On scene' : 'En route to hospital', 'success');
    } catch (e: any) {
      toast(e?.message ?? 'Something went wrong', 'error');
    }
  };

  const arrivedAtER = () => {
    if (!caseRow) return;
    try {
      rpc.setCaseStatus({ case_id: caseRow.id, status: 'arrived' });
      toast('ER notified — patient arrived', 'success');
    } catch (e: any) {
      toast(e?.message ?? 'Something went wrong', 'error');
    }
  };

  const locked = !!caseRow && caseRow.status !== 'incoming';

  const flagHazard = () => {
    try {
      rpc.flagHazardHere({ ambulance_id: unit.id, note: `Flagged by ${unit.unit_code} crew` });
      toast('Hazard flagged — control will review', 'success');
    } catch (e: any) {
      toast(e?.message ?? 'Something went wrong', 'error');
    }
  };

  return (
    <div className="space-y-3">
      {/* ------------------------------------------------ invalidation banner */}
      {invalidation && (
        <div className="rounded-3xl border border-red-600/60 bg-red-50 p-4">
          <div className="flex items-start gap-2.5">
            <AlertTriangle size={18} className="mt-0.5 shrink-0 text-red-600" />
            <div className="min-w-0">
              <div className="text-sm font-black tracking-tight text-red-700">Hospital cannot provide: {invalidation.reason}</div>
            </div>
          </div>
          <div className="mt-3 grid grid-cols-[1fr_auto] gap-2">
            <Btn variant="primary" icon={RefreshCw} onClick={onReroute}>Re-route to next best</Btn>
            <Btn variant="ghost" onClick={onDismissInvalidation}>Dismiss</Btn>
          </div>
        </div>
      )}

      {/* ----------------------------------------------------- suggestion panel */}
      {suggestion && !invalidation && (
        <div className="rounded-3xl border border-amber-500/60 bg-amber-50 p-4">
          <div className="flex items-start gap-2.5">
            <Zap size={18} className="mt-0.5 shrink-0 text-amber-600" />
            <div className="min-w-0 text-[13px] font-semibold leading-snug text-amber-700">
              {suggestion.reason} — {suggestion.newTdcMin.toFixed(1)} vs {suggestion.prevTdcMin.toFixed(1)} min
            </div>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <Btn variant="amber" icon={Check} onClick={onAcceptSuggestion}>Switch</Btn>
            <Btn variant="ghost" onClick={onKeepSuggestion}>Keep</Btn>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------- golden hour risk */}
      {tdc.goldenHourWarning && (
        <div className={`flex items-start gap-2.5 rounded-3xl border p-4 ${tdc.best?.tier === 2 ? 'border-red-500/60 bg-red-50' : 'border-amber-500/60 bg-amber-50'}`}>
          <Timer size={18} className={`mt-0.5 shrink-0 ${tdc.best?.tier === 2 ? 'text-red-600' : 'text-amber-600'}`} />
          <div className={`text-[13px] font-semibold leading-snug ${tdc.best?.tier === 2 ? 'text-red-700' : 'text-amber-700'}`}>
            <span className={`font-black ${tdc.best?.tier === 2 ? 'text-red-700' : 'text-amber-700'}`}>
              {tdc.best?.tier === 2 ? 'No Tier-1 hospital inside the Golden Hour' : 'Golden Hour breach risk'}
            </span>
            {' '}— {Math.max(0, Math.round(tdc.remainingMin))} min remaining
            {tdc.best?.tier === 2 ? '; Tier-2 options shown with missing capabilities — crew may choose' : '; prefer an L1/L2 trauma centre'}
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------------- map */}
      <div className="h-[42vh] min-h-[260px] overflow-hidden rounded-3xl border border-neutral-200 bg-white">
        <MapView
          markers={markers}
          route={route}
          routeColor={routeColor}
          circles={circles}
          center={[active.lat, active.lng]}
          zoom={13}
          className="h-full w-full"
        />
      </div>

      {/* ----------------------------------------------------- mission controls */}
      <Panel className="p-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-14 w-14 shrink-0 flex-col items-center justify-center rounded-2xl border border-neutral-200 bg-neutral-50">
              <span className="text-xl font-black leading-none tabular-nums text-neutral-900">{etaMin != null ? etaMin : '—'}</span>
              <span className="mt-0.5 text-[9px] font-bold uppercase tracking-wide text-neutral-500">min</span>
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-neutral-500">Estimated route</div>
              <div className="mt-0.5 space-y-0.5 text-[12px] font-semibold leading-snug text-neutral-700">
                <div className="truncate">
                  <span className="text-neutral-900">{sceneKm} km</span> · ~{sceneEtaMin} min to scene
                </div>
                <div className="truncate">
                  <span className="text-neutral-900">{hospKm != null ? `${hospKm} km · ` : ''}{hospEtaMin != null ? `~${hospEtaMin} min ` : ''}then to {hospLegLabel}</span>
                </div>
              </div>
              <div className="mt-1 inline-flex items-center gap-1 rounded-full border border-neutral-300 bg-neutral-50 px-2 py-0.5 text-[10px] font-bold text-neutral-500">
                <Timer size={10} />
                {trafficText} (estimated)
              </div>
            </div>
          </div>
          <div className="flex shrink-0 flex-col items-end gap-1.5">
            <Tag tone={INC_TONE[active.status]}>{INC_LABEL[active.status]}</Tag>
            <button
              type="button"
              onClick={() => setPhaseOpen(o => !o)}
              aria-expanded={phaseOpen}
              aria-label={phaseOpen ? 'Collapse mission controls' : 'Expand mission controls'}
              className="flex h-9 w-9 items-center justify-center rounded-full bg-neutral-100 text-neutral-500 transition hover:bg-neutral-200 active:scale-95"
            >
              <ChevronDown size={16} className={`transition-transform duration-200 ${phaseOpen ? 'rotate-180' : ''}`} />
            </button>
          </div>
        </div>

        {phaseOpen && (
          <div className="mt-4 border-t border-neutral-200 pt-4">
            {active.status === 'Dispatched' && (
              <Btn variant="primary" full icon={MapPin} onClick={() => advanceStatus('On Scene')}>On Scene</Btn>
            )}

            {active.status === 'On Scene' && (
              active.assigned_hospital_id ? (
                <Btn variant="primary" full icon={Navigation} onClick={() => advanceStatus('En Route')}>Picked Up — En Route</Btn>
              ) : (
                <Btn variant="primary" full disabled icon={Building2}>Select a hospital below</Btn>
              )
            )}

            {active.status === 'En Route' && (
              !caseRow ? (
                <Btn
                  variant="outline"
                  full
                  icon={Building2}
                  disabled={!active.assigned_hospital_id}
                  onClick={() => {
                    if (active.assigned_hospital_id) onSelectHospital(active.assigned_hospital_id);
                  }}
                >
                  Select hospital
                </Btn>
              ) : caseRow.status === 'incoming' ? (
                <Btn variant="success" full icon={Check} onClick={arrivedAtER}>Arrived at ER</Btn>
              ) : (
                <div className="rounded-2xl border border-neutral-200 bg-neutral-50 p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-neutral-500">ER status</span>
                    <Tag tone={CASE_TONE[caseRow.status]}>{CASE_STATUS_LABEL[caseRow.status]}</Tag>
                  </div>
                  <div className="mt-1.5 text-sm font-bold text-neutral-600">Hospital team handling admission</div>
                </div>
              )
            )}

            {active.status === 'Admitted' && (
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-emerald-700/80">Patient admitted</span>
                  {caseRow && <Tag tone={CASE_TONE[caseRow.status]}>{CASE_STATUS_LABEL[caseRow.status]}</Tag>}
                </div>
                <div className="mt-1.5 text-sm font-bold text-neutral-600">
                  {chosenHosp ? `${chosenHosp.name} team handling care` : 'Hospital team handling care'}
                </div>
              </div>
            )}

            {active.status === 'Reported' && (
              <div className="rounded-2xl border border-neutral-200 bg-neutral-50 p-3.5 text-sm font-semibold text-neutral-500">
                Waiting for control to confirm the assignment
              </div>
            )}
          </div>
        )}
      </Panel>

      {/* ------------------------------------------------------ golden hour row */}
      <div className="flex items-center justify-between gap-2 rounded-2xl border border-neutral-200 bg-white/95 px-3.5 py-2.5">
        <span className="flex items-center gap-2 text-xs font-bold text-neutral-500">
          <Timer size={14} className={tdc.goldenHourWarning ? 'text-amber-600' : 'text-neutral-500'} />
          Golden Hour
        </span>
        <span className="text-xs font-bold tabular-nums text-neutral-600">
          {Math.max(0, Math.round(tdc.elapsedMin))}m elapsed · {Math.max(0, Math.round(tdc.remainingMin))}m left
        </span>
      </div>

      {/* ------------------------------------------------------ flag hazard */}
      <button
        type="button"
        onClick={flagHazard}
        className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-amber-300 bg-amber-50 px-3 text-xs font-bold text-amber-700 transition hover:bg-amber-50 active:scale-[0.99]"
      >
        <AlertTriangle size={15} />
        Flag hazard here
      </button>

      {/* --------------------------------------------------- recommended hospitals */}
      <div className="flex items-end justify-between gap-2 px-1 pt-1">
        <h2 className="text-[15px] font-black tracking-tight text-neutral-900">Recommended hospitals</h2>
        <span className="text-[11px] font-semibold text-neutral-500">Ranked by total delay (estimated)</span>
      </div>

      <div className="space-y-3">
        {tdc.ranked.slice(0, 3).map((rec, i) => {
          const selected = chosenId === rec.id;
          return (
            <Panel key={rec.id} className={selected ? '!border-emerald-300 ring-1 ring-emerald-700/40' : ''}>
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 flex-1 items-start gap-2">
                  <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-neutral-100 text-[11px] font-black text-neutral-500">{i + 1}</span>
                  <div className="min-w-0">
                    <div className="text-sm font-bold leading-snug text-neutral-900">{rec.name}</div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                      <Badge tone={levelTone(rec.trauma_level)}>{rec.trauma_level}</Badge>
                      <Tag tone={rec.tier === 1 ? 'green' : 'amber'}>Tier {rec.tier}</Tag>
                      {rec.tier === 2 && rec.missingCapabilities.length > 0 && (
                        <Tag tone="amber">Missing: {rec.missingCapabilities.join(', ')}</Tag>
                      )}
                      {rec.goldenHourBreach && <Tag tone="amber">Golden hour risk</Tag>}
                      {selected && (
                        <Tag tone="green">
                          <Check size={11} strokeWidth={3} />
                          Selected
                        </Tag>
                      )}
                    </div>
                  </div>
                </div>
                <div className="shrink-0 text-right">
                  <div className="text-2xl font-black leading-none tabular-nums text-neutral-900">
                    {rec.tdcMin.toFixed(1)}
                    <span className="ml-0.5 text-[11px] font-bold text-neutral-500">min</span>
                  </div>
                  <div className="mt-1 text-[10px] font-semibold leading-tight text-neutral-500">
                    Total delay
                    <br />
                    (estimated)
                  </div>
                </div>
              </div>

              <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-semibold text-neutral-500">
                <span className="inline-flex items-center gap-1.5">
                  <Clock size={12} className="shrink-0" />
                  Drive {rec.etaHospitalMin.toFixed(1)} min
                </span>
                {rec.etaSceneMin > 0 && (
                  <span className="inline-flex items-center gap-1.5">
                    <Navigation size={12} className="shrink-0" />
                    Scene {rec.etaSceneMin.toFixed(1)} min
                  </span>
                )}
              </div>

              {rec.excluded && rec.excludeReason && (
                <div className="mt-2 text-[11px] font-semibold text-red-700">{rec.excludeReason}</div>
              )}

              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {rec.chips.map((c, idx) => (
                  <span
                    key={`${c.label}-${idx}`}
                    className={`inline-flex items-center gap-1 rounded-full border px-2 py-1 text-[10px] font-bold leading-none ${
                      c.ok ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-red-200 bg-red-50 text-red-700'
                    }`}
                  >
                    {c.ok ? <Check size={10} strokeWidth={3} /> : <X size={10} strokeWidth={3} />}
                    {c.label}
                  </span>
                ))}
              </div>

              {(rec.whyChosen.length > 0 || rec.warnings.length > 0 || rec.penalties.length > 0 || rec.whyNot.length > 0) && (
                <ul className="mt-3 space-y-1">
                  {rec.whyChosen.map((w, idx) => (
                    <li key={`c-${idx}`} className="flex items-start gap-1.5 text-[11px] font-semibold leading-snug text-emerald-700/90">
                      <span className="mt-[5px] h-1 w-1 shrink-0 rounded-full bg-emerald-400" />
                      <span className="min-w-0">{w}</span>
                    </li>
                  ))}
                  {rec.warnings.map((w, idx) => (
                    <li key={`w-${idx}`} className="flex items-start gap-1.5 text-[11px] font-semibold leading-snug text-amber-700">
                      <AlertTriangle size={11} className="mt-0.5 shrink-0" />
                      <span className="min-w-0">{w}</span>
                    </li>
                  ))}
                  {rec.penalties.map((w, idx) => (
                    <li key={`p-${idx}`} className="flex items-start gap-1.5 text-[11px] font-medium leading-snug text-red-700/70">
                      <X size={11} className="mt-0.5 shrink-0" />
                      <span className="min-w-0">{w}</span>
                    </li>
                  ))}
                  {rec.whyNot.map((w, idx) => (
                    <li key={`n-${idx}`} className="flex items-start gap-1.5 text-[11px] font-medium leading-snug text-neutral-500">
                      <span className="mt-[5px] h-1 w-1 shrink-0 rounded-full bg-neutral-300" />
                      <span className="min-w-0">{w}</span>
                    </li>
                  ))}
                </ul>
              )}

              {selected ? (
                <Btn variant="outline" full className="mt-3 !border-emerald-300 !bg-emerald-50 !text-emerald-700 !opacity-100" disabled icon={Check}>
                  Selected
                </Btn>
              ) : (
                <Btn
                  variant={!chosenId && i === 0 ? 'primary' : 'ghost'}
                  full
                  className="mt-3"
                  icon={Building2}
                  onClick={() => onSelectHospital(rec.id)}
                >
                  {chosenId ? (locked ? 'Switch unavailable' : 'Switch here') : 'Select hospital'}
                </Btn>
              )}
            </Panel>
          );
        })}
      </div>

      {/* -------------------------------------------------------- nearby hospitals */}
      <Panel className="!p-0 overflow-hidden">
        <button
          type="button"
          onClick={() => setShowAll(v => !v)}
          aria-expanded={showAll}
          className="flex min-h-[56px] w-full items-center justify-between gap-3 px-4 text-left transition hover:bg-neutral-100"
        >
          <span className="flex items-center gap-2.5">
            <Building2 size={17} className="text-neutral-500" />
            <span className="text-sm font-black tracking-tight text-neutral-900">Nearby hospitals</span>
            <span className="rounded-full bg-neutral-100 px-2 py-0.5 text-[10px] font-bold tabular-nums text-neutral-500">{tdc.all.length}</span>
          </span>
          <ChevronDown size={17} className={`shrink-0 text-neutral-500 transition-transform duration-200 ${showAll ? 'rotate-180' : ''}`} />
        </button>
        {showAll && (
          <ul className="divide-y divide-neutral-200 border-t border-neutral-200">
            {tdc.all.map(rec => {
              const selected = chosenId === rec.id;
              return (
                <li key={rec.id} className={`flex items-center justify-between gap-3 px-4 py-3 ${rec.excluded && !selected ? 'opacity-60' : ''}`}>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      {selected && <Check size={13} strokeWidth={3} className="shrink-0 text-emerald-600" />}
                      <span className="truncate text-[13px] font-bold text-neutral-900">{rec.name}</span>
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                      <span className="text-[10px] font-bold text-neutral-500">{rec.trauma_level}</span>
                      {rec.excluded && rec.excludeReason && (
                        <span className="text-[11px] font-semibold leading-snug text-red-700">{rec.excludeReason}</span>
                      )}
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    <span className="text-sm font-black tabular-nums text-neutral-600">{rec.tdcMin.toFixed(1)}</span>
                    <span className="ml-1 text-[10px] font-bold text-neutral-500">min</span>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Panel>
    </div>
  );
}
