'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Card, StatusDot, estimateSeverity, haversineKm, queueAction, rpc, toast, useDb, useOnline,
  useStore, writeStore,
  type CitizenProfile, type DemoAccount, type Incident, type Severity,
} from '@setu/shared';
import { Activity, AlertTriangle, Car, ChevronRight, ClipboardList, ShieldAlert, Siren, WifiOff } from 'lucide-react';
import ActiveIncident from './ActiveIncident';
import { Call112Button } from './Call112';
import CrashCountdown from './CrashCountdown';
import {
  EMPTY_PROFILE, DEBUG_CANCEL_WINDOW_SEC, buildSnapshot, completeness, getPosition, normalizePrefs, normalizeProfile,
  prefsKey, randomId, type LatLng,
} from './helpers';

const SPEED_LIMIT_KMH = 80;
const CRASH_G = 4.0;
const G_WINDOW_MS = 1500;
const ZERO_TELEMETRY = { peak_g: 0, rotation_delta: 0, speed_before: 0, speed_after: 0 };

const activeKey = (id: string) => `user_active_${id}`;
const queuedKey = (id: string) => `user_queued_sos_${id}`;
const profileKey = (id: string) => `user_profile_${id}`;

interface HomeTabProps {
  account: DemoAccount;
  onGoProfile: () => void;
  onReportAccident?: () => void;
}

interface EscalateOpts {
  source: 'auto_crash' | 'manual_sos';
  telemetry: any;
  pos?: LatLng | null;
}

export default function HomeTab({ account, onGoProfile, onReportAccident }: HomeTabProps) {
  /* ------------------------------------------------------------ reactive db */
  const profileRaw = useStore<CitizenProfile>(profileKey(account.id), account.profile ?? EMPTY_PROFILE);
  const profile = normalizeProfile(profileRaw, account.profile ?? EMPTY_PROFILE);
  const [incidents] = useDb<Incident[]>('incidents');
  const activeId = useStore<string | null>(activeKey(account.id), null);
  const queuedSos = useStore<boolean>(queuedKey(account.id), false);
  const prefsRaw = useStore<unknown>(prefsKey(account.id), null);
  const prefs = normalizePrefs(prefsRaw);
  const online = useOnline();

  /* ------------------------------------------------------------------ state */
  const [dbReady, setDbReady] = useState(false);
  // Crash detection is always armed while the app is open — no Drive Mode toggle.
  const [drive] = useState(true);
  const [speed, setSpeed] = useState(0);
  const [speeding, setSpeeding] = useState(false);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [debug, setDebug] = useState(false);

  const activeIncident = activeId ? (incidents.find(i => i.id === activeId) ?? null) : null;
  const hasActive = !!activeIncident && activeIncident.status !== 'Closed';

  /* ------------------------------------------------------------------- refs */
  const profileRef = useRef(profile);
  const driveRef = useRef(true);
  const hasActiveRef = useRef(false);
  const lastPosRef = useRef<{ lat: number; lng: number; t: number; accuracy?: number } | null>(null);
  const speedRef = useRef(0);
  const wasSpeedingRef = useRef(false);
  const lastBuzzRef = useRef(0);
  const gSamplesRef = useRef<{ t: number; g: number }[]>([]);
  const rotDeltaRef = useRef(0);
  const lastRotRef = useRef<{ beta: number; gamma: number } | null>(null);
  const countdownGuardRef = useRef(false);
  const pendingTelRef = useRef<any>(null);
  const escalatedRef = useRef(false);
  const escalatingRef = useRef(false);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const alarmTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const prefsRef = useRef(prefs);
  const debugRef = useRef(false);

  /* ------------------------------------------------------------ sync effects */
  useEffect(() => {
    prefsRef.current = prefs;
  }, [prefs.cancelWindowSec]);

  useEffect(() => {
    let on = false;
    try {
      on = new URLSearchParams(window.location.search).get('debug') === '1';
    } catch {
      /* ignore */
    }
    debugRef.current = on;
    setDebug(on);
  }, []);

  useEffect(() => {
    profileRef.current = profile;
  }, [profile]);

  useEffect(() => {
    hasActiveRef.current = hasActive || queuedSos;
  }, [hasActive, queuedSos]);

  const resetSpikeMemory = useCallback(() => {
    gSamplesRef.current = [];
    rotDeltaRef.current = 0;
    lastRotRef.current = null;
  }, []);

  /* --------------------------------------------------------- audio + haptics */
  const stopAlarm = useCallback(() => {
    if (alarmTimerRef.current) {
      clearInterval(alarmTimerRef.current);
      alarmTimerRef.current = null;
    }
    try {
      navigator.vibrate?.(0);
    } catch {
      /* ignore */
    }
  }, []);

  const primeAudio = useCallback((): AudioContext | null => {
    try {
      const AC: any = (window as any).AudioContext || (window as any).webkitAudioContext;
      if (!AC) return null;
      if (!audioCtxRef.current) audioCtxRef.current = new AC();
      const ctx = audioCtxRef.current;
      if (ctx && ctx.state === 'suspended') {
        const p = ctx.resume();
        if (p && typeof p.catch === 'function') p.catch(() => {});
      }
      return ctx;
    } catch {
      return null;
    }
  }, []);

  const beep = useCallback((ctx: AudioContext | null) => {
    if (!ctx) return;
    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = 880;
      const t = ctx.currentTime;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.22, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.24);
    } catch {
      /* ignore */
    }
  }, []);

  const startAlarm = useCallback(() => {
    try {
      navigator.vibrate?.([400, 200, 400, 200, 400, 200]);
    } catch {
      /* ignore */
    }
    try {
      const ctx = primeAudio();
      if (!ctx) return;
      beep(ctx);
      if (alarmTimerRef.current) clearInterval(alarmTimerRef.current);
      alarmTimerRef.current = setInterval(() => beep(ctx), 600);
    } catch {
      /* ignore */
    }
  }, [beep, primeAudio]);

  /* ------------------------------------------------------- crash countdown */
  const startCountdown = useCallback(
    (telemetry: any) => {
      if (countdownGuardRef.current || hasActiveRef.current || escalatingRef.current) return;
      countdownGuardRef.current = true;
      escalatedRef.current = false;
      pendingTelRef.current = telemetry;
      resetSpikeMemory();
      setCountdown(debugRef.current ? DEBUG_CANCEL_WINDOW_SEC : prefsRef.current.cancelWindowSec);
      startAlarm();
    },
    [resetSpikeMemory, startAlarm],
  );

  const cancelCountdown = useCallback(() => {
    stopAlarm();
    pendingTelRef.current = null;
    escalatedRef.current = true;
    countdownGuardRef.current = false;
    resetSpikeMemory();
    setCountdown(null);
  }, [resetSpikeMemory, stopAlarm]);

  /* --------------------------------------------------------------- escalate */
  const escalate = useCallback(
    async ({ source, telemetry, pos: posOverride }: EscalateOpts) => {
      if (escalatingRef.current) return;
      escalatingRef.current = true;
      try {
        const est: { severity: Severity; units_required: number } =
          source === 'auto_crash'
            ? estimateSeverity(telemetry)
            : { severity: 'moderate', units_required: 1 };

        let pos: LatLng | null = posOverride ?? null;
        if (!pos && driveRef.current && lastPosRef.current) {
          pos = { lat: lastPosRef.current.lat, lng: lastPosRef.current.lng, accuracy: lastPosRef.current.accuracy };
        }
        if (!pos) pos = await getPosition();

        const payload = {
          client_id: `sos-${randomId()}`,
          user_id: account.id,
          lat: pos.lat,
          lng: pos.lng,
          accuracy: pos.accuracy,
          source,
          severity: est.severity,
          units_required: est.units_required,
          crash_telemetry: telemetry,
          patient_snapshot: buildSnapshot(profileRef.current),
        };

        if (typeof navigator !== 'undefined' && navigator.onLine === false) {
          queueAction('create_incident', payload);
          hasActiveRef.current = true;
          writeStore(queuedKey(account.id), true);
          toast('Queued SOS — will send when online', 'warning');
          return;
        }

        const inc = rpc.createIncident(payload as any);
        hasActiveRef.current = true;
        writeStore(queuedKey(account.id), false);
        writeStore(activeKey(account.id), inc.id);
        toast('SOS sent — help is on the way', 'success');
      } catch (e: any) {
        toast(e?.message ?? 'Something went wrong', 'error');
      } finally {
        escalatingRef.current = false;
        countdownGuardRef.current = false;
      }
    },
    [account.id],
  );

  /* ----------------------------------------------------------- tick / clear */
  useEffect(() => {
    if (!dbReady || !activeId) return;
    if (!activeIncident || activeIncident.status === 'Closed') {
      writeStore(activeKey(account.id), null);
      writeStore(queuedKey(account.id), false);
    }
  }, [dbReady, activeId, activeIncident, account.id]);

  useEffect(() => {
    if (countdown === null) return;
    if (countdown <= 0) {
      if (escalatedRef.current) return; // escalate exactly once
      escalatedRef.current = true;
      const telemetry = pendingTelRef.current ?? ZERO_TELEMETRY;
      pendingTelRef.current = null;
      const pos: LatLng | null = lastPosRef.current
        ? { lat: lastPosRef.current.lat, lng: lastPosRef.current.lng, accuracy: lastPosRef.current.accuracy }
        : null;
      stopAlarm();
      setCountdown(null);
      resetSpikeMemory();
      void escalate({ source: 'auto_crash', telemetry, pos });
      return;
    }
    const t = setTimeout(() => {
      setCountdown(c => (c === null ? null : c - 1));
    }, 1000);
    return () => clearTimeout(t);
  }, [countdown, escalate, resetSpikeMemory, stopAlarm]);

  /* ---------------------------------------- crash watch: geolocation + motion */
  // Always armed; pauses only while an incident is active, resumes when it closes.
  useEffect(() => {
    if (!drive || hasActive) return;
    let watchId: number | null = null;

    try {
      if (typeof navigator !== 'undefined' && navigator.geolocation) {
        watchId = navigator.geolocation.watchPosition(
          pos => {
            const c = pos.coords;
            const now = Date.now();
            let kmh = 0;
            if (typeof c.speed === 'number' && !Number.isNaN(c.speed) && c.speed >= 0) {
              kmh = c.speed * 3.6;
            } else if (lastPosRef.current) {
              const dt = (now - lastPosRef.current.t) / 1000;
              if (dt > 0.25) {
                const meters = haversineKm(lastPosRef.current.lat, lastPosRef.current.lng, c.latitude, c.longitude) * 1000;
                kmh = (meters / dt) * 3.6;
              }
            }
            lastPosRef.current = {
              lat: c.latitude,
              lng: c.longitude,
              t: now,
              accuracy: typeof c.accuracy === 'number' ? c.accuracy : undefined,
            };
            speedRef.current = kmh;
            setSpeed(kmh);

            const over = kmh > SPEED_LIMIT_KMH;
            setSpeeding(over);
            if (over) {
              const since = now - lastBuzzRef.current;
              if (!wasSpeedingRef.current || since > 12000) {
                lastBuzzRef.current = now;
                try {
                  navigator.vibrate?.([200, 100, 200]);
                } catch {
                  /* ignore */
                }
              }
            }
            wasSpeedingRef.current = over;
          },
          () => {
            /* permission denied / unavailable — keep graceful zero-speed state */
          },
          { enableHighAccuracy: true, maximumAge: 1000, timeout: 20000 },
        );
      }
    } catch {
      watchId = null;
    }

    const onMotion = (e: any) => {
      if (countdownGuardRef.current || hasActiveRef.current) return;
      const acc = e?.accelerationIncludingGravity ?? e?.acceleration;
      if (!acc) return;
      const ax = typeof acc.x === 'number' ? acc.x : 0;
      const ay = typeof acc.y === 'number' ? acc.y : 0;
      const az = typeof acc.z === 'number' ? acc.z : 0;
      if (ax === 0 && ay === 0 && az === 0) return;

      const now = Date.now();
      const g = Math.sqrt(ax * ax + ay * ay + az * az) / 9.81;

      // Rotation delta: sum of absolute changes in rotationRate beta + gamma between samples.
      const rr = e?.rotationRate;
      if (rr && typeof rr.beta === 'number' && typeof rr.gamma === 'number') {
        const prev = lastRotRef.current;
        if (prev) rotDeltaRef.current += Math.abs(rr.beta - prev.beta) + Math.abs(rr.gamma - prev.gamma);
        lastRotRef.current = { beta: rr.beta, gamma: rr.gamma };
      }

      // Peak g inside a sliding window.
      const samples = gSamplesRef.current.filter(s => now - s.t <= G_WINDOW_MS);
      samples.push({ t: now, g });
      gSamplesRef.current = samples;
      let peak = 0;
      for (const s of samples) if (s.g > peak) peak = s.g;

      if (peak > CRASH_G) {
        const telemetry = {
          peak_g: Math.round(peak * 100) / 100,
          rotation_delta: Math.round(rotDeltaRef.current * 100) / 100,
          speed_before: Math.round(speedRef.current),
          speed_after: 0,
        };
        startCountdown(telemetry);
      }
    };

    window.addEventListener('devicemotion', onMotion);
    return () => {
      window.removeEventListener('devicemotion', onMotion);
      if (watchId != null) {
        try {
          navigator.geolocation.clearWatch(watchId);
        } catch {
          /* ignore */
        }
      }
    };
  }, [drive, hasActive, startCountdown]);

  // Unmount cleanup (alarm + audio context).
  useEffect(
    () => () => {
      if (alarmTimerRef.current) {
        clearInterval(alarmTimerRef.current);
        alarmTimerRef.current = null;
      }
      try {
        audioCtxRef.current?.close?.();
      } catch {
        /* ignore */
      }
      audioCtxRef.current = null;
    },
    [],
  );

  /* ---------------------------------------------------------------- actions */
  const manualSos = () => {
    if (hasActiveRef.current || countdownGuardRef.current || escalatingRef.current) return;
    void escalate({ source: 'manual_sos', telemetry: { ...ZERO_TELEMETRY } });
  };

  const simulateCrash = () => {
    startCountdown({ peak_g: 4.6, rotation_delta: 1.4, speed_before: 48, speed_after: 12 });
  };

  /* ----------------------------------------------------------------- render */
  const comp = completeness(profile);
  const speedKmh = Math.round(speed);
  const sosDisabled = hasActive || queuedSos || countdown !== null;

  return (
    <div className="space-y-4">
      {countdown !== null && <CrashCountdown seconds={countdown} onCancel={cancelCountdown} />}

      {queuedSos && !hasActive && (
        <div className="flex items-center gap-3 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-amber-900" role="status">
          <WifiOff size={18} className="shrink-0 animate-pulse" />
          <div className="min-w-0">
            <p className="text-sm font-bold">Queued SOS — will send when online</p>
            <p className="text-xs font-medium text-amber-700">{online ? 'Sending…' : 'Waiting for network'}</p>
          </div>
        </div>
      )}

      {hasActive && activeIncident ? (
        <ActiveIncident incident={activeIncident} accountId={account.id} />
      ) : (
        <>
          {comp.pct < 100 && (
            <Card className="border-red-200 bg-gradient-to-r from-red-50 to-amber-50">
              <div className="flex items-start gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-red-100 text-red-600">
                  <AlertTriangle size={18} />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold text-neutral-900">Complete your emergency profile</p>
                  <p className="mt-0.5 text-xs font-medium text-neutral-600">
                    Missing: {comp.missing.slice(0, 3).join(', ')}
                    {comp.missing.length > 3 ? ` +${comp.missing.length - 3} more` : ''}
                  </p>
                  <button
                    type="button"
                    onClick={onGoProfile}
                    className="mt-3 inline-flex min-h-[40px] items-center gap-1 rounded-xl bg-red-600 px-4 text-sm font-bold text-white shadow-sos transition hover:bg-red-700 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 focus-visible:ring-offset-2"
                  >
                    Complete profile
                    <ChevronRight size={16} />
                  </button>
                </div>
              </div>
            </Card>
          )}

          {/* Bystander accident report (C3) */}
          <Card>
            <h2 className="text-[15px] font-bold tracking-tight text-neutral-900">Witnessed an accident?</h2>
            <p className="mt-0.5 text-xs font-medium text-neutral-500">
              Report it with a photo — control verifies, then dispatches the nearest ambulance.
            </p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <Call112Button className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-2xl border border-red-300 bg-white px-4 text-sm font-bold text-red-700 transition hover:bg-red-50" />
              <button
                type="button"
                onClick={onReportAccident}
                className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-2xl bg-red-600 px-4 text-sm font-bold text-white shadow-sos transition hover:bg-red-700 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 focus-visible:ring-offset-2"
              >
                <ClipboardList size={17} />
                Report accident
              </button>
            </div>
          </Card>

          {/* Crash detection — always armed while driving */}
          <Card>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
                  <Car size={20} />
                </div>
                <div>
                  <h2 className="text-[15px] font-bold tracking-tight text-neutral-900">Crash detection</h2>
                  <div className="mt-0.5 flex items-center gap-1.5 text-[11px] font-semibold">
                    <StatusDot tone="green" pulse />
                    <span className="text-emerald-700">Always on while driving</span>
                  </div>
                </div>
              </div>
              {!speeding && (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-700">
                  <ShieldAlert size={13} />
                  Armed
                </span>
              )}
            </div>
            <p className="mt-2.5 rounded-xl bg-neutral-50 px-3 py-2 text-[11px] font-medium leading-relaxed text-neutral-600">
              If a crash is detected, it will be auto-notified to the department.
            </p>

            <div className="mt-3.5 space-y-3">
              <div className="flex items-end justify-between rounded-2xl bg-neutral-900 px-4 py-3.5 text-white">
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-neutral-400">Speed</div>
                  <div className="mt-0.5 flex items-baseline gap-1.5">
                    <span className="text-5xl font-black leading-none tabular-nums tracking-tight">{speedKmh}</span>
                    <span className="text-sm font-bold text-neutral-400">km/h</span>
                  </div>
                </div>
                <ShieldAlert size={22} className="mb-1 text-neutral-500" />
              </div>

              {speeding && (
                <div
                  className="flex items-center gap-2.5 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-red-700"
                  role="alert"
                >
                  <AlertTriangle size={18} className="shrink-0 animate-pulse" />
                  <div>
                    <p className="text-sm font-extrabold leading-tight">Speeding</p>
                    <p className="text-xs font-medium text-red-600">Above {SPEED_LIMIT_KMH} km/h</p>
                  </div>
                </div>
              )}
            </div>

            {debug && (
              <button
                type="button"
                onClick={simulateCrash}
                className="mt-3 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-neutral-300 bg-neutral-100 px-4 text-xs font-bold text-neutral-600 transition hover:bg-neutral-200/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400"
              >
                <Activity size={14} />
                Simulate crash
              </button>
            )}
          </Card>

          {/* Manual SOS */}
          <div className="flex flex-col items-center pb-2 pt-2">
            <button
              type="button"
              onClick={manualSos}
              disabled={sosDisabled}
              aria-label="Send SOS"
              className="relative flex h-40 w-40 flex-col items-center justify-center gap-1.5 rounded-full bg-red-600 text-white shadow-sos transition active:scale-95 disabled:pointer-events-none disabled:opacity-40 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-red-500/30"
            >
              <span className="pointer-events-none absolute inset-0 rounded-full bg-red-600/40 animate-pulse-ring" aria-hidden="true" />
              <Siren size={38} strokeWidth={2.4} className="relative" />
              <span className="relative text-2xl font-black tracking-wide">SOS</span>
            </button>
            <p className="mt-3 max-w-[270px] text-center text-xs font-medium leading-relaxed text-neutral-500">
              Alerts 112 and shares your location, medical profile and emergency contacts.
            </p>
          </div>
        </>
      )}
    </div>
  );
}
