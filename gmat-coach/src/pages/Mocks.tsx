import { useState, type FormEvent } from "react";
import { scoreEstimate } from "../../shared/insights";
import type { Mock, MockInput, MockKind } from "../../shared/types";
import { api } from "../api";
import type { AppData } from "../App";
import { todayLocal } from "../components/ui";
import { useToast } from "../toast";

interface F {
  date: string;
  kind: MockKind;
  sourceName: string;
  total: string;
  quant: string;
  verbal: string;
  di: string;
  notes: string;
}
const blank = (): F => ({ date: todayLocal(), kind: "official", sourceName: "", total: "", quant: "", verbal: "", di: "", notes: "" });

export function MocksPage({ mocks, settings, reload }: AppData) {
  const toast = useToast();
  const [f, setF] = useState<F>(blank);
  const [editing, setEditing] = useState<Mock | null>(null);
  const [saving, setSaving] = useState(false);
  const est = scoreEstimate(mocks);
  const set = (k: keyof F, v: string) => setF((p) => ({ ...p, [k]: v }));
  const num = (s: string) => (s.trim() === "" ? null : Number(s));

  async function submit(ev: FormEvent) {
    ev.preventDefault();
    const input: MockInput = {
      date: f.date,
      kind: f.kind,
      sourceName: f.sourceName.trim(),
      total: Number(f.total),
      quant: num(f.quant),
      verbal: num(f.verbal),
      di: num(f.di),
      notes: f.notes.trim(),
    };
    setSaving(true);
    try {
      if (editing) await api.updateMock(editing.id, input);
      else await api.createMock(input);
      toast(editing ? "Mock updated" : "Mock saved");
      setF(blank());
      setEditing(null);
      await reload();
    } catch (err) {
      toast((err as Error).message, true);
    } finally {
      setSaving(false);
    }
  }

  function edit(m: Mock) {
    setEditing(m);
    setF({
      date: m.date,
      kind: m.kind,
      sourceName: m.sourceName,
      total: String(m.total),
      quant: m.quant?.toString() ?? "",
      verbal: m.verbal?.toString() ?? "",
      di: m.di?.toString() ?? "",
      notes: m.notes,
    });
  }

  async function remove(m: Mock) {
    if (!window.confirm(`Delete ${m.sourceName} (${m.date})?`)) return;
    try {
      await api.deleteMock(m.id);
      await reload();
    } catch (err) {
      toast((err as Error).message, true);
    }
  }

  const { min: tMin, max: tMax } = settings.totalScore;
  const { min: sMin, max: sMax } = settings.sectionScore;

  return (
    <div className="stack">
      <h1>Mock exams</h1>
      <div className="banner info">
        Only <strong>official</strong> mocks (GMAT Official Practice Exams) set your score estimate. Course mocks are kept for reference. Practice
        questions and AI drills never change the estimate.
        {est.estimate != null && (
          <>
            {" "}
            Current estimate: <strong>{est.estimate}</strong> (average of last {est.basedOn} official).
          </>
        )}
      </div>

      <form className="card" onSubmit={submit}>
        <h2>{editing ? "Edit mock" : "Add a mock"}</h2>
        <div className="entry-form">
          <label className="field">
            <span className="req">Date</span>
            <input type="date" value={f.date} onChange={(e) => set("date", e.target.value)} required />
          </label>
          <label className="field">
            <span className="req">Kind</span>
            <select value={f.kind} onChange={(e) => set("kind", e.target.value)}>
              <option value="official">Official practice exam</option>
              <option value="course">Course mock</option>
            </select>
          </label>
          <label className="field span-2">
            <span className="req">Name</span>
            <input value={f.sourceName} onChange={(e) => set("sourceName", e.target.value)} placeholder="e.g. Official Practice Exam 1" required />
          </label>
          <label className="field">
            <span className="req">
              Total ({tMin}–{tMax})
            </span>
            <input type="number" min={tMin} max={tMax} step={10} value={f.total} onChange={(e) => set("total", e.target.value)} required />
          </label>
          <span />
          {(["quant", "verbal", "di"] as const).map((s) => (
            <label className="field" key={s}>
              <span>
                {settings.sections[s].label} ({sMin}–{sMax})
              </span>
              <input type="number" min={sMin} max={sMax} value={f[s]} onChange={(e) => set(s, e.target.value)} />
            </label>
          ))}
          <label className="field span-3">
            <span>Notes (timing, how you felt, what went wrong)</span>
            <input value={f.notes} onChange={(e) => set("notes", e.target.value)} />
          </label>
        </div>
        <div className="row" style={{ marginTop: "0.8rem" }}>
          <button className="btn primary" type="submit" disabled={saving}>
            {editing ? "Save changes" : "Add mock"}
          </button>
          {editing && (
            <button
              className="btn"
              type="button"
              onClick={() => {
                setEditing(null);
                setF(blank());
              }}
            >
              Cancel
            </button>
          )}
        </div>
      </form>

      <div className="card">
        <h2>History</h2>
        {mocks.length === 0 ? (
          <div className="empty">No mocks yet.</div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Name</th>
                  <th>Kind</th>
                  <th className="num">Total</th>
                  {(["quant", "verbal", "di"] as const).map((s) => (
                    <th key={s} className="num">
                      {settings.sections[s].label}
                    </th>
                  ))}
                  <th>Notes</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {mocks.map((m) => (
                  <tr key={m.id}>
                    <td>{m.date}</td>
                    <td>{m.sourceName}</td>
                    <td>
                      <span className={`badge ${m.kind}`}>{m.kind === "official" ? "Official" : "Course"}</span>
                    </td>
                    <td className="num">
                      <strong>{m.total}</strong>
                    </td>
                    <td className="num">{m.quant ?? "–"}</td>
                    <td className="num">{m.verbal ?? "–"}</td>
                    <td className="num">{m.di ?? "–"}</td>
                    <td className="notes">{m.notes}</td>
                    <td style={{ whiteSpace: "nowrap" }}>
                      <button className="btn small" onClick={() => edit(m)}>
                        Edit
                      </button>{" "}
                      <button className="btn small danger" onClick={() => remove(m)}>
                        Delete
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
