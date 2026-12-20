'use client';
import type { ReactNode } from 'react';
import { Badge, CASE_STATUS_LABEL, rpc, sevLabel, sevTone, toast } from '@setu/shared';
import type { Ambulance, AppNotification, Incident, PatientCase } from '@setu/shared';
import { Building2, ClipboardList, Clock, FileText, Navigation, Route as RouteIcon, Siren, Truck, Users, WifiOff } from 'lucide-react';
import { Btn, Panel, Tag, minutesSince } from './dark';

export function DispatchTab({
  unit, driverName, active, caseRow, hospitalName, notifications, now, offline, onOpenRoute, onOpenTriage, onOpenHandoff, onGoAvailable,
}: {
  unit: Ambulance;
  driverName: string;
  active?: Incident;
  caseRow?: PatientCase;
  hospitalName?: string;
  notifications: AppNotification[];
  now: number;
  offline: boolean;
  onOpenRoute: () => void;
  onOpenTriage: () => void;
  onOpenHandoff: () => void;
  onGoAvailable: () => void;
}) {
  if (active) {
    const snap = (active.patient_snapshot ?? {}) as Record<string, unknown>;
    const name = typeof snap.full_name === 'string' && snap.full_name ? snap.full_name : 'Unidentified patient';
    const blood = typeof snap.blood_group === 'string' ? snap.blood_group : '';
    const mins = minutesSince(active.timestamps?.crash ?? active.created_at, now);
    const victims = active.victims_count ?? 1;
    const nextAction =
      active.status === 'Dispatched'
        ? 'Head to the crash scene'
        : active.status === 'On Scene'
          ? hospitalName
            ? `Pick up and transport to ${hospitalName}`
            : 'Pick up patient — select a hospital'
          : active.status === 'En Route'
            ? hospitalName
              ? `Transport to ${hospitalName}`
              : 'Select a destination hospital'
            : active.status === 'Admitted'
              ? 'Hand over to the hospital team'
              : 'Awaiting updated dispatch instructions';

    return (
      <div className="space-y-3">
        <Panel className="!border-red-200 bg-gradient-to-b from-red-50 to-white">
          <div className="flex items-start justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge tone={sevTone[active.severity]} dot>{sevLabel[active.severity]}</Badge>
              <Tag tone="blue">{active.status === 'Dispatched' ? 'Assigned' : active.status === 'On Scene' ? 'On scene' : active.status === 'En Route' ? 'En route' : active.status}</Tag>
            </div>
            <span className="shrink-0 font-mono text-[10px] font-semibold text-neutral-500">{active.id}</span>
          </div>

          <div className="mt-3 flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="truncate text-xl font-black leading-tight tracking-tight text-neutral-900">{name}</div>
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                {blood && <Tag tone="red">{blood}</Tag>}
                <Tag tone="neutral">
                  <Users size={11} />
                  {victims} {victims === 1 ? 'victim' : 'victims'}
                </Tag>
                {mins != null && (
                  <Tag tone={mins > 45 ? 'amber' : 'neutral'}>
                    <Clock size={11} />
                    {mins} min since crash
                  </Tag>
                )}
              </div>
            </div>
          </div>

          <div className="mt-3 rounded-2xl border border-neutral-200 bg-neutral-50 p-3.5">
            <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wide text-neutral-500">
              <Building2 size={13} />
              Destination hospital
            </div>
            <div className="mt-1 text-[15px] font-bold text-neutral-900">{hospitalName ?? 'Not selected yet'}</div>
            {caseRow && (
              <div className="mt-1.5 text-[11px] font-semibold text-neutral-500">
                ER status: <span className="text-neutral-600">{CASE_STATUS_LABEL[caseRow.status]}</span>
              </div>
            )}
          </div>

          <div className="mt-3 flex items-start gap-2.5 rounded-2xl border border-red-200 bg-red-50 px-3.5 py-3">
            <RouteIcon size={16} className="mt-0.5 shrink-0 text-red-600" />
            <div className="text-sm font-bold leading-snug text-neutral-800">{nextAction}</div>
          </div>
        </Panel>

        <Btn variant="primary" full icon={Navigation} onClick={onOpenRoute}>Open Route</Btn>
        <div className="grid grid-cols-2 gap-2">
          <Btn variant="ghost" icon={ClipboardList} onClick={onOpenTriage}>Care report</Btn>
          <Btn variant="ghost" icon={FileText} onClick={onOpenHandoff}>Handoff</Btn>
        </div>
      </div>
    );
  }

  if (offline) {
    return (
      <div className="space-y-3">
        <Panel className="flex flex-col items-center py-10 text-center">
          <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-amber-50 text-amber-600 ring-1 ring-inset ring-amber-200">
            <WifiOff size={28} />
          </div>
          <div className="mt-4 text-lg font-black tracking-tight text-neutral-900">You are offline</div>
          <div className="mt-1 max-w-[250px] text-xs font-medium leading-relaxed text-neutral-500">
            Dispatch offers are paused for {unit.unit_code} while you are offline.
          </div>
          <Btn variant="success" className="mt-5" icon={Truck} onClick={onGoAvailable}>Go available</Btn>
        </Panel>
        <UnitInfo unit={unit} driverName={driverName} recent={0} />
      </div>
    );
  }

  const recent = notifications.filter(n => {
    if (n.recipient_type !== 'ambulance') return false;
    if (!n.recipient.includes(unit.unit_code)) return false;
    const t = Date.parse(n.created_at);
    return Number.isFinite(t) && now - t >= 0 && now - t <= 3600000;
  }).length;

  const simulateCrash = () => {
    const j = () => (Math.random() - 0.5) * 0.004;
    try {
      rpc.createIncident({
        client_id: `demo-crash-${Date.now()}`,
        lat: unit.lat + j(),
        lng: unit.lng + j(),
        source: 'auto_crash',
        severity: 'moderate',
        patient_snapshot: { full_name: 'Demo Patient' },
      });
      toast('Crash alert broadcast to nearby units', 'success');
    } catch (e: any) {
      toast(e?.message ?? 'Could not create demo alert', 'error');
    }
  };

  return (
    <div className="space-y-3">
      <Panel className="flex flex-col items-center py-10 text-center">
        <div className="relative flex h-16 w-16 items-center justify-center rounded-full bg-emerald-50 ring-1 ring-inset ring-emerald-200">
          <span className="absolute inset-0 animate-ping rounded-full bg-emerald-500/20" />
          <Truck size={28} className="relative text-emerald-600" />
        </div>
        <div className="mt-4 text-lg font-black tracking-tight text-neutral-900">Available — waiting for dispatch</div>
        <div className="mt-1 text-xs font-medium text-neutral-500">Stay online to receive crash alerts for {unit.unit_code}</div>
      </Panel>
      <Panel className="!border-dashed">
        <div className="text-[11px] font-bold uppercase tracking-[0.14em] text-neutral-500">Demo</div>
        <div className="mt-1 text-[13px] font-medium leading-relaxed text-neutral-600">
          Simulate a crash detected near this unit — the CRASH ALERT takeover appears exactly like a real dispatch.
        </div>
        <Btn variant="amber" className="mt-3" icon={Siren} onClick={simulateCrash}>Simulate crash alert</Btn>
      </Panel>
      <UnitInfo unit={unit} driverName={driverName} recent={recent} />
    </div>
  );
}

function UnitInfo({ unit, driverName, recent }: { unit: Ambulance; driverName: string; recent: number }) {
  const rows: { k: string; v: ReactNode }[] = [
    { k: 'Callsign', v: <span className="font-bold text-neutral-900">{unit.unit_code}</span> },
    { k: 'Type', v: <Tag tone={unit.type === 'ALS' ? 'red' : 'blue'}>{unit.type}</Tag> },
    { k: 'Driver', v: <span className="font-semibold text-neutral-600">{driverName}</span> },
    { k: 'Position', v: <span className="font-mono text-xs font-semibold tabular-nums text-neutral-600">{unit.lat.toFixed(4)}, {unit.lng.toFixed(4)}</span> },
    { k: 'Last status', v: <span className={`font-semibold ${unit.status === 'offline' ? 'text-amber-700' : 'text-emerald-700'}`}>{unit.status === 'idle' ? 'Available' : unit.status === 'offline' ? 'Offline' : unit.status}</span> },
    { k: 'Notifications', v: <span className="font-semibold text-neutral-600">{recent} in the last hour</span> },
  ];
  return (
    <Panel>
      <div className="text-[11px] font-bold uppercase tracking-[0.14em] text-neutral-500">Unit</div>
      <dl className="mt-1.5 divide-y divide-neutral-200">
        {rows.map(r => (
          <div key={r.k} className="flex min-h-[44px] items-center justify-between gap-3 py-2">
            <dt className="text-[13px] font-medium text-neutral-500">{r.k}</dt>
            <dd className="text-right text-[13px]">{r.v}</dd>
          </div>
        ))}
      </dl>
    </Panel>
  );
}
