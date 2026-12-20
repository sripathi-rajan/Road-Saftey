// Minimal browser shims so the shared dummy backend can be tested under Node.
class MemoryStorage {
  private map = new Map<string, string>();
  get length() { return this.map.size; }
  key(i: number) { return [...this.map.keys()][i] ?? null; }
  getItem(k: string) { return this.map.has(k) ? this.map.get(k)! : null; }
  setItem(k: string, v: string) { this.map.set(k, String(v)); }
  removeItem(k: string) { this.map.delete(k); }
  clear() { this.map.clear(); }
}

const target = new EventTarget();
const win = {
  localStorage: new MemoryStorage(),
  addEventListener: (type: string, fn: EventListenerOrEventListenerObject) => target.addEventListener(type, fn as EventListener),
  removeEventListener: (type: string, fn: EventListenerOrEventListenerObject) => target.removeEventListener(type, fn as EventListener),
  dispatchEvent: (ev: Event) => target.dispatchEvent(ev),
};

(globalThis as unknown as { window: unknown }).window = win;
(globalThis as unknown as { localStorage: unknown }).localStorage = win.localStorage;
