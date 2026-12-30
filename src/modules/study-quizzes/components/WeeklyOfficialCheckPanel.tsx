import { useMemo, useState } from 'react';
import {
  CalendarCheck2,
  CheckCircle2,
  ExternalLink,
  PlusCircle,
  TrendingUp,
} from 'lucide-react';
import type { WeeklyOfficialCheck } from '../../../types/domain';
import { useAppState } from '../../../state/AppStateContext';
import { TOTAL_PLAN_WEEKS } from '../../fitness-tests/plan8Weeks';
import { cn } from '../../../utils/cn';

export function WeeklyOfficialCheckPanel() {
  const {
    school,
    userConfig,
    weeklyOfficialChecks,
    examResults,
    addWeeklyOfficialCheck,
  } = useAppState();

  const [weekNumber, setWeekNumber] = useState<number>(userConfig.currentWeek);
  const [examSection, setExamSection] = useState<'PRELIMINARE' | 'DIDATTICA'>('DIDATTICA');
  const [correctStr, setCorrectStr] = useState('42');
  const [wrongStr, setWrongStr] = useState('10');
  const [blankStr, setBlankStr] = useState('8');
  const [durationStr, setDurationStr] = useState('60');
  const [notes, setNotes] = useState('');
  const [savedNotice, setSavedNotice] = useState(false);

  const scoring =
    examSection === 'PRELIMINARE'
      ? school.proveTeoriche.preliminare.scoring
      : school.proveTeoriche.verificaDidattica[userConfig.classTarget].scoring;

  const correctCount = Math.max(0, Number(correctStr) || 0);
  const wrongCount = Math.max(0, Number(wrongStr) || 0);
  const blankCount = Math.max(0, Number(blankStr) || 0);
  const totalQuestions = Math.max(1, correctCount + wrongCount + blankCount);
  const netScore = Number(
    (
      correctCount * scoring.correct +
      wrongCount * scoring.wrong +
      blankCount * scoring.blank
    ).toFixed(2),
  );
  const maxScore = Number((totalQuestions * scoring.correct).toFixed(2));
  const pctPreview = Math.max(0, Math.min(100, Math.round((netScore / Math.max(1, maxScore)) * 100)));

  const currentWeekDone = useMemo(
    () => weeklyOfficialChecks.some((c) => c.weekNumber === userConfig.currentWeek),
    [weeklyOfficialChecks, userConfig.currentWeek],
  );

  // Combine Official Weekly Checks + In-App Exam Simulations into unified trend timeline
  const trendPoints = useMemo(() => {
    const combined: Array<{
      id: string;
      label: string;
      date: number;
      pct: number;
      netScore: number;
      maxScore: number;
      source: 'UFFICIALE' | 'APP';
      section: string;
    }> = [
      ...weeklyOfficialChecks.map((c) => ({
        id: c.id,
        label: `S${c.weekNumber}`,
        date: c.date,
        pct: Math.max(0, Math.min(100, Math.round((c.netScore / Math.max(1, c.maxScore)) * 100))),
        netScore: c.netScore,
        maxScore: c.maxScore,
        source: 'UFFICIALE' as const,
        section: c.examSection === 'DIDATTICA' ? 'STEM' : 'PREL',
      })),
      ...examResults.map((r, idx) => ({
        id: r.id,
        label: `Sim${examResults.length - idx}`,
        date: r.date,
        pct: Math.max(0, Math.min(100, Math.round((r.netScore / Math.max(1, r.maxScore)) * 100))),
        netScore: r.netScore,
        maxScore: r.maxScore,
        source: 'APP' as const,
        section: r.examSection === 'DIDATTICA' ? 'STEM' : 'PREL',
      })),
    ];

    return combined.sort((a, b) => a.date - b.date).slice(-12);
  }, [weeklyOfficialChecks, examResults]);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const entry: WeeklyOfficialCheck = {
      id: `wk_${Date.now()}`,
      weekNumber,
      date: Date.now(),
      examSection,
      source: 'SIMULATORE_DIFESA',
      totalQuestions,
      correctCount,
      wrongCount,
      blankCount,
      netScore,
      maxScore,
      durationMinutes: Math.max(5, Number(durationStr) || 60),
      notes: notes.trim() || undefined,
    };
    addWeeklyOfficialCheck(entry);
    setNotes('');
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 3000);
  };

  // SVG Trend Chart Geometry
  const W = 320;
  const H = 104;
  const padL = 26;
  const padR = 12;
  const padT = 12;
  const padB = 20;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const toX = (i: number) =>
    padL + (trendPoints.length > 1 ? (i / (trendPoints.length - 1)) * plotW : plotW / 2);
  const toY = (val: number) => padT + ((100 - Math.max(0, Math.min(100, val))) / 100) * plotH;

  const linePath = trendPoints
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${toX(i).toFixed(1)} ${toY(p.pct).toFixed(1)}`)
    .join(' ');

  return (
    <div className="space-y-4">
      {/* Weekly Status + Launch Official Defense Simulator */}
      <section className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-sky-400">
              <CalendarCheck2 className="h-3.5 w-3.5" />
              Verifica Settimanale Ufficiale · Scientifico STEM
            </p>
            <h3 className="mt-0.5 text-sm font-extrabold text-zinc-100">
              Settimana S{userConfig.currentWeek} di {TOTAL_PLAN_WEEKS}
            </h3>
            <p className="mt-0.5 text-xs text-zinc-400">
              Esegui ogni settimana una prova completa sul simulatore ufficiale della Difesa e
              riporta qui il risultato per tracciare il tuo andamento.
            </p>
          </div>
          <span
            className={cn(
              'shrink-0 rounded-full border px-2.5 py-1 text-[10px] font-bold',
              currentWeekDone
                ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                : 'border-amber-400/40 bg-amber-400/15 text-amber-300',
            )}
          >
            {currentWeekDone ? 'S' + userConfig.currentWeek + ' Registrata ✓' : 'Da svolgere'}
          </span>
        </div>

        <a
          href={school.officialSimulatorUrl}
          target="_blank"
          rel="noreferrer"
          className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-sky-500 py-2.5 text-xs font-bold text-zinc-950 hover:bg-sky-400"
        >
          <ExternalLink className="h-4 w-4" />
          Apri Test Ufficiale su {school.officialSimulatorUrl.replace('https://', '')}
        </a>
      </section>

      {/* Form: Riporta Risultato Ottenuto */}
      <form
        onSubmit={handleSave}
        className="space-y-3 rounded-2xl border border-zinc-800 bg-zinc-900 p-4"
      >
        <div className="flex items-center justify-between">
          <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-zinc-200">
            <PlusCircle className="h-4 w-4 text-emerald-400" />
            Riporta Risultato Verifica Ufficiale
          </h3>
          <span className="text-xs font-black tabular-nums text-emerald-400">
            {netScore} / {maxScore} pt ({pctPreview}%)
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label htmlFor="wk-num" className="text-[11px] font-semibold text-zinc-400">
              Settimana Piano
            </label>
            <select
              id="wk-num"
              value={weekNumber}
              onChange={(e) => setWeekNumber(Number(e.target.value))}
              className="mt-1 w-full rounded-xl border border-zinc-700 bg-zinc-950 px-2.5 py-2 text-xs font-bold text-zinc-100"
            >
              {Array.from({ length: TOTAL_PLAN_WEEKS }, (_, i) => i + 1).map((w) => (
                <option key={w} value={w}>
                  Settimana {w}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="wk-sec" className="text-[11px] font-semibold text-zinc-400">
              Tipologia Prova
            </label>
            <select
              id="wk-sec"
              value={examSection}
              onChange={(e) => setExamSection(e.target.value as 'PRELIMINARE' | 'DIDATTICA')}
              className="mt-1 w-full rounded-xl border border-zinc-700 bg-zinc-950 px-2.5 py-2 text-xs font-bold text-zinc-100"
            >
              <option value="DIDATTICA">Didattica Scientifico STEM</option>
              <option value="PRELIMINARE">Prova Preliminare (Logica/CG)</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-4 gap-2">
          <div>
            <label htmlFor="wk-ok" className="text-[10px] font-bold text-emerald-400">
              Esatte (+1)
            </label>
            <input
              id="wk-ok"
              type="number"
              min={0}
              max={200}
              value={correctStr}
              onChange={(e) => setCorrectStr(e.target.value)}
              className="mt-1 w-full rounded-xl border border-zinc-700 bg-zinc-950 px-2 py-2 text-xs font-bold text-zinc-100"
            />
          </div>
          <div>
            <label htmlFor="wk-err" className="text-[10px] font-bold text-rose-400">
              Errate (-0.25)
            </label>
            <input
              id="wk-err"
              type="number"
              min={0}
              max={200}
              value={wrongStr}
              onChange={(e) => setWrongStr(e.target.value)}
              className="mt-1 w-full rounded-xl border border-zinc-700 bg-zinc-950 px-2 py-2 text-xs font-bold text-zinc-100"
            />
          </div>
          <div>
            <label htmlFor="wk-blk" className="text-[10px] font-bold text-zinc-400">
              Bianche (0)
            </label>
            <input
              id="wk-blk"
              type="number"
              min={0}
              max={200}
              value={blankStr}
              onChange={(e) => setBlankStr(e.target.value)}
              className="mt-1 w-full rounded-xl border border-zinc-700 bg-zinc-950 px-2 py-2 text-xs font-bold text-zinc-100"
            />
          </div>
          <div>
            <label htmlFor="wk-min" className="text-[10px] font-bold text-sky-400">
              Minuti
            </label>
            <input
              id="wk-min"
              type="number"
              min={5}
              max={180}
              value={durationStr}
              onChange={(e) => setDurationStr(e.target.value)}
              className="mt-1 w-full rounded-xl border border-zinc-700 bg-zinc-950 px-2 py-2 text-xs font-bold text-zinc-100"
            />
          </div>
        </div>

        <input
          type="text"
          placeholder="Note opzionali (es. errori su cinematica / disequazioni)..."
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-zinc-100"
        />

        <button
          type="submit"
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 py-2.5 text-xs font-bold text-zinc-950 hover:bg-emerald-400"
        >
          <CheckCircle2 className="h-4 w-4" />
          Salva Risultato Settimana S{weekNumber}
        </button>

        {savedNotice && (
          <p className="rounded-xl bg-emerald-500/15 px-3 py-2 text-center text-xs font-bold text-emerald-300">
            Risultato registrato e aggiunto al grafico di andamento!
          </p>
        )}
      </form>

      {/* SVG Trend Chart (Andamento nel Tempo) */}
      <section className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
        <div className="mb-2 flex items-center justify-between">
          <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-zinc-300">
            <TrendingUp className="h-4 w-4 text-emerald-400" />
            Andamento Verifiche Teoriche ({trendPoints.length})
          </h3>
          <span className="text-[10px] text-zinc-500">Ufficiali Difesa + App</span>
        </div>

        {trendPoints.length === 0 ? (
          <p className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-4 text-center text-xs text-zinc-500">
            Registra la tua prima verifica settimanale ufficiale o completa una simulazione d’esame
            per visualizzare il grafico dell’andamento.
          </p>
        ) : (
          <div className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-3">
            <svg
              viewBox={`0 0 ${W} ${H}`}
              className="h-28 w-full overflow-visible"
              role="img"
              aria-label="Andamento percentuale delle verifiche teoriche"
            >
              {[100, 60, 0].map((v) => {
                const y = toY(v);
                return (
                  <g key={v}>
                    <line
                      x1={padL}
                      y1={y}
                      x2={W - padR}
                      y2={y}
                      stroke={v === 60 ? '#10b981' : '#27272a'}
                      strokeOpacity={v === 60 ? 0.45 : 1}
                      strokeWidth={1}
                      strokeDasharray={v === 60 ? '4 3' : undefined}
                    />
                    <text x={padL - 4} y={y + 3} textAnchor="end" fontSize="8.5" fill="#71717a">
                      {v}%
                    </text>
                  </g>
                );
              })}

              {trendPoints.length > 1 && (
                <path
                  d={linePath}
                  fill="none"
                  stroke="#38bdf8"
                  strokeWidth={2.2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )}

              {trendPoints.map((p, i) => (
                <g key={p.id}>
                  <circle
                    cx={toX(i)}
                    cy={toY(p.pct)}
                    r={4}
                    fill={p.source === 'UFFICIALE' ? '#10b981' : '#38bdf8'}
                    stroke="#09090b"
                    strokeWidth={1.5}
                  />
                  <text
                    x={toX(i)}
                    y={H - 4}
                    textAnchor="middle"
                    fontSize="8"
                    fill="#a1a1aa"
                  >
                    {p.label}
                  </text>
                </g>
              ))}
            </svg>

            <div className="mt-2 flex items-center justify-between text-[10px] text-zinc-400">
              <div className="flex items-center gap-3">
                <span className="inline-flex items-center gap-1">
                  <i className="h-2 w-2 rounded-full bg-emerald-500" /> Test Ufficiale Difesa
                </span>
                <span className="inline-flex items-center gap-1">
                  <i className="h-2 w-2 rounded-full bg-sky-400" /> Simulazione App
                </span>
              </div>
              <span className="text-emerald-400/80">Soglia 60%</span>
            </div>
          </div>
        )}

        {/* History List */}
        {weeklyOfficialChecks.length > 0 && (
          <div className="mt-3 space-y-2">
            {weeklyOfficialChecks.slice(0, 6).map((c) => {
              const pct = Math.max(
                0,
                Math.min(100, Math.round((c.netScore / Math.max(1, c.maxScore)) * 100)),
              );
              return (
                <div
                  key={c.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-zinc-950/70 px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-bold text-zinc-200">
                      Sett. S{c.weekNumber} ·{' '}
                      {c.examSection === 'DIDATTICA' ? 'Scientifico STEM' : 'Preliminare'}
                    </p>
                    <p className="truncate text-[10px] text-zinc-500">
                      {new Date(c.date).toLocaleDateString('it-IT')} · {c.correctCount}✓{' '}
                      {c.wrongCount}✗ {c.blankCount}○{c.notes ? ` · ${c.notes}` : ''}
                    </p>
                  </div>
                  <div className="shrink-0 text-right tabular-nums">
                    <p className="font-black text-emerald-400">
                      {c.netScore}/{c.maxScore}
                    </p>
                    <p className="text-[10px] font-bold text-zinc-400">{pct}%</p>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
