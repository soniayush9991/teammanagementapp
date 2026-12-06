import type { SourceType } from "../../shared/types";
import { SOURCE_LABELS } from "../../shared/types";

export const pct = (x: number) => `${Math.round(x * 100)}%`;

export function SourceBadge({ type }: { type: SourceType }) {
  return (
    <span className={`badge ${type}`} title={type === "ai_drill" ? "AI practice: not official difficulty" : undefined}>
      {SOURCE_LABELS[type]}
    </span>
  );
}

export function AccBar({ value }: { value: number }) {
  return (
    <div className="accbar" aria-label={`Accuracy ${pct(value)}`}>
      <div className="track">
        <div className="fill" style={{ width: `${Math.max(0, Math.min(1, value)) * 100}%` }} />
      </div>
      <span className="val">{pct(value)}</span>
    </div>
  );
}

export function todayLocal(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
