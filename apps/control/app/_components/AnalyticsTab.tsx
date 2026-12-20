'use client';
import { memo, useEffect, useMemo, useState } from 'react';
import {
  Bar, BarChart, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import {
  Badge, Btn, Card, EmptyState, Modal, SectionTitle, Skeleton, toast, resetDemoData, useDb, ROUTING,
  type Incident, type IncidentStatus, type CitizenReport, type MockPacket, type AuditLog, type RpcEvent, type HospitalRequest,
} from '@setu/shared';
import { AlertTriangle, BarChart3, RefreshCw } from 'lucide-react';
import { ts } from './utils';

const CATEGORY_ORDER = ['Accident', 'Pothole', 'Road hazard', 'Signal fault', 'Other'];
const STATUS_ORDER: IncidentStatus[] = ['Pending verification', 'Reported', 'Rejected', 'Dispatched', 'On Scene', 'En Route', 'Admitted', 'Closed'];
const STATUS_BAR_COLOR: Record<IncidentStatus, string> = {
  'Pending verification': '#f97316',
  Reported: '#f59e0b',
  Rejected: '#a3a3a3',
  Dispatched: '#3b82f6',
  'On Scene': '#8b5cf6',
  'En Route': '#0ea5e9',
  Admitted: '#10b981',
  Closed: '#a3a3a3',
};

const TILE_TONE = {
  neutral: 'text-neutral-900',
  red: 'text-red-600',
  green: 'text-emerald-600',
  amber: 'text-amber-600',
} as const;

function Metric({ label, value, sub, tone = 'neutral' }: {
  label: string; value: string; sub?: string; tone?: keyof typeof TILE_TONE;
}) {
  return (
    <Card className="!p-4">
      <div className="text-[11px] font-bold uppercase tracking-wider text-neutral-400">{label}</div>
      <div className={`mt-1.5 text-2xl font-extrabold leading-none tabular-nums ${TILE_TONE[tone]}`}>{value}</div>
      {sub && <div className="mt-1.5 text-[11px] leading-snug text-neutral-500">{sub}</div>}
    </Card>
  );
}

const TOOLTIP_STYLE = { borderRadius: 12, border: '1px solid #e5e5e5', fontSize: 12, boxShadow: '0 6px 18px -8px rgba(0,0,0,0.2)' };

function AnalyticsTab({ onReset }: { onReset: () => void }) {
  const [incidents] = useDb<Incident[]>('incidents');
  const [reports] = useDb<CitizenReport[]>('reports');
  const [packets] = useDb<MockPacket[]>('packets');
  const [audits] = useDb<AuditLog[]>('audits');
  const [events] = useDb<RpcEvent[]>('events');
  const [requests] = useDb<HospitalRequest[]>('requests');

  const [mounted, setMounted] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);

  useEffect(() => { setMounted(true); }, []);

  const stats = useMemo(() => {
    /* ------------------------------------------- timing from timestamps */
    const dispatchMins: number[] = [];
    const admitMins: number[] = [];
    for (const i of incidents) {
      const t = i.timestamps ?? {};
      const crash = ts(t.crash ?? i.created_at);
      if (!Number.isFinite(crash)) continue;
      if (t.dispatch) {
        const d = ts(t.dispatch);
        if (Number.isFinite(d) && d >= crash) dispatchMins.push((d - crash) / 60000);
      }
      if (t.admitted) {
        const a = ts(t.admitted);
        if (Number.isFinite(a) && a >= crash) admitMins.push((a - crash) / 60000);
      }
    }
    const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
    const avgDispatch = mean(dispatchMins);
    const avgAdmit = mean(admitMins);
    const withinGolden = admitMins.length
      ? Math.round((admitMins.filter(m => m <= ROUTING.goldenHourMin).length / admitMins.length) * 100)
      : null;

    /* --------------------------------------- verification wait times */
    const verifySecs: number[] = [];
    for (const i of incidents) {
      const v = i.verification;
      if (!v?.verified_at) continue;
      const start = ts(v.waiting_since ?? i.timestamps?.report_received ?? i.created_at);
      const end = ts(v.verified_at);
      if (Number.isFinite(start) && Number.isFinite(end) && end >= start) verifySecs.push((end - start) / 1000);
    }
    const avgVerify = verifySecs.length ? verifySecs.reduce((a, b) => a + b, 0) / verifySecs.length : null;

    /* --------------------------------------------------------- outliers */
    const falseAlarms = incidents.filter(
      i => i.status === 'Closed' && (i.assigned_ambulance_ids?.length ?? 0) === 0 && !i.timestamps?.dispatch,
    ).length;
    const unitReassigns = audits.filter(a => String(a.action ?? '').startsWith('Reassigned')).length;
    const hospitalChanges = events.filter(e => e.type === 'hospital_changed').length;
    const reroutes = unitReassigns + hospitalChanges;
    const refusals = requests.filter(r => r.status === 'cannot_do').length;
    const openIncidents = incidents.filter(i => i.status !== 'Closed').length;

    /* ------------------------------------------- reports by category */
    const catCounts = new Map<string, number>();
    for (const r of reports) {
      const c = String(r.category ?? 'Other').trim() || 'Other';
      catCounts.set(c, (catCounts.get(c) ?? 0) + 1);
    }
    const known = new Set(CATEGORY_ORDER);
    const extras = Array.from(catCounts.keys()).filter(c => !known.has(c)).sort((a, b) => a.localeCompare(b));
    const byCategory = [...CATEGORY_ORDER, ...extras]
      .map(name => ({ name, count: catCounts.get(name) ?? 0 }))
      .filter(d => d.count > 0)
      .map(d => ({ ...d, color: d.name === 'Accident' ? '#dc2626' : '#404040' }));

    /* -------------------------------------------- incidents by status */
    const statusCounts = new Map<string, number>();
    for (const i of incidents) statusCounts.set(i.status, (statusCounts.get(i.status) ?? 0) + 1);
    const byStatus = STATUS_ORDER.map(name => ({
      name,
      count: statusCounts.get(name) ?? 0,
      color: STATUS_BAR_COLOR[name],
    }));

    /* --------------------------------------------- packets by scheme */
    const schemeMap = new Map<string, { submitted: number; ready: number; draft: number }>();
    for (const p of packets) {
      const key = String(p.scheme ?? 'Other');
      const cur = schemeMap.get(key) ?? { submitted: 0, ready: 0, draft: 0 };
      if (p.status === 'submitted' || p.status === 'ready' || p.status === 'draft') cur[p.status] += 1;
      schemeMap.set(key, cur);
    }
    const schemes = Array.from(schemeMap.entries())
      .map(([scheme, counts]) => ({ scheme, ...counts, total: counts.submitted + counts.ready + counts.draft }))
      .sort((a, b) => b.total - a.total || a.scheme.localeCompare(b.scheme));

    return {
      avgDispatch, avgAdmit, withinGolden, avgVerify, falseAlarms, reroutes, unitReassigns, hospitalChanges, refusals, openIncidents,
      byCategory, byStatus, schemes,
    };
  }, [incidents, reports, packets, audits, events, requests]);

  const doReset = () => {
    try {
      resetDemoData();
      toast('Demo data reset', 'success');
      setResetOpen(false);
      onReset();
    } catch (e: any) {
      toast(e?.message ?? 'Something went wrong', 'error');
    }
  };

  return (
    <div className="space-y-4">
      <SectionTitle
        title="Analytics"
        sub="Response performance, incident mix and citizen reports"
      />

      {/* ---------------------------------------------------------- metrics */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
        <Metric
          label="Avg dispatch time"
          value={stats.avgDispatch != null ? `${stats.avgDispatch.toFixed(1)} min` : '—'}
          sub="crash → unit dispatched"
        />
        <Metric
          label="Avg admission time"
          value={stats.avgAdmit != null ? `${stats.avgAdmit.toFixed(1)} min` : '—'}
          sub="crash → hospital admission"
        />
        <Metric
          label="Within Golden Hour"
          value={stats.withinGolden != null ? `${stats.withinGolden}%` : '—'}
          sub={`admitted ≤ ${ROUTING.goldenHourMin} min of crash`}
          tone={stats.withinGolden == null ? 'neutral' : stats.withinGolden >= 80 ? 'green' : stats.withinGolden >= 50 ? 'amber' : 'red'}
        />
        <Metric
          label="Avg verification"
          value={stats.avgVerify != null ? `${Math.round(stats.avgVerify)}s` : '—'}
          sub="bystander report → control decision"
        />
        <Metric
          label="False alarms"
          value={String(stats.falseAlarms)}
          sub="closed with no unit dispatched"
          tone={stats.falseAlarms > 0 ? 'amber' : 'neutral'}
        />
        <Metric
          label="Re-routes"
          value={String(stats.reroutes)}
          sub={`${stats.unitReassigns} unit reassign · ${stats.hospitalChanges} hospital change`}
          tone={stats.reroutes > 0 ? 'amber' : 'neutral'}
        />
        <Metric
          label="Hospital refusals"
          value={String(stats.refusals)}
          sub="requests answered cannot do"
          tone={stats.refusals > 0 ? 'red' : 'neutral'}
        />
        <Metric
          label="Open incidents"
          value={String(stats.openIncidents)}
          sub="not yet closed"
          tone={stats.openIncidents > 0 ? 'red' : 'neutral'}
        />
      </div>

      {/* ----------------------------------------------------------- charts */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="!p-4">
          <SectionTitle title="Reports by category" sub={`${reports.length} citizen reports`} />
          {stats.byCategory.length === 0 ? (
            <EmptyState icon={BarChart3} title="No reports yet" hint="Citizen reports will be charted here." />
          ) : (
            <div className="h-52 w-full">
              {mounted ? (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={stats.byCategory} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                    <XAxis
                      dataKey="name"
                      tick={{ fontSize: 10, fill: '#737373' }}
                      axisLine={false}
                      tickLine={false}
                      interval={0}
                    />
                    <YAxis
                      allowDecimals={false}
                      width={28}
                      tick={{ fontSize: 10, fill: '#a3a3a3' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip cursor={{ fill: 'rgba(0,0,0,0.04)' }} contentStyle={TOOLTIP_STYLE} />
                    <Bar dataKey="count" radius={[6, 6, 0, 0]} maxBarSize={44}>
                      {stats.byCategory.map(d => (
                        <Cell key={d.name} fill={d.color} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <Skeleton className="h-full w-full" />
              )}
            </div>
          )}
        </Card>

        <Card className="!p-4">
          <SectionTitle title="Incidents by status" sub={`${incidents.length} total incidents`} />
          <div className="h-52 w-full">
            {mounted ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={stats.byStatus} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                  <XAxis
                    dataKey="name"
                    tick={{ fontSize: 9.5, fill: '#737373' }}
                    axisLine={false}
                    tickLine={false}
                    interval={0}
                    angle={-24}
                    textAnchor="end"
                    height={48}
                  />
                  <YAxis
                    allowDecimals={false}
                    width={28}
                    tick={{ fontSize: 10, fill: '#a3a3a3' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip cursor={{ fill: 'rgba(0,0,0,0.04)' }} contentStyle={TOOLTIP_STYLE} />
                  <Bar dataKey="count" radius={[6, 6, 0, 0]} maxBarSize={44}>
                    {stats.byStatus.map(d => (
                      <Cell key={d.name} fill={d.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <Skeleton className="h-full w-full" />
            )}
          </div>
          <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1.5">
            {stats.byStatus.map(d => (
              <span key={d.name} className="inline-flex items-center gap-1.5 text-[10px] font-semibold text-neutral-500">
                <span className="h-2 w-2 rounded-full" style={{ background: d.color }} />
                {d.name}
                <span className="text-neutral-400">·</span>
                <span className={`tabular-nums ${d.count > 0 ? 'text-neutral-700' : 'text-neutral-300'}`}>{d.count}</span>
              </span>
            ))}
          </div>
        </Card>
      </div>

      {/* ---------------------------------------------------------- schemes */}
      <Card className="!p-4">
        <SectionTitle title="Packets by scheme" sub={`${packets.length} packets prepared`} />
        {stats.schemes.length === 0 ? (
          <p className="text-xs text-neutral-400">No scheme packets prepared yet.</p>
        ) : (
          <div className="grid gap-2.5 sm:grid-cols-2">
            {stats.schemes.map(s => (
              <div key={s.scheme} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-neutral-200 bg-neutral-50/60 px-3.5 py-2.5">
                <div className="min-w-0">
                  <div className="truncate text-sm font-bold text-neutral-900">{s.scheme}</div>
                  <div className="text-[11px] text-neutral-500">{s.total} packet{s.total === 1 ? '' : 's'}</div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge tone="green">Submitted {s.submitted}</Badge>
                  <Badge tone="blue">Ready {s.ready}</Badge>
                  <Badge tone="amber">Draft {s.draft}</Badge>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* ------------------------------------------------------------ reset */}
      <div className="flex flex-col gap-2.5 rounded-3xl border border-red-100 bg-red-50/50 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <div className="text-sm font-bold text-neutral-900">Reset demo data</div>
          <p className="mt-0.5 text-xs text-neutral-500">
            Restores every collection to its seeded state and clears sessions in this browser.
          </p>
        </div>
        <Btn variant="danger" icon={RefreshCw} onClick={() => setResetOpen(true)} className="shrink-0">
          Reset demo data
        </Btn>
      </div>

      <Modal
        open={resetOpen}
        onClose={() => setResetOpen(false)}
        title="Reset demo data?"
        size="sm"
        footer={
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Btn variant="outline" onClick={() => setResetOpen(false)}>Cancel</Btn>
            <Btn variant="primary" icon={RefreshCw} onClick={doReset}>Reset demo data</Btn>
          </div>
        }
      >
        <div className="flex items-start gap-2.5 rounded-2xl border border-red-200 bg-red-50 px-3.5 py-3">
          <AlertTriangle size={16} className="mt-0.5 shrink-0 text-red-600" />
          <p className="text-xs font-medium leading-relaxed text-red-800">
            This wipes all demo data in this browser and restores seeds.
          </p>
        </div>
      </Modal>
    </div>
  );
}

export default memo(AnalyticsTab);
