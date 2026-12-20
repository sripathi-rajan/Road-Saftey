'use client';
import { Fragment, useEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';
import {
  Badge, Btn, Card, Chip, EmptyState, Field, Modal, SectionTitle, TextArea, toast,
  accountsForApp, rpc, siSeverity, sevLabel, sevTone,
  CASE_STATUS_LABEL, CASE_STATUS_ORDER,
} from '@setu/shared';
import type {
  AccidentRecord, CaseDocument, CaseNote, CaseStatus, DemoAccount, Hospital, HospitalRequest, Incident, PatientCase, StaffRole,
} from '@setu/shared';
import {
  AlertTriangle, Building2, Check, ChevronRight, FileText, Phone, Plus, ScanLine, Search, Stethoscope, UserX, Users,
} from 'lucide-react';
import AccidentRecordCard from './AccidentRecord';
import CareReportPanel from './CareReportPanel';
import {
  CaseSwitcher, PREP_STATUS_META, STATUS_TONE, caseSeverity, fmtDateTime, formatSigns, joinList, patientName, prepChecklist, snapshotOf, timeAgo,
} from './shared';

interface Props {
  cases: PatientCase[];
  incidents: Incident[];
  hospital: Hospital;
  account: DemoAccount;
  staffRole: StaffRole;
  selectedCaseId: string | null;
  onSelectCase: (caseId: string) => void;
  notes: CaseNote[];
  documents: CaseDocument[];
  records: AccidentRecord[];
  requests: HospitalRequest[];
  now: number;
  noteWrapRef: RefObject<HTMLDivElement>;
}

const MAIN_FLOW: CaseStatus[] = ['incoming', 'arrived', 'admitted', 'in_treatment', 'in_ot_icu'];
const DOC_KINDS = ['Lab report', 'Imaging', 'Consent', 'Other'];

const staffAccounts = accountsForApp('hospital');
function staffName(id: string): string {
  const acc = staffAccounts.find(a => a.id === id);
  return acc ? acc.full_name : id;
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-3">
      <span className="shrink-0 text-neutral-500">{label}</span>
      <span className="min-w-0 break-words text-right font-medium text-neutral-900">{value}</span>
    </div>
  );
}

function Vital({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-neutral-50 px-2.5 py-2">
      <div className="truncate text-[10px] font-semibold uppercase tracking-wide text-neutral-500">{label}</div>
      <div className="truncate text-base font-bold capitalize tabular-nums text-neutral-900">{value}</div>
    </div>
  );
}

export default function PatientTab({
  cases, incidents, hospital, account, staffRole, selectedCaseId, onSelectCase,
  notes, documents, records, requests, now, noteWrapRef,
}: Props) {
  const [noteText, setNoteText] = useState('');
  const [scanOpen, setScanOpen] = useState(false);
  const [idOpen, setIdOpen] = useState(false);
  const [idInput, setIdInput] = useState('');
  const [docKind, setDocKind] = useState(DOC_KINDS[0]);
  const [docName, setDocName] = useState('');
  const scannerRef = useRef<any>(null);
  const scanHandledRef = useRef(false);
  const handleScanRef = useRef<(text: string) => void>(() => {});

  const canEdit = staffRole !== 'billing';

  const stopScanner = async () => {
    const s = scannerRef.current;
    scannerRef.current = null;
    if (!s) return;
    try { await s.stop(); } catch { /* not running */ }
    try { s.clear(); } catch { /* ignore */ }
  };

  const verifyCase = (c: PatientCase, name?: string): boolean => {
    try {
      rpc.verifyPatient({ case_id: c.id, identity_status: 'verified' });
      onSelectCase(c.id);
      toast(name ? `Identity verified — ${name}` : 'Identity verified', 'success');
      return true;
    } catch (e: any) {
      toast(e?.message ?? 'Something went wrong', 'error');
      return false;
    }
  };

  const handleScan = (text: string) => {
    if (scanHandledRef.current) return;
    let parsed: any = null;
    try { parsed = JSON.parse(text); } catch { parsed = null; }
    if (!parsed || typeof parsed !== 'object') {
      toast('Unrecognised QR code', 'error');
      return;
    }
    const incId = typeof parsed.incident === 'string' ? parsed.incident : '';
    const caseId = typeof parsed.case === 'string' ? parsed.case : '';
    const match = cases.find(c => (caseId && c.id === caseId) || (incId && c.incident_id === incId));
    if (!match) {
      toast('No matching case at this hospital', 'error');
      return;
    }
    scanHandledRef.current = true;
    void stopScanner();
    setScanOpen(false);
    const nm = typeof parsed.name === 'string' && parsed.name.trim() ? parsed.name.trim() : undefined;
    verifyCase(match, nm);
  };
  handleScanRef.current = handleScan;

  // QR scanner lifecycle: start when modal opens, always stop/clear on close/unmount.
  useEffect(() => {
    if (!scanOpen) return;
    let cancelled = false;
    (async () => {
      try {
        const { Html5Qrcode } = await import('html5-qrcode');
        if (cancelled) return;
        const scanner = new Html5Qrcode('qr-reader');
        scannerRef.current = scanner;
        await scanner.start(
          { facingMode: 'environment' },
          { fps: 10, qrbox: { width: 220, height: 220 } },
          (text: string) => { handleScanRef.current(text); },
          () => {},
        );
      } catch {
        if (!cancelled) {
          toast('Camera unavailable — enter ID manually', 'error');
          void stopScanner();
          setScanOpen(false);
        }
      }
    })();
    return () => {
      cancelled = true;
      void stopScanner();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scanOpen]);

  const sel = cases.find(c => c.id === selectedCaseId) ?? cases[0] ?? null;

  if (!sel) {
    return <EmptyState icon={Users} title="No patients yet" hint="Patients appear here when the ambulance crew selects this hospital." />;
  }

  const inc = incidents.find(i => i.id === sel.incident_id) ?? null;
  const snap = snapshotOf(inc);
  const t = (inc?.triage ?? {}) as any;
  const mist = (inc?.mist ?? {}) as any;
  const si = inc?.shock_index ?? null;
  const siSev = siSeverity(si, t);
  const sev = caseSeverity(inc);
  const name = patientName(inc);
  const specs = Array.isArray(inc?.required_specialties) ? inc!.required_specialties : [];
  const ts = inc?.timestamps ?? {};
  const relatives: any[] = Array.isArray(snap.relatives) ? snap.relatives : [];
  const caseNotes = notes.filter(n => n.case_id === sel.id).sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  const caseDocs = documents.filter(d => d.case_id === sel.id).sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  const record = records.find(r => r.case_id === sel.id) ?? null;
  const prep = prepChecklist(sel, inc, requests, hospital);

  const siCls = si == null ? 'text-neutral-900' : siSeverity(si, t) === 'critical' ? 'text-red-600' : siSeverity(si, t) === 'moderate' ? 'text-amber-600' : 'text-emerald-600';

  const advance = (next: CaseStatus) => {
    try {
      rpc.setCaseStatus({ case_id: sel.id, status: next });
      toast(`Status: ${CASE_STATUS_LABEL[next]}`, 'success');
    } catch (e: any) {
      toast(e?.message ?? 'Something went wrong', 'error');
    }
  };

  const markUnknown = () => {
    try {
      rpc.verifyPatient({ case_id: sel.id, identity_status: 'unknown' });
      toast('Patient marked unknown', 'success');
    } catch (e: any) {
      toast(e?.message ?? 'Something went wrong', 'error');
    }
  };

  const submitId = () => {
    const q = idInput.trim();
    const match = q ? cases.find(c => c.id === q || c.incident_id === q) : null;
    if (!match) {
      toast('No matching case at this hospital', 'error');
      return;
    }
    if (verifyCase(match)) {
      setIdOpen(false);
      setIdInput('');
    }
  };

  const addNote = () => {
    const text = noteText.trim();
    if (!text) return;
    try {
      rpc.addNote({ case_id: sel.id, text, author_id: account.id });
      setNoteText('');
      toast('Note added', 'success');
    } catch (e: any) {
      toast(e?.message ?? 'Something went wrong', 'error');
    }
  };

  const addDocument = () => {
    const filename = docName.trim();
    if (!filename) return;
    try {
      rpc.addDocument({ case_id: sel.id, kind: docKind, filename, uploaded_by: account.id });
      setDocName('');
      toast('Document added', 'success');
    } catch (e: any) {
      toast(e?.message ?? 'Something went wrong', 'error');
    }
  };

  const curIdx = CASE_STATUS_ORDER.indexOf(sel.status);
  const isTerminal = sel.status === 'discharged' || sel.status === 'transferred';
  const stepState = (st: CaseStatus, i: number): 'done' | 'current' | 'future' => {
    if (st === sel.status) return 'current';
    if (isTerminal) return MAIN_FLOW.includes(st) ? 'done' : 'future';
    return i < curIdx ? 'done' : 'future';
  };

  const tsRows: { label: string; at?: string | null }[] = [
    { label: 'Crash', at: ts.crash },
    { label: 'Dispatched', at: ts.dispatch },
    { label: 'Pickup', at: ts.pickup },
    { label: 'Arrived', at: sel.arrived_at ?? ts.er_arrival },
    { label: 'Admitted', at: sel.admitted_at ?? ts.admitted },
    { label: 'Closed', at: ts.closed },
  ];

  const mistRows: { label: string; value: string }[] = [
    { label: 'Mechanism', value: joinList(mist.mechanism) || joinList(mist.mechanism_other) },
    { label: 'Injuries', value: joinList(mist.injuries) },
    { label: 'Treatment', value: joinList(mist.treatment) },
    { label: 'Signs', value: formatSigns(mist.signs) },
  ];
  const hasMist = mistRows.some(r => r.value);

  const phcCritical = canEdit && hospital.trauma_level === 'PHC' && !!inc && inc.severity === 'critical' && !isTerminal;
  const verified = sel.identity_status === 'verified';

  return (
    <div className="space-y-3">
      <CaseSwitcher cases={cases} incidents={incidents} selectedId={sel.id} onSelect={onSelectCase} />

      <div className="space-y-3 lg:grid lg:grid-cols-2 lg:items-start lg:gap-3 lg:space-y-0">
        {/* a. Header */}
        <Card>
          <div className="flex items-start justify-between gap-2">
            <h2 className="min-w-0 truncate text-xl font-extrabold tracking-tight text-neutral-900">{name}</h2>
            <Badge tone={STATUS_TONE[sel.status]}>{CASE_STATUS_LABEL[sel.status]}</Badge>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <Badge tone={verified ? 'green' : 'amber'} dot>{verified ? 'Identity verified' : 'Identity unknown'}</Badge>
            <Badge tone={sevTone[sev]} dot>{sevLabel[sev]}</Badge>
          </div>
          <div className="mt-3 space-y-1.5 text-sm">
            {snap.blood_group && <InfoRow label="Blood group" value={String(snap.blood_group)} />}
            {snap.aadhaar_last4 && <InfoRow label="Aadhaar" value={`•••• ${snap.aadhaar_last4}`} />}
            {snap.allergies && <InfoRow label="Allergies" value={String(snap.allergies)} />}
            {snap.conditions && String(snap.conditions).toLowerCase() !== 'none' && <InfoRow label="Conditions" value={String(snap.conditions)} />}
            {snap.medications && String(snap.medications).toLowerCase() !== 'none' && <InfoRow label="Medications" value={String(snap.medications)} />}
            {snap.vehicle?.number && <InfoRow label="Vehicle" value={[snap.vehicle.number, snap.vehicle.make_model].filter(Boolean).join(' · ')} />}
          </div>
          {relatives.length > 0 && (
            <div className="mt-3 border-t border-neutral-100 pt-2.5">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-neutral-400">Relatives</p>
              <div className="mt-1.5 space-y-1.5">
                {relatives.map((rel: any, i: number) => (
                  <div key={i} className="flex items-center justify-between gap-2 text-sm">
                    <span className="min-w-0 truncate font-medium text-neutral-800">
                      {String(rel?.name ?? '—')}
                      {rel?.relation ? <span className="text-neutral-500"> · {String(rel.relation)}</span> : null}
                    </span>
                    {rel?.phone && (
                      <a href={`tel:${String(rel.phone).replace(/\s+/g, '')}`} className="flex shrink-0 items-center gap-1 text-xs font-semibold text-neutral-700">
                        <Phone size={12} />{String(rel.phone)}
                      </a>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </Card>

        {/* c. PHC transfer gate */}
        {phcCritical && (
          <Card className="border-red-300 bg-red-50 !shadow-none">
            <div className="flex items-start gap-2">
              <AlertTriangle size={18} className="mt-0.5 shrink-0 text-red-600" />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold text-red-700">PHC — critical patient cannot be admitted here</p>
                {specs.length > 0 && <p className="mt-0.5 text-xs text-red-700/80">Needs {specs.join(' · ')}</p>}
                <Btn variant="primary" className="mt-3 w-full" icon={Building2} onClick={() => advance('transferred')}>
                  Transfer to higher centre
                </Btn>
              </div>
            </div>
          </Card>
        )}

        {/* b. Case status pipeline */}
        <Card>
          <SectionTitle title="Case status" action={<Badge tone={STATUS_TONE[sel.status]}>{CASE_STATUS_LABEL[sel.status]}</Badge>} />
          <div className="no-scrollbar -mx-1 overflow-x-auto px-1">
            <div className="flex min-w-max items-start">
              {CASE_STATUS_ORDER.map((st, i) => {
                const state = stepState(st, i);
                const terminal = st === 'discharged' || st === 'transferred';
                const circle = state === 'current'
                  ? terminal
                    ? st === 'discharged' ? 'bg-emerald-600 text-white ring-4 ring-emerald-100' : 'bg-sky-600 text-white ring-4 ring-sky-100'
                    : 'bg-red-600 text-white ring-4 ring-red-100'
                  : state === 'done'
                    ? terminal
                      ? st === 'discharged' ? 'bg-emerald-600 text-white' : 'bg-sky-600 text-white'
                      : 'bg-neutral-900 text-white'
                    : 'border border-neutral-200 bg-white text-neutral-400';
                return (
                  <Fragment key={st}>
                    {i > 0 && <span className="mt-[9px] h-0.5 w-4 shrink-0 rounded bg-neutral-200" />}
                    <div className="flex flex-col items-center gap-1 px-0.5">
                      <span className={`flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-bold ${circle}`}>
                        {state === 'done' || (state === 'current' && terminal) ? <Check size={11} /> : i + 1}
                      </span>
                      <span className={`whitespace-nowrap text-[10px] font-semibold ${
                        state === 'current' ? 'text-neutral-900' : state === 'done' ? 'text-neutral-700' : 'text-neutral-400'
                      }`}>
                        {CASE_STATUS_LABEL[st]}
                      </span>
                    </div>
                  </Fragment>
                );
              })}
            </div>
          </div>

          <div className="mt-3 space-y-1 border-t border-neutral-100 pt-2.5 text-xs">
            {tsRows.filter(r => r.at).map(r => (
              <div key={r.label} className="flex items-center justify-between gap-2">
                <span className="text-neutral-500">{r.label}</span>
                <span className="font-medium tabular-nums text-neutral-800">{fmtDateTime(r.at)}</span>
              </div>
            ))}
            {!tsRows.some(r => r.at) && <p className="text-neutral-400">No timestamps yet</p>}
          </div>

          <div className="mt-4">
            {!canEdit ? (
              <p className="text-xs text-neutral-500">Read-only — status changes need a clinical role.</p>
            ) : sel.status === 'incoming' ? (
              <Btn variant="primary" className="w-full" onClick={() => advance('arrived')}>Patient arrived</Btn>
            ) : sel.status === 'arrived' ? (
              <Btn variant="primary" className="w-full" onClick={() => advance('admitted')}>Admit patient</Btn>
            ) : sel.status === 'admitted' ? (
              <Btn variant="primary" className="w-full" onClick={() => advance('in_treatment')}>Start treatment</Btn>
            ) : sel.status === 'in_treatment' ? (
              <div className="grid gap-2">
                <Btn variant="dark" className="w-full" onClick={() => advance('in_ot_icu')}>Shift to OT / ICU</Btn>
                <div className="grid grid-cols-2 gap-2">
                  <Btn variant="success" className="w-full !px-3" onClick={() => advance('discharged')}>Discharge</Btn>
                  <Btn variant="outline" className="w-full" onClick={() => advance('transferred')}>Transfer</Btn>
                </div>
              </div>
            ) : sel.status === 'in_ot_icu' ? (
              <div className="grid grid-cols-2 gap-2">
                <Btn variant="success" className="w-full !px-3" onClick={() => advance('discharged')}>Discharge</Btn>
                <Btn variant="outline" className="w-full" onClick={() => advance('transferred')}>Transfer</Btn>
              </div>
            ) : (
              <div className="rounded-xl bg-neutral-100 px-3 py-2.5 text-xs font-semibold text-neutral-600">
                Case closed — {CASE_STATUS_LABEL[sel.status]}
              </div>
            )}
          </div>
        </Card>

        {/* d. Identity verification (clinical only) */}
        {canEdit && (
          <Card>
            <SectionTitle title="Identity" action={<Badge tone={verified ? 'green' : 'amber'} dot>{verified ? 'Verified' : 'Unknown'}</Badge>} />
            <div className="grid grid-cols-2 gap-2">
              <Btn variant="dark" className="!min-h-[46px] !px-3" icon={ScanLine} onClick={() => { scanHandledRef.current = false; setScanOpen(true); }}>Scan QR</Btn>
              <Btn variant="ghost" icon={Search} onClick={() => { setIdInput(''); setIdOpen(true); }}>Enter ID</Btn>
            </div>
            <Btn variant="outline" className="mt-2 w-full" icon={UserX} onClick={markUnknown}>Mark unknown</Btn>
          </Card>
        )}

        {/* e. Vitals & triage */}
        <Card>
          <SectionTitle title="Vitals & triage" action={<Badge tone={sevTone[sev]} dot>{sevLabel[sev]}</Badge>} />
          <div className="flex items-center justify-between gap-3 rounded-2xl bg-neutral-50 px-4 py-3">
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wide text-neutral-500">Shock index</div>
              <div className={`text-3xl font-extrabold leading-tight tabular-nums ${siCls}`}>{si != null ? si.toFixed(2) : '—'}</div>
            </div>
            <div className="text-right">
              <div className={`text-xs font-bold ${si == null ? 'text-neutral-400' : siSev === 'critical' ? 'text-red-600' : siSev === 'moderate' ? 'text-amber-600' : 'text-emerald-600'}`}>
                {si == null ? 'Not calculated' : siSev === 'critical' ? 'Critical' : siSev === 'moderate' ? 'Guarded' : 'Stable'}
              </div>
              <div className="mt-1 text-[11px] text-neutral-500">Units requested {inc?.units_required ?? '—'}</div>
            </div>
          </div>

          <div className="mt-2 grid grid-cols-3 gap-2">
            <Vital label="HR" value={t.hr != null ? String(t.hr) : '—'} />
            <Vital label="SBP" value={t.sbp != null ? String(t.sbp) : '—'} />
            <Vital label="SpO2" value={t.spo2 != null ? `${t.spo2}%` : '—'} />
            <Vital label="AVPU" value={t.avpu != null ? String(t.avpu) : '—'} />
            <Vital label="Airway" value={t.airway != null ? String(t.airway) : '—'} />
            <Vital label="Bleeding" value={t.bleeding != null ? String(t.bleeding) : '—'} />
          </div>
          <div className="mt-2 grid grid-cols-3 gap-2">
            <Vital label="Victims" value={t.victims != null ? String(t.victims) : inc?.victims_count != null ? String(inc.victims_count) : '—'} />
            <Vital label="ALS" value={t.als != null ? String(t.als) : '—'} />
            <Vital label="BLS" value={t.bls != null ? String(t.bls) : '—'} />
            {t.fire != null && <Vital label="Fire" value={String(t.fire)} />}
          </div>

          {specs.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {specs.map(s => (
                <span key={s} className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2.5 py-1 text-[11px] font-bold text-red-700 ring-1 ring-inset ring-red-600/15">
                  <Stethoscope size={11} />{s}
                </span>
              ))}
            </div>
          )}
        </Card>

        {/* e2. Patient care report (crew → hospital, versioned) */}
        <CareReportPanel incident={inc} now={now} />

        {/* e3. Preparation checklist */}
        {prep.length > 0 && (
          <Card>
            <SectionTitle title="Preparation checklist" action={<Badge tone="neutral">{prep.filter(p => p.status === 'ready' || p.status === 'covered').length}/{prep.length} set</Badge>} />
            <div className="flex flex-wrap gap-1.5">
              {prep.map(p => (
                <span key={p.key} className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-bold ${PREP_STATUS_META[p.status].cls}`}>
                  {p.status === 'ready' && <Check size={11} />}
                  {p.label} · {PREP_STATUS_META[p.status].label}
                </span>
              ))}
            </div>
          </Card>
        )}

        {/* f. MIST */}
        <Card>
          <SectionTitle title="MIST handoff" />
          {hasMist ? (
            <div className="space-y-2">
              {mistRows.map(r => (
                <div key={r.label} className="flex items-start justify-between gap-3">
                  <span className="shrink-0 text-xs text-neutral-500">{r.label}</span>
                  <span className="min-w-0 break-words text-right text-sm font-medium text-neutral-900">{r.value || '—'}</span>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-neutral-500">MIST not recorded yet</p>
          )}
        </Card>

        {/* g. Notes */}
        <Card>
          <SectionTitle title="Notes" action={caseNotes.length ? <Badge tone="neutral">{caseNotes.length}</Badge> : undefined} />
          {caseNotes.length ? (
            <div className="space-y-2">
              {caseNotes.map(n => (
                <div key={n.id} className="rounded-2xl bg-neutral-50 px-3 py-2.5">
                  <p className="break-words text-sm text-neutral-800">{n.text}</p>
                  <p className="mt-1 text-[11px] text-neutral-500">
                    {n.author_id === account.id ? account.full_name : staffName(n.author_id)} · {timeAgo(n.created_at, now)}
                  </p>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-neutral-500">No notes yet</p>
          )}
          {canEdit && (
            <div ref={noteWrapRef} className="mt-3 space-y-2 border-t border-neutral-100 pt-3">
              <TextArea value={noteText} onChange={setNoteText} placeholder="Add a clinical note…" rows={2} maxLength={500} />
              <Btn variant="primary" className="w-full" icon={Plus} disabled={!noteText.trim()} onClick={addNote}>Add note</Btn>
            </div>
          )}
        </Card>

        {/* h. Documents */}
        <Card>
          <SectionTitle title="Documents" action={caseDocs.length ? <Badge tone="neutral">{caseDocs.length}</Badge> : undefined} />
          {caseDocs.length ? (
            <div className="space-y-2">
              {caseDocs.map(d => (
                <div key={d.id} className="flex items-center gap-2.5 rounded-2xl bg-neutral-50 px-3 py-2.5">
                  <FileText size={16} className="shrink-0 text-neutral-400" />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-semibold text-neutral-900">{d.storage_path}</div>
                    <div className="text-[11px] text-neutral-500">{timeAgo(d.created_at, now)}</div>
                  </div>
                  <Badge tone="neutral">{d.kind}</Badge>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-neutral-500">No documents yet</p>
          )}
          {canEdit && (
            <div className="mt-3 space-y-2.5 border-t border-neutral-100 pt-3">
              <div className="flex flex-wrap gap-1.5">
                {DOC_KINDS.map(k => (
                  <Chip key={k} label={k} active={docKind === k} onClick={() => setDocKind(k)} />
                ))}
              </div>
              <Field label="Filename" value={docName} onChange={setDocName} placeholder="ct-head-report.pdf" maxLength={120} />
              <Btn variant="ghost" className="w-full" icon={Plus} disabled={!docName.trim()} onClick={addDocument}>Add document</Btn>
            </div>
          )}
        </Card>

        {/* i. Accident record */}
        <AccidentRecordCard
          caseRow={sel}
          incident={inc}
          hospital={hospital}
          record={record}
          canEdit={canEdit}
          actorName={account.full_name}
          className="lg:col-span-2"
        />
      </div>

      {/* Scan QR modal */}
      <Modal open={scanOpen} onClose={() => setScanOpen(false)} title="Scan patient QR">
        <div id="qr-reader" className="w-full overflow-hidden rounded-2xl" />
        <p className="mt-3 flex items-center justify-center gap-1.5 text-center text-xs text-neutral-500">
          <ChevronRight size={12} /> Point the camera at the ambulance handoff QR
        </p>
      </Modal>

      {/* Enter ID modal */}
      <Modal
        open={idOpen}
        onClose={() => setIdOpen(false)}
        title="Verify with ID"
        footer={<Btn variant="primary" className="w-full" icon={Search} onClick={submitId}>Find</Btn>}
      >
        <Field label="Incident or case ID" value={idInput} onChange={setIdInput} placeholder="inc-… or case-…" />
      </Modal>
    </div>
  );
}
