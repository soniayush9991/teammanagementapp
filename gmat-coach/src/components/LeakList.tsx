import { formatTime, type GroupStat } from "../../shared/insights";
import type { Settings } from "../../shared/types";
import { pct } from "./ui";

export function LeakList({ leaks, settings }: { leaks: GroupStat[]; settings: Settings }) {
  if (leaks.length === 0) {
    return <div className="empty">No leaks yet. Log at least 2 questions on a topic and any misses or slow answers will show up here.</div>;
  }
  return (
    <div>
      {leaks.map((l, i) => (
        <div className="leak" key={l.key}>
          <div className="title">
            {i + 1}. {l.section ? `${settings.sections[l.section].label}: ` : ""}
            {l.label}
          </div>
          <div className="meta">
            {pct(l.accuracy)} accuracy over {l.count} q{l.aiCount ? ` (${l.aiCount} AI)` : ""} · {l.misses.toFixed(1)} points lost · avg{" "}
            {formatTime(l.avgTimeSec)}
            {l.targetSec ? ` vs ${formatTime(l.targetSec)} target` : ""}
            {l.timeCost > 0 ? ` · ${l.timeCost.toFixed(1)} questions' worth of extra time` : ""}
          </div>
        </div>
      ))}
    </div>
  );
}
