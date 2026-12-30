import { describe, expect, it } from 'vitest';
import { loadAndValidateConfig } from '../config/configLoader';
import { computeReadiness } from './readiness';
import { buildWeekPlan } from '../modules/fitness-tests/plan8Weeks';
import { getDueSm2QuestionIds, updateSm2Log } from '../modules/study-quizzes/engines/sm2Engine';
import { parseQuizBankFile } from '../modules/study-quizzes/engines/quizImporter';
import { decryptBackup, encryptBackup } from '../db/cryptoBackup';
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
});
