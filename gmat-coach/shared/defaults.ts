import type { Settings } from "./types.js";

// GMAT Focus Edition defaults. Everything here is editable in Settings,
// in case the exam format changes.
export const DEFAULT_SETTINGS: Settings = {
  testDate: "2027-06-01",
  hoursPerWeek: 25,
  sections: {
    quant: {
      label: "Quant",
      questions: 21,
      minutes: 45,
      targetSec: 128, // 45 min / 21 q ≈ 2:08
      calculator: false,
      questionTypes: ["Problem Solving"],
      topics: [
        "arithmetic",
        "fractions & decimals",
        "percents",
        "ratios",
        "number properties",
        "divisibility & primes",
        "exponents & roots",
        "linear equations",
        "quadratics",
        "inequalities",
        "absolute value",
        "functions",
        "sequences",
        "rates & work",
        "mixtures",
        "statistics",
        "overlapping sets",
        "counting",
        "probability",
        "interest & growth",
      ],
    },
    verbal: {
      label: "Verbal",
      questions: 23,
      minutes: 45,
      targetSec: 117, // 45 min / 23 q ≈ 1:57
      calculator: false,
      questionTypes: ["Critical Reasoning", "Reading Comprehension"],
      topics: [
        "assumption CR",
        "strengthen CR",
        "weaken CR",
        "evaluate CR",
        "inference CR",
        "flaw CR",
        "explain discrepancy CR",
        "boldface CR",
        "plan / goal CR",
        "RC main idea",
        "RC detail",
        "RC inference",
        "RC function / purpose",
        "RC structure",
      ],
    },
    di: {
      label: "Data Insights",
      questions: 20,
      minutes: 45,
      targetSec: 135, // 45 min / 20 q = 2:15
      calculator: true,
      questionTypes: [
        "Data Sufficiency",
        "Multi-Source Reasoning",
        "Table Analysis",
        "Graphics Interpretation",
        "Two-Part Analysis",
      ],
      topics: [
        "DS algebra",
        "DS number properties",
        "DS word problems",
        "DS statistics",
        "table sorting & filtering",
        "percent change from data",
        "graph reading",
        "weighted averages",
        "MSR synthesis across tabs",
        "two-part equations",
        "two-part verbal logic",
        "yes/no statements",
      ],
    },
  },
  totalScore: { min: 205, max: 805 },
  sectionScore: { min: 60, max: 90 },
  aiWeight: 0.5,
  aiNudgeThreshold: 0.3,
  timePenaltyWeight: 0.5,
  theme: "system",
};

/** Fill in any settings missing from a stored/imported object with defaults. */
export function mergeSettings(partial: unknown): Settings {
  const p = (partial && typeof partial === "object" ? partial : {}) as Partial<Settings>;
  const sections = { ...DEFAULT_SETTINGS.sections };
  for (const key of Object.keys(sections) as (keyof Settings["sections"])[]) {
    sections[key] = { ...DEFAULT_SETTINGS.sections[key], ...(p.sections?.[key] ?? {}) };
  }
  return {
    ...DEFAULT_SETTINGS,
    ...p,
    sections,
    totalScore: { ...DEFAULT_SETTINGS.totalScore, ...(p.totalScore ?? {}) },
    sectionScore: { ...DEFAULT_SETTINGS.sectionScore, ...(p.sectionScore ?? {}) },
  };
}
