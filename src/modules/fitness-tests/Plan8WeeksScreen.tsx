import { useMemo, useState } from 'react';
import {
  Activity,
  BookOpenCheck,
  Calendar,
  CheckCircle2,
  Gauge,
  Layers,
  Play,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import type { FitnessBaseline } from '../../types/domain';
import { useAppState } from '../../state/AppStateContext';
import {
  buildWeekPlan,
  computeTrainingPaces,
  getMesocycleForWeek,
  MESOCYCLES,
  TOTAL_PLAN_WEEKS,
  type PlanDaySession,
} from './plan8Weeks';
import { EXERCISE_CATALOG } from './exerciseCatalog';
import { GuidedWorkoutPlayer } from './components/GuidedWorkoutPlayer';
import { formatRaceTime } from './components/Run800Tracker';
import { cn } from '../../utils/cn';

export function Plan8WeeksScreen() {
  const {
    school,
    userConfig,
    updateUserConfig,
    readiness,
    fitnessSessions,
    completedPlanDays,
    markPlanDayCompleted,
    setTab,
  } = useAppState();

  const [activePlayer, setActivePlayer] = useState<PlanDaySession | null>(null);
  const [editBaseline, setEditBaseline] = useState(false);

  const tests = school.proveFisiche[userConfig.gender] ?? [];
  const week = Math.max(1, Math.min(TOTAL_PLAN_WEEKS, userConfig.currentWeek));
  const activeMesocycle = getMesocycleForWeek(week);

  // Derive effective physical baseline from user calibration OR best recorded test sessions
  const effectiveBaseline: FitnessBaseline = useMemo(() => {
    const defaultRun = tests.find((t) => t.code === 'RUN_800')?.minPassThreshold ?? 230;
    const defaultPush = tests.find((t) => t.code === 'PUSHUP')?.minPassThreshold ?? 8;
    const defaultSit = tests.find((t) => t.code === 'SITUP')?.minPassThreshold ?? 14;

    let bestRun = userConfig.fitnessBaseline?.current800mSec ?? defaultRun;
    let bestPush = userConfig.fitnessBaseline?.currentPushups ?? defaultPush;
    let bestSit = userConfig.fitnessBaseline?.currentSitups ?? defaultSit;

    for (const s of fitnessSessions) {
      if (s.exerciseType === 'RUN_800' && s.validRepsCount >= 800) {
        bestRun = Math.min(bestRun, s.totalRepsOrTime);
      } else if (s.exerciseType === 'PUSHUP') {
        bestPush = Math.max(bestPush, s.validRepsCount);
      } else if (s.exerciseType === 'SITUP') {
        bestSit = Math.max(bestSit, s.validRepsCount);
      }
    }

    return {
      current800mSec: bestRun,
      currentPushups: bestPush,
      currentSitups: bestSit,
    };
  }, [userConfig.fitnessBaseline, fitnessSessions, tests]);

  const paces = useMemo(
    () => computeTrainingPaces(week, effectiveBaseline, tests, readiness.zone),
    [week, effectiveBaseline, tests, readiness.zone],
  );

  const weekSessions = useMemo(
    () => buildWeekPlan(week, readiness, { baseline: effectiveBaseline, tests }),
    [week, readiness, effectiveBaseline, tests],
  );

  const readinessBannerStyle =
    readiness.zone === 'GREEN'
      ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
      : readiness.zone === 'AMBER'
        ? 'border-amber-400/30 bg-amber-400/10 text-amber-300'
        : 'border-rose-500/30 bg-rose-500/10 text-rose-300';

  const updateBaselineField = (patch: Partial<FitnessBaseline>) => {
    updateUserConfig({
      fitnessBaseline: {
        ...effectiveBaseline,
        ...patch,
      },
    });
  };

  return (
    <div className="space-y-4">
      {/* Stato Fisico Attuale & Passi/Cadenza Calcolati */}
      <section className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-400">
              <Activity className="h-3.5 w-3.5" />
              Stato Fisico & Ritmi Calibrati (S{week})
            </p>
            <h2 className="mt-0.5 text-sm font-extrabold text-zinc-100">{paces.levelLabel}</h2>
            <p className="text-[11px] text-zinc-400">
              Progressione verso le prove dopo maggio · Target S{week}:{' '}
              <strong className="text-zinc-200">{formatRaceTime(paces.weekTarget800Sec)}</strong>{' '}
              (Max bando {formatRaceTime(paces.target800Sec)})
            </p>
          </div>
          <button
            type="button"
            onClick={() => setEditBaseline((v) => !v)}
            className="inline-flex items-center gap-1 rounded-xl border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-[11px] font-bold text-zinc-200 hover:bg-zinc-800"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            {editBaseline ? 'Chiudi' : 'Calibra'}
          </button>
        </div>

        {/* Live Computed Paces & Cadence Summary */}
        <div className="mt-3 grid grid-cols-3 gap-2 rounded-xl border border-zinc-800 bg-zinc-950/70 p-2.5 text-center">
          <div>
            <p className="text-[10px] uppercase text-zinc-500">Fondo Z2</p>
            <p className="mt-0.5 text-xs font-black tabular-nums text-zinc-100">
              {paces.z2PaceMinKm.split('–')[0].trim()}
            </p>
            <p className="text-[10px] text-zinc-500">{paces.z2Cadence}</p>
          </div>
          <div className="border-x border-zinc-800">
            <p className="text-[10px] uppercase text-zinc-500">Ritmo 800m</p>
            <p className="mt-0.5 text-xs font-black tabular-nums text-emerald-400">
              {paces.racePaceMinKm}
            </p>
            <p className="text-[10px] text-emerald-400/80">{paces.raceSplit200Sec}" / 200m</p>
          </div>
          <div>
            <p className="text-[10px] uppercase text-zinc-500">Cadenza Gara</p>
            <p className="mt-0.5 text-xs font-black tabular-nums text-sky-400">
              {paces.raceCadence}
            </p>
            <p className="text-[10px] text-zinc-500">
              Push {effectiveBaseline.currentPushups} · Sit {effectiveBaseline.currentSitups}
            </p>
          </div>
        </div>

        {editBaseline && (
          <div className="mt-3 grid grid-cols-3 gap-2 rounded-xl border border-zinc-800 bg-zinc-950 p-3">
            <div>
              <label htmlFor="base-800" className="text-[10px] font-bold text-zinc-400">
                800m attuali (sec)
              </label>
              <input
                id="base-800"
                type="number"
                min={140}
                max={360}
                value={effectiveBaseline.current800mSec}
                onChange={(e) =>
                  updateBaselineField({ current800mSec: Number(e.target.value) || 230 })
                }
                className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-xs font-bold text-zinc-100"
              />
            </div>
            <div>
              <label htmlFor="base-push" className="text-[10px] font-bold text-zinc-400">
                Piegamenti max
              </label>
              <input
                id="base-push"
                type="number"
                min={1}
                max={80}
                value={effectiveBaseline.currentPushups}
                onChange={(e) =>
                  updateBaselineField({ currentPushups: Number(e.target.value) || 8 })
                }
                className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-xs font-bold text-zinc-100"
              />
            </div>
            <div>
              <label htmlFor="base-sit" className="text-[10px] font-bold text-zinc-400">
                Addominali max
              </label>
              <input
                id="base-sit"
                type="number"
                min={1}
                max={100}
                value={effectiveBaseline.currentSitups}
                onChange={(e) =>
                  updateBaselineField({ currentSitups: Number(e.target.value) || 14 })
                }
                className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-xs font-bold text-zinc-100"
              />
            </div>
          </div>
        )}
      </section>

      {/* 4 Mesocicli + Selettore 18 Settimane */}
      <section className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-zinc-200">
              <Calendar className="h-4 w-4 text-emerald-400" />
              Piano 4+ Mesi (18 Settimane)
            </h2>
            <p className="mt-0.5 text-xs text-zinc-400">{activeMesocycle.goal}</p>
          </div>
          <span className="shrink-0 rounded-xl border border-zinc-700 bg-zinc-950 px-2.5 py-1 text-xs font-bold text-emerald-400 tabular-nums">
            {completedPlanDays.length}/{TOTAL_PLAN_WEEKS * 3}
          </span>
        </div>

        {/* 4 Mesocycle Tabs */}
        <div className="mt-3 grid grid-cols-2 gap-1.5 sm:grid-cols-4">
          {MESOCYCLES.map((m) => {
            const active = m.id === activeMesocycle.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => updateUserConfig({ currentWeek: m.weeks[0] })}
                className={cn(
                  'rounded-xl border px-2.5 py-2 text-left transition',
                  active
                    ? 'border-emerald-500 bg-emerald-500/15 text-emerald-300'
                    : 'border-zinc-800 bg-zinc-950 text-zinc-400 hover:bg-zinc-800',
                )}
              >
                <p className="truncate text-[11px] font-extrabold">{m.name.split('·')[0]}</p>
                <p className="truncate text-[10px] opacity-80">
                  S{m.weeks[0]}–S{m.weeks[m.weeks.length - 1]}
                </p>
              </button>
            );
          })}
        </div>

        {/* Weeks inside Active Mesocycle */}
        <div className="mt-2 flex gap-1.5 overflow-x-auto pb-0.5">
          {activeMesocycle.weeks.map((w) => {
            const active = w === week;
            const doneCount = [1, 2, 3].filter((d) =>
              completedPlanDays.includes(`W${w}D${d}`),
            ).length;
            return (
              <button
                key={w}
                type="button"
                onClick={() => updateUserConfig({ currentWeek: w })}
                className={cn(
                  'flex-1 min-w-[56px] rounded-xl border py-2 text-center transition',
                  active
                    ? 'border-emerald-500 bg-emerald-500/15 text-emerald-300'
                    : 'border-zinc-800 bg-zinc-950 text-zinc-400 hover:bg-zinc-800',
                )}
              >
                <p className="text-xs font-bold">Sett. {w}</p>
                <p className="text-[10px] tabular-nums opacity-75">{doneCount}/3</p>
              </button>
            );
          })}
        </div>

        {/* Dynamic Readiness Adaptation Banner (RF-03) */}
        <div className={cn('mt-3 rounded-xl border px-3 py-2.5 text-xs', readinessBannerStyle)}>
          <div className="flex items-start gap-2">
            {readiness.zone === 'RED' ? (
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
            ) : (
              <Sparkles className="mt-0.5 h-4 w-4 shrink-0" />
            )}
            <div className="flex-1">
              <p className="font-bold">
                Readiness {readiness.score}% — {readiness.label}
              </p>
              <p className="mt-0.5 opacity-90">{readiness.description}</p>
              {readiness.switchToRecoveryAndQuiz && (
                <button
                  type="button"
                  onClick={() => setTab('quiz')}
                  className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-rose-500 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-rose-400"
                >
                  <BookOpenCheck className="h-3.5 w-3.5" />
                  Apri Sessione Studio Quiz SM-2 Extra
                </button>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* 3 Structured Sessions for the Selected Week */}
      <div className="space-y-3">
        {weekSessions.map((session) => {
          const isDone = completedPlanDays.includes(session.id);
          return (
            <article
              key={session.id}
              className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4 shadow-sm"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="rounded-md bg-zinc-800 px-2 py-0.5 text-[10px] font-bold text-zinc-300">
                      {session.id}
                    </span>
                    <span className="text-[11px] font-medium text-zinc-400">
                      ~{session.estimatedMinutes} min
                    </span>
                    {isDone && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-400">
                        <CheckCircle2 className="h-3 w-3" /> Completata
                      </span>
                    )}
                  </div>
                  <h3 className="mt-1 text-sm font-bold text-zinc-100">{session.title}</h3>
                  <p className="text-xs text-zinc-400">{session.focus}</p>
                </div>

                <button
                  type="button"
                  onClick={() => setActivePlayer(session)}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-bold text-zinc-950 hover:bg-emerald-400"
                >
                  <Play className="h-3.5 w-3.5" />
                  Avvia
                </button>
              </div>

              {/* Exercise Blocks with Sets, Pace/Cadence Badges & e-Dai Sketches (physical only) */}
              <div className="mt-3 space-y-2">
                {session.blocks.map((block) => {
                  const ex = block.exerciseId ? EXERCISE_CATALOG[block.exerciseId] : undefined;
                  return (
                    <div
                      key={block.id}
                      className="rounded-xl border border-zinc-800/90 bg-zinc-950/70 p-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-semibold text-zinc-200">{block.label}</p>
                        <span className="shrink-0 text-[10px] font-semibold text-zinc-500 tabular-nums">
                          {Math.max(1, Math.round(block.durationSeconds / 60))} min
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-zinc-400">{block.detail}</p>

                      {/* Structured Metric Pills: Sets, Reps, Rest, Pace, Cadence */}
                      <div className="mt-2 flex flex-wrap gap-1.5 text-[10px] font-bold">
                        {block.sets && (
                          <span className="inline-flex items-center gap-1 rounded-md border border-zinc-700 bg-zinc-900 px-2 py-0.5 text-zinc-200">
                            <Layers className="h-3 w-3 text-emerald-400" />
                            {block.sets} {block.sets === 1 ? 'blocco' : 'serie'}
                            {block.repsLabel ? ` × ${block.repsLabel}` : ''}
                          </span>
                        )}
                        {block.restSeconds ? (
                          <span className="rounded-md border border-zinc-800 bg-zinc-900 px-2 py-0.5 text-amber-300">
                            Rec. {block.restSeconds}"
                          </span>
                        ) : null}
                        {block.runPaceMinKm && (
                          <span className="inline-flex items-center gap-1 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-emerald-300">
                            <Gauge className="h-3 w-3" />
                            Passo {block.runPaceMinKm}
                          </span>
                        )}
                        {block.runSplit200m && (
                          <span className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-emerald-200">
                            {block.runSplit200m}
                          </span>
                        )}
                        {block.runCadenceSpm && (
                          <span className="rounded-md border border-sky-500/30 bg-sky-500/10 px-2 py-0.5 text-sky-300">
                            Cadenza {block.runCadenceSpm}
                          </span>
                        )}
                      </div>

                      {ex && (
                        <div className="mt-2 flex gap-1.5 overflow-x-auto">
                          {ex.phases.map((ph) => (
                            <div
                              key={ph.phaseNumber}
                              className="flex shrink-0 items-center gap-1.5 rounded-lg border border-zinc-800 bg-white pr-2"
                            >
                              <img
                                src={ph.image}
                                alt={ph.title}
                                className="h-10 w-12 rounded-l-lg object-contain p-0.5"
                              />
                              <span className="text-[10px] font-bold text-zinc-800">
                                F{ph.phaseNumber} · {ph.title}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </article>
          );
        })}
      </div>

      {activePlayer && (
        <GuidedWorkoutPlayer
          session={activePlayer}
          onComplete={(sessionId, elapsed) => {
            markPlanDayCompleted(sessionId, activePlayer.title, elapsed);
            setActivePlayer(null);
          }}
          onClose={() => setActivePlayer(null)}
        />
      )}
    </div>
  );
}
