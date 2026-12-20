'use client';
import { useMemo, useState } from 'react';
import {
  Badge, Btn, Card, Chip, EmptyState, Field, Modal, SectionTitle, StatusDot, toast,
  CASE_STATUS_LABEL, ROUTING, rpc, sevLabel, sevTone,
} from '@setu/shared';
import type { Hospital, HospitalRequest, Incident, PatientCase, RequestStatus } from '@setu/shared';
import { AlertTriangle, Check, ClipboardList, X } from 'lucide-react';
import { STATUS_TONE, caseSeverity, patientName, reqLabel } from './shared';

interface Props {
  cases: PatientCase[];
  incidents: Incident[];
  requests: HospitalRequest[];
  hospital: Hospital;
  now: number;
  selectedCaseId: string | null;
  onSelectCase: (caseId: string) => void;
}

const QUICK_REASONS = ['No blood units', 'CT busy', 'OT occupied', 'No specialist on duty', 'ICU full', 'Ventilator in use'];

const REQ_DOT: Record<RequestStatus, 'green' | 'amber' | 'red' | 'neutral' | 'blue'> = {
  sent: 'neutral', accepted: 'blue', ready: 'green', cannot_do: 'red',
};
const REQ_STATUS_TEXT: Record<RequestStatus, string> = {
  sent: 'Sent', accepted: 'Accepted', ready: 'Ready', cannot_do: 'Cannot do',
};

function sortReq(a: HospitalRequest, b: HospitalRequest): number {
  if (a.priority !== b.priority) return a.priority === 'urgent' ? -1 : 1;
  return Date.parse(b.sent_at) - Date.parse(a.sent_at);
}

export default function RequestsTab({ cases, incidents, requests, hospital, now, selectedCaseId, onSelectCase }: Props) {
  const [cannotReq, setCannotReq] = useState<HospitalRequest | null>(null);
  const [reason, setReason] = useState('');

  const caseIds = useMemo(() => new Set(cases.map(c => c.id)), [cases]);
  const reqs = useMemo(() => requests.filter(r => caseIds.has(r.case_id)), [requests, caseIds]);

  const caseOf = (r: HospitalRequest): PatientCase | null => cases.find(c => c.id === r.case_id) ?? null;
  const incOf = (c: PatientCase | null): Incident | null => (c ? incidents.find(i => i.id === c.incident_id) ?? null : null);

  const open = useMemo(() => reqs.filter(r => r.status === 'sent' || r.status === 'accepted').sort(sortReq), [reqs]);
  const completed = useMemo(() => reqs.filter(r => r.status === 'ready' || r.status === 'cannot_do').sort(sortReq), [reqs]);

  const tsOfCase = (c: PatientCase): number => {
    const inc = incidents.find(i => i.id === c.incident_id);
    const t = inc ? Date.parse(inc.created_at ?? '') : NaN;
    return Number.isFinite(t) ? t : 0;
  };
  const activeCases = cases.filter(c => c.status !== 'discharged' && c.status !== 'transferred');
  const checkCase = cases.find(c => c.id === selectedCaseId)
    ?? [...(activeCases.length ? activeCases : cases)].sort((a, b) => tsOfCase(b) - tsOfCase(a))[0]
    ?? null;
  const checkInc = incOf(checkCase);
  const checkReqs = checkCase ? reqs.filter(r => r.case_id === checkCase.id).sort(sortReq) : [];

  const caps: { label: string; on: boolean }[] = [
    { label: 'CT', on: !!hospital.ct_ready },
    { label: 'OT', on: !!hospital.ot_ready },
    { label: 'Blood', on: !!hospital.blood_ready },
    { label: `ICU beds ${hospital.icu_beds ?? 0}`, on: (hospital.icu_beds ?? 0) > 0 },
    { label: 'PM-RAHAT', on: !!hospital.pm_rahat_active },
    { label: `Ventilators ${hospital.ventilators ?? 0}`, on: (hospital.ventilators ?? 0) > 0 },
  ];

  const accept = (r: HospitalRequest) => {
    try {
      rpc.answerRequest({ request_id: r.id, answer: 'accepted' });
      toast('Request accepted', 'success');
    } catch (e: any) {
      toast(e?.message ?? 'Something went wrong', 'error');
    }
  };

  const markReady = (r: HospitalRequest) => {
    try {
      rpc.answerRequest({ request_id: r.id, answer: 'ready' });
      toast('Marked ready — crew notified', 'success');
    } catch (e: any) {
      toast(e?.message ?? 'Something went wrong', 'error');
    }
  };

  const openCannot = (r: HospitalRequest) => {
    setReason('');
    setCannotReq(r);
  };

  const confirmCannot = () => {
    if (!cannotReq) return;
    try {
      rpc.answerRequest({ request_id: cannotReq.id, answer: 'cannot_do', reason: reason.trim() || undefined });
      toast('Hospital cannot provide — ambulance notified', 'warning');
      setCannotReq(null);
    } catch (e: any) {
      toast(e?.message ?? 'Something went wrong', 'error');
    }
  };

  const cannotCase = cannotReq ? caseOf(cannotReq) : null;
  const cannotInc = incOf(cannotCase);
  const cannotCritical = !!cannotReq && (cannotReq.priority === 'urgent' || cannotInc?.severity === 'critical');

  const renderCard = (r: HospitalRequest) => {
    const c = caseOf(r);
    const inc = incOf(c);
    const sev = caseSeverity(inc);
    const label = reqLabel(r);
    const elapsed = Math.max(0, now - Date.parse(r.sent_at));
    const overdue = r.priority === 'urgent' && r.status === 'sent' && elapsed > ROUTING.urgentFlagSec * 1000;
    return (
      <Card key={r.id} onClick={() => onSelectCase(r.case_id)}
        className={overdue ? 'border-red-400 ring-2 ring-red-500/20' : ''}>
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[15px] font-bold tracking-tight text-neutral-900">{label}</span>
              <Badge tone={r.priority === 'urgent' ? 'red' : 'neutral'}>{r.priority === 'urgent' ? 'Urgent' : 'Normal'}</Badge>
              {overdue && <Badge tone="red" dot>Overdue</Badge>}
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-neutral-500">
              <span className="font-semibold text-neutral-700">{patientName(inc)}</span>
              <span className="inline-flex items-center gap-1"><StatusDot tone={sevTone[sev]} />{sevLabel[sev]}</span>
            </div>
          </div>
          <span className={`shrink-0 text-right text-xs font-bold tabular-nums ${overdue ? 'text-red-600' : 'text-neutral-500'}`}>
            {elapsed < 120000 ? `${Math.floor(elapsed / 1000)}s` : `${Math.floor(elapsed / 60000)}m`}
          </span>
        </div>

        {r.status === 'ready' && (
          <div className="mt-3"><Badge tone="green" dot>Ready</Badge></div>
        )}
        {r.status === 'cannot_do' && (
          <div className="mt-3">
            <Badge tone="red" dot>Cannot do</Badge>
            <p className="mt-1.5 text-xs text-neutral-600">Reason: {r.reason ?? 'Not available'}</p>
          </div>
        )}

        {(r.status === 'sent' || r.status === 'accepted') && (
          <div className="mt-3 flex gap-2" onClick={e => e.stopPropagation()}>
            {r.status === 'sent' ? (
              <>
                <Btn variant="dark" className="flex-1 !px-4" onClick={() => accept(r)}>Accept</Btn>
                <Btn variant="danger" className="flex-1 !min-h-[52px]" onClick={() => openCannot(r)}>Cannot do</Btn>
              </>
            ) : (
              <>
                <Btn variant="success" className="flex-1 !px-4" onClick={() => markReady(r)}>Mark ready</Btn>
                <Btn variant="danger" className="flex-1 !min-h-[52px]" onClick={() => openCannot(r)}>Cannot do</Btn>
              </>
            )}
          </div>
        )}
      </Card>
    );
  };

  return (
    <div className="space-y-4">
      {/* Ready checklist + hospital capabilities */}
      <Card>
        <SectionTitle
          title={checkCase ? `Requests — ${patientName(checkInc)}` : 'Requests'}
          action={checkCase ? <Badge tone={STATUS_TONE[checkCase.status]}>{CASE_STATUS_LABEL[checkCase.status]}</Badge> : undefined}
        />
        {checkReqs.length ? (
          <div className="space-y-2">
            {checkReqs.map(r => (
              <div key={r.id} className="flex items-center gap-2.5 rounded-xl bg-neutral-50 px-3 py-2">
                <StatusDot tone={REQ_DOT[r.status]} pulse={r.status === 'sent' && r.priority === 'urgent'} />
                <span className="min-w-0 flex-1 truncate text-sm font-semibold text-neutral-900">{reqLabel(r)}</span>
                {r.priority === 'urgent' && r.status !== 'ready' && r.status !== 'cannot_do' && <Badge tone="red">Urgent</Badge>}
                <span className="shrink-0 text-[11px] font-semibold text-neutral-500">{REQ_STATUS_TEXT[r.status]}</span>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-xs text-neutral-500">No requests from the crew yet</p>
        )}

        <div className="mt-3 border-t border-neutral-100 pt-3">
          <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-neutral-400">Hospital capabilities</p>
          <div className="flex flex-wrap gap-1.5">
            {caps.map(c => (
              <span key={c.label}
                className={`inline-flex items-center gap-1 rounded-full border px-2 py-1 text-[11px] font-semibold ${
                  c.on ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-neutral-200 bg-neutral-50 text-neutral-400'
                }`}>
                {c.on ? <Check size={11} /> : <X size={11} />}
                {c.label}
              </span>
            ))}
          </div>
        </div>
      </Card>

      {/* Open */}
      <div>
        <SectionTitle title="Open" />
        {open.length ? (
          <div className="space-y-3 lg:grid lg:grid-cols-2 lg:items-start lg:gap-3 lg:space-y-0">
            {open.map(renderCard)}
          </div>
        ) : reqs.length ? (
          <p className="text-xs text-neutral-500">No open requests</p>
        ) : (
          <EmptyState icon={ClipboardList} title="No crew requests" hint="Blood, CT, OT, ICU bed, ventilator and specialist requests from the ambulance crew appear here." />
        )}
      </div>

      {/* Completed */}
      {completed.length > 0 && (
        <div>
          <SectionTitle title="Completed" />
          <div className="space-y-3 lg:grid lg:grid-cols-2 lg:items-start lg:gap-3 lg:space-y-0">
            {completed.map(renderCard)}
          </div>
        </div>
      )}

      <Modal
        open={!!cannotReq}
        onClose={() => setCannotReq(null)}
        title={cannotReq ? `Cannot provide — ${reqLabel(cannotReq)}` : ''}
        footer={
          <div className="flex gap-2">
            <Btn variant="outline" className="flex-1" onClick={() => setCannotReq(null)}>Cancel</Btn>
            <Btn variant="primary" className="flex-1 !px-4" onClick={confirmCannot}>Confirm</Btn>
          </div>
        }
      >
        <div className="space-y-3">
          {cannotCritical && (
            <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
              <AlertTriangle size={14} className="mt-0.5 shrink-0" />
              <span>Routing invalidated — this request is critical. The ambulance will be notified and may re-route.</span>
            </div>
          )}
          <div>
            <p className="mb-1.5 text-xs font-semibold text-neutral-600">Reason</p>
            <div className="flex flex-wrap gap-1.5">
              {QUICK_REASONS.map(q => (
                <Chip key={q} label={q} active={reason === q} onClick={() => setReason(q)} />
              ))}
            </div>
          </div>
          <Field label="Or type a reason" value={reason} onChange={setReason} placeholder="e.g. No O+ units in blood bank" maxLength={200} />
        </div>
      </Modal>
    </div>
  );
}
