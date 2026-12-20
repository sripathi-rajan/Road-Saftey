'use client';
import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import {
  Badge, Btn, Card, Chip, EmptyState, SectionTitle, TextArea, toast, queueAction, rpc, useDb,
  type CitizenProfile, type CitizenReport, type DemoAccount,
} from '@setu/shared';
import { Camera, ClipboardList, MapPin, Send, X } from 'lucide-react';
import BystanderReport from './BystanderReport';
import { getPosition, timeAgo } from './helpers';

const CATEGORIES = ['Accident', 'Pothole', 'Road hazard', 'Signal fault', 'Other'];
const MAX_PHOTO_WIDTH = 640;

const REPORT_TONE: Record<string, 'blue' | 'amber' | 'green'> = {
  new: 'blue',
  reviewed: 'amber',
  resolved: 'green',
};
const REPORT_LABEL: Record<string, string> = {
  new: 'New',
  reviewed: 'Reviewed',
  resolved: 'Resolved',
};

export default function ReportTab({ account, profile }: { account: DemoAccount; profile: CitizenProfile }) {
  const [reports] = useDb<CitizenReport[]>('reports');
  const [category, setCategory] = useState('Accident');
  const [description, setDescription] = useState('');
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [locating, setLocating] = useState(false);
  const [photo, setPhoto] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const mine = (Array.isArray(reports) ? reports : [])
    .filter(r => r && r.user_id === account.id)
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

  /* ------------------------------------------------------------- location */
  const locate = () => {
    if (locating) return;
    setLocating(true);
    getPosition()
      .then(p => {
        if (mountedRef.current) setCoords({ lat: p.lat, lng: p.lng });
      })
      .catch(() => {})
      .finally(() => {
        if (mountedRef.current) setLocating(false);
      });
  };

  /* ---------------------------------------------------------------- photo */
  const onFile = (e: ChangeEvent<HTMLInputElement>) => {
    const input = e.target;
    const file = input.files && input.files[0];
    input.value = '';
    if (!file) return;
    try {
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const dataUrl = String(reader.result ?? '');
          if (!dataUrl) return;
          const img = new Image();
          img.onload = () => {
            try {
              const scale = Math.min(1, MAX_PHOTO_WIDTH / (img.naturalWidth || img.width || MAX_PHOTO_WIDTH));
              const w = Math.max(1, Math.round((img.naturalWidth || img.width) * scale));
              const h = Math.max(1, Math.round((img.naturalHeight || img.height) * scale));
              const canvas = document.createElement('canvas');
              canvas.width = w;
              canvas.height = h;
              const ctx = canvas.getContext('2d');
              if (!ctx) {
                setPhoto(dataUrl);
                return;
              }
              ctx.drawImage(img, 0, 0, w, h);
              setPhoto(canvas.toDataURL('image/jpeg', 0.55));
            } catch {
              /* ignore: keep no photo */
            }
          };
          img.onerror = () => {};
          img.src = dataUrl;
        } catch {
          /* ignore */
        }
      };
      reader.onerror = () => {};
      reader.readAsDataURL(file);
    } catch {
      /* ignore */
    }
  };

  /* --------------------------------------------------------------- submit */
  const submit = () => {
    if (submitting) return;
    setSubmitting(true);
    (async () => {
      try {
        let lat: number | null = coords ? coords.lat : null;
        let lng: number | null = coords ? coords.lng : null;
        if (lat == null || lng == null) {
          const p = await getPosition();
          lat = p.lat;
          lng = p.lng;
        }
        const trimmed = description.trim();
        const payload = {
          user_id: account.id,
          category,
          description: trimmed ? trimmed : undefined,
          lat,
          lng,
          photo_url: photo,
        };
        if (typeof navigator !== 'undefined' && navigator.onLine === false) {
          queueAction('create_report', payload);
          toast('Offline — report queued, will send when online', 'warning');
        } else {
          rpc.createReport(payload as any);
          toast('Report submitted', 'success');
        }
        setCategory('Accident');
        setDescription('');
        setCoords(null);
        setPhoto(null);
      } catch (e: any) {
        toast(e?.message ?? 'Something went wrong', 'error');
      } finally {
        if (mountedRef.current) setSubmitting(false);
      }
    })();
  };

  return (
    <div className="space-y-5">
      {/* C3: emergency accident report (verified by control before dispatch) */}
      <BystanderReport account={account} profile={profile} />

      {/* Non-emergency road issue → feeds hazard zones after control review */}
      <Card className="space-y-4">
        <SectionTitle title="Report a road issue" sub="Pothole, hazard, signal fault — non-emergency" />

        <div className="flex flex-wrap gap-2" role="group" aria-label="Category">
          {CATEGORIES.map(c => (
            <Chip key={c} label={c} active={category === c} onClick={() => setCategory(c)} />
          ))}
        </div>

        <TextArea
          label="Description"
          value={description}
          onChange={setDescription}
          maxLength={300}
          rows={3}
          placeholder="What's wrong and where?"
          hint={`${description.length}/300`}
        />

        <div className="space-y-1.5">
          <Btn variant="outline" icon={MapPin} className="w-full" disabled={locating} onClick={locate}>
            {locating ? 'Locating…' : 'Use my location'}
          </Btn>
          <p className="flex items-center gap-1.5 px-1 text-xs font-medium text-neutral-500">
            <MapPin size={13} className="shrink-0 text-neutral-400" />
            {coords ? (
              <span className="font-mono tabular-nums">
                {coords.lat.toFixed(4)}, {coords.lng.toFixed(4)}
              </span>
            ) : (
              <span>Using GPS on submit</span>
            )}
          </p>
        </div>

        {photo ? (
          <div className="relative overflow-hidden rounded-2xl border border-neutral-200">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={photo} alt="Report attachment preview" className="h-40 w-full object-cover" />
            <button
              type="button"
              onClick={() => setPhoto(null)}
              aria-label="Remove photo"
              className="absolute right-2 top-2 flex h-9 w-9 items-center justify-center rounded-full bg-neutral-900/70 text-white backdrop-blur transition hover:bg-neutral-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
            >
              <X size={16} />
            </button>
          </div>
        ) : (
          <>
            <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={onFile} />
            <Btn variant="outline" icon={Camera} className="w-full" onClick={() => fileRef.current?.click()}>
              Add photo
            </Btn>
          </>
        )}

        <Btn className="w-full" icon={Send} disabled={submitting || !category} onClick={submit}>
          {submitting ? 'Submitting…' : 'Submit report'}
        </Btn>
      </Card>

      <section>
        <SectionTitle title="My road issues" sub={mine.length ? `${mine.length} submitted` : undefined} />
        {mine.length === 0 ? (
          <EmptyState icon={ClipboardList} title="No road issues yet" hint="Road issue reports you submit appear here." />
        ) : (
          <ul className="space-y-2.5">
            {mine.map(r => (
              <li key={r.id}>
                <Card className="!p-3.5">
                  <div className="flex items-start gap-3">
                    {r.photo_url && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={r.photo_url} alt="" className="h-16 w-16 shrink-0 rounded-xl object-cover" />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-sm font-bold text-neutral-900">{r.category}</span>
                        <Badge tone={REPORT_TONE[r.status] ?? 'blue'}>{REPORT_LABEL[r.status] ?? r.status}</Badge>
                      </div>
                      {r.description && (
                        <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-neutral-600">{r.description}</p>
                      )}
                      <p className="mt-1.5 text-[11px] font-medium text-neutral-400">{timeAgo(r.created_at)}</p>
                    </div>
                  </div>
                </Card>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
