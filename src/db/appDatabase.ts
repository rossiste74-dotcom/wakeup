import type {
  BiometricSnap,
  ExamSimulationResult,
  FitnessSession,
  QuizQuestion,
  QuizSM2Log,
  UserConfig,
  WeeklyOfficialCheck,
} from '../types/domain';

const DB_NAME = 'rankapp_local_db';
const DB_VERSION = 1;
const STORE_NAME = 'kv';
const LS_PREFIX = 'rankapp_kv_';

export interface RankAppSnapshot {
  version: number;
  exportedAt: string;
  userConfig: UserConfig;
  biometrics: BiometricSnap[];
  fitnessSessions: FitnessSession[];
  customQuestions: QuizQuestion[];
  sm2Logs: Record<string, QuizSM2Log>;
  examResults: ExamSimulationResult[];
  weeklyOfficialChecks?: WeeklyOfficialCheck[];
  completedPlanDays: string[]; // e.g. ["W1D1", "W1D2"]
}

function openIndexedDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbGet<T>(key: string): Promise<T | null> {
  const db = await openIndexedDb();
  if (db) {
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).get(key);
        req.onsuccess = () => resolve((req.result as T | undefined) ?? null);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }
  try {
    const raw = localStorage.getItem(LS_PREFIX + key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

async function idbSet<T>(key: string, value: T): Promise<void> {
  try {
    localStorage.setItem(LS_PREFIX + key, JSON.stringify(value));
  } catch {
    // ignore quota errors
  }
  const db = await openIndexedDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export const appDatabase = {
  async getUserConfig(): Promise<UserConfig | null> {
    return idbGet<UserConfig>('userConfig');
  },
  async saveUserConfig(cfg: UserConfig): Promise<void> {
    await idbSet('userConfig', cfg);
  },

  async getBiometrics(): Promise<BiometricSnap[]> {
    return (await idbGet<BiometricSnap[]>('biometrics')) ?? [];
  },
  async saveBiometrics(snaps: BiometricSnap[]): Promise<void> {
    await idbSet('biometrics', snaps);
  },

  async getFitnessSessions(): Promise<FitnessSession[]> {
    return (await idbGet<FitnessSession[]>('fitnessSessions')) ?? [];
  },
  async saveFitnessSessions(sessions: FitnessSession[]): Promise<void> {
    await idbSet('fitnessSessions', sessions);
  },

  async getCustomQuestions(): Promise<QuizQuestion[]> {
    return (await idbGet<QuizQuestion[]>('customQuestions')) ?? [];
  },
  async saveCustomQuestions(questions: QuizQuestion[]): Promise<void> {
    await idbSet('customQuestions', questions);
  },

  async getSm2Logs(): Promise<Record<string, QuizSM2Log>> {
    return (await idbGet<Record<string, QuizSM2Log>>('sm2Logs')) ?? {};
  },
  async saveSm2Logs(logs: Record<string, QuizSM2Log>): Promise<void> {
    await idbSet('sm2Logs', logs);
  },

  async getExamResults(): Promise<ExamSimulationResult[]> {
    return (await idbGet<ExamSimulationResult[]>('examResults')) ?? [];
  },
  async saveExamResults(results: ExamSimulationResult[]): Promise<void> {
    await idbSet('examResults', results);
  },

  async getWeeklyOfficialChecks(): Promise<WeeklyOfficialCheck[]> {
    return (await idbGet<WeeklyOfficialCheck[]>('weeklyOfficialChecks')) ?? [];
  },
  async saveWeeklyOfficialChecks(checks: WeeklyOfficialCheck[]): Promise<void> {
    await idbSet('weeklyOfficialChecks', checks);
  },

  async getCompletedPlanDays(): Promise<string[]> {
    return (await idbGet<string[]>('completedPlanDays')) ?? [];
  },
  async saveCompletedPlanDays(days: string[]): Promise<void> {
    await idbSet('completedPlanDays', days);
  },
};
