// Client-side dummy database: one localStorage collection per key, reactive across tabs of the same origin.
'use client';
import { useEffect, useState } from 'react';
import { INCIDENTS, HOSPITALS, AMBULANCES, DOCTORS, REPORTS, hazardZoneSeeds, PACKETS, NOTIFICATIONS, SEED_AUDITS } from './mock';
import { writeStore } from './store';
import type { HazardZone } from './types';

export const DB_KEYS = [
  'incidents', 'ambulances', 'hospitals', 'doctors', 'reports', 'zones',
  'care_reports',
  'cases', 'requests', 'notes', 'documents', 'accident_records', 'packets',
  'notifications', 'audits', 'events',
] as const;
export type DbKey = typeof DB_KEYS[number];

const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v));

const SEEDS: Record<DbKey, () => unknown> = {
  incidents: () => clone(INCIDENTS),
  ambulances: () => clone(AMBULANCES),
  hospitals: () => clone(HOSPITALS),
  doctors: () => clone(DOCTORS),
  reports: () => clone(REPORTS),
  zones: (): HazardZone[] => hazardZoneSeeds(),
  care_reports: () => [],
  packets: () => clone(PACKETS),
  notifications: () => clone(NOTIFICATIONS),
  audits: () => clone(SEED_AUDITS),
  cases: () => [],
  requests: () => [],
  notes: () => [],
  documents: () => [],
  accident_records: () => [],
  events: () => [],
};

export function getDb<T = any>(key: DbKey): T {
  if (typeof window === 'undefined') return SEEDS[key]() as T;
  try {
    const raw = localStorage.getItem(`setu112_${key}`);
    if (raw) return JSON.parse(raw) as T;
  } catch { /* ignore malformed */ }
  const seed = SEEDS[key]();
  try { localStorage.setItem(`setu112_${key}`, JSON.stringify(seed)); } catch { /* storage full */ }
  return seed as T;
}

export function mutateDb<T = any>(key: DbKey, fn: (prev: T) => T): T {
  const next = fn(getDb<T>(key));
  writeStore(key, next);
  return next;
}

/** Reactive collection hook — updates live when any app on the same origin writes to this key. */
export function useDb<T = any>(key: DbKey): [T, (updater: T | ((prev: T) => T)) => void] {
  const [value, setValue] = useState<T>(() => SEEDS[key]() as T);
  useEffect(() => {
    const sync = () => setValue(getDb<T>(key));
    sync();
    window.addEventListener('setu112-store', sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener('setu112-store', sync);
      window.removeEventListener('storage', sync);
    };
  }, [key]);
  const set = (updater: T | ((prev: T) => T)) => {
    mutateDb<T>(key, prev => (typeof updater === 'function' ? (updater as (p: T) => T)(prev) : updater));
  };
  return [value, set];
}

/** Wipe every setu112_* key, re-seed, and broadcast a reset event. */
export function resetDemoData() {
  if (typeof window === 'undefined') return;
  Object.keys(localStorage).filter(k => k.startsWith('setu112_')).forEach(k => localStorage.removeItem(k));
  (Object.keys(SEEDS) as DbKey[]).forEach(k => {
    try { localStorage.setItem(`setu112_${k}`, JSON.stringify(SEEDS[k]())); } catch { /* ignore */ }
  });
  window.dispatchEvent(new Event('setu112-store'));
  window.dispatchEvent(new CustomEvent('setu112-rpc', { detail: { type: 'reset', payload: {} } }));
}
