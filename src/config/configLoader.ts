import { z } from 'zod';
import rawBandi from './bandi.json';
import rawStrings from './strings.json';
import rawPrompts from './prompts.json';
import type { BandiConfig, PromptsConfig, SchoolConfig, SchoolId, StringsConfig } from '../types/domain';

const physicalTestSchema = z.object({
  code: z.enum(['RUN_800', 'PUSHUP', 'SITUP', 'HIGH_JUMP']),
  label: z.string().min(1),
  mandatory: z.boolean(),
  unit: z.enum(['seconds', 'reps', 'cm']),
  timeLimitSeconds: z.number().positive().optional(),
  trackingMode: z.enum([
    'GPS_TTS',
    'SENSOR_OR_TOUCH_NO_REP',
    'TIMER_TOUCH_NO_REP',
    'MANUAL_ENTRY',
  ]),
  ttsSplitMeters: z.number().positive().optional(),
  minPassThreshold: z.number(),
  maxPointsTarget: z.number(),
  notes: z.string().optional(),
});

const scoringSchema = z.object({
  correct: z.number(),
  wrong: z.number(),
  blank: z.number(),
});

const theoreticalExamSchema = z.object({
  label: z.string().min(1),
  durationMinutes: z.number().positive(),
  totalQuestions: z.number().positive(),
  scoring: scoringSchema,
  subjects: z.array(
    z.object({
      id: z.string().min(1),
      label: z.string().min(1),
      weightQuestions: z.number().positive(),
    }),
  ),
});

const schoolSchema = z.object({
  id: z.enum(['NUN', 'TEU', 'DOU', 'MOR']),
  name: z.string().min(1),
  city: z.string().min(1),
  force: z.string().min(1),
  availableTracks: z.array(z.enum(['CLASSICO', 'SCIENTIFICO'])),
  officialSimulatorUrl: z.string().url(),
  proveFisiche: z.object({
    F: z.array(physicalTestSchema),
    M: z.array(physicalTestSchema),
  }),
  proveTeoriche: z.object({
    preliminare: theoreticalExamSchema,
    verificaDidattica: z.object({
      CLASSICO: theoreticalExamSchema,
      SCIENTIFICO: theoreticalExamSchema,
    }),
  }),
});

const bandiSchema = z.object({
  _meta: z.object({
    schemaVersion: z.string(),
    description: z.string(),
    note: z.string(),
  }),
  defaults: z.object({
    gender: z.enum(['F', 'M']),
    schoolId: z.enum(['NUN', 'TEU', 'DOU', 'MOR']),
    track: z.enum(['CLASSICO', 'SCIENTIFICO']),
    scoring: scoringSchema,
  }),
  schools: z.array(schoolSchema).min(1),
});

const promptsSchema = z.object({
  quizTutorSystem: z.string().min(1),
  quizTutorUserTemplate: z.string().min(1),
});

export interface LoadedAppConfig {
  bandi: BandiConfig;
  strings: StringsConfig;
  prompts: PromptsConfig;
  validatedAt: string;
}

let cachedConfig: LoadedAppConfig | null = null;

/**
 * RF-01: Carica e convalida localmente bandi.json, strings.json e prompts.json
 * senza alcuna chiamata di rete.
 */
export function loadAndValidateConfig(): LoadedAppConfig {
  if (cachedConfig) return cachedConfig;
  const bandi = bandiSchema.parse(rawBandi) as BandiConfig;
  const prompts = promptsSchema.parse(rawPrompts) as PromptsConfig;
  const strings = rawStrings as StringsConfig;

  cachedConfig = {
    bandi,
    strings,
    prompts,
    validatedAt: new Date().toISOString(),
  };
  return cachedConfig;
}

export function getSchoolById(bandi: BandiConfig, schoolId: SchoolId): SchoolConfig {
  return bandi.schools.find((s) => s.id === schoolId) ?? bandi.schools[0];
}
