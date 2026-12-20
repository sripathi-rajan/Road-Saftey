'use client';
import { useState } from 'react';
import { Card } from '@setu/shared';
import { ChevronRight, ClipboardList } from 'lucide-react';
import { Call112Button } from './Call112';

const GUIDES: { title: string; steps: string[] }[] = [
  {
    title: 'Severe bleeding',
    steps: [
      'Press firmly on the wound with a clean cloth or gauze.',
      'Keep continuous pressure — do not lift the cloth to check.',
      'If blood soaks through, add more cloth on top and press harder.',
      'Raise the injured limb above heart level if you can.',
      'Call 112 and keep pressing until help arrives.',
    ],
  },
  {
    title: 'Burns',
    steps: [
      'Cool the burn under cool running water for 20 minutes.',
      'Remove rings, watches and tight clothing near the burn before it swells.',
      'Do not apply ice, ghee, toothpaste or butter.',
      'Cover loosely with clean non-fluffy cloth or cling film.',
      'Call 112 for large, deep, or face / hand / genital burns.',
    ],
  },
  {
    title: 'Fracture',
    steps: [
      'Do not straighten the limb or push a bone back in.',
      'Support it in the position you found it.',
      'Immobilise with a splint that extends above and below the injury.',
      'Apply a cold pack wrapped in cloth to reduce swelling.',
      'Call 112 or get the person to hospital without delay.',
    ],
  },
  {
    title: 'Unconscious / not breathing (CPR)',
    steps: [
      'Shout for help, tap the shoulders and check for a response.',
      'Tilt the head back, lift the chin and check breathing for 10 seconds.',
      'Not breathing: call 112, then start chest compressions immediately.',
      'Push hard and fast at the centre of the chest — 100 to 120 per minute, about 5 cm deep.',
      'If trained, give 30 compressions : 2 rescue breaths. Continue until help arrives.',
    ],
  },
  {
    title: 'Head injury',
    steps: [
      'Keep the person still — do not twist or move the neck.',
      'Hold the head steady with both hands until help arrives.',
      'Watch breathing and responsiveness every minute.',
      'Stop any bleeding with gentle direct pressure around the wound.',
      'Call 112 — especially with vomiting, confusion, seizure or fluid from ears or nose.',
    ],
  },
  {
    title: 'Choking',
    steps: [
      'Ask "Are you choking?" If they can cough strongly, encourage coughing.',
      'Can\'t speak, breathe or cough: give 5 firm back blows between the shoulder blades.',
      'Still choking: give up to 5 abdominal thrusts — pull inward and upward above the navel.',
      'Keep alternating 5 back blows and 5 abdominal thrusts.',
      'If they become unconscious, call 112 and start CPR.',
    ],
  },
  {
    title: 'Road crash scene safety',
    steps: [
      'Stop in a safe place and switch on hazard lights.',
      'Call 112 — give the exact location, number of vehicles and number of victims.',
      'Switch off engines and do not smoke near damaged vehicles.',
      'Keep bystanders back and warn oncoming traffic.',
      'Do not move an injured person unless there is fire or immediate danger.',
    ],
  },
  {
    title: 'Shock',
    steps: [
      'Lay the person flat and raise the legs about 30 cm, unless a leg is injured.',
      'Keep them warm with a blanket or jacket.',
      'Do not give food or drink.',
      'Loosen tight clothing and stay with them, reassuring them.',
      'Call 112 and keep checking breathing.',
    ],
  },
];

export default function FirstAidTab({ onReportAccident }: { onReportAccident?: () => void }) {
  const [open, setOpen] = useState<number | null>(null);

  return (
    <div className="space-y-2.5 pb-28">
      {GUIDES.map((g, i) => {
        const isOpen = open === i;
        const panelId = `firstaid-panel-${i}`;
        return (
          <Card key={g.title} className="!p-0">
            <button
              type="button"
              onClick={() => setOpen(isOpen ? null : i)}
              aria-expanded={isOpen}
              aria-controls={panelId}
              className={`flex min-h-[56px] w-full items-center justify-between gap-3 rounded-3xl px-4 py-3.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-red-500 ${
                isOpen ? 'bg-neutral-50/70' : 'hover:bg-neutral-50'
              }`}
            >
              <span className="flex min-w-0 items-center gap-3">
                <span
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-black ${
                    isOpen ? 'bg-red-600 text-white' : 'bg-red-50 text-red-600'
                  }`}
                >
                  {i + 1}
                </span>
                <span className="text-sm font-bold tracking-tight text-neutral-900">{g.title}</span>
              </span>
              <ChevronRight
                size={18}
                className={`shrink-0 text-neutral-400 transition-transform duration-200 ${isOpen ? 'rotate-90' : ''}`}
              />
            </button>
            {isOpen && (
              <ol id={panelId} className="space-y-2.5 border-t border-neutral-100 px-4 pb-4 pt-3.5">
                {g.steps.map((s, j) => (
                  <li key={j} className="flex gap-2.5 text-sm leading-relaxed text-neutral-700">
                    <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-neutral-100 text-[11px] font-bold text-neutral-600">
                      {j + 1}
                    </span>
                    <span>{s}</span>
                  </li>
                ))}
                <li className="!mt-3 flex gap-2 border-t border-neutral-100 pt-3">
                  <Call112Button className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl border border-red-300 bg-white px-3 text-sm font-bold text-red-700 transition hover:bg-red-50" />
                  <button
                    type="button"
                    onClick={onReportAccident}
                    className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-red-600 px-3 text-sm font-bold text-white transition hover:bg-red-700 active:scale-[0.98]"
                  >
                    <ClipboardList size={16} />
                    Report accident
                  </button>
                </li>
              </ol>
            )}
          </Card>
        );
      })}

      {/* Sticky emergency call bar, sits above the tab bar */}
      <div className="pointer-events-none fixed bottom-[calc(57px_+_env(safe-area-inset-bottom))] left-1/2 z-30 w-full max-w-md -translate-x-1/2 bg-gradient-to-t from-neutral-50 via-neutral-50/95 to-transparent px-4 pb-3 pt-7">
        <Call112Button className="pointer-events-auto inline-flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl bg-red-600 px-6 text-base font-semibold text-white shadow-sos transition-all duration-150 hover:bg-red-700 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 focus-visible:ring-offset-2" />
      </div>
    </div>
  );
}
