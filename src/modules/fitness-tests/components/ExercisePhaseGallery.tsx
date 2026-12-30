import { useEffect, useState } from 'react';
import { AlertTriangle, ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react';
import type { RankExercise } from '../exerciseCatalog';
import { cn } from '../../../utils/cn';

interface ExercisePhaseGalleryProps {
  exercise: RankExercise;
  autoCycle?: boolean;
  compact?: boolean;
}

/**
 * Mostra tutte le fasi principali di un esercizio nello stile grafico e-Dai
 * (schizzo a matita grafite su fondo bianco) con strip multi-immagine e focus fase attiva.
 */
export function ExercisePhaseGallery({
  exercise,
  autoCycle = false,
  compact = false,
}: ExercisePhaseGalleryProps) {
  const [activeIdx, setActiveIdx] = useState(0);
  const [isPlaying, setIsPlaying] = useState(autoCycle);

  useEffect(() => {
    setActiveIdx(0);
  }, [exercise.id]);

  useEffect(() => {
    if (!isPlaying || exercise.phases.length <= 1) return;
    const id = setInterval(() => {
      setActiveIdx((prev) => (prev + 1) % exercise.phases.length);
    }, 3200);
    return () => clearInterval(id);
  }, [isPlaying, exercise.phases.length]);

  const current = exercise.phases[activeIdx] ?? exercise.phases[0];
  if (!current) return null;

  return (
    <div className="space-y-2.5">
      {/* Main Active Phase Stage (white graphite card matching e-Dai) */}
      <div className="relative overflow-hidden rounded-2xl border border-zinc-800 bg-white shadow-sm">
        <div className="flex items-center justify-between border-b border-zinc-200 bg-zinc-50 px-3 py-1.5">
          <div className="flex items-center gap-2">
            <span className="rounded-md bg-zinc-900 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
              Fase {current.phaseNumber}/{exercise.phases.length}
            </span>
            <span className="text-xs font-bold text-zinc-900">{current.title}</span>
          </div>
          {exercise.phases.length > 1 && (
            <button
              type="button"
              onClick={() => setIsPlaying((p) => !p)}
              aria-label={isPlaying ? 'Pausa sequenza fasi' : 'Riproduci sequenza fasi'}
              className="inline-flex items-center gap-1 rounded-lg border border-zinc-300 bg-white px-2 py-0.5 text-[10px] font-semibold text-zinc-700 hover:bg-zinc-100"
            >
              {isPlaying ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
              {isPlaying ? 'Auto' : 'Cicla'}
            </button>
          )}
        </div>

        <div className={cn('relative flex items-center justify-center bg-white p-2', compact ? 'h-44' : 'h-56')}>
          <img
            src={current.image}
            alt={`${exercise.name} — Fase ${current.phaseNumber}: ${current.title}`}
            className="max-h-full max-w-full object-contain"
          />

          {exercise.phases.length > 1 && (
            <>
              <button
                type="button"
                onClick={() =>
                  setActiveIdx((prev) => (prev - 1 + exercise.phases.length) % exercise.phases.length)
                }
                aria-label="Fase precedente"
                className="absolute left-2 top-1/2 -translate-y-1/2 flex h-8 w-8 items-center justify-center rounded-full border border-zinc-300 bg-white/90 text-zinc-800 shadow-sm hover:bg-zinc-100"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setActiveIdx((prev) => (prev + 1) % exercise.phases.length)}
                aria-label="Fase successiva"
                className="absolute right-2 top-1/2 -translate-y-1/2 flex h-8 w-8 items-center justify-center rounded-full border border-zinc-300 bg-white/90 text-zinc-800 shadow-sm hover:bg-zinc-100"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </>
          )}
        </div>

        <div className="border-t border-zinc-200 bg-zinc-50 px-3 py-2 text-left">
          <p className="text-xs font-medium text-zinc-800">{current.cue}</p>
          {current.noRepWarning && (
            <p className="mt-1 flex items-center gap-1.5 text-[11px] font-semibold text-rose-700">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              <span>{current.noRepWarning}</span>
            </p>
          )}
        </div>
      </div>

      {/* Multi-Phase Thumbnail Strip (shows all phases simultaneously) */}
      {exercise.phases.length > 1 && (
        <div
          className={cn(
            'grid gap-2',
            exercise.phases.length === 2
              ? 'grid-cols-2'
              : exercise.phases.length === 4
                ? 'grid-cols-2 sm:grid-cols-4'
                : 'grid-cols-3',
          )}
        >
          {exercise.phases.map((phase, idx) => {
            const active = idx === activeIdx;
            return (
              <button
                key={phase.phaseNumber}
                type="button"
                onClick={() => {
                  setIsPlaying(false);
                  setActiveIdx(idx);
                }}
                className={cn(
                  'group overflow-hidden rounded-xl border bg-white text-left transition',
                  active
                    ? 'border-emerald-500 ring-2 ring-emerald-500/30'
                    : 'border-zinc-700/80 opacity-80 hover:opacity-100',
                )}
              >
                <div className="flex h-16 items-center justify-center bg-white p-1">
                  <img
                    src={phase.image}
                    alt={`Anteprima Fase ${phase.phaseNumber}`}
                    className="max-h-full max-w-full object-contain"
                  />
                </div>
                <div
                  className={cn(
                    'truncate px-2 py-1 text-[10px] font-bold',
                    active ? 'bg-emerald-600 text-white' : 'bg-zinc-900 text-zinc-300',
                  )}
                >
                  F{phase.phaseNumber}: {phase.title}
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Structured Technical Execution Phases Checklist */}
      {exercise.executionSteps && exercise.executionSteps.length > 0 && (
        <div className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-3">
          <p className="mb-2 text-[10px] font-bold uppercase tracking-wider text-zinc-400">
            Fasi Tecniche Regolamentari
          </p>
          <ol className="space-y-1.5">
            {exercise.executionSteps.map((s) => (
              <li key={s.step} className="flex items-start gap-2 text-xs">
                <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-emerald-500/20 text-[10px] font-bold text-emerald-400">
                  {s.step}
                </span>
                <div>
                  <span className="font-bold text-zinc-200">{s.title}: </span>
                  <span className="text-zinc-400">{s.detail}</span>
                </div>
              </li>
            ))}
          </ol>
        </div>
      )}
    </div>
  );
}
