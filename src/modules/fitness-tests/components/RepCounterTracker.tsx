import { useEffect, useRef, useState } from 'react';
import {
  AlertOctagon,
  CheckCircle2,
  Hand,
  Pause,
  Play,
  RotateCcw,
  Timer,
} from 'lucide-react';
import type {
  FitnessSession,
  NoRepEntry,
  PhysicalTestSpec,
  StringsConfig,
} from '../../../types/domain';
import { EXERCISE_CATALOG } from '../exerciseCatalog';
import { ExercisePhaseGallery } from './ExercisePhaseGallery';
import {
  playCountdownBeep,
  playNoRepBuzz,
  playRepTone,
  speakItalian,
} from '../../../services/tts';
import { workoutLiveSession } from '../../../services/workoutLiveSession';
import { cn } from '../../../utils/cn';

interface RepCounterTrackerProps {
  spec: PhysicalTestSpec;
  readinessScore: number;
  strings: StringsConfig;
  onSaveSession: (session: FitnessSession) => void;
}

export function RepCounterTracker({
  spec,
  readinessScore,
  strings,
  onSaveSession,
}: RepCounterTrackerProps) {
  const limitSeconds = spec.timeLimitSeconds ?? 60;
  const [remaining, setRemaining] = useState(limitSeconds);
  const [isRunning, setIsRunning] = useState(false);
  const [isFinished, setIsFinished] = useState(false);
  const [validReps, setValidReps] = useState(0);
  const [noReps, setNoReps] = useState<NoRepEntry[]>([]);
  const [selectedReason, setSelectedReason] = useState(strings.noRepReasons[0]);
  const [inclineMode, setInclineMode] = useState(false);
  const [showTechnique, setShowTechnique] = useState(true);

  const lastTickMsRef = useRef<number | null>(null);
  const remainingRef = useRef<number>(limitSeconds);
  const liveStartedRef = useRef<boolean>(false);

  const exercise = EXERCISE_CATALOG[spec.code] ?? EXERCISE_CATALOG.PUSHUP;

  useEffect(() => {
    remainingRef.current = limitSeconds;
    setRemaining(limitSeconds);
    setIsRunning(false);
    setIsFinished(false);
    setValidReps(0);
    setNoReps([]);
  }, [spec.code, limitSeconds]);

  useEffect(() => {
    if (!isRunning || isFinished) {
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
      const prev = remainingRef.current;
      const next = Math.max(0, prev - deltaSec);
      remainingRef.current = next;

      if (prev > 10 && next <= 10 && next > 0) {
        speakItalian(strings.tts.tenSecondsLeft);
      }
      if (deltaSec === 1 && prev <= 4 && prev > 1) {
        playCountdownBeep(false);
      }
      if (next <= 0) {
        playCountdownBeep(true);
        speakItalian(strings.tts.timeUp);
        setIsRunning(false);
        setIsFinished(true);
      }
      setRemaining(next);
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
  }, [isRunning, isFinished, strings.tts.tenSecondsLeft, strings.tts.timeUp]);

  // Background service + Lock Screen widget sync for Rep test
  useEffect(() => {
    const active = isRunning || (remaining < limitSeconds && !isFinished);
    if (!active) {
      if (liveStartedRef.current) {
        liveStartedRef.current = false;
        void workoutLiveSession.stop();
      }
      return;
    }

    const now = Date.now();
    const elapsed = Math.max(0, limitSeconds - remaining);
    const payload = {
      workoutType: 'reps' as const,
      sessionTitle: spec.label,
      blockLabel: isRunning ? 'Prova a tempo attiva' : 'Prova in pausa',
      blockDetail: `Target max ≥ ${spec.maxPointsTarget} rip`,
      blockIndex: 1,
      totalBlocks: 1,
      remainingSeconds: remaining,
      elapsedSeconds: elapsed,
      isCountdown: true,
      isPaused: !isRunning,
      metricPrimary: `${validReps} rip valide`,
      metricSecondary: noReps.length > 0 ? `${noReps.length} no-rep` : `Idoneità ${spec.minPassThreshold}`,
      targetEndEpochMs: isRunning ? now + remaining * 1000 : null,
      sessionStartEpochMs: now - elapsed * 1000,
    };

    if (!liveStartedRef.current) {
      liveStartedRef.current = true;
      void workoutLiveSession.start(payload);
    } else {
      void workoutLiveSession.update(payload);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isRunning, isFinished, validReps, noReps.length, spec.label]);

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

  const handleValidRep = () => {
    if (!isRunning && !isFinished) setIsRunning(true);
    if (isFinished) return;
    playRepTone();
    setValidReps((r) => r + 1);
  };

  /**
   * RF-05: Registra l'esecuzione come nulla, decrementa il conteggio valido se > 0
   * e memorizza la motivazione tecnica con feedback sonoro sordo.
   */
  const handleNoRep = () => {
    if (isFinished) return;
    playNoRepBuzz();
    setValidReps((r) => Math.max(0, r - 1));
    setNoReps((prev) => [
      ...prev,
      { timestampSec: limitSeconds - remaining, reason: selectedReason },
    ]);
  };

  const handleReset = () => {
    setIsRunning(false);
    setIsFinished(false);
    remainingRef.current = limitSeconds;
    setRemaining(limitSeconds);
    setValidReps(0);
    setNoReps([]);
  };

  const handleSave = () => {
    onSaveSession({
      sessionId: `${spec.code.toLowerCase()}_${Date.now()}`,
      date: Date.now(),
      exerciseType: spec.code,
      title: `${spec.label}${inclineMode ? ' (Inclinato propedeutico)' : ''}`,
      totalRepsOrTime: validReps,
      validRepsCount: validReps,
      noRepsCount: noReps.length,
      noRepLog: noReps,
      readinessAtStart: readinessScore,
      passedThreshold: validReps >= spec.minPassThreshold,
      reachedMaxTarget: validReps >= spec.maxPointsTarget,
      notes: inclineMode
        ? 'Variante inclinata su rialzo per potenziamento iniziale'
        : `Timer ${limitSeconds}" • No-Rep: ${noReps.length}`,
    });
    handleReset();
  };

  const passed = validReps >= spec.minPassThreshold;
  const maxed = validReps >= spec.maxPointsTarget;

  return (
    <div className="space-y-4 rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <span className="inline-flex items-center gap-1 rounded-full border border-sky-500/30 bg-sky-500/10 px-2 py-0.5 text-[10px] font-bold uppercase text-sky-400">
            <Timer className="h-3 w-3" /> Timer Ufficiale {limitSeconds}" • Touch / No-Rep
          </span>
          <h3 className="mt-1 text-base font-bold text-zinc-100">{spec.label}</h3>
          <p className="text-xs text-zinc-400">
            Idoneità ≥ {spec.minPassThreshold} rip · Target Max ≥ {spec.maxPointsTarget} rip
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowTechnique((s) => !s)}
          className="rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-xs font-semibold text-zinc-200 hover:bg-zinc-800"
        >
          {showTechnique ? 'Nascondi Fasi' : 'Fasi Esercizio'}
        </button>
      </div>

      {/* Multi-Phase Graphite Illustrations */}
      {showTechnique && <ExercisePhaseGallery exercise={exercise} compact />}

      {/* Timer & Counters */}
      <div className="grid grid-cols-3 gap-2 rounded-2xl border border-zinc-800 bg-zinc-950 p-3 text-center">
        <div>
          <p className="text-[10px] font-semibold uppercase text-zinc-500">Tempo</p>
          <p
            className={cn(
              'mt-0.5 text-2xl font-black tabular-nums',
              remaining <= 10 ? 'text-rose-400' : 'text-zinc-100',
            )}
          >
            {Math.floor(remaining / 60)}:{String(remaining % 60).padStart(2, '0')}
          </p>
        </div>
        <div>
          <p className="text-[10px] font-semibold uppercase text-zinc-500">Valide</p>
          <p
            className={cn(
              'mt-0.5 text-3xl font-black tabular-nums',
              maxed ? 'text-emerald-400' : passed ? 'text-sky-400' : 'text-zinc-100',
            )}
          >
            {validReps}
          </p>
        </div>
        <div>
          <p className="text-[10px] font-semibold uppercase text-zinc-500">No-Rep</p>
          <p className="mt-0.5 text-2xl font-black tabular-nums text-rose-400">{noReps.length}</p>
        </div>
      </div>

      {/* Giant Touch / Nose Tap Target */}
      <button
        type="button"
        disabled={isFinished}
        onClick={handleValidRep}
        className="flex w-full flex-col items-center justify-center gap-1 rounded-2xl border-2 border-emerald-500/50 bg-emerald-500/15 py-6 text-emerald-300 transition active:scale-[0.98] hover:bg-emerald-500/20 disabled:opacity-40"
      >
        <Hand className="h-7 w-7" />
        <span className="text-lg font-extrabold tracking-tight">+1 RIPETIZIONE VALIDA</span>
        <span className="text-[11px] text-emerald-300/80">
          Tocca con naso / mano o fai contare dal compagno
        </span>
      </button>

      {/* No-Rep Control + Technical Reason */}
      <div className="rounded-xl border border-rose-500/30 bg-rose-500/5 p-3 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="text-[11px] font-semibold text-rose-300" htmlFor={`norep-${spec.code}`}>
            Motivazione tecnica No-Rep:
          </label>
          <select
            id={`norep-${spec.code}`}
            value={selectedReason}
            onChange={(e) => setSelectedReason(e.target.value)}
            className="w-full sm:w-auto rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-200"
          >
            {strings.noRepReasons.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </div>
        <button
          type="button"
          disabled={isFinished}
          onClick={handleNoRep}
          className="flex w-full items-center justify-center gap-2 rounded-xl border border-rose-500/50 bg-rose-500/20 py-2.5 text-xs font-bold text-rose-200 transition active:scale-[0.98] hover:bg-rose-500/30 disabled:opacity-40"
        >
          <AlertOctagon className="h-4 w-4" />
          NO-REP (−1 valida & registra errore tecnico)
        </button>
      </div>

      {/* Propedeutica Incline Toggle (Push-ups only) */}
      {spec.code === 'PUSHUP' && (
        <label className="flex items-center justify-between rounded-xl border border-zinc-800 bg-zinc-950/60 px-3 py-2 text-xs text-zinc-300">
          <span>Variante propedeutica inclinata su rialzo</span>
          <input
            type="checkbox"
            checked={inclineMode}
            onChange={(e) => setInclineMode(e.target.checked)}
            className="h-4 w-4 accent-emerald-500"
          />
        </label>
      )}

      {/* Action Buttons */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => setIsRunning((r) => !r)}
          disabled={isFinished}
          className="flex flex-1 items-center justify-center gap-2 rounded-xl border border-zinc-700 bg-zinc-950 py-2.5 text-xs font-bold text-zinc-100 hover:bg-zinc-800 disabled:opacity-40"
        >
          {isRunning ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
          {isRunning ? 'Pausa Timer' : 'Avvia Timer'}
        </button>

        <button
          type="button"
          onClick={handleSave}
          disabled={validReps === 0 && noReps.length === 0}
          className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-500 py-2.5 text-xs font-bold text-zinc-950 hover:bg-emerald-400 disabled:opacity-40"
        >
          <CheckCircle2 className="h-4 w-4" />
          Salva Prova ({validReps} rip)
        </button>

        <button
          type="button"
          onClick={handleReset}
          aria-label="Reset prova"
          className="flex h-10 w-10 items-center justify-center rounded-xl border border-zinc-800 bg-zinc-950 text-zinc-300 hover:bg-zinc-800"
        >
          <RotateCcw className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
