// Weekly accuracy by section: a small SVG line chart with a hover crosshair,
// a legend, direct labels, and a table view.

import { useEffect, useRef, useState, type MouseEvent } from "react";
import type { WeekPoint } from "../../shared/insights";
import type { Section, Settings } from "../../shared/types";
import { SECTIONS } from "../../shared/types";
import { pct } from "./ui";

const H = 240;
const M = { top: 12, right: 92, bottom: 28, left: 40 };
const COLORS: Record<Section, string> = { quant: "var(--series-1)", verbal: "var(--series-2)", di: "var(--series-3)" };

function shortDate(d: string): string {
  const [, m, day] = d.split("-");
  return `${Number(day)} ${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][Number(m) - 1]}`;
}

export function TrendChart({ weeks, settings }: { weeks: WeekPoint[]; settings: Settings }) {
  const [hover, setHover] = useState<number | null>(null);
  const [asTable, setAsTable] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  // Draw at the real pixel width so text stays 11px at any window size.
  const [W, setW] = useState(720);
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(320, Math.round(e!.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, [asTable, weeks.length > 0]);

  if (weeks.length === 0) return <div className="empty">No data yet.</div>;

  const pw = W - M.left - M.right;
  const ph = H - M.top - M.bottom;
  const x = (i: number) => M.left + (weeks.length === 1 ? pw / 2 : (i / (weeks.length - 1)) * pw);
  const y = (acc: number) => M.top + (1 - acc) * ph;
  const labelEvery = Math.max(1, Math.ceil(weeks.length / 8));

  // Line paths, broken where a week has no questions for that section.
  const paths = SECTIONS.map((s) => {
    let d = "";
    let pen = false;
    weeks.forEach((w, i) => {
      const a = w.bySection[s].accuracy;
      if (a == null) {
        pen = false;
        return;
      }
      d += `${pen ? "L" : "M"}${x(i).toFixed(1)},${y(a).toFixed(1)}`;
      pen = true;
    });
    return { s, d };
  });

  // Direct labels at each series' last point, nudged apart so they don't collide.
  const labels = SECTIONS.map((s) => {
    for (let i = weeks.length - 1; i >= 0; i--) {
      const a = weeks[i]!.bySection[s].accuracy;
      if (a != null) return { s, i, y: y(a), a };
    }
    return null;
  })
    .filter((l): l is NonNullable<typeof l> => l !== null)
    .sort((a, b) => a.y - b.y);
  for (let k = 1; k < labels.length; k++) {
    if (labels[k]!.y - labels[k - 1]!.y < 13) labels[k]!.y = labels[k - 1]!.y + 13;
  }

  function onMove(ev: MouseEvent<SVGRectElement>) {
    const rect = (ev.currentTarget.ownerSVGElement as SVGSVGElement).getBoundingClientRect();
    const px = ((ev.clientX - rect.left) / rect.width) * W;
    let best = 0;
    for (let i = 1; i < weeks.length; i++) if (Math.abs(x(i) - px) < Math.abs(x(best) - px)) best = i;
    setHover(best);
  }

  const hw = hover != null ? weeks[hover] : null;

  return (
    <div>
      <div className="row between" style={{ marginBottom: "0.4rem" }}>
        <div className="legend">
          {SECTIONS.map((s) => (
            <span key={s}>
              <span className="sw" style={{ background: COLORS[s] }} />
              {settings.sections[s].label}
            </span>
          ))}
        </div>
        <div className="seg" role="group" aria-label="View">
          <button aria-pressed={!asTable} onClick={() => setAsTable(false)}>
            Chart
          </button>
          <button aria-pressed={asTable} onClick={() => setAsTable(true)}>
            Table
          </button>
        </div>
      </div>

      {asTable ? (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Week of</th>
                <th className="num">Questions</th>
                <th className="num">All</th>
                {SECTIONS.map((s) => (
                  <th key={s} className="num">
                    {settings.sections[s].label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {weeks.map((w) => (
                <tr key={w.weekStart}>
                  <td>{w.weekStart}</td>
                  <td className="num">{w.count}</td>
                  <td className="num">{w.count ? pct(w.accuracy) : "–"}</td>
                  {SECTIONS.map((s) => (
                    <td key={s} className="num">
                      {w.bySection[s].accuracy == null ? "–" : `${pct(w.bySection[s].accuracy!)} (${w.bySection[s].count})`}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div ref={wrapRef} style={{ position: "relative" }}>
          <svg className="chart" width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Weekly accuracy by section">
            <g className="grid">
              {[0, 0.25, 0.5, 0.75, 1].map((t) => (
                <g key={t}>
                  <line x1={M.left} x2={W - M.right} y1={y(t)} y2={y(t)} />
                  <text x={M.left - 6} y={y(t) + 4} textAnchor="end">
                    {Math.round(t * 100)}%
                  </text>
                </g>
              ))}
            </g>
            <line className="axis" x1={M.left} x2={W - M.right} y1={y(0)} y2={y(0)} />
            {weeks.map((w, i) =>
              i % labelEvery === 0 || i === weeks.length - 1 ? (
                <text key={w.weekStart} x={x(i)} y={H - 8} textAnchor="middle">
                  {shortDate(w.weekStart)}
                </text>
              ) : null,
            )}
            {hover != null && <line x1={x(hover)} x2={x(hover)} y1={M.top} y2={y(0)} stroke="var(--axis)" strokeWidth={1} />}
            {paths.map(({ s, d }) => (
              <path key={s} d={d} fill="none" stroke={COLORS[s]} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
            ))}
            {SECTIONS.map((s) =>
              weeks.map((w, i) => {
                const a = w.bySection[s].accuracy;
                if (a == null) return null;
                return (
                  <circle
                    key={`${s}-${i}`}
                    cx={x(i)}
                    cy={y(a)}
                    r={hover === i ? 5 : 4}
                    fill={COLORS[s]}
                    stroke="var(--surface)"
                    strokeWidth={2}
                  />
                );
              }),
            )}
            {labels.map((l) => (
              <text key={l.s} x={x(l.i) + 9} y={l.y + 4} style={{ fill: "var(--ink)" }}>
                {settings.sections[l.s].label} {pct(l.a)}
              </text>
            ))}
            <rect
              x={M.left - 10}
              y={M.top}
              width={pw + 20}
              height={ph}
              fill="transparent"
              onMouseMove={onMove}
              onMouseLeave={() => setHover(null)}
            />
          </svg>
          {hw && hover != null && (
            <div
              className="chart-tooltip"
              style={{
                left: `${(x(hover) / W) * 100}%`,
                top: 0,
                transform: x(hover) > W / 2 ? "translateX(calc(-100% - 10px))" : "translateX(10px)",
              }}
            >
              <div style={{ fontWeight: 600, marginBottom: 2 }}>Week of {shortDate(hw.weekStart)}</div>
              {hw.count === 0 && <div className="muted">No questions logged</div>}
              {SECTIONS.map((s) =>
                hw.bySection[s].count ? (
                  <div key={s}>
                    <span className="sw" style={{ display: "inline-block", width: 8, height: 8, borderRadius: 2, background: COLORS[s], marginRight: 6 }} />
                    {settings.sections[s].label}: {pct(hw.bySection[s].accuracy!)} <span className="muted">({hw.bySection[s].count} q)</span>
                  </div>
                ) : null,
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
