'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Badge, Btn, Card, Chip, Field, Modal, SectionTitle, toast, rpc, useDb,
  type Incident, type VerificationMethod,
} from '@setu/shared';

type ConfirmMethod = Exclude<VerificationMethod, 'unverified_dispatch'>;
import { AlertTriangle, CheckCheck, MapPin, Phone, ShieldAlert, Siren, X } from 'lucide-react';
import { ts, timeAgo } from './utils';

const OPEN_STATUSES = ['Pending verification', 'Reported', 'Dispatched', 'On Scene', 'En Route'];
const DUP_M = 150;
const DUP_SEC = 180;

function waitSecs(inc: Incident, now: number): number {
  return Math.max(0, Math.floor((now - ts(inc.verification?.waiting_since ?? inc.created_at)) / 1000));
}

/** Control verification queue — top of the ops screen. Sound + red at 60 s, escalation at 120 s. */
export default function VerificationQueue({ now }: { now: number }) {
  const [incidents] = useDb<Incident[]>('incidents');
  const pending = useMemo(
    () => incidents.filter(i => i.status === 'Pending verification')
      .sort((a, b) => ts(a.verification?.waiting_since ?? a.created_at) - ts(b.verification?.waiting_since ?? b.created_at)),
    [incidents],
  );

  // Mock "call log": which incidents the operator has called / found unanswered.
  const [called, setCalled] = useState<Record<string, 'called' | 'unanswered'>>({});
  const [rejectFor, setRejectFor] = useState<Incident | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [mergeFor, setMergeFor] = useState<Incident | null>(null);
  const [unverifiedFor, setUnverifiedFor] = useState<Incident | null>(null);
  const [unverifiedReason, setUnverifiedReason] = useState('');

  // Alert sound when the queue count grows.
  const countRef = useRef(0);
  const audioRef = useRef<AudioContext | null>(null);
  useEffect(() => {
    if (pending.length > countRef.current && pending.length > 0) {
      try {
        const AC: any = (window as any).AudioContext || (window as any).webkitAudioContext;
        if (AC) {
          audioRef.current ??= new AC();
          const ctx = audioRef.current;
          if (!ctx) throw new Error('no audio ctx');
          if (ctx.state === 'suspended') void ctx.resume().catch(() => {});
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.value = 740;
          const t = ctx.currentTime;
          g.gain.setValueAtTime(0.0001, t);
          g.gain.exponentialRampToValueAtTime(0.18, t + 0.02);
          g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
          osc.connect(g); g.connect(ctx.destination);
          osc.start(t); osc.stop(t + 0.32);
        }
      } catch { /* ignore */ }
      try { navigator.vibrate?.([300, 120, 300]); } catch { /* ignore */ }
    }
    countRef.current = pending.length;
  }, [pending.length]);

  if (pending.length === 0) return null;

  const duplicatesOf = (inc: Incident): Incident[] => incidents.filter(o =>
    o.id !== inc.id && OPEN_STATUSES.includes(o.status) &&
    haversineM(inc.lat, inc.lng, o.lat, o.lng) <= DUP_M &&
    Math.abs(ts(o.created_at) - ts(inc.created_at)) <= DUP_SEC * 1000,
  );

  const callReporter = (inc: Incident) => {
    try {
      rpc.logNotification({
        incident_id: inc.id, recipient_type: 'citizen',
        recipient: inc.reporter_name ?? inc.reporter_phone ?? 'Reporter',
        channel: 'call', status: 'mock',
      });
      setCalled(c => ({ ...c, [inc.id]: 'called' }));
      toast(`Mock call placed to ${inc.reporter_phone ?? 'reporter'}`, 'success');
    } catch (e: any) {
      toast(e?.message ?? 'Something went wrong', 'error');
    }
  };

  const markUnanswered = (inc: Incident) => {
    setCalled(c => ({ ...c, [inc.id]: 'unanswered' }));
    toast('Marked call unanswered — dispatch unverified now available', 'warning');
  };

  const confirm = (inc: Incident, method: ConfirmMethod) => {
    try {
      rpc.verifyIncident({ incident_id: inc.id, action: 'confirm', method, actor: 'control-ops' });
      toast(`Confirmed & dispatched — wave 1 sent for ${inc.id}`, 'success');
    } catch (e: any) {
      toast(e?.message ?? 'Something went wrong', 'error');
    }
  };

  const reject = () => {
    if (!rejectFor) return;
    try {
      rpc.verifyIncident({ incident_id: rejectFor.id, action: 'reject', reason: rejectReason.trim() || undefined, actor: 'control-ops' });
      toast('Report rejected — reporter notified', 'success');
      setRejectFor(null); setRejectReason('');
    } catch (e: any) {
      toast(e?.message ?? 'Something went wrong', 'error');
    }
  };

  const merge = (targetId: string) => {
    if (!mergeFor) return;
    try {
      rpc.verifyIncident({ incident_id: mergeFor.id, action: 'merge', merge_into: targetId, actor: 'control-ops' });
      toast('Reports merged — earliest timestamps kept', 'success');
      setMergeFor(null);
    } catch (e: any) {
      toast(e?.message ?? 'Something went wrong', 'error');
    }
  };

  const dispatchUnverified = () => {
    if (!unverifiedFor) return;
    try {
      rpc.verifyIncident({ incident_id: unverifiedFor.id, action: 'dispatch_unverified', reason: unverifiedReason.trim(), actor: 'control-ops' });
      toast('Dispatched unverified — flagged in audit', 'warning');
      setUnverifiedFor(null); setUnverifiedReason('');
    } catch (e: any) {
      toast(e?.message ?? 'Something went wrong', 'error');
    }
  };

  return (
    <section className="mb-4">
      <Card className="!border-amber-300 !bg-gradient-to-br from-amber-50 to-white">
        <SectionTitle
          title="Verification queue"
          sub={`${pending.length} bystander report${pending.length === 1 ? '' : 's'} waiting — Golden Hour runs from report time`}
          action={<Badge tone="amber" dot><Siren size={11} className="mr-1 inline" />{pending.length} pending</Badge>}
        />
        <div className="space-y-3">
          {pending.map(inc => {
            const secs = waitSecs(inc, now);
            const red = secs >= 60;
            const esc = secs >= 120;
            const dups = duplicatesOf(inc);
            const callState = called[inc.id];
            const loc = `${inc.lat.toFixed(4)}, ${inc.lng.toFixed(4)}`;
            return (
              <div key={inc.id} className={`rounded-2xl border p-3 ${red ? 'border-red-300 bg-red-50/60' : 'border-amber-200 bg-white'}`}>
                <div className="flex items-start gap-3">
                  {inc.photo_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={inc.photo_url} alt="Report photo" className="h-16 w-16 shrink-0 rounded-xl object-cover" />
                  ) : (
                    <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl bg-neutral-100 text-neutral-400">
                      <MapPin size={20} />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge tone={inc.severity === 'critical' ? 'red' : 'amber'} dot>{inc.severity}</Badge>
                      {dups.length > 0 && (
                        <Badge tone="purple"><AlertTriangle size={10} className="mr-0.5 inline" />possible duplicate ×{dups.length}</Badge>
                      )}
                      {esc && <Badge tone="red" dot><ShieldAlert size={10} className="mr-0.5 inline" />escalated</Badge>}
                      <span className="ml-auto font-mono text-[10px] font-semibold text-neutral-400">{inc.id}</span>
                    </div>
                    <p className="mt-1.5 line-clamp-2 text-xs font-medium text-neutral-700">
                      {inc.report_note?.trim() || 'No note'}
                    </p>
                    <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-neutral-500">
                      <span className="inline-flex items-center gap-1 font-mono"><MapPin size={11} />{loc}</span>
                      <span className="inline-flex items-center gap-1"><Phone size={11} />{inc.reporter_phone ?? '—'}</span>
                      <span>{inc.reporter_name ?? 'Anonymous'} · {timeAgo(ts(inc.created_at), now)}</span>
                      <span className={`ml-auto font-bold tabular-nums ${red ? 'text-red-600' : 'text-neutral-600'}`}>
                        waiting {secs >= 60 ? `${Math.floor(secs / 60)}m ${secs % 60}s` : `${secs}s`}
                      </span>
                    </div>
                  </div>
                </div>

                {/* actions */}
                <div className="mt-3 grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                  <Btn variant="outline" className="!min-h-[40px] !px-2 !text-[11px]" icon={Phone} onClick={() => callReporter(inc)}>
                    {callState === 'unanswered' ? 'Call unanswered' : 'Call reporter'}
                  </Btn>
                  {callState === 'called' && (
                    <Btn variant="ghost" className="!min-h-[40px] !px-2 !text-[11px]" onClick={() => markUnanswered(inc)}>
                      Mark unanswered
                    </Btn>
                  )}
                  <Btn variant="dark" className="!min-h-[40px] !px-2 !text-[11px]" icon={CheckCheck} onClick={() => confirm(inc, 'call_confirmed')}>
                    Confirm & dispatch
                  </Btn>
                  <Btn variant="ghost" className="!min-h-[40px] !px-2 !text-[11px]" onClick={() => { setRejectReason(''); setRejectFor(inc); }}>
                    Reject
                  </Btn>
                  <Btn variant="ghost" className="!min-h-[40px] !px-2 !text-[11px]" onClick={() => setMergeFor(inc)}>
                    Merge
                  </Btn>
                  <Btn
                    variant="danger" className="!min-h-[40px] !px-2 !text-[11px]"
                    disabled={callState !== 'unanswered'}
                    onClick={() => { setUnverifiedReason(''); setUnverifiedFor(inc); }}
                  >
                    Dispatch unverified
                  </Btn>
                </div>
                {callState === 'unanswered' && (
                  <p className="mt-1.5 text-[10px] font-semibold text-amber-700">Call unanswered — unverified dispatch is enabled (audited).</p>
                )}
              </div>
            );
          })}
        </div>
      </Card>

      {/* reject modal */}
      <Modal open={!!rejectFor} onClose={() => setRejectFor(null)} title="Reject report" size="sm"
        footer={<div className="flex gap-2"><Btn variant="outline" className="flex-1" onClick={() => setRejectFor(null)}>Cancel</Btn><Btn variant="danger" className="flex-1" onClick={reject}>Reject</Btn></div>}>
        <Field label="Reason (shown to reporter)" value={rejectReason} onChange={setRejectReason} placeholder="e.g. duplicate prank, already resolved" maxLength={200} />
      </Modal>

      {/* merge modal */}
      <Modal open={!!mergeFor} onClose={() => setMergeFor(null)} title="Merge with existing incident" size="sm"
        footer={<Btn variant="outline" className="w-full" onClick={() => setMergeFor(null)}>Cancel</Btn>}>
        <div className="space-y-2">
          <p className="text-xs text-neutral-500">Pick the open incident this report duplicates. Earliest timestamps are kept.</p>
          {incidents.filter(o => o.id !== mergeFor?.id && OPEN_STATUSES.includes(o.status)).map(o => (
            <button key={o.id} type="button" onClick={() => merge(o.id)}
              className="flex w-full items-center justify-between gap-2 rounded-xl border border-neutral-200 px-3 py-2 text-left text-xs font-semibold text-neutral-800 transition hover:border-neutral-400">
              <span className="font-mono">{o.id}</span>
              <span className="text-neutral-500">{o.status} · {timeAgo(ts(o.created_at), now)}</span>
            </button>
          ))}
          {incidents.filter(o => o.id !== mergeFor?.id && OPEN_STATUSES.includes(o.status)).length === 0 && (
            <p className="text-xs text-neutral-400">No other open incidents to merge into.</p>
          )}
        </div>
      </Modal>

      {/* dispatch unverified modal */}
      <Modal open={!!unverifiedFor} onClose={() => setUnverifiedFor(null)} title="Dispatch unverified" size="sm"
        footer={<div className="flex gap-2"><Btn variant="outline" className="flex-1" onClick={() => setUnverifiedFor(null)}>Cancel</Btn><Btn variant="primary" className="flex-1" onClick={dispatchUnverified}>Dispatch anyway</Btn></div>}>
        <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800">
          <X size={13} className="mr-1 inline" /> Call was unanswered. This dispatch bypasses verification and is flagged in the audit log.
        </div>
        <Field label="Reason (required)" value={unverifiedReason} onChange={setUnverifiedReason} placeholder="e.g. caller unreachable, smoke visible at pin" maxLength={200} />
      </Modal>
    </section>
  );
}

function haversineM(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const R = 6371000;
  const dLat = ((bLat - aLat) * Math.PI) / 180;
  const dLng = ((bLng - aLng) * Math.PI) / 180;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos((aLat * Math.PI) / 180) * Math.cos((bLat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}
