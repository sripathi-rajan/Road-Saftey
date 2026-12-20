'use client';
import { useCallback, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import {
  Badge, Btn, Card, Stat, Toggle, ROUTING, sevLabel, useDb,
  type Incident, type Ambulance, type Hospital, type HazardZone, type CitizenReport,
  type PatientCase, type HospitalRequest, type MockPacket, type AppNotification, type AuditLog,
} from '@setu/shared';
import type { MapMarker, MapCircle } from '@setu/shared/map';
import { AlertTriangle, Building2, ChevronRight, Layers, MapPin, PhoneCall, Siren, Timer, Truck, X } from 'lucide-react';
import IncidentDetail from './IncidentDetail';
import HazardZonesCard from './HazardZonesCard';
import VerificationQueue from './VerificationQueue';
import PhoneIncidentModal from './PhoneIncidentModal';
import { ts, timeAgo, SEV_COLOR, SEV_DOT, SEV_TEXT, STATUS_TONE, hospitalState, patientName } from './utils';

const MapView = dynamic(() => import('@setu/shared/map'), { ssr: false });

const LEGEND: { label: string; swatch: string }[] = [
  { label: 'Incident', swatch: 'bg-red-600' },
  { label: 'Unit', swatch: 'bg-blue-600' },
  { label: 'Hospital ready', swatch: 'bg-emerald-500' },
  { label: 'Hospital limited', swatch: 'bg-amber-500' },
  { label: 'Offline / stale', swatch: 'bg-red-600/30 ring-1 ring-red-600' },
  { label: 'Hazard zone', swatch: 'border-2 border-amber-500 bg-amber-500/15' },
  { label: 'Report', swatch: 'bg-violet-500' },
];

export default function OpsTab({ now, selectedId, onSelect }: {
  now: number;
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  const [incidents] = useDb<Incident[]>('incidents');
  const [ambulances] = useDb<Ambulance[]>('ambulances');
  const [hospitals] = useDb<Hospital[]>('hospitals');
  const [zones] = useDb<HazardZone[]>('zones');
  const [reports] = useDb<CitizenReport[]>('reports');
  const [cases] = useDb<PatientCase[]>('cases');
  const [requests] = useDb<HospitalRequest[]>('requests');
  const [packets] = useDb<MockPacket[]>('packets');
  const [notifications] = useDb<AppNotification[]>('notifications');
  const [audits] = useDb<AuditLog[]>('audits');

  const [showReports, setShowReports] = useState(true);
  const [showZones, setShowZones] = useState(true);
  const [pickMode, setPickMode] = useState(false);
  const [picked, setPicked] = useState<{ lat: number; lng: number } | null>(null);
  const [phoneModal, setPhoneModal] = useState(false);

  // Bucketed clocks keep map marker/circle arrays stable between ticks.
  const freshNow = Math.floor(now / 5000) * 5000;
  const closureNow = Math.floor(now / 15000) * 15000;

  const sortedIncidents = useMemo(() => {
    const rank = (i: Incident) => (i.status === 'Closed' ? 1 : 0);
    return [...incidents].sort((a, b) => rank(a) - rank(b) || ts(b.created_at) - ts(a.created_at));
  }, [incidents]);

  const selected = useMemo(
    () => incidents.find(i => i.id === selectedId) ?? sortedIncidents[0] ?? null,
    [incidents, selectedId, sortedIncidents],
  );

  const activeIncidents = useMemo(() => incidents.filter(i => i.status !== 'Closed'), [incidents]);
  const criticalCount = activeIncidents.filter(i => i.severity === 'critical').length;
  const unitsIdle = ambulances.filter(a => a.status === 'idle').length;
  const hospitalsOnline = hospitals.filter(h => hospitalState(h, freshNow) !== 'stale').length;
  const breaches = activeIncidents.filter(i => now - ts(i.timestamps?.crash ?? i.created_at) > ROUTING.goldenHourMin * 60000).length;

  const markers: MapMarker[] = useMemo(() => {
    const list: MapMarker[] = [];
    for (const i of incidents) {
      if (i.status === 'Closed') continue;
      list.push({
        id: `inc-${i.id}`,
        lat: i.lat,
        lng: i.lng,
        color: SEV_COLOR[i.severity],
        label: i.severity === 'critical' ? '!' : i.severity === 'moderate' ? 'M' : 'L',
        popup: `${i.id} · ${sevLabel[i.severity]} · ${i.status}`,
      });
    }
    for (const a of ambulances) {
      list.push({
        id: `amb-${a.id}`,
        lat: a.lat,
        lng: a.lng,
        color: a.status === 'offline' ? '#737373' : '#2563eb',
        label: a.unit_code.replace('AMB-', ''),
        popup: `${a.unit_code} · ${a.type} · ${a.status.replace('_', ' ')}`,
      });
    }
    for (const h of hospitals) {
      const st = hospitalState(h, freshNow);
      list.push({
        id: `hosp-${h.id}`,
        lat: h.lat,
        lng: h.lng,
        color: st === 'ready' ? '#10b981' : st === 'limited' ? '#f59e0b' : '#dc2626',
        label: h.id.toUpperCase(),
        popup: `${h.name} · ${st === 'ready' ? 'Ready' : st === 'limited' ? 'Limited capacity' : 'Heartbeat stale'}`,
      });
    }
    if (showReports) {
      for (const r of reports) {
        if (r.lat == null || r.lng == null) continue;
        list.push({
          id: `rep-${r.id}`,
          lat: r.lat,
          lng: r.lng,
          color: '#a855f7',
          label: 'R',
          popup: `Report · ${r.category}`,
        });
      }
    }
    return list;
  }, [incidents, ambulances, hospitals, reports, showReports, freshNow]);

  const circles: MapCircle[] = useMemo(() => {
    if (!showZones) return [];
    const zoneColor = (z: HazardZone) =>
      z.severity === 'blocked' ? '#dc2626' : z.severity === 'slow' ? '#f59e0b' : '#0ea5e9';
    return zones
      .filter(z => (z.status === 'active' || z.status === 'pending') && ts(z.ends_at) > closureNow)
      .map(z => ({
        id: `hz-${z.id}`, lat: z.lat, lng: z.lng, radius: z.radius_m,
        color: z.status === 'pending' ? '#a855f7' : zoneColor(z),
        fillOpacity: z.status === 'pending' ? 0.07 : 0.14,
      }));
  }, [zones, showZones, closureNow]);

  const handlePick = useCallback((lat: number, lng: number) => {
    setPicked({ lat, lng });
  }, []);

  const changePickMode = useCallback((v: boolean) => {
    setPickMode(v);
    if (v) {
      setPicked(null);
      try { window.scrollTo({ top: 0, behavior: 'smooth' }); } catch { /* ignore */ }
    }
  }, []);

  return (
    <div>
      {/* ------------------------------------------- C3 verification queue */}
      <VerificationQueue now={now} />

      {/* --------------------------------------------------------- stats */}
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat
          icon={Siren}
          label="Active"
          value={<span className={criticalCount > 0 ? 'text-red-600' : undefined}>{activeIncidents.length}</span>}
          sub={criticalCount > 0 ? `${criticalCount} critical` : 'no critical'}
          tone={criticalCount > 0 ? 'red' : 'neutral'}
        />
        <Stat
          icon={Truck}
          label="Units ready"
          value={unitsIdle}
          sub={`of ${ambulances.length} units`}
          tone="blue"
        />
        <Stat
          icon={Building2}
          label="Hospitals"
          value={`${hospitalsOnline}/${hospitals.length}`}
          sub="online now"
          tone={hospitalsOnline > 0 ? 'green' : 'red'}
        />
        <Stat
          icon={Timer}
          label="GH breaches"
          value={<span className={breaches > 0 ? 'text-red-600' : undefined}>{breaches}</span>}
          sub="over 60 min old"
          tone={breaches > 0 ? 'red' : 'neutral'}
        />
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_400px]">
        {/* ------------------------------------- left: sticky live map */}
        <div className="min-w-0 lg:sticky lg:top-20 lg:self-start">
          <div className="relative h-[300px] overflow-hidden rounded-3xl border border-neutral-200 shadow-card lg:h-[560px]">
            <MapView
              key={`${showReports}-${showZones}-${pickMode}`}
              markers={markers}
              circles={circles}
              className="h-full w-full"
              onClick={pickMode ? handlePick : undefined}
            />
            {pickMode && (
              <div className="pointer-events-none absolute inset-x-0 top-3 z-10 flex justify-center px-3">
                <div className="pointer-events-auto flex max-w-full items-center gap-2 rounded-full bg-neutral-900/90 px-3.5 py-2 text-[11px] font-semibold text-white shadow-card backdrop-blur">
                  <MapPin size={13} className="shrink-0 text-red-400" />
                  <span className="truncate">
                    {picked
                      ? `Picked ${picked.lat.toFixed(4)}, ${picked.lng.toFixed(4)} — tap to move`
                      : 'Tap the map to pick a point'}
                  </span>
                  <button
                    type="button"
                    onClick={() => changePickMode(false)}
                    aria-label="Stop picking"
                    className="ml-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white/15 text-white transition hover:bg-white/25"
                  >
                    <X size={12} />
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* legend */}
          <div className="mt-2.5 flex flex-wrap items-center gap-x-3.5 gap-y-1.5 px-1">
            {LEGEND.map(l => (
              <span key={l.label} className="inline-flex items-center gap-1.5 text-[10px] font-semibold text-neutral-500">
                <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${l.swatch}`} />
                {l.label}
              </span>
            ))}
          </div>

          {/* layers + pins */}
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-2xl border border-neutral-200 bg-white px-3.5 py-2 shadow-card">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <div className="flex items-center gap-2">
                <Toggle checked={showReports} onChange={setShowReports} tone="neutral" label="Show citizen reports on map" />
                <span className="text-xs font-semibold text-neutral-700">Reports</span>
              </div>
              <div className="flex items-center gap-2">
                <Toggle checked={showZones} onChange={setShowZones} tone="neutral" label="Show hazard zones on map" />
                <span className="text-xs font-semibold text-neutral-700">Zones</span>
              </div>
            </div>
            <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-neutral-400">
              <Layers size={12} /> {markers.length} pins · {circles.length} rings
            </span>
          </div>
        </div>

        {/* ----------------------------------- right: incidents + detail */}
        <div className="flex min-w-0 flex-col gap-4">
          {/* mobile: horizontal incident cards */}
          <div className="order-1 lg:hidden">
            <div className="mb-2 flex items-end justify-between gap-2">
              <div>
                <h2 className="text-[15px] font-bold tracking-tight text-neutral-900">Incidents</h2>
                <p className="text-xs text-neutral-500">{activeIncidents.length} active · tap to open</p>
              </div>
            </div>
            <div className="-mx-4 flex gap-2.5 overflow-x-auto px-4 pb-1 no-scrollbar">
              {sortedIncidents.map(i => {
                const active = selected?.id === i.id;
                const unit = ambulances.find(a => a.id === i.assigned_ambulance_ids?.[0]);
                return (
                  <button
                    key={i.id}
                    type="button"
                    onClick={() => onSelect(i.id)}
                    aria-pressed={active}
                    className={`w-[218px] shrink-0 rounded-2xl border bg-white p-3 text-left shadow-card transition ${
                      active ? 'border-neutral-900 ring-1 ring-neutral-900' : 'border-neutral-200 hover:border-neutral-300'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span className={`h-2 w-2 shrink-0 rounded-full ${SEV_DOT[i.severity]}`} />
                      <span className="truncate text-sm font-bold text-neutral-900">{patientName(i)}</span>
                      {i.severity === 'critical' && i.status !== 'Closed' && (
                        <AlertTriangle size={13} className="ml-auto shrink-0 text-red-600" />
                      )}
                    </div>
                    <div className="mt-1.5 flex items-center gap-1.5">
                      <Badge tone={STATUS_TONE[i.status]} dot>{i.status}</Badge>
                      <span className="text-[11px] font-medium text-neutral-500">{SEV_TEXT[i.severity]}</span>
                    </div>
                    <div className="mt-1.5 flex items-center justify-between text-[11px] text-neutral-500">
                      <span className="font-mono">{unit?.unit_code ?? 'No unit'}</span>
                      <span>{timeAgo(ts(i.timestamps?.crash ?? i.created_at), now)}</span>
                    </div>
                  </button>
                );
              })}
              {sortedIncidents.length === 0 && (
                <div className="w-full rounded-2xl border border-dashed border-neutral-200 px-3 py-6 text-center text-xs text-neutral-400">
                  No incidents yet.
                </div>
              )}
            </div>
          </div>

          {/* desktop: vertical incident selector */}
          <div className="order-1 hidden lg:block">
            <Card className="!p-2.5">
              <div className="flex items-center justify-between px-1.5 pb-2 pt-1">
                <span className="text-[11px] font-bold uppercase tracking-wider text-neutral-400">Incidents</span>
                <span className="text-[11px] font-semibold text-neutral-400">
                  {activeIncidents.length} active · {incidents.length} total
                </span>
              </div>
              <div className="space-y-1">
                {sortedIncidents.map(i => {
                  const active = selected?.id === i.id;
                  const unit = ambulances.find(a => a.id === i.assigned_ambulance_ids?.[0]);
                  return (
                    <button
                      key={i.id}
                      type="button"
                      onClick={() => onSelect(i.id)}
                      aria-pressed={active}
                      className={`flex w-full items-center gap-2.5 rounded-2xl px-2.5 py-2 text-left transition-colors ${
                        active ? 'bg-neutral-900' : 'hover:bg-neutral-100'
                      }`}
                    >
                      <span className={`h-2 w-2 shrink-0 rounded-full ${SEV_DOT[i.severity]}`} />
                      <div className="min-w-0 flex-1">
                        <div className={`truncate text-sm font-bold ${active ? 'text-white' : 'text-neutral-900'} ${i.status === 'Closed' ? 'opacity-60' : ''}`}>
                          {patientName(i)}
                        </div>
                        <div className={`mt-0.5 flex items-center gap-1 truncate text-[11px] ${active ? 'text-neutral-400' : 'text-neutral-500'}`}>
                          <span className="font-mono">{unit?.unit_code ?? 'No unit'}</span>
                          <span>·</span>
                          <span>{timeAgo(ts(i.timestamps?.crash ?? i.created_at), now)}</span>
                          <span>·</span>
                          <span>{SEV_TEXT[i.severity]}</span>
                        </div>
                      </div>
                      <Badge tone={STATUS_TONE[i.status]} dot>{i.status}</Badge>
                      <ChevronRight size={15} className={`shrink-0 ${active ? 'text-neutral-500' : 'text-neutral-300'}`} />
                    </button>
                  );
                })}
                {sortedIncidents.length === 0 && (
                  <div className="rounded-2xl border border-dashed border-neutral-200 px-3 py-6 text-center text-xs text-neutral-400">
                    No incidents yet. New crashes and SOS alerts appear here automatically.
                  </div>
                )}
              </div>
            </Card>
          </div>

          {/* selected incident detail */}
          <div className="order-2 min-w-0">
            {selected ? (
              <IncidentDetail
                key={selected.id}
                incident={selected}
                ambulances={ambulances}
                hospitals={hospitals}
                cases={cases}
                requests={requests}
                packets={packets}
                notifications={notifications}
                audits={audits}
                now={now}
              />
            ) : (
              <Card>
                <p className="text-sm text-neutral-500">
                  No incidents yet. New crashes and SOS alerts will appear here automatically.
                </p>
              </Card>
            )}
          </div>

          {/* C4 intake + hazard zones (after the incident panel on both mobile and desktop) */}
          <div className="order-3 flex min-w-0 flex-col gap-3">
            <Card className="!p-3.5">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-sm font-bold text-neutral-900">Phone-call incident (C4)</div>
                  <div className="text-[11px] text-neutral-500">Operator is the verifier — dispatches immediately</div>
                </div>
                <Btn
                  variant="dark"
                  icon={PhoneCall}
                  className="!min-h-[38px] shrink-0 !px-3 !text-xs"
                  onClick={() => { setPicked(null); setPickMode(true); setPhoneModal(true); }}
                >
                  Log call
                </Btn>
              </div>
            </Card>
            <HazardZonesCard
              now={now}
              pickMode={pickMode}
              onPickModeChange={changePickMode}
              picked={picked}
              onPickedChange={setPicked}
            />
          </div>
        </div>
      </div>

      <PhoneIncidentModal open={phoneModal} onClose={() => { setPhoneModal(false); if (pickMode) changePickMode(false); }} picked={picked} />
    </div>
  );
}
