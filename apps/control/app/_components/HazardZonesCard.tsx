'use client';
import { useMemo, useState } from 'react';
import {
  Badge, Btn, Card, Chip, Field, SectionTitle, Stepper, toast, rpc, useDb,
  type HazardSeverity, type HazardZone, type HazardZoneType,
} from '@setu/shared';
import { Check, Flag, Map as MapIcon, MapPin, Pencil, Plus, Timer, Trash2, X } from 'lucide-react';
import { ts } from './utils';

const TYPES: { id: HazardZoneType; label: string }[] = [
  { id: 'festival', label: 'Festival' },
  { id: 'procession', label: 'Procession' },
  { id: 'heavy_traffic', label: 'Heavy traffic' },
  { id: 'road_work', label: 'Road work' },
  { id: 'closure', label: 'Closure' },
  { id: 'accident_blockage', label: 'Accident' },
  { id: 'other', label: 'Other' },
];
const SEVERITIES: { id: HazardSeverity; label: string; cls: string }[] = [
  { id: 'advisory', label: 'Advisory +3 min', cls: 'border-sky-300 bg-sky-50 text-sky-800' },
  { id: 'slow', label: 'Slow +8 min', cls: 'border-amber-300 bg-amber-50 text-amber-800' },
  { id: 'blocked', label: 'Blocked', cls: 'border-red-300 bg-red-50 text-red-800' },
];
const DURATIONS = [60, 120, 360, 720];

const SEV_BADGE: Record<HazardSeverity, 'blue' | 'amber' | 'red'> = { advisory: 'blue', slow: 'amber', blocked: 'red' };
const STATUS_BADGE: Record<HazardZone['status'], 'green' | 'amber' | 'neutral' | 'red'> = {
  active: 'green', pending: 'amber', expired: 'neutral', rejected: 'red',
};

export default function HazardZonesCard({ now, pickMode, onPickModeChange, picked, onPickedChange }: {
  now: number;
  pickMode: boolean;
  onPickModeChange: (v: boolean) => void;
  picked: { lat: number; lng: number } | null;
  onPickedChange: (v: { lat: number; lng: number } | null) => void;
}) {
  const [zones] = useDb<HazardZone[]>('zones');
  const [formOpen, setFormOpen] = useState(false);
  const [type, setType] = useState<HazardZoneType>('road_work');
  const [severity, setSeverity] = useState<HazardSeverity>('advisory');
  const [radius, setRadius] = useState(150);
  const [note, setNote] = useState('');
  const [duration, setDuration] = useState(120);
  const [editId, setEditId] = useState<string | null>(null);
  const [editNote, setEditNote] = useState('');
  const [editSev, setEditSev] = useState<HazardSeverity>('advisory');
  const [editDur, setEditDur] = useState(120);

  const live = useMemo(
    () => zones.filter(z => z.status === 'active' || z.status === 'pending')
      .sort((a, b) => (a.status === 'pending' ? -1 : 1) - (b.status === 'pending' ? -1 : 1) || ts(a.created_at) - ts(b.created_at)),
    [zones],
  );

  const toggleForm = () => {
    setFormOpen(v => !v);
    if (formOpen && pickMode) onPickModeChange(false);
  };

  const create = () => {
    if (!picked) { toast('Pick a point on the map first', 'warning'); return; }
    try {
      rpc.createHazardZone({
        type, lat: picked.lat, lng: picked.lng, radius_m: radius,
        severity, note: note.trim() || undefined, duration_min: duration,
      });
      toast('Hazard zone created — routing updated', 'success');
      onPickedChange(null); onPickModeChange(false);
      setNote(''); setType('road_work'); setSeverity('advisory'); setRadius(150); setDuration(120);
      setFormOpen(false);
    } catch (e: any) {
      toast(e?.message ?? 'Something went wrong', 'error');
    }
  };

  const act = (fn: () => void, ok: string) => {
    try { fn(); toast(ok, 'success'); } catch (e: any) { toast(e?.message ?? 'Something went wrong', 'error'); }
  };

  const startEdit = (z: HazardZone) => {
    setEditId(z.id); setEditNote(z.note); setEditSev(z.severity);
    setEditDur(Math.max(5, Math.round((ts(z.ends_at) - now) / 60000)));
  };
  const saveEdit = (z: HazardZone) => {
    act(() => rpc.updateHazardZone({
      zone_id: z.id,
      patch: { note: editNote.trim() || z.note, severity: editSev, ends_at: new Date(now + editDur * 60000).toISOString() },
    }), 'Zone updated — routing re-planned');
    setEditId(null);
  };

  return (
    <Card className="!p-4">
      <SectionTitle
        title="Hazard zones"
        sub={live.length ? `${live.length} live · shaded rings on the map` : 'None live right now'}
        action={
          <Btn variant={formOpen ? 'ghost' : 'outline'} icon={formOpen ? X : Plus} onClick={toggleForm} className="!min-h-[34px] !px-3 !text-xs">
            {formOpen ? 'Hide form' : 'New zone'}
          </Btn>
        }
      />

      {live.length ? (
        <div className="space-y-2">
          {live.map(z => {
            const mins = Math.max(1, Math.ceil((ts(z.ends_at) - now) / 60000));
            const typeLabel = TYPES.find(t => t.id === z.type)?.label ?? z.type;
            const editing = editId === z.id;
            return (
              <div key={z.id} className={`rounded-2xl border px-3 py-2.5 ${z.status === 'pending' ? 'border-amber-300 bg-amber-50/60' : 'border-neutral-200 bg-neutral-50/60'}`}>
                <div className="flex items-center gap-2.5">
                  <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 ${SEV_BADGE[z.severity] === 'red' ? 'border-red-500 bg-red-500/10 text-red-600' : SEV_BADGE[z.severity] === 'amber' ? 'border-amber-500 bg-amber-500/10 text-amber-600' : 'border-sky-500 bg-sky-500/10 text-sky-600'}`}>
                    <Flag size={13} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="truncate text-xs font-bold text-neutral-900">{typeLabel}</span>
                      <Badge tone={SEV_BADGE[z.severity]}>{z.severity}</Badge>
                      <Badge tone={STATUS_BADGE[z.status]}>{z.status === 'pending' ? 'Pending approval' : 'Active'}</Badge>
                      {z.source === 'driver' && <Badge tone="neutral">driver</Badge>}
                      {z.source === 'citizen' && <Badge tone="neutral">citizen</Badge>}
                    </div>
                    <div className="mt-0.5 text-[11px] text-neutral-500">
                      {z.note} · {z.radius_m} m · {mins >= 60 ? `${Math.floor(mins / 60)}h ${mins % 60}m` : `${mins} min`} left
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    {z.status === 'pending' && (
                      <>
                        <button type="button" aria-label="Approve zone" onClick={() => act(() => rpc.setHazardZoneStatus({ zone_id: z.id, status: 'active' }), 'Zone approved — now affects routing')}
                          className="flex h-8 w-8 items-center justify-center rounded-full text-emerald-600 transition hover:bg-emerald-50">
                          <Check size={15} />
                        </button>
                        <button type="button" aria-label="Reject zone" onClick={() => act(() => rpc.setHazardZoneStatus({ zone_id: z.id, status: 'rejected' }), 'Zone rejected')}
                          className="flex h-8 w-8 items-center justify-center rounded-full text-neutral-400 transition hover:bg-neutral-100 hover:text-red-600">
                          <X size={15} />
                        </button>
                      </>
                    )}
                    {z.status === 'active' && (
                      <>
                        <button type="button" aria-label="Edit zone" onClick={() => editing ? setEditId(null) : startEdit(z)}
                          className={`flex h-8 w-8 items-center justify-center rounded-full transition ${editing ? 'bg-neutral-900 text-white' : 'text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700'}`}>
                          <Pencil size={14} />
                        </button>
                        <button type="button" aria-label="Expire zone" onClick={() => act(() => rpc.setHazardZoneStatus({ zone_id: z.id, status: 'expired' }), 'Zone expired — routing updated')}
                          className="flex h-8 w-8 items-center justify-center rounded-full text-neutral-400 transition hover:bg-neutral-100 hover:text-amber-600">
                          <Timer size={15} />
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {editing && (
                  <div className="mt-2.5 space-y-2.5 rounded-xl border border-neutral-200 bg-white p-3">
                    <Field label="Note" value={editNote} onChange={setEditNote} maxLength={200} />
                    <div className="flex flex-wrap gap-1.5">
                      {SEVERITIES.map(s => (
                        <Chip key={s.id} label={s.label} active={editSev === s.id} onClick={() => setEditSev(s.id)} />
                      ))}
                    </div>
                    <Stepper label="Extend by" value={editDur} onChange={setEditDur} min={15} max={720} step={15} unit=" min" />
                    <Btn variant="dark" className="w-full !min-h-[40px] !text-xs" onClick={() => saveEdit(z)}>Save changes</Btn>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="flex items-center gap-2.5 rounded-2xl border border-dashed border-neutral-200 px-3 py-3 text-xs text-neutral-400">
          <MapIcon size={15} className="shrink-0" />
          <span>No live zones. Create one to warn units; blocked zones reject that route.</span>
        </div>
      )}

      {formOpen && (
        <div className="mt-3 space-y-3 rounded-2xl border border-neutral-200 bg-neutral-50/70 p-3">
          <div className="text-xs font-bold text-neutral-800">New hazard zone</div>

          <div className="flex flex-wrap gap-1.5">
            {TYPES.map(t => (
              <Chip key={t.id} label={t.label} active={type === t.id} onClick={() => setType(t.id)} />
            ))}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {SEVERITIES.map(s => (
              <Chip key={s.id} label={s.label} active={severity === s.id} onClick={() => setSeverity(s.id)} />
            ))}
          </div>

          <div className="space-y-2">
            <Btn variant={pickMode ? 'dark' : 'outline'} icon={MapPin} onClick={() => onPickModeChange(!pickMode)} className="w-full !min-h-[40px] !px-3 !text-xs">
              {pickMode ? 'Picking — tap the map' : 'Pick centre on map'}
            </Btn>
            <div className={`flex items-center gap-2 rounded-xl px-3 py-2 text-[11px] ${picked ? 'bg-white font-mono font-semibold text-neutral-800 ring-1 ring-neutral-200' : 'bg-neutral-100 text-neutral-500'}`}>
              <MapPin size={13} className={picked ? 'shrink-0 text-emerald-600' : 'shrink-0 text-neutral-400'} />
              <span>{picked ? `${picked.lat.toFixed(5)}, ${picked.lng.toFixed(5)}` : 'Tap the map to pick the centre'}</span>
            </div>
          </div>

          <Stepper label="Radius" value={radius} onChange={setRadius} min={30} max={2000} step={30} unit=" m" />
          <Field label="Note" value={note} onChange={setNote} placeholder="e.g. Temple festival procession" maxLength={200} />
          <div>
            <span className="text-xs font-semibold text-neutral-600">Duration</span>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {DURATIONS.map(d => (
                <Chip key={d} label={d >= 60 ? `${d / 60} h` : `${d} min`} active={duration === d} onClick={() => setDuration(d)} />
              ))}
            </div>
          </div>

          <Btn variant="dark" icon={Plus} onClick={create} disabled={!picked} className="w-full !min-h-[44px] !text-sm">
            Create zone
          </Btn>
        </div>
      )}
    </Card>
  );
}
