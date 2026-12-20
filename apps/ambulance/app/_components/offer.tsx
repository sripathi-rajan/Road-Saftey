'use client';
import { useState } from 'react';
import { Badge, ROUTING, haversineKm, sevLabel, sevTone, toast } from '@setu/shared';
import type { Ambulance, Incident } from '@setu/shared';
import { Check, Copy, ExternalLink, MapPin, Siren, Timer, Users } from 'lucide-react';
import { Btn, ChipBtn, Modal, Ring, Tag, TextField } from './dark';
import { SlideToAccept } from './slide';

const DECLINE_REASONS = ['Too far', 'Already on another call', 'Vehicle issue'];

function joinList(v: unknown): string {
  if (Array.isArray(v)) return v.filter(x => typeof x === 'string' || typeof x === 'number').map(String).join(', ');
  if (typeof v === 'string') return v;
  return '';
}

export function OfferTakeover({
  inc, expiresAt, now, unit, onAccept, onDecline,
}: {
  inc: Incident;
  expiresAt: number;
  now: number;
  unit: Ambulance;
  onAccept: () => void;
  onDecline: (reason: string) => void;
}) {
  const [declineOpen, setDeclineOpen] = useState(false);
  const [reasonPick, setReasonPick] = useState('');
  const [reasonText, setReasonText] = useState('');
  const [copied, setCopied] = useState(false);

  const secsLeft = Math.max(0, Math.ceil((expiresAt - now) / 1000));
  const pct = Math.max(0, Math.min(100, (secsLeft / ROUTING.offerWindowSec) * 100));
  const km = haversineKm(unit.lat, unit.lng, inc.lat, inc.lng);
  const acc = typeof inc.accuracy === 'number' ? inc.accuracy : null;
  const snap = (inc.patient_snapshot ?? {}) as Record<string, unknown>;
  const crashAt = inc.timestamps?.crash ?? inc.created_at;
  const crashMs = Date.parse(crashAt ?? '');
  const crashMins = Number.isFinite(crashMs) ? Math.max(0, Math.floor((now - crashMs) / 60000)) : null;
  const patientName = typeof snap.full_name === 'string' ? snap.full_name : '';
  const blood = typeof snap.blood_group === 'string' ? snap.blood_group : '';
  const allergies = joinList(snap.allergies);
  const conditions = joinList(snap.conditions);
  const victims = inc.victims_count ?? 1;

  const copyCoords = async () => {
    try {
      if (!navigator.clipboard || !navigator.clipboard.writeText) throw new Error('Clipboard unavailable');
      await navigator.clipboard.writeText(`${inc.lat.toFixed(6)}, ${inc.lng.toFixed(6)}`);
      setCopied(true);
      toast('Coordinates copied', 'success');
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      toast('Could not copy coordinates', 'error');
    }
  };

  const confirmDecline = () => {
    const finalReason = (reasonText.trim() || reasonPick || 'Declined').slice(0, 200);
    setDeclineOpen(false);
    setReasonText('');
    setReasonPick('');
    onDecline(finalReason);
  };

  return (
    <div className="fixed inset-0 z-[1300] flex flex-col bg-neutral-950 text-neutral-100" role="dialog" aria-modal="true" aria-label="Incoming crash dispatch">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-60 bg-gradient-to-b from-red-950/50 to-transparent" />

      <div className="relative mx-auto flex min-h-0 w-full max-w-md flex-1 flex-col overflow-y-auto px-5 pb-5 pt-5">
        {/* Header: pulsing alert + countdown */}
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="inline-flex items-center gap-2 rounded-full border border-red-800 bg-red-950/60 px-3 py-1.5">
              <span className="relative flex h-2.5 w-2.5">
                <span className="absolute inset-0 animate-ping rounded-full bg-red-500/70" />
                <span className="relative h-2.5 w-2.5 rounded-full bg-red-500" />
              </span>
              <span className="text-[11px] font-black uppercase tracking-[0.18em] text-red-300">Crash alert</span>
            </div>
            <div className="mt-3 flex items-center gap-2.5">
              <span className="flex h-11 w-11 shrink-0 animate-pulse items-center justify-center rounded-2xl bg-red-600 text-white shadow-sos">
                <Siren size={22} />
              </span>
              <div className="min-w-0">
                <div className="text-[22px] font-black leading-tight tracking-tight text-white">Incoming dispatch</div>
                <div className="font-mono text-[11px] font-semibold text-neutral-500">{inc.id}</div>
              </div>
            </div>
          </div>
          <div className="shrink-0">
            <Ring pct={pct} size={74} stroke={7} color="#dc2626" track="#262626" label={`${secsLeft} seconds left to respond`}>
              <span className="text-xl font-black leading-none tabular-nums text-white">{secsLeft}</span>
              <span className="mt-0.5 text-[8px] font-bold uppercase tracking-widest text-neutral-500">sec</span>
            </Ring>
          </div>
        </div>

        {/* Distance + triage */}
        <div className="mt-5 rounded-3xl border border-neutral-800 bg-neutral-900 p-4">
          <div className="flex items-end justify-between gap-3">
            <div className="min-w-0">
              <div className="text-4xl font-black leading-none tabular-nums tracking-tight text-white">
                {km.toFixed(1)}
                <span className="ml-1 text-base font-bold text-neutral-400">km</span>
              </div>
              <div className="mt-1.5 text-[11px] font-semibold text-neutral-500">
                From {unit.unit_code} · scene {acc != null ? `±${Math.round(acc)} m` : 'GPS pin'}
              </div>
            </div>
            <div className="flex shrink-0 flex-col items-end gap-1.5">
              <Badge tone={sevTone[inc.severity]} dot>{sevLabel[inc.severity]}</Badge>
              {crashMins != null && (
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold tabular-nums text-neutral-400">
                  <Timer size={12} />
                  {crashMins} min since crash
                </span>
              )}
            </div>
          </div>
          <div className="mt-3 flex flex-wrap gap-1.5">
            <Tag tone={inc.severity === 'critical' ? 'red' : inc.severity === 'moderate' ? 'amber' : 'green'}>
              <Users size={11} />
              {victims} {victims === 1 ? 'victim' : 'victims'}
            </Tag>
            <Tag tone="neutral">{unit.unit_code} · {unit.type}</Tag>
            <Tag tone="neutral">
              {inc.source === 'auto_crash' ? 'Auto crash detection'
                : inc.source === 'manual_sos' ? 'Manual SOS'
                : inc.source === 'bystander_report' ? 'Bystander report'
                : 'Phone call'}
            </Tag>
          </div>
        </div>

        {/* Location */}
        <div className="mt-3 rounded-3xl border border-neutral-800 bg-neutral-900 p-4">
          <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wide text-neutral-500">
            <MapPin size={13} />
            Crash location
          </div>
          <div className="mt-2 font-mono text-[16px] font-bold tabular-nums tracking-tight text-white">
            {inc.lat.toFixed(5)}, {inc.lng.toFixed(5)}
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <Btn variant="ghost" size="sm" icon={copied ? Check : Copy} onClick={copyCoords}>
              {copied ? 'Copied' : 'Copy coords'}
            </Btn>
            <a
              href={`https://www.google.com/maps?q=${inc.lat},${inc.lng}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-2xl border border-neutral-700 bg-transparent px-4 text-sm font-semibold text-neutral-100 transition hover:bg-neutral-800/70 active:scale-[0.98]"
            >
              <ExternalLink size={16} className="shrink-0" />
              Open in Maps
            </a>
          </div>
        </div>

        {/* Patient snapshot */}
        {patientName && (
          <div className="mt-3 rounded-3xl border border-neutral-800 bg-neutral-900 p-4">
            <div className="text-[11px] font-bold uppercase tracking-wide text-neutral-500">Patient snapshot</div>
            <div className="mt-1.5 flex items-center justify-between gap-3">
              <div className="min-w-0 text-[15px] font-black text-white">{patientName}</div>
              {blood && <span className="shrink-0 rounded-lg border border-red-900/70 bg-red-950/60 px-2 py-1 text-xs font-black text-red-300">{blood}</span>}
            </div>
            {(allergies || conditions) && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {allergies && <Tag tone="amber">Allergy: {allergies}</Tag>}
                {conditions && <Tag tone="neutral">Condition: {conditions}</Tag>}
              </div>
            )}
          </div>
        )}

        {/* Actions */}
        <div className="mt-auto pt-5">
          <SlideToAccept onAccept={onAccept} label="Slide to accept" />
          <Btn variant="outline" full className="mt-2.5" onClick={() => setDeclineOpen(true)}>
            Decline dispatch
          </Btn>
        </div>
      </div>

      <Modal open={declineOpen} onClose={() => setDeclineOpen(false)} title="Decline dispatch">
        <div className="text-xs font-medium text-neutral-400">Tell dispatch why you cannot take this crash.</div>
        <div className="mt-3 flex flex-wrap gap-2">
          {DECLINE_REASONS.map(r => (
            <ChipBtn key={r} active={reasonPick === r} onClick={() => setReasonPick(prev => (prev === r ? '' : r))}>
              {r}
            </ChipBtn>
          ))}
        </div>
        <div className="mt-3">
          <TextField label="Other reason" value={reasonText} onChange={setReasonText} placeholder="Type a short reason" />
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2">
          <Btn variant="ghost" onClick={() => setDeclineOpen(false)}>Cancel</Btn>
          <Btn variant="primary" onClick={confirmDecline}>Decline</Btn>
        </div>
      </Modal>
    </div>
  );
}
