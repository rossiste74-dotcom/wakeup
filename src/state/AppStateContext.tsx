import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type {
  AppTab,
  BandiConfig,
  BiometricSnap,
  BrandId,
  BrandSpec,
  ExamSimulationResult,
  FitnessSession,
  PromptsConfig,
  QuizQuestion,
  QuizSM2Log,
  ReadinessState,
  SchoolConfig,
  StringsConfig,
  UserConfig,
  WeeklyOfficialCheck,
  WorkoutBiometricsSummary,
} from '../types/domain';
import { getSchoolById, loadAndValidateConfig } from '../config/configLoader';
import { appDatabase, type RankAppSnapshot } from '../db/appDatabase';
import { generateDemoBiometrics14d, healthConnectBridge } from '../services/healthConnectBridge';
import { computeReadiness } from '../services/readiness';
import { applyTheme, getInitialTheme } from '../services/themeService';
import { SAMPLE_QUESTIONS } from '../data/sampleQuestions';
import { updateSm2Log } from '../modules/study-quizzes/engines/sm2Engine';

function defaultTargetDate(): string {
  const now = new Date();
  // Prove fisiche previste dopo maggio -> default 5 giugno del prossimo ciclo utile
  const year = now.getMonth() >= 5 ? now.getFullYear() + 1 : now.getFullYear();
  return `${year}-06-05`;
}

function createDefaultUserConfig(bandi: BandiConfig, defaultBrand: BrandId): UserConfig {
  return {
    id: 'candidate_primary',
    candidateName: 'Allievo Candidato',
    gender: bandi.defaults.gender,
    schoolTarget: bandi.defaults.schoolId,
    classTarget: bandi.defaults.track,
    geminiApiKey: '',
    targetDateConcorso: defaultTargetDate(),
    restingHrBaseline: 56,
    currentWeek: 1,
    theme: getInitialTheme(),
    brandId: defaultBrand,
    customAppName: '',
    readinessOverride: null,
  };
}

interface AppStateValue {
  bandi: BandiConfig;
  strings: StringsConfig;
  prompts: PromptsConfig;
  activeBrand: BrandSpec;
  activeAppName: string;
  school: SchoolConfig;
  userConfig: UserConfig;
  biometrics: BiometricSnap[];
  readiness: ReadinessState;
  fitnessSessions: FitnessSession[];
  allQuestions: QuizQuestion[];
  customQuestions: QuizQuestion[];
  sm2Logs: Record<string, QuizSM2Log>;
  examResults: ExamSimulationResult[];
  weeklyOfficialChecks: WeeklyOfficialCheck[];
  completedPlanDays: string[];
  activeTab: AppTab;
  settingsOpen: boolean;
  isSyncingHealth: boolean;
  healthPermissionsRequired: boolean;
  healthSyncNotice: string | null;
  setTab: (tab: AppTab) => void;
  setSettingsOpen: (open: boolean) => void;
  toggleTheme: () => void;
  updateUserConfig: (patch: Partial<UserConfig>) => void;
  syncHealthConnect: () => Promise<void>;
  connectHealthConnect: () => Promise<void>;
  addFitnessSession: (session: FitnessSession) => void;
  markPlanDayCompleted: (
    planDayId: string,
    title: string,
    elapsedSec: number,
    workoutBiometrics?: WorkoutBiometricsSummary,
  ) => void;
  recordSm2Review: (questionId: string, quality: number, flaggedUncertain?: boolean) => void;
  importQuestions: (incoming: QuizQuestion[]) => void;
  addExamResult: (result: ExamSimulationResult) => void;
  addWeeklyOfficialCheck: (check: WeeklyOfficialCheck) => void;
  buildSnapshot: () => RankAppSnapshot;
  restoreSnapshot: (snapshot: RankAppSnapshot) => Promise<void>;
}

const AppStateContext = createContext<AppStateValue | null>(null);

export function AppStateProvider({ children }: { children: ReactNode }) {
  // RF-01: Load and validate externalized JSON configs locally on boot
  const configBundle = useMemo(() => loadAndValidateConfig(), []);
  const { bandi, strings, prompts } = configBundle;

  const [userConfig, setUserConfig] = useState<UserConfig>(() =>
    createDefaultUserConfig(bandi, strings.defaultBrand),
  );
  const [biometrics, setBiometrics] = useState<BiometricSnap[]>(() =>
    generateDemoBiometrics14d(56),
  );
  const [fitnessSessions, setFitnessSessions] = useState<FitnessSession[]>([]);
  const [customQuestions, setCustomQuestions] = useState<QuizQuestion[]>([]);
  const [sm2Logs, setSm2Logs] = useState<Record<string, QuizSM2Log>>({});
  const [examResults, setExamResults] = useState<ExamSimulationResult[]>([]);
  const [weeklyOfficialChecks, setWeeklyOfficialChecks] = useState<WeeklyOfficialCheck[]>([]);
  const [completedPlanDays, setCompletedPlanDays] = useState<string[]>([]);
  const [activeTab, setActiveTab] = useState<AppTab>('dash');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [isSyncingHealth, setIsSyncingHealth] = useState(false);
  const [healthPermissionsRequired, setHealthPermissionsRequired] = useState(false);
  const [healthSyncNotice, setHealthSyncNotice] = useState<string | null>(null);

  // Sync theme & Android system bars whenever theme changes
  useEffect(() => {
    applyTheme(userConfig.theme);
  }, [userConfig.theme]);

  // Hydrate from local IndexedDB on mount
  useEffect(() => {
    let mounted = true;
    void (async () => {
      const [cfg, bio, fit, custQ, logs, exams, weeklyChecks, planDays] = await Promise.all([
        appDatabase.getUserConfig(),
        appDatabase.getBiometrics(),
        appDatabase.getFitnessSessions(),
        appDatabase.getCustomQuestions(),
        appDatabase.getSm2Logs(),
        appDatabase.getExamResults(),
        appDatabase.getWeeklyOfficialChecks(),
        appDatabase.getCompletedPlanDays(),
      ]);
      if (!mounted) return;
      if (cfg) {
        setUserConfig(cfg);
        applyTheme(cfg.theme);
      }
      if (bio.length > 0) setBiometrics(bio);
      setFitnessSessions(fit);
      setCustomQuestions(custQ);
      setSm2Logs(logs);
      setExamResults(exams);
      setWeeklyOfficialChecks(weeklyChecks);
      setCompletedPlanDays(planDays);
    })();
    return () => {
      mounted = false;
    };
  }, []);

  const school = useMemo(
    () => getSchoolById(bandi, userConfig.schoolTarget),
    [bandi, userConfig.schoolTarget],
  );

  const activeBrand: BrandSpec = useMemo(() => {
    const id: BrandId = userConfig.brandId ?? strings.defaultBrand ?? 'rankapp';
    return strings.brands[id] ?? strings.brands.rankapp;
  }, [userConfig.brandId, strings]);

  const activeAppName = useMemo(() => {
    const custom = userConfig.customAppName?.trim();
    return custom ? custom : activeBrand.name;
  }, [userConfig.customAppName, activeBrand.name]);

  // Sync browser title & favicon with active brand + theme
  useEffect(() => {
    document.title = `${activeAppName} — ${activeBrand.subtitle}`;
    const icon = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    if (icon) {
      if (activeBrand.id === 'wakeup') {
        icon.href =
          userConfig.theme === 'light'
            ? '/brand/icon-wakeup-w-light.svg'
            : '/brand/icon-wakeup-w-dark.svg';
        icon.type = 'image/svg+xml';
      } else {
        icon.href = activeBrand.favicon;
        icon.type = 'image/png';
      }
    }
  }, [activeAppName, activeBrand, userConfig.theme]);

  const readiness = useMemo(
    () => computeReadiness(userConfig, biometrics, fitnessSessions, strings),
    [userConfig, biometrics, fitnessSessions, strings],
  );

  const allQuestions = useMemo(() => {
    const map = new Map<string, QuizQuestion>();
    for (const q of SAMPLE_QUESTIONS) map.set(q.questionId, q);
    for (const q of customQuestions) map.set(q.questionId, q);
    return Array.from(map.values());
  }, [customQuestions]);

  const updateUserConfig = useCallback((patch: Partial<UserConfig>) => {
    setUserConfig((prev) => {
      const next = { ...prev, ...patch };
      if (patch.theme) applyTheme(patch.theme);
      void appDatabase.saveUserConfig(next);
      return next;
    });
  }, []);

  const toggleTheme = useCallback(() => {
    updateUserConfig({ theme: userConfig.theme === 'dark' ? 'light' : 'dark' });
  }, [updateUserConfig, userConfig.theme]);

  const syncHealthConnect = useCallback(async () => {
    setIsSyncingHealth(true);
    setHealthSyncNotice(null);
    const provider = healthConnectBridge.getHealthProviderName();
    try {
      const res = await healthConnectBridge.syncBiometrics(userConfig.restingHrBaseline);
      if (res.permissionsRequired) {
        setHealthPermissionsRequired(true);
        setHealthSyncNotice(
          `Permessi ${provider} richiesti per leggere sonno, HRV, RHR e SpO2.`,
        );
        return;
      }
      setHealthPermissionsRequired(false);
      if (res.errorMessage) {
        setHealthSyncNotice(`${provider}: ${res.errorMessage}`);
        return;
      }
      if (res.snaps.length > 0) {
        setBiometrics(res.snaps);
        await appDatabase.saveBiometrics(res.snaps);
      }
    } finally {
      setIsSyncingHealth(false);
    }
  }, [userConfig.restingHrBaseline]);

  const connectHealthConnect = useCallback(async () => {
    await healthConnectBridge.requestPermissions();
    // After returning from Android permission sheet, try syncing again shortly
    setTimeout(() => {
      void syncHealthConnect();
    }, 1500);
  }, [syncHealthConnect]);

  // Auto-check Health Connect on native Android startup
  useEffect(() => {
    if (!healthConnectBridge.isNative()) return;
    void syncHealthConnect();
  }, []);

  const addFitnessSession = useCallback((session: FitnessSession) => {
    setFitnessSessions((prev) => {
      const next = [session, ...prev];
      void appDatabase.saveFitnessSessions(next);
      return next;
    });
  }, []);

  const markPlanDayCompleted = useCallback(
    (
      planDayId: string,
      title: string,
      elapsedSec: number,
      workoutBiometrics?: WorkoutBiometricsSummary,
    ) => {
      setCompletedPlanDays((prev) => {
        const next = prev.includes(planDayId) ? prev : [...prev, planDayId];
        void appDatabase.saveCompletedPlanDays(next);
        return next;
      });
      addFitnessSession({
        sessionId: `plan_${planDayId}_${Date.now()}`,
        date: Date.now(),
        exerciseType: 'PLAN_WORKOUT',
        title,
        totalRepsOrTime: elapsedSec,
        validRepsCount: 1,
        noRepsCount: 0,
        readinessAtStart: readiness.score,
        workoutBiometrics,
        notes: workoutBiometrics?.avgHrBpm
          ? `Seduta ${planDayId} completata · FC media ${workoutBiometrics.avgHrBpm} bpm`
          : `Seduta ${planDayId} completata`,
      });
    },
    [addFitnessSession, readiness.score],
  );

  const recordSm2Review = useCallback(
    (questionId: string, quality: number, flaggedUncertain?: boolean) => {
      setSm2Logs((prev) => {
        const updated = updateSm2Log(prev[questionId], questionId, quality, {
          flaggedUncertain,
        });
        const next = { ...prev, [questionId]: updated };
        void appDatabase.saveSm2Logs(next);
        return next;
      });
    },
    [],
  );

  const importQuestions = useCallback((incoming: QuizQuestion[]) => {
    setCustomQuestions((prev) => {
      const map = new Map<string, QuizQuestion>();
      for (const q of prev) map.set(q.questionId, q);
      for (const q of incoming) map.set(q.questionId, q);
      const next = Array.from(map.values());
      void appDatabase.saveCustomQuestions(next);
      return next;
    });
  }, []);

  const addExamResult = useCallback((result: ExamSimulationResult) => {
    setExamResults((prev) => {
      const next = [result, ...prev];
      void appDatabase.saveExamResults(next);
      return next;
    });
  }, []);

  const addWeeklyOfficialCheck = useCallback((check: WeeklyOfficialCheck) => {
    setWeeklyOfficialChecks((prev) => {
      const next = [check, ...prev];
      void appDatabase.saveWeeklyOfficialChecks(next);
      return next;
    });
  }, []);

  const buildSnapshot = useCallback((): RankAppSnapshot => {
    return {
      version: 1,
      exportedAt: new Date().toISOString(),
      userConfig,
      biometrics,
      fitnessSessions,
      customQuestions,
      sm2Logs,
      examResults,
      weeklyOfficialChecks,
      completedPlanDays,
    };
  }, [
    userConfig,
    biometrics,
    fitnessSessions,
    customQuestions,
    sm2Logs,
    examResults,
    weeklyOfficialChecks,
    completedPlanDays,
  ]);

  const restoreSnapshot = useCallback(async (snap: RankAppSnapshot) => {
    setUserConfig(snap.userConfig);
    applyTheme(snap.userConfig.theme);
    setBiometrics(snap.biometrics ?? []);
    setFitnessSessions(snap.fitnessSessions ?? []);
    setCustomQuestions(snap.customQuestions ?? []);
    setSm2Logs(snap.sm2Logs ?? {});
    setExamResults(snap.examResults ?? []);
    setWeeklyOfficialChecks(snap.weeklyOfficialChecks ?? []);
    setCompletedPlanDays(snap.completedPlanDays ?? []);

    await Promise.all([
      appDatabase.saveUserConfig(snap.userConfig),
      appDatabase.saveBiometrics(snap.biometrics ?? []),
      appDatabase.saveFitnessSessions(snap.fitnessSessions ?? []),
      appDatabase.saveCustomQuestions(snap.customQuestions ?? []),
      appDatabase.saveSm2Logs(snap.sm2Logs ?? {}),
      appDatabase.saveExamResults(snap.examResults ?? []),
      appDatabase.saveWeeklyOfficialChecks(snap.weeklyOfficialChecks ?? []),
      appDatabase.saveCompletedPlanDays(snap.completedPlanDays ?? []),
    ]);
  }, []);

  const value: AppStateValue = {
    bandi,
    strings,
    prompts,
    activeBrand,
    activeAppName,
    school,
    userConfig,
    biometrics,
    readiness,
    fitnessSessions,
    allQuestions,
    customQuestions,
    sm2Logs,
    examResults,
    weeklyOfficialChecks,
    completedPlanDays,
    activeTab,
    settingsOpen,
    isSyncingHealth,
    healthPermissionsRequired,
    healthSyncNotice,
    setTab: setActiveTab,
    setSettingsOpen,
    toggleTheme,
    updateUserConfig,
    syncHealthConnect,
    connectHealthConnect,
    addFitnessSession,
    markPlanDayCompleted,
    recordSm2Review,
    importQuestions,
    addExamResult,
    addWeeklyOfficialCheck,
    buildSnapshot,
    restoreSnapshot,
  };

  return <AppStateContext.Provider value={value}>{children}</AppStateContext.Provider>;
}

export function useAppState(): AppStateValue {
  const ctx = useContext(AppStateContext);
  if (!ctx) throw new Error('useAppState must be used within AppStateProvider');
  return ctx;
}
