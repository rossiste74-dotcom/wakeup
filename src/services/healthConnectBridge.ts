import { Capacitor, registerPlugin } from '@capacitor/core';
import type { BiometricSnap, SleepDayRecord } from '../types/domain';

interface RawVitalsPayload {
  sleep: Array<{
    date: string;
    totalMinutes: number;
    deepSleepMinutes: number;
    remSleepMinutes: number;
    lightSleepMinutes: number;
    awakeMinutes: number;
  }>;
  rhr: Array<{ date: string; bpm: number }>;
  hrv: Array<{ date: string; hrvMillis: number }>;
  spo2: Array<{ date: string; percentage: number }>;
}

interface LiveHeartRatePayload {
  bpm: number | null;
  timestamp: number;
  sourceName?: string;
}

interface HealthConnectLauncherPlugin {
  openHealthConnectSettings(): Promise<void>;
  requestHealthPermissions(): Promise<void>;
  getHealthConnectVitalsAndSleep(): Promise<RawVitalsPayload>;
  getLiveWorkoutHeartRate(): Promise<LiveHeartRatePayload>;
}

const HealthConnectLauncher = registerPlugin<HealthConnectLauncherPlugin>(
  'HealthConnectLauncher',
);

export function computeSleepQualityScore(
  totalMinutes: number,
  deepMinutes: number,
  remMinutes: number,
  awakeMinutes: number,
): number {
  const asleep = Math.max(1, totalMinutes - awakeMinutes);
  const durationPts = Math.min(50, Math.round((asleep / 480) * 50));
  const efficiency = asleep / Math.max(1, totalMinutes);
  const efficiencyPts = Math.min(20, Math.round(efficiency * 20));
  const restorativeRatio = (deepMinutes + remMinutes) / asleep;
  const restorativePts = Math.min(30, Math.round((restorativeRatio / 0.45) * 30));
  return Math.max(20, Math.min(100, durationPts + efficiencyPts + restorativePts));
}

export function generateDemoBiometrics14d(restingHrBaseline = 56): BiometricSnap[] {
  const snaps: BiometricSnap[] = [];
  const today = new Date();

  for (let i = 13; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(today.getDate() - i);
    const isoDate = d.toISOString().slice(0, 10);
    const wave = Math.sin(i * 0.65);

    const restingHR = Math.round(restingHrBaseline + wave * 2.5);
    const hrvRmssd = Math.round(62 - wave * 8 + (i % 3));
    const spo2 = i === 3 ? 97 : 98;
    const totalMin = Math.round(455 + wave * 32);
    const awakeMin = Math.round(24 + (i % 4) * 4);
    const asleep = Math.max(240, totalMin - awakeMin);
    const deepMin = Math.round(asleep * 0.22);
    const remMin = Math.round(asleep * 0.23);
    const lightMin = Math.max(0, asleep - deepMin - remMin);

    const sleep: SleepDayRecord = {
      date: isoDate,
      totalMinutes: totalMin,
      deepMinutes: deepMin,
      remMinutes: remMin,
      lightMinutes: lightMin,
      awakeMinutes: awakeMin,
      qualityScore: computeSleepQualityScore(totalMin, deepMin, remMin, awakeMin),
    };

    const readinessScore = Math.max(
      30,
      Math.min(98, Math.round(74 + (hrvRmssd - 58) * 0.7 - (restingHR - restingHrBaseline) * 1.5)),
    );

    snaps.push({
      timestamp: d.getTime(),
      dateString: isoDate,
      restingHR,
      hrvRmssd,
      spo2,
      sleepMinutesTotal: totalMin,
      sleep,
      readinessScore,
    });
  }

  return snaps;
}

export interface HealthSyncResult {
  snaps: BiometricSnap[];
  permissionsRequired: boolean;
  errorMessage?: string;
}

export const healthConnectBridge = {
  isNative(): boolean {
    return Capacitor.isNativePlatform();
  },

  isIOS(): boolean {
    return Capacitor.getPlatform() === 'ios';
  },

  getHealthProviderName(): string {
    return Capacitor.getPlatform() === 'ios' ? 'Apple Salute (HealthKit)' : 'Health Connect';
  },

  async openSettings(): Promise<void> {
    if (!Capacitor.isNativePlatform()) return;
    await HealthConnectLauncher.openHealthConnectSettings();
  },

  async requestPermissions(): Promise<void> {
    if (!Capacitor.isNativePlatform()) return;
    try {
      await HealthConnectLauncher.requestHealthPermissions();
    } catch {
      await HealthConnectLauncher.openHealthConnectSettings();
    }
  },

  async syncBiometrics(restingHrBaseline: number): Promise<HealthSyncResult> {
    if (!Capacitor.isNativePlatform()) {
      return {
        snaps: generateDemoBiometrics14d(restingHrBaseline),
        permissionsRequired: false,
      };
    }

    try {
      const raw = await HealthConnectLauncher.getHealthConnectVitalsAndSleep();
      const byDate = new Map<string, Partial<BiometricSnap>>();

      const ensure = (date: string) => {
        let entry = byDate.get(date);
        if (!entry) {
          entry = {
            dateString: date,
            timestamp: new Date(`${date}T07:00:00`).getTime(),
            restingHR: restingHrBaseline,
            hrvRmssd: 58,
            spo2: 98,
            sleepMinutesTotal: 450,
            readinessScore: 75,
          };
          byDate.set(date, entry);
        }
        return entry;
      };

      for (const item of raw.rhr ?? []) ensure(item.date).restingHR = Math.round(item.bpm);
      for (const item of raw.hrv ?? []) ensure(item.date).hrvRmssd = Math.round(item.hrvMillis);
      for (const item of raw.spo2 ?? []) ensure(item.date).spo2 = Math.round(item.percentage);
      for (const sl of raw.sleep ?? []) {
        const e = ensure(sl.date);
        e.sleepMinutesTotal = sl.totalMinutes;
        e.sleep = {
          date: sl.date,
          totalMinutes: sl.totalMinutes,
          deepMinutes: sl.deepSleepMinutes,
          remMinutes: sl.remSleepMinutes,
          lightMinutes: sl.lightSleepMinutes,
          awakeMinutes: sl.awakeMinutes,
          qualityScore: computeSleepQualityScore(
            sl.totalMinutes,
            sl.deepSleepMinutes,
            sl.remSleepMinutes,
            sl.awakeMinutes,
          ),
        };
      }

      const snaps = Array.from(byDate.values())
        .sort((a, b) => (a.timestamp ?? 0) - (b.timestamp ?? 0))
        .map((e) => e as BiometricSnap);

      return {
        snaps: snaps.length > 0 ? snaps : generateDemoBiometrics14d(restingHrBaseline),
        permissionsRequired: false,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('PERMISSIONS_REQUIRED')) {
        return {
          snaps: [],
          permissionsRequired: true,
        };
      }
      return {
        snaps: [],
        permissionsRequired: false,
        errorMessage: msg,
      };
    }
  },

  async getLiveWorkoutHeartRate(): Promise<{
    bpm: number | null;
    timestamp: number;
    source: 'healthkit' | 'unavailable';
    sourceName?: string;
  }> {
    if (!Capacitor.isNativePlatform()) {
      return { bpm: null, timestamp: Date.now(), source: 'unavailable' };
    }
    try {
      const res = await HealthConnectLauncher.getLiveWorkoutHeartRate();
      if (typeof res.bpm === 'number' && res.bpm > 30 && res.bpm < 230) {
        return {
          bpm: Math.round(res.bpm),
          timestamp: res.timestamp || Date.now(),
          source: 'healthkit',
          sourceName: res.sourceName,
        };
      }
      return { bpm: null, timestamp: Date.now(), source: 'unavailable' };
    } catch {
      return { bpm: null, timestamp: Date.now(), source: 'unavailable' };
    }
  },
};
