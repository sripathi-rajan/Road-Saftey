'use client';
import { useMemo, useState } from 'react';
import {
  Badge, Btn, Card, Chip, EmptyState, SectionTitle, toast, rpc, useDb,
  type CitizenReport,
} from '@setu/shared';
import { Check, ClipboardList, Clock, Eye, Flag, MapPin, RefreshCw } from 'lucide-react';
import type { HazardZoneType } from '@setu/shared';
import { ts, timeAgo, REPORT_STATUS_LABEL, REPORT_STATUS_TONE, reportCatTone } from './utils';

const CAT_TO_ZONE: Record<string, HazardZoneType> = {
  Accident: 'accident_blockage',
  Pothole: 'road_work',
  'Road hazard': 'other',
  'Signal fault': 'other',
  Other: 'other',
};

type FilterId = 'all' | CitizenReport['status'];

const FILTERS: { id: FilterId; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'new', label: 'New' },
  { id: 'reviewed', label: 'Reviewed' },
  { id: 'resolved', label: 'Resolved' },
];

const TILE_STYLE: Record<CitizenReport['status'], { accent: string; bar: string }> = {
  new: { accent: 'text-amber-600', bar: 'bg-amber-500' },
  reviewed: { accent: 'text-sky-600', bar: 'bg-sky-500' },
  resolved: { accent: 'text-emerald-600', bar: 'bg-emerald-500' },
};

export default function ReportsTab({ now }: { now: number }) {
  const [reports] = useDb<CitizenReport[]>('reports');
  const [filter, setFilter] = useState<FilterId>('all');

  const sorted = useMemo(
    () => [...reports].sort((a, b) => ts(b.created_at) - ts(a.created_at)),
    [reports],
  );

  const counts = useMemo(() => ({
    all: reports.length,
    new: reports.filter(r => r.status === 'new').length,
    reviewed: reports.filter(r => r.status === 'reviewed').length,
    resolved: reports.filter(r => r.status === 'resolved').length,
  }), [reports]);

  const visible = useMemo(
    () => (filter === 'all' ? sorted : sorted.filter(r => r.status === filter)),
    [sorted, filter],
  );

  const promote = (r: CitizenReport) => {
    if (r.lat == null || r.lng == null) { toast('Report has no location', 'error'); return; }
    try {
      rpc.createHazardZone({
        type: CAT_TO_ZONE[r.category] ?? 'other',
        lat: r.lat, lng: r.lng, radius_m: 120, severity: 'advisory',
        note: `${r.category}${r.description ? ` — ${r.description.slice(0, 80)}` : ''}`,
        duration_min: 120, source: 'citizen', status: 'active',
        promoted_from: r.id, actor: 'control-ops',
      });
      toast('Promoted to hazard zone — routing updated', 'success');
    } catch (e: any) {
      toast(e?.message ?? 'Something went wrong', 'error');
    }
  };

  const setStatus = (id: string, status: CitizenReport['status']) => {
    try {
      rpc.setReportStatus({ report_id: id, status });
      toast(
        status === 'reviewed' ? 'Report marked as reviewed' : status === 'resolved' ? 'Report resolved' : 'Report reopened',
        'success',
      );
    } catch (e: any) {
      toast(e?.message ?? 'Something went wrong', 'error');
    }
  };

  const tiles: { id: CitizenReport['status']; label: string; hint: string }[] = [
    { id: 'new', label: 'New', hint: 'awaiting triage' },
    { id: 'reviewed', label: 'Reviewed', hint: 'in progress' },
    { id: 'resolved', label: 'Resolved', hint: 'closed out' },
  ];

  return (
    <div className="space-y-4">
      <SectionTitle
        title="Citizen reports"
        sub="Potholes, road hazards and signal faults submitted by citizens"
      />

      {/* ------------------------------------------------------------ counts */}
      <div className="grid grid-cols-3 gap-3">
        {tiles.map(t => {
          const st = TILE_STYLE[t.id];
          const value = counts[t.id];
          const active = filter === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setFilter(active ? 'all' : t.id)}
              aria-pressed={active}
              className={`relative overflow-hidden rounded-2xl border bg-white p-3.5 text-left shadow-card transition sm:p-4 ${
                active ? 'border-neutral-900 ring-1 ring-neutral-900' : 'border-neutral-200 hover:border-neutral-300'
              }`}
            >
              <span className={`absolute inset-x-0 top-0 h-1 ${st.bar}`} />
              <div className={`text-2xl font-extrabold leading-none tabular-nums ${value > 0 ? st.accent : 'text-neutral-300'}`}>
                {value}
              </div>
              <div className="mt-1.5 text-xs font-bold text-neutral-900">{t.label}</div>
              <div className="hidden text-[11px] text-neutral-400 sm:block">{t.hint}</div>
            </button>
          );
        })}
      </div>

      {/* ----------------------------------------------------------- filters */}
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 no-scrollbar">
        {FILTERS.map(f => (
          <Chip
            key={f.id}
            label={`${f.label} · ${counts[f.id]}`}
            active={filter === f.id}
            onClick={() => setFilter(f.id)}
          />
        ))}
      </div>

      {/* -------------------------------------------------------------- list */}
      {visible.length === 0 ? (
        <Card>
          <EmptyState
            icon={ClipboardList}
            title={filter === 'all' ? 'No citizen reports yet' : `No ${filter} reports`}
            hint={filter === 'all' ? 'Reports submitted from the citizen app will show up here.' : 'Try another filter to see more reports.'}
          />
        </Card>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {visible.map(r => {
            const created = ts(r.created_at);
            const hasCoords = r.lat != null && r.lng != null;
            return (
              <Card key={r.id} className="flex flex-col gap-3 !p-4">
                <div className="flex items-start gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge tone={reportCatTone(r.category)}>{r.category}</Badge>
                      <Badge tone={REPORT_STATUS_TONE[r.status]} dot>{REPORT_STATUS_LABEL[r.status]}</Badge>
                    </div>
                    <p className="mt-2 text-sm font-medium leading-snug text-neutral-800">
                      {r.description?.trim() ? r.description.trim() : <span className="italic text-neutral-400">No description provided.</span>}
                    </p>
                    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-neutral-500">
                      <span className="inline-flex items-center gap-1">
                        <Clock size={12} /> {timeAgo(created, now)}
                      </span>
                      <span className="inline-flex items-center gap-1 font-mono">
                        <MapPin size={12} />
                        {hasCoords ? `${r.lat!.toFixed(4)}, ${r.lng!.toFixed(4)}` : 'No location'}
                      </span>
                    </div>
                  </div>
                  {r.photo_url && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={r.photo_url}
                      alt={`Photo attached to ${r.category} report`}
                      className="h-20 w-20 shrink-0 rounded-xl object-cover"
                      loading="lazy"
                    />
                  )}
                </div>

                <div className="mt-auto flex flex-wrap items-center gap-2 border-t border-neutral-100 pt-3">
                  {hasCoords && r.status !== 'resolved' && (
                    <Btn variant="ghost" icon={Flag} className="!min-h-[40px] !px-4 !text-xs" onClick={() => promote(r)}>
                      Promote to zone
                    </Btn>
                  )}
                  {r.status === 'new' && (
                    <>
                      <Btn variant="outline" icon={Eye} className="!min-h-[40px] !px-4 !text-xs" onClick={() => setStatus(r.id, 'reviewed')}>
                        Mark reviewed
                      </Btn>
                      <Btn variant="dark" icon={Check} className="!min-h-[40px] !px-4 !text-xs" onClick={() => setStatus(r.id, 'resolved')}>
                        Resolve
                      </Btn>
                    </>
                  )}
                  {r.status === 'reviewed' && (
                    <>
                      <Btn variant="dark" icon={Check} className="!min-h-[40px] !px-4 !text-xs" onClick={() => setStatus(r.id, 'resolved')}>
                        Resolve
                      </Btn>
                      <Btn variant="ghost" icon={RefreshCw} className="!min-h-[40px] !px-4 !text-xs" onClick={() => setStatus(r.id, 'new')}>
                        Reopen
                      </Btn>
                    </>
                  )}
                  {r.status === 'resolved' && (
                    <Btn variant="ghost" icon={RefreshCw} className="!min-h-[40px] !px-4 !text-xs" onClick={() => setStatus(r.id, 'new')}>
                      Reopen
                    </Btn>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
