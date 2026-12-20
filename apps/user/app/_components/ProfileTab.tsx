'use client';
import { useEffect, useState } from 'react';
import {
  Badge, Btn, Card, Chip, Field, Ring, SectionTitle, Toggle, toast, useStore, writeStore,
  type CitizenProfile, type DemoAccount, type Relative,
} from '@setu/shared';
import { Check, LogOut, Plus, Trash2 } from 'lucide-react';
import {
  CANCEL_WINDOW_OPTIONS, EMPTY_PROFILE, completeness, normalizePrefs, normalizeProfile, prefsKey,
  type CancelWindowSec,
} from './helpers';

const MAX_CONTACTS = 5;
const digitsOnly = (v: string) => v.replace(/\D/g, '');

interface ProfileTabProps {
  account: DemoAccount;
  onSignOut: () => void;
}

export default function ProfileTab({ account, onSignOut }: ProfileTabProps) {
  const fallback = account.profile ?? EMPTY_PROFILE;
  const storeKey = `user_profile_${account.id}`;
  const stored = useStore<CitizenProfile>(storeKey, fallback);
  const storedJson = JSON.stringify(stored ?? null);
  const prefsRaw = useStore<unknown>(prefsKey(account.id), null);
  const prefs = normalizePrefs(prefsRaw);

  const setCancelWindow = (sec: CancelWindowSec) => {
    try {
      writeStore(prefsKey(account.id), { ...prefs, cancelWindowSec: sec });
      toast(`SOS cancel window set to ${sec} s`, 'success');
    } catch (e: any) {
      toast(e?.message ?? 'Something went wrong', 'error');
    }
  };

  const [draft, setDraft] = useState<CitizenProfile>(() => normalizeProfile(fallback, fallback));

  // Re-hydrate the draft only when the stored profile content actually changes.
  useEffect(() => {
    let parsed: any = null;
    try {
      parsed = JSON.parse(storedJson);
    } catch {
      parsed = null;
    }
    setDraft(normalizeProfile(parsed, fallback));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storedJson]);

  const patch = (p: Partial<CitizenProfile>) => setDraft(d => ({ ...d, ...p }));

  const setRel = (i: number, p: Partial<Relative>) =>
    setDraft(d => ({ ...d, relatives: d.relatives.map((r, j) => (j === i ? { ...r, ...p } : r)) }));

  const addRel = () =>
    setDraft(d => {
      if (d.relatives.length >= MAX_CONTACTS) return d;
      return { ...d, relatives: [...d.relatives, { name: '', relation: '', phone: '', notify: true }] };
    });

  const removeRel = (i: number) => setDraft(d => ({ ...d, relatives: d.relatives.filter((_, j) => j !== i) }));

  const save = () => {
    try {
      const next = normalizeProfile(
        {
          ...draft,
          full_name: draft.full_name.trim(),
          blood_group: draft.blood_group.trim(),
          aadhaar: digitsOnly(draft.aadhaar).slice(0, 12),
          relatives: draft.relatives.slice(0, MAX_CONTACTS).map<Relative>(r => {
            const out: Relative = {
              name: r.name.trim(),
              relation: r.relation.trim(),
              phone: r.phone.trim(),
              notify: r.notify !== false,
            };
            const ins = (r.insurance ?? '').trim();
            if (ins) out.insurance = ins;
            return out;
          }),
        },
        fallback,
      );
      writeStore(storeKey, next);
      toast('Profile saved', 'success');
    } catch (e: any) {
      toast(e?.message ?? 'Something went wrong', 'error');
    }
  };

  const comp = completeness(draft);
  const ringColor = comp.pct >= 100 ? '#059669' : comp.pct >= 60 ? '#d97706' : '#dc2626';

  return (
    <div className="space-y-4 pb-28">
      {/* Completeness header */}
      <Card className="flex items-center gap-4">
        <Ring pct={comp.pct} size={78} stroke={8} color={ringColor} />
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-base font-bold tracking-tight text-neutral-900">
            {draft.full_name.trim() || 'Emergency profile'}
          </h2>
          <p className="mt-0.5 text-xs font-medium text-neutral-500">
            {comp.done} of {comp.total} details complete
          </p>
          {draft.blood_group.trim() && (
            <div className="mt-1.5">
              <Badge tone="red" dot>
                {draft.blood_group.trim()}
              </Badge>
            </div>
          )}
        </div>
      </Card>

      {/* Personal */}
      <Card className="space-y-3">
        <SectionTitle title="Personal" />
        <Field
          label="Full name"
          value={draft.full_name}
          onChange={v => patch({ full_name: v })}
          placeholder="Your name"
          autoComplete="name"
        />
        <div className="grid grid-cols-2 gap-3">
          <Field
            label="Blood group"
            value={draft.blood_group}
            onChange={v => patch({ blood_group: v.toUpperCase().slice(0, 5) })}
            placeholder="O+"
          />
          <Field label="Date of birth" value={draft.dob} onChange={v => patch({ dob: v })} type="date" />
        </div>
        <Field
          label="Aadhaar number"
          value={draft.aadhaar}
          onChange={v => patch({ aadhaar: digitsOnly(v).slice(0, 12) })}
          inputMode="numeric"
          maxLength={12}
          placeholder="12 digits"
          hint="Only the last 4 digits are sent in SOS"
        />
      </Card>

      {/* SOS cancel window */}
      <Card className="space-y-3">
        <SectionTitle title="SOS cancel window" />
        <div className="flex gap-2" role="group" aria-label="SOS cancel window">
          {CANCEL_WINDOW_OPTIONS.map(sec => (
            <Chip
              key={sec}
              label={`${sec} seconds`}
              active={prefs.cancelWindowSec === sec}
              onClick={() => setCancelWindow(sec)}
            />
          ))}
        </div>
        <p className="text-xs leading-relaxed text-neutral-500">
          Time to cancel an automatic crash SOS before it is sent. Manual SOS sends immediately.
        </p>
      </Card>

      {/* Medical */}
      <Card className="space-y-3">
        <SectionTitle title="Medical" />
        <Field
          label="Conditions"
          value={draft.conditions}
          onChange={v => patch({ conditions: v })}
          placeholder="e.g. Asthma, Diabetes"
        />
        <Field
          label="Allergies"
          value={draft.allergies}
          onChange={v => patch({ allergies: v })}
          placeholder="e.g. Penicillin"
        />
        <Field
          label="Medications"
          value={draft.meds}
          onChange={v => patch({ meds: v })}
          placeholder="e.g. Inhaler (Salbutamol)"
        />
      </Card>

      {/* Vehicle */}
      <Card className="space-y-3">
        <SectionTitle title="Vehicle" />
        <div className="grid grid-cols-2 gap-3">
          <Field
            label="Number"
            value={draft.vehicle.number}
            onChange={v => patch({ vehicle: { ...draft.vehicle, number: v.toUpperCase() } })}
            placeholder="TN-58-AB-4821"
          />
          <Field
            label="Make & model"
            value={draft.vehicle.make_model}
            onChange={v => patch({ vehicle: { ...draft.vehicle, make_model: v } })}
            placeholder="Honda Activa 6G"
          />
        </div>
      </Card>

      {/* Vehicle insurance */}
      <Card className="space-y-3">
        <SectionTitle title="Vehicle insurance" />
        <div className="grid grid-cols-2 gap-3">
          <Field
            label="Provider"
            value={draft.vehicle_insurance.provider}
            onChange={v => patch({ vehicle_insurance: { ...draft.vehicle_insurance, provider: v } })}
            placeholder="ICICI Lombard"
          />
          <Field
            label="Policy no."
            value={draft.vehicle_insurance.policy_no}
            onChange={v => patch({ vehicle_insurance: { ...draft.vehicle_insurance, policy_no: v } })}
            placeholder="MOT/2024/88112"
          />
        </div>
        <Field
          label="Expiry"
          value={draft.vehicle_insurance.expiry}
          onChange={v => patch({ vehicle_insurance: { ...draft.vehicle_insurance, expiry: v } })}
          type="date"
        />
      </Card>

      {/* Health insurance */}
      <Card className="space-y-3">
        <SectionTitle title="Health insurance" />
        <div className="grid grid-cols-2 gap-3">
          <Field
            label="Provider"
            value={draft.health_insurance.provider}
            onChange={v => patch({ health_insurance: { ...draft.health_insurance, provider: v } })}
            placeholder="Star Health"
          />
          <Field
            label="Policy no."
            value={draft.health_insurance.policy_no}
            onChange={v => patch({ health_insurance: { ...draft.health_insurance, policy_no: v } })}
            placeholder="SH/2024/55410"
          />
        </div>
        <Field
          label="Sum insured"
          value={draft.health_insurance.sum_insured}
          onChange={v => patch({ health_insurance: { ...draft.health_insurance, sum_insured: v } })}
          placeholder="₹5 lakh"
        />
      </Card>

      {/* Emergency contacts */}
      <Card className="space-y-3">
        <SectionTitle title="Emergency contacts" sub={`${draft.relatives.length} of ${MAX_CONTACTS}`} />

        {draft.relatives.length === 0 && (
          <p className="rounded-2xl border border-dashed border-neutral-200 px-4 py-4 text-center text-xs font-medium leading-relaxed text-neutral-500">
            No contacts yet. They receive an SMS with your location when SOS fires.
          </p>
        )}

        {draft.relatives.map((r, i) => (
          <div key={i} className="rounded-2xl border border-neutral-200 bg-neutral-50/70 p-3">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wide text-neutral-500">Contact {i + 1}</span>
              <button
                type="button"
                onClick={() => removeRel(i)}
                aria-label={`Remove contact ${i + 1}`}
                className="flex h-9 w-9 items-center justify-center rounded-full text-neutral-400 transition hover:bg-red-50 hover:text-red-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500"
              >
                <Trash2 size={16} />
              </button>
            </div>
            <div className="space-y-2.5">
              <div className="grid grid-cols-2 gap-2.5">
                <Field label="Name" value={r.name} onChange={v => setRel(i, { name: v })} placeholder="Full name" />
                <Field
                  label="Relation"
                  value={r.relation}
                  onChange={v => setRel(i, { relation: v })}
                  placeholder="Wife, Father…"
                />
              </div>
              <Field
                label="Phone"
                value={r.phone}
                onChange={v => setRel(i, { phone: v })}
                type="tel"
                inputMode="tel"
                placeholder="+91 98xxx x210"
              />
              <Field
                label="Insurance (optional)"
                value={r.insurance ?? ''}
                onChange={v => setRel(i, { insurance: v })}
                placeholder="Provider / policy no."
              />
              <div className="flex items-center justify-between pt-0.5">
                <span className="text-xs font-semibold text-neutral-600">Notify on SOS</span>
                <Toggle
                  checked={r.notify !== false}
                  onChange={v => setRel(i, { notify: v })}
                  label={`Notify ${r.name.trim() || `contact ${i + 1}`} on SOS`}
                />
              </div>
            </div>
          </div>
        ))}

        <Btn
          variant="outline"
          icon={Plus}
          className="w-full"
          disabled={draft.relatives.length >= MAX_CONTACTS}
          onClick={addRel}
        >
          Add contact
        </Btn>
      </Card>

      <Btn variant="ghost" icon={LogOut} className="w-full !text-red-600 hover:!bg-red-50" onClick={onSignOut}>
        Sign out
      </Btn>

      {/* Sticky save bar, sits above the tab bar */}
      <div className="pointer-events-none fixed bottom-[calc(57px_+_env(safe-area-inset-bottom))] left-1/2 z-30 w-full max-w-md -translate-x-1/2 bg-gradient-to-t from-neutral-50 via-neutral-50/95 to-transparent px-4 pb-3 pt-7">
        <Btn className="pointer-events-auto w-full" icon={Check} onClick={save}>
          Save profile
        </Btn>
      </div>
    </div>
  );
}
