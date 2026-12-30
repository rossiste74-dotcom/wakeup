import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Award,
  BatteryCharging,
  BookOpenCheck,
  Clock,
  Footprints,
  HeartPulse,
  Moon,
  ShieldCheck,
  TrendingUp,
} from 'lucide-react';
import { useAppState } from '../../state/AppStateContext';
import { healthConnectBridge } from '../../services/healthConnectBridge';
import { buildReadinessTimeline24h } from '../../services/readiness';
import { getDueSm2QuestionIds } from '../study-quizzes/engines/sm2Engine';
import { formatRaceTime } from '../fitness-tests/components/Run800Tracker';
import { cn } from '../../utils/cn';

function buildSmoothPath(points: Array<{ x: number; y: number }>): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  for (let i = 1; i < points.length; i++) {
    const prev = points[i - 1];
    const curr = points[i];
    const cx = ((prev.x + curr.x) / 2).toFixed(1);
    d += ` Q ${prev.x.toFixed(1)} ${prev.y.toFixed(1)}, ${cx} ${((prev.y + curr.y) / 2).toFixed(1)}`;
  }
  const last = points[points.length - 1];
  d += ` L ${last.x.toFixed(1)} ${last.y.toFixed(1)}`;
  return d;
}

function computeCountdown(targetIso: string, nowMs: number) {
  const targetMs = new Date(`${targetIso}T08:00:00`).getTime();
  const diff = Math.max(0, targetMs - nowMs);
  const days = Math.floor(diff / (24 * 3600 * 1000));
  const hours = Math.floor((diff % (24 * 3600 * 1000)) / (3600 * 1000));
  const minutes = Math.floor((diff % (3600 * 1000)) / (60 * 1000));
  return { days, hours, minutes, isPast: targetMs <= nowMs };
}

export function DashboardScreen() {
  const {
    school,
    userConfig,
    readiness,
    fitnessSessions,
    sm2Logs,
    examResults,
    weeklyOfficialChecks,
    completedPlanDays,
    strings,
    healthPermissionsRequired,
    healthSyncNotice,
    connectHealthConnect,
    setTab,
  } = useAppState();

  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);

  const countdown = computeCountdown(userConfig.targetDateConcorso, nowMs);
  const dueSm2Count = useMemo(() => getDueSm2QuestionIds(sm2Logs).length, [sm2Logs]);
  const tests = school.proveFisiche[userConfig.gender] ?? [];

  const sessions7d = useMemo(
    () => fitnessSessions.filter((s) => nowMs - s.date <= 7 * 24 * 3600 * 1000).length,
    [fitnessSessions, nowMs],
  );

  const timeline24h = useMemo(
    () => buildReadinessTimeline24h(readiness.score, sessions7d),
    [readiness.score, sessions7d],
  );

  const recoveryColor =
    readiness.zone === 'GREEN'
      ? 'text-emerald-400'
      : readiness.zone === 'AMBER'
        ? 'text-amber-400'
        : 'text-rose-400';

  const recoveryStroke =
    readiness.zone === 'GREEN'
      ? '#10b981'
      : readiness.zone === 'AMBER'
        ? '#fbbf24'
        : '#f43f5e';

  const readinessBanner =
    readiness.zone === 'GREEN'
      ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
      : readiness.zone === 'AMBER'
        ? 'border-amber-400/30 bg-amber-400/10 text-amber-300'
        : 'border-rose-500/30 bg-rose-500/10 text-rose-300';

  // SVG chart geometry (inherited from e-Dai BatteryHeroCard)
  const W = 320;
  const H = 108;
  const padL = 26;
  const padR = 10;
  const padT = 10;
  const padB = 20;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const toX = (i: number) =>
    padL + (timeline24h.length > 1 ? (i / (timeline24h.length - 1)) * plotW : plotW);
  const toY = (val: number) => padT + ((100 - Math.max(0, Math.min(100, val))) / 100) * plotH;

  const recCoords = timeline24h.map((p, i) => ({ x: toX(i), y: toY(p.recoveryScore) }));
  const loadCoords = timeline24h.map((p, i) => ({ x: toX(i), y: toY(p.loadScore) }));
  const recLine = buildSmoothPath(recCoords);
  const loadLine = buildSmoothPath(loadCoords);
  const recArea =
    recCoords.length > 1
      ? `${recLine} L ${recCoords[recCoords.length - 1].x.toFixed(1)} ${(padT + plotH).toFixed(1)} L ${recCoords[0].x.toFixed(1)} ${(padT + plotH).toFixed(1)} Z`
      : '';

  const tickIndices = [0, 6, 12, 18, 24].filter((idx) => idx < timeline24h.length);

  // Best recorded physical performance per exercise
  const bestByCode = useMemo(() => {
    const map: Record<string, number | undefined> = {};
    for (const s of fitnessSessions) {
      if (s.exerciseType === 'PLAN_WORKOUT') continue;
      const prev = map[s.exerciseType];
      if (s.exerciseType === 'RUN_800') {
        if (prev === undefined || s.totalRepsOrTime < prev) map[s.exerciseType] = s.totalRepsOrTime;
      } else {
        if (prev === undefined || s.validRepsCount > prev) map[s.exerciseType] = s.validRepsCount;
      }
    }
    return map;
  }, [fitnessSessions]);

  // Quiz accuracy across simulations + weekly official checks
  const avgQuizPct = useMemo(() => {
    const allScores = [
      ...examResults.map((r) => ({ net: r.netScore, max: r.maxScore })),
      ...weeklyOfficialChecks.map((c) => ({ net: c.netScore, max: c.maxScore })),
    ];
    if (allScores.length === 0) return null;
    const sumPct = allScores.reduce(
      (s, x) => s + Math.max(0, Math.min(100, (x.net / Math.max(1, x.max)) * 100)),
      0,
    );
    return Math.round(sumPct / allScores.length);
  }, [examResults, weeklyOfficialChecks]);

  const currentWeekOfficialDone = useMemo(
    () => weeklyOfficialChecks.some((c) => c.weekNumber === userConfig.currentWeek),
    [weeklyOfficialChecks, userConfig.currentWeek],
  );

  return (
    <div className="space-y-4">
      {/* RF-02: Countdown Hero Card synced to targetDateConcorso */}
      <section className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-400">
              {school.force} · {school.city}
            </p>
            <h1 className="mt-0.5 text-base font-extrabold text-zinc-100">{school.name}</h1>
            <p className="text-xs text-zinc-400">
              Indirizzo {userConfig.classTarget === 'SCIENTIFICO' ? 'Scientifico STEM' : 'Classico'} · Contingente{' '}
              {userConfig.gender === 'F' ? 'Femminile (F)' : 'Maschile (M)'}
            </p>
          </div>
          <span className="inline-flex items-center gap-1 rounded-full border border-zinc-700 bg-zinc-950 px-2.5 py-1 text-[11px] font-semibold text-zinc-300">
            <Clock className="h-3.5 w-3.5 text-emerald-400" />
            {userConfig.targetDateConcorso}
          </span>
        </div>

        <div className="mt-3 grid grid-cols-3 gap-2 rounded-xl border border-zinc-800/90 bg-zinc-950/70 p-3 text-center">
          <div>
            <p className="text-2xl font-black tabular-nums text-emerald-400">{countdown.days}</p>
            <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
              Giorni
            </p>
          </div>
          <div className="border-x border-zinc-800">
            <p className="text-2xl font-black tabular-nums text-zinc-100">{countdown.hours}</p>
            <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">Ore</p>
          </div>
          <div>
            <p className="text-2xl font-black tabular-nums text-zinc-100">{countdown.minutes}</p>
            <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
              Minuti
            </p>
          </div>
        </div>
      </section>

      {/* e-Dai Inherited: Batteria Biologica & Readiness Hub */}
      <section className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4 shadow-sm">
        {(healthPermissionsRequired || healthSyncNotice) && (
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-sky-500/30 bg-sky-500/10 px-3 py-2.5 text-xs text-sky-200">
            <span className="flex-1">
              {healthSyncNotice ??
                `Connetti ${healthConnectBridge.getHealthProviderName()} per leggere HRV, sonno e RHR reali.`}
            </span>
            <button
              type="button"
              onClick={() => void connectHealthConnect()}
              className="shrink-0 rounded-lg bg-sky-500 px-3 py-1.5 text-[11px] font-bold text-zinc-950 hover:bg-sky-400"
            >
              Connetti {healthConnectBridge.isIOS() ? 'Apple Salute' : 'Health Connect'}
            </button>
          </div>
        )}

        <div className="mb-3 flex items-center justify-between">
          <div>
            <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Batteria di Recupero & Readiness
            </h2>
            <p className="text-[11px] text-zinc-500">
              Health Connect / HealthKit · Adattamento automatico piano fisico & studio
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <BatteryCharging className={cn('h-4 w-4', recoveryColor)} />
            <span className={cn('text-xl font-black tabular-nums', recoveryColor)}>
              {readiness.score}%
            </span>
          </div>
        </div>

        {/* 24h Curve SVG */}
        <div className="rounded-xl border border-zinc-800/90 bg-zinc-950/70 p-3">
          <svg
            viewBox={`0 0 ${W} ${H}`}
            className="h-28 w-full overflow-visible"
            role="img"
            aria-label="Curva 24 ore di recupero e carico"
          >
            <defs>
              <linearGradient id="rankRecFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={recoveryStroke} stopOpacity="0.28" />
                <stop offset="100%" stopColor={recoveryStroke} stopOpacity="0.02" />
              </linearGradient>
            </defs>

            {[100, 50, 0].map((v) => {
              const y = toY(v);
              return (
                <g key={v}>
                  <line
                    x1={padL}
                    y1={y}
                    x2={W - padR}
                    y2={y}
                    stroke="#27272a"
                    strokeWidth={1}
                    strokeDasharray={v === 50 ? '3 3' : undefined}
                  />
                  <text x={padL - 4} y={y + 3} textAnchor="end" fontSize="8.5" fill="#71717a">
                    {v}
                  </text>
                </g>
              );
            })}

            {recArea && <path d={recArea} fill="url(#rankRecFill)" />}
            {loadLine && (
              <path
                d={loadLine}
                fill="none"
                stroke="#38bdf8"
                strokeWidth={1.8}
                strokeLinecap="round"
              />
            )}
            {recLine && (
              <path
                d={recLine}
                fill="none"
                stroke={recoveryStroke}
                strokeWidth={2.4}
                strokeLinecap="round"
              />
            )}

            {tickIndices.map((idx) => (
              <text
                key={idx}
                x={toX(idx)}
                y={H - 4}
                textAnchor={idx === 0 ? 'start' : idx === timeline24h.length - 1 ? 'end' : 'middle'}
                fontSize="8.5"
                fill="#71717a"
              >
                {idx === timeline24h.length - 1 ? 'Ora' : timeline24h[idx].hourLabel}
              </text>
            ))}
          </svg>

          {/* Biometrics Strip (HRV, RHR, SpO2, Sleep) */}
          <div className="mt-2 grid grid-cols-4 gap-2 border-t border-zinc-800/80 pt-2.5 text-center">
            <div>
              <p className="flex items-center justify-center gap-1 text-[10px] text-zinc-500">
                <Activity className="h-3 w-3 text-emerald-400" /> HRV
              </p>
              <p className="text-xs font-bold tabular-nums text-zinc-200">
                {readiness.hrvRmssd} ms
              </p>
            </div>
            <div>
              <p className="flex items-center justify-center gap-1 text-[10px] text-zinc-500">
                <HeartPulse className="h-3 w-3 text-rose-400" /> RHR
              </p>
              <p className="text-xs font-bold tabular-nums text-zinc-200">
                {readiness.restingHR} bpm
              </p>
            </div>
            <div>
              <p className="text-[10px] text-zinc-500">SpO2</p>
              <p className="text-xs font-bold tabular-nums text-zinc-200">{readiness.spo2}%</p>
            </div>
            <div>
              <p className="flex items-center justify-center gap-1 text-[10px] text-zinc-500">
                <Moon className="h-3 w-3 text-indigo-400" /> Sonno
              </p>
              <p className="text-xs font-bold tabular-nums text-zinc-200">
                {readiness.sleepHours}h
              </p>
            </div>
          </div>
        </div>

        {/* Semaforo Readiness */}
        <div
          className={cn(
            'mt-3 flex items-start gap-2 rounded-xl border px-3 py-2 text-xs',
            readinessBanner,
          )}
        >
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <span className="font-bold">{readiness.label}: </span>
            <span>{readiness.description}</span>
          </div>
        </div>
      </section>

      {/* Dual-Track Progress Grid: Physical Thresholds + Quiz/SM-2 */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <section className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-zinc-300">
              <Footprints className="h-4 w-4 text-emerald-400" />
              Binario Fisico
            </h3>
            <button
              type="button"
              onClick={() => setTab('fitness')}
              className="text-[11px] font-semibold text-emerald-400 hover:underline"
            >
              Apri prove →
            </button>
          </div>
          <div className="mt-3 space-y-2">
            {tests.map((t) => {
              const best = bestByCode[t.code];
              return (
                <div
                  key={t.code}
                  className="flex items-center justify-between rounded-xl border border-zinc-800 bg-zinc-950/70 px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-zinc-200">{t.label}</p>
                    <p className="text-[10px] text-zinc-500">
                      Target Max:{' '}
                      {t.unit === 'seconds'
                        ? formatRaceTime(t.maxPointsTarget)
                        : `${t.maxPointsTarget} ${t.unit}`}
                    </p>
                  </div>
                  <span className="shrink-0 font-bold tabular-nums text-emerald-400">
                    {best === undefined
                      ? '--'
                      : t.unit === 'seconds'
                        ? formatRaceTime(best)
                        : `${best} ${t.unit}`}
                  </span>
                </div>
              );
            })}
          </div>
        </section>

        <section className="flex flex-col justify-between rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
          <div>
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-zinc-300">
                <BookOpenCheck className="h-4 w-4 text-sky-400" />
                Binario Didattico
              </h3>
              <button
                type="button"
                onClick={() => setTab('quiz')}
                className="text-[11px] font-semibold text-sky-400 hover:underline"
              >
                Simulatore →
              </button>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-2">
              <div className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-3">
                <p className="text-[10px] uppercase text-zinc-500">Media Esami</p>
                <p className="mt-0.5 text-xl font-black tabular-nums text-sky-400">
                  {avgQuizPct !== null ? `${avgQuizPct}%` : '--'}
                </p>
              </div>
              <div className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-3">
                <p className="text-[10px] uppercase text-zinc-500">Coda SM-2</p>
                <p className="mt-0.5 text-xl font-black tabular-nums text-amber-400">
                  {dueSm2Count}
                </p>
              </div>
            </div>
          </div>

          <div className="mt-3 rounded-xl border border-zinc-800 bg-zinc-950/70 p-3 text-xs">
            <p className="flex items-center gap-1.5 font-semibold text-zinc-200">
              <TrendingUp className="h-3.5 w-3.5 text-emerald-400" />
              Correlazione Readiness & Avanzamento
            </p>
            <p className="mt-1 text-[11px] text-zinc-400">
              Piano 4 Mesi: <strong>{completedPlanDays.length}/54</strong> sedute · Verifiche Ufficiali:{' '}
              <strong>{weeklyOfficialChecks.length}</strong> (S{userConfig.currentWeek}:{' '}
              <strong className={currentWeekOfficialDone ? 'text-emerald-400' : 'text-amber-400'}>
                {currentWeekOfficialDone ? 'Fatta ✓' : 'Da fare'}
              </strong>
              ).
            </p>
          </div>
        </section>
      </div>

      {/* Disclaimer from strings.json */}
      <p className="flex items-center gap-1.5 px-1 text-[11px] text-zinc-500">
        <Award className="h-3.5 w-3.5 shrink-0" />
        <span>{strings.disclaimer}</span>
      </p>
    </div>
  );
}
