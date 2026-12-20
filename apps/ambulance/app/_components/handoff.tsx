'use client';
import { useEffect, useRef, useState } from 'react';
import { Badge, QrPassport, SPECIALTIES, rpc, sevLabel, sevTone, shockIndex, toast, useDb, useOnline } from '@setu/shared';
import type { BadgeTone, HospitalRequest, Incident, PatientCase, PatientCareReport, RequestPriority, RequestStatus, RequestType } from '@setu/shared';
import { AlertTriangle, Check, FileText, QrCode, WifiOff, Zap } from 'lucide-react';
import { Btn, ChipBtn, Empty, Modal, Panel, Seg, Stepper, Tag, TextField, timeAgo } from './dark';

const REQ_TYPE_LABEL: Record<RequestType, string> = {
  blood: 'Blood',
  ct: 'CT',
  ot: 'OT',
  icu_bed: 'ICU bed',
  ventilator: 'Ventilator',
  specialist: 'Specialist',
  custom: 'Custom',
};

const REQ_TYPE_OPTIONS: { value: RequestType; label: string }[] = [
  { value: 'blood', label: 'Blood' },
  { value: 'ct', label: 'CT' },
  { value: 'ot', label: 'OT' },
  { value: 'icu_bed', label: 'ICU bed' },
  { value: 'ventilator', label: 'Ventilator' },
  { value: 'specialist', label: 'Specialist' },
  { value: 'custom', label: 'Custom' },
];

const REQ_STATUS_META: Record<RequestStatus, { label: string; tone: BadgeTone }> = {
  sent: { label: 'Sent', tone: 'neutral' },
  accepted: { label: 'Accepted', tone: 'blue' },
  ready: { label: 'Ready', tone: 'green' },
  cannot_do: { label: 'Cannot do', tone: 'red' },
};

const REQ_DOT: Record<RequestStatus, string> = {
  sent: 'bg-neutral-300',
  accepted: 'bg-sky-400',
  ready: 'bg-emerald-400',
  cannot_do: 'bg-red-500',
};

function toArr(v: unknown): string[] {
  if (Array.isArray(v)) return v.filter((x): x is string => typeof x === 'string' && x.length > 0);
  if (typeof v === 'string' && v.trim()) return v.split(',').map(s => s.trim()).filter(Boolean);
  return [];
}

function requestLabel(r: HospitalRequest): string {
  const d = (r.detail ?? {}) as Record<string, unknown>;
  const note = typeof d.note === 'string' && d.note.trim() ? d.note.trim() : '';
  if (r.type === 'blood') {
    const g = typeof d.group === 'string' ? d.group : typeof d.blood_group === 'string' ? d.blood_group : '';
    const u = typeof d.units === 'number' || typeof d.units === 'string' ? String(d.units) : '';
    return `Blood ${g} ×${u}`.trim();
  }
  if (r.type === 'specialist') {
    const sp = typeof d.specialty === 'string' ? d.specialty : '';
    return `Specialist — ${sp}`.trim();
  }
  return note ? `${REQ_TYPE_LABEL[r.type]} — ${note}` : REQ_TYPE_LABEL[r.type];
}

interface Suggested {
  key: string;
  type: RequestType;
  priority: RequestPriority;
  detail: Record<string, unknown>;
  label: string;
}

export function HandoffTab({ active, caseRow, now }: { active?: Incident; caseRow?: PatientCase; now: number }) {
  const online = useOnline();
  const [requests] = useDb<HospitalRequest[]>('requests');
  const [careReports] = useDb<PatientCareReport[]>('care_reports');

  const [qrOpen, setQrOpen] = useState(false);

  const [reqType, setReqType] = useState<RequestType>('blood');
  const [bloodGroup, setBloodGroup] = useState('');
  const [bloodUnits, setBloodUnits] = useState(2);
  const [specialty, setSpecialty] = useState<string>(SPECIALTIES[0] ?? 'Trauma Surgeon');
  const [note, setNote] = useState('');
  const [priority, setPriority] = useState<RequestPriority>('normal');

  const loadedRef = useRef<string | null>(null);

  // Prefill once per incident id.
  useEffect(() => {
    const inc = active;
    if (!inc) {
      loadedRef.current = null;
      return;
    }
    if (loadedRef.current === inc.id) return;
    loadedRef.current = inc.id;

    const s = (inc.patient_snapshot ?? {}) as Record<string, unknown>;
    setBloodGroup(typeof s.blood_group === 'string' ? s.blood_group : '');
    setBloodUnits(2);
    setNote('');
    setPriority('normal');
    setQrOpen(false);
  }, [active?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!active) {
    return (
      <Empty
        icon={FileText}
        title="No active mission"
        hint="MIST handoff, the QR trauma passport and hospital requests appear once you are on a mission."
      />
    );
  }

  const snap = (active.patient_snapshot ?? {}) as Record<string, unknown>;
  const tri = (active.triage ?? {}) as Record<string, unknown>;
  const latestReport = careReports.find(r => r.incident_id === active.id)?.versions.at(-1)?.data ?? null;
  const injuries = latestReport?.injuries ?? toArr((active.mist ?? {}) && ((active.mist as Record<string, unknown>).injuries));
  const mechanism = latestReport?.mechanism ?? toArr(((active.mist ?? {}) as Record<string, unknown>).mechanism).join(', ');
  const treatment = latestReport?.treatment ?? toArr(((active.mist ?? {}) as Record<string, unknown>).treatment);
  const triHr = typeof tri.hr === 'number' ? tri.hr : null;
  const triSbp = typeof tri.sbp === 'number' ? tri.sbp : null;
  const triSpo2 = typeof tri.spo2 === 'number' ? tri.spo2 : null;
  const avpu = typeof tri.avpu === 'string' ? tri.avpu : latestReport?.avpu ?? '';
  const bleeding = typeof tri.bleeding === 'string' ? tri.bleeding : latestReport?.bleeding ?? '';
  const triSi = shockIndex({ hr: triHr ?? 0, sbp: triSbp ?? 0 });
  const siVal: number | null = triSi ?? active.shock_index ?? null;

  const signs = {
    hr: triHr,
    sbp: triSbp,
    spo2: triSpo2,
    avpu: avpu || null,
    si: siVal,
  };
  const signsLine = `HR ${signs.hr ?? '—'} · SBP ${signs.sbp ?? '—'} · SpO2 ${signs.spo2 != null ? `${signs.spo2}%` : '—'} · AVPU ${signs.avpu ?? '—'} · SI ${signs.si != null ? signs.si.toFixed(2) : '—'}`;

  const snapshotBlood = typeof snap.blood_group === 'string' && snap.blood_group ? snap.blood_group : '';
  const bloodGroupFallback = snapshotBlood || 'Unknown';

  const allRequests = Array.isArray(requests) ? requests : [];
  const caseReqs = caseRow
    ? allRequests.filter(r => r.case_id === caseRow.id).sort((a, b) => Date.parse(b.sent_at) - Date.parse(a.sent_at))
    : [];
  const total = caseReqs.length;
  const readyCount = caseReqs.filter(r => r.status === 'ready').length;
  const awaiting = total - readyCount;
  const allReady = total > 0 && awaiting === 0;

  /* ------------------------------------------------------ suggested requests */
  const suggested: Suggested[] = [];
  const injStr = injuries.join('|');
  if ((siVal ?? 0) > 1 || bleeding === 'severe') {
    suggested.push({ key: 'blood', type: 'blood', priority: 'urgent', detail: { group: bloodGroupFallback, units: 2 }, label: 'Blood — urgent' });
  }
  if ((avpu && avpu !== 'A') || injStr.includes('Head injury')) {
    suggested.push({ key: 'ct', type: 'ct', priority: 'urgent', detail: { note: 'Head injury' }, label: 'CT — urgent' });
  }
  if (injStr.includes('Fracture')) {
    suggested.push({ key: 'ot', type: 'ot', priority: 'normal', detail: { note: 'Fracture' }, label: 'OT' });
  }
  if (active.severity === 'critical') {
    suggested.push({ key: 'icu', type: 'icu_bed', priority: 'urgent', detail: { note: 'Critical patient' }, label: 'ICU bed — urgent' });
    suggested.push({ key: 'vent', type: 'ventilator', priority: 'urgent', detail: { note: 'Critical patient' }, label: 'Ventilator — urgent' });
  }
  if (avpu && avpu !== 'A') {
    suggested.push({ key: 'neuro', type: 'specialist', priority: 'urgent', detail: { specialty: 'Neurosurgeon' }, label: 'Neurosurgeon — urgent' });
  }

  /* ---------------------------------------------------------------- handlers */
  const send = (type: RequestType, detail: Record<string, unknown>, prio: RequestPriority): boolean => {
    if (!caseRow) {
      toast('Select a hospital first to request resources', 'error');
      return false;
    }
    try {
      rpc.sendRequest({ case_id: caseRow.id, type, detail, priority: prio });
      toast('Request sent to hospital', 'success');
      return true;
    } catch (e: any) {
      toast(e?.message ?? 'Something went wrong', 'error');
      return false;
    }
  };

  const sendFromComposer = () => {
    let detail: Record<string, unknown> = {};
    if (reqType === 'blood') {
      detail = { group: bloodGroup.trim() || bloodGroupFallback, units: bloodUnits };
    } else if (reqType === 'specialist') {
      if (!specialty) {
        toast('Pick a specialty', 'error');
        return;
      }
      detail = { specialty };
    } else if (reqType === 'custom') {
      if (!note.trim()) {
        toast('Add a note for this request', 'error');
        return;
      }
      detail = { note: note.trim() };
    } else {
      detail = note.trim() ? { note: note.trim() } : {};
    }
    const ok = send(reqType, detail, priority);
    if (ok) {
      setNote('');
      setPriority('normal');
      setBloodUnits(2);
    }
  };

  const qrData: Record<string, unknown> = {
    incident: active.id,
    case: caseRow?.id ?? null,
    name: typeof snap.full_name === 'string' ? snap.full_name : null,
    blood: snapshotBlood || null,
  };

  const hasNoteInput = reqType === 'ct' || reqType === 'ot' || reqType === 'icu_bed' || reqType === 'ventilator';

  return (
    <div className="space-y-3">
      {!online && (
        <div className="flex items-center gap-2.5 rounded-2xl border border-amber-600/50 bg-amber-50 px-3.5 py-3 text-xs font-bold text-amber-700">
          <WifiOff size={15} className="shrink-0" />
          Offline — records saved on this device
        </div>
      )}

      {/* ------------------------------------------------- care report summary */}
      <Panel>
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-black tracking-tight text-neutral-900">Patient care report</h2>
          <Badge tone={sevTone[active.severity]} dot>{sevLabel[active.severity]}</Badge>
        </div>
        {latestReport ? (
          <div className="mt-3 space-y-2 text-[12px] font-semibold leading-snug text-neutral-500">
            {mechanism && <div><span className="text-neutral-500">Mechanism:</span> {mechanism}</div>}
            {injuries.length > 0 && <div><span className="text-neutral-500">Injuries:</span> {injuries.join(' · ')}</div>}
            {treatment.length > 0 && <div><span className="text-neutral-500">Treatment:</span> {treatment.join(' · ')}</div>}
            <div className="rounded-2xl border border-neutral-200 bg-neutral-50 px-3.5 py-2.5 font-mono text-[12px] font-semibold leading-relaxed text-neutral-600">
              {signsLine}
            </div>
            <div className="text-[11px] font-medium text-neutral-500">
              v{careReports.find(r => r.incident_id === active.id)?.versions.length ?? 1} · edit in the Care report tab
            </div>
          </div>
        ) : (
          <div className="mt-3 rounded-2xl border border-dashed border-neutral-200 bg-neutral-50 px-4 py-5 text-center text-xs font-semibold text-neutral-500">
            No care report sent yet — fill it in on the Care report tab, then send it to the hospital.
          </div>
        )}
      </Panel>

      {/* --------------------------------------------------------- QR passport */}
      <Panel>
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-neutral-100 text-neutral-600">
            <QrCode size={20} />
          </div>
          <div className="min-w-0">
            <div className="text-sm font-black tracking-tight text-neutral-900">Trauma Passport</div>
            <div className="mt-0.5 truncate font-mono text-[11px] font-semibold text-neutral-500">{active.id}</div>
          </div>
        </div>
        <Btn variant="ghost" full className="mt-3" icon={QrCode} onClick={() => setQrOpen(true)}>Show QR passport</Btn>
      </Panel>

      <Modal open={qrOpen} onClose={() => setQrOpen(false)} title="Trauma Passport QR">
        <div className="mx-auto max-w-[260px]">
          <QrPassport data={qrData} sub={active.id} />
        </div>
        <p className="mt-3 flex items-center justify-center gap-1.5 text-xs font-semibold text-neutral-500">
          <WifiOff size={13} className="shrink-0" />
          Works offline on this device
        </p>
      </Modal>

      {/* ----------------------------------------------------- hospital requests */}
      <Panel>
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-black tracking-tight text-neutral-900">Hospital requests</h2>
          {caseRow && total > 0 && (
            <span className="text-[11px] font-bold tabular-nums text-neutral-500">{readyCount}/{total} ready</span>
          )}
        </div>

        {!caseRow ? (
          <div className="mt-3 rounded-2xl border border-dashed border-neutral-200 bg-neutral-50 px-4 py-6 text-center text-xs font-semibold text-neutral-500">
            Select a hospital first to request resources
          </div>
        ) : (
          <>
            {/* ready checklist */}
            {total > 0 && (
              allReady ? (
                <div className="mt-3 flex items-center gap-2.5 rounded-2xl border border-emerald-300 bg-emerald-50 p-3.5">
                  <Check size={18} className="shrink-0 text-emerald-600" />
                  <div className="text-sm font-bold text-emerald-700">Hospital ready for arrival</div>
                </div>
              ) : (
                <div className="mt-3 rounded-2xl border border-neutral-200 bg-neutral-50 p-3.5">
                  <div className="text-xs font-bold text-neutral-500">Awaiting: {awaiting} of {total}</div>
                  <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1.5">
                    {caseReqs.map(r => (
                      <span key={r.id} className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-neutral-500">
                        <span className={`h-2 w-2 shrink-0 rounded-full ${REQ_DOT[r.status]}`} />
                        {REQ_TYPE_LABEL[r.type]}
                      </span>
                    ))}
                  </div>
                </div>
              )
            )}

            {/* suggested */}
            {suggested.length > 0 && (
              <>
                <div className="mt-4 text-xs font-semibold text-neutral-500">Suggested</div>
                <div className="mt-2 flex flex-wrap gap-2">
                  {suggested.map(s => (
                    <button
                      key={s.key}
                      type="button"
                      onClick={() => send(s.type, s.detail, s.priority)}
                      className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-[13px] font-semibold transition-colors active:scale-[0.98] ${
                        s.priority === 'urgent'
                          ? 'border-red-300 bg-red-50 text-red-700 hover:bg-red-50'
                          : 'border-neutral-300 bg-neutral-100 text-neutral-600 hover:bg-neutral-200'
                      }`}
                    >
                      <Zap size={13} className={`shrink-0 ${s.priority === 'urgent' ? 'text-red-600' : 'text-neutral-500'}`} />
                      Request: {s.label}
                    </button>
                  ))}
                </div>
              </>
            )}

            {/* composer */}
            <div className="mt-4 text-xs font-semibold text-neutral-500">New request</div>
            <Seg<RequestType> className="mt-2" value={reqType} onChange={setReqType} options={REQ_TYPE_OPTIONS} />

            <div className="mt-3 space-y-3">
              {reqType === 'blood' && (
                <>
                  <TextField label="Blood group" value={bloodGroup} onChange={setBloodGroup} placeholder={snapshotBlood || 'O+'} />
                  <Stepper label="Units" value={bloodUnits} onChange={setBloodUnits} min={1} max={10} />
                </>
              )}

              {reqType === 'specialist' && (
                <div>
                  <div className="mb-1.5 text-xs font-semibold text-neutral-500">Specialty</div>
                  <div className="flex flex-wrap gap-2">
                    {SPECIALTIES.map(s => (
                      <ChipBtn key={s} active={specialty === s} tone="emerald" onClick={() => setSpecialty(s)}>{s}</ChipBtn>
                    ))}
                  </div>
                </div>
              )}

              {reqType === 'custom' && (
                <TextField label="Note" value={note} onChange={setNote} placeholder="What does the hospital need to prepare?" />
              )}

              {hasNoteInput && (
                <TextField label="Note (optional)" value={note} onChange={setNote} placeholder="e.g. Head CT" />
              )}

              <div>
                <div className="mb-1.5 text-xs font-semibold text-neutral-500">Priority</div>
                <Seg<RequestPriority>
                  value={priority}
                  onChange={setPriority}
                  tone={priority === 'urgent' ? 'red' : 'neutral'}
                  options={[
                    { value: 'normal', label: 'Normal' },
                    { value: 'urgent', label: 'Urgent' },
                  ]}
                />
              </div>

              <Btn variant="primary" full icon={Zap} onClick={sendFromComposer}>Send request</Btn>
            </div>

            {/* live list */}
            <div className="mt-5 flex items-center justify-between">
              <div className="text-xs font-semibold text-neutral-500">Sent requests</div>
              <span className="text-[11px] font-bold tabular-nums text-neutral-500">{total}</span>
            </div>
            {total === 0 ? (
              <div className="mt-2 rounded-2xl border border-dashed border-neutral-200 px-4 py-4 text-center text-xs font-semibold text-neutral-600">
                No requests sent yet
              </div>
            ) : (
              <ul className="mt-2 space-y-2">
                {caseReqs.map(r => {
                  const meta = REQ_STATUS_META[r.status];
                  return (
                    <li key={r.id} className="rounded-2xl border border-neutral-200 bg-neutral-50 p-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-[13px] font-bold leading-snug text-neutral-900">{requestLabel(r)}</div>
                          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                            {r.priority === 'urgent' ? <Badge tone="red">Urgent</Badge> : <Tag tone="neutral">Normal</Tag>}
                            <span className="text-[10px] font-semibold text-neutral-500">{timeAgo(r.sent_at, now)}</span>
                          </div>
                        </div>
                        <Badge tone={meta.tone}>{meta.label}</Badge>
                      </div>
                      {r.status === 'cannot_do' && (
                        <div className="mt-2 flex items-start gap-1.5 text-[11px] font-semibold leading-snug text-red-700">
                          <AlertTriangle size={12} className="mt-0.5 shrink-0" />
                          <span className="min-w-0">{r.reason ?? 'Not available'}</span>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </>
        )}
      </Panel>
    </div>
  );
}
