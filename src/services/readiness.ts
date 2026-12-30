import type {
  BiometricSnap,
  FitnessSession,
  ReadinessState,
  ReadinessZone,
  StringsConfig,
  UserConfig,
} from '../types/domain';

function avg(nums: number[]): number | null {
  if (nums.length === 0) return null;
  return nums.reduce((a, b) => a + b, 0) / nums.length;
}

export interface ReadinessTimelinePoint {
  hourLabel: string;
  isNight: boolean;
  recoveryScore: number;
  loadScore: number;
}

/**
 * Motore Readiness ereditato da e-Dai (coachEngine.ts) e calibrato sulle soglie
 * ufficiali RankApp:
 * - >= 65% (GREEN): esecuzione integrale
 * - 40-64% (AMBER): volume -25%, recupero +30s
 * - < 40% (RED): stop lavori lattacidi, 20' mobilità + sessione quiz SM-2
 */
export function computeReadiness(
  config: UserConfig,
  biometrics14d: BiometricSnap[],
  sessions: FitnessSession[],
  strings: StringsConfig,
  now: Date = new Date(),
): ReadinessState {
  const sortedBio = [...biometrics14d].sort((a, b) => b.timestamp - a.timestamp);
  const latest = sortedBio[0];

  let score = 74;
  let sleepImpact = 0;
  let vitalsImpact = 0;
  let loadImpact = 0;

  // 1. Sleep impact
  const sleepMin = latest?.sleepMinutesTotal ?? 440;
  const deepRemRatio = latest?.sleep
    ? (latest.sleep.deepMinutes + latest.sleep.remMinutes) / Math.max(1, latest.sleep.totalMinutes - latest.sleep.awakeMinutes)
    : 0.42;

  if (sleepMin >= 450) sleepImpact += 10;
  else if (sleepMin >= 390) sleepImpact += 4;
  else if (sleepMin < 330) sleepImpact -= 18;
  else sleepImpact -= 8;

  if (deepRemRatio >= 0.42) sleepImpact += 4;
  else if (deepRemRatio < 0.28) sleepImpact -= 6;

  score += sleepImpact;

  // 2. Vitals impact (HRV, RHR, SpO2) vs 14d baseline
  const rhrBase = avg(sortedBio.map((b) => b.restingHR)) ?? config.restingHrBaseline;
  const hrvBase = avg(sortedBio.map((b) => b.hrvRmssd)) ?? 58;

  const latestRhr = latest?.restingHR ?? config.restingHrBaseline;
  const latestHrv = latest?.hrvRmssd ?? 58;
  const latestSpo2 = latest?.spo2 ?? 98;

  const rhrDiff = latestRhr - rhrBase;
  if (rhrDiff <= -2) vitalsImpact += 6;
  else if (rhrDiff >= 6) vitalsImpact -= 14;
  else if (rhrDiff >= 3) vitalsImpact -= 7;

  const hrvPct = (latestHrv - hrvBase) / Math.max(1, hrvBase);
  if (hrvPct >= 0.08) vitalsImpact += 8;
  else if (hrvPct <= -0.15) vitalsImpact -= 14;
  else if (hrvPct <= -0.07) vitalsImpact -= 7;

  if (latestSpo2 < 95) vitalsImpact -= 10;
  score += vitalsImpact;

  // 3. Recent physical load (last 48h)
  const nowMs = now.getTime();
  const recent48h = sessions.filter((s) => nowMs - s.date <= 48 * 3600 * 1000);
  const recent12h = sessions.filter((s) => nowMs - s.date <= 12 * 3600 * 1000);
  if (recent12h.length >= 2) loadImpact -= 18;
  else if (recent12h.length === 1) loadImpact -= 8;
  else if (recent48h.length === 0) loadImpact += 6;

  score += loadImpact;

  const computedScore = Math.max(0, Math.min(100, Math.round(score)));
  const finalScore =
    typeof config.readinessOverride === 'number'
      ? Math.max(0, Math.min(100, Math.round(config.readinessOverride)))
      : computedScore;

  const zone: ReadinessZone =
    finalScore >= 65 ? 'GREEN' : finalScore >= 40 ? 'AMBER' : 'RED';

  const copy =
    zone === 'GREEN'
      ? strings.readiness.green
      : zone === 'AMBER'
        ? strings.readiness.amber
        : strings.readiness.red;

  return {
    score: finalScore,
    zone,
    label: copy.label,
    description: copy.description,
    volumeMultiplier: zone === 'GREEN' ? 1.0 : zone === 'AMBER' ? 0.75 : 0,
    extraRestSeconds: zone === 'AMBER' ? 30 : 0,
    switchToRecoveryAndQuiz: zone === 'RED',
    sleepImpact,
    vitalsImpact,
    loadImpact,
    hrvRmssd: latestHrv,
    restingHR: latestRhr,
    spo2: latestSpo2,
    sleepHours: Number((sleepMin / 60).toFixed(1)),
  };
}

export function buildReadinessTimeline24h(
  currentScore: number,
  sessionsCount7d: number,
  now: Date = new Date(),
): ReadinessTimelinePoint[] {
  const points: ReadinessTimelinePoint[] = [];
  const loadBase = Math.min(95, Math.max(20, 35 + sessionsCount7d * 11));

  const circadian = (hour: number): number => {
    if (hour >= 23 || hour < 7) {
      const p = hour >= 23 ? (hour - 23) / 8 : (hour + 1) / 8;
      return Math.round(-7 + p * 14);
    }
    const p = (hour - 7) / 15;
    return Math.round(7 - p * 14);
  };

  const anchor = circadian(now.getHours());

  for (let h = 24; h >= 0; h -= 1) {
    const t = new Date(now.getTime() - h * 3600 * 1000);
    const hr = t.getHours();
    const rel = h === 0 ? 0 : circadian(hr) - anchor;
    const rec = Math.max(5, Math.min(100, currentScore + rel));
    const load = Math.max(10, Math.min(100, Math.round(loadBase - (h * 0.35) + Math.sin(h * 0.4) * 3)));
    points.push({
      hourLabel: `${String(hr).padStart(2, '0')}:00`,
      isNight: hr >= 23 || hr < 7,
      recoveryScore: rec,
      loadScore: load,
    });
  }

  return points;
}
