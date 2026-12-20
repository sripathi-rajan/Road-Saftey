'use client';
import { useState } from 'react';
import { Btn, Chip, Field, Modal, TextArea, toast, rpc } from '@setu/shared';
import type { Severity } from '@setu/shared';
import { PhoneCall } from 'lucide-react';

const SEVS: { id: Severity; label: string }[] = [
  { id: 'low', label: 'Low' },
  { id: 'moderate', label: 'Moderate' },
  { id: 'critical', label: 'Critical' },
];

/** C4: operator logs a phone-call (112 / control line) incident — dispatches immediately. */
export default function PhoneIncidentModal({ open, onClose, picked }: {
  open: boolean;
  onClose: () => void;
  picked: { lat: number; lng: number } | null;
}) {
  const [phone, setPhone] = useState('');
  const [lat, setLat] = useState('');
  const [lng, setLng] = useState('');
  const [note, setNote] = useState('');
  const [severity, setSeverity] = useState<Severity>('moderate');

  const reset = () => { setPhone(''); setLat(''); setLng(''); setNote(''); setSeverity('moderate'); };
  const close = () => { reset(); onClose(); };

  const submit = () => {
    const p = phone.trim();
    if (p.length < 3) { toast('Enter the caller phone number', 'error'); return; }
    let la: number, ln: number;
    if (picked) {
      la = picked.lat; ln = picked.lng;
    } else {
      la = parseFloat(lat); ln = parseFloat(lng);
      if (!Number.isFinite(la) || !Number.isFinite(ln) || Math.abs(la) > 90 || Math.abs(ln) > 180) {
        toast('Enter a valid location (lat, lng) or pick on the map', 'error');
        return;
      }
    }
    try {
      const inc = rpc.createPhoneIncident({
        caller_phone: p, lat: la, lng: ln,
        note: note.trim() || undefined, severity, actor: 'control-ops',
      });
      toast(`Phone incident ${inc.id} created — wave 1 dispatched`, 'success');
      close();
    } catch (e: any) {
      toast(e?.message ?? 'Something went wrong', 'error');
    }
  };

  return (
    <Modal open={open} onClose={close} title="Log phone-call incident" size="sm"
      footer={
        <div className="flex gap-2">
          <Btn variant="outline" className="flex-1" onClick={close}>Cancel</Btn>
          <Btn variant="primary" className="flex-1" icon={PhoneCall} onClick={submit}>Create & dispatch</Btn>
        </div>
      }>
      <div className="space-y-3">
        <p className="text-xs text-neutral-500">
          C4 intake — the operator is the verifier, so the incident dispatches immediately (source: phone_call).
        </p>
        <Field label="Caller phone" value={phone} onChange={setPhone} placeholder="+91 …" inputMode="tel" maxLength={32} />
        <div className="grid grid-cols-2 gap-2">
          <Field label="Latitude" value={lat} onChange={setLat} placeholder={picked ? picked.lat.toFixed(5) : '9.9250'} inputMode="decimal" />
          <Field label="Longitude" value={lng} onChange={setLng} placeholder={picked ? picked.lng.toFixed(5) : '78.1190'} inputMode="decimal" />
        </div>
        {picked && <p className="text-[11px] font-semibold text-emerald-700">Using map-picked location {picked.lat.toFixed(5)}, {picked.lng.toFixed(5)}</p>}
        <div>
          <span className="text-xs font-semibold text-neutral-600">Severity</span>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {SEVS.map(s => (
              <Chip key={s.id} label={s.label} active={severity === s.id} onClick={() => setSeverity(s.id)} />
            ))}
          </div>
        </div>
        <TextArea label="Caller note" value={note} onChange={setNote} rows={2} maxLength={500} placeholder="What the caller reported…" />
      </div>
    </Modal>
  );
}
