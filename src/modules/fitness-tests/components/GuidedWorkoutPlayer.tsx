import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Brain,
  CheckCircle2,
  Gauge,
  HeartPulse,
  Layers,
  Pause,
  Play,
  Repeat,
  SkipForward,
  Sparkles,
  Timer,
  Volume2,
  X,
} from 'lucide-react';
import type {
  AiEngineSource,
  ReadinessState,
  WorkoutBiometricsSummary,
} from '../../../types/domain';
import type { PlanDaySession } from '../plan8Weeks';
import { EXERCISE_CATALOG } from '../exerciseCatalog';
import { ExercisePhaseGallery } from './ExercisePhaseGallery';
import { playCountdownBeep, playTone, speakItalian } from '../../../services/tts';
import { healthConnectBridge } from '../../../services/healthConnectBridge';
import {
  requestLiveWorkoutCoaching,
  type LiveWorkoutCoachingAdvice,
} from '../../../services/trainingPlanAi';
import {
  advanceGuidedWorkoutByDelta,
  workoutLiveSession,
  type WorkoutLiveState,
} from '../../../services/workoutLiveSession';
import { cn } from '../../../utils/cn';

function formatClock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

function getHrZoneLabel(bpm: number | null): { label: string; color: string } {
  if (!bpm) return { label: 'In attesa sensore', color: 'text-zinc-400' };
  if (bpm < 130) return { label: 'Z1–Z2 Aerobica', color: 'text-emerald-400' };
  if (bpm < 155) return { label: 'Z2–Z3 Medio', color: 'text-sky-400' };
  if (bpm < 175) return { label: 'Z4 Soglia', color: 'text-amber-400' };
  return { label: 'Z5 Lattacido Max', color: 'text-rose-400' };
}

interface GuidedWorkoutPlayerProps {
  session: PlanDaySession;
  readiness: ReadinessState;
  daysToExam: number;
  geminiApiKey: string;
  onComplete: (
    sessionId: string,
    elapsedSeconds: number,
    workoutBiometrics?: WorkoutBiometricsSummary,
  ) => void;
  onClose: () => void;
}

/**
 * Player full-screen con guida live e coaching biometrico AI in tempo reale:
 * - Lettura live FC da Apple Salute / HealthKit (Apple Watch / fascia BLE) o inserimento rapido manuale + RPE.
 * - Micro-adattamenti AI in tempo reale (Apple Intelligence -> Gemini -> Standard) con feedback vocale TTS.
 * - Salvataggio della telemetria intra-allenamento per affinare i piani futuri.
 */
export function GuidedWorkoutPlayer({
  session,
  readiness,
  daysToExam,
  geminiApiKey,
  onComplete,
  onClose,
}: GuidedWorkoutPlayerProps) {
  const [blockIndex, setBlockIndex] = useState(0);
  const [remaining, setRemaining] = useState(session.blocks[0]?.durationSeconds ?? 60);
  const [elapsed, setElapsed] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [isFinished, setIsFinished] = useState(false);
  const [completedSets, setCompletedSets] = useState(0);
  const [metronomeOn, setMetronomeOn] = useState(false);
  const [beatPulse, setBeatPulse] = useState(false);

  // Live in-workout biometrics state
  const [liveHrBpm, setLiveHrBpm] = useState<number | null>(null);
  const [hrSourceLabel, setHrSourceLabel] = useState<string>('Sensore / Manuale');
  const [hrSamples, setHrSamples] = useState<number[]>([]);
  const [rpe, setRpe] = useState<number | null>(null);
  const [liveAdvice, setLiveAdvice] = useState<LiveWorkoutCoachingAdvice | null>(null);
  const [adviceHistory, setAdviceHistory] = useState<string[]>([]);
  const [lastAiProvider, setLastAiProvider] = useState<AiEngineSource>(
    session.aiSource ?? 'standard',
  );
  const [isCoachingLoading, setIsCoachingLoading] = useState(false);
  const autoTriggeredBlockRef = useRef<number>(-1);

  // Wall-clock refs for background-resilient timing
  const lastTickMsRef = useRef<number | null>(null);
  const blockIndexRef = useRef<number>(0);
  const remainingRef = useRef<number>(session.blocks[0]?.durationSeconds ?? 60);
  const elapsedRef = useRef<number>(0);
  const sessionStartEpochMsRef = useRef<number>(Date.now());
  const liveSessionStartedRef = useRef<boolean>(false);

  const currentBlock = session.blocks[blockIndex];
  const currentExercise = currentBlock?.exerciseId
    ? EXERCISE_CATALOG[currentBlock.exerciseId]
    : undefined;

  const hrStats = useMemo(() => {
    if (hrSamples.length === 0) {
      return { avg: liveHrBpm, max: liveHrBpm, min: liveHrBpm };
    }
    const sum = hrSamples.reduce((a, b) => a + b, 0);
    return {
      avg: Math.round(sum / hrSamples.length),
      max: Math.max(...hrSamples),
      min: Math.min(...hrSamples),
    };
  }, [hrSamples, liveHrBpm]);

  const recordHrSample = useCallback((bpm: number, source: string) => {
    const clamped = Math.max(45, Math.min(220, Math.round(bpm)));
    setLiveHrBpm(clamped);
    setHrSourceLabel(source);
    setHrSamples((prev) => [...prev.slice(-119), clamped]);
  }, []);

  // Poll Apple HealthKit / native live heart rate every 8s during workout
  useEffect(() => {
    if (isFinished || isPaused) return;
    let mounted = true;
    const pollHr = async () => {
      const reading = await healthConnectBridge.getLiveWorkoutHeartRate();
      if (!mounted || reading.bpm === null) return;
      recordHrSample(reading.bpm, reading.sourceName || 'Apple Salute Live');
    };
    void pollHr();
    const id = setInterval(() => {
      void pollHr();
    }, 8000);
    return () => {
      mounted = false;
      clearInterval(id);
    };
  }, [isFinished, isPaused, recordHrSample]);

  const triggerLiveAiCoaching = useCallback(async () => {
    if (!currentBlock || isCoachingLoading) return;
    setIsCoachingLoading(true);
    try {
      const advice = await requestLiveWorkoutCoaching({
        block: currentBlock,
        sessionTitle: session.title,
        currentHrBpm: liveHrBpm,
        avgHrBpm: hrStats.avg,
        maxHrBpm: hrStats.max,
        rpe,
        elapsedSeconds: elapsed,
        readiness,
        daysToExam,
        geminiApiKey,
      });
      setLiveAdvice(advice);
      setLastAiProvider(advice.source);
      setAdviceHistory((prev) => [...prev.slice(-5), `${currentBlock.label}: ${advice.cue}`]);
      speakItalian(advice.cue);
    } finally {
      setIsCoachingLoading(false);
    }
  }, [
    currentBlock,
    isCoachingLoading,
    session.title,
    liveHrBpm,
    hrStats.avg,
    hrStats.max,
    rpe,
    elapsed,
    readiness,
    daysToExam,
    geminiApiKey,
  ]);

  // Auto-trigger live AI coaching once per block if biometric strain crosses threshold
  useEffect(() => {
    if (isFinished || isPaused || !currentBlock) return;
    if (autoTriggeredBlockRef.current === blockIndex) return;
    const isZ2 =
      (currentBlock.zoneLabel ?? '').includes('Z2') &&
      !(currentBlock.zoneLabel ?? '').includes('Z5');
    const highStrain =
      (liveHrBpm !== null && liveHrBpm >= 182) ||
      (isZ2 && liveHrBpm !== null && liveHrBpm >= 160) ||
      (rpe !== null && rpe >= 9);
    if (highStrain) {
      autoTriggeredBlockRef.current = blockIndex;
      void triggerLiveAiCoaching();
    }
  }, [blockIndex, currentBlock, isFinished, isPaused, liveHrBpm, rpe, triggerLiveAiCoaching]);

  // Reset set counter and speak cue when entering a new block
  useEffect(() => {
    setCompletedSets(0);
    setLiveAdvice(null);
    if (!currentBlock || isFinished) return;
    const cueParts = [currentBlock.label];
    if (currentBlock.runPaceMinKm) cueParts.push(`Passo target ${currentBlock.runPaceMinKm}`);
    if (currentBlock.runCadenceSpm) cueParts.push(`Cadenza ${currentBlock.runCadenceSpm}`);
    if (currentBlock.sets && currentBlock.sets > 1) {
      cueParts.push(`${currentBlock.sets} serie`);
    }
    speakItalian(cueParts.join('. '));
  }, [blockIndex, currentBlock, isFinished]);

  // Sync refs with state
  useEffect(() => {
    blockIndexRef.current = blockIndex;
  }, [blockIndex]);

  useEffect(() => {
    remainingRef.current = remaining;
  }, [remaining]);

  useEffect(() => {
    elapsedRef.current = elapsed;
  }, [elapsed]);

  // Main wall-clock countdown timer (accurate across background & lock screen)
  useEffect(() => {
    if (isPaused || isFinished) {
      lastTickMsRef.current = null;
      return;
    }

    const syncFromClock = () => {
      const now = Date.now();
      if (lastTickMsRef.current === null) {
        lastTickMsRef.current = now;
        return;
      }
      const deltaSec = Math.floor((now - lastTickMsRef.current) / 1000);
      if (deltaSec <= 0) return;

      lastTickMsRef.current += deltaSec * 1000;
      const prevBlockIdx = blockIndexRef.current;
      const prevRemaining = remainingRef.current;

      const next = advanceGuidedWorkoutByDelta(
        session.blocks,
        prevBlockIdx,
        prevRemaining,
        elapsedRef.current,
        deltaSec,
      );

      // Play countdown beeps only for live 1s ticks
      if (deltaSec === 1) {
        if (prevRemaining <= 4 && prevRemaining > 1) {
          playCountdownBeep(false);
        } else if (prevRemaining <= 1) {
          playCountdownBeep(true);
        }
      } else if (next.isFinished || next.blockIndex !== prevBlockIdx) {
        playCountdownBeep(true);
      }

      blockIndexRef.current = next.blockIndex;
      remainingRef.current = next.remainingSeconds;
      elapsedRef.current = next.elapsedSeconds;

      setElapsed(next.elapsedSeconds);
      setRemaining(next.remainingSeconds);
      if (next.blockIndex !== prevBlockIdx) {
        setBlockIndex(next.blockIndex);
      }
      if (next.isFinished) {
        setIsFinished(true);
      }
    };

    lastTickMsRef.current = Date.now();
    const id = setInterval(syncFromClock, 1000);
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        syncFromClock();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('focus', syncFromClock);

    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('focus', syncFromClock);
    };
  }, [isPaused, isFinished, session.blocks]);

  // Build native lock screen widget / Live Activity payload
  const buildLivePayload = useCallback((): WorkoutLiveState => {
    const now = Date.now();
    const blk = session.blocks[blockIndex];
    const totalSetsForBlock = blk?.sets ?? 1;
    const metricPrimary = blk?.runPaceMinKm
      ? `Passo ${blk.runPaceMinKm}`
      : blk?.repsLabel
        ? `${Math.min(completedSets + 1, totalSetsForBlock)}/${totalSetsForBlock} · ${blk.repsLabel}`
        : `Blocco ${Math.min(blockIndex + 1, session.blocks.length)}/${session.blocks.length}`;
    const metricSecondary = liveHrBpm
      ? `${liveHrBpm} bpm`
      : blk?.runCadenceSpm
        ? `Cadenza ${blk.runCadenceSpm}`
        : blk?.zoneLabel ?? null;

    sessionStartEpochMsRef.current = now - elapsed * 1000;

    return {
      workoutType: 'guided',
      sessionTitle: session.title,
      blockLabel: blk?.label ?? 'Allenamento',
      blockDetail: blk?.detail,
      blockIndex: Math.min(blockIndex + 1, session.blocks.length),
      totalBlocks: session.blocks.length,
      remainingSeconds: remaining,
      elapsedSeconds: elapsed,
      isCountdown: true,
      isPaused,
      heartRateBpm: liveHrBpm,
      metricPrimary,
      metricSecondary,
      targetEndEpochMs: isPaused || isFinished ? null : now + remaining * 1000,
      sessionStartEpochMs: sessionStartEpochMsRef.current,
    };
  }, [
    session.blocks,
    session.title,
    blockIndex,
    completedSets,
    liveHrBpm,
    remaining,
    elapsed,
    isPaused,
    isFinished,
  ]);

  // Start / update / stop background service & lock screen widget
  useEffect(() => {
    if (isFinished) {
      if (liveSessionStartedRef.current) {
        liveSessionStartedRef.current = false;
        void workoutLiveSession.stop();
      }
      return;
    }

    const payload = buildLivePayload();
    if (!liveSessionStartedRef.current) {
      liveSessionStartedRef.current = true;
      void workoutLiveSession.start(payload);
    } else {
      void workoutLiveSession.update(payload);
    }
    // Intentionally sync on meaningful state transitions (native widget ticks timer locally)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [blockIndex, isPaused, isFinished, completedSets, liveHrBpm, session.title]);

  // Ensure native session is always stopped on unmount
  useEffect(() => {
    return () => {
      if (liveSessionStartedRef.current) {
        liveSessionStartedRef.current = false;
        void workoutLiveSession.stop();
      }
    };
  }, []);

  // Optional live cadence metronome for running blocks
  useEffect(() => {
    if (!metronomeOn || isPaused || isFinished || !currentBlock?.cadenceBpmTarget) {
      return;
    }
    const intervalMs = Math.round(60000 / currentBlock.cadenceBpmTarget);
    const id = setInterval(() => {
      playTone(920, 32, 'triangle');
      setBeatPulse((b) => !b);
    }, intervalMs);
    return () => clearInterval(id);
  }, [metronomeOn, isPaused, isFinished, currentBlock?.cadenceBpmTarget]);

  const handleSkip = useCallback(() => {
    if (blockIndexRef.current + 1 < session.blocks.length) {
      const nextIdx = blockIndexRef.current + 1;
      const nextDuration = session.blocks[nextIdx].durationSeconds;
      blockIndexRef.current = nextIdx;
      remainingRef.current = nextDuration;
      lastTickMsRef.current = Date.now();
      setBlockIndex(nextIdx);
      setRemaining(nextDuration);
    } else {
      remainingRef.current = 0;
      setIsFinished(true);
      setRemaining(0);
    }
  }, [session.blocks]);

  // Listen for Pause / Resume / Skip / Stop actions triggered from the Lock Screen widget
  useEffect(() => {
    let cleanup: (() => void) | null = null;
    void workoutLiveSession
      .addControlListener((action) => {
        if (action === 'togglePause') {
          setIsPaused((p) => !p);
        } else if (action === 'skip') {
          handleSkip();
        } else if (action === 'stop') {
          onClose();
        }
      })
      .then((fn) => {
        cleanup = fn;
      });
    return () => {
      cleanup?.();
    };
  }, [handleSkip, onClose]);

  const buildWorkoutSummary = (): WorkoutBiometricsSummary | undefined => {
    if (hrSamples.length === 0 && rpe === null && adviceHistory.length === 0) {
      return undefined;
    }
    return {
      avgHrBpm: hrStats.avg ?? undefined,
      maxHrBpm: hrStats.max ?? undefined,
      minHrBpm: hrStats.min ?? undefined,
      rpe: rpe ?? undefined,
      hrSamplesCount: hrSamples.length,
      aiLiveAdjustments: adviceHistory.length > 0 ? adviceHistory : undefined,
      aiProvider: lastAiProvider,
    };
  };

  const totalSets = currentBlock?.sets ?? 1;
  const hrZone = getHrZoneLabel(liveHrBpm);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Player allenamento ${session.title}`}
      className="fixed inset-0 z-50 flex flex-col bg-zinc-950 text-zinc-100 pt-safe pb-safe"
    >
      {/* Top Bar */}
      <div className="flex items-center justify-between border-b border-zinc-800 px-4 py-3">
        <div className="min-w-0">
          <h2 className="truncate text-sm font-bold text-zinc-100">{session.title}</h2>
          <p className="text-[11px] text-zinc-400">
            Blocco {Math.min(blockIndex + 1, session.blocks.length)} / {session.blocks.length} •{' '}
            Trascorso {formatClock(elapsed)}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Chiudi player"
          className="flex h-9 w-9 items-center justify-center rounded-xl border border-zinc-800 bg-zinc-900 text-zinc-300 hover:bg-zinc-800"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Main Content */}
      <div className="flex-1 overflow-y-auto px-4 py-4">
        <div className="mx-auto max-w-xl space-y-4">
          {isFinished ? (
            <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-6 text-center">
              <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-400" />
              <h3 className="mt-3 text-xl font-bold text-zinc-100">Seduta Completata!</h3>
              <p className="mt-1 text-sm text-zinc-300">
                Durata totale: {formatClock(elapsed)}.
                {hrStats.avg ? ` FC media ${hrStats.avg} bpm (max ${hrStats.max} bpm).` : ''}
                {rpe ? ` Sforzo RPE ${rpe}/10.` : ''}
              </p>
              <p className="mt-1 text-xs text-zinc-400">
                I dati biometrici della seduta verranno salvati per affinare i prossimi allenamenti AI.
              </p>
              <button
                type="button"
                onClick={() => onComplete(session.id, elapsed, buildWorkoutSummary())}
                className="mt-4 w-full rounded-xl bg-emerald-500 py-3 text-sm font-bold text-zinc-950 hover:bg-emerald-400"
              >
                Registra Seduta & Telemetria
              </button>
            </div>
          ) : (
            <>
              {/* Timer + Block Title */}
              <div className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4 text-center">
                <p className="text-xs font-semibold uppercase tracking-wider text-emerald-400">
                  {currentBlock?.label}
                </p>
                <p className="mt-1 text-5xl font-black tabular-nums text-zinc-100">
                  {formatClock(remaining)}
                </p>
                <p className="mt-2 text-xs text-zinc-400">{currentBlock?.detail}</p>

                {/* Sets / Reps / Rest Strip */}
                {(currentBlock?.sets || currentBlock?.repsLabel || currentBlock?.restSeconds) && (
                  <div className="mt-3 grid grid-cols-3 gap-2 rounded-xl border border-zinc-800 bg-zinc-950/70 p-2.5 text-center">
                    <div>
                      <p className="flex items-center justify-center gap-1 text-[10px] uppercase text-zinc-500">
                        <Layers className="h-3 w-3 text-emerald-400" /> Serie
                      </p>
                      <p className="text-sm font-black tabular-nums text-zinc-100">
                        {Math.min(completedSets + 1, totalSets)} / {totalSets}
                      </p>
                    </div>
                    <div className="border-x border-zinc-800">
                      <p className="flex items-center justify-center gap-1 text-[10px] uppercase text-zinc-500">
                        <Repeat className="h-3 w-3 text-sky-400" /> Target
                      </p>
                      <p className="text-sm font-black text-zinc-100">
                        {currentBlock?.repsLabel ?? '--'}
                      </p>
                    </div>
                    <div>
                      <p className="flex items-center justify-center gap-1 text-[10px] uppercase text-zinc-500">
                        <Timer className="h-3 w-3 text-amber-400" /> Rec.
                      </p>
                      <p className="text-sm font-black tabular-nums text-zinc-100">
                        {currentBlock?.restSeconds ? `${currentBlock.restSeconds}"` : '--'}
                      </p>
                    </div>
                  </div>
                )}

                {totalSets > 1 && (
                  <button
                    type="button"
                    onClick={() => setCompletedSets((c) => Math.min(totalSets, c + 1))}
                    disabled={completedSets >= totalSets}
                    className="mt-2.5 w-full rounded-xl border border-emerald-500/40 bg-emerald-500/15 py-2 text-xs font-bold text-emerald-300 hover:bg-emerald-500/25 disabled:opacity-50"
                  >
                    {completedSets >= totalSets
                      ? `Tutte le ${totalSets} serie completate ✓`
                      : `Segna Serie ${completedSets + 1}/${totalSets} completata`}
                  </button>
                )}
              </div>

              {/* LIVE BIOMETRICS & AI IN-WORKOUT COACH HUD */}
              <div className="space-y-3 rounded-2xl border border-sky-500/30 bg-zinc-900 p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-sky-400">
                    <HeartPulse className="h-4 w-4 text-rose-400" />
                    Biometria Live & Coach AI
                  </span>
                  <span className={cn('text-[10px] font-bold', hrZone.color)}>
                    {hrZone.label}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div className="rounded-xl border border-zinc-800 bg-zinc-950 p-2.5">
                    <p className="text-[10px] uppercase text-zinc-500">FC Live ({hrSourceLabel})</p>
                    <div className="mt-1 flex items-baseline justify-between">
                      <span className="text-xl font-black tabular-nums text-rose-400">
                        {liveHrBpm ? `${liveHrBpm} bpm` : '-- bpm'}
                      </span>
                      <div className="flex gap-1">
                        <button
                          type="button"
                          onClick={() => recordHrSample((liveHrBpm ?? 145) - 5, 'Manuale')}
                          className="rounded-md border border-zinc-700 bg-zinc-900 px-1.5 py-0.5 text-[10px] font-bold text-zinc-300"
                        >
                          -5
                        </button>
                        <button
                          type="button"
                          onClick={() => recordHrSample((liveHrBpm ?? 145) + 5, 'Manuale')}
                          className="rounded-md border border-zinc-700 bg-zinc-900 px-1.5 py-0.5 text-[10px] font-bold text-zinc-300"
                        >
                          +5
                        </button>
                      </div>
                    </div>
                    {hrStats.avg && (
                      <p className="mt-0.5 text-[10px] text-zinc-500">
                        Media {hrStats.avg} · Max {hrStats.max} bpm
                      </p>
                    )}
                  </div>

                  <div className="rounded-xl border border-zinc-800 bg-zinc-950 p-2.5">
                    <p className="text-[10px] uppercase text-zinc-500">Sforzo Percepito (RPE)</p>
                    <div className="mt-1.5 flex gap-1">
                      {[5, 7, 8, 9, 10].map((val) => (
                        <button
                          key={val}
                          type="button"
                          onClick={() => setRpe(val)}
                          className={cn(
                            'flex-1 rounded-md border py-1 text-[10px] font-bold transition',
                            rpe === val
                              ? 'border-sky-400 bg-sky-500/20 text-sky-200'
                              : 'border-zinc-800 bg-zinc-900 text-zinc-400',
                          )}
                        >
                          {val}
                        </button>
                      ))}
                    </div>
                    <p className="mt-1 text-[10px] text-zinc-500">
                      {rpe ? `RPE selezionato: ${rpe}/10` : 'Tocca per calibrare il carico'}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={isCoachingLoading}
                  onClick={() => void triggerLiveAiCoaching()}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-sky-400/40 bg-sky-500/15 py-2.5 text-xs font-bold text-sky-200 hover:bg-sky-500/25 disabled:opacity-50"
                >
                  <Brain className="h-4 w-4" />
                  {isCoachingLoading
                    ? 'Analisi biometrica AI in corso...'
                    : 'Adatta Blocco Live con AI & Biometria'}
                </button>

                {liveAdvice && (
                  <div className="rounded-xl border border-violet-500/30 bg-violet-500/10 p-3 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1 font-bold text-violet-200">
                        <Sparkles className="h-3.5 w-3.5" />
                        {liveAdvice.source === 'apple_intelligence'
                          ? 'Apple Intelligence Live'
                          : liveAdvice.source === 'gemini'
                            ? 'Gemini Live Coach'
                            : 'Coach Biometrico'}
                      </span>
                      <span className="rounded-md bg-zinc-950/70 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                        {liveAdvice.paceAdjustmentLabel}
                      </span>
                    </div>
                    <p className="mt-1 text-zinc-200">{liveAdvice.cue}</p>
                    {liveAdvice.extraRestSeconds > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          const nextRem = remainingRef.current + liveAdvice.extraRestSeconds;
                          remainingRef.current = nextRem;
                          setRemaining(nextRem);
                          if (liveSessionStartedRef.current && !isFinished) {
                            const payload = buildLivePayload();
                            void workoutLiveSession.update({
                              ...payload,
                              remainingSeconds: nextRem,
                              targetEndEpochMs: isPaused ? null : Date.now() + nextRem * 1000,
                            });
                          }
                        }}
                        className="mt-2 rounded-lg bg-emerald-500 px-3 py-1 text-[11px] font-bold text-zinc-950 hover:bg-emerald-400"
                      >
                        Applica +{liveAdvice.extraRestSeconds}" al timer
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* LIVE RUNNING PACE & CADENCE HUD (no exercise images for running) */}
              {currentBlock?.isRunning && (
                <div className="space-y-3 rounded-2xl border border-emerald-500/30 bg-zinc-900 p-4">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-emerald-400">
                      <Gauge className="h-4 w-4" />
                      Guida Ritmo & Cadenza Live
                    </span>
                    {currentBlock.zoneLabel && (
                      <span className="rounded-md bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                        {currentBlock.zoneLabel}
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="rounded-xl border border-zinc-800 bg-zinc-950 p-3">
                      <p className="text-[10px] uppercase text-zinc-500">Passo Target</p>
                      <p className="mt-0.5 text-lg font-black tabular-nums text-emerald-400">
                        {currentBlock.runPaceMinKm ?? '--'}
                      </p>
                      {currentBlock.runSplit200m && (
                        <p className="mt-0.5 text-[11px] font-semibold text-zinc-400">
                          Split: {currentBlock.runSplit200m}
                        </p>
                      )}
                    </div>

                    <div className="rounded-xl border border-zinc-800 bg-zinc-950 p-3">
                      <p className="text-[10px] uppercase text-zinc-500">Cadenza Target</p>
                      <p className="mt-0.5 text-lg font-black tabular-nums text-sky-400">
                        {currentBlock.runCadenceSpm ?? '--'}
                      </p>
                      <p className="mt-0.5 text-[11px] text-zinc-400">passi / minuto</p>
                    </div>
                  </div>

                  {currentBlock.cadenceBpmTarget && (
                    <button
                      type="button"
                      onClick={() => setMetronomeOn((m) => !m)}
                      className={cn(
                        'flex w-full items-center justify-center gap-2 rounded-xl border py-2.5 text-xs font-bold transition',
                        metronomeOn
                          ? 'border-sky-400 bg-sky-500/20 text-sky-200'
                          : 'border-zinc-700 bg-zinc-950 text-zinc-300 hover:bg-zinc-800',
                      )}
                    >
                      <span
                        className={cn(
                          'h-2.5 w-2.5 rounded-full transition-transform',
                          metronomeOn
                            ? beatPulse
                              ? 'scale-125 bg-sky-400'
                              : 'scale-90 bg-sky-600'
                            : 'bg-zinc-600',
                        )}
                      />
                      <Volume2 className="h-4 w-4" />
                      {metronomeOn
                        ? `Metronomo Cadenza ATTIVO (${currentBlock.cadenceBpmTarget} spm)`
                        : `Attiva Metronomo Cadenza (${currentBlock.cadenceBpmTarget} spm)`}
                    </button>
                  )}
                </div>
              )}

              {/* Original e-Dai Exercise Sketches (physical exercises only) */}
              {currentExercise && (
                <ExercisePhaseGallery exercise={currentExercise} autoCycle />
              )}
            </>
          )}
        </div>
      </div>

      {/* Bottom Controls */}
      {!isFinished && (
        <div className="border-t border-zinc-800 bg-zinc-950/95 px-4 py-3">
          <div className="mx-auto flex max-w-xl items-center gap-2">
            <button
              type="button"
              onClick={() => setIsPaused((p) => !p)}
              className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-500 py-3 text-sm font-bold text-zinc-950 hover:bg-emerald-400"
            >
              {isPaused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
              {isPaused ? 'Riprendi' : 'Pausa'}
            </button>
            <button
              type="button"
              onClick={handleSkip}
              className="flex items-center justify-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-900 px-4 py-3 text-xs font-bold text-zinc-200 hover:bg-zinc-800"
            >
              <SkipForward className="h-4 w-4" />
              Salta
            </button>
            <button
              type="button"
              onClick={() =>
                onComplete(session.id, Math.max(60, elapsed), buildWorkoutSummary())
              }
              className="rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-4 py-3 text-xs font-bold text-emerald-300"
            >
              Completa
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
