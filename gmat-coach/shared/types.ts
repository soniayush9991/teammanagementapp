// Shared types used by both the server and the browser app.

export const SECTIONS = ["quant", "verbal", "di"] as const;
export type Section = (typeof SECTIONS)[number];

export const SOURCE_TYPES = ["official", "course", "ai_drill"] as const;
export type SourceType = (typeof SOURCE_TYPES)[number];

export const ERROR_CAUSES = ["concept_gap", "misread", "careless", "timing", "guessed"] as const;
export type ErrorCause = (typeof ERROR_CAUSES)[number];

export const DIFFICULTIES = ["easy", "medium", "hard"] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];

export const MOCK_KINDS = ["official", "course"] as const;
export type MockKind = (typeof MOCK_KINDS)[number];

/** One question you did, from a real source (or an AI drill). Never the question text itself. */
export interface Entry {
  id: number;
  date: string; // YYYY-MM-DD
  sourceType: SourceType;
  sourceName: string; // e.g. "Official Guide 2025-26"
  sourceRef: string; // chapter / test / set, e.g. "Ch. 4 PS" or "Practice Exam 2"
  questionNumber: string; // e.g. "142"
  section: Section;
  questionType: string; // e.g. "Data Sufficiency"
  topic: string; // e.g. "ratios"
  difficulty: Difficulty | null;
  timeSec: number;
  correct: boolean;
  errorCause: ErrorCause | null;
  notes: string;
  createdAt: string;
}

export type EntryInput = Omit<Entry, "id" | "createdAt">;

export interface Mock {
  id: number;
  date: string;
  kind: MockKind;
  sourceName: string; // e.g. "Official Practice Exam 3"
  total: number;
  quant: number | null;
  verbal: number | null;
  di: number | null;
  notes: string;
}

export type MockInput = Omit<Mock, "id">;

export interface SectionConfig {
  label: string;
  questions: number;
  minutes: number;
  targetSec: number; // per-question pacing target
  questionTypes: string[];
  topics: string[]; // suggestions shown in the entry form
  calculator: boolean;
}

export interface Settings {
  testDate: string;
  hoursPerWeek: number;
  sections: Record<Section, SectionConfig>;
  totalScore: { min: number; max: number };
  sectionScore: { min: number; max: number };
  /** How much an AI-drill question counts in insights compared with official/course (1.0). */
  aiWeight: number;
  /** Share of AI questions over the past 7 days above which the dashboard nudges you. */
  aiNudgeThreshold: number;
  /** How many "question-equivalents" of extra time count as one lost point when ranking leaks. */
  timePenaltyWeight: number;
  theme: "system" | "light" | "dark";
}

export interface WeeklyReviewLeak {
  title: string;
  evidence: string;
  diagnosis: string;
  actions: string[];
  practiceFrom: string[];
}

export interface WeeklyReviewResult {
  headline: string;
  leaks: WeeklyReviewLeak[];
  caution: string;
}

export interface Review {
  id: number;
  createdAt: string;
  result: WeeklyReviewResult;
}

export const TUTOR_ERROR_TYPES = [...ERROR_CAUSES, "unclear"] as const;
export type TutorErrorType = (typeof TUTOR_ERROR_TYPES)[number];

/** Claude's analysis of where your reasoning went wrong. Built only from your notes and reasoning. */
export interface TutorResult {
  status: "found" | "need_more";
  summary: string;
  errorStep: string;
  whatWentWrong: string;
  errorType: TutorErrorType;
  correctMethod: string;
  fasterMethod: string;
  rememberThis: string;
  selfCheck: string;
  noteDraft: string;
  followUpQuestion: string;
  confidence: "low" | "medium" | "high";
}

export interface TutorSession {
  id: number;
  entryId: number;
  parentId: number | null;
  createdAt: string;
  reasoning: string;
  result: TutorResult;
}

export interface BackupFile {
  app: "gmat-coach";
  version: 1;
  exportedAt: string;
  entries: Entry[];
  mocks: Mock[];
  settings: Settings;
  reviews: Review[];
  tutorSessions: TutorSession[];
}

export const SECTION_LABELS: Record<Section, string> = {
  quant: "Quant",
  verbal: "Verbal",
  di: "Data Insights",
};

export const SOURCE_LABELS: Record<SourceType, string> = {
  official: "Official",
  course: "Course",
  ai_drill: "AI drill",
};

export const CAUSE_LABELS: Record<ErrorCause, string> = {
  concept_gap: "Concept gap",
  misread: "Misread",
  careless: "Careless",
  timing: "Timing",
  guessed: "Guessed",
};
