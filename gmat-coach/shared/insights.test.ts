import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, mergeSettings } from "./defaults.js";
import {
  causeBreakdown,
  groupStats,
  overall,
  parseTime,
  practiceMix,
  roundToFive,
  scoreEstimate,
  topLeaks,
  weekStart,
  weeklyTrend,
} from "./insights.js";
import type { Entry, Mock } from "./types.js";

const S = DEFAULT_SETTINGS; // quant target 128s, verbal 117s, di 135s, aiWeight 0.5, timePenaltyWeight 0.5

let nextId = 1;
function entry(p: Partial<Entry>): Entry {
  return {
    id: nextId++,
    date: "2026-12-01",
    sourceType: "official",
    sourceName: "OG",
    sourceRef: "Ch 1",
    questionNumber: "1",
    section: "quant",
    questionType: "Problem Solving",
    topic: "ratios",
    difficulty: null,
    timeSec: 100,
    correct: true,
    errorCause: null,
    notes: "",
    createdAt: "2026-12-01T00:00:00Z",
    ...p,
  };
}

function mock(p: Partial<Mock>): Mock {
  return { id: nextId++, date: "2026-11-01", kind: "official", sourceName: "OPE 1", total: 555, quant: null, verbal: null, di: null, notes: "", ...p };
}

describe("overall / weighting", () => {
  it("counts official and course fully and AI drills at aiWeight", () => {
    const es = [
      entry({ correct: true }),
      entry({ correct: false, sourceType: "course" }),
      entry({ correct: false, sourceType: "ai_drill" }),
    ];
    const o = overall(es, S);
    // weights 1, 1, 0.5 → correct 1 / total 2.5
    expect(o.accuracy).toBeCloseTo(0.4);
    expect(o.misses).toBeCloseTo(1.5);
    expect(o.officialCount).toBe(2);
    expect(o.aiCount).toBe(1);
  });

  it("computes weighted average time", () => {
    const es = [entry({ timeSec: 100 }), entry({ timeSec: 200, sourceType: "ai_drill" })];
    // (100*1 + 200*0.5) / 1.5
    expect(overall(es, S).avgTimeSec).toBeCloseTo(133.333, 2);
  });

  it("handles no entries", () => {
    const o = overall([], S);
    expect(o.accuracy).toBe(0);
    expect(o.avgTimeSec).toBe(0);
    expect(o.count).toBe(0);
  });

  it("time cost is extra time in question-equivalents of the section target", () => {
    // quant target 128: 256s is one full question's worth over
    const o = overall([entry({ timeSec: 256 }), entry({ timeSec: 60 })], S);
    expect(o.timeCost).toBeCloseTo(1);
  });
});

describe("groupStats", () => {
  it("groups topics within their section and ignores case/spacing", () => {
    const es = [
      entry({ topic: "Ratios" }),
      entry({ topic: " ratios " }),
      entry({ topic: "ratios", section: "di", questionType: "Data Sufficiency" }),
    ];
    const g = groupStats(es, "topic", S);
    expect(g).toHaveLength(2);
    const quant = g.find((x) => x.key === "quant|ratios")!;
    expect(quant.count).toBe(2);
    expect(quant.targetSec).toBe(128);
  });

  it("groups by section with labels", () => {
    const g = groupStats([entry({}), entry({ section: "verbal", questionType: "Critical Reasoning" })], "section", S);
    expect(g.map((x) => x.label).sort()).toEqual(["Quant", "Verbal"]);
  });
});

describe("topLeaks", () => {
  it("ranks by misses plus time penalty and skips tiny samples", () => {
    const es = [
      // ratios: 2 misses, on time → leak 2
      entry({ topic: "ratios", correct: false }),
      entry({ topic: "ratios", correct: false }),
      entry({ topic: "ratios", correct: true }),
      // inequalities: 1 miss + 2 question-equivalents over (×0.5) → leak 2.0... make it 2.5
      entry({ topic: "inequalities", correct: false, timeSec: 128 * 3 }),
      entry({ topic: "inequalities", correct: true, timeSec: 128 * 2 }),
      // percents: right but one question only → skipped
      entry({ topic: "percents", correct: false }),
      // probability: all correct, on time → no leak
      entry({ topic: "probability" }),
      entry({ topic: "probability" }),
    ];
    const leaks = topLeaks(es, S);
    expect(leaks.map((l) => l.label)).toEqual(["inequalities", "ratios"]);
    expect(leaks[0]!.timeCost).toBeCloseTo(3);
    expect(leaks[0]!.leakScore).toBeCloseTo(2.5);
    expect(leaks[1]!.leakScore).toBeCloseTo(2);
  });

  it("weights AI drill misses below official misses", () => {
    const es = [
      entry({ topic: "a", correct: false, sourceType: "ai_drill" }),
      entry({ topic: "a", correct: false, sourceType: "ai_drill" }),
      entry({ topic: "b", correct: false }),
      entry({ topic: "b", correct: false }),
    ];
    const leaks = topLeaks(es, S);
    expect(leaks[0]!.label).toBe("b");
    expect(leaks[0]!.leakScore).toBeCloseTo(2);
    expect(leaks[1]!.leakScore).toBeCloseTo(1);
  });

  it("returns at most n leaks", () => {
    const es = ["a", "b", "c", "d"].flatMap((t) => [entry({ topic: t, correct: false }), entry({ topic: t, correct: false })]);
    expect(topLeaks(es, S)).toHaveLength(3);
  });
});

describe("dates and weekly trend", () => {
  it("weekStart returns the Monday", () => {
    expect(weekStart("2026-12-06")).toBe("2026-11-30"); // Sunday → previous Monday
    expect(weekStart("2026-11-30")).toBe("2026-11-30"); // Monday
    expect(weekStart("2026-12-02")).toBe("2026-11-30"); // Wednesday
  });

  it("fills empty weeks and splits by section", () => {
    const es = [
      entry({ date: "2026-11-02", correct: true }),
      entry({ date: "2026-11-03", correct: false, section: "verbal", questionType: "Critical Reasoning" }),
      entry({ date: "2026-11-18", correct: true }),
    ];
    const t = weeklyTrend(es, S);
    expect(t.map((w) => w.weekStart)).toEqual(["2026-11-02", "2026-11-09", "2026-11-16"]);
    expect(t[0]!.count).toBe(2);
    expect(t[0]!.accuracy).toBeCloseTo(0.5);
    expect(t[0]!.bySection.quant.accuracy).toBe(1);
    expect(t[0]!.bySection.verbal.accuracy).toBe(0);
    expect(t[0]!.bySection.di.accuracy).toBeNull();
    expect(t[1]!.count).toBe(0);
  });

  it("returns an empty trend for no entries", () => {
    expect(weeklyTrend([], S)).toEqual([]);
  });
});

describe("practiceMix", () => {
  it("counts the last 7 days including today and nudges above the threshold", () => {
    const es = [
      entry({ date: "2026-12-06" }),
      entry({ date: "2026-11-30" }), // 6 days ago → inside
      entry({ date: "2026-11-29" }), // 7 days ago → outside
      entry({ date: "2026-12-05", sourceType: "ai_drill" }),
      entry({ date: "2026-12-05", sourceType: "course" }),
    ];
    const m = practiceMix(es, "2026-12-06", S);
    expect(m.from).toBe("2026-11-30");
    expect(m.total).toBe(4);
    expect(m.counts).toEqual({ official: 2, course: 1, ai_drill: 1 });
    expect(m.aiShare).toBeCloseTo(0.25);
    expect(m.nudge).toBe(false);

    const heavy = practiceMix([...es, entry({ date: "2026-12-06", sourceType: "ai_drill" })], "2026-12-06", S);
    expect(heavy.aiShare).toBeCloseTo(0.4);
    expect(heavy.nudge).toBe(true);
  });

  it("does not nudge with no practice", () => {
    expect(practiceMix([], "2026-12-06", S).nudge).toBe(false);
  });
});

describe("scoreEstimate", () => {
  it("uses official mocks only, most recent three", () => {
    const ms = [
      mock({ date: "2026-09-01", total: 415 }),
      mock({ date: "2026-10-01", total: 505 }),
      mock({ date: "2026-11-01", total: 555 }),
      mock({ date: "2026-11-15", total: 585 }),
      mock({ date: "2026-11-20", total: 805, kind: "course" }), // ignored
    ];
    const e = scoreEstimate(ms);
    expect(e.basedOn).toBe(3);
    expect(e.estimate).toBe(545); // mean 548.3 → nearest ending in 5
    expect(e.low).toBe(505);
    expect(e.high).toBe(585);
    expect(e.latest!.total).toBe(585);
  });

  it("is empty without official mocks", () => {
    expect(scoreEstimate([mock({ kind: "course" })]).estimate).toBeNull();
  });

  it("rounds to valid GMAT Focus totals", () => {
    expect(roundToFive(548.3)).toBe(545);
    expect(roundToFive(551)).toBe(555);
    expect(roundToFive(415)).toBe(415);
  });
});

describe("causeBreakdown", () => {
  it("counts misses and flagged correct answers, weighted", () => {
    const es = [
      entry({ correct: false, errorCause: "careless" }),
      entry({ correct: false, errorCause: "careless", sourceType: "ai_drill" }),
      entry({ correct: true, errorCause: "guessed" }),
      entry({ correct: true }),
      entry({ correct: false }),
    ];
    const c = causeBreakdown(es, S);
    expect(c.careless).toBeCloseTo(1.5);
    expect(c.guessed).toBe(1);
    expect(c.unspecified).toBe(1);
    expect(c.concept_gap).toBe(0);
  });
});

describe("parseTime", () => {
  it("reads common formats", () => {
    expect(parseTime("2:15")).toBe(135);
    expect(parseTime("135")).toBe(135);
    expect(parseTime("2m15s")).toBe(135);
    expect(parseTime("2m")).toBe(120);
    expect(parseTime("")).toBeNull();
    expect(parseTime("abc")).toBeNull();
    expect(parseTime("2:75")).toBeNull();
  });
});

describe("mergeSettings", () => {
  it("fills missing fields with defaults and keeps overrides", () => {
    const s = mergeSettings({ aiWeight: 0.3, sections: { quant: { targetSec: 120 } } });
    expect(s.aiWeight).toBe(0.3);
    expect(s.sections.quant.targetSec).toBe(120);
    expect(s.sections.quant.questions).toBe(21);
    expect(s.sections.di.calculator).toBe(true);
    expect(s.totalScore).toEqual({ min: 205, max: 805 });
  });
});
