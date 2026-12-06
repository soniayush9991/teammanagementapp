// Explain-it-back tutor: pick a miss, type how you reasoned, and Claude finds the step that went wrong.
// Claude never sees the question. It works from your notes and your reasoning only.

import { useEffect, useMemo, useState } from "react";
import { formatTime } from "../../shared/insights";
import type { Entry, EntryInput, TutorSession } from "../../shared/types";
import { CAUSE_LABELS } from "../../shared/types";
import { api } from "../api";
import type { AppData } from "../App";
import { SourceBadge } from "../components/ui";
import { useToast } from "../toast";

const needsReview = (e: Entry) => !e.correct || e.errorCause !== null;

export function TutorPage({ entries, settings, health, reload, param, go }: AppData) {
  const toast = useToast();
  const [sessions, setSessions] = useState<TutorSession[] | null>(null);
  const [onlyNew, setOnlyNew] = useState(false);
  const [reasoning, setReasoning] = useState("");
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ system: string; user: string } | null>(null);

  const selectedId = Number(param) || null;
  const entry = entries.find((e) => e.id === selectedId) ?? null;

  useEffect(() => {
    api.tutorSessions().then(setSessions, (e: Error) => setError(e.message));
  }, []);

  // Reset the draft when you pick a different question.
  useEffect(() => {
    setReasoning("");
    setError(null);
    setPreview(null);
  }, [selectedId]);

  const byEntry = useMemo(() => {
    const m = new Map<number, TutorSession[]>();
    for (const s of sessions ?? []) m.set(s.entryId, [...(m.get(s.entryId) ?? []), s]);
    return m;
  }, [sessions]);

  const candidates = useMemo(
    () => entries.filter(needsReview).filter((e) => !onlyNew || !byEntry.has(e.id)),
    [entries, onlyNew, byEntry],
  );

  const history = entry ? (byEntry.get(entry.id) ?? []) : []; // newest first
  const latest = history[0] ?? null;
  const awaitingFollowUp = latest?.result.status === "need_more" ? latest : null;

  async function run() {
    if (!entry) return;
    setRunning(true);
    setError(null);
    try {
      const s = await api.runTutor(entry.id, reasoning, awaitingFollowUp?.id ?? null);
      setSessions((prev) => [s, ...(prev ?? [])]);
      setReasoning("");
      setPreview(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setRunning(false);
    }
  }

  async function togglePreview() {
    if (preview) return setPreview(null);
    if (!entry) return;
    try {
      setPreview(await api.tutorPreview(entry.id, reasoning));
    } catch (e) {
      toast((e as Error).message, true);
    }
  }

  async function addToNotes(s: TutorSession) {
    if (!entry) return;
    const note = s.result.noteDraft.trim();
    if (!note) return;
    const input: EntryInput = {
      date: entry.date,
      sourceType: entry.sourceType,
      sourceName: entry.sourceName,
      sourceRef: entry.sourceRef,
      questionNumber: entry.questionNumber,
      section: entry.section,
      questionType: entry.questionType,
      topic: entry.topic,
      difficulty: entry.difficulty,
      timeSec: entry.timeSec,
      correct: entry.correct,
      errorCause: entry.errorCause,
      notes: [entry.notes.trim(), `[Tutor] ${note}`].filter(Boolean).join("\n"),
    };
    try {
      await api.updateEntry(entry.id, input);
      await reload();
      toast("Added to this entry's notes");
    } catch (e) {
      toast((e as Error).message, true);
    }
  }

  const tooLong = reasoning.length > 1500;
  const target = entry ? settings.sections[entry.section].targetSec : 0;

  return (
    <div className="stack">
      <div className="row between">
        <h1 style={{ margin: 0 }}>Explain-it-back tutor</h1>
      </div>
      <p className="muted" style={{ margin: 0, fontSize: "0.88rem" }}>
        Pick a question you missed, then type how you approached it, step by step, in your own words. Claude finds the step where it went wrong and
        names a faster method. <strong>It never sees the question</strong>, only your reasoning, your notes and the topic, so it can only be as
        accurate as your description. Check its fix against the official explanation.
      </p>

      {!health.aiConfigured && (
        <div className="banner warn">
          <strong>Claude isn't set up.</strong> Add your key to <code>gmat-coach/.env</code> as <code>ANTHROPIC_API_KEY=…</code>, then restart the app.
        </div>
      )}

      <div className="tutor-layout">
        <div className="card">
          <div className="row between" style={{ marginBottom: "0.5rem" }}>
            <h2 style={{ margin: 0 }}>Your misses</h2>
            <label className="row" style={{ fontSize: "0.82rem" }}>
              <input type="checkbox" checked={onlyNew} onChange={(e) => setOnlyNew(e.target.checked)} /> Not reviewed yet
            </label>
          </div>
          {candidates.length === 0 ? (
            <div className="empty">
              {entries.some(needsReview) ? "Everything is reviewed." : "No misses logged yet."}{" "}
              <button className="link" onClick={() => go("log")}>
                Go to the error log
              </button>
            </div>
          ) : (
            <div className="miss-list">
              {candidates.slice(0, 200).map((e) => {
                const n = byEntry.get(e.id)?.length ?? 0;
                return (
                  <button key={e.id} className="miss-item" aria-current={e.id === selectedId} onClick={() => go("tutor", String(e.id))}>
                    <div className="t">{e.topic}</div>
                    <div className="m">
                      {e.date} · {settings.sections[e.section].label} · {e.errorCause ? CAUSE_LABELS[e.errorCause] : "flagged"}
                      {e.sourceType === "ai_drill" ? " · AI drill" : ""}
                      {n > 0 ? ` · reviewed ${n}×` : ""}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="stack">
          {!entry && (
            <div className="card">
              <div className="empty">Pick a miss on the left, or click <strong>Explain</strong> on a row in the error log.</div>
            </div>
          )}

          {entry && (
            <>
              <div className="card">
                <div className="row between">
                  <h2 style={{ margin: 0 }}>{entry.topic}</h2>
                  <SourceBadge type={entry.sourceType} />
                </div>
                <p className="muted" style={{ margin: "0.3rem 0" }}>
                  {settings.sections[entry.section].label} · {entry.questionType} · {entry.date} ·{" "}
                  <span className={entry.timeSec > target ? "over" : undefined}>
                    {formatTime(entry.timeSec)} (target {formatTime(target)})
                  </span>{" "}
                  · {entry.correct ? "Correct" : "Missed"}
                  {entry.errorCause ? ` · your cause: ${CAUSE_LABELS[entry.errorCause]}` : ""}
                </p>
                {(entry.sourceName || entry.sourceRef || entry.questionNumber) && (
                  <p className="muted" style={{ margin: "0 0 0.3rem", fontSize: "0.84rem" }}>
                    Reference: {[entry.sourceName, entry.sourceRef, entry.questionNumber && `#${entry.questionNumber}`].filter(Boolean).join(" · ")}{" "}
                    <em>(not sent to Claude)</em>
                  </p>
                )}
                {entry.notes && (
                  <p style={{ margin: 0, whiteSpace: "pre-wrap" }}>
                    <strong>Your notes:</strong> {entry.notes}
                  </p>
                )}
                {entry.sourceType === "ai_drill" && (
                  <p>
                    <span className="badge ai_drill">AI practice: not official difficulty</span>
                  </p>
                )}
              </div>

              <div className="card">
                {awaitingFollowUp ? (
                  <div className="ask" style={{ marginBottom: "0.6rem", padding: "0.45rem 0.7rem", borderRadius: 8, background: "var(--accent-soft)" }}>
                    <strong>Claude needs more:</strong> {awaitingFollowUp.result.followUpQuestion}
                  </div>
                ) : null}
                <label className="field">
                  <span>
                    {awaitingFollowUp
                      ? "Answer that, and add anything else about how you solved it"
                      : "How did you approach it? Walk through your steps, in your own words"}
                  </span>
                  <textarea
                    rows={7}
                    value={reasoning}
                    onChange={(e) => setReasoning(e.target.value)}
                    placeholder={
                      "e.g. I read the ratio 3:2 as 3/2 of the total, so I took 3/2 × 60... Then I checked answer choice C and it looked close, so I picked it."
                    }
                  />
                  <small>
                    Describe the problem in your own words as much as you need to (what was asked, what you set up, what you did). Don't paste the question
                    from official or course material.
                    {tooLong && <strong style={{ color: "var(--warn)" }}> This is getting long. Summarise your steps rather than copying text.</strong>}
                  </small>
                </label>
                <div className="row" style={{ marginTop: "0.7rem" }}>
                  <button className="btn primary" onClick={run} disabled={running || !health.aiConfigured || reasoning.trim().length < 20}>
                    {running ? "Asking Claude… (can take a minute)" : awaitingFollowUp ? "Send answer" : "Find my mistake"}
                  </button>
                  <button className="link" onClick={togglePreview} disabled={!reasoning.trim()}>
                    {preview ? "Hide" : "See exactly what gets sent"}
                  </button>
                </div>
                {preview && <pre className="preview" style={{ marginTop: "0.6rem" }}>{preview.user}</pre>}
                {error && (
                  <div className="banner error" style={{ marginTop: "0.6rem" }}>
                    <strong>That didn't work.</strong> {error}
                  </div>
                )}
              </div>

              {history.map((s, i) => (
                <TutorResultCard key={s.id} session={s} latest={i === 0} onAddNote={() => addToNotes(s)} />
              ))}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function TutorResultCard({ session, latest, onAddNote }: { session: TutorSession; latest: boolean; onAddNote: () => void }) {
  const r = session.result;
  const [open, setOpen] = useState(latest);
  return (
    <div className="card tutor-result">
      <div className="row between">
        <h2 style={{ margin: 0 }}>{r.status === "found" ? "Where it went wrong" : "I need a bit more"}</h2>
        <div className="row">
          <small>
            {new Date(session.createdAt).toLocaleString()} · confidence {r.confidence}
          </small>
          {!latest && (
            <button className="btn small" onClick={() => setOpen(!open)}>
              {open ? "Hide" : "Show"}
            </button>
          )}
        </div>
      </div>
      {open && (
        <>
          <p style={{ marginTop: "0.5rem" }}>
            <strong>{r.summary}</strong>
          </p>
          <details style={{ marginBottom: "0.4rem" }}>
            <summary>What you wrote</summary>
            <p className="pre muted">{session.reasoning}</p>
          </details>
          {r.status === "need_more" ? (
            <div className="ask">{r.followUpQuestion}</div>
          ) : (
            <>
              <h3>The step that went wrong</h3>
              <div className="quote">{r.errorStep}</div>
              <h3>What went wrong</h3>
              <p>
                {r.whatWentWrong} <span className="badge">{r.errorType === "unclear" ? "cause unclear" : CAUSE_LABELS[r.errorType]}</span>
              </p>
              <h3>The correct method</h3>
              <p className="pre">{r.correctMethod}</p>
              <h3>A faster way</h3>
              <div className="good pre">{r.fasterMethod}</div>
              <h3>Remember this</h3>
              <p>
                <strong>{r.rememberThis}</strong>
              </p>
              <h3>Ask yourself next time</h3>
              <p>{r.selfCheck}</p>
              {r.noteDraft && (
                <>
                  <h3>Note for your error log</h3>
                  <p className="pre muted">{r.noteDraft}</p>
                  <button className="btn small" onClick={onAddNote}>
                    Add to this entry's notes
                  </button>
                </>
              )}
              <p className="muted" style={{ fontSize: "0.8rem", marginTop: "0.8rem" }}>
                Claude didn't see the question. Check this against the official explanation before you rely on it.
              </p>
            </>
          )}
        </>
      )}
    </div>
  );
}
