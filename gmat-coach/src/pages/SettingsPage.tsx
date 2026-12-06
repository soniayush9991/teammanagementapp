import { useEffect, useRef, useState } from "react";
import { DEFAULT_SETTINGS } from "../../shared/defaults";
import { formatTime, parseTime } from "../../shared/insights";
import type { BackupFile, Section, Settings } from "../../shared/types";
import { SECTIONS } from "../../shared/types";
import { api } from "../api";
import type { AppData } from "../App";
import { useToast } from "../toast";

// Section settings are edited as text, then converted on save.
interface SectionDraft {
  label: string;
  questions: string;
  minutes: string;
  target: string;
  questionTypes: string;
  topics: string;
  calculator: boolean;
}

function toDraft(s: Settings): Record<Section, SectionDraft> {
  const out = {} as Record<Section, SectionDraft>;
  for (const k of SECTIONS) {
    const c = s.sections[k];
    out[k] = {
      label: c.label,
      questions: String(c.questions),
      minutes: String(c.minutes),
      target: formatTime(c.targetSec),
      questionTypes: c.questionTypes.join("\n"),
      topics: c.topics.join("\n"),
      calculator: c.calculator,
    };
  }
  return out;
}

const lines = (s: string) =>
  s
    .split("\n")
    .map((x) => x.trim())
    .filter(Boolean);

export function SettingsPage({ settings, entries, mocks, reload }: AppData) {
  const toast = useToast();
  const [s, setS] = useState<Settings>(settings);
  const [sections, setSections] = useState(() => toDraft(settings));
  const [saving, setSaving] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setS(settings);
    setSections(toDraft(settings));
  }, [settings]);

  const setSec = (k: Section, field: keyof SectionDraft, v: string | boolean) =>
    setSections((p) => ({ ...p, [k]: { ...p[k], [field]: v } }));

  async function save() {
    const built: Settings = { ...s, sections: { ...s.sections } };
    for (const k of SECTIONS) {
      const d = sections[k];
      const target = parseTime(d.target);
      if (target == null) return toast(`${d.label}: pacing target should look like 2:08`, true);
      built.sections[k] = {
        label: d.label.trim(),
        questions: Number(d.questions),
        minutes: Number(d.minutes),
        targetSec: target,
        questionTypes: lines(d.questionTypes),
        topics: lines(d.topics),
        calculator: d.calculator,
      };
    }
    setSaving(true);
    try {
      await api.saveSettings(built);
      await reload();
      toast("Settings saved");
    } catch (err) {
      toast((err as Error).message, true);
    } finally {
      setSaving(false);
    }
  }

  function resetStructure() {
    if (!window.confirm("Reset exam structure, targets and topic lists to GMAT Focus defaults? (Your log is not touched.)")) return;
    setSections(toDraft(DEFAULT_SETTINGS));
    setS((p) => ({ ...p, totalScore: DEFAULT_SETTINGS.totalScore, sectionScore: DEFAULT_SETTINGS.sectionScore }));
    toast("Defaults loaded. Click Save to keep them.");
  }

  async function importFile(file: File) {
    let parsed: BackupFile;
    try {
      parsed = JSON.parse(await file.text());
    } catch {
      return toast("That file isn't valid JSON.", true);
    }
    const n = Array.isArray(parsed.entries) ? parsed.entries.length : "?";
    if (
      !window.confirm(
        `Restore this backup (${n} questions)? This REPLACES everything currently in the app (${entries.length} questions, ${mocks.length} mocks). A safety copy of your current data is saved first.`,
      )
    )
      return;
    try {
      const r = await api.importBackup(parsed);
      await reload();
      toast(`Restored ${r.entries} questions and ${r.mocks} mocks.${r.safetyCopy ? ` Previous data saved to data/backups/${r.safetyCopy}` : ""}`);
    } catch (err) {
      toast((err as Error).message, true);
    }
  }

  const numIn = (value: number, onChange: (n: number) => void, props: { min?: number; max?: number; step?: number } = {}) => (
    <input type="number" value={Number.isFinite(value) ? value : ""} onChange={(e) => onChange(Number(e.target.value))} {...props} />
  );

  return (
    <div className="stack">
      <div className="row between">
        <h1 style={{ margin: 0 }}>Settings</h1>
        <button className="btn primary" onClick={save} disabled={saving}>
          {saving ? "Saving…" : "Save settings"}
        </button>
      </div>

      <div className="card">
        <h2>You</h2>
        <div className="grid cols-4">
          <label className="field">
            <span>Test date</span>
            <input type="date" value={s.testDate} onChange={(e) => setS({ ...s, testDate: e.target.value })} />
          </label>
          <label className="field">
            <span>Study hours per week</span>
            {numIn(s.hoursPerWeek, (n) => setS({ ...s, hoursPerWeek: n }), { min: 0, max: 100 })}
          </label>
          <label className="field">
            <span>Theme</span>
            <select value={s.theme} onChange={(e) => setS({ ...s, theme: e.target.value as Settings["theme"] })}>
              <option value="system">Match my computer</option>
              <option value="light">Light</option>
              <option value="dark">Dark</option>
            </select>
          </label>
        </div>
      </div>

      <div className="card">
        <h2>How AI practice is treated</h2>
        <div className="grid cols-3">
          <label className="field">
            <span>AI-drill weight in insights (official/course = 1)</span>
            {numIn(s.aiWeight, (n) => setS({ ...s, aiWeight: n }), { min: 0, max: 1, step: 0.1 })}
          </label>
          <label className="field">
            <span>Nudge when AI share (7 days) is above, %</span>
            {numIn(Math.round(s.aiNudgeThreshold * 100), (n) => setS({ ...s, aiNudgeThreshold: n / 100 }), { min: 0, max: 100, step: 5 })}
          </label>
          <label className="field">
            <span>Leak ranking: points per question's worth of extra time</span>
            {numIn(s.timePenaltyWeight, (n) => setS({ ...s, timePenaltyWeight: n }), { min: 0, max: 5, step: 0.1 })}
          </label>
        </div>
      </div>

      <div className="card">
        <div className="row between">
          <h2>Exam structure (GMAT Focus defaults)</h2>
          <button className="btn small" onClick={resetStructure}>
            Reset to defaults
          </button>
        </div>
        <p className="muted" style={{ fontSize: "0.86rem" }}>
          Change these if the official format changes. One question type or topic per line. Topics are suggestions in the entry form; you can
          always type a new one.
        </p>
        <div className="grid cols-3">
          {SECTIONS.map((k) => {
            const d = sections[k];
            return (
              <div key={k} className="stack" style={{ gap: "0.5rem" }}>
                <label className="field">
                  <span>Section name</span>
                  <input value={d.label} onChange={(e) => setSec(k, "label", e.target.value)} />
                </label>
                <div className="row" style={{ flexWrap: "nowrap" }}>
                  <label className="field">
                    <span>Questions</span>
                    <input type="number" value={d.questions} onChange={(e) => setSec(k, "questions", e.target.value)} />
                  </label>
                  <label className="field">
                    <span>Minutes</span>
                    <input type="number" value={d.minutes} onChange={(e) => setSec(k, "minutes", e.target.value)} />
                  </label>
                  <label className="field">
                    <span>Target / q</span>
                    <input value={d.target} onChange={(e) => setSec(k, "target", e.target.value)} />
                  </label>
                </div>
                <small>
                  Full section pace: {formatTime((Number(d.minutes) * 60) / Math.max(1, Number(d.questions)))} per question
                </small>
                <label className="row" style={{ fontSize: "0.86rem" }}>
                  <input type="checkbox" checked={d.calculator} onChange={(e) => setSec(k, "calculator", e.target.checked)} /> On-screen calculator
                </label>
                <label className="field">
                  <span>Question types</span>
                  <textarea rows={4} value={d.questionTypes} onChange={(e) => setSec(k, "questionTypes", e.target.value)} />
                </label>
                <label className="field">
                  <span>Topic suggestions</span>
                  <textarea rows={8} value={d.topics} onChange={(e) => setSec(k, "topics", e.target.value)} />
                </label>
              </div>
            );
          })}
        </div>
        <div className="grid cols-4" style={{ marginTop: "0.8rem" }}>
          <label className="field">
            <span>Total score min</span>
            {numIn(s.totalScore.min, (n) => setS({ ...s, totalScore: { ...s.totalScore, min: n } }))}
          </label>
          <label className="field">
            <span>Total score max</span>
            {numIn(s.totalScore.max, (n) => setS({ ...s, totalScore: { ...s.totalScore, max: n } }))}
          </label>
          <label className="field">
            <span>Section score min</span>
            {numIn(s.sectionScore.min, (n) => setS({ ...s, sectionScore: { ...s.sectionScore, min: n } }))}
          </label>
          <label className="field">
            <span>Section score max</span>
            {numIn(s.sectionScore.max, (n) => setS({ ...s, sectionScore: { ...s.sectionScore, max: n } }))}
          </label>
        </div>
      </div>

      <div className="card">
        <h2>Backup and export</h2>
        <p className="muted" style={{ fontSize: "0.88rem" }}>
          Your data lives in <code>gmat-coach/data/gmat.db</code> on this laptop. Download a backup every week or so and keep it somewhere safe (cloud
          drive, USB stick).
        </p>
        <div className="row">
          <button className="btn primary" onClick={() => (window.location.href = "/api/export")}>
            Download full backup (JSON)
          </button>
          <button className="btn" onClick={() => (window.location.href = "/api/export/csv")}>
            Export error log (CSV)
          </button>
          <button className="btn" onClick={() => fileRef.current?.click()}>
            Restore from backup…
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            hidden
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) void importFile(file);
            }}
          />
        </div>
      </div>
    </div>
  );
}
