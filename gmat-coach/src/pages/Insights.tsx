import { useMemo, useState } from "react";
import { addDays, causeBreakdown, formatTime, groupStats, overall, topLeaks, weeklyTrend } from "../../shared/insights";
import type { Section } from "../../shared/types";
import { CAUSE_LABELS, ERROR_CAUSES, SECTIONS } from "../../shared/types";
import type { AppData } from "../App";
import { LeakList } from "../components/LeakList";
import { StatsTable } from "../components/StatsTable";
import { TrendChart } from "../components/TrendChart";
import { pct } from "../components/ui";
import { WeeklyReview } from "../components/WeeklyReview";

const RANGES = [
  { id: "7", label: "7 days", days: 7 },
  { id: "28", label: "4 weeks", days: 28 },
  { id: "90", label: "3 months", days: 90 },
  { id: "all", label: "All time", days: null },
] as const;

export function InsightsPage({ entries, settings, health }: AppData) {
  const [range, setRange] = useState<(typeof RANGES)[number]["id"]>("28");
  const [section, setSection] = useState<Section | "">("");

  const today = health.today;
  const inRange = useMemo(() => {
    const r = RANGES.find((x) => x.id === range)!;
    const from = r.days ? addDays(today, -(r.days - 1)) : "";
    return entries.filter((e) => (!from || e.date >= from) && (!section || e.section === section));
  }, [entries, range, section, today]);

  const all = useMemo(() => overall(inRange, settings), [inRange, settings]);
  const leaks = useMemo(() => topLeaks(inRange, settings), [inRange, settings]);
  const bySection = useMemo(() => groupStats(inRange, "section", settings), [inRange, settings]);
  const byType = useMemo(() => groupStats(inRange, "questionType", settings), [inRange, settings]);
  const byTopic = useMemo(() => groupStats(inRange, "topic", settings), [inRange, settings]);
  const causes = useMemo(() => causeBreakdown(inRange, settings), [inRange, settings]);
  // The trend always shows all weeks (filtered by section only), so you can see progress over time.
  const trend = useMemo(() => weeklyTrend(section ? entries.filter((e) => e.section === section) : entries, settings), [entries, section, settings]);

  const causeTotal = Object.values(causes).reduce((a, b) => a + b, 0);
  const causeRows = [...ERROR_CAUSES, "unspecified" as const].map((c) => ({
    c,
    label: c === "unspecified" ? "Not specified" : CAUSE_LABELS[c],
    n: causes[c],
  }));

  return (
    <div className="stack">
      <div className="row between">
        <h1 style={{ margin: 0 }}>Insights</h1>
        <div className="row">
          <div className="seg" role="group" aria-label="Date range">
            {RANGES.map((r) => (
              <button key={r.id} aria-pressed={range === r.id} onClick={() => setRange(r.id)}>
                {r.label}
              </button>
            ))}
          </div>
          <select value={section} onChange={(e) => setSection(e.target.value as Section | "")} style={{ width: "auto" }} aria-label="Section">
            <option value="">All sections</option>
            {SECTIONS.map((s) => (
              <option key={s} value={s}>
                {settings.sections[s].label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <p className="muted" style={{ margin: 0, fontSize: "0.88rem" }}>
        Official and course questions count fully. AI-drill questions count {settings.aiWeight}× in accuracy, timing and leaks (change this in
        Settings).
      </p>

      <div className="grid cols-4">
        <div className="card stat">
          <div className="label">Questions</div>
          <div className="value">{all.count}</div>
          <div className="sub">
            {all.officialCount} official/course · {all.aiCount} AI
          </div>
        </div>
        <div className="card stat">
          <div className="label">Accuracy (weighted)</div>
          <div className="value">{all.count ? pct(all.accuracy) : "–"}</div>
          <div className="sub">{all.misses.toFixed(1)} weighted misses</div>
        </div>
        <div className="card stat">
          <div className="label">Avg time / question</div>
          <div className="value">{all.count ? formatTime(all.avgTimeSec) : "–"}</div>
          <div className="sub">
            Targets: Q {formatTime(settings.sections.quant.targetSec)} · V {formatTime(settings.sections.verbal.targetSec)} · DI{" "}
            {formatTime(settings.sections.di.targetSec)}
          </div>
        </div>
        <div className="card stat">
          <div className="label">Time over target</div>
          <div className="value">{all.timeCost.toFixed(1)}</div>
          <div className="sub">questions' worth of extra time</div>
        </div>
      </div>

      <div className="grid cols-2">
        <div className="card">
          <h2>Top 3 leaks</h2>
          <p className="muted" style={{ fontSize: "0.84rem" }}>
            Ranked by points lost plus time over target ({settings.timePenaltyWeight} point per question's worth of extra time). Topics need 2+
            questions.
          </p>
          <LeakList leaks={leaks} settings={settings} />
        </div>
        <div className="card">
          <h2>Why you're losing points</h2>
          <p className="muted" style={{ fontSize: "0.84rem" }}>
            Misses plus correct answers you flagged (e.g. lucky guesses). Weighted.
          </p>
          {causeTotal === 0 ? (
            <div className="empty">No misses in this range.</div>
          ) : (
            <table>
              <tbody>
                {causeRows
                  .filter((r) => r.n > 0)
                  .sort((a, b) => b.n - a.n)
                  .map((r) => (
                    <tr key={r.c}>
                      <td style={{ width: "40%" }}>{r.label}</td>
                      <td>
                        <div className="accbar">
                          <div className="track">
                            <div className="fill" style={{ width: `${(r.n / causeTotal) * 100}%` }} />
                          </div>
                          <span className="val">{Math.round((r.n / causeTotal) * 100)}%</span>
                        </div>
                      </td>
                      <td className="num muted" style={{ width: "4em" }}>
                        {r.n.toFixed(1)}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      <WeeklyReview health={health} />

      <div className="card">
        <h2>Weekly trend: accuracy by section</h2>
        <TrendChart weeks={trend} settings={settings} />
      </div>

      <div className="card">
        <h2>By section</h2>
        <StatsTable rows={bySection} settings={settings} />
      </div>
      <div className="card">
        <h2>By question type</h2>
        <StatsTable rows={byType} settings={settings} showSection />
      </div>
      <div className="card">
        <h2>By topic</h2>
        <StatsTable rows={byTopic} settings={settings} showSection defaultSort="leakScore" />
      </div>
    </div>
  );
}
