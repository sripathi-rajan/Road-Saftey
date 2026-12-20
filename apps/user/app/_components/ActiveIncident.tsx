'use client';
import { useEffect, useState } from 'react';
import {
  Badge, Btn, Card, Modal, SectionTitle, rpc, sevLabel, sevTone, toast, useDb, writeStore,
  type Ambulance, type AppNotification, type Hospital, type Incident,
} from '@setu/shared';
import { Check, Info, MapPin, Phone, Send, ShieldAlert, Siren } from 'lucide-react';
import { Call112Button } from './Call112';
import { fmtTime, timeAgo } from './helpers';

const STEPS: { status: string; key: string }[] = [
  { status: 'Reported', key: 'crash' },
  { status: 'Dispatched', key: 'dispatch' },
  { status: 'On Scene', key: 'on_scene' },
  { status: 'En Route', key: 'pickup' },
  { status: 'Admitted', key: 'admitted' },
];

const AMB_STATUS: Record<string, string> = {
  assigned: 'Assigned',
  on_scene: 'On scene',
  en_route: 'En route',
  idle: 'Available',
  offline: 'Offline',
};

function statusTone(status: string): 'amber' | 'blue' | 'green' {
  if (status === 'Reported') return 'amber';
  if (status === 'Dispatched' || status === 'On Scene' || status === 'En Route') return 'blue';
  return 'green';
}

function noteTone(status: string): 'green' | 'amber' | 'red' | 'neutral' {
  if (status === 'queued') return 'amber';
  if (status === 'failed') return 'red';
  if (status === 'sent' || status === 'delivered' || status === 'mock') return 'green';
  return 'neutral';
}

function noteLabel(status: string): string {
  if (status === 'sent' || status === 'delivered' || status === 'mock') return 'Sent';
  if (status === 'queued') return 'Queued';
  if (status === 'failed') return 'Failed';
  return status;
}

/** Focused "Help is on the way" view for the citizen's own active incident. */
export default function ActiveIncident({ incident, accountId }: { incident: Incident; accountId: string }) {
  const [ambulances] = useDb<Ambulance[]>('ambulances');
  const [hospitals] = useDb<Hospital[]>('hospitals');
  const [notifications] = useDb<AppNotification[]>('notifications');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [cancelling, setCancelling] = useState(false);

  const status = incident.status;
  const sev = incident.severity;
  const currentIdx = Math.max(0, STEPS.findIndex(s => s.status === status));
  const canCancel = status === 'Reported';

  const ambId = incident.assigned_ambulance_ids?.[0];
  const amb = ambId ? ambulances.find(a => a.id === ambId) ?? null : null;
  const hosp = incident.assigned_hospital_id ? hospitals.find(h => h.id === incident.assigned_hospital_id) ?? null : null;

  const wave = incident.broadcast?.wave ?? 0;
  const offers = incident.broadcast?.offers ?? [];
  const offerUnits = offers
    .map(o => ambulances.find(a => a.id === o.ambulance_id)?.unit_code ?? o.ambulance_id)
    .filter(Boolean);

  const notes = (Array.isArray(notifications) ? notifications : [])
    .filter(n => n && n.incident_id === incident.id)
    .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());

  // A dispatch that arrives while the confirm sheet is open makes cancelling unsafe.
  useEffect(() => {
    if (!canCancel && confirmOpen) setConfirmOpen(false);
  }, [canCancel, confirmOpen]);

  const cancelSos = () => {
    if (cancelling) return;
    if (incident.status !== 'Reported') {
      setConfirmOpen(false);
      return;
    }
    setCancelling(true);
    try {
      rpc.setIncidentStatus({ incident_id: incident.id, status: 'Closed', role: 'citizen' });
      setConfirmOpen(false);
      writeStore(`user_queued_sos_${accountId}`, false);
      writeStore(`user_active_${accountId}`, null);
      toast('SOS cancelled', 'success');
    } catch (e: any) {
      toast(e?.message ?? 'Something went wrong', 'error');
    } finally {
      setCancelling(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Hero */}
      <Card className="overflow-hidden !p-0">
        <div className="bg-red-600 px-5 py-5 text-white">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-white/15">
              <Siren size={22} className="animate-pulse" />
            </span>
            <div className="min-w-0">
              <h1 className="text-xl font-black tracking-tight">Help is on the way</h1>
              <p className="truncate font-mono text-[11px] font-medium text-red-100">{incident.id}</p>
            </div>
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <Badge tone={sevTone[sev]} dot>
              {sevLabel[sev]}
            </Badge>
            <Badge tone="neutral">
              {incident.source === 'auto_crash' ? 'Auto crash'
                : incident.source === 'manual_sos' ? 'Manual SOS'
                : incident.source === 'bystander_report' ? 'Bystander report'
                : 'Phone call'}
            </Badge>
            <Badge tone={statusTone(status)} dot>
              {status}
            </Badge>
          </div>
        </div>
      </Card>

      {/* Status timeline */}
      <Card>
        <SectionTitle title="Response status" />
        <ol className="mt-2">
          {STEPS.map((s, i) => {
            const done = i < currentIdx;
            const current = i === currentIdx;
            const reached = done || current;
            const ts = incident.timestamps?.[s.key];
            return (
              <li key={s.status} className="flex gap-3">
                <div className="flex flex-col items-center">
                  <span
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 ${
                      current
                        ? 'border-red-600 bg-red-600 text-white'
                        : done
                          ? 'border-emerald-500 bg-emerald-500 text-white'
                          : 'border-neutral-200 bg-white text-neutral-300'
                    }`}
                  >
                    {done ? (
                      <Check size={13} strokeWidth={3} />
                    ) : current ? (
                      <span className="h-2 w-2 animate-pulse rounded-full bg-white" />
                    ) : (
                      <span className="h-1.5 w-1.5 rounded-full bg-neutral-300" />
                    )}
                  </span>
                  {i < STEPS.length - 1 && (
                    <span className={`w-0.5 flex-1 ${done ? 'bg-emerald-400' : 'bg-neutral-200'}`} style={{ minHeight: 20 }} />
                  )}
                </div>
                <div className={`flex flex-1 items-start justify-between gap-2 ${i < STEPS.length - 1 ? 'pb-3' : ''}`}>
                  <span
                    className={`text-sm font-semibold ${
                      current ? 'text-red-700' : reached ? 'text-neutral-900' : 'text-neutral-400'
                    }`}
                  >
                    {s.status}
                  </span>
                  {reached && ts && (
                    <span className="shrink-0 text-[11px] font-medium tabular-nums text-neutral-400">{fmtTime(ts)}</span>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      </Card>

      {/* Ambulance */}
      <Card>
        <SectionTitle title="Ambulance" />
        {amb ? (
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-red-50 text-red-600">
              <Siren size={20} />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="text-base font-extrabold tracking-tight text-neutral-900">{amb.unit_code}</span>
                <Badge tone="neutral">{amb.type}</Badge>
              </div>
              <p className="truncate text-xs font-medium text-neutral-500">
                {amb.driver_name ? `${amb.driver_name} · ` : ''}
                {AMB_STATUS[amb.status] ?? amb.status}
              </p>
            </div>
            <span
              className="inline-flex shrink-0 items-center gap-1.5 text-[11px] font-bold text-neutral-500"
              aria-label={`Unit ${AMB_STATUS[amb.status] ?? amb.status}`}
            >
              <span
                className={`h-2.5 w-2.5 rounded-full ${amb.status === 'offline' ? 'bg-neutral-300' : 'animate-pulse bg-emerald-500'}`}
              />
            </span>
          </div>
        ) : canCancel ? (
          <div className="rounded-2xl bg-neutral-50 px-4 py-3.5">
            <div className="flex items-center gap-2 text-sm font-bold text-neutral-900">
              <span className="relative flex h-2.5 w-2.5">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-amber-400 opacity-70" />
                <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-amber-500" />
              </span>
              Finding nearest unit…
            </div>
            <p className="mt-1.5 text-xs font-medium text-neutral-500">
              {wave > 0
                ? `Broadcast wave ${wave} · ${offers.length} unit${offers.length === 1 ? '' : 's'} notified`
                : 'Broadcasting to nearby units'}
            </p>
            {offerUnits.length > 0 && (
              <p className="mt-1 text-xs font-medium text-neutral-500">{offerUnits.join(', ')}</p>
            )}
          </div>
        ) : (
          <p className="text-sm font-medium text-neutral-500">No unit assigned yet</p>
        )}
      </Card>

      {/* Hospital */}
      {hosp && (
        <Card>
          <SectionTitle title="Hospital" />
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-sky-50 text-sky-600">
              <MapPin size={20} />
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-bold text-neutral-900">{hosp.name}</p>
              <p className="text-xs font-medium text-neutral-500">Trauma level {hosp.trauma_level}</p>
            </div>
          </div>
        </Card>
      )}

      {/* Alerts sent */}
      <Card>
        <SectionTitle title="Alerts sent" />
        {notes.length === 0 ? (
          <p className="text-sm font-medium text-neutral-500">Sending alerts…</p>
        ) : (
          <ul className="divide-y divide-neutral-100">
            {notes.map(n => (
              <li key={n.id} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-neutral-100 text-neutral-500">
                  {n.channel === 'call' ? <Phone size={14} /> : n.channel === 'sms' ? <Send size={14} /> : <Info size={14} />}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-neutral-800">{n.recipient}</p>
                  <p className="text-[11px] font-medium uppercase tracking-wide text-neutral-400">
                    {n.channel} · {timeAgo(n.created_at)}
                  </p>
                </div>
                <Badge tone={noteTone(n.status)}>{noteLabel(n.status)}</Badge>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {/* Actions */}
      <div className="space-y-2.5 pt-1">
        <Call112Button
          incidentId={incident.id}
          className="inline-flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl bg-red-600 px-6 text-base font-semibold text-white shadow-sos transition-all duration-150 hover:bg-red-700 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 focus-visible:ring-offset-2"
        />
        {canCancel && (
          <Btn variant="outline" icon={ShieldAlert} className="w-full" onClick={() => setConfirmOpen(true)}>
            {"Cancel — I'm safe"}
          </Btn>
        )}
      </div>

      <Modal
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title="Cancel this SOS?"
        size="sm"
        footer={
          <div className="flex flex-col gap-2">
            <Btn variant="danger" icon={ShieldAlert} className="w-full" disabled={cancelling} onClick={cancelSos}>
              {"Yes, I'm safe — cancel SOS"}
            </Btn>
            <Btn variant="ghost" className="w-full" onClick={() => setConfirmOpen(false)}>
              Keep SOS active
            </Btn>
          </div>
        }
      >
        <p className="text-sm leading-relaxed text-neutral-600">
          Responders will be told you no longer need help. Only cancel if you are safe.
        </p>
      </Modal>
    </div>
  );
}
