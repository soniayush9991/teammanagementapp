// Pure insight calculations. No database, no network: easy to test.
//
// Weighting rule (brief, rule 4): official and course questions count fully (weight 1);
// AI-drill questions count at settings.aiWeight (default 0.5), so they inform but never
// dominate accuracy, timing and leak rankings.

import type { Entry, ErrorCause, Mock, Section, Settings, SourceType } from "./types.js";
import { ERROR_CAUSES, SECTIONS } from "./types.js";

export function weightOf(entry: Pick<Entry, "sourceType">, settings: Pick<Settings, "aiWeight">): number {
  return entry.sourceType === "ai_drill" ? settings.aiWeight : 1;
}

export function targetFor(section: Section, settings: Pick<Settings, "sections">): number {
  return settings.sections[section]?.targetSec || 120;
}

export interface GroupStat {
  key: string;
  section: Section | null;
  label: string;
  count: number;
  officialCount: number; // official + course
  aiCount: number;
  /** Weighted share correct, 0..1. */
  accuracy: number;
  /** Weighted average seconds per question. */
  avgTimeSec: number;
  /** Pacing target for this group (seconds), when the group sits inside one section. */
  targetSec: number | null;
  /** Weighted number of questions missed. */
  misses: number;
  /** Weighted extra time beyond target, in "question-equivalents" (seconds over / target). */
  timeCost: number;
  /** misses + timePenaltyWeight × timeCost. Higher = bigger leak. */
  leakScore: number;
}

interface Acc {
  w: number;
  correctW: number;
  timeW: number;
  misses: number;
  timeCost: number;
  count: number;
  official: number;
  ai: number;
  sections: Set<Section>;
}

function emptyAcc(): Acc {
  return { w: 0, correctW: 0, timeW: 0, misses: 0, timeCost: 0, count: 0, official: 0, ai: 0, sections: new Set() };
}

function add(acc: Acc, e: Entry, settings: Settings): void {
  const w = weightOf(e, settings);
  const target = targetFor(e.section, settings);
  acc.w += w;
  acc.count += 1;
  if (e.sourceType === "ai_drill") acc.ai += 1;
  else acc.official += 1;
  if (e.correct) acc.correctW += w;
  else acc.misses += w;
  acc.timeW += w * e.timeSec;
  acc.timeCost += (w * Math.max(0, e.timeSec - target)) / target;
  acc.sections.add(e.section);
}

function finish(key: string, label: string, acc: Acc, settings: Settings): GroupStat {
  const section = acc.sections.size === 1 ? [...acc.sections][0]! : null;
  const timeCost = round(acc.timeCost, 3);
  const misses = round(acc.misses, 3);
  return {
    key,
    section,
    label,
    count: acc.count,
    officialCount: acc.official,
    aiCount: acc.ai,
    accuracy: acc.w > 0 ? acc.correctW / acc.w : 0,
    avgTimeSec: acc.w > 0 ? acc.timeW / acc.w : 0,
    targetSec: section ? targetFor(section, settings) : null,
    misses,
    timeCost,
    leakScore: round(misses + settings.timePenaltyWeight * timeCost, 3),
  };
}

function round(n: number, dp: number): number {
  const f = 10 ** dp;
  return Math.round(n * f) / f;
}

export type GroupKey = "section" | "questionType" | "topic" | "sourceType" | "errorCause";

/** Accuracy and timing grouped by section, question type, or topic (topic and type are scoped to their section). */
export function groupStats(entries: Entry[], by: GroupKey, settings: Settings): GroupStat[] {
  const map = new Map<string, { label: string; acc: Acc }>();
  for (const e of entries) {
    let key: string;
    let label: string;
    switch (by) {
      case "section":
        key = e.section;
        label = settings.sections[e.section]?.label ?? e.section;
        break;
      case "questionType":
        key = `${e.section}|${e.questionType.trim().toLowerCase()}`;
        label = e.questionType.trim() || "(no type)";
        break;
      case "topic":
        key = `${e.section}|${normTopic(e.topic)}`;
        label = e.topic.trim() || "(no topic)";
        break;
      case "sourceType":
        key = e.sourceType;
        label = e.sourceType;
        break;
      case "errorCause":
        key = e.errorCause ?? "none";
        label = e.errorCause ?? "none";
        break;
    }
    let g = map.get(key);
    if (!g) {
      g = { label, acc: emptyAcc() };
      map.set(key, g);
    }
    add(g.acc, e, settings);
  }
  return [...map.entries()]
    .map(([key, g]) => finish(key, g.label, g.acc, settings))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

export function normTopic(t: string): string {
  return t.trim().toLowerCase().replace(/\s+/g, " ");
}

export function overall(entries: Entry[], settings: Settings): GroupStat {
  const acc = emptyAcc();
  for (const e of entries) add(acc, e, settings);
  return finish("all", "All", acc, settings);
}

/**
 * Top leaks: topics ranked by points lost (weighted misses) plus time over target.
 * Topics with fewer than minCount questions are skipped so one unlucky question
 * doesn't top the list.
 */
export function topLeaks(entries: Entry[], settings: Settings, n = 3, minCount = 2): GroupStat[] {
  return groupStats(entries, "topic", settings)
    .filter((g) => g.count >= minCount && g.leakScore > 0)
    .sort((a, b) => b.leakScore - a.leakScore || a.accuracy - b.accuracy || b.count - a.count)
    .slice(0, n);
}

/** Monday (UTC) of the ISO week that contains the date, as YYYY-MM-DD. */
export function weekStart(date: string): string {
  const d = parseDate(date);
  const day = d.getUTCDay(); // 0 = Sunday
  const diff = (day + 6) % 7; // days since Monday
  d.setUTCDate(d.getUTCDate() - diff);
  return d.toISOString().slice(0, 10);
}

export function parseDate(date: string): Date {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y!, (m ?? 1) - 1, d ?? 1));
}

export function addDays(date: string, days: number): string {
  const d = parseDate(date);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((parseDate(to).getTime() - parseDate(from).getTime()) / 86_400_000);
}

export interface WeekPoint {
  weekStart: string;
  count: number;
  accuracy: number;
  avgTimeSec: number;
  bySection: Record<Section, { count: number; accuracy: number | null }>;
}

/** Weekly trend, oldest first. Weeks with no entries in between are included with count 0. */
export function weeklyTrend(entries: Entry[], settings: Settings): WeekPoint[] {
  if (entries.length === 0) return [];
  const byWeek = new Map<string, Entry[]>();
  for (const e of entries) {
    const wk = weekStart(e.date);
    const list = byWeek.get(wk) ?? [];
    list.push(e);
    byWeek.set(wk, list);
  }
  const weeks = [...byWeek.keys()].sort();
  const out: WeekPoint[] = [];
  for (let wk = weeks[0]!; wk <= weeks[weeks.length - 1]!; wk = addDays(wk, 7)) {
    const list = byWeek.get(wk) ?? [];
    const all = overall(list, settings);
    const bySection = {} as WeekPoint["bySection"];
    for (const s of SECTIONS) {
      const sub = list.filter((e) => e.section === s);
      bySection[s] = { count: sub.length, accuracy: sub.length ? overall(sub, settings).accuracy : null };
    }
    out.push({ weekStart: wk, count: list.length, accuracy: all.accuracy, avgTimeSec: all.avgTimeSec, bySection });
  }
  return out;
}

export interface PracticeMix {
  from: string;
  to: string;
  counts: Record<SourceType, number>;
  total: number;
  aiShare: number;
  nudge: boolean;
}

/** Official/course vs AI share over the last `days` days, including today. */
export function practiceMix(entries: Entry[], today: string, settings: Pick<Settings, "aiNudgeThreshold">, days = 7): PracticeMix {
  const from = addDays(today, -(days - 1));
  const counts: Record<SourceType, number> = { official: 0, course: 0, ai_drill: 0 };
  for (const e of entries) {
    if (e.date >= from && e.date <= today) counts[e.sourceType] += 1;
  }
  const total = counts.official + counts.course + counts.ai_drill;
  const aiShare = total ? counts.ai_drill / total : 0;
  return { from, to: today, counts, total, aiShare, nudge: total > 0 && aiShare > settings.aiNudgeThreshold };
}

export interface ScoreEstimate {
  estimate: number | null;
  basedOn: number;
  low: number | null;
  high: number | null;
  latest: Mock | null;
}

/**
 * Score estimate from OFFICIAL mocks only (brief, rule 4): the mean of the most recent
 * `n` official mock totals, rounded to the nearest valid GMAT Focus score (ends in 5).
 * Course mocks and practice questions never move this number.
 */
export function scoreEstimate(mocks: Mock[], n = 3): ScoreEstimate {
  const official = mocks
    .filter((m) => m.kind === "official")
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.id - a.id));
  const recent = official.slice(0, n);
  if (recent.length === 0) return { estimate: null, basedOn: 0, low: null, high: null, latest: null };
  const mean = recent.reduce((s, m) => s + m.total, 0) / recent.length;
  const totals = recent.map((m) => m.total);
  return {
    estimate: roundToFive(mean),
    basedOn: recent.length,
    low: Math.min(...totals),
    high: Math.max(...totals),
    latest: recent[0]!,
  };
}

/** GMAT Focus totals end in 5 (205, 215 … 805). */
export function roundToFive(x: number): number {
  return Math.round((x - 5) / 10) * 10 + 5;
}

/**
 * Weighted count by error cause, over misses plus correct answers you still flagged
 * (e.g. a lucky guess or a right answer that blew the clock).
 */
export function causeBreakdown(entries: Entry[], settings: Settings): Record<ErrorCause | "unspecified", number> {
  const out = { unspecified: 0 } as Record<ErrorCause | "unspecified", number>;
  for (const c of ERROR_CAUSES) out[c] = 0;
  for (const e of entries) {
    if (e.correct && !e.errorCause) continue;
    const k = e.errorCause ?? "unspecified";
    out[k] = round(out[k] + weightOf(e, settings), 3);
  }
  return out;
}

export function formatTime(sec: number): string {
  const s = Math.round(sec);
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, "0")}`;
}

/** Accepts "2:15", "135", "2m15s", "2m" → seconds. Returns null if unreadable. */
export function parseTime(input: string): number | null {
  const t = input.trim().toLowerCase();
  if (!t) return null;
  let m = /^(\d+):(\d{1,2})$/.exec(t);
  if (m) return Number(m[2]) < 60 ? Number(m[1]) * 60 + Number(m[2]) : null;
  m = /^(?:(\d+)\s*m)?\s*(?:(\d+)\s*s?)?$/.exec(t);
  if (m && (m[1] || m[2])) {
    return Number(m[1] ?? 0) * 60 + Number(m[2] ?? 0);
  }
  return null;
}
