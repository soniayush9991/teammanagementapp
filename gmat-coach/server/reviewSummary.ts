// Builds the compact, numbers-only summary sent to Claude for the weekly review.
// It deliberately leaves out your notes, source references and question numbers.

import {
  addDays,
  causeBreakdown,
  daysBetween,
  groupStats,
  overall,
  practiceMix,
  scoreEstimate,
  weeklyTrend,
  type GroupStat,
} from "../shared/insights.js";
import type { Entry, Mock, Settings } from "../shared/types.js";

const r2 = (n: number) => Math.round(n * 100) / 100;
const pct = (n: number) => Math.round(n * 100);

function compact(g: GroupStat, settings: Settings) {
  return {
    section: g.section ? settings.sections[g.section].label : undefined,
    name: g.label,
    questions: g.count,
    aiDrillQuestions: g.aiCount || undefined,
    accuracyPct: pct(g.accuracy),
    avgTimeSec: Math.round(g.avgTimeSec),
    targetSec: g.targetSec ?? undefined,
    weightedMisses: r2(g.misses),
    extraTimeInQuestions: r2(g.timeCost),
    leakScore: r2(g.leakScore),
  };
}

export function buildReviewSummary(entries: Entry[], mocks: Mock[], settings: Settings, today: string) {
  const since7 = addDays(today, -6);
  const since28 = addDays(today, -27);
  const last7 = entries.filter((e) => e.date >= since7 && e.date <= today);
  const last28 = entries.filter((e) => e.date >= since28 && e.date <= today);
  const est = scoreEstimate(mocks);
  const latestOfficial = est.latest;

  return {
    today,
    testDate: settings.testDate,
    daysToTest: daysBetween(today, settings.testDate),
    studyHoursPerWeek: settings.hoursPerWeek,
    weighting: `AI-drill questions count ${settings.aiWeight}× an official/course question in all stats below.`,
    leakScoreDefinition: `weightedMisses + ${settings.timePenaltyWeight} × extraTimeInQuestions (seconds over target ÷ target).`,
    pacingTargetsSec: {
      quant: settings.sections.quant.targetSec,
      verbal: settings.sections.verbal.targetSec,
      dataInsights: settings.sections.di.targetSec,
    },
    officialMocks: {
      count: mocks.filter((m) => m.kind === "official").length,
      latest: latestOfficial
        ? {
            date: latestOfficial.date,
            total: latestOfficial.total,
            quant: latestOfficial.quant,
            verbal: latestOfficial.verbal,
            dataInsights: latestOfficial.di,
          }
        : null,
    },
    practiceMixLast7Days: practiceMix(entries, today, settings).counts,
    last7Days: {
      questions: last7.length,
      overall: last7.length ? compact(overall(last7, settings), settings) : null,
      bySection: groupStats(last7, "section", settings).map((g) => compact(g, settings)),
    },
    last28Days: {
      questions: last28.length,
      bySection: groupStats(last28, "section", settings).map((g) => compact(g, settings)),
      byQuestionType: groupStats(last28, "questionType", settings).map((g) => compact(g, settings)),
      topicsByLeak: groupStats(last28, "topic", settings)
        .filter((g) => g.leakScore > 0)
        .sort((a, b) => b.leakScore - a.leakScore)
        .slice(0, 12)
        .map((g) => compact(g, settings)),
      errorCauses: causeBreakdown(last28, settings),
    },
    weeklyTrend: weeklyTrend(entries, settings)
      .slice(-6)
      .map((w) => ({ weekStart: w.weekStart, questions: w.count, accuracyPct: pct(w.accuracy) })),
  };
}
