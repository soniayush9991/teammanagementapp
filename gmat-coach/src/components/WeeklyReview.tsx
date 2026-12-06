import { useEffect, useState } from "react";
import type { Review } from "../../shared/types";
import { api, type Health } from "../api";
import { useToast } from "../toast";

export function WeeklyReview({ health }: { health: Health }) {
  const toast = useToast();
  const [reviews, setReviews] = useState<Review[] | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [shown, setShown] = useState(0);

  useEffect(() => {
    api.reviews().then(setReviews, (e: Error) => setError(e.message));
  }, []);

  async function run() {
    setRunning(true);
    setError(null);
    try {
      const r = await api.runReview();
      setReviews((prev) => [r, ...(prev ?? [])]);
      setShown(0);
      toast("Weekly review ready");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setRunning(false);
    }
  }

  async function togglePreview() {
    if (preview) return setPreview(null);
    try {
      setPreview(JSON.stringify(await api.reviewPreview(), null, 2));
    } catch (e) {
      toast((e as Error).message, true);
    }
  }

  const current = reviews?.[shown];

  return (
    <div className="card">
      <div className="row between" style={{ marginBottom: "0.5rem" }}>
        <h2 style={{ margin: 0 }}>Weekly review</h2>
        <button className="btn primary" onClick={run} disabled={running || !health.aiConfigured}>
          {running ? "Asking Claude… (up to a minute)" : "Run weekly review"}
        </button>
      </div>
      <p className="muted" style={{ fontSize: "0.88rem" }}>
        Sends a numbers-only summary of the last 4 weeks to Claude ({health.model}), with no notes and no question references, and gets back your 3
        biggest leaks with what to practise from official and course material.{" "}
        <button className="link" onClick={togglePreview}>
          {preview ? "Hide" : "See exactly what gets sent"}
        </button>
      </p>
      {preview && <pre className="preview">{preview}</pre>}
      {!health.aiConfigured && (
        <div className="banner warn" style={{ marginBottom: "0.6rem" }}>
          <strong>Claude isn't set up.</strong> Add your key to <code>gmat-coach/.env</code> as <code>ANTHROPIC_API_KEY=…</code>, then restart the app.
        </div>
      )}
      {error && (
        <div className="banner error" style={{ marginBottom: "0.6rem" }}>
          <strong>Review failed.</strong> {error}
        </div>
      )}

      {current ? (
        <div className="stack" style={{ gap: "0.7rem" }}>
          <div className="row between">
            <strong>{current.result.headline}</strong>
            <small>{new Date(current.createdAt).toLocaleString()}</small>
          </div>
          {current.result.leaks.map((l, i) => (
            <div className="review-leak" key={i}>
              <div style={{ fontWeight: 600 }}>
                {i + 1}. {l.title}
              </div>
              <div className="muted" style={{ fontSize: "0.86rem" }}>
                {l.evidence}
              </div>
              <p style={{ marginTop: "0.35rem" }}>
                <em>Why:</em> {l.diagnosis}
              </p>
              <div style={{ fontSize: "0.9rem" }}>
                <strong>Do this week</strong>
                <ul>
                  {l.actions.map((a, j) => (
                    <li key={j}>{a}</li>
                  ))}
                </ul>
                <strong>Practise from</strong>
                <ul>
                  {l.practiceFrom.map((a, j) => (
                    <li key={j}>{a}</li>
                  ))}
                </ul>
              </div>
            </div>
          ))}
          {current.result.caution && <div className="banner info">{current.result.caution}</div>}
          {reviews && reviews.length > 1 && (
            <div className="row">
              <small>Past reviews:</small>
              <select value={shown} onChange={(e) => setShown(Number(e.target.value))} style={{ width: "auto" }}>
                {reviews.map((r, i) => (
                  <option key={r.id} value={i}>
                    {new Date(r.createdAt).toLocaleDateString()}
                    {i === 0 ? " (latest)" : ""}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      ) : (
        reviews && <div className="empty">No reviews yet. Run one once you've logged a week of practice.</div>
      )}
    </div>
  );
}
