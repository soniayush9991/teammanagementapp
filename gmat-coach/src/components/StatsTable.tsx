import { useState } from "react";
import { formatTime, type GroupStat } from "../../shared/insights";
import type { Settings } from "../../shared/types";
import { AccBar } from "./ui";

type SortKey = "label" | "count" | "accuracy" | "avgTimeSec" | "misses" | "timeCost" | "leakScore";

export function StatsTable({
  rows,
  settings,
  showSection = false,
  defaultSort = "count",
}: {
  rows: GroupStat[];
  settings: Settings;
  showSection?: boolean;
  defaultSort?: SortKey;
}) {
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: defaultSort, dir: -1 });
  if (rows.length === 0) return <div className="empty">No questions in this range.</div>;

  const sorted = [...rows].sort((a, b) => {
    const av = a[sort.key];
    const bv = b[sort.key];
    const c = typeof av === "string" ? av.localeCompare(bv as string) : (av as number) - (bv as number);
    return c * sort.dir;
  });
  const th = (key: SortKey, label: string, num = true, title?: string) => (
    <th
      className={`sortable${num ? " num" : ""}`}
      title={title}
      onClick={() => setSort((s) => ({ key, dir: s.key === key ? (s.dir === 1 ? -1 : 1) : key === "label" ? 1 : -1 }))}
      aria-sort={sort.key === key ? (sort.dir === 1 ? "ascending" : "descending") : undefined}
    >
      {label}
      {sort.key === key ? (sort.dir === 1 ? " ▲" : " ▼") : ""}
    </th>
  );

  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            {th("label", "Name", false)}
            {showSection && <th>Section</th>}
            {th("count", "Questions", true, "Total questions (AI drills in brackets)")}
            {th("accuracy", "Accuracy", false, "Weighted: AI drills count less")}
            {th("avgTimeSec", "Avg time")}
            <th className="num">Target</th>
            {th("misses", "Misses", true, "Weighted misses (points lost)")}
            {th("timeCost", "Extra time", true, "Time over target, in questions' worth")}
            {th("leakScore", "Leak score", true, "Misses + time penalty × extra time")}
          </tr>
        </thead>
        <tbody>
          {sorted.map((r) => (
            <tr key={r.key}>
              <td>{r.label}</td>
              {showSection && <td className="muted">{r.section ? settings.sections[r.section].label : ""}</td>}
              <td className="num">
                {r.count}
                {r.aiCount > 0 && <span className="muted"> ({r.aiCount} AI)</span>}
              </td>
              <td>
                <AccBar value={r.accuracy} />
              </td>
              <td className={`num${r.targetSec && r.avgTimeSec > r.targetSec ? " over" : ""}`}>{formatTime(r.avgTimeSec)}</td>
              <td className="num muted">{r.targetSec ? formatTime(r.targetSec) : "–"}</td>
              <td className="num">{r.misses.toFixed(1)}</td>
              <td className="num">{r.timeCost.toFixed(1)}</td>
              <td className="num">{r.leakScore.toFixed(1)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
