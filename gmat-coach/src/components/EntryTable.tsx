import { useMemo, useState } from "react";
import { formatTime, overall } from "../../shared/insights";
import type { Entry, Settings } from "../../shared/types";
import { CAUSE_LABELS, ERROR_CAUSES, SECTIONS, SOURCE_LABELS, SOURCE_TYPES } from "../../shared/types";
import { api } from "../api";
import { useToast } from "../toast";
import { pct, SourceBadge } from "./ui";

interface Filters {
  q: string;
  section: string;
  sourceType: string;
  result: string;
  cause: string;
  from: string;
  to: string;
}
const EMPTY: Filters = { q: "", section: "", sourceType: "", result: "", cause: "", from: "", to: "" };
const PAGE = 100;

export function EntryTable(props: {
  entries: Entry[];
  settings: Settings;
  editingId: number | null;
  onEdit: (e: Entry) => void;
  onChanged: () => Promise<void>;
  onExplain: (e: Entry) => void;
}) {
  const { entries, settings } = props;
  const toast = useToast();
  const [f, setF] = useState<Filters>(EMPTY);
  const [limit, setLimit] = useState(PAGE);
  const [expanded, setExpanded] = useState<number | null>(null);

  const filtered = useMemo(() => {
    const q = f.q.trim().toLowerCase();
    return entries.filter((e) => {
      if (f.section && e.section !== f.section) return false;
      if (f.sourceType && e.sourceType !== f.sourceType) return false;
      if (f.result === "correct" && !e.correct) return false;
      if (f.result === "incorrect" && e.correct) return false;
      if (f.cause && e.errorCause !== f.cause) return false;
      if (f.from && e.date < f.from) return false;
      if (f.to && e.date > f.to) return false;
      if (q) {
        const hay = `${e.topic} ${e.questionType} ${e.sourceName} ${e.sourceRef} ${e.questionNumber} ${e.notes}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [entries, f]);

  const summary = useMemo(() => overall(filtered, settings), [filtered, settings]);
  const set = (k: keyof Filters, v: string) => {
    setF((p) => ({ ...p, [k]: v }));
    setLimit(PAGE);
  };
  const active = JSON.stringify(f) !== JSON.stringify(EMPTY);

  async function remove(e: Entry) {
    if (!window.confirm(`Delete this entry (${e.date}, ${e.topic})?`)) return;
    try {
      await api.deleteEntry(e.id);
      toast("Entry deleted");
      await props.onChanged();
    } catch (err) {
      toast((err as Error).message, true);
    }
  }

  return (
    <div className="card">
      <div className="row between" style={{ marginBottom: "0.6rem" }}>
        <h2 style={{ margin: 0 }}>Your log</h2>
        <div className="row">
          <small>
            {filtered.length} of {entries.length} questions
            {filtered.length > 0 && ` · ${pct(summary.accuracy)} weighted accuracy · avg ${formatTime(summary.avgTimeSec)}`}
          </small>
          <button className="btn small" type="button" onClick={() => (window.location.href = "/api/export/csv")}>
            Export CSV
          </button>
        </div>
      </div>

      <div className="filters" style={{ marginBottom: "0.7rem" }}>
        <label className="field">
          <span>Search topic, source, notes</span>
          <input value={f.q} onChange={(e) => set("q", e.target.value)} placeholder="e.g. ratios" />
        </label>
        <label className="field">
          <span>Section</span>
          <select value={f.section} onChange={(e) => set("section", e.target.value)}>
            <option value="">All</option>
            {SECTIONS.map((s) => (
              <option key={s} value={s}>
                {settings.sections[s].label}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Source type</span>
          <select value={f.sourceType} onChange={(e) => set("sourceType", e.target.value)}>
            <option value="">All</option>
            {SOURCE_TYPES.map((s) => (
              <option key={s} value={s}>
                {SOURCE_LABELS[s]}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Result</span>
          <select value={f.result} onChange={(e) => set("result", e.target.value)}>
            <option value="">All</option>
            <option value="correct">Correct</option>
            <option value="incorrect">Incorrect</option>
          </select>
        </label>
        <label className="field">
          <span>Error cause</span>
          <select value={f.cause} onChange={(e) => set("cause", e.target.value)}>
            <option value="">All</option>
            {ERROR_CAUSES.map((c) => (
              <option key={c} value={c}>
                {CAUSE_LABELS[c]}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>From</span>
          <input type="date" value={f.from} onChange={(e) => set("from", e.target.value)} />
        </label>
        <label className="field">
          <span>To</span>
          <input type="date" value={f.to} onChange={(e) => set("to", e.target.value)} />
        </label>
      </div>
      {active && (
        <p>
          <button className="link" onClick={() => setF(EMPTY)}>
            Clear filters
          </button>
        </p>
      )}

      {filtered.length === 0 ? (
        <div className="empty">{entries.length === 0 ? "No questions logged yet. Use the form above." : "Nothing matches these filters."}</div>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Source</th>
                <th>Section · type</th>
                <th>Topic</th>
                <th>Diff.</th>
                <th className="num">Time</th>
                <th>Result</th>
                <th>Cause</th>
                <th>Notes</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {filtered.slice(0, limit).map((e) => {
                const target = settings.sections[e.section].targetSec;
                return (
                  <tr key={e.id} className={props.editingId === e.id ? "editing" : undefined}>
                    <td style={{ whiteSpace: "nowrap" }}>{e.date}</td>
                    <td>
                      <SourceBadge type={e.sourceType} />{" "}
                      <span>{e.sourceName}</span>
                      {(e.sourceRef || e.questionNumber) && (
                        <div className="muted" style={{ fontSize: "0.8rem" }}>
                          {[e.sourceRef, e.questionNumber && `#${e.questionNumber}`].filter(Boolean).join(" · ")}
                        </div>
                      )}
                    </td>
                    <td>
                      {settings.sections[e.section].label}
                      <div className="muted" style={{ fontSize: "0.8rem" }}>
                        {e.questionType}
                      </div>
                    </td>
                    <td>{e.topic}</td>
                    <td>{e.difficulty ?? ""}</td>
                    <td className={`num${e.timeSec > target ? " over" : ""}`} title={`Target ${formatTime(target)}`}>
                      {formatTime(e.timeSec)}
                    </td>
                    <td>{e.correct ? <span className="badge ok">Correct</span> : <span className="badge miss">Missed</span>}</td>
                    <td>{e.errorCause ? CAUSE_LABELS[e.errorCause] : ""}</td>
                    <td className="notes" onClick={() => setExpanded(expanded === e.id ? null : e.id)} title={e.notes ? "Click to expand" : undefined}>
                      <div className={expanded === e.id ? undefined : "clip"} style={{ whiteSpace: "pre-wrap" }}>
                        {e.notes}
                      </div>
                    </td>
                    <td style={{ whiteSpace: "nowrap" }}>
                      {(!e.correct || e.errorCause) && (
                        <>
                          <button className="btn small" onClick={() => props.onExplain(e)} title="Type your reasoning and find where it went wrong">
                            Explain
                          </button>{" "}
                        </>
                      )}
                      <button className="btn small" onClick={() => props.onEdit(e)}>
                        Edit
                      </button>{" "}
                      <button className="btn small danger" onClick={() => remove(e)} aria-label={`Delete entry ${e.id}`}>
                        Delete
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {filtered.length > limit && (
            <p style={{ textAlign: "center", marginTop: "0.6rem" }}>
              <button className="btn" onClick={() => setLimit((l) => l + PAGE)}>
                Show more ({filtered.length - limit} left)
              </button>
            </p>
          )}
        </div>
      )}
    </div>
  );
}
