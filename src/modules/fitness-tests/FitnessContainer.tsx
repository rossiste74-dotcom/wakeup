import { useState } from 'react';
import { Award, BookOpen, CheckCircle2, Dumbbell, Footprints, Ruler } from 'lucide-react';
import type { ExerciseCode, FitnessSession, PhysicalTestSpec } from '../../types/domain';
import { useAppState } from '../../state/AppStateContext';
import { EXERCISE_CATALOG, EXERCISE_LIST } from './exerciseCatalog';
import { ExercisePhaseGallery } from './components/ExercisePhaseGallery';
import { formatRaceTime, Run800Tracker } from './components/Run800Tracker';
import { RepCounterTracker } from './components/RepCounterTracker';
import { cn } from '../../utils/cn';

export function FitnessContainer() {
  const {
    school,
    userConfig,
    readiness,
    strings,
    fitnessSessions,
    addFitnessSession,
  } = useAppState();

  const tests: PhysicalTestSpec[] = school.proveFisiche[userConfig.gender] ?? [];
  const [selectedCode, setSelectedCode] = useState<ExerciseCode>('RUN_800');
  const [subView, setSubView] = useState<'tests' | 'library'>('tests');
  const [manualCm, setManualCm] = useState('120');
  const [selectedLibId, setSelectedLibId] = useState(EXERCISE_LIST[0].id);

  const activeSpec = tests.find((t) => t.code === selectedCode) ?? tests[0];

  const handleSaveManualHighJump = () => {
    if (!activeSpec) return;
    const cm = Math.max(50, Math.min(240, Number(manualCm) || 0));
    const session: FitnessSession = {
      sessionId: `hj_${Date.now()}`,
      date: Date.now(),
      exerciseType: 'HIGH_JUMP',
      title: activeSpec.label,
      totalRepsOrTime: cm,
      validRepsCount: cm,
      noRepsCount: 0,
      readinessAtStart: readiness.score,
      passedThreshold: cm >= activeSpec.minPassThreshold,
      reachedMaxTarget: cm >= activeSpec.maxPointsTarget,
      notes: `Quota validata: ${cm} cm`,
    };
    addFitnessSession(session);
  };

  return (
    <div className="space-y-4">
      {/* Sub-navigation: Prove Ufficiali vs Libreria Fasi Tecniche */}
      <div className="grid grid-cols-2 gap-2 rounded-2xl border border-zinc-800 bg-zinc-900 p-1.5">
        <button
          type="button"
          onClick={() => setSubView('tests')}
          className={cn(
            'flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-bold transition',
            subView === 'tests'
              ? 'bg-emerald-500 text-zinc-950'
              : 'text-zinc-400 hover:text-zinc-200',
          )}
        >
          <Footprints className="h-4 w-4" />
          Prove Bando Attive
        </button>
        <button
          type="button"
          onClick={() => setSubView('library')}
          className={cn(
            'flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-bold transition',
            subView === 'library'
              ? 'bg-emerald-500 text-zinc-950'
              : 'text-zinc-400 hover:text-zinc-200',
          )}
        >
          <BookOpen className="h-4 w-4" />
          Tecnica & Fasi ({EXERCISE_LIST.length})
        </button>
      </div>

      {subView === 'tests' ? (
        <>
          {/* Readiness Adaptation Alert */}
          {readiness.switchToRecoveryAndQuiz && (
            <div className="rounded-2xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">
              <p className="font-bold">Readiness ROSSA ({readiness.score}%)</p>
              <p className="mt-0.5 text-rose-200/90">
                Evita massimali lattacidi oggi: preferisci mobilità defaticante (tab Piano 8 Sett.) e ripasso quiz SM-2.
              </p>
            </div>
          )}

          {/* Selector Pills for School/Gender Physical Tests */}
          <div className="flex gap-2 overflow-x-auto pb-1">
            {tests.map((t) => {
              const active = activeSpec?.code === t.code;
              return (
                <button
                  key={t.code}
                  type="button"
                  onClick={() => setSelectedCode(t.code)}
                  className={cn(
                    'shrink-0 rounded-xl border px-3 py-2 text-left transition',
                    active
                      ? 'border-emerald-500 bg-emerald-500/15 text-emerald-300'
                      : 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:bg-zinc-800',
                  )}
                >
                  <p className="text-xs font-bold">{t.label}</p>
                  <p className="text-[10px] text-zinc-400">
                    {t.mandatory ? 'Obbligatoria' : 'Incrementale'} ·{' '}
                    {t.unit === 'seconds'
                      ? `≤ ${formatRaceTime(t.minPassThreshold)}`
                      : `≥ ${t.minPassThreshold} ${t.unit}`}
                  </p>
                </button>
              );
            })}
          </div>

          {/* Active Tracker Component */}
          {activeSpec?.trackingMode === 'GPS_TTS' && (
            <Run800Tracker
              spec={activeSpec}
              readinessScore={readiness.score}
              strings={strings}
              onSaveSession={addFitnessSession}
            />
          )}

          {(activeSpec?.trackingMode === 'SENSOR_OR_TOUCH_NO_REP' ||
            activeSpec?.trackingMode === 'TIMER_TOUCH_NO_REP') && (
            <RepCounterTracker
              spec={activeSpec}
              readinessScore={readiness.score}
              strings={strings}
              onSaveSession={addFitnessSession}
            />
          )}

          {activeSpec?.trackingMode === 'MANUAL_ENTRY' && (
            <div className="space-y-4 rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
              <div>
                <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[10px] font-bold uppercase text-amber-400">
                  <Ruler className="h-3 w-3" /> Inserimento Manuale Validato
                </span>
                <h3 className="mt-1 text-base font-bold text-zinc-100">{activeSpec.label}</h3>
                <p className="text-xs text-zinc-400">
                  Idoneità ≥ {activeSpec.minPassThreshold} cm · Target Max ≥ {activeSpec.maxPointsTarget} cm
                </p>
              </div>

              <ExercisePhaseGallery exercise={EXERCISE_CATALOG.HIGH_JUMP} compact />

              <div className="flex items-end gap-2">
                <div className="flex-1">
                  <label htmlFor="hj-cm" className="text-xs font-semibold text-zinc-300">
                    Quota raggiunta (cm)
                  </label>
                  <input
                    id="hj-cm"
                    type="number"
                    min={60}
                    max={220}
                    value={manualCm}
                    onChange={(e) => setManualCm(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2.5 text-sm font-bold text-zinc-100"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleSaveManualHighJump}
                  className="rounded-xl bg-emerald-500 px-5 py-2.5 text-sm font-bold text-zinc-950 hover:bg-emerald-400"
                >
                  Salva Quota
                </button>
              </div>
            </div>
          )}

          {/* Recent Fitness Sessions Log */}
          <section className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
            <h3 className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-zinc-400">
              <Award className="h-4 w-4 text-emerald-400" />
              Storico Prove Registrate ({fitnessSessions.length})
            </h3>
            {fitnessSessions.length === 0 ? (
              <p className="text-xs text-zinc-500">
                Nessuna prova ancora registrata. Completa una simulazione sopra per tracciare i tuoi progressi verso i target del bando.
              </p>
            ) : (
              <div className="space-y-2">
                {fitnessSessions.slice(0, 8).map((s) => (
                  <div
                    key={s.sessionId}
                    className="flex items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-zinc-950/70 px-3 py-2.5"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-xs font-bold text-zinc-100">{s.title}</p>
                      <p className="text-[11px] text-zinc-500">
                        {new Date(s.date).toLocaleDateString('it-IT', {
                          day: '2-digit',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}{' '}
                        · Readiness {s.readinessAtStart}%
                        {s.noRepsCount > 0 ? ` · ${s.noRepsCount} No-Rep` : ''}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-sm font-black tabular-nums text-zinc-100">
                        {s.exerciseType === 'RUN_800'
                          ? formatRaceTime(s.totalRepsOrTime)
                          : s.exerciseType === 'HIGH_JUMP'
                            ? `${s.totalRepsOrTime} cm`
                            : `${s.validRepsCount} rip`}
                      </p>
                      {s.passedThreshold !== undefined && (
                        <span
                          className={cn(
                            'inline-flex items-center gap-0.5 text-[10px] font-bold',
                            s.reachedMaxTarget
                              ? 'text-emerald-400'
                              : s.passedThreshold
                                ? 'text-sky-400'
                                : 'text-amber-400',
                          )}
                        >
                          <CheckCircle2 className="h-3 w-3" />
                          {s.reachedMaxTarget
                            ? 'Target Max'
                            : s.passedThreshold
                              ? 'Idoneo'
                              : 'Sotto soglia'}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      ) : (
        /* Exercise Technique Library with Multi-Phase e-Dai Sketches */
        <div className="space-y-4">
          <div className="flex gap-2 overflow-x-auto pb-1">
            {EXERCISE_LIST.map((ex) => (
              <button
                key={ex.id}
                type="button"
                onClick={() => setSelectedLibId(ex.id)}
                className={cn(
                  'shrink-0 rounded-xl border px-3 py-2 text-xs font-bold transition',
                  selectedLibId === ex.id
                    ? 'border-emerald-500 bg-emerald-500/15 text-emerald-300'
                    : 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:bg-zinc-800',
                )}
              >
                {ex.name}
              </button>
            ))}
          </div>

          {(() => {
            const selectedEx = EXERCISE_CATALOG[selectedLibId] ?? EXERCISE_LIST[0];
            return (
              <div className="space-y-3 rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="inline-flex items-center gap-1 rounded-md bg-zinc-800 px-2 py-0.5 text-[10px] font-bold uppercase text-zinc-300">
                      <Dumbbell className="h-3 w-3 text-emerald-400" />
                      {selectedEx.phases.length} Fasi Illustrate
                    </span>
                    <h3 className="mt-1 text-base font-bold text-zinc-100">{selectedEx.name}</h3>
                    <p className="mt-0.5 text-xs text-zinc-400">{selectedEx.summary}</p>
                  </div>
                </div>
                <ExercisePhaseGallery exercise={selectedEx} />
              </div>
            );
          })()}
        </div>
      )}
    </div>
  );
}
