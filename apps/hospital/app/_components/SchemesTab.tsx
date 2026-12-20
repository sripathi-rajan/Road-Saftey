'use client';
import { Fragment, useEffect, useMemo, useRef } from 'react';
import {
  Badge, Btn, Card, EmptyState, toast,
  SCHEME_NAMES, CASE_STATUS_LABEL, computeEligibility, buildSchemePacketPdf, downloadPdf, rpc,
} from '@setu/shared';
import type {
  Hospital, Incident, MockPacket, PacketStatus, PatientCase, SchemeEligibility,
} from '@setu/shared';
import { Check, Download, FileText } from 'lucide-react';
import { CaseSwitcher, missingLabel, patientName, snapshotOf } from './shared';

interface Props {
  cases: PatientCase[];
  incidents: Incident[];
  hospital: Hospital;
  packets: MockPacket[];
  selectedCaseId: string | null;
  onSelectCase: (caseId: string) => void;
}

const PACKET_STEPS: PacketStatus[] = ['draft', 'ready', 'submitted'];
const PACKET_LABEL: Record<PacketStatus, string> = { draft: 'Draft', ready: 'Ready', submitted: 'Submitted' };
const ELIG_TONE: Record<SchemeEligibility['status'], 'green' | 'amber' | 'red'> = {
  eligible: 'green', needs_info: 'amber', not_eligible: 'red',
};
const ELIG_LABEL: Record<SchemeEligibility['status'], string> = {
  eligible: 'Eligible', needs_info: 'Needs info', not_eligible: 'Not eligible',
};

export default function SchemesTab({ cases, incidents, hospital, packets, selectedCaseId, onSelectCase }: Props) {
  const ensuredRef = useRef<Set<string>>(new Set());
  const sel = cases.find(c => c.id === selectedCaseId) ?? cases[0] ?? null;
  const incidentId = sel?.incident_id ?? null;

  useEffect(() => {
    if (!incidentId) return;
    const key = `${incidentId}|${hospital.id}`;
    if (ensuredRef.current.has(key)) return;
    ensuredRef.current.add(key);
    try {
      rpc.ensurePackets({ incident_id: incidentId, hospital_id: hospital.id, schemes: [...SCHEME_NAMES] });
    } catch (e: any) {
      ensuredRef.current.delete(key);
      toast(e?.message ?? 'Something went wrong', 'error');
    }
  }, [incidentId, hospital.id]);

  const inc = sel ? incidents.find(i => i.id === sel.incident_id) ?? null : null;
  const snap = snapshotOf(inc);
  const pName = typeof snap.full_name === 'string' && snap.full_name.trim() ? snap.full_name.trim() : null;

  const eligibility = useMemo<SchemeEligibility[]>(
    () => computeEligibility({ snapshot: (snap ?? {}) as Record<string, unknown> }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [incidentId, sel?.id],
  );

  const byScheme = useMemo(() => {
    const map = new Map<string, MockPacket>();
    if (!incidentId) return map;
    for (const p of packets) {
      if (p.incident_id !== incidentId) continue;
      if (p.hospital_id !== hospital.id && p.hospital_id != null) continue;
      const cur = map.get(p.scheme);
      if (!cur || (cur.hospital_id == null && p.hospital_id === hospital.id)) map.set(p.scheme, p);
    }
    return map;
  }, [packets, incidentId, hospital.id]);

  const packetStatuses: Record<string, PacketStatus> = {};
  byScheme.forEach((p, scheme) => { packetStatuses[scheme] = p.status; });

  const counts = {
    eligible: eligibility.filter(e => e.status === 'eligible').length,
    needs: eligibility.filter(e => e.status === 'needs_info').length,
    not: eligibility.filter(e => e.status === 'not_eligible').length,
  };

  if (!sel) {
    return <EmptyState icon={FileText} title="No patient selected" hint="Scheme packets appear once a case is assigned to this hospital." />;
  }

  const advancePacket = (scheme: string, packet: MockPacket, next: PacketStatus) => {
    try {
      rpc.setPacketStatus({ packet_id: packet.id, status: next });
      toast(`${scheme} packet: ${PACKET_LABEL[next]}`, 'success');
    } catch (e: any) {
      toast(e?.message ?? 'Something went wrong', 'error');
    }
  };

  const downloadOne = async (scheme: string, elig: SchemeEligibility) => {
    try {
      const bytes = await buildSchemePacketPdf({
        incidentId: sel.incident_id,
        hospitalName: hospital.name,
        patientName: pName,
        eligibility: [elig],
        packetStatuses,
        snapshot: snap,
        generatedAt: new Date().toLocaleString(),
      });
      downloadPdf(`${sel.incident_id}-${scheme.replace(/\s+/g, '-')}.pdf`, bytes);
      toast('PDF downloaded', 'success');
    } catch (e: any) {
      toast(e?.message ?? 'Something went wrong', 'error');
    }
  };

  const downloadAll = async () => {
    try {
      const bytes = await buildSchemePacketPdf({
        incidentId: sel.incident_id,
        hospitalName: hospital.name,
        patientName: pName,
        eligibility,
        packetStatuses,
        snapshot: snap,
        generatedAt: new Date().toLocaleString(),
      });
      downloadPdf(`${sel.incident_id}-scheme-packets.pdf`, bytes);
      toast('Packets PDF downloaded', 'success');
    } catch (e: any) {
      toast(e?.message ?? 'Something went wrong', 'error');
    }
  };

  const eligByScheme = new Map<string, SchemeEligibility>(eligibility.map(e => [e.scheme, e] as [string, SchemeEligibility]));
  const schemes = SCHEME_NAMES.map(s => eligByScheme.get(s)).filter((e): e is SchemeEligibility => !!e);

  return (
    <div className="space-y-3">
      <CaseSwitcher cases={cases} incidents={incidents} selectedId={sel.id} onSelect={onSelectCase} />

      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="truncate text-lg font-extrabold tracking-tight text-neutral-900">Scheme packets</h2>
          <p className="truncate text-xs text-neutral-500">{patientName(inc)} · {CASE_STATUS_LABEL[sel.status]}</p>
        </div>
        <Badge tone="amber">Sandbox / Mock Govt API</Badge>
      </div>

      <div className="grid grid-cols-3 gap-2">
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-3 py-2">
          <div className="text-xl font-extrabold leading-tight tabular-nums text-emerald-700">{counts.eligible}</div>
          <div className="text-[11px] font-semibold text-emerald-700/80">Eligible</div>
        </div>
        <div className="rounded-2xl border border-amber-200 bg-amber-50 px-3 py-2">
          <div className="text-xl font-extrabold leading-tight tabular-nums text-amber-700">{counts.needs}</div>
          <div className="text-[11px] font-semibold text-amber-700/80">Needs info</div>
        </div>
        <div className="rounded-2xl border border-red-200 bg-red-50 px-3 py-2">
          <div className="text-xl font-extrabold leading-tight tabular-nums text-red-700">{counts.not}</div>
          <div className="text-[11px] font-semibold text-red-700/80">Not eligible</div>
        </div>
      </div>

      <Btn variant="dark" className="w-full" icon={Download} onClick={() => { void downloadAll(); }}>Download all packets</Btn>

      <div className="space-y-3 lg:grid lg:grid-cols-2 lg:items-start lg:gap-3 lg:space-y-0">
        {schemes.map(elig => {
          const packet = byScheme.get(elig.scheme) ?? null;
          const st: PacketStatus = packet?.status ?? 'draft';
          const stepIdx = PACKET_STEPS.indexOf(st);
          return (
            <Card key={elig.scheme}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[15px] font-bold tracking-tight text-neutral-900">{elig.scheme}</div>
                  <div className="mt-0.5 text-xs text-neutral-500">{elig.note}</div>
                </div>
                <Badge tone={ELIG_TONE[elig.status]} dot>{ELIG_LABEL[elig.status]}</Badge>
              </div>

              {elig.status !== 'eligible' && (
                <p className="mt-2 text-xs font-medium text-neutral-600">{elig.reason}</p>
              )}
              {elig.missing.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {elig.missing.map(m => (
                    <span key={m} className="rounded-full bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-700 ring-1 ring-inset ring-amber-600/15">
                      {missingLabel(m)}
                    </span>
                  ))}
                </div>
              )}

              <div className="mt-3 flex items-center gap-1.5 border-t border-neutral-100 pt-3">
                {PACKET_STEPS.map((s, i) => {
                  const done = i < stepIdx || (i === stepIdx && s === 'submitted');
                  const current = i === stepIdx && s !== 'submitted';
                  return (
                    <Fragment key={s}>
                      {i > 0 && <span className={`h-0.5 flex-1 rounded ${i <= stepIdx ? 'bg-neutral-900' : 'bg-neutral-200'}`} />}
                      <span className="flex items-center gap-1.5">
                        <span className={`flex h-4 w-4 items-center justify-center rounded-full text-[9px] font-bold ${
                          done ? 'bg-emerald-600 text-white' : current ? 'bg-red-600 text-white' : 'border border-neutral-200 bg-white text-neutral-400'
                        }`}>
                          {done ? <Check size={10} /> : i + 1}
                        </span>
                        <span className={`text-[11px] font-semibold ${current ? 'text-neutral-900' : done ? 'text-neutral-700' : 'text-neutral-400'}`}>
                          {PACKET_LABEL[s]}
                        </span>
                      </span>
                    </Fragment>
                  );
                })}
              </div>

              <div className="mt-3 flex gap-2">
                {st === 'draft' && (
                  <Btn variant="dark" className="flex-1 !min-h-[46px] !px-3" disabled={!packet}
                    onClick={() => { if (packet) advancePacket(elig.scheme, packet, 'ready'); }}>Mark ready</Btn>
                )}
                {st === 'ready' && (
                  <Btn variant="dark" className="flex-1 !min-h-[46px] !px-3" disabled={!packet}
                    onClick={() => { if (packet) advancePacket(elig.scheme, packet, 'submitted'); }}>Mark submitted</Btn>
                )}
                {st === 'submitted' && (
                  <div className="flex flex-1 items-center justify-center gap-1.5 rounded-2xl bg-emerald-50 text-sm font-bold text-emerald-700">
                    <Check size={16} /> Submitted
                  </div>
                )}
                <Btn variant="ghost" className="!px-4" icon={Download} onClick={() => { void downloadOne(elig.scheme, elig); }}>PDF</Btn>
              </div>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
