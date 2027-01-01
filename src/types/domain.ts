export type Gender = 'F' | 'M';
export type SchoolId = 'NUN' | 'TEU' | 'DOU' | 'MOR';
export type StudyTrack = 'CLASSICO' | 'SCIENTIFICO';
export type ThemeMode = 'dark' | 'light';
export type AppTab = 'dash' | 'fitness' | 'plan' | 'quiz';
export type BrandId = 'rankapp' | 'wakeup';

export interface BrandSpec {
  id: BrandId;
  name: string;
  subtitle: string;
  favicon: string;
}

export type ExerciseCode = 'RUN_800' | 'PUSHUP' | 'SITUP' | 'HIGH_JUMP';
export type TrackingMode =
  | 'GPS_TTS'
  | 'SENSOR_OR_TOUCH_NO_REP'
  | 'TIMER_TOUCH_NO_REP'
  | 'MANUAL_ENTRY';

export interface PhysicalTestSpec {
  code: ExerciseCode;
  label: string;
  mandatory: boolean;
  unit: 'seconds' | 'reps' | 'cm';
  timeLimitSeconds?: number;
  trackingMode: TrackingMode;
  ttsSplitMeters?: number;
  minPassThreshold: number;
  maxPointsTarget: number;
  notes?: string;
}

export interface ScoringRules {
  correct: number;
  wrong: number;
  blank: number;
}

export interface SubjectWeight {
  id: string;
  label: string;
  weightQuestions: number;
}

export interface TheoreticalExamSpec {
  label: string;
  durationMinutes: number;
  totalQuestions: number;
  scoring: ScoringRules;
  subjects: SubjectWeight[];
}

export interface SchoolConfig {
  id: SchoolId;
  name: string;
  city: string;
  force: string;
  availableTracks: StudyTrack[];
  officialSimulatorUrl: string;
  proveFisiche: Record<Gender, PhysicalTestSpec[]>;
  proveTeoriche: {
    preliminare: TheoreticalExamSpec;
    verificaDidattica: Record<StudyTrack, TheoreticalExamSpec>;
  };
}

export interface BandiConfig {
  _meta: {
    schemaVersion: string;
    description: string;
    note: string;
  };
  defaults: {
    gender: Gender;
    schoolId: SchoolId;
    track: StudyTrack;
    scoring: ScoringRules;
  };
  schools: SchoolConfig[];
}

export interface StringsConfig {
  appName: string;
  appAltName: string;
  defaultBrand: BrandId;
  brands: Record<BrandId, BrandSpec>;
  tagline: string;
  tabs: Record<AppTab, string>;
  readiness: {
    green: { label: string; description: string };
    amber: { label: string; description: string };
    red: { label: string; description: string };
  };
  tts: {
    splitTemplate: string;
    finishTemplate: string;
    noRepWarning: string;
    tenSecondsLeft: string;
    timeUp: string;
  };
  noRepReasons: string[];
  disclaimer: string;
}

export interface PromptsConfig {
  quizTutorSystem: string;
  quizTutorUserTemplate: string;
}

export type FitnessLevel = 'BASE' | 'INTERMEDIO' | 'AVANZATO';

export interface FitnessBaseline {
  current800mSec: number; // e.g. 245s (4'05")
  currentPushups: number; // max clean reps today
  currentSitups: number; // max clean reps today
}

export interface UserConfig {
  id: string;
  candidateName: string;
  gender: Gender;
  schoolTarget: SchoolId;
  classTarget: StudyTrack;
  geminiApiKey: string;
  targetDateConcorso: string; // YYYY-MM-DD (after May)
  restingHrBaseline: number;
  currentWeek: number; // 1..18 (4+ months)
  theme: ThemeMode;
  brandId?: BrandId;
  customAppName?: string;
  fitnessBaseline?: FitnessBaseline;
  readinessOverride?: number | null; // optional manual simulation override (0-100)
}

export interface SleepDayRecord {
  date: string;
  totalMinutes: number;
  deepMinutes: number;
  remMinutes: number;
  lightMinutes: number;
  awakeMinutes: number;
  qualityScore: number;
}

export interface BiometricSnap {
  timestamp: number;
  dateString: string; // YYYY-MM-DD
  restingHR: number;
  hrvRmssd: number;
  spo2: number;
  sleepMinutesTotal: number;
  sleep?: SleepDayRecord;
  readinessScore: number; // 0-100
}

export type ReadinessZone = 'GREEN' | 'AMBER' | 'RED';

export interface ReadinessState {
  score: number; // 0-100
  zone: ReadinessZone;
  label: string;
  description: string;
  volumeMultiplier: number; // 1.0 | 0.75 | 0
  extraRestSeconds: number; // 0 | 30 | 0
  switchToRecoveryAndQuiz: boolean;
  sleepImpact: number;
  vitalsImpact: number;
  loadImpact: number;
  hrvRmssd: number;
  restingHR: number;
  spo2: number;
  sleepHours: number;
}

export interface GpsSplit {
  meters: number;
  elapsedSeconds: number;
  deltaTargetSeconds: number; // negative = ahead of ghost runner
}

export interface NoRepEntry {
  timestampSec: number;
  reason: string;
}

export type AiEngineSource = 'apple_intelligence' | 'gemini' | 'standard';

export interface WorkoutBiometricsSummary {
  avgHrBpm?: number;
  maxHrBpm?: number;
  minHrBpm?: number;
  rpe?: number; // 1..10 perceived exertion
  hrSamplesCount?: number;
  aiLiveAdjustments?: string[];
  aiProvider?: AiEngineSource;
}

export interface FitnessSession {
  sessionId: string;
  date: number; // epoch ms
  exerciseType: ExerciseCode | 'PLAN_WORKOUT';
  title: string;
  totalRepsOrTime: number; // seconds for RUN_800, reps for PUSHUP/SITUP, cm for HIGH_JUMP
  validRepsCount: number;
  noRepsCount: number;
  noRepLog?: NoRepEntry[];
  readinessAtStart: number;
  passedThreshold?: boolean;
  reachedMaxTarget?: boolean;
  splitsData?: GpsSplit[];
  workoutBiometrics?: WorkoutBiometricsSummary;
  notes?: string;
}

export interface QuizQuestion {
  questionId: string;
  subjectId: string;
  schoolType: 'ALL' | StudyTrack;
  examSection: 'PRELIMINARE' | 'DIDATTICA';
  text: string;
  options: [string, string, string, string];
  correctIndex: number; // 0..3
  explanationStatic: string;
  difficultyLevel: 1 | 2 | 3;
  topic?: string;
  year?: number;
}

export interface QuizSM2Log {
  questionId: string;
  repetitionNumber: number;
  easeFactor: number; // default 2.5
  intervalDays: number;
  nextReviewDate: number; // epoch ms
  totalErrorsCount: number;
  flaggedUncertain: boolean;
  lastQuality?: number;
}

export interface ExamSimulationResult {
  id: string;
  date: number;
  examSection: 'PRELIMINARE' | 'DIDATTICA';
  schoolId: SchoolId;
  track: StudyTrack;
  totalQuestions: number;
  correctCount: number;
  wrongCount: number;
  blankCount: number;
  netScore: number;
  maxScore: number;
  durationUsedSeconds: number;
  readinessAtStart: number;
  bySubject: Record<string, { correct: number; total: number }>;
}

export interface WeeklyOfficialCheck {
  id: string;
  weekNumber: number; // 1..18
  date: number; // epoch ms
  examSection: 'PRELIMINARE' | 'DIDATTICA';
  source: 'SIMULATORE_DIFESA' | 'APP_SIM';
  totalQuestions: number;
  correctCount: number;
  wrongCount: number;
  blankCount: number;
  netScore: number;
  maxScore: number;
  durationMinutes: number;
  notes?: string;
}

export interface AiTutorExplanation {
  reasoning: string;
  elimination: string;
  ruleOrConcept: string;
  mnemonic: string;
  source: 'gemini' | 'offline_expert';
}
