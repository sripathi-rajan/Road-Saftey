'use client';
import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import {
  Badge, Btn, Card, Field, SectionTitle, TextArea, toast, rpc, useDb,
  type CitizenProfile, type DemoAccount, type Incident,
} from '@setu/shared';
import { Camera, CheckCircle2, MapPin, Send, ShieldCheck, X } from 'lucide-react';
import { Call112Button } from './Call112';
import { FALLBACK_LAT, FALLBACK_LNG, getPosition, randomId, timeAgo } from './helpers';

const MAX_PHOTO_WIDTH = 640;
const DEMO_OTP = '123456';

const STATUS_STEPS = ['Verifying', 'Confirmed', 'On the way', 'Good Samaritan'];

function stepIndex(inc: Incident): number {
  if (inc.status === 'Pending verification') return 0;
  if (inc.status === 'Rejected') return -1;
  if (inc.status === 'Reported') return 1;
  if (inc.status === 'Dispatched') return 2;
  return 3; // On Scene / En Route / Admitted / Closed → receipt
}

function statusLabel(inc: Incident): string {
  switch (stepIndex(inc)) {
    case -1: return 'Could not be verified';
    case 0: return 'Verifying your report…';
    case 1: return 'Confirmed — finding an ambulance';
    case 2: return 'Ambulance dispatched — on the way';
    default: return 'Crew on scene — thank you, Good Samaritan';
  }
}

/** C3: bystander accident report — photo required, pending control verification before dispatch. */
export default function BystanderReport({ account, profile }: { account: DemoAccount; profile: CitizenProfile }) {
  const [incidents] = useDb<Incident[]>('incidents');
  const [photo, setPhoto] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [locating, setLocating] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [sentId, setSentId] = useState<string | null>(null);

  // Reporter phone: prefilled from profile; a different/guest number needs mock OTP.
  const profilePhone = (profile.phone ?? '').trim() || (profile.relatives.find(r => r.phone)?.phone ?? '').trim();
  const [phone, setPhone] = useState(profilePhone);
  const [phoneEdited, setPhoneEdited] = useState(false);
  const [otpSent, setOtpSent] = useState(false);
  const [otp, setOtp] = useState('');
  const [otpOk, setOtpOk] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  const isGuestPhone = phoneEdited || !profilePhone;
  const phoneVerified = !!phone.trim() && (!isGuestPhone || otpOk);

  /* ------------------------------------------------------------- reports */
  const myKey = `user:${account.id}`;
  const myReports = (Array.isArray(incidents) ? incidents : [])
    .filter(i => i && i.source === 'bystander_report' && (
      i.reporter_key === myKey || i.user_id === account.id || (phone.trim() && i.reporter_key === `guest:${phone.trim()}`)
    ))
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    .slice(0, 5);

  /* --------------------------------------------------------------- photo */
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
              if (!ctx) { setPhoto(dataUrl); return; }
              ctx.drawImage(img, 0, 0, w, h);
              setPhoto(canvas.toDataURL('image/jpeg', 0.55));
            } catch { /* keep no photo */ }
          };
          img.src = dataUrl;
        } catch { /* ignore */ }
      };
      reader.readAsDataURL(file);
    } catch { /* ignore */ }
  };

  /* -------------------------------------------------------------- locate */
  const locate = () => {
    if (locating) return;
    setLocating(true);
    getPosition()
      .then(p => { if (mountedRef.current) setCoords({ lat: p.lat, lng: p.lng }); })
      .catch(() => {})
      .finally(() => { if (mountedRef.current) setLocating(false); });
  };

  /* ----------------------------------------------------------------- OTP */
  const sendOtp = () => {
    if (!phone.trim()) { toast('Enter a phone number first', 'error'); return; }
    setOtpSent(true);
    setOtpOk(false);
    setOtp('');
    toast(`Demo OTP sent to ${phone.trim()} — code ${DEMO_OTP}`, 'info');
  };
  const verifyOtp = () => {
    if (otp.trim() === DEMO_OTP) {
      setOtpOk(true);
      toast('Phone verified', 'success');
    } else {
      toast('Incorrect OTP — demo code is 123456', 'error');
    }
  };

  /* -------------------------------------------------------------- submit */
  const submit = () => {
    if (submitting) return;
    if (!photo) { toast('A photo of the accident is required', 'error'); return; }
    if (!phoneVerified) { toast(isGuestPhone && !otpOk ? 'Verify the phone number with the demo OTP' : 'Enter a phone number', 'error'); return; }
    setSubmitting(true);
    (async () => {
      try {
        let pos = coords;
        if (!pos) pos = await getPosition();
        const guest = isGuestPhone;
        const inc = rpc.createIncident({
          client_id: `byst-${randomId()}`,
          user_id: guest ? null : account.id,
          lat: pos.lat, lng: pos.lng,
          source: 'bystander_report',
          severity: 'moderate',
          reporter_name: profile.full_name.trim() || null,
          reporter_phone: phone.trim(),
          reporter_key: guest ? `guest:${phone.trim()}` : myKey,
          report_note: note.trim() || null,
          photo_url: photo,
          patient_snapshot: {},
        });
        setSentId(inc.id);
        toast('Report sent — control is verifying it now', 'success');
        setPhoto(null);
        setNote('');
        setCoords(null);
      } catch (e: any) {
        toast(e?.message ?? 'Something went wrong', 'error');
      } finally {
        if (mountedRef.current) setSubmitting(false);
      }
    })();
  };

  return (
    <div className="space-y-4">
      <Card className="space-y-4 !border-red-200">
        <SectionTitle
          title="Report an accident"
          sub="Photo required — control verifies before an ambulance is dispatched"
          action={<Badge tone="red" dot>Emergency</Badge>}
        />

        {photo ? (
          <div className="relative overflow-hidden rounded-2xl border border-neutral-200">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={photo} alt="Accident photo" className="h-44 w-full object-cover" />
            <button
              type="button"
              onClick={() => setPhoto(null)}
              aria-label="Remove photo"
              className="absolute right-2 top-2 flex h-9 w-9 items-center justify-center rounded-full bg-neutral-900/70 text-white backdrop-blur transition hover:bg-neutral-900"
            >
              <X size={16} />
            </button>
          </div>
        ) : (
          <>
            <input ref={fileRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={onFile} />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="flex min-h-[120px] w-full flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-red-300 bg-red-50/60 text-red-700 transition hover:bg-red-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500"
            >
              <Camera size={26} />
              <span className="text-sm font-bold">Take / attach accident photo *</span>
              <span className="text-[11px] font-medium text-red-500">Required for verification</span>
            </button>
          </>
        )}

        <div className="space-y-1.5">
          <Btn variant="outline" icon={MapPin} className="w-full" disabled={locating} onClick={locate}>
            {locating ? 'Locating…' : 'Use accident location (GPS)'}
          </Btn>
          <p className="px-1 text-xs font-medium text-neutral-500">
            {coords ? (
              <span className="font-mono tabular-nums">{coords.lat.toFixed(4)}, {coords.lng.toFixed(4)}</span>
            ) : (
              <span>GPS is captured automatically on submit</span>
            )}
          </p>
        </div>

        <TextArea
          label="Note (optional)"
          value={note}
          onChange={setNote}
          maxLength={300}
          rows={2}
          placeholder="Vehicles involved, injuries you can see…"
        />

        <div className="space-y-2 rounded-2xl border border-neutral-200 p-3">
          <Field
            label="Reporter phone"
            value={phone}
            onChange={v => { setPhone(v); setPhoneEdited(true); setOtpOk(false); setOtpSent(false); }}
            placeholder="+91 …"
            inputMode="tel"
          />
          {isGuestPhone && phone.trim() && !otpOk && (
            <div className="space-y-2">
              {!otpSent ? (
                <Btn variant="outline" className="!min-h-[40px] !px-4 !text-xs" onClick={sendOtp}>Send demo OTP</Btn>
              ) : (
                <div className="flex items-end gap-2">
                  <div className="flex-1">
                    <Field label="OTP (demo: 123456)" value={otp} onChange={setOtp} placeholder="6-digit code" inputMode="numeric" />
                  </div>
                  <Btn variant="dark" className="!min-h-[40px] shrink-0 !px-4 !text-xs" onClick={verifyOtp}>Verify</Btn>
                </div>
              )}
            </div>
          )}
          {phoneVerified && (
            <p className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700">
              <ShieldCheck size={13} /> {isGuestPhone ? 'Guest number verified' : 'Using your profile number'}
            </p>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2">
          <Call112Button className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-2xl border border-red-300 bg-white px-4 text-sm font-bold text-red-700 transition hover:bg-red-50" />
          <Btn icon={Send} disabled={submitting} onClick={submit}>
            {submitting ? 'Sending…' : 'Report accident'}
          </Btn>
        </div>
        {sentId && (
          <p className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700">
            <CheckCircle2 size={13} /> Report {sentId} received — track it below.
          </p>
        )}
      </Card>

      {myReports.length > 0 && (
        <section>
          <SectionTitle title="My accident reports" sub="Live status from control" />
          <ul className="space-y-2.5">
            {myReports.map(inc => {
              const step = stepIndex(inc);
              return (
                <li key={inc.id}>
                  <Card className="!p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-bold text-neutral-900">
                        {inc.report_note?.trim() || 'Accident report'}
                      </span>
                      <Badge tone={step === -1 ? 'neutral' : step >= 3 ? 'green' : step >= 2 ? 'blue' : 'amber'} dot>
                        {inc.status}
                      </Badge>
                    </div>
                    <p className="mt-1 text-xs font-semibold text-neutral-600">{statusLabel(inc)}</p>
                    {/* progress */}
                    {step >= 0 && (
                      <div className="mt-2.5 flex items-center gap-1">
                        {STATUS_STEPS.map((s, i) => (
                          <div key={s} className="flex flex-1 flex-col items-center gap-1">
                            <span className={`h-1.5 w-full rounded-full ${i <= step ? 'bg-red-500' : 'bg-neutral-200'}`} />
                            <span className={`text-[9px] font-bold ${i <= step ? 'text-neutral-700' : 'text-neutral-400'}`}>{s}</span>
                          </div>
                        ))}
                      </div>
                    )}
                    <p className="mt-1.5 text-[11px] font-medium text-neutral-400">
                      {inc.id} · {timeAgo(inc.created_at)}
                    </p>
                  </Card>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
