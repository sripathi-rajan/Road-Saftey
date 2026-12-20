'use client';
import { useEffect, useState } from 'react';
import {
  Badge, Btn, Card, Chip, Modal, TextArea, toast,
  buildAccidentRecordPdf, downloadPdf, rpc,
} from '@setu/shared';
import type { AccidentRecord, Hospital, Incident, PatientCase } from '@setu/shared';
import { ChevronDown, Download, FileText, Lock, Plus, Trash2 } from 'lucide-react';
import { fmtDateTime, joinList, snapshotOf } from './shared';

interface Props {
  caseRow: PatientCase;
  incident: Incident | null;
  hospital: Hospital;
  record: AccidentRecord | null;
  canEdit: boolean;
  actorName: string;
  className?: string;
}

interface WitnessDraft {
  name: string;
  phone: string;
  statement: string;
}

type PoliceState = 'yes' | 'no' | 'unknown';

const BOX = 'w-full rounded-xl border border-neutral-200 bg-white px-3.5 py-2.5 text-sm text-neutral-900 outline-none transition placeholder:text-neutral-400 focus:border-neutral-400 focus:ring-4 focus:ring-neutral-900/5 disabled:bg-neutral-100 disabled:text-neutral-500';

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-3">
      <span className="shrink-0 text-xs text-neutral-500">{label}</span>
      <span className="min-w-0 break-words text-right text-xs font-medium text-neutral-900">{value || '—'}</span>
    </div>
  );
}

export default function AccidentRecordCard({ caseRow, incident, hospital, record, canEdit, actorName, className = '' }: Props) {
  const [open, setOpen] = useState(true);
  const [mechanism, setMechanism] = useState('');
  const [injuries, setInjuries] = useState('');
  const [broughtBy, setBroughtBy] = useState('');
  const [police, setPolice] = useState<PoliceState>('unknown');
  const [notes, setNotes] = useState('');
  const [witnesses, setWitnesses] = useState<WitnessDraft[]>([]);
  const [addendum, setAddendum] = useState('');
  const [lockOpen, setLockOpen] = useState(false);

  useEffect(() => {
    setMechanism(record?.mechanism ?? '');
    setInjuries(record?.injuries ?? '');
    setBroughtBy(record?.brought_by ?? '');
    setPolice(record?.police_informed === true ? 'yes' : record?.police_informed === false ? 'no' : 'unknown');
    setNotes(record?.notes ?? '');
    setWitnesses((record?.witnesses ?? []).map((w: any) => ({
      name: String(w?.name ?? ''), phone: String(w?.phone ?? ''), statement: String(w?.statement ?? ''),
    })));
    setAddendum('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [caseRow.id, record?.id, record?.locked]);

  const locked = !!record?.locked;
  const editable = canEdit && !locked;
  const snap = snapshotOf(incident);
  const patientNameForPdf = typeof snap.full_name === 'string' && snap.full_name.trim() ? snap.full_name.trim() : null;

  const policeVal: boolean | null = police === 'yes' ? true : police === 'no' ? false : null;

  const cleanWitnesses = witnesses
    .map(w => ({ name: w.name.trim(), phone: w.phone.trim(), statement: w.statement.trim() }))
    .filter(w => w.name || w.phone || w.statement);

  const setW = (i: number, key: keyof WitnessDraft, v: string) => {
    setWitnesses(ws => ws.map((w, idx) => (idx === i ? { ...w, [key]: v } : w)));
  };
  const addW = () => setWitnesses(ws => (ws.length >= 5 ? ws : [...ws, { name: '', phone: '', statement: '' }]));
  const removeW = (i: number) => setWitnesses(ws => ws.filter((_, idx) => idx !== i));

  const save = () => {
    try {
      rpc.upsertAccidentRecord({
        case_id: caseRow.id,
        fields: {
          mechanism: mechanism.trim() || null,
          injuries: injuries.trim() || null,
          brought_by: broughtBy.trim() || null,
          police_informed: policeVal,
          notes: notes.trim() || null,
          witnesses: cleanWitnesses,
        },
      });
      toast('Accident record saved', 'success');
    } catch (e: any) {
      toast(e?.message ?? 'Something went wrong', 'error');
    }
  };

  const doLock = () => {
    try {
      rpc.lockAccidentRecord({ case_id: caseRow.id });
      toast('Record locked', 'success');
    } catch (e: any) {
      toast(e?.message ?? 'Something went wrong', 'error');
    }
    setLockOpen(false);
  };

  const addAddendum = () => {
    const text = addendum.trim();
    if (!text) return;
    try {
      rpc.upsertAccidentRecord({ case_id: caseRow.id, addendum: text, actor: actorName });
      setAddendum('');
      toast('Addendum added', 'success');
    } catch (e: any) {
      toast(e?.message ?? 'Something went wrong', 'error');
    }
  };

  const download = async () => {
    try {
      const recordWithForm = {
        auto_data: (record?.auto_data ?? {}) as Record<string, any>,
        mechanism: mechanism.trim() || null,
        injuries: injuries.trim() || null,
        brought_by: broughtBy.trim() || null,
        police_informed: policeVal,
        notes: notes.trim() || null,
        witnesses: cleanWitnesses,
        locked,
        addenda: (record?.addenda ?? []) as any[],
      };
      const bytes = await buildAccidentRecordPdf({
        caseId: caseRow.id,
        incidentId: caseRow.incident_id,
        hospitalName: hospital.name,
        record: recordWithForm,
        patientName: patientNameForPdf,
        generatedAt: new Date().toLocaleString(),
      });
      downloadPdf(`${caseRow.id}-accident-record.pdf`, bytes);
      toast('PDF downloaded', 'success');
    } catch (e: any) {
      toast(e?.message ?? 'Something went wrong', 'error');
    }
  };

  const auto = (record?.auto_data ?? null) as any;
  const careVersions: any[] = Array.isArray(auto?.care_report) ? auto.care_report : [];
  const careLatest = careVersions[careVersions.length - 1]?.data ?? null;
  const autoRows: { label: string; value: string }[] = auto ? [
    { label: 'Incident', value: String(auto.incident_id ?? '—') },
    { label: 'Crash time', value: auto.crash_time ? fmtDateTime(auto.crash_time) : '—' },
    { label: 'Location', value: auto.lat != null && auto.lng != null ? `${Number(auto.lat).toFixed(4)}, ${Number(auto.lng).toFixed(4)}` : '—' },
    {
      label: 'Source',
      value: auto.source === 'auto_crash' ? 'Automatic crash detection'
        : auto.source === 'manual_sos' ? 'Manual SOS'
        : auto.source === 'bystander_report' ? 'Bystander report (verified)'
        : auto.source === 'phone_call' ? 'Phone call (112)' : '—',
    },
    { label: 'Reporter', value: auto.reporter?.name ? `${auto.reporter.name}${auto.reporter.phone ? ` · ${auto.reporter.phone}` : ''}` : '—' },
    {
      label: 'Verification',
      value: auto.verification?.method
        ? `${auto.verification.method}${auto.verification.verified_by ? ` by ${auto.verification.verified_by}` : ''}${auto.verification.call_unanswered ? ' (call unanswered)' : ''}`
        : auto.verification?.status === 'dispatched_unverified' ? 'Dispatched unverified' : '—',
    },
    { label: 'Bystander note', value: auto.bystander_note ? String(auto.bystander_note) : '—' },
    {
      label: 'Care report',
      value: careVersions.length
        ? `v${careVersions.length} · ${careVersions.length} version${careVersions.length > 1 ? 's' : ''} · latest by ${careVersions[careVersions.length - 1]?.by ?? '—'}${careLatest?.patient_name ? ` · ${careLatest.patient_name}` : ''}`
        : '—',
    },
    { label: 'Severity', value: auto.severity ? String(auto.severity) : '—' },
    { label: 'Vehicle', value: [auto.vehicle?.number, auto.vehicle?.make_model].filter(Boolean).join(' · ') || '—' },
    { label: 'Peak g', value: auto.telemetry?.peak_g != null ? `${auto.telemetry.peak_g} g` : '—' },
    {
      label: 'Triage',
      value: [
        auto.triage?.hr != null ? `HR ${auto.triage.hr}` : '',
        auto.triage?.sbp != null ? `SBP ${auto.triage.sbp}` : '',
        auto.triage?.spo2 != null ? `SpO2 ${auto.triage.spo2}%` : '',
        auto.triage?.avpu ? `AVPU ${auto.triage.avpu}` : '',
        auto.triage?.bleeding ? `Bleeding ${auto.triage.bleeding}` : '',
      ].filter(Boolean).join(' · ') || '—',
    },
    { label: 'Shock index', value: auto.shock_index != null ? String(auto.shock_index) : '—' },
    { label: 'MIST', value: [joinList(auto.mist?.mechanism), joinList(auto.mist?.injuries)].filter(Boolean).join(' · ') || '—' },
    { label: 'Unit', value: String(auto.assigned_unit ?? '—') },
    { label: 'Hospital', value: String(auto.hospital_id ?? '—') },
  ] : [];
  const addenda = (record?.addenda ?? []) as any[];
  const savedWitnesses = (record?.witnesses ?? []) as any[];

  return (
    <Card className={className}>
      <button type="button" onClick={() => setOpen(o => !o)} className="flex w-full items-center justify-between gap-2 text-left">
        <span className="flex min-w-0 flex-wrap items-center gap-2">
          <span className="text-[15px] font-bold tracking-tight text-neutral-900">Accident record</span>
          {locked && (
            <Badge tone="neutral">
              <Lock size={10} /> Locked — addenda only
            </Badge>
          )}
        </span>
        <ChevronDown size={18} className={`shrink-0 text-neutral-400 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div className="mt-3 space-y-3">
          {/* Read-only auto-filled incident data */}
          {auto && (
            <div className="rounded-2xl bg-neutral-50 p-3">
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-neutral-400">Auto-filled from incident</p>
              <div className="grid gap-x-5 gap-y-1.5 sm:grid-cols-2">
                {autoRows.map(r => <InfoRow key={r.label} label={r.label} value={r.value} />)}
              </div>
            </div>
          )}

          {!canEdit ? (
            /* Billing: read-only summary */
            record ? (
              <div className="space-y-1.5">
                <InfoRow label="Mechanism" value={record.mechanism || '—'} />
                <InfoRow label="Injuries" value={record.injuries || '—'} />
                <InfoRow label="Brought by" value={record.brought_by || '—'} />
                <InfoRow label="Police informed" value={record.police_informed == null ? 'Unknown' : record.police_informed ? 'Yes' : 'No'} />
                <InfoRow label="Notes" value={record.notes || '—'} />
                {savedWitnesses.length > 0 && (
                  <div className="pt-1">
                    <p className="mb-1 text-xs text-neutral-500">Witnesses</p>
                    <div className="space-y-1.5">
                      {savedWitnesses.map((w: any, i: number) => (
                        <div key={i} className="rounded-xl bg-neutral-50 px-3 py-2 text-xs">
                          <div className="font-semibold text-neutral-900">{String(w?.name ?? 'Unnamed')}{w?.phone ? ` · ${w.phone}` : ''}</div>
                          {w?.statement ? <div className="mt-0.5 text-neutral-600">{String(w.statement)}</div> : null}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                {addenda.length > 0 && (
                  <div className="pt-1">
                    <p className="mb-1 text-xs text-neutral-500">Addenda</p>
                    <div className="space-y-1.5">
                      {addenda.map((a: any, i: number) => (
                        <div key={i} className="rounded-xl bg-neutral-50 px-3 py-2 text-xs">
                          <div className="text-neutral-800">{String(a?.text ?? '')}</div>
                          <div className="mt-0.5 text-[11px] text-neutral-500">{String(a?.by ?? 'hospital')}{a?.at ? ` · ${fmtDateTime(a.at)}` : ''}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <p className="text-sm text-neutral-500">No accident record yet</p>
            )
          ) : (
            /* Clinical: editable form (disabled when locked) */
            <div className="space-y-3">
              <div>
                <label className="text-xs font-semibold text-neutral-600">Mechanism of injury</label>
                <input value={mechanism} onChange={e => setMechanism(e.target.value)} disabled={!editable} maxLength={200}
                  placeholder="Mechanism of injury" className={`mt-1 ${BOX}`} />
              </div>
              <div>
                <label className="text-xs font-semibold text-neutral-600">Injuries found</label>
                <input value={injuries} onChange={e => setInjuries(e.target.value)} disabled={!editable} maxLength={200}
                  placeholder="Injuries found" className={`mt-1 ${BOX}`} />
              </div>
              <div>
                <label className="text-xs font-semibold text-neutral-600">Brought by</label>
                <input value={broughtBy} onChange={e => setBroughtBy(e.target.value)} disabled={!editable} maxLength={120}
                  placeholder="Brought by" className={`mt-1 ${BOX}`} />
              </div>
              <div>
                <p className="text-xs font-semibold text-neutral-600">Police informed</p>
                {editable ? (
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {(['yes', 'no', 'unknown'] as PoliceState[]).map(p => (
                      <Chip key={p} label={p === 'yes' ? 'Yes' : p === 'no' ? 'No' : 'Unknown'} active={police === p} onClick={() => setPolice(p)} />
                    ))}
                  </div>
                ) : (
                  <p className="mt-1 text-sm text-neutral-600">{police === 'yes' ? 'Yes' : police === 'no' ? 'No' : 'Unknown'}</p>
                )}
              </div>
              <div>
                <label className="text-xs font-semibold text-neutral-600">Notes</label>
                <textarea value={notes} onChange={e => setNotes(e.target.value)} disabled={!editable} rows={3} maxLength={500}
                  placeholder="Notes" className={`mt-1 resize-none ${BOX}`} />
              </div>

              <div>
                <p className="mb-1.5 text-xs font-semibold text-neutral-600">Witnesses</p>
                <div className="space-y-2">
                  {witnesses.map((w, i) => (
                    <div key={i} className="rounded-2xl border border-neutral-200 p-2.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-semibold text-neutral-500">Witness {i + 1}</span>
                        {editable && (
                          <button type="button" onClick={() => removeW(i)} aria-label={`Remove witness ${i + 1}`}
                            className="flex h-7 w-7 items-center justify-center rounded-full text-neutral-400 transition hover:bg-neutral-100 hover:text-red-600">
                            <Trash2 size={14} />
                          </button>
                        )}
                      </div>
                      <div className="mt-1 grid gap-1.5">
                        <input value={w.name} disabled={!editable} onChange={e => setW(i, 'name', e.target.value)} placeholder="Name" maxLength={80} className={BOX} />
                        <input value={w.phone} disabled={!editable} onChange={e => setW(i, 'phone', e.target.value)} placeholder="Phone" maxLength={30} className={BOX} />
                        <input value={w.statement} disabled={!editable} onChange={e => setW(i, 'statement', e.target.value)} placeholder="Statement" maxLength={200} className={BOX} />
                      </div>
                    </div>
                  ))}
                  {editable && (
                    <Btn variant="ghost" className="w-full" icon={Plus} disabled={witnesses.length >= 5} onClick={addW}>Add witness</Btn>
                  )}
                </div>
              </div>

              {!locked && (
                <div className="flex flex-wrap gap-2">
                  <Btn variant="primary" className="flex-1 !px-4" icon={record ? FileText : Plus} onClick={save}>
                    {record ? 'Save record' : 'Create record'}
                  </Btn>
                  {record && (
                    <Btn variant="outline" icon={Lock} onClick={() => setLockOpen(true)}>Lock record</Btn>
                  )}
                </div>
              )}

              {locked && (
                <div className="space-y-2 rounded-2xl bg-neutral-50 p-3">
                  <p className="text-xs font-bold text-neutral-700">Addenda</p>
                  {addenda.length ? (
                    <div className="space-y-2">
                      {addenda.map((a: any, i: number) => (
                        <div key={i} className="rounded-xl bg-white px-3 py-2">
                          <p className="break-words text-sm text-neutral-800">{String(a?.text ?? '')}</p>
                          <p className="mt-0.5 text-[11px] text-neutral-500">{String(a?.by ?? 'hospital')}{a?.at ? ` · ${fmtDateTime(a.at)}` : ''}</p>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-neutral-500">No addenda yet</p>
                  )}
                  <div className="space-y-2 pt-1">
                    <TextArea label="Add addendum" value={addendum} onChange={setAddendum} placeholder="Correction after lock" rows={2} maxLength={500} />
                    <Btn variant="dark" className="w-full !min-h-[46px]" icon={Plus} disabled={!addendum.trim()} onClick={addAddendum}>Add addendum</Btn>
                  </div>
                </div>
              )}
            </div>
          )}

          <Btn variant="ghost" className="w-full" icon={Download} onClick={() => { void download(); }}>Download PDF</Btn>
        </div>
      )}

      <Modal
        open={lockOpen}
        onClose={() => setLockOpen(false)}
        title="Lock accident record?"
        footer={
          <div className="flex gap-2">
            <Btn variant="outline" className="flex-1" onClick={() => setLockOpen(false)}>Cancel</Btn>
            <Btn variant="primary" className="flex-1 !px-4" icon={Lock} onClick={doLock}>Lock record</Btn>
          </div>
        }
      >
        <p className="text-sm text-neutral-600">Locked records can only be changed with addenda.</p>
      </Modal>
    </Card>
  );
}
