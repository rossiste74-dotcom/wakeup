import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Gauge,
  Layers,
  Pause,
  Play,
  Repeat,
  SkipForward,
  Timer,
  Volume2,
  X,
} from 'lucide-react';
import type { PlanDaySession } from '../plan8Weeks';
import { EXERCISE_CATALOG } from '../exerciseCatalog';
import { ExercisePhaseGallery } from './ExercisePhaseGallery';
import { playCountdownBeep, playTone, speakItalian } from '../../../services/tts';
import { cn } from '../../../utils/cn';

function formatClock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

interface GuidedWorkoutPlayerProps {
  session: PlanDaySession;
  onComplete: (sessionId: string, elapsedSeconds: number) => void;
  onClose: () => void;
}

/**
 * Player full-screen con guida live:
 * - Per i blocchi di corsa: Passo target (/km), Split 200m, Cadenza (spm), Serie e Metronomo Cadenza live.
 * - Per gli esercizi fisici: Serie completate / totali, ripetizioni, recupero e schizzi originali e-Dai.
 */
export function GuidedWorkoutPlayer({
  session,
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

  const currentBlock = session.blocks[blockIndex];
  const currentExercise = currentBlock?.exerciseId
    ? EXERCISE_CATALOG[currentBlock.exerciseId]
    : undefined;

  // Reset set counter and speak cue when entering a new block
  useEffect(() => {
    setCompletedSets(0);
    if (!currentBlock || isFinished) return;
    const cueParts = [currentBlock.label];
    if (currentBlock.runPaceMinKm) cueParts.push(`Passo target ${currentBlock.runPaceMinKm}`);
    if (currentBlock.runCadenceSpm) cueParts.push(`Cadenza ${currentBlock.runCadenceSpm}`);
    if (currentBlock.sets && currentBlock.sets > 1) {
      cueParts.push(`${currentBlock.sets} serie`);
    }
    speakItalian(cueParts.join('. '));
  }, [blockIndex, currentBlock, isFinished]);

  // Main countdown timer
  useEffect(() => {
    if (isPaused || isFinished) return;
    const id = setInterval(() => {
      setElapsed((e) => e + 1);
      setRemaining((prev) => {
        if (prev <= 4 && prev > 1) playCountdownBeep(false);
        if (prev <= 1) {
          playCountdownBeep(true);
          if (blockIndex + 1 < session.blocks.length) {
            const nextIdx = blockIndex + 1;
            setBlockIndex(nextIdx);
            return session.blocks[nextIdx].durationSeconds;
          }
          setIsFinished(true);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [blockIndex, isPaused, isFinished, session.blocks]);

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

  const handleSkip = () => {
    if (blockIndex + 1 < session.blocks.length) {
      const nextIdx = blockIndex + 1;
      setBlockIndex(nextIdx);
      setRemaining(session.blocks[nextIdx].durationSeconds);
    } else {
      setIsFinished(true);
      setRemaining(0);
    }
  };

  const totalSets = currentBlock?.sets ?? 1;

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
                Durata totale: {formatClock(elapsed)}. Ottimo lavoro sulla progressione.
              </p>
              <button
                type="button"
                onClick={() => onComplete(session.id, elapsed)}
                className="mt-4 w-full rounded-xl bg-emerald-500 py-3 text-sm font-bold text-zinc-950 hover:bg-emerald-400"
              >
                Registra Seduta & Chiudi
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
              onClick={() => onComplete(session.id, Math.max(60, elapsed))}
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
