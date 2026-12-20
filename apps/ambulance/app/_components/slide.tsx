'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent } from 'react';
import { Check, ChevronRight } from 'lucide-react';

const THUMB = 56; // w-14
const PAD = 8; // p-1 on both sides

export function SlideToAccept({
  onAccept, label = 'Slide to accept', disabled = false,
}: {
  onAccept: () => void;
  label?: string;
  disabled?: boolean;
}) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [x, setX] = useState(0);
  const [max, setMax] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [fired, setFired] = useState(false);

  const xRef = useRef(0);
  const maxRef = useRef(0);
  const firedRef = useRef(false);
  const dragRef = useRef<{ startX: number; origin: number; active: boolean }>({ startX: 0, origin: 0, active: false });
  const onAcceptRef = useRef(onAccept);
  onAcceptRef.current = onAccept;
  const disabledRef = useRef(disabled);
  disabledRef.current = disabled;

  const measure = useCallback(() => {
    const el = trackRef.current;
    if (!el) return;
    const m = Math.max(0, el.clientWidth - PAD - THUMB);
    maxRef.current = m;
    setMax(m);
    if (xRef.current > m) {
      xRef.current = m;
      setX(m);
    }
  }, []);

  useEffect(() => {
    measure();
    const el = trackRef.current;
    let ro: ResizeObserver | null = null;
    if (el && typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => measure());
      ro.observe(el);
    }
    window.addEventListener('resize', measure);
    return () => {
      if (ro) ro.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [measure]);

  const fire = useCallback(() => {
    if (firedRef.current || disabledRef.current) return;
    firedRef.current = true;
    setFired(true);
    xRef.current = 0;
    setX(0);
    setDragging(false);
    dragRef.current.active = false;
    window.setTimeout(() => {
      firedRef.current = false;
      setFired(false);
    }, 800);
    onAcceptRef.current();
  }, []);

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (disabledRef.current || firedRef.current) return;
    measure();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    dragRef.current = { startX: e.clientX, origin: xRef.current, active: true };
    setDragging(true);
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active) return;
    const m = maxRef.current;
    if (m <= 0) return;
    const nx = Math.max(0, Math.min(m, dragRef.current.origin + (e.clientX - dragRef.current.startX)));
    xRef.current = nx;
    setX(nx);
    if (nx >= m * 0.85) fire();
  };

  const endDrag = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active) return;
    dragRef.current.active = false;
    setDragging(false);
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    if (!firedRef.current) {
      xRef.current = 0;
      setX(0);
    }
  };

  const onKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (disabledRef.current || firedRef.current) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      fire();
      return;
    }
    const m = maxRef.current;
    if (m <= 0) return;
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      const nx = Math.min(m, xRef.current + m * 0.12);
      xRef.current = nx;
      setX(nx);
      if (nx >= m * 0.85) fire();
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      const nx = Math.max(0, xRef.current - m * 0.12);
      xRef.current = nx;
      setX(nx);
    }
  };

  const progress = max > 0 ? Math.max(0, Math.min(1, x / max)) : 0;

  return (
    <div
      ref={trackRef}
      role="slider"
      tabIndex={disabled ? -1 : 0}
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(progress * 100)}
      aria-disabled={disabled}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onKeyDown={onKeyDown}
      className={`relative h-16 w-full touch-none select-none overflow-hidden rounded-2xl border border-neutral-700 bg-neutral-800 outline-none focus-visible:ring-2 focus-visible:ring-red-400 focus-visible:ring-offset-2 focus-visible:ring-offset-neutral-950 ${
        disabled ? 'opacity-50' : 'cursor-grab active:cursor-grabbing'
      }`}
    >
      <div
        className="pointer-events-none absolute inset-y-1 left-1 rounded-xl bg-red-600/30"
        style={{ width: THUMB + x, transition: dragging ? 'none' : 'width 0.18s ease' }}
      />
      <span
        className="pointer-events-none absolute inset-0 flex items-center justify-center text-[15px] font-bold text-neutral-300"
        style={{ opacity: Math.max(0, 1 - progress * 1.6), transition: dragging ? 'none' : 'opacity 0.18s ease' }}
      >
        {fired ? 'Accepted' : label}
      </span>
      <div
        className="absolute left-1 top-1/2 flex h-14 w-14 items-center justify-center rounded-2xl bg-red-600 text-white shadow-sos will-change-transform"
        style={{
          transform: `translate(${x}px, -50%)`,
          transition: dragging ? 'none' : 'transform 0.18s cubic-bezier(0.22, 1, 0.36, 1)',
        }}
      >
        {fired ? <Check size={24} strokeWidth={3} /> : <ChevronRight size={26} strokeWidth={2.6} />}
      </div>
    </div>
  );
}
