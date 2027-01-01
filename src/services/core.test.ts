import { describe, expect, it } from 'vitest';
import { loadAndValidateConfig } from '../config/configLoader';
import { computeReadiness } from './readiness';
import { buildWeekPlan, computeDynamicPlanSchedule } from '../modules/fitness-tests/plan8Weeks';
import {
  detectAvailableAiEngine,
  generateAdaptiveWeekPlan,
  requestLiveWorkoutCoaching,
  type NativeAiPluginInterface,
} from './trainingPlanAi';
import { getDueSm2QuestionIds, updateSm2Log } from '../modules/study-quizzes/engines/sm2Engine';
import { parseQuizBankFile } from '../modules/study-quizzes/engines/quizImporter';
import { decryptBackup, encryptBackup } from '../db/cryptoBackup';
import { advanceGuidedWorkoutByDelta } from './workoutLiveSession';
import type { RankAppSnapshot } from '../db/appDatabase';
import type { UserConfig } from '../types/domain';

const baseConfig: UserConfig = {
  id: 'u1',
  candidateName: 'Test',
  gender: 'F',
  schoolTarget: 'NUN',
  classTarget: 'SCIENTIFICO',
  geminiApiKey: '',
  targetDateConcorso: '2027-04-15',
  restingHrBaseline: 56,
  currentWeek: 1,
  theme: 'dark',
  readinessOverride: null,
};

describe('RankApp Core Engines (EARS RF-01..RF-10)', () => {
  it('RF-01: loads and validates externalized JSON configs locally', () => {
    const cfg = loadAndValidateConfig();
    expect(cfg.bandi.schools.length).toBeGreaterThanOrEqual(2);
    expect(cfg.bandi.defaults.gender).toBe('F');
    expect(cfg.bandi.defaults.schoolId).toBe('NUN');
    expect(cfg.strings.appName).toBe('WakeUp');
    expect(cfg.prompts.quizTutorSystem.length).toBeGreaterThan(20);
  });

  it('RF-03: adapts 8-week plan when readiness is RED (<40%) or AMBER (40-64%)', () => {
    const { strings } = loadAndValidateConfig();

    const redReadiness = computeReadiness(
      { ...baseConfig, readinessOverride: 32 },
      [],
      [],
      strings,
    );
    expect(redReadiness.zone).toBe('RED');
    expect(redReadiness.switchToRecoveryAndQuiz).toBe(true);

    const redPlan = buildWeekPlan(2, redReadiness);
    expect(redPlan[0].readinessMode).toBe('RECOVERY_AND_QUIZ');

    const amberReadiness = computeReadiness(
      { ...baseConfig, readinessOverride: 52 },
      [],
      [],
      strings,
    );
    expect(amberReadiness.zone).toBe('AMBER');
    expect(amberReadiness.volumeMultiplier).toBe(0.75);
    const amberPlan = buildWeekPlan(2, amberReadiness);
    expect(amberPlan[0].readinessMode).toBe('REDUCED');

    // 4+ months (18-week) progression with pace, cadence, and sets
    const greenReadiness = computeReadiness(
      { ...baseConfig, readinessOverride: 82 },
      [],
      [],
      strings,
    );
    const w1Plan = buildWeekPlan(1, greenReadiness, {
      baseline: { current800mSec: 250, currentPushups: 6, currentSitups: 12 },
    });
    const w14Plan = buildWeekPlan(14, greenReadiness, {
      baseline: { current800mSec: 250, currentPushups: 6, currentSitups: 12 },
    });
    expect(w1Plan[0].mesocycle.id).toBe(1);
    expect(w14Plan[0].mesocycle.id).toBe(3);
    expect(w1Plan[1].blocks[1].runPaceMinKm).toBeDefined();
    expect(w1Plan[1].blocks[1].runCadenceSpm).toBeDefined();
    expect(w1Plan[0].blocks[1].sets).toBeGreaterThanOrEqual(4);
  });

  it('RF-06: imports JSON and CSV quiz banks cleanly', () => {
    const csv = [
      'questionId,subjectId,schoolType,examSection,text,optionA,optionB,optionC,optionD,correctIndex,explanationStatic,topic,year',
      'Q1,FISICA,SCIENTIFICO,DIDATTICA,Unità di misura della forza?,Joule,Newton,Watt,Pascal,1,La forza si misura in Newton (N).,Meccanica,2026',
    ].join('\n');

    const parsedCsv = parseQuizBankFile(csv, 'banca.csv');
    expect(parsedCsv).toHaveLength(1);
    expect(parsedCsv[0].subjectId).toBe('FISICA');
    expect(parsedCsv[0].correctIndex).toBe(1);

    const json = JSON.stringify([
      {
        subjectId: 'LOGICA',
        text: '2, 4, 8, 16, ...?',
        options: ['24', '30', '32', '64'],
        correctIndex: 2,
      },
    ]);
    const parsedJson = parseQuizBankFile(json, 'logica.json');
    expect(parsedJson).toHaveLength(1);
    expect(parsedJson[0].options[2]).toBe('32');
  });

  it('RF-08: updates SM-2 intervals and ease factor accurately', () => {
    const now = 1_700_000_000_000;
    const errLog = updateSm2Log(undefined, 'LOG_001', 1, { nowMs: now });
    expect(errLog.repetitionNumber).toBe(0);
    expect(errLog.intervalDays).toBe(1);
    expect(errLog.totalErrorsCount).toBe(1);

    const due = getDueSm2QuestionIds({ LOG_001: errLog }, now);
    expect(due).toContain('LOG_001');

    const good1 = updateSm2Log(errLog, 'LOG_001', 4, { nowMs: now });
    expect(good1.repetitionNumber).toBe(1);
    expect(good1.intervalDays).toBe(1);

    const good2 = updateSm2Log(good1, 'LOG_001', 5, { nowMs: now });
    expect(good2.repetitionNumber).toBe(2);
    expect(good2.intervalDays).toBe(6);
  });

  it('RF-10: encrypts and decrypts local snapshot with AES-GCM 256-bit', async () => {
    const snap: RankAppSnapshot = {
      version: 1,
      exportedAt: new Date().toISOString(),
      userConfig: baseConfig,
      biometrics: [],
      fitnessSessions: [],
      customQuestions: [],
      sm2Logs: {},
      examResults: [],
      completedPlanDays: ['W1D1'],
    };

    const envelope = await encryptBackup(snap, 'nunziatella-2027');
    expect(envelope.format).toBe('AES-GCM-256-PBKDF2');

    const restored = await decryptBackup(envelope, 'nunziatella-2027');
    expect(restored.completedPlanDays).toEqual(['W1D1']);
    expect(restored.userConfig.schoolTarget).toBe('NUN');

    await expect(decryptBackup(envelope, 'wrong-passphrase')).rejects.toThrow();
  });

  it('Modulates training plan duration, mesocycles, and tapering based on target exam date', () => {
    const { strings } = loadAndValidateConfig();
    const greenReadiness = computeReadiness(
      { ...baseConfig, readinessOverride: 82 },
      [],
      [],
      strings,
    );
    const now = new Date('2026-05-01T08:00:00');

    // Short 4-week sprint to exam
    const shortSchedule = computeDynamicPlanSchedule('2026-05-29', now);
    expect(shortSchedule.totalWeeks).toBe(4);
    expect(shortSchedule.isCompressed).toBe(true);
    const finalWeekPlan = buildWeekPlan(4, greenReadiness, {
      targetDateConcorso: '2026-05-29',
      now,
    });
    expect(finalWeekPlan[1].blocks[1].label).toContain('Tapering');

    // Longer 16-week cycle
    const longSchedule = computeDynamicPlanSchedule('2026-08-21', now);
    expect(longSchedule.totalWeeks).toBe(16);
    expect(longSchedule.mesocycles).toHaveLength(4);
    expect(longSchedule.mesocycles[3].weeks.at(-1)).toBe(16);
  });

  it('Uses 3-tier AI hierarchy (Native Apple Intelligence -> Gemini -> Standard) with biometrics', async () => {
    const { strings, bandi } = loadAndValidateConfig();
    const tests = bandi.schools[0].proveFisiche.F;
    const greenReadiness = computeReadiness(
      { ...baseConfig, readinessOverride: 82 },
      [],
      [],
      strings,
    );
    const baseline = { current800mSec: 220, currentPushups: 12, currentSitups: 20 };
    const now = new Date('2026-04-01T08:00:00');

    let capturedUserPrompt = '';
    const mockNativeAi: NativeAiPluginInterface = {
      isAvailable: async () => ({
        available: true,
        provider: 'apple_intelligence',
        modelName: 'Apple Intelligence (On-Device)',
      }),
      generateText: async ({ userPrompt }) => {
        capturedUserPrompt = userPrompt;
        return {
          provider: 'apple_intelligence',
          text: JSON.stringify({
            coachingSummary: 'Piano calibrato con Apple Intelligence sui dati biometrici.',
            biometricInsights: ['FC media ultimo allenamento 168 bpm'],
            dayAdjustments: [
              {
                dayNumber: 1,
                adaptationNote: 'Aggiunto +15s recupero per deriva FC.',
                volumeFactor: 0.9,
                extraRestSeconds: 15,
              },
            ],
          }),
        };
      },
    };

    // Tier 1: Native AI preferred even if Gemini key is also present
    const tier1 = await generateAdaptiveWeekPlan({
      week: 2,
      targetDateConcorso: '2026-06-10',
      readiness: greenReadiness,
      baseline,
      tests,
      biometrics: [],
      fitnessSessions: [
        {
          sessionId: 's1',
          date: now.getTime() - 86400000,
          exerciseType: 'PLAN_WORKOUT',
          title: 'Giorno 2 — Ritmo Gara',
          totalRepsOrTime: 2400,
          validRepsCount: 1,
          noRepsCount: 0,
          readinessAtStart: 80,
          workoutBiometrics: { avgHrBpm: 168, maxHrBpm: 184, rpe: 8 },
        },
      ],
      geminiApiKey: 'AIza-dummy-key',
      now,
      nativeAiOverride: mockNativeAi,
    });

    expect(tier1.engine.source).toBe('apple_intelligence');
    expect(tier1.sessions[0].aiSource).toBe('apple_intelligence');
    expect(capturedUserPrompt).toContain('FC media 168 bpm');

    // Tier 2: Gemini when Native AI is unavailable
    const unavailableNative: NativeAiPluginInterface = {
      isAvailable: async () => ({ available: false, reason: 'not_supported' }),
      generateText: async () => {
        throw new Error('unavailable');
      },
    };
    const tier2Engine = await detectAvailableAiEngine('AIza-test-key', unavailableNative);
    expect(tier2Engine.source).toBe('gemini');

    // Tier 3: Standard deterministic when neither Native AI nor Gemini key is available
    const tier3 = await generateAdaptiveWeekPlan({
      week: 2,
      targetDateConcorso: '2026-06-10',
      readiness: greenReadiness,
      baseline,
      tests,
      biometrics: [],
      fitnessSessions: [],
      geminiApiKey: '',
      now,
      nativeAiOverride: unavailableNative,
    });
    expect(tier3.engine.source).toBe('standard');
    expect(tier3.sessions).toHaveLength(3);

    // Live in-workout coaching with biometric strain fallback
    const liveAdvice = await requestLiveWorkoutCoaching({
      block: tier3.sessions[0].blocks[2],
      sessionTitle: tier3.sessions[0].title,
      currentHrBpm: 186,
      avgHrBpm: 170,
      maxHrBpm: 186,
      rpe: 9,
      elapsedSeconds: 600,
      readiness: greenReadiness,
      daysToExam: 45,
      geminiApiKey: '',
      nativeAiOverride: unavailableNative,
    });
    expect(liveAdvice.action).toBe('ADD_REST');
    expect(liveAdvice.extraRestSeconds).toBe(30);
  });

  it('Advances guided workout blocks accurately across background wall-clock deltas', () => {
    const blocks = [
      { durationSeconds: 60 },
      { durationSeconds: 120 },
      { durationSeconds: 45 },
    ];

    // Normal 1s tick inside block 0
    const step1 = advanceGuidedWorkoutByDelta(blocks, 0, 60, 0, 1);
    expect(step1).toEqual({
      blockIndex: 0,
      remainingSeconds: 59,
      elapsedSeconds: 1,
      isFinished: false,
    });

    // Screen locked for 95s: finishes block 0 (59s left) and advances 36s into block 1
    const step2 = advanceGuidedWorkoutByDelta(blocks, 0, 59, 1, 95);
    expect(step2).toEqual({
      blockIndex: 1,
      remainingSeconds: 84,
      elapsedSeconds: 96,
      isFinished: false,
    });

    // Screen locked past the end of the entire workout
    const step3 = advanceGuidedWorkoutByDelta(blocks, 1, 84, 96, 300);
    expect(step3).toEqual({
      blockIndex: 2,
      remainingSeconds: 0,
      elapsedSeconds: 225,
      isFinished: true,
    });
  });
});
