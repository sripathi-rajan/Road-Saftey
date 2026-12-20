// Offline action queue (localStorage) with automatic retry when back online.
'use client';
import { useEffect, useState } from 'react';

const QUEUE_KEY = 'setu112_offline_queue';
const EVT = 'setu112-offline';

export interface QueuedAction {
  id: string;
  kind: string;
  payload: Record<string, unknown>;
  created_at: string;
  attempts: number;
}

function readQueue(): QueuedAction[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(QUEUE_KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list : [];
  } catch { return []; }
}

function writeQueue(list: QueuedAction[]) {
  if (typeof window === 'undefined') return;
  try { localStorage.setItem(QUEUE_KEY, JSON.stringify(list)); } catch { /* storage full */ }
  window.dispatchEvent(new Event(EVT));
}

export function getQueue(): QueuedAction[] {
  return readQueue();
}

export function queueAction(kind: string, payload: Record<string, unknown>): QueuedAction {
  const item: QueuedAction = {
    id: `q-${Math.random().toString(36).slice(2, 10)}`,
    kind, payload,
    created_at: new Date().toISOString(),
    attempts: 0,
  };
  writeQueue([...readQueue(), item]);
  return item;
}

export function clearQueue() {
  writeQueue([]);
}

/** Process queued actions in order. Successful ones are removed; failed ones stay with attempts+1. */
export async function drainQueue(handler: (a: QueuedAction) => Promise<void> | void): Promise<{ processed: number; failed: number }> {
  const list = readQueue();
  if (!list.length) return { processed: 0, failed: 0 };
  let processed = 0;
  let failed = 0;
  const remaining: QueuedAction[] = [];
  for (const item of list) {
    try {
      await handler(item);
      processed += 1;
    } catch {
      failed += 1;
      remaining.push({ ...item, attempts: item.attempts + 1 });
    }
  }
  writeQueue(remaining);
  return { processed, failed };
}

export function useOnline(): boolean {
  const [online, setOnline] = useState(true);
  useEffect(() => {
    const sync = () => setOnline(typeof navigator === 'undefined' ? true : navigator.onLine);
    sync();
    window.addEventListener('online', sync);
    window.addEventListener('offline', sync);
    return () => {
      window.removeEventListener('online', sync);
      window.removeEventListener('offline', sync);
    };
  }, []);
  return online;
}

export function useQueueCount(): number {
  const [count, setCount] = useState(0);
  useEffect(() => {
    const sync = () => setCount(readQueue().length);
    sync();
    window.addEventListener(EVT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(EVT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);
  return count;
}
