import { Capacitor, registerPlugin } from '@capacitor/core';
import { z } from 'zod';
import type {
  AiEngineSource,
  BiometricSnap,
  FitnessBaseline,
  FitnessSession,
  PhysicalTestSpec,
  ReadinessState,
  WorkoutBiometricsSummary,
} from '../types/domain';
import {
  buildWeekPlan,
  computeDynamicPlanSchedule,
  type DynamicPlanSchedule,
  type PlanBlock,
  type PlanDaySession,
} from '../modules/fitness-tests/plan8Weeks';

const GEMINI_ENDPOINT =
  'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent';

export interface NativeAiAvailabilityResult {
  available: boolean;
  provider?: string;
  modelName?: string;
  reason?: string;
}

export interface NativeAiPluginInterface {
  isAvailable(): Promise<NativeAiAvailabilityResult>;
  generateText(options: {
    systemPrompt: string;
    userPrompt: string;
  }): Promise<{ text: string; provider: string }>;
}

const NativeAi = registerPlugin<NativeAiPluginInterface>('NativeAi');

export interface AiEngineInfo {
  source: AiEngineSource;
  label: string;
  modelName: string;
  reason?: string;
}

export interface AdaptiveWeekPlanResult {
  schedule: DynamicPlanSchedule;
  sessions: PlanDaySession[];
  engine: AiEngineInfo;
  coachingSummary: string;
  biometricInsights: string[];
  generatedAt: number;
}

export interface LiveWorkoutCoachingRequest {
  block: PlanBlock;
  sessionTitle: string;
  currentHrBpm: number | null;
  avgHrBpm: number | null;
  maxHrBpm: number | null;
  rpe: number | null;
  elapsedSeconds: number;
  readiness: ReadinessState;
  daysToExam: number;
  geminiApiKey: string;
  nativeAiOverride?: NativeAiPluginInterface;
  fetchImpl?: typeof fetch;
}

export interface LiveWorkoutCoachingAdvice {
  cue: string;
  action: 'KEEP' | 'EASE_OFF' | 'ADD_REST' | 'PUSH';
  extraRestSeconds: number;
  paceAdjustmentLabel: string;
  source: AiEngineSource;
}

const aiPlanRefinementSchema = z.object({
  coachingSummary: z.string(),
  biometricInsights: z.array(z.string()).default([]),
  dayAdjustments: z
    .array(
      z.object({
        dayNumber: z.union([z.literal(1), z.literal(2), z.literal(3)]),
        adaptationNote: z.string(),
        volumeFactor: z.number().min(0.7).max(1.15).optional(),
        extraRestSeconds: z.number().min(-15).max(45).optional(),
        paceDeltaSecondsPer200m: z.number().min(-3).max(5).optional(),
      }),
    )
    .default([]),
});

const liveCoachingSchema = z.object({
  cue: z.string(),
  action: z.enum(['KEEP', 'EASE_OFF', 'ADD_REST', 'PUSH']),
  extraRestSeconds: z.number().min(0).max(60),
  paceAdjustmentLabel: z.string(),
});

function extractJsonObject(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced?.[1]) return fenced[1].trim();
  const start = trimmed.indexOf('{');
  const end = trimmed.lastIndexOf('}');
  if (start >= 0 && end > start) {
    return trimmed.slice(start, end + 1);
  }
  return trimmed;
}

/**
 * Rileva il motore AI prioritario secondo la gerarchia richiesta:
 * 1) AI nativa on-device (es. Apple Intelligence su iPhone 16 Pro / iOS 26+)
 * 2) Gemini API (se chiave BYOK configurata)
 * 3) Piano Standard deterministico
 */
export async function detectAvailableAiEngine(
  geminiApiKey: string,
  nativeAiOverride?: NativeAiPluginInterface,
): Promise<AiEngineInfo> {
  const plugin = nativeAiOverride ?? (Capacitor.isNativePlatform() ? NativeAi : null);

  if (plugin) {
    try {
      const status = await plugin.isAvailable();
      if (status.available) {
        return {
          source: 'apple_intelligence',
          label: status.modelName || 'Apple Intelligence (On-Device)',
          modelName: status.modelName || 'Apple Intelligence',
        };
      }
    } catch {
      // Fallback cleanly to Gemini or Standard
    }
  }

  if (geminiApiKey.trim().length > 0) {
    return {
      source: 'gemini',
      label: 'Gemini 2.5 Flash (API Key)',
      modelName: 'gemini-2.5-flash',
    };
  }

  return {
    source: 'standard',
    label: 'Piano Standard (Deterministico)',
    modelName: 'deterministic',
    reason: 'AI nativa non disponibile e nessuna chiave Gemini configurata',
  };
}

function summarizeBiometricsForAi(
  biometrics: BiometricSnap[],
  readiness: ReadinessState,
  recentSessions: FitnessSession[],
): { summaryText: string; insights: string[] } {
  const sorted = [...biometrics].sort((a, b) => b.timestamp - a.timestamp);
  const recent7 = sorted.slice(0, 7);
  const avgHrv =
    recent7.length > 0
      ? Math.round(recent7.reduce((s, b) => s + b.hrvRmssd, 0) / recent7.length)
      : readiness.hrvRmssd;
  const avgRhr =
    recent7.length > 0
      ? Math.round(recent7.reduce((s, b) => s + b.restingHR, 0) / recent7.length)
      : readiness.restingHR;
  const avgSleepH =
    recent7.length > 0
      ? Number(
          (
            recent7.reduce((s, b) => s + b.sleepMinutesTotal, 0) /
            recent7.length /
            60
          ).toFixed(1),
        )
      : readiness.sleepHours;

  const workoutBioSessions = recentSessions
    .filter((s) => s.workoutBiometrics && (s.workoutBiometrics.avgHrBpm || s.workoutBiometrics.rpe))
    .slice(0, 5);

  const workoutLines = workoutBioSessions.map((s) => {
    const wb = s.workoutBiometrics as WorkoutBiometricsSummary;
    const hrPart = wb.avgHrBpm ? `FC media ${wb.avgHrBpm} bpm (max ${wb.maxHrBpm ?? wb.avgHrBpm})` : 'FC n/d';
    const rpePart = wb.rpe ? `RPE ${wb.rpe}/10` : 'RPE n/d';
    return `- ${s.title}: ${hrPart}, ${rpePart}`;
  });

  const insights: string[] = [
    `Readiness ${readiness.score}% (${readiness.zone}) · HRV ${readiness.hrvRmssd} ms (media 7gg ${avgHrv} ms) · RHR ${readiness.restingHR} bpm`,
    `Sonno ultimo ciclo ${readiness.sleepHours}h (media 7gg ${avgSleepH}h) · SpO2 ${readiness.spo2}%`,
  ];

  if (workoutBioSessions.length > 0) {
    const avgWorkoutHr = Math.round(
      workoutBioSessions.reduce((acc, s) => acc + (s.workoutBiometrics?.avgHrBpm ?? 0), 0) /
        Math.max(1, workoutBioSessions.filter((s) => s.workoutBiometrics?.avgHrBpm).length),
    );
    const avgRpe = (
      workoutBioSessions.reduce((acc, s) => acc + (s.workoutBiometrics?.rpe ?? 0), 0) /
      Math.max(1, workoutBioSessions.filter((s) => s.workoutBiometrics?.rpe).length)
    ).toFixed(1);
    insights.push(
      `Ultime ${workoutBioSessions.length} sedute con telemetria: ${avgWorkoutHr > 0 ? `FC media ${avgWorkoutHr} bpm` : 'FC live non registrata'}${Number(avgRpe) > 0 ? ` · RPE medio ${avgRpe}/10` : ''}`,
    );
  }

  const summaryText = [
    `Readiness attuale: ${readiness.score}/100 (${readiness.zone})`,
    `HRV attuale: ${readiness.hrvRmssd} ms (media 7gg: ${avgHrv} ms)`,
    `RHR attuale: ${readiness.restingHR} bpm (media 7gg: ${avgRhr} bpm)`,
    `Sonno: ${readiness.sleepHours}h (media 7gg: ${avgSleepH}h), SpO2: ${readiness.spo2}%`,
    workoutLines.length > 0
      ? `Biometria registrata durante gli ultimi allenamenti:\n${workoutLines.join('\n')}`
      : 'Nessuna telemetria intra-allenamento precedente registrata.',
  ].join('\n');

  return { summaryText, insights };
}

async function callGeminiJson(
  systemPrompt: string,
  userPrompt: string,
  apiKey: string,
  fetchImpl: typeof fetch = fetch,
): Promise<string> {
  const res = await fetchImpl(GEMINI_ENDPOINT, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey.trim(),
    },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: systemPrompt }] },
      contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
      generationConfig: { responseMimeType: 'application/json' },
    }),
  });

  if (!res.ok) {
    throw new Error(`GEMINI_HTTP_${res.status}`);
  }

  const json = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const rawText = json.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!rawText) throw new Error('GEMINI_EMPTY_RESPONSE');
  return rawText;
}

function applyAiAdjustmentsToSessions(
  baseSessions: PlanDaySession[],
  parsed: z.infer<typeof aiPlanRefinementSchema>,
  source: AiEngineSource,
): PlanDaySession[] {
  return baseSessions.map((session) => {
    const adj = parsed.dayAdjustments.find((a) => a.dayNumber === session.dayNumber);
    if (!adj) {
      return { ...session, aiSource: source };
    }

    const volumeFactor = adj.volumeFactor ?? 1;
    const extraRest = Math.round(adj.extraRestSeconds ?? 0);
    const paceDelta = Math.round(adj.paceDeltaSecondsPer200m ?? 0);

    const updatedBlocks = session.blocks.map((block) => {
      const next: PlanBlock = { ...block };
      if (next.sets && next.sets > 1 && volumeFactor !== 1) {
        next.sets = Math.max(1, Math.round(next.sets * volumeFactor));
      }
      if (next.restSeconds && extraRest !== 0) {
        next.restSeconds = Math.max(20, next.restSeconds + extraRest);
      }
      if (next.isRunning && next.runSplit200m && paceDelta !== 0) {
        const m = next.runSplit200m.match(/(\d+)/);
        if (m) {
          const updatedSplit = Math.max(28, Number(m[1]) + paceDelta);
          next.runSplit200m = `${updatedSplit}" / 200m`;
        }
      }
      return next;
    });

    return {
      ...session,
      aiSource: source,
      aiRationale: adj.adaptationNote,
      adaptationNote: adj.adaptationNote,
      blocks: updatedBlocks,
    };
  });
}

/**
 * Genera il piano settimanale modulato sulla data della prova e affinato con AI + biometria:
 * 1) Native AI on-device (Apple Intelligence su iPhone 16 Pro / iOS 26+)
 * 2) Gemini 2.5 Flash (se API key configurata)
 * 3) Piano Standard deterministico (fallback garantito offline)
 */
export async function generateAdaptiveWeekPlan(params: {
  week: number;
  targetDateConcorso: string;
  readiness: ReadinessState;
  baseline: FitnessBaseline;
  tests: PhysicalTestSpec[];
  biometrics: BiometricSnap[];
  fitnessSessions: FitnessSession[];
  geminiApiKey: string;
  now?: Date;
  nativeAiOverride?: NativeAiPluginInterface;
  fetchImpl?: typeof fetch;
}): Promise<AdaptiveWeekPlanResult> {
  const {
    week,
    targetDateConcorso,
    readiness,
    baseline,
    tests,
    biometrics,
    fitnessSessions,
    geminiApiKey,
    now,
    nativeAiOverride,
    fetchImpl,
  } = params;

  const schedule = computeDynamicPlanSchedule(targetDateConcorso, now);
  const safeWeek = Math.max(1, Math.min(schedule.totalWeeks, Math.round(week)));
  const baseSessions = buildWeekPlan(safeWeek, readiness, {
    baseline,
    tests,
    targetDateConcorso,
    now,
  });

  const { summaryText, insights } = summarizeBiometricsForAi(
    biometrics,
    readiness,
    fitnessSessions,
  );

  const detectedEngine = await detectAvailableAiEngine(geminiApiKey, nativeAiOverride);

  // Tier 3: Standard deterministic plan (or RED readiness forced recovery)
  if (detectedEngine.source === 'standard' || readiness.switchToRecoveryAndQuiz) {
    return {
      schedule,
      sessions: baseSessions,
      engine: detectedEngine.source === 'standard' ? detectedEngine : detectedEngine,
      coachingSummary: readiness.switchToRecoveryAndQuiz
        ? `Readiness critica (${readiness.score}%): protezione automatica con rigenerazione attiva a ${schedule.daysRemaining} giorni dalla prova.`
        : `Piano standard modulato su ${schedule.totalWeeks} settimane (${schedule.daysRemaining} giorni alla prova del ${targetDateConcorso || 'bando'}).`,
      biometricInsights: insights,
      generatedAt: Date.now(),
    };
  }

  const systemPrompt =
    'Sei un preparatore atletico per concorsi militari (800m, piegamenti, addominali). ' +
    'Affina il piano settimanale in base ai giorni mancanti alla prova e ai dati biometrici (HRV, RHR, sonno e telemetria degli allenamenti). ' +
    'Rispondi SOLO con JSON valido con struttura: ' +
    '{ "coachingSummary": string, "biometricInsights": string[], "dayAdjustments": [{ "dayNumber": 1|2|3, "adaptationNote": string, "volumeFactor": number, "extraRestSeconds": number, "paceDeltaSecondsPer200m": number }] }. ' +
    'Limiti sicuri: volumeFactor tra 0.75 e 1.15, extraRestSeconds tra -15 e 45, paceDeltaSecondsPer200m tra -3 e 5.';

  const userPrompt = [
    `Data prova: ${targetDateConcorso} (mancano ${schedule.daysRemaining} giorni · Settimana ${safeWeek}/${schedule.totalWeeks} · ${schedule.phaseLabel})`,
    `Baseline atleta: 800m ${baseline.current800mSec}s, piegamenti ${baseline.currentPushups}, addominali ${baseline.currentSitups}`,
    `Dati biometrici e allenamenti:\n${summaryText}`,
    `Sedute base della settimana:`,
    ...baseSessions.map((s) => `- Giorno ${s.dayNumber}: ${s.title} | ${s.focus}`),
    'Restituisci il JSON di affinamento in italiano sintetico e concreto.',
  ].join('\n\n');

  const plugin = nativeAiOverride ?? (Capacitor.isNativePlatform() ? NativeAi : null);

  // Try Tier 1: Native Apple Intelligence
  if (detectedEngine.source === 'apple_intelligence' && plugin) {
    try {
      const nativeRes = await plugin.generateText({ systemPrompt, userPrompt });
      const parsed = aiPlanRefinementSchema.parse(JSON.parse(extractJsonObject(nativeRes.text)));
      return {
        schedule,
        sessions: applyAiAdjustmentsToSessions(baseSessions, parsed, 'apple_intelligence'),
        engine: detectedEngine,
        coachingSummary: parsed.coachingSummary,
        biometricInsights: parsed.biometricInsights.length > 0 ? parsed.biometricInsights : insights,
        generatedAt: Date.now(),
      };
    } catch {
      // Fall through to Gemini if key available, otherwise Standard
    }
  }

  // Try Tier 2: Gemini API
  if (geminiApiKey.trim().length > 0) {
    try {
      const raw = await callGeminiJson(systemPrompt, userPrompt, geminiApiKey, fetchImpl);
      const parsed = aiPlanRefinementSchema.parse(JSON.parse(extractJsonObject(raw)));
      return {
        schedule,
        sessions: applyAiAdjustmentsToSessions(baseSessions, parsed, 'gemini'),
        engine: {
          source: 'gemini',
          label: 'Gemini 2.5 Flash (API Key)',
          modelName: 'gemini-2.5-flash',
        },
        coachingSummary: parsed.coachingSummary,
        biometricInsights: parsed.biometricInsights.length > 0 ? parsed.biometricInsights : insights,
        generatedAt: Date.now(),
      };
    } catch {
      // Fall through to Tier 3 Standard
    }
  }

  // Tier 3 Fallback: Standard deterministic
  return {
    schedule,
    sessions: baseSessions,
    engine: {
      source: 'standard',
      label: 'Piano Standard (Fallback)',
      modelName: 'deterministic',
    },
    coachingSummary: `Piano standard modulato su ${schedule.totalWeeks} settimane (${schedule.daysRemaining} giorni alla prova).`,
    biometricInsights: insights,
    generatedAt: Date.now(),
  };
}

function buildDeterministicLiveCoaching(
  req: LiveWorkoutCoachingRequest,
): LiveWorkoutCoachingAdvice {
  const hr = req.currentHrBpm;
  const rpe = req.rpe;
  const isZ2 = (req.block.zoneLabel ?? '').includes('Z2') && !(req.block.zoneLabel ?? '').includes('Z5');

  if ((hr && hr >= 182) || (rpe && rpe >= 9)) {
    return {
      cue: 'Deriva cardiaca alta: aggiungi 30 secondi di recupero e alleggerisci il passo di 3 secondi ogni 200 metri.',
      action: 'ADD_REST',
      extraRestSeconds: 30,
      paceAdjustmentLabel: '+3" / 200m',
      source: 'standard',
    };
  }

  if (isZ2 && hr && hr >= 158) {
    return {
      cue: 'Frequenza cardiaca sopra Zona 2: rallenta leggermente per restare aerobico e preservare energia per la qualità.',
      action: 'EASE_OFF',
      extraRestSeconds: 15,
      paceAdjustmentLabel: '+10" / km',
      source: 'standard',
    };
  }

  if (hr && hr <= 135 && req.block.isRunning && !isZ2 && (rpe === null || rpe <= 6)) {
    return {
      cue: 'Ottimo margine cardiaco: puoi mantenere la cadenza alta e spingere 1-2 secondi più brillante nei 200m.',
      action: 'PUSH',
      extraRestSeconds: 0,
      paceAdjustmentLabel: '-2" / 200m',
      source: 'standard',
    };
  }

  return {
    cue: 'Parametri biometrici in linea con il blocco corrente: mantieni ritmo e tecnica pulita.',
    action: 'KEEP',
    extraRestSeconds: 0,
    paceAdjustmentLabel: 'Passo confermato',
    source: 'standard',
  };
}

/**
 * Coaching biometrico IN TEMPO REALE durante l'allenamento.
 * Segue la stessa gerarchia AI: Apple Intelligence nativa -> Gemini -> Regole standard.
 */
export async function requestLiveWorkoutCoaching(
  req: LiveWorkoutCoachingRequest,
): Promise<LiveWorkoutCoachingAdvice> {
  const engine = await detectAvailableAiEngine(req.geminiApiKey, req.nativeAiOverride);
  if (engine.source === 'standard') {
    return buildDeterministicLiveCoaching(req);
  }

  const systemPrompt =
    'Sei un coach atletico live durante un allenamento per concorsi militari. ' +
    'Analizza frequenza cardiaca live, RPE e readiness per dare un singolo micro-aggiustamento immediato in italiano (max 22 parole). ' +
    'Rispondi SOLO JSON: { "cue": string, "action": "KEEP"|"EASE_OFF"|"ADD_REST"|"PUSH", "extraRestSeconds": number (0..60), "paceAdjustmentLabel": string }.';

  const userPrompt = [
    `Seduta: ${req.sessionTitle} · Blocco attuale: ${req.block.label} (${req.block.zoneLabel ?? 'Forza/Tecnica'})`,
    `Target blocco: passo ${req.block.runPaceMinKm ?? 'n/d'}, split ${req.block.runSplit200m ?? 'n/d'}, recupero ${req.block.restSeconds ?? 0}s`,
    `Biometria LIVE: FC attuale ${req.currentHrBpm ?? 'n/d'} bpm, FC media ${req.avgHrBpm ?? 'n/d'} bpm, FC max ${req.maxHrBpm ?? 'n/d'} bpm, RPE ${req.rpe ?? 'n/d'}/10`,
    `Readiness pre-seduta: ${req.readiness.score}% (${req.readiness.zone}) · Giorni alla prova: ${req.daysToExam}`,
  ].join('\n');

  const plugin = req.nativeAiOverride ?? (Capacitor.isNativePlatform() ? NativeAi : null);

  if (engine.source === 'apple_intelligence' && plugin) {
    try {
      const res = await plugin.generateText({ systemPrompt, userPrompt });
      const parsed = liveCoachingSchema.parse(JSON.parse(extractJsonObject(res.text)));
      return { ...parsed, source: 'apple_intelligence' };
    } catch {
      // Fall back to Gemini or standard
    }
  }

  if (req.geminiApiKey.trim().length > 0) {
    try {
      const raw = await callGeminiJson(systemPrompt, userPrompt, req.geminiApiKey, req.fetchImpl);
      const parsed = liveCoachingSchema.parse(JSON.parse(extractJsonObject(raw)));
      return { ...parsed, source: 'gemini' };
    } catch {
      // Fall back to standard
    }
  }

  return buildDeterministicLiveCoaching(req);
}
