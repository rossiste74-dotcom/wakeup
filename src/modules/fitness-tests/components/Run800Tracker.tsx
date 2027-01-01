import { useEffect, useRef, useState } from 'react';
import { Flag, Navigation, Pause, Play, Radio, RotateCcw, Volume2 } from 'lucide-react';
import type { FitnessSession, GpsSplit, PhysicalTestSpec, StringsConfig } from '../../../types/domain';
import {
  formatDeltaSpoken,
  formatTimeSpoken,
  playCountdownBeep,
  speakItalian,
} from '../../../services/tts';
import { workoutLiveSession } from '../../../services/workoutLiveSession';
import { cn } from '../../../utils/cn';

function haversineMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function formatRaceTime(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}'${String(rem).padStart(2, '0')}"`;
}

interface Run800TrackerProps {
  spec: PhysicalTestSpec;
  readinessScore: number;
  strings: StringsConfig;
  onSaveSession: (session: FitnessSession) => void;
}

export function Run800Tracker({
  spec,
  readinessScore,
  strings,
  onSaveSession,
}: Run800TrackerProps) {
  const [isRunning, setIsRunning] = useState(false);
  const [isFinished, setIsFinished] = useState(false);
  const [useDemoGps, setUseDemoGps] = useState(true);
  const [ttsEnabled, setTtsEnabled] = useState(true);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [distanceM, setDistanceM] = useState(0);
  const [splits, setSplits] = useState<GpsSplit[]>([]);
  const [gpsStatus, setGpsStatus] = useState<string>('Pronto (Simulatore GPS attivo)');

  const lastPosRef = useRef<{ lat: number; lon: number } | null>(null);
  const watchIdRef = useRef<number | null>(null);
  const nextSplitRef = useRef<number>(spec.ttsSplitMeters ?? 200);
  const elapsedRef = useRef<number>(0);
  const lastTickMsRef = useRef<number | null>(null);
  const liveStartedRef = useRef<boolean>(false);

  const splitStep = spec.ttsSplitMeters ?? 200;
  const ghostTargetTotalSec = spec.maxPointsTarget; // e.g. 185s (3'05")
  const passThresholdSec = spec.minPassThreshold; // e.g. 230s (3'50")

  const triggerSplitCheck = (newDist: number, currentSec: number) => {
    while (nextSplitRef.current <= 800 && newDist >= nextSplitRef.current) {
      const m = nextSplitRef.current;
      const expectedGhostSec = (m / 800) * ghostTargetTotalSec;
      const delta = Number((currentSec - expectedGhostSec).toFixed(1));
      const newSplit: GpsSplit = {
        meters: m,
        elapsedSeconds: currentSec,
        deltaTargetSeconds: delta,
      };
      setSplits((prev) => [...prev, newSplit]);
      playCountdownBeep(m === 800);

      if (ttsEnabled) {
        if (m >= 800) {
          speakItalian(
            strings.tts.finishTemplate.replace('{time}', formatTimeSpoken(currentSec)),
          );
        } else {
          const msg = strings.tts.splitTemplate
            .replace('{meters}', String(m))
            .replace('{time}', formatTimeSpoken(currentSec))
            .replace('{delta}', formatDeltaSpoken(delta));
          speakItalian(msg);
        }
      }
      nextSplitRef.current += splitStep;
    }

    if (newDist >= 800) {
      setIsRunning(false);
      setIsFinished(true);
    }
  };

  // Wall-clock Timer + Demo GPS progression (accurate across background & lock screen)
  useEffect(() => {
    if (!isRunning) {
      lastTickMsRef.current = null;
      return;
    }

    const syncClock = () => {
      const now = Date.now();
      if (lastTickMsRef.current === null) {
        lastTickMsRef.current = now;
        return;
      }
      const deltaSec = Math.floor((now - lastTickMsRef.current) / 1000);
      if (deltaSec <= 0) return;

      lastTickMsRef.current += deltaSec * 1000;
      const nextElapsed = elapsedRef.current + deltaSec;
      elapsedRef.current = nextElapsed;
      setElapsedSec(nextElapsed);

      if (useDemoGps) {
        // Simulate ~4.28 m/s (~3'07" 800m pace)
        setDistanceM((prev) => {
          const next = Math.min(800, Number((prev + 4.28 * deltaSec).toFixed(1)));
          triggerSplitCheck(next, nextElapsed);
          return next;
        });
      }
    };

    lastTickMsRef.current = Date.now();
    const id = setInterval(syncClock, 1000);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        syncClock();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('focus', syncClock);

    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('focus', syncClock);
    };
  }, [isRunning, useDemoGps]);

  // Background service + Lock Screen widget sync for Run 800m
  useEffect(() => {
    const active = isRunning || (elapsedSec > 0 && !isFinished);
    if (!active) {
      if (liveStartedRef.current) {
        liveStartedRef.current = false;
        void workoutLiveSession.stop();
      }
      return;
    }

    const now = Date.now();
    const ghostExpected = (distanceM / 800) * ghostTargetTotalSec;
    const delta = distanceM > 15 ? Math.round(elapsedSec - ghostExpected) : 0;
    const payload = {
      workoutType: 'run800' as const,
      sessionTitle: spec.label,
      blockLabel: isRunning ? 'Corsa 800m in corso' : 'Corsa 800m in pausa',
      blockDetail: `Target max ${formatRaceTime(ghostTargetTotalSec)}`,
      blockIndex: Math.min(4, Math.max(1, Math.floor(distanceM / 200) + 1)),
      totalBlocks: 4,
      remainingSeconds: 0,
      elapsedSeconds: elapsedSec,
      isCountdown: false,
      isPaused: !isRunning,
      metricPrimary: `${Math.round(distanceM)} / 800m`,
      metricSecondary: distanceM > 15 ? `Delta ${delta > 0 ? `+${delta}s` : `${delta}s`}` : 'GPS attivo',
      targetEndEpochMs: null,
      sessionStartEpochMs: now - elapsedSec * 1000,
    };

    if (!liveStartedRef.current) {
      liveStartedRef.current = true;
      void workoutLiveSession.start(payload);
    } else {
      void workoutLiveSession.update(payload);
    }
    // Sync on run state changes & every ~20m distance progression
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isRunning, isFinished, Math.floor(distanceM / 20), spec.label, ghostTargetTotalSec]);

  useEffect(() => {
    let cleanup: (() => void) | null = null;
    void workoutLiveSession
      .addControlListener((action) => {
        if (action === 'togglePause' && !isFinished) {
          setIsRunning((r) => !r);
        } else if (action === 'stop') {
          setIsRunning(false);
        }
      })
      .then((fn) => {
        cleanup = fn;
      });
    return () => {
      cleanup?.();
      if (liveStartedRef.current) {
        liveStartedRef.current = false;
        void workoutLiveSession.stop();
      }
    };
  }, [isFinished]);

  // Real GPS 1Hz watcher
  useEffect(() => {
    if (!isRunning || useDemoGps) {
      if (watchIdRef.current !== null && 'geolocation' in navigator) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
      return;
    }

    if (!('geolocation' in navigator)) {
      setGpsStatus('GPS non disponibile sul dispositivo: attiva Simulatore GPS.');
      return;
    }

    setGpsStatus('Ricerca segnale GPS ad alta precisione (1 Hz)...');
    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        const { latitude, longitude, accuracy } = pos.coords;
        setGpsStatus(`GPS agganciato (±${Math.round(accuracy)} m)`);
        if (accuracy > 35) return;
        if (lastPosRef.current) {
          const step = haversineMeters(
            lastPosRef.current.lat,
            lastPosRef.current.lon,
            latitude,
            longitude,
          );
          if (step >= 1.5 && step <= 25) {
            setDistanceM((prev) => {
              const next = Math.min(800, Number((prev + step).toFixed(1)));
              triggerSplitCheck(next, elapsedRef.current);
              return next;
            });
          }
        }
        lastPosRef.current = { lat: latitude, lon: longitude };
      },
      (err) => {
        setGpsStatus(`Errore GPS: ${err.message}. Passa al Simulatore per test indoor.`);
      },
      { enableHighAccuracy: true, maximumAge: 1000, timeout: 10000 },
    );

    return () => {
      if (watchIdRef.current !== null) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
    };
  }, [isRunning, useDemoGps]);

  const handleReset = () => {
    setIsRunning(false);
    setIsFinished(false);
    setElapsedSec(0);
    elapsedRef.current = 0;
    setDistanceM(0);
    setSplits([]);
    lastPosRef.current = null;
    nextSplitRef.current = splitStep;
  };

  const handleSave = () => {
    const finalTime = Math.max(1, elapsedSec);
    onSaveSession({
      sessionId: `run800_${Date.now()}`,
      date: Date.now(),
      exerciseType: 'RUN_800',
      title: spec.label,
      totalRepsOrTime: finalTime,
      validRepsCount: Math.round(distanceM),
      noRepsCount: 0,
      readinessAtStart: readinessScore,
      passedThreshold: distanceM >= 800 && finalTime <= passThresholdSec,
      reachedMaxTarget: distanceM >= 800 && finalTime <= ghostTargetTotalSec,
      splitsData: splits,
      notes: `Distanza: ${Math.round(distanceM)} m • Target Max: ${formatRaceTime(ghostTargetTotalSec)}`,
    });
    handleReset();
  };

  const progressPct = Math.min(100, Math.round((distanceM / 800) * 100));
  const ghostExpectedNow = (distanceM / 800) * ghostTargetTotalSec;
  const liveDelta = distanceM > 15 ? Math.round(elapsedSec - ghostExpectedNow) : 0;

  return (
    <div className="space-y-4 rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-bold uppercase text-emerald-400">
            <Navigation className="h-3 w-3" /> GPS + TTS ogni {splitStep}m
          </span>
          <h3 className="mt-1 text-base font-bold text-zinc-100">{spec.label}</h3>
          <p className="text-xs text-zinc-400">
            Idoneità ≤ {formatRaceTime(passThresholdSec)} · Target Max ≤ {formatRaceTime(ghostTargetTotalSec)}
          </p>
        </div>
      </div>

      {/* Live Telemetry Box */}
      <div className="rounded-2xl border border-zinc-800 bg-zinc-950 p-4">
        <div className="grid grid-cols-3 gap-3 text-center">
          <div>
            <p className="text-[11px] uppercase text-zinc-500">Tempo</p>
            <p className="mt-0.5 text-2xl font-black tabular-nums text-zinc-100">
              {formatRaceTime(elapsedSec)}
            </p>
          </div>
          <div>
            <p className="text-[11px] uppercase text-zinc-500">Distanza</p>
            <p className="mt-0.5 text-2xl font-black tabular-nums text-emerald-400">
              {Math.round(distanceM)}
              <span className="text-xs font-semibold text-zinc-500"> / 800m</span>
            </p>
          </div>
          <div>
            <p className="text-[11px] uppercase text-zinc-500">Ghost Delta</p>
            <p
              className={cn(
                'mt-0.5 text-2xl font-black tabular-nums',
                liveDelta <= 0 ? 'text-emerald-400' : 'text-amber-400',
              )}
            >
              {liveDelta > 0 ? `+${liveDelta}s` : `${liveDelta}s`}
            </p>
          </div>
        </div>

        {/* Track Progress Bar */}
        <div className="mt-3">
          <div className="h-2.5 w-full overflow-hidden rounded-full bg-zinc-800">
            <div
              className="h-full rounded-full bg-emerald-500 transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>
          <div className="mt-1 flex justify-between text-[10px] font-medium text-zinc-500 tabular-nums">
            <span>0m</span>
            <span>200m</span>
            <span>400m</span>
            <span>600m</span>
            <span>800m</span>
          </div>
        </div>

        {/* Mode Toggles */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-zinc-800/80 pt-3 text-xs">
          <span className="flex items-center gap-1.5 text-zinc-400">
            <Radio className="h-3.5 w-3.5 text-emerald-400" />
            {useDemoGps ? 'Modalità Simulatore GPS (indoor/test)' : gpsStatus}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={isRunning}
              onClick={() => setUseDemoGps((d) => !d)}
              className={cn(
                'rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition disabled:opacity-50',
                useDemoGps
                  ? 'border-sky-500/40 bg-sky-500/15 text-sky-300'
                  : 'border-zinc-700 bg-zinc-900 text-zinc-300',
              )}
            >
              {useDemoGps ? 'Simulatore ON' : 'GPS Reale'}
            </button>
            <button
              type="button"
              onClick={() => setTtsEnabled((t) => !t)}
              className={cn(
                'inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition',
                ttsEnabled
                  ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                  : 'border-zinc-700 bg-zinc-900 text-zinc-400',
              )}
            >
              <Volume2 className="h-3.5 w-3.5" />
              TTS {ttsEnabled ? 'ON' : 'OFF'}
            </button>
          </div>
        </div>
      </div>

      {/* Controls */}
      <div className="flex items-center gap-2">
        {!isFinished ? (
          <button
            type="button"
            onClick={() => setIsRunning((r) => !r)}
            className={cn(
              'flex flex-1 items-center justify-center gap-2 rounded-xl py-3 text-sm font-bold transition',
              isRunning
                ? 'bg-amber-500 text-zinc-950 hover:bg-amber-400'
                : 'bg-emerald-500 text-zinc-950 hover:bg-emerald-400',
            )}
          >
            {isRunning ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
            {isRunning ? 'Pausa' : elapsedSec > 0 ? 'Riprendi 800m' : 'Avvia Prova 800m'}
          </button>
        ) : (
          <button
            type="button"
            onClick={handleSave}
            className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-500 py-3 text-sm font-bold text-zinc-950 hover:bg-emerald-400"
          >
            <Flag className="h-4 w-4" />
            Salva Risultato ({formatRaceTime(elapsedSec)})
          </button>
        )}

        {elapsedSec > 0 && !isFinished && (
          <button
            type="button"
            onClick={handleSave}
            className="rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-4 py-3 text-xs font-bold text-emerald-300 hover:bg-emerald-500/25"
          >
            Termina & Salva
          </button>
        )}

        <button
          type="button"
          onClick={handleReset}
          aria-label="Azzera cronometro"
          className="flex h-11 w-11 items-center justify-center rounded-xl border border-zinc-800 bg-zinc-950 text-zinc-300 hover:bg-zinc-800"
        >
          <RotateCcw className="h-4 w-4" />
        </button>
      </div>

      {/* Splits Table */}
      {splits.length > 0 && (
        <div className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-3">
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
            Passaggi TTS registrati
          </p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {splits.map((s) => (
              <div
                key={s.meters}
                className="rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs"
              >
                <span className="font-bold text-zinc-200">{s.meters} m</span>
                <div className="mt-0.5 flex items-baseline justify-between tabular-nums">
                  <span className="text-zinc-300">{formatRaceTime(s.elapsedSeconds)}</span>
                  <span
                    className={cn(
                      'text-[11px] font-bold',
                      s.deltaTargetSeconds <= 0 ? 'text-emerald-400' : 'text-amber-400',
                    )}
                  >
                    {s.deltaTargetSeconds > 0 ? `+${s.deltaTargetSeconds}s` : `${s.deltaTargetSeconds}s`}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
