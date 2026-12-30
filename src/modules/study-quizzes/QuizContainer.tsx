import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Brain,
  CalendarCheck2,
  CheckCircle2,
  Clock,
  ExternalLink,
  Flag,
  RotateCcw,
  Sparkles,
  Upload,
  XCircle,
} from 'lucide-react';
import type { AiTutorExplanation, ExamSimulationResult, QuizQuestion } from '../../types/domain';
import { useAppState } from '../../state/AppStateContext';
import { getDueSm2QuestionIds } from './engines/sm2Engine';
import { parseQuizBankFile } from './engines/quizImporter';
import { explainQuestionWithAi } from '../../services/aiTutor';
import { WeeklyOfficialCheckPanel } from './components/WeeklyOfficialCheckPanel';
import { cn } from '../../utils/cn';

type QuizSubMode = 'study' | 'exam' | 'weekly' | 'sm2' | 'import';
type ExamKind = 'PRELIMINARE' | 'DIDATTICA';

const LETTERS = ['A', 'B', 'C', 'D'] as const;

function formatTimer(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export function QuizContainer() {
  const {
    school,
    userConfig,
    prompts,
    readiness,
    allQuestions,
    sm2Logs,
    examResults,
    recordSm2Review,
    importQuestions,
    addExamResult,
  } = useAppState();

  const [mode, setMode] = useState<QuizSubMode>('study');
  const [sectionFilter, setSectionFilter] = useState<'ALL' | 'PRELIMINARE' | 'DIDATTICA'>('ALL');
  const [subjectFilter, setSubjectFilter] = useState<string>('ALL');

  // Filter questions relevant to the user's selected track (CLASSICO / SCIENTIFICO)
  const trackQuestions = useMemo(
    () =>
      allQuestions.filter(
        (q) => q.schoolType === 'ALL' || q.schoolType === userConfig.classTarget,
      ),
    [allQuestions, userConfig.classTarget],
  );

  const studyPool = useMemo(() => {
    return trackQuestions.filter((q) => {
      if (sectionFilter !== 'ALL' && q.examSection !== sectionFilter) return false;
      if (subjectFilter !== 'ALL' && q.subjectId !== subjectFilter) return false;
      return true;
    });
  }, [trackQuestions, sectionFilter, subjectFilter]);

  const availableSubjects = useMemo(
    () => Array.from(new Set(trackQuestions.map((q) => q.subjectId))).sort(),
    [trackQuestions],
  );

  // --- STUDY MODE STATE ---
  const [studyIndex, setStudyIndex] = useState(0);
  const [studySelected, setStudySelected] = useState<number | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiExplanation, setAiExplanation] = useState<AiTutorExplanation | null>(null);

  const activeStudyQ = studyPool[studyIndex % Math.max(1, studyPool.length)];

  const handleStudyAnswer = (optIdx: number) => {
    if (!activeStudyQ || studySelected !== null) return;
    setStudySelected(optIdx);
    const isCorrect = optIdx === activeStudyQ.correctIndex;
    if (!isCorrect) {
      recordSm2Review(activeStudyQ.questionId, 1, true);
    } else {
      recordSm2Review(activeStudyQ.questionId, 4, false);
    }
  };

  const handleNextStudy = () => {
    setStudySelected(null);
    setAiExplanation(null);
    setStudyIndex((i) => (i + 1) % Math.max(1, studyPool.length));
  };

  const handleExplainAi = async (q: QuizQuestion, selected: number | null) => {
    setAiLoading(true);
    try {
      const res = await explainQuestionWithAi({
        question: q,
        userSelectedIndex: selected,
        school,
        track: userConfig.classTarget,
        prompts,
        apiKey: userConfig.geminiApiKey,
      });
      setAiExplanation(res);
    } finally {
      setAiLoading(false);
    }
  };

  // --- EXAM SIMULATION STATE (RF-07) ---
  const [examKind, setExamKind] = useState<ExamKind>('PRELIMINARE');
  const [examActive, setExamActive] = useState(false);
  const [examQuestions, setExamQuestions] = useState<QuizQuestion[]>([]);
  const [examAnswers, setExamAnswers] = useState<Record<string, number>>({});
  const [examFlags, setExamFlags] = useState<Record<string, boolean>>({});
  const [examIdx, setExamIdx] = useState(0);
  const [examRemainingSec, setExamRemainingSec] = useState(3600);
  const [examInitialSec, setExamInitialSec] = useState(3600);
  const [lastExamResult, setLastExamResult] = useState<ExamSimulationResult | null>(null);

  const activeExamSpec =
    examKind === 'PRELIMINARE'
      ? school.proveTeoriche.preliminare
      : school.proveTeoriche.verificaDidattica[userConfig.classTarget];

  const startExamSimulation = () => {
    const pool = trackQuestions.filter((q) => q.examSection === examKind);
    // Shuffle pool deterministically enough via Math.random
    const shuffled = [...pool].sort(() => Math.random() - 0.5);
    const chosen = shuffled.slice(0, Math.min(shuffled.length, activeExamSpec.totalQuestions));
    const durationSec = activeExamSpec.durationMinutes * 60;
    setExamQuestions(chosen);
    setExamAnswers({});
    setExamFlags({});
    setExamIdx(0);
    setExamRemainingSec(durationSec);
    setExamInitialSec(durationSec);
    setLastExamResult(null);
    setExamActive(true);
  };

  const finishExamSimulation = () => {
    const scoring = activeExamSpec.scoring;
    let correctCount = 0;
    let wrongCount = 0;
    let blankCount = 0;
    const bySubject: Record<string, { correct: number; total: number }> = {};

    for (const q of examQuestions) {
      if (!bySubject[q.subjectId]) bySubject[q.subjectId] = { correct: 0, total: 0 };
      bySubject[q.subjectId].total += 1;

      const ans = examAnswers[q.questionId];
      if (ans === undefined) {
        blankCount += 1;
      } else if (ans === q.correctIndex) {
        correctCount += 1;
        bySubject[q.subjectId].correct += 1;
        recordSm2Review(q.questionId, 4, false);
      } else {
        wrongCount += 1;
        recordSm2Review(q.questionId, 1, true);
      }
    }

    const netScore = Number(
      (
        correctCount * scoring.correct +
        wrongCount * scoring.wrong +
        blankCount * scoring.blank
      ).toFixed(2),
    );

    const result: ExamSimulationResult = {
      id: `exam_${Date.now()}`,
      date: Date.now(),
      examSection: examKind,
      schoolId: school.id,
      track: userConfig.classTarget,
      totalQuestions: examQuestions.length,
      correctCount,
      wrongCount,
      blankCount,
      netScore,
      maxScore: Number((examQuestions.length * scoring.correct).toFixed(2)),
      durationUsedSeconds: examInitialSec - examRemainingSec,
      readinessAtStart: readiness.score,
      bySubject,
    };

    addExamResult(result);
    setLastExamResult(result);
    setExamActive(false);
  };

  useEffect(() => {
    if (!examActive) return;
    const id = setInterval(() => {
      setExamRemainingSec((prev) => {
        if (prev <= 1) {
          finishExamSimulation();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [examActive, examQuestions, examAnswers]);

  // --- SM-2 CRITICAL REVIEW STATE (RF-08) ---
  const dueSm2Ids = useMemo(() => getDueSm2QuestionIds(sm2Logs), [sm2Logs]);
  const dueQuestions = useMemo(
    () =>
      dueSm2Ids
        .map((id) => trackQuestions.find((q) => q.questionId === id))
        .filter((q): q is QuizQuestion => Boolean(q)),
    [dueSm2Ids, trackQuestions],
  );
  const [sm2Reveal, setSm2Reveal] = useState(false);

  // --- IMPORTER STATE (RF-06) ---
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [importStatus, setImportStatus] = useState<{ type: 'ok' | 'err'; message: string } | null>(
    null,
  );

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseQuizBankFile(text, file.name);
      importQuestions(parsed);
      setImportStatus({
        type: 'ok',
        message: `Importati ${parsed.length} quesiti in IndexedDB da "${file.name}".`,
      });
    } catch (err) {
      setImportStatus({
        type: 'err',
        message: err instanceof Error ? err.message : 'Errore durante la lettura del file.',
      });
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div className="space-y-4">
      {/* Mode Switcher */}
      <div className="grid grid-cols-5 gap-1 rounded-2xl border border-zinc-800 bg-zinc-900 p-1.5">
        {(
          [
            { id: 'study', label: 'Studio', icon: BookOpen },
            { id: 'exam', label: 'Esame', icon: Clock },
            { id: 'weekly', label: 'Verifica', icon: CalendarCheck2 },
            { id: 'sm2', label: `SM-2 (${dueQuestions.length})`, icon: Brain },
            { id: 'import', label: 'Importa', icon: Upload },
          ] as const
        ).map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setMode(id)}
            className={cn(
              'flex flex-col items-center justify-center gap-1 rounded-xl py-2 text-[10px] font-bold transition',
              mode === id
                ? 'bg-emerald-500 text-zinc-950'
                : 'text-zinc-400 hover:text-zinc-200',
            )}
          >
            <Icon className="h-4 w-4" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {/* ================== VERIFICA SETTIMANALE UFFICIALE ================== */}
      {mode === 'weekly' && <WeeklyOfficialCheckPanel />}

      {/* ================== 1. MODALITÀ STUDIO ================== */}
      {mode === 'study' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-zinc-800 bg-zinc-900 p-3">
            <select
              value={sectionFilter}
              onChange={(e) => {
                setSectionFilter(e.target.value as 'ALL' | 'PRELIMINARE' | 'DIDATTICA');
                setStudyIndex(0);
                setStudySelected(null);
                setAiExplanation(null);
              }}
              aria-label="Filtra sezione prova"
              className="rounded-xl border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs font-semibold text-zinc-200"
            >
              <option value="ALL">Tutte le sezioni</option>
              <option value="PRELIMINARE">Prova Preliminare</option>
              <option value="DIDATTICA">Verifica Didattica ({userConfig.classTarget})</option>
            </select>

            <select
              value={subjectFilter}
              onChange={(e) => {
                setSubjectFilter(e.target.value);
                setStudyIndex(0);
                setStudySelected(null);
                setAiExplanation(null);
              }}
              aria-label="Filtra materia"
              className="rounded-xl border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs font-semibold text-zinc-200"
            >
              <option value="ALL">Tutte le materie ({trackQuestions.length})</option>
              {availableSubjects.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>

            <span className="ml-auto text-[11px] font-semibold text-zinc-500 tabular-nums">
              {studyPool.length > 0 ? `${(studyIndex % studyPool.length) + 1} / ${studyPool.length}` : '0'}
            </span>
          </div>

          {activeStudyQ ? (
            <article className="space-y-3 rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="rounded-md bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-400">
                    {activeStudyQ.subjectId}
                  </span>
                  {activeStudyQ.topic && (
                    <span className="rounded-md bg-zinc-800 px-2 py-0.5 text-[10px] font-medium text-zinc-300">
                      {activeStudyQ.topic}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => recordSm2Review(activeStudyQ.questionId, 2, true)}
                  className="inline-flex items-center gap-1 rounded-lg border border-amber-500/40 bg-amber-500/10 px-2 py-1 text-[10px] font-bold text-amber-300 hover:bg-amber-500/20"
                >
                  <Flag className="h-3 w-3" /> Segna Incerto (SM-2)
                </button>
              </div>

              <p className="text-sm font-semibold leading-relaxed text-zinc-100">
                {activeStudyQ.text}
              </p>

              <div className="space-y-2">
                {activeStudyQ.options.map((opt, idx) => {
                  const answered = studySelected !== null;
                  const isSelected = studySelected === idx;
                  const isRight = idx === activeStudyQ.correctIndex;
                  return (
                    <button
                      key={idx}
                      type="button"
                      disabled={answered}
                      onClick={() => handleStudyAnswer(idx)}
                      className={cn(
                        'flex w-full items-start gap-2.5 rounded-xl border px-3 py-2.5 text-left text-xs transition',
                        !answered &&
                          'border-zinc-800 bg-zinc-950/70 text-zinc-200 hover:border-zinc-600 hover:bg-zinc-800',
                        answered && isRight && 'border-emerald-500 bg-emerald-500/15 text-emerald-200',
                        answered &&
                          isSelected &&
                          !isRight &&
                          'border-rose-500 bg-rose-500/15 text-rose-200',
                        answered && !isRight && !isSelected && 'border-zinc-800/60 bg-zinc-950/40 text-zinc-500',
                      )}
                    >
                      <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-zinc-800 text-[10px] font-bold text-zinc-200">
                        {LETTERS[idx]}
                      </span>
                      <span className="flex-1 leading-snug">{opt}</span>
                      {answered && isRight && <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />}
                      {answered && isSelected && !isRight && (
                        <XCircle className="h-4 w-4 shrink-0 text-rose-400" />
                      )}
                    </button>
                  );
                })}
              </div>

              {studySelected !== null && (
                <div className="space-y-2.5 border-t border-zinc-800 pt-3">
                  <div className="rounded-xl border border-zinc-800 bg-zinc-950/80 p-3 text-xs text-zinc-300">
                    <p className="font-bold text-zinc-100">Spiegazione:</p>
                    <p className="mt-1 leading-relaxed">{activeStudyQ.explanationStatic}</p>
                  </div>

                  {/* RF-09: Spiega con AI (Gemini BYOK) */}
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={aiLoading}
                      onClick={() => void handleExplainAi(activeStudyQ, studySelected)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-sky-500/40 bg-sky-500/15 px-3 py-2 text-xs font-bold text-sky-300 hover:bg-sky-500/25 disabled:opacity-50"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      {aiLoading ? 'Elaborazione Tutor AI...' : 'Spiega con AI'}
                    </button>

                    <button
                      type="button"
                      onClick={handleNextStudy}
                      className="ml-auto rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-zinc-950 hover:bg-emerald-400"
                    >
                      Prossimo Quesito →
                    </button>
                  </div>

                  {aiExplanation && (
                    <div className="space-y-1.5 rounded-xl border border-sky-500/30 bg-sky-500/10 p-3 text-xs text-sky-100">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-sky-300">
                        Tutor Didattico ({aiExplanation.source === 'gemini' ? 'Gemini 2.5 Flash' : 'Motore Offline'})
                      </p>
                      <p>
                        <strong className="text-white">Ragionamento:</strong> {aiExplanation.reasoning}
                      </p>
                      <p>
                        <strong className="text-white">Esclusione:</strong> {aiExplanation.elimination}
                      </p>
                      <p>
                        <strong className="text-white">Regola:</strong> {aiExplanation.ruleOrConcept}
                      </p>
                      <p>
                        <strong className="text-white">Mnemonica:</strong> {aiExplanation.mnemonic}
                      </p>
                    </div>
                  )}
                </div>
              )}
            </article>
          ) : (
            <p className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4 text-xs text-zinc-400">
              Nessun quesito trovato con i filtri correnti.
            </p>
          )}
        </div>
      )}

      {/* ================== 2. MODALITÀ SIMULAZIONE D'ESAME (RF-07) ================== */}
      {mode === 'exam' && (
        <div className="space-y-4">
          {!examActive ? (
            <div className="space-y-3 rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
              <h3 className="text-sm font-bold text-zinc-100">Simulazione d’Esame Ufficiale</h3>
              <p className="text-xs text-zinc-400">
                Pesi e penalità caricati da <code className="text-emerald-400">bandi.json</code>:
                Esatta <strong>+{activeExamSpec.scoring.correct}</strong> · Errata{' '}
                <strong>{activeExamSpec.scoring.wrong}</strong> · Bianca{' '}
                <strong>{activeExamSpec.scoring.blank}</strong>. Soluzioni bloccate fino alla consegna.
              </p>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setExamKind('PRELIMINARE')}
                  className={cn(
                    'rounded-xl border p-3 text-left transition',
                    examKind === 'PRELIMINARE'
                      ? 'border-emerald-500 bg-emerald-500/15 text-emerald-300'
                      : 'border-zinc-800 bg-zinc-950 text-zinc-300',
                  )}
                >
                  <p className="text-xs font-bold">Prova Preliminare</p>
                  <p className="mt-0.5 text-[11px] text-zinc-400">
                    {school.proveTeoriche.preliminare.durationMinutes} min · Logica & CG
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => setExamKind('DIDATTICA')}
                  className={cn(
                    'rounded-xl border p-3 text-left transition',
                    examKind === 'DIDATTICA'
                      ? 'border-emerald-500 bg-emerald-500/15 text-emerald-300'
                      : 'border-zinc-800 bg-zinc-950 text-zinc-300',
                  )}
                >
                  <p className="text-xs font-bold">Verifica Didattica</p>
                  <p className="mt-0.5 text-[11px] text-zinc-400">
                    {school.proveTeoriche.verificaDidattica[userConfig.classTarget].durationMinutes} min ·{' '}
                    {userConfig.classTarget === 'SCIENTIFICO' ? 'Scientifico STEM' : 'Classico'}
                  </p>
                </button>
              </div>

              <button
                type="button"
                onClick={startExamSimulation}
                className="w-full rounded-xl bg-emerald-500 py-3 text-sm font-bold text-zinc-950 hover:bg-emerald-400"
              >
                Avvia Simulazione ({activeExamSpec.durationMinutes} min)
              </button>

              {lastExamResult && (
                <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs">
                  <p className="font-bold text-emerald-300">
                    Esito Simulazione: {lastExamResult.netScore} / {lastExamResult.maxScore} pt
                  </p>
                  <p className="mt-1 text-zinc-300">
                    Esatte: {lastExamResult.correctCount} · Errate: {lastExamResult.wrongCount} (inserite in SM-2) · Bianche: {lastExamResult.blankCount}
                  </p>
                </div>
              )}

              {examResults.length > 0 && (
                <div className="border-t border-zinc-800 pt-3">
                  <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                    Ultime Simulazioni
                  </p>
                  <div className="space-y-1.5">
                    {examResults.slice(0, 4).map((r) => (
                      <div
                        key={r.id}
                        className="flex items-center justify-between rounded-xl border border-zinc-800 bg-zinc-950/70 px-3 py-2 text-xs"
                      >
                        <span className="text-zinc-300">
                          {r.examSection} ({r.track}) · {new Date(r.date).toLocaleDateString('it-IT')}
                        </span>
                        <span className="font-bold tabular-nums text-emerald-400">
                          {r.netScore} / {r.maxScore}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            (() => {
              const currentQ = examQuestions[examIdx];
              if (!currentQ) return null;
              const selectedAns = examAnswers[currentQ.questionId];
              const isFlagged = Boolean(examFlags[currentQ.questionId]);

              return (
                <div className="space-y-3 rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
                  {/* Timer + Progress */}
                  <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
                    <div>
                      <p className="text-xs font-bold text-zinc-200">{activeExamSpec.label}</p>
                      <p className="text-[11px] text-zinc-400">
                        Domanda {examIdx + 1} di {examQuestions.length} · Risposte date:{' '}
                        {Object.keys(examAnswers).length}
                      </p>
                    </div>
                    <span
                      className={cn(
                        'rounded-xl border px-3 py-1.5 text-sm font-black tabular-nums',
                        examRemainingSec < 300
                          ? 'border-rose-500/40 bg-rose-500/15 text-rose-400'
                          : 'border-zinc-700 bg-zinc-950 text-emerald-400',
                      )}
                    >
                      {formatTimer(examRemainingSec)}
                    </span>
                  </div>

                  {/* Question Navigator Grid */}
                  <div className="flex flex-wrap gap-1.5">
                    {examQuestions.map((q, i) => {
                      const answered = examAnswers[q.questionId] !== undefined;
                      const flagged = Boolean(examFlags[q.questionId]);
                      return (
                        <button
                          key={q.questionId}
                          type="button"
                          onClick={() => setExamIdx(i)}
                          className={cn(
                            'h-7 w-7 rounded-lg border text-[11px] font-bold tabular-nums transition',
                            i === examIdx && 'ring-2 ring-emerald-400',
                            flagged
                              ? 'border-amber-400 bg-amber-400/20 text-amber-300'
                              : answered
                                ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                                : 'border-zinc-800 bg-zinc-950 text-zinc-400',
                          )}
                        >
                          {i + 1}
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="rounded-md bg-zinc-800 px-2 py-0.5 text-[10px] font-bold text-zinc-300">
                      {currentQ.subjectId}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setExamFlags((prev) => ({
                          ...prev,
                          [currentQ.questionId]: !prev[currentQ.questionId],
                        }))
                      }
                      className={cn(
                        'inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-bold',
                        isFlagged
                          ? 'border-amber-400 bg-amber-400/20 text-amber-300'
                          : 'border-zinc-700 bg-zinc-950 text-zinc-400',
                      )}
                    >
                      <Flag className="h-3 w-3" />
                      {isFlagged ? 'Da rivedere ✓' : 'Segna da rivedere'}
                    </button>
                  </div>

                  <p className="text-sm font-semibold text-zinc-100">{currentQ.text}</p>

                  <div className="space-y-2">
                    {currentQ.options.map((opt, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() =>
                          setExamAnswers((prev) => ({ ...prev, [currentQ.questionId]: idx }))
                        }
                        className={cn(
                          'flex w-full items-start gap-2.5 rounded-xl border px-3 py-2.5 text-left text-xs transition',
                          selectedAns === idx
                            ? 'border-emerald-500 bg-emerald-500/15 text-emerald-200'
                            : 'border-zinc-800 bg-zinc-950/70 text-zinc-200 hover:bg-zinc-800',
                        )}
                      >
                        <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-zinc-800 text-[10px] font-bold">
                          {LETTERS[idx]}
                        </span>
                        <span>{opt}</span>
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2">
                    <button
                      type="button"
                      disabled={examIdx === 0}
                      onClick={() => setExamIdx((i) => Math.max(0, i - 1))}
                      className="rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs font-bold text-zinc-200 disabled:opacity-40"
                    >
                      ← Prec.
                    </button>

                    {selectedAns !== undefined && (
                      <button
                        type="button"
                        onClick={() =>
                          setExamAnswers((prev) => {
                            const copy = { ...prev };
                            delete copy[currentQ.questionId];
                            return copy;
                          })
                        }
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-zinc-400 hover:text-zinc-200"
                      >
                        <RotateCcw className="h-3 w-3" /> Lascia in bianco
                      </button>
                    )}

                    {examIdx + 1 < examQuestions.length ? (
                      <button
                        type="button"
                        onClick={() => setExamIdx((i) => i + 1)}
                        className="rounded-xl bg-zinc-100 px-4 py-2 text-xs font-bold text-zinc-950"
                      >
                        Succ. →
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={finishExamSimulation}
                        className="rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-zinc-950 hover:bg-emerald-400"
                      >
                        Consegna Esame
                      </button>
                    )}
                  </div>
                </div>
              );
            })()
          )}
        </div>
      )}

      {/* ================== 3. RIPASSO CRITICO SM-2 (RF-08) ================== */}
      {mode === 'sm2' && (
        <div className="space-y-3 rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-zinc-100">Coda Ripasso Critico (SM-2)</h3>
              <p className="text-xs text-zinc-400">
                Quesiti errati o incerti schedulati per intervallo ottimale di memoria.
              </p>
            </div>
            <span className="rounded-xl bg-amber-500/15 px-2.5 py-1 text-xs font-bold text-amber-400 tabular-nums">
              {dueQuestions.length} in coda
            </span>
          </div>

          {dueQuestions.length === 0 ? (
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-center text-xs text-emerald-300">
              <CheckCircle2 className="mx-auto h-8 w-8" />
              <p className="mt-2 font-bold">Nessun quesito critico in scadenza!</p>
              <p className="mt-0.5 opacity-80">
                Gli errori commessi in Studio o Esame appariranno automaticamente qui.
              </p>
            </div>
          ) : (
            (() => {
              const q = dueQuestions[0];
              const log = sm2Logs[q.questionId];
              return (
                <div className="space-y-3 rounded-xl border border-zinc-800 bg-zinc-950/70 p-3.5">
                  <div className="flex items-center justify-between text-[11px] text-zinc-400">
                    <span className="font-bold text-emerald-400">{q.subjectId}</span>
                    <span>
                      EF {log?.easeFactor ?? 2.5} · Errori: {log?.totalErrorsCount ?? 0}
                    </span>
                  </div>
                  <p className="text-sm font-semibold text-zinc-100">{q.text}</p>

                  {!sm2Reveal ? (
                    <button
                      type="button"
                      onClick={() => setSm2Reveal(true)}
                      className="w-full rounded-xl bg-zinc-100 py-2.5 text-xs font-bold text-zinc-950"
                    >
                      Mostra Risposta & Valuta Padronanza
                    </button>
                  ) : (
                    <div className="space-y-3">
                      <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs">
                        <p className="font-bold text-emerald-300">
                          Risposta esatta: {LETTERS[q.correctIndex]}) {q.options[q.correctIndex]}
                        </p>
                        <p className="mt-1 text-zinc-300">{q.explanationStatic}</p>
                      </div>
                      <div className="grid grid-cols-3 gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            recordSm2Review(q.questionId, 1, true);
                            setSm2Reveal(false);
                          }}
                          className="rounded-xl border border-rose-500/40 bg-rose-500/15 py-2 text-xs font-bold text-rose-300"
                        >
                          Ancora Errato (1g)
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            recordSm2Review(q.questionId, 4, false);
                            setSm2Reveal(false);
                          }}
                          className="rounded-xl border border-sky-500/40 bg-sky-500/15 py-2 text-xs font-bold text-sky-300"
                        >
                          Buono
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            recordSm2Review(q.questionId, 5, false);
                            setSm2Reveal(false);
                          }}
                          className="rounded-xl border border-emerald-500/40 bg-emerald-500/15 py-2 text-xs font-bold text-emerald-300"
                        >
                          Facile
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })()
          )}
        </div>
      )}

      {/* ================== 4. IMPORTAZIONE BANCA DATI LOCALE (RF-06) ================== */}
      {mode === 'import' && (
        <div className="space-y-3 rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
          <h3 className="text-sm font-bold text-zinc-100">Importa Banca Dati Locale (JSON / CSV)</h3>
          <p className="text-xs text-zinc-400">
            Carica quesiti ufficiali in formato JSON o CSV delimitato nello store IndexedDB locale,
            isolati per sezione e indirizzo di studi.
          </p>

          <input
            ref={fileInputRef}
            type="file"
            accept=".json,.csv,text/csv,application/json"
            onChange={(e) => void handleFileUpload(e)}
            className="hidden"
          />

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex w-full items-center justify-center gap-2 rounded-xl border-2 border-dashed border-zinc-700 bg-zinc-950/60 py-6 text-xs font-bold text-zinc-200 hover:border-emerald-500/50 hover:text-emerald-300"
          >
            <Upload className="h-5 w-5" />
            Seleziona file .JSON o .CSV da importare
          </button>

          {importStatus && (
            <div
              className={cn(
                'flex items-center gap-2 rounded-xl border px-3 py-2 text-xs',
                importStatus.type === 'ok'
                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                  : 'border-rose-500/30 bg-rose-500/10 text-rose-300',
              )}
            >
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{importStatus.message}</span>
            </div>
          )}

          <div className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-3 text-[11px] text-zinc-400">
            <p className="font-bold text-zinc-200">Intestazione CSV supportata:</p>
            <code className="mt-1 block break-all text-emerald-400">
              questionId,subjectId,schoolType,examSection,text,optionA,optionB,optionC,optionD,correctIndex,explanationStatic,topic,year
            </code>
          </div>

          <a
            href={school.officialSimulatorUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-400 hover:underline"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            Apri Simulatore Ufficiale Ministero della Difesa ({school.officialSimulatorUrl})
          </a>
        </div>
      )}
    </div>
  );
}
