import type {
  AiEngineSource,
  FitnessBaseline,
  FitnessLevel,
  PhysicalTestSpec,
  ReadinessState,
} from '../../types/domain';

export const TOTAL_PLAN_WEEKS = 18; // Default fallback when no exam date is provided
export const MIN_PLAN_WEEKS = 2;
export const MAX_PLAN_WEEKS = 24;

export interface MesocycleInfo {
  id: 1 | 2 | 3 | 4;
  name: string;
  weeks: number[];
  goal: string;
}

export interface DynamicPlanSchedule {
  targetDateConcorso: string;
  daysRemaining: number;
  totalWeeks: number;
  mesocycles: MesocycleInfo[];
  isCompressed: boolean;
  phaseLabel: string;
}

export const MESOCYCLES: MesocycleInfo[] = [
  {
    id: 1,
    name: 'M1 · Base Aerobica & Tecnica',
    weeks: [1, 2, 3, 4],
    goal: 'Costruzione resistenza di base (Z2), adattamento tendineo e tecnica pulita su piegamenti e addominali.',
  },
  {
    id: 2,
    name: 'M2 · Soglia & Forza Specifica',
    weeks: [5, 6, 7, 8, 9],
    goal: 'Progressione volume ripetute 200–300 m, incremento serie forza specifica e settimana di scarico.',
  },
  {
    id: 3,
    name: 'M3 · Ritmo Gara 800m & Lattacido',
    weeks: [10, 11, 12, 13, 14],
    goal: 'Tenuta del passo gara su 300–500 m, simulazioni a tempo 60"/120" e tolleranza lattacida.',
  },
  {
    id: 4,
    name: 'M4 · Picco, Test & Tapering',
    weeks: [15, 16, 17, 18],
    goal: 'Time-trial completi sulle soglie del bando e scarico brillante pre-prova.',
  },
];

function rangeWeeks(start: number, count: number): number[] {
  return Array.from({ length: Math.max(0, count) }, (_, i) => start + i);
}

/**
 * Calcola dinamicamente durata del piano (2..24 settimane) e distribuzione dei 4 mesocicli
 * in relazione alla data impostata per la prova selettiva.
 */
export function computeDynamicPlanSchedule(
  targetDateConcorso?: string,
  now: Date = new Date(),
): DynamicPlanSchedule {
  if (!targetDateConcorso) {
    return {
      targetDateConcorso: '',
      daysRemaining: TOTAL_PLAN_WEEKS * 7,
      totalWeeks: TOTAL_PLAN_WEEKS,
      mesocycles: MESOCYCLES,
      isCompressed: false,
      phaseLabel: 'Ciclo Standard 18 Settimane',
    };
  }

  const targetMs = new Date(`${targetDateConcorso}T00:00:00`).getTime();
  if (Number.isNaN(targetMs)) {
    return {
      targetDateConcorso,
      daysRemaining: TOTAL_PLAN_WEEKS * 7,
      totalWeeks: TOTAL_PLAN_WEEKS,
      mesocycles: MESOCYCLES,
      isCompressed: false,
      phaseLabel: 'Ciclo Standard 18 Settimane',
    };
  }

  const nowDayMs = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const daysRemaining = Math.max(0, Math.round((targetMs - nowDayMs) / (24 * 3600 * 1000)));
  const rawWeeks = Math.ceil(daysRemaining / 7);
  const totalWeeks = Math.max(MIN_PLAN_WEEKS, Math.min(MAX_PLAN_WEEKS, rawWeeks || MIN_PLAN_WEEKS));

  let m1Count = 0;
  let m2Count = 0;
  let m3Count = 0;
  let m4Count = 0;

  if (totalWeeks <= 3) {
    // Ciclo ultra-breve pre-prova: solo rifinitura gara e tapering
    m3Count = totalWeeks === 3 ? 1 : 0;
    m4Count = totalWeeks - m3Count;
  } else if (totalWeeks <= 6) {
    m1Count = 1;
    m2Count = Math.max(1, Math.floor((totalWeeks - 3) / 2));
    m3Count = Math.max(1, totalWeeks - 2 - m1Count - m2Count);
    m4Count = totalWeeks - m1Count - m2Count - m3Count;
  } else {
    m4Count = Math.max(2, Math.min(4, Math.round(totalWeeks * 0.22)));
    m1Count = Math.max(1, Math.round(totalWeeks * 0.22));
    const remaining = totalWeeks - m1Count - m4Count;
    m2Count = Math.max(1, Math.ceil(remaining / 2));
    m3Count = Math.max(1, remaining - m2Count);
  }

  let cursor = 1;
  const templates = [
    { id: 1 as const, count: m1Count, base: MESOCYCLES[0] },
    { id: 2 as const, count: m2Count, base: MESOCYCLES[1] },
    { id: 3 as const, count: m3Count, base: MESOCYCLES[2] },
    { id: 4 as const, count: m4Count, base: MESOCYCLES[3] },
  ];

  const mesocycles: MesocycleInfo[] = [];
  for (const t of templates) {
    if (t.count <= 0) continue;
    mesocycles.push({
      id: t.id,
      name: t.base.name,
      weeks: rangeWeeks(cursor, t.count),
      goal: t.base.goal,
    });
    cursor += t.count;
  }

  const phaseLabel =
    totalWeeks <= 4
      ? `Sprint Finale (${totalWeeks} sett. alla prova)`
      : totalWeeks <= 10
        ? `Ciclo Compatto (${totalWeeks} sett. alla prova)`
        : `Ciclo Completo (${totalWeeks} sett. alla prova)`;

  return {
    targetDateConcorso,
    daysRemaining,
    totalWeeks,
    mesocycles,
    isCompressed: totalWeeks < 12,
    phaseLabel,
  };
}

export interface PlanBlock {
  id: string;
  label: string;
  detail: string;
  durationSeconds: number;
  exerciseId?: string; // undefined for running blocks (no images on running)
  isRunning?: boolean;
  sets?: number;
  repsLabel?: string;
  restSeconds?: number;
  zoneLabel?: string;
  runPaceMinKm?: string;
  runSplit200m?: string;
  runCadenceSpm?: string;
  cadenceBpmTarget?: number; // numeric target for live cadence metronome
}

export interface PlanDaySession {
  id: string; // e.g. "W1D1".."W24D3"
  week: number;
  mesocycle: MesocycleInfo;
  dayNumber: 1 | 2 | 3;
  title: string;
  focus: string;
  estimatedMinutes: number;
  readinessMode: 'FULL' | 'REDUCED' | 'RECOVERY_AND_QUIZ';
  adaptationNote: string;
  aiSource?: AiEngineSource;
  aiRationale?: string;
  blocks: PlanBlock[];
}

export interface ComputedTrainingPaces {
  level: FitnessLevel;
  levelLabel: string;
  current800Sec: number;
  target800Sec: number;
  weekTarget800Sec: number;
  z2PaceMinKm: string;
  tempoPaceMinKm: string;
  racePaceMinKm: string;
  raceSplit200Sec: number;
  z2Cadence: string;
  raceCadence: string;
}

export function formatPaceMinKm(secPerKm: number): string {
  const s = Math.max(150, Math.round(secPerKm));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}'${String(rem).padStart(2, '0')}"/km`;
}

export function getMesocycleForWeek(
  week: number,
  mesocycles: MesocycleInfo[] = MESOCYCLES,
): MesocycleInfo {
  return (
    mesocycles.find((m) => m.weeks.includes(week)) ??
    mesocycles[mesocycles.length - 1]
  );
}

export function evaluateFitnessLevel(
  baseline: FitnessBaseline,
  tests: PhysicalTestSpec[],
): { level: FitnessLevel; levelLabel: string } {
  const runSpec = tests.find((t) => t.code === 'RUN_800');
  const pushSpec = tests.find((t) => t.code === 'PUSHUP');
  const sitSpec = tests.find((t) => t.code === 'SITUP');

  const runPass = runSpec?.minPassThreshold ?? 230;
  const runMax = runSpec?.maxPointsTarget ?? 185;
  const pushPass = pushSpec?.minPassThreshold ?? 8;
  const pushMax = pushSpec?.maxPointsTarget ?? 22;
  const sitPass = sitSpec?.minPassThreshold ?? 14;
  const sitMax = sitSpec?.maxPointsTarget ?? 30;

  let points = 0;
  if (baseline.current800mSec <= runMax + 10) points += 2;
  else if (baseline.current800mSec <= runPass) points += 1;

  if (baseline.currentPushups >= Math.round((pushPass + pushMax) / 2)) points += 2;
  else if (baseline.currentPushups >= pushPass) points += 1;

  if (baseline.currentSitups >= Math.round((sitPass + sitMax) / 2)) points += 2;
  else if (baseline.currentSitups >= sitPass) points += 1;

  if (points >= 5) return { level: 'AVANZATO', levelLabel: 'Avanzato (Target Max Punti)' };
  if (points >= 2) return { level: 'INTERMEDIO', levelLabel: 'Intermedio (Consolidamento)' };
  return { level: 'BASE', levelLabel: 'Base (Costruzione Graduale)' };
}

export function computeTrainingPaces(
  week: number,
  baseline: FitnessBaseline,
  tests: PhysicalTestSpec[],
  readinessZone: ReadinessState['zone'],
  totalWeeks: number = TOTAL_PLAN_WEEKS,
): ComputedTrainingPaces {
  const safeTotal = Math.max(MIN_PLAN_WEEKS, Math.min(MAX_PLAN_WEEKS, Math.round(totalWeeks)));
  const safeWeek = Math.max(1, Math.min(safeTotal, Math.round(week)));
  const runSpec = tests.find((t) => t.code === 'RUN_800');
  const target800Sec = runSpec?.maxPointsTarget ?? 185;
  const current800Sec = Math.max(140, baseline.current800mSec);

  // Smooth progression peaking 1-2 weeks before the exam date (before tapering)
  const peakWeekSpan = Math.max(1, safeTotal - 2);
  const progress = Math.min(1, (safeWeek - 1) / peakWeekSpan);
  const amberOffset = readinessZone === 'AMBER' ? 6 : 0;
  const weekTarget800Sec = Math.round(
    current800Sec - (current800Sec - target800Sec) * progress + amberOffset,
  );

  // Derived paces (sec/km)
  const raceSecPerKm = (weekTarget800Sec / 800) * 1000;
  const tempoSecPerKm = raceSecPerKm + 52; // ~Z3/Z4 medio
  const z2SecPerKm = raceSecPerKm + 105; // ~Z2 facile aerobica
  const raceSplit200Sec = Math.round(weekTarget800Sec / 4);

  const { level, levelLabel } = evaluateFitnessLevel(baseline, tests);
  const z2Cadence = level === 'AVANZATO' ? '174–178 spm' : '168–174 spm';
  const raceCadence = level === 'AVANZATO' ? '186–192 spm' : '180–186 spm';

  return {
    level,
    levelLabel,
    current800Sec,
    target800Sec,
    weekTarget800Sec,
    z2PaceMinKm: `${formatPaceMinKm(z2SecPerKm - 8)} – ${formatPaceMinKm(z2SecPerKm + 10)}`,
    tempoPaceMinKm: formatPaceMinKm(tempoSecPerKm),
    racePaceMinKm: formatPaceMinKm(raceSecPerKm),
    raceSplit200Sec,
    z2Cadence,
    raceCadence,
  };
}

function buildQualityRunBlock(
  week: number,
  mesocycle: MesocycleInfo,
  totalWeeks: number,
  paces: ComputedTrainingPaces,
  reduced: boolean,
): PlanBlock {
  const weeksToExam = totalWeeks - week;
  const isFinalTapering = weeksToExam <= 0 || (totalWeeks >= 6 && weeksToExam === 1);
  const isDeload =
    !isFinalTapering &&
    totalWeeks >= 8 &&
    (week === mesocycle.weeks[mesocycle.weeks.length - 1] && (mesocycle.id === 2 || mesocycle.id === 3));

  const split200 = paces.raceSplit200Sec;
  const split300 = Math.round(split200 * 1.52);
  const split400 = Math.round(split200 * 2.04);
  const baseCadenceNum = paces.level === 'AVANZATO' ? 188 : 182;

  if (isFinalTapering) {
    return {
      id: 'd2_run',
      label: 'Tapering Pre-Prova: 3×150 m Brillanti',
      detail: `Scarico pre-concorso (${weeksToExam === 0 ? 'settimana della prova' : 'penultima settimana'}): 10' corsa facile (${paces.z2PaceMinKm}) + 3×150 m a ritmo gara senza accumulo lattacido.`,
      durationSeconds: 900,
      isRunning: true,
      sets: 3,
      repsLabel: '150 m',
      restSeconds: 120,
      zoneLabel: 'Z2 + Richiamo Z5',
      runPaceMinKm: paces.racePaceMinKm,
      runSplit200m: `${split200}" / 200m`,
      runCadenceSpm: paces.raceCadence,
      cadenceBpmTarget: baseCadenceNum,
    };
  }

  if (mesocycle.id === 1) {
    const sets = reduced ? 4 : week <= 2 ? 5 : 6;
    const rest = reduced ? 105 : 75;
    return {
      id: 'd2_run',
      label: `Ripetute ${sets}×200 m (Passo Gara Progressivo)`,
      detail: `Controllo ritmo regolare senza strappi: ${split200}" ogni 200 m con recupero al passo.`,
      durationSeconds: sets * (split200 + rest),
      isRunning: true,
      sets,
      repsLabel: '200 m',
      restSeconds: rest,
      zoneLabel: 'Z4–Z5 Tecnico',
      runPaceMinKm: paces.racePaceMinKm,
      runSplit200m: `${split200}" / 200m`,
      runCadenceSpm: paces.raceCadence,
      cadenceBpmTarget: baseCadenceNum,
    };
  }

  if (mesocycle.id === 2) {
    const sets = isDeload ? 4 : reduced ? 4 : 5;
    const rest = reduced ? 120 : 90;
    return {
      id: 'd2_run',
      label: isDeload
        ? `Scarico Brillante ${sets}×200 m`
        : `Soglia Specifica ${sets}×300 m`,
      detail: isDeload
        ? `Settimana di scarico: ${sets}×200 m sciolti a passo gara (${split200}") per assorbire il carico.`
        : `${sets}×300 m in ~${split300}" (passaggio 200 m in ${split200}") con focus cadenza alta.`,
      durationSeconds: sets * ((isDeload ? split200 : split300) + rest),
      isRunning: true,
      sets,
      repsLabel: isDeload ? '200 m' : '300 m',
      restSeconds: rest,
      zoneLabel: isDeload ? 'Z4 Scarico' : 'Z5 Ritmo 800m',
      runPaceMinKm: paces.racePaceMinKm,
      runSplit200m: `${split200}" / 200m`,
      runCadenceSpm: paces.raceCadence,
      cadenceBpmTarget: baseCadenceNum,
    };
  }

  if (mesocycle.id === 3) {
    const sets = isDeload ? 2 : reduced ? 2 : 3;
    const rest = reduced ? 210 : 180;
    return {
      id: 'd2_run',
      label: `Ritmo Gara Lattacido ${sets}×400 m + 1×200 m`,
      detail: `${sets}×400 m in ~${split400}" (200 m in ${split200}") + 200 m finale di tenuta tecnica sotto fatica.`,
      durationSeconds: sets * (split400 + rest) + split200 + 90,
      isRunning: true,
      sets: sets + 1,
      repsLabel: '400 m (+200 m)',
      restSeconds: rest,
      zoneLabel: 'Z5 Lattacido',
      runPaceMinKm: paces.racePaceMinKm,
      runSplit200m: `${split200}" / 200m`,
      runCadenceSpm: paces.raceCadence,
      cadenceBpmTarget: baseCadenceNum + 2,
    };
  }

  // M4 non-tapering weeks: Time-Trial / Simulazione Gara
  return {
    id: 'd2_run',
    label: 'Simulazione / Time-Trial Ufficiale 800 m',
    detail: `Prova cronometrata secca 800 m · Target settimana: ${Math.floor(paces.weekTarget800Sec / 60)}'${String(paces.weekTarget800Sec % 60).padStart(2, '0')}" (${split200}"/200 m).`,
    durationSeconds: paces.weekTarget800Sec + 120,
    isRunning: true,
    sets: 1,
    repsLabel: '800 m Gara',
    restSeconds: 0,
    zoneLabel: 'Z5 Gara',
    runPaceMinKm: paces.racePaceMinKm,
    runSplit200m: `${split200}" / 200m`,
    runCadenceSpm: paces.raceCadence,
    cadenceBpmTarget: baseCadenceNum + 4,
  };
}

/**
 * Genera le 3 sedute settimanali del piano modulato dinamicamente sulla data della prova
 * adattate automaticamente a:
 * 1) Data della prova selettiva (calcolo settimane residue, mesocicli e tapering)
 * 2) Stato fisico iniziale/attuale (baseline + prove registrate)
 * 3) Readiness giornaliera (Verde / Ambra / Rosso)
 */
export function buildWeekPlan(
  week: number,
  readiness: ReadinessState,
  options?: {
    baseline?: FitnessBaseline;
    tests?: PhysicalTestSpec[];
    targetDateConcorso?: string;
    now?: Date;
  },
): PlanDaySession[] {
  const schedule = computeDynamicPlanSchedule(options?.targetDateConcorso, options?.now);
  const totalWeeks = schedule.totalWeeks;
  const safeWeek = Math.max(1, Math.min(totalWeeks, Math.round(week)));
  const mesocycle = getMesocycleForWeek(safeWeek, schedule.mesocycles);
  const tests = options?.tests ?? [];
  const baseline: FitnessBaseline = options?.baseline ?? {
    current800mSec: tests.find((t) => t.code === 'RUN_800')?.minPassThreshold ?? 230,
    currentPushups: tests.find((t) => t.code === 'PUSHUP')?.minPassThreshold ?? 8,
    currentSitups: tests.find((t) => t.code === 'SITUP')?.minPassThreshold ?? 14,
  };

  const paces = computeTrainingPaces(safeWeek, baseline, tests, readiness.zone, totalWeeks);

  // Readiness < 40% (RED): commutazione d'ufficio in rigenerazione 20' + studio quiz
  if (readiness.switchToRecoveryAndQuiz) {
    return ([1, 2, 3] as const).map((dayNumber) => ({
      id: `W${safeWeek}D${dayNumber}`,
      week: safeWeek,
      mesocycle,
      dayNumber,
      title: `Giorno ${dayNumber} — Rigenerazione + Studio SM-2`,
      focus: 'Readiness < 40%: stop lavori lattacidi, recupero attivo 20\' + quiz',
      estimatedMinutes: 20,
      readinessMode: 'RECOVERY_AND_QUIZ',
      adaptationNote:
        'Readiness ROSSA (< 40%): la seduta atletica è commutata d’ufficio in mobilità defaticante; il tempo rimanente è riallocato al ripasso quiz SM-2.',
      aiSource: 'standard',
      blocks: [
        {
          id: `rec_${dayNumber}_1`,
          label: 'Mobilità Articolare & Respirazione (Casa)',
          detail: '2 serie × 60" per lato di World’s Greatest Stretch e Hip 90/90 lenti.',
          durationSeconds: 600,
          exerciseId: 'MOBILITY_FLOW',
          sets: 2,
          repsLabel: '60" / lato',
          restSeconds: 30,
        },
        {
          id: `rec_${dayNumber}_2`,
          label: 'Decompressione Lombare & Core Leggero',
          detail: '2 serie × 10 rip lente di Bird-Dog senza affaticamento muscolare.',
          durationSeconds: 600,
          exerciseId: 'PLANK_CORE',
          sets: 2,
          repsLabel: '10 rip lente',
          restSeconds: 45,
        },
      ],
    }));
  }

  const reduced = readiness.zone === 'AMBER';
  const mode: PlanDaySession['readinessMode'] = reduced ? 'REDUCED' : 'FULL';
  const adaptationNote = reduced
    ? 'Readiness AMBRA (40-64%): serie ridotte del 25%, recupero +30" e passo leggermente più conservativo.'
    : `Readiness VERDE (≥ 65%): carico pieno ${mesocycle.name} calibrato su livello ${paces.levelLabel}.`;

  // Progressive strength prescription scaled to dynamic totalWeeks
  const pushTarget = tests.find((t) => t.code === 'PUSHUP')?.maxPointsTarget ?? 22;
  const sitTarget = tests.find((t) => t.code === 'SITUP')?.maxPointsTarget ?? 30;
  const strengthProgress = Math.min(1, (safeWeek - 1) / Math.max(1, totalWeeks - 2));
  const isTapering = totalWeeks - safeWeek <= 1;

  const pushSets = reduced || isTapering ? 3 : mesocycle.id === 1 ? 4 : mesocycle.id <= 3 ? 5 : 3;
  const pushRepsPerSet = Math.max(
    4,
    Math.round(
      (baseline.currentPushups * 0.6 + (pushTarget * 0.72 - baseline.currentPushups * 0.6) * strengthProgress) *
        (reduced ? 0.85 : isTapering ? 0.8 : 1),
    ),
  );
  const pushRest = reduced ? 120 : 90;

  const sitSets = reduced || isTapering ? 3 : mesocycle.id === 1 ? 3 : 4;
  const sitRepsPerSet = Math.max(
    8,
    Math.round(
      (baseline.currentSitups * 0.65 + (sitTarget * 0.8 - baseline.currentSitups * 0.65) * strengthProgress) *
        (reduced ? 0.85 : isTapering ? 0.8 : 1),
    ),
  );
  const sitRest = reduced ? 75 : 45;

  const z2Minutes = reduced || isTapering ? 12 : mesocycle.id === 1 ? 15 : mesocycle.id <= 3 ? 20 : 15;
  const stridesSets = reduced || isTapering ? 4 : mesocycle.id === 1 ? 4 : 6;
  const progMinutes = reduced || isTapering ? 16 : mesocycle.id === 1 ? 20 : mesocycle.id <= 3 ? 25 : 18;
  const z2CadenceNum = paces.level === 'AVANZATO' ? 176 : 170;

  const day1: PlanDaySession = {
    id: `W${safeWeek}D1`,
    week: safeWeek,
    mesocycle,
    dayNumber: 1,
    title: 'Giorno 1 — Base Aerobica, Tecnica e Spinta',
    focus: `Piegamenti ${pushSets}×${pushRepsPerSet}, Fondo Z2 (${paces.z2PaceMinKm}) e allunghi`,
    estimatedMinutes: reduced ? 32 : 44,
    readinessMode: mode,
    adaptationNote,
    aiSource: 'standard',
    blocks: [
      {
        id: 'd1_mob',
        label: 'Riscaldamento in Strada (100% in Piedi)',
        detail: '2 giri in piedi: Jumping Jacks, Lunge Knee Drive, Calf Raises, Single-Leg RDL. Zero esercizi a terra.',
        durationSeconds: 360,
        exerciseId: 'WARMUP_STREET',
        sets: 2,
        repsLabel: '45" × 4 es.',
        restSeconds: 15,
      },
      {
        id: 'd1_push',
        label: `Forza Specifica: Piegamenti Tecnici (${pushSets} serie)`,
        detail: `${pushSets} serie × ${pushRepsPerSet} rip pulite con fermo 1" a 5 cm dal suolo (rec. ${pushRest}").`,
        durationSeconds: pushSets * (35 + pushRest),
        exerciseId: 'PUSHUP',
        sets: pushSets,
        repsLabel: `${pushRepsPerSet} rip`,
        restSeconds: pushRest,
      },
      {
        id: 'd1_z2',
        label: `Fondo Aerobico Continuo (${z2Minutes} min)`,
        detail: `Corsa fluida in Zona 2 a passo ${paces.z2PaceMinKm} · Cadenza target ${paces.z2Cadence}.`,
        durationSeconds: z2Minutes * 60,
        isRunning: true,
        sets: 1,
        repsLabel: `${z2Minutes} min`,
        zoneLabel: 'Z2 Aerobica',
        runPaceMinKm: paces.z2PaceMinKm,
        runCadenceSpm: paces.z2Cadence,
        cadenceBpmTarget: z2CadenceNum,
      },
      {
        id: 'd1_drills',
        label: `Allunghi Tecnici (${stridesSets}×80 m)`,
        detail: `${stridesSets} allunghi sciolti in progressione con focus cadenza rapida e postura alta.`,
        durationSeconds: stridesSets * 55,
        isRunning: true,
        sets: stridesSets,
        repsLabel: '80 m',
        restSeconds: 45,
        zoneLabel: 'Meccanica',
        runPaceMinKm: paces.racePaceMinKm,
        runCadenceSpm: paces.raceCadence,
        cadenceBpmTarget: z2CadenceNum + 12,
      },
    ],
  };

  const day2Run = buildQualityRunBlock(safeWeek, mesocycle, totalWeeks, paces, reduced);
  const day2: PlanDaySession = {
    id: `W${safeWeek}D2`,
    week: safeWeek,
    mesocycle,
    dayNumber: 2,
    title: 'Giorno 2 — Ritmo Gara 800 m e Addominali',
    focus: `${day2Run.label} · Addominali ${sitSets}×${sitRepsPerSet}`,
    estimatedMinutes: reduced ? 32 : 42,
    readinessMode: mode,
    adaptationNote,
    aiSource: 'standard',
    blocks: [
      {
        id: 'd2_warm',
        label: 'Riscaldamento in Strada (In Piedi) + 3 Allunghi',
        detail: '2 giri in piedi (Jumping Jacks, Lunge Knee Drive, Calf Raises, Single-Leg RDL) + 3 allunghi progressivi.',
        durationSeconds: 480,
        exerciseId: 'WARMUP_STREET',
        sets: 2,
        repsLabel: '45" × 4 es.',
        restSeconds: 15,
      },
      day2Run,
      {
        id: 'd2_abs',
        label: `Addominali Regolamentari (${sitSets} serie)`,
        detail: `${sitSets} serie × ${sitRepsPerSet} rip controllate senza slancio braccia (rec. ${sitRest}").`,
        durationSeconds: sitSets * (45 + sitRest),
        exerciseId: 'SITUP',
        sets: sitSets,
        repsLabel: `${sitRepsPerSet} rip`,
        restSeconds: sitRest,
      },
    ],
  };

  const legsSets = reduced || isTapering ? 2 : 3;
  const coreSets = reduced || isTapering ? 2 : 3;

  const day3: PlanDaySession = {
    id: `W${safeWeek}D3`,
    week: safeWeek,
    mesocycle,
    dayNumber: 3,
    title: 'Giorno 3 — Fondo Progressivo, Forza Gambe & Core',
    focus: `Progressivo ${progMinutes}' (${paces.tempoPaceMinKm}) · Forza ${legsSets} serie · Core ${coreSets} serie`,
    estimatedMinutes: reduced ? 36 : 48,
    readinessMode: mode,
    adaptationNote,
    aiSource: 'standard',
    blocks: [
      {
        id: 'd3_prog',
        label: `Fondo Progressivo (${progMinutes} min)`,
        detail: `Prima metà facile (${paces.z2PaceMinKm}), seconda metà a passo medio (${paces.tempoPaceMinKm}), ultimi 2' a passo 800 m.`,
        durationSeconds: progMinutes * 60,
        isRunning: true,
        sets: 1,
        repsLabel: `${progMinutes} min`,
        zoneLabel: 'Z2 → Z4',
        runPaceMinKm: `${paces.z2PaceMinKm.split('–')[0].trim()} → ${paces.tempoPaceMinKm}`,
        runCadenceSpm: `${z2CadenceNum}–${z2CadenceNum + 8} spm`,
        cadenceBpmTarget: z2CadenceNum + 4,
      },
      {
        id: 'd3_legs',
        label: `Forza Gambe in Piedi (${legsSets} serie)`,
        detail: `${legsSets} serie × 12 Air Squat + 6 Broad Jump + 15 Calf Raises (rec. ${reduced ? '90"' : '60"'}).`,
        durationSeconds: legsSets * 120,
        exerciseId: 'SQUAT_DRIVE',
        sets: legsSets,
        repsLabel: '12+6+15 rip',
        restSeconds: reduced ? 90 : 60,
      },
      {
        id: 'd3_pull',
        label: `Dorso & Spalle (${legsSets} serie — Tappetino)`,
        detail: `${legsSets} serie × 30" Superman Hold + 10 Plank Up-Down per tenuta posturale.`,
        durationSeconds: legsSets * 100,
        exerciseId: 'PULLUP',
        sets: legsSets,
        repsLabel: '30" + 10 rip',
        restSeconds: reduced ? 90 : 60,
      },
      {
        id: 'd3_core',
        label: `Core Anti-Rotazione (${coreSets} serie — Tappetino)`,
        detail: `${coreSets} serie × 45" Plank frontale + 30"/lato Plank laterale + 10 Bird-Dog.`,
        durationSeconds: coreSets * 130,
        exerciseId: 'PLANK_CORE',
        sets: coreSets,
        repsLabel: '45" + 30" + 10',
        restSeconds: reduced ? 75 : 45,
      },
    ],
  };

  return [day1, day2, day3];
}
