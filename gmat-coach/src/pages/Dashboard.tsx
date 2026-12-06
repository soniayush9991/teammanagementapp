import { useMemo } from "react";
import { addDays, daysBetween, formatTime, overall, practiceMix, scoreEstimate, topLeaks } from "../../shared/insights";
import { SECTIONS } from "../../shared/types";
import type { AppData } from "../App";
import { LeakList } from "../components/LeakList";
import { pct } from "../components/ui";

const SHORT = { quant: "Q", verbal: "V", di: "DI" } as const;

export function Dashboard({ entries, mocks, settings, health, go }: AppData) {
  const today = health.today;
  const days = daysBetween(today, settings.testDate);
  const mix = useMemo(() => practiceMix(entries, today, settings), [entries, today, settings]);
  const est = useMemo(() => scoreEstimate(mocks), [mocks]);
  const last28 = useMemo(() => entries.filter((e) => e.date >= addDays(today, -27)), [entries, today]);
  const leaks = useMemo(() => topLeaks(last28, settings), [last28, settings]);
  const week = useMemo(() => overall(entries.filter((e) => e.date >= mix.from), settings), [entries, mix.from, settings]);

  const share = (n: number) => (mix.total ? (n / mix.total) * 100 : 0);

  return (
    <div className="stack">
      <h1>Dashboard</h1>

      {entries.length === 0 && (
        <div className="banner info">
          <strong>Start here:</strong> do a set from the Official Guide or your course, then{" "}
          <button className="link" onClick={() => go("log")}>
            log each question
          </button>{" "}
          (reference + your notes). Add official mock scores under{" "}
          <button className="link" onClick={() => go("mocks")}>
            Mocks
          </button>
          .
        </div>
      )}

      {mix.nudge && (
        <div className="banner warn" role="status">
          <strong>Time to go back to official material.</strong> {pct(mix.aiShare)} of your questions this week were AI drills (above{" "}
          {pct(settings.aiNudgeThreshold)}). AI questions are extra practice for weak spots. The Official Guide and official practice exams are what
          the real test looks like.
        </div>
      )}

      <div className="grid cols-4">
        <div className="card stat">
          <div className="label">Test day</div>
          <div className="value">{days >= 0 ? `${days} days` : "Done"}</div>
          <div className="sub">
            {settings.testDate} · about {Math.max(0, Math.floor(days / 7))} weeks × {settings.hoursPerWeek} h
          </div>
        </div>
        <div className="card stat">
          <div className="label">Score estimate (official mocks only)</div>
          <div className="value">{est.estimate ?? "–"}</div>
          <div className="sub">
            {est.estimate == null ? (
              <>
                No official mock logged yet.{" "}
                <button className="link" onClick={() => go("mocks")}>
                  Add one
                </button>
              </>
            ) : (
              <>
                Average of last {est.basedOn} official mock{est.basedOn > 1 ? "s" : ""}
                {est.basedOn > 1 ? ` (range ${est.low}–${est.high})` : ""}
              </>
            )}
          </div>
        </div>
        <div className="card stat">
          <div className="label">Last 7 days</div>
          <div className="value">{week.count} q</div>
          <div className="sub">
            {week.count ? `${pct(week.accuracy)} weighted accuracy · avg ${formatTime(week.avgTimeSec)}` : "Nothing logged this week yet"}
          </div>
        </div>
        <div className="card stat">
          <div className="label">Latest official mock</div>
          <div className="value">{est.latest?.total ?? "–"}</div>
          <div className="sub">
            {est.latest
              ? SECTIONS.map((s) => `${SHORT[s]} ${est.latest![s] ?? "–"}`).join(" · ")
              : "Log last year's official mock as your baseline"}
          </div>
        </div>
      </div>

      <div className="grid cols-2">
        <div className="card">
          <h2>Practice mix, last 7 days</h2>
          {mix.total === 0 ? (
            <div className="empty">No questions logged in the last 7 days.</div>
          ) : (
            <>
              <div className="mixbar" role="img" aria-label={`Official ${mix.counts.official}, course ${mix.counts.course}, AI ${mix.counts.ai_drill}`}>
                {mix.counts.official > 0 && <div className="mix-official" style={{ width: `${share(mix.counts.official)}%` }} />}
                {mix.counts.course > 0 && <div className="mix-course" style={{ width: `${share(mix.counts.course)}%` }} />}
                {mix.counts.ai_drill > 0 && <div className="mix-ai" style={{ width: `${share(mix.counts.ai_drill)}%` }} />}
              </div>
              <div className="legend" style={{ marginTop: "0.5rem" }}>
                <span>
                  <span className="sw mix-official" />
                  Official {mix.counts.official} ({Math.round(share(mix.counts.official))}%)
                </span>
                <span>
                  <span className="sw mix-course" />
                  Course {mix.counts.course} ({Math.round(share(mix.counts.course))}%)
                </span>
                <span>
                  <span className="sw mix-ai" />
                  AI drills {mix.counts.ai_drill} ({Math.round(share(mix.counts.ai_drill))}%)
                </span>
              </div>
              <p className="muted" style={{ fontSize: "0.84rem", marginTop: "0.6rem" }}>
                Keep AI drills under about {pct(settings.aiNudgeThreshold)}. Most of your practice should be official and course material.
              </p>
            </>
          )}
        </div>
        <div className="card">
          <div className="row between">
            <h2>Top leaks, last 4 weeks</h2>
            <button className="link" onClick={() => go("insights")}>
              All insights →
            </button>
          </div>
          <LeakList leaks={leaks} settings={settings} />
        </div>
      </div>

      {!health.aiConfigured && (
        <div className="banner warn">
          <strong>Claude isn't set up yet.</strong> The log and insights work without it. For the weekly review, copy <code>.env.example</code> to{" "}
          <code>.env</code> in the <code>gmat-coach</code> folder, paste your Anthropic API key, and restart the app.
        </div>
      )}
    </div>
  );
}
