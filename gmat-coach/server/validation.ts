// Input validation for everything the browser sends to the server.

import { z } from "zod";
import { DIFFICULTIES, ERROR_CAUSES, MOCK_KINDS, SECTIONS, SOURCE_TYPES, TUTOR_ERROR_TYPES } from "../shared/types.js";

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD");
const shortText = (max: number) => z.string().trim().max(max).default("");

export const entryInputSchema = z
  .object({
    date,
    sourceType: z.enum(SOURCE_TYPES),
    sourceName: shortText(120),
    sourceRef: shortText(120),
    questionNumber: shortText(40),
    section: z.enum(SECTIONS),
    questionType: shortText(80),
    topic: shortText(80),
    difficulty: z.enum(DIFFICULTIES).nullable().default(null),
    timeSec: z.number().int().min(0).max(60 * 60),
    correct: z.boolean(),
    errorCause: z.enum(ERROR_CAUSES).nullable().default(null),
    notes: z.string().max(4000).default(""),
  })
  .superRefine((e, ctx) => {
    if (!e.correct && !e.errorCause) {
      ctx.addIssue({ code: "custom", path: ["errorCause"], message: "Pick an error cause for a missed question" });
    }
    if (e.sourceType !== "ai_drill" && !e.sourceName) {
      ctx.addIssue({ code: "custom", path: ["sourceName"], message: "Add the source (e.g. Official Guide)" });
    }
  });

export function mockInputSchema(range: { total: { min: number; max: number }; section: { min: number; max: number } }) {
  const sectionScore = z.number().int().min(range.section.min).max(range.section.max).nullable().default(null);
  return z.object({
    date,
    kind: z.enum(MOCK_KINDS),
    sourceName: z.string().trim().min(1, "Name the mock (e.g. Official Practice Exam 1)").max(120),
    total: z.number().int().min(range.total.min).max(range.total.max),
    quant: sectionScore,
    verbal: sectionScore,
    di: sectionScore,
    notes: z.string().max(4000).default(""),
  });
}

const sectionConfig = z.object({
  label: z.string().min(1).max(40),
  questions: z.number().int().min(1).max(100),
  minutes: z.number().int().min(1).max(300),
  targetSec: z.number().int().min(10).max(1200),
  questionTypes: z.array(z.string().trim().min(1).max(80)).min(1).max(30),
  topics: z.array(z.string().trim().min(1).max(80)).max(200),
  calculator: z.boolean(),
});

const range = z
  .object({ min: z.number().int(), max: z.number().int() })
  .refine((r) => r.min < r.max, "Min must be below max");

export const settingsSchema = z.object({
  testDate: date,
  hoursPerWeek: z.number().min(0).max(100),
  sections: z.object({ quant: sectionConfig, verbal: sectionConfig, di: sectionConfig }),
  totalScore: range,
  sectionScore: range,
  aiWeight: z.number().min(0).max(1),
  aiNudgeThreshold: z.number().min(0).max(1),
  timePenaltyWeight: z.number().min(0).max(5),
  theme: z.enum(["system", "light", "dark"]),
});

const reviewResultSchemaLoose = z.object({
  headline: z.string(),
  leaks: z.array(
    z.object({
      title: z.string(),
      evidence: z.string(),
      diagnosis: z.string(),
      actions: z.array(z.string()),
      practiceFrom: z.array(z.string()),
    }),
  ),
  caution: z.string(),
});

export const tutorRequestSchema = z.object({
  entryId: z.number().int().positive(),
  reasoning: z.string().trim().min(20, "Write a few sentences about how you approached it (at least 20 characters)").max(4000, "Keep your reasoning under 4000 characters"),
  previousId: z.number().int().positive().nullable().default(null),
});

/** What Claude must return for the tutor. Checked before anything is saved or shown. */
export const tutorResultSchema = z.object({
  status: z.enum(["found", "need_more"]),
  summary: z.string(),
  errorStep: z.string(),
  whatWentWrong: z.string(),
  errorType: z.enum(TUTOR_ERROR_TYPES),
  correctMethod: z.string(),
  fasterMethod: z.string(),
  rememberThis: z.string(),
  selfCheck: z.string(),
  noteDraft: z.string(),
  followUpQuestion: z.string(),
  confidence: z.enum(["low", "medium", "high"]),
});

const tutorSessionBackup = z.object({
  id: z.number().int(),
  entryId: z.number().int(),
  parentId: z.number().int().nullable(),
  createdAt: z.string(),
  reasoning: z.string(),
  result: tutorResultSchema,
});

export const backupSchema = z.object({
  app: z.literal("gmat-coach"),
  version: z.literal(1),
  exportedAt: z.string(),
  entries: z.array(
    z.object({ id: z.number().int(), createdAt: z.string() }).and(
      // Same rules as the form, minus the "must have a cause" check, so old data always restores.
      z.object({
        date,
        sourceType: z.enum(SOURCE_TYPES),
        sourceName: z.string(),
        sourceRef: z.string(),
        questionNumber: z.string(),
        section: z.enum(SECTIONS),
        questionType: z.string(),
        topic: z.string(),
        difficulty: z.enum(DIFFICULTIES).nullable(),
        timeSec: z.number().min(0),
        correct: z.boolean(),
        errorCause: z.enum(ERROR_CAUSES).nullable(),
        notes: z.string(),
      }),
    ),
  ),
  mocks: z.array(
    z.object({
      id: z.number().int(),
      date,
      kind: z.enum(MOCK_KINDS),
      sourceName: z.string(),
      total: z.number().int(),
      quant: z.number().int().nullable(),
      verbal: z.number().int().nullable(),
      di: z.number().int().nullable(),
      notes: z.string(),
    }),
  ),
  settings: z.unknown(),
  reviews: z.array(z.object({ id: z.number().int(), createdAt: z.string(), result: reviewResultSchemaLoose })).default([]),
  tutorSessions: z.array(tutorSessionBackup).default([]),
});

export function formatZodError(err: z.ZodError): string {
  return err.issues.map((i) => (i.path.length ? `${i.path.join(".")}: ${i.message}` : i.message)).join("; ");
}
