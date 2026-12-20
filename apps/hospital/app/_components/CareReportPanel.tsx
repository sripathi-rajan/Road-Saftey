'use client';
import { useMemo, useState } from 'react';
import { Badge, Card, SectionTitle, useDb } from '@setu/shared';
import type { CareReportData, Incident, PatientCareReport } from '@setu/shared';
import { Check, ChevronDown, FileText, Send } from 'lucide-react';
import { fmtDateTime, joinList, timeAgo } from './shared';

const RESOURCE_LABEL: Record<string, string> = {
  blood: 'Blood', ct: 'CT', ot: 'OT', icu_bed: 'ICU bed', ventilator: 'Ventilator',
};

function resLabel(r: string): string {
  if (r.startsWith('specialist:')) return r.slice('specialist:'.length);
  return RESOURCE_LABEL[r] ?? r.replace(/_/g, ' ');
}

function Row({ label, value }: { label: string; value: string }) {
  if (!value) return null;
  return (
    <div className="flex items-start justify-between gap-3">
      <span className="shrink-0 text-xs text-neutral-500">{label}</span>
      <span className="min-w-0 break-words text-right text-sm font-medium text-neutral-900">{value}</span>
    </div>
  );
}

/** Unified Patient Care Report — latest version plus full version history. */
export default function CareReportPanel({ incident, now, compact = false }: {
  incident: Incident | null;
  now: number;
  compact?: boolean;
}) {
  const [reports] = useDb<PatientCareReport[]>('care_reports');
  const [historyOpen, setHistoryOpen] = useState(false);
  const report = useMemo(
    () => (incident ? reports.find(r => r.incident_id === incident.id) ?? null : null),
    [reports, incident],
  );

  if (!incident) return null;
  const latest = report?.versions[report.versions.length - 1] ?? null;
  const d: CareReportData = latest?.data ?? {};

  if (!report || !latest) {
    return compact ? null : (
      <Card>
        <SectionTitle title="Patient care report" />
        <p className="text-sm text-neutral-500">No care report received from the crew yet.</p>
      </Card>
    );
  }

  const hr = typeof d.hr === 'number' ? d.hr : null;
  const sbp = typeof d.sbp === 'number' ? d.sbp : null;
  const si = hr != null && sbp ? Math.round((hr / sbp) * 100) / 100 : incident.shock_index;
  const resources = Array.isArray(d.required_resources) ? d.required_resources.filter((x): x is string => typeof x === 'string') : [];
  const injuries = Array.isArray(d.injuries) ? d.injuries.filter((x): x is string => typeof x === 'string') : [];
  const treatment = Array.isArray(d.treatment) ? d.treatment.filter((x): x is string => typeof x === 'string') : [];

  if (compact) {
    return (
      <div className="mt-2 space-y-1.5 rounded-xl border border-sky-200 bg-sky-50/60 px-3 py-2 text-xs">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1 font-bold text-sky-800"><FileText size={12} /> Care report v{latest.version}</span>
          <span className="text-[10px] font-semibold text-sky-700">{timeAgo(latest.at, now)} · {latest.by}</span>
        </div>
        <div className="text-neutral-700">
          {[d.patient_name, d.age != null ? `${d.age}y` : '', d.sex && d.sex !== 'Unknown' ? d.sex : ''].filter(Boolean).join(' · ') || 'Patient'}
          {' — '}AVPU {d.avpu ?? '—'} · {d.airway ?? '—'} airway · {d.bleeding ?? '—'} bleeding
        </div>
        {(injuries.length > 0 || d.mechanism) && (
          <div className="truncate text-neutral-600">
            {d.mechanism ? `${d.mechanism} · ` : ''}{injuries.join(' · ')}
          </div>
        )}
        {resources.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {resources.map(r => (
              <span key={r} className="rounded-full bg-white px-2 py-0.5 text-[10px] font-bold text-sky-800 ring-1 ring-inset ring-sky-200">
                {resLabel(r)}
              </span>
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <Card>
      <SectionTitle
        title="Patient care report"
        action={
          <Badge tone="blue" dot>
            <Send size={10} className="mr-1 inline" />v{latest.version} · {timeAgo(latest.at, now)}
          </Badge>
        }
      />
      <div className="space-y-1.5">
        <Row label="Patient" value={[d.patient_name, d.age != null ? `${d.age} yrs` : '', d.sex].filter(Boolean).join(' · ') || 'Unknown'} />
        <Row label="Assessed by" value={latest.by} />
        <Row label="AVPU / airway / breathing" value={[d.avpu, d.airway, d.breathing].filter(Boolean).join(' · ')} />
        <Row label="Bleeding" value={d.bleeding ?? ''} />
        <Row
          label="Vitals"
          value={[
            d.hr != null ? `HR ${d.hr}` : '', d.sbp != null ? `SBP ${d.sbp}` : '',
            d.spo2 != null ? `SpO2 ${d.spo2}%` : '', si != null ? `SI ${si}` : '',
          ].filter(Boolean).join(' · ')}
        />
        <Row label="Mechanism" value={joinList(d.mechanism)} />
        <Row label="Injuries" value={injuries.join(' · ')} />
        {typeof d.injury_detail === 'string' && d.injury_detail && <Row label="Injury detail" value={d.injury_detail} />}
        <Row label="Treatment en route" value={treatment.join(' · ')} />
        {resources.length > 0 && (
          <div className="flex flex-wrap gap-1.5 pt-1">
            {resources.map(r => (
              <span key={r} className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2.5 py-1 text-[11px] font-bold text-red-700 ring-1 ring-inset ring-red-600/15">
                {resLabel(r)}
              </span>
            ))}
          </div>
        )}
        <Row label="Notes" value={typeof d.notes === 'string' ? d.notes : ''} />
      </div>

      {report.versions.length > 1 && (
        <div className="mt-3 border-t border-neutral-100 pt-2.5">
          <button type="button" onClick={() => setHistoryOpen(o => !o)}
            className="flex w-full items-center justify-between text-xs font-bold text-neutral-600">
            <span>Version history ({report.versions.length})</span>
            <ChevronDown size={15} className={`transition-transform ${historyOpen ? 'rotate-180' : ''}`} />
          </button>
          {historyOpen && (
            <ul className="mt-2 space-y-1.5">
              {[...report.versions].reverse().map(v => (
                <li key={v.version} className="flex items-start gap-2 rounded-xl bg-neutral-50 px-3 py-2 text-[11px]">
                  <Check size={12} className="mt-0.5 shrink-0 text-emerald-600" />
                  <span className="min-w-0 flex-1 text-neutral-600">
                    <b className="text-neutral-800">v{v.version}</b> · {fmtDateTime(v.at)} · {v.by}
                    {v.data.hr != null || v.data.sbp != null
                      ? ` — HR ${v.data.hr ?? '—'} · SBP ${v.data.sbp ?? '—'} · SpO2 ${v.data.spo2 ?? '—'}`
                      : ''}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </Card>
  );
}
