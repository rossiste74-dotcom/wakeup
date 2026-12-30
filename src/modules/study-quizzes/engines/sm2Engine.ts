import type { QuizSM2Log } from '../../../types/domain';

const DAY_MS = 24 * 3600 * 1000;

/**
 * RF-08: Algoritmo di Spaced Repetition SM-2 rielaborato.
 * quality q: 0..5 (0-2 = errore/incerto -> reset ripetizioni, 3 = difficile, 4 = buono, 5 = facile)
 * Formula EF: EF' = EF + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02))
 */
export function updateSm2Log(
  existing: QuizSM2Log | undefined,
  questionId: string,
  quality: number,
  options?: { flaggedUncertain?: boolean; nowMs?: number },
): QuizSM2Log {
  const now = options?.nowMs ?? Date.now();
  const q = Math.max(0, Math.min(5, Math.round(quality)));
  const prevEf = existing?.easeFactor ?? 2.5;
  const prevRep = existing?.repetitionNumber ?? 0;
  const prevInterval = existing?.intervalDays ?? 0;
  const prevErrors = existing?.totalErrorsCount ?? 0;

  const newEfRaw = prevEf + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02));
  const easeFactor = Number(Math.max(1.3, newEfRaw).toFixed(2));

  let repetitionNumber: number;
  let intervalDays: number;
  let totalErrorsCount = prevErrors;

  if (q < 3) {
    repetitionNumber = 0;
    intervalDays = 1;
    totalErrorsCount += 1;
  } else {
    repetitionNumber = prevRep + 1;
    if (repetitionNumber === 1) {
      intervalDays = 1;
    } else if (repetitionNumber === 2) {
      intervalDays = 6;
    } else {
      intervalDays = Math.max(1, Math.round(prevInterval * easeFactor));
    }
  }

  return {
    questionId,
    repetitionNumber,
    easeFactor,
    intervalDays,
    nextReviewDate: now + intervalDays * DAY_MS,
    totalErrorsCount,
    flaggedUncertain: options?.flaggedUncertain ?? (q < 3),
    lastQuality: q,
  };
}

export function getDueSm2QuestionIds(
  logs: Record<string, QuizSM2Log>,
  nowMs: number = Date.now(),
): string[] {
  return Object.values(logs)
    .filter((log) => log.nextReviewDate <= nowMs || log.flaggedUncertain || log.repetitionNumber === 0)
    .sort((a, b) => a.nextReviewDate - b.nextReviewDate)
    .map((log) => log.questionId);
}
