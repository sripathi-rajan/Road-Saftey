// Tiny cross-page store backed by localStorage + window events (UI demo only).
'use client';
import { useEffect, useState } from 'react';

const EVT = 'setu112-store';

export function readStore<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try { const v = localStorage.getItem(`setu112_${key}`); return v ? JSON.parse(v) : fallback; } catch { return fallback; }
}
export function writeStore(key: string, value: unknown) {
  localStorage.setItem(`setu112_${key}`, JSON.stringify(value));
  window.dispatchEvent(new Event(EVT));
}
export function useStore<T>(key: string, fallback: T): T {
  const [v, setV] = useState<T>(fallback);
  useEffect(() => {
    const sync = () => setV(readStore(key, fallback));
    sync();
    window.addEventListener(EVT, sync);
    window.addEventListener('storage', sync);
    return () => { window.removeEventListener(EVT, sync); window.removeEventListener('storage', sync); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return v;
}
