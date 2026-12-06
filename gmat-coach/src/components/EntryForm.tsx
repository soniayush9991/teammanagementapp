// Fast, keyboard-friendly entry form.
// Tab moves between fields, typing a letter picks an option in a dropdown,
// Enter saves (Ctrl/Cmd+Enter from the notes box). After saving, the "sticky"
// fields (date, source, chapter, section, type) stay filled and the question
// number goes up by one, so the next question takes a few seconds.

import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { formatTime, parseTime } from "../../shared/insights";
import type { Entry, EntryInput, Section, Settings, SourceType } from "../../shared/types";
import { CAUSE_LABELS, DIFFICULTIES, ERROR_CAUSES, SECTIONS, SOURCE_TYPES } from "../../shared/types";
import { api } from "../api";
import { useToast } from "../toast";
import { todayLocal } from "./ui";

interface FormState {
  date: string;
  sourceType: SourceType;
  sourceName: string;
  sourceRef: string;
  questionNumber: string;
  section: Section;
  questionType: string;
  topic: string;
  difficulty: string;
  time: string;
  result: "" | "correct" | "incorrect";
  errorCause: string;
  notes: string;
}

const SOURCE_TYPE_TEXT: Record<SourceType, string> = {
  official: "Official",
  course: "Course",
  ai_drill: "AI drill",
};

const DEFAULT_SOURCES = [
  "GMAT Official Guide",
  "Official Guide Quant Review",
  "Official Guide Verbal Review",
  "Official Guide Data Insights Review",
  "Official Practice Exam",
];

function blank(settings: Settings): FormState {
  return {
    date: todayLocal(),
    sourceType: "official",
    sourceName: "",
    sourceRef: "",
    questionNumber: "",
    section: "quant",
    questionType: settings.sections.quant.questionTypes[0] ?? "",
    topic: "",
    difficulty: "",
    time: "",
    result: "",
    errorCause: "",
    notes: "",
  };
}

function fromEntry(e: Entry): FormState {
  return {
    date: e.date,
    sourceType: e.sourceType,
    sourceName: e.sourceName,
    sourceRef: e.sourceRef,
    questionNumber: e.questionNumber,
    section: e.section,
    questionType: e.questionType,
    topic: e.topic,
    difficulty: e.difficulty ?? "",
    time: formatTime(e.timeSec),
    result: e.correct ? "correct" : "incorrect",
    errorCause: e.errorCause ?? "",
    notes: e.notes,
  };
}

function nextQuestionNumber(q: string): string {
  const m = /^(.*?)(\d+)$/.exec(q.trim());
  return m ? `${m[1]}${Number(m[2]) + 1}` : "";
}

type Errors = Partial<Record<keyof FormState, string>>;

export function EntryForm(props: {
  settings: Settings;
  entries: Entry[];
  editing: Entry | null;
  onSaved: () => Promise<void>;
  onCancelEdit: () => void;
}) {
  const { settings, entries, editing } = props;
  const toast = useToast();
  const [f, setF] = useState<FormState>(() => blank(settings));
  const [errors, setErrors] = useState<Errors>({});
  const [saving, setSaving] = useState(false);
  const firstRef = useRef<HTMLInputElement>(null);
  const qnumRef = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (editing) {
      setF(fromEntry(editing));
      setErrors({});
      formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      window.setTimeout(() => firstRef.current?.focus(), 50);
    }
  }, [editing]);

  const sectionCfg = settings.sections[f.section];
  const sourceSuggestions = useMemo(() => {
    const seen = new Set<string>(DEFAULT_SOURCES);
    for (const e of entries) if (e.sourceName) seen.add(e.sourceName);
    return [...seen];
  }, [entries]);
  const topicSuggestions = useMemo(() => {
    const seen = new Set<string>(sectionCfg.topics);
    for (const e of entries) if (e.section === f.section && e.topic) seen.add(e.topic);
    return [...seen];
  }, [entries, sectionCfg, f.section]);
  const refSuggestions = useMemo(() => [...new Set(entries.map((e) => e.sourceRef).filter(Boolean))].slice(0, 50), [entries]);

  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => {
    setF((prev) => {
      const next = { ...prev, [k]: v };
      if (k === "section") {
        const types = settings.sections[v as Section].questionTypes;
        if (!types.includes(next.questionType)) next.questionType = types[0] ?? "";
      }
      return next;
    });
    if (errors[k]) setErrors((e) => ({ ...e, [k]: undefined }));
  };

  function validate(): { input: EntryInput | null; errs: Errors } {
    const errs: Errors = {};
    const timeSec = parseTime(f.time);
    if (!f.date) errs.date = "Required";
    if (f.sourceType !== "ai_drill" && !f.sourceName.trim()) errs.sourceName = "Which book / exam / course?";
    if (timeSec == null) errs.time = "e.g. 2:15 or 135";
    if (!f.result) errs.result = "Correct or incorrect?";
    if (f.result === "incorrect" && !f.errorCause) errs.errorCause = "Why did you miss it?";
    if (!f.topic.trim()) errs.topic = "e.g. ratios";
    if (Object.keys(errs).length) return { input: null, errs };
    return {
      errs,
      input: {
        date: f.date,
        sourceType: f.sourceType,
        sourceName: f.sourceName.trim(),
        sourceRef: f.sourceRef.trim(),
        questionNumber: f.questionNumber.trim(),
        section: f.section,
        questionType: f.questionType,
        topic: f.topic.trim(),
        difficulty: (f.difficulty || null) as EntryInput["difficulty"],
        timeSec: timeSec!,
        correct: f.result === "correct",
        errorCause: (f.errorCause || null) as EntryInput["errorCause"],
        notes: f.notes.trim(),
      },
    };
  }

  async function submit(ev?: FormEvent) {
    ev?.preventDefault();
    if (saving) return;
    const { input, errs } = validate();
    setErrors(errs);
    if (!input) {
      const firstBad = Object.keys(errs)[0];
      formRef.current?.querySelector<HTMLElement>(`[name="${firstBad}"]`)?.focus();
      return;
    }
    setSaving(true);
    try {
      if (editing) {
        await api.updateEntry(editing.id, input);
        toast("Entry updated");
        props.onCancelEdit();
        setF(blank(settings));
      } else {
        await api.createEntry(input);
        toast(`Saved: ${input.topic} (${input.correct ? "correct" : "missed"})`);
        // Keep the sticky fields; clear the per-question ones.
        setF((prev) => ({
          ...prev,
          questionNumber: nextQuestionNumber(prev.questionNumber),
          topic: "",
          difficulty: "",
          time: "",
          result: "",
          errorCause: "",
          notes: "",
        }));
        window.setTimeout(() => qnumRef.current?.focus(), 0);
      }
      await props.onSaved();
    } catch (err) {
      toast((err as Error).message, true);
    } finally {
      setSaving(false);
    }
  }

  function onNotesKey(ev: KeyboardEvent<HTMLTextAreaElement>) {
    if (ev.key === "Enter" && (ev.ctrlKey || ev.metaKey)) {
      ev.preventDefault();
      void submit();
    }
  }

  const err = (k: keyof FormState) => (errors[k] ? <span className="field-error">{errors[k]}</span> : null);
  const cls = (k: keyof FormState) => (errors[k] ? "invalid" : undefined);
  const timeSec = parseTime(f.time);
  const overTarget = timeSec != null && timeSec > sectionCfg.targetSec;
  const longNotes = f.notes.length > 1200;

  return (
    <form
      ref={formRef}
      className="card"
      onSubmit={submit}
      noValidate
      aria-label="Log a question"
      onKeyDown={(ev) => {
        // Enter on a dropdown saves too (browsers don't do this by default).
        if (ev.key === "Enter" && (ev.target as HTMLElement).tagName === "SELECT") {
          ev.preventDefault();
          void submit();
        }
      }}
    >
      <div className="row between" style={{ marginBottom: "0.75rem" }}>
        <h2 style={{ margin: 0 }}>{editing ? `Edit entry from ${editing.date}` : "Log a question"}</h2>
        <span className="kbd-hint">
          <kbd>Tab</kbd> next field · type a letter to pick an option · <kbd>Enter</kbd> save (<kbd>Ctrl</kbd>+<kbd>Enter</kbd> in notes)
        </span>
      </div>
      <div className="entry-form">
        <label className="field">
          <span className="req">Date</span>
          <input ref={firstRef} name="date" type="date" value={f.date} onChange={(e) => set("date", e.target.value)} className={cls("date")} />
          {err("date")}
        </label>
        <label className="field">
          <span className="req">Source type</span>
          <select name="sourceType" value={f.sourceType} onChange={(e) => set("sourceType", e.target.value as SourceType)}>
            {SOURCE_TYPES.map((s) => (
              <option key={s} value={s}>
                {SOURCE_TYPE_TEXT[s]}
              </option>
            ))}
          </select>
        </label>
        <label className="field span-2">
          <span className={f.sourceType !== "ai_drill" ? "req" : undefined}>Source</span>
          <input
            name="sourceName"
            list="source-list"
            placeholder="e.g. GMAT Official Guide"
            value={f.sourceName}
            onChange={(e) => set("sourceName", e.target.value)}
            className={cls("sourceName")}
          />
          <datalist id="source-list">
            {sourceSuggestions.map((s) => (
              <option key={s} value={s} />
            ))}
          </datalist>
          {err("sourceName")}
        </label>
        <label className="field">
          <span>Chapter / test</span>
          <input name="sourceRef" list="ref-list" placeholder="e.g. PS Ch 4 / Exam 2" value={f.sourceRef} onChange={(e) => set("sourceRef", e.target.value)} />
          <datalist id="ref-list">
            {refSuggestions.map((s) => (
              <option key={s} value={s} />
            ))}
          </datalist>
        </label>
        <label className="field">
          <span>Question #</span>
          <input ref={qnumRef} name="questionNumber" placeholder="e.g. 142" value={f.questionNumber} onChange={(e) => set("questionNumber", e.target.value)} />
        </label>

        <label className="field">
          <span className="req">Section</span>
          <select name="section" value={f.section} onChange={(e) => set("section", e.target.value as Section)}>
            {SECTIONS.map((s) => (
              <option key={s} value={s}>
                {settings.sections[s].label}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span className="req">Question type</span>
          <select name="questionType" value={f.questionType} onChange={(e) => set("questionType", e.target.value)}>
            {sectionCfg.questionTypes.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </label>
        <label className="field span-2">
          <span className="req">Topic</span>
          <input
            name="topic"
            list="topic-list"
            placeholder="e.g. ratios, assumption CR, DS number properties"
            value={f.topic}
            onChange={(e) => set("topic", e.target.value)}
            className={cls("topic")}
            autoComplete="off"
          />
          <datalist id="topic-list">
            {topicSuggestions.map((t) => (
              <option key={t} value={t} />
            ))}
          </datalist>
          {err("topic")}
        </label>
        <label className="field">
          <span>Difficulty (if the source states it)</span>
          <select name="difficulty" value={f.difficulty} onChange={(e) => set("difficulty", e.target.value)}>
            <option value="">Unknown</option>
            {DIFFICULTIES.map((d) => (
              <option key={d} value={d}>
                {d[0]!.toUpperCase() + d.slice(1)}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span className="req">Time (m:ss)</span>
          <input
            name="time"
            inputMode="numeric"
            placeholder={`target ${formatTime(sectionCfg.targetSec)}`}
            value={f.time}
            onChange={(e) => set("time", e.target.value)}
            className={cls("time")}
          />
          {err("time") ?? (overTarget ? <span className="field-error">Over the {formatTime(sectionCfg.targetSec)} target</span> : null)}
        </label>

        <label className="field">
          <span className="req">Result</span>
          <select name="result" value={f.result} onChange={(e) => set("result", e.target.value as FormState["result"])} className={cls("result")}>
            <option value="">Choose…</option>
            <option value="correct">Correct</option>
            <option value="incorrect">Incorrect</option>
          </select>
          {err("result")}
        </label>
        <label className="field">
          <span className={f.result === "incorrect" ? "req" : undefined}>Error cause</span>
          <select name="errorCause" value={f.errorCause} onChange={(e) => set("errorCause", e.target.value)} className={cls("errorCause")}>
            <option value="">{f.result === "correct" ? "None (or flag a lucky guess)" : "Choose…"}</option>
            {ERROR_CAUSES.map((c) => (
              <option key={c} value={c}>
                {CAUSE_LABELS[c]}
              </option>
            ))}
          </select>
          {err("errorCause")}
        </label>
        <label className="field span-4">
          <span>Your notes: reasoning, concept, mistake, right method (in your own words)</span>
          <textarea
            name="notes"
            rows={2}
            placeholder="e.g. Set up part:whole instead of part:part. Fix: write the ratio boxes first. Faster: plug the answer choices."
            value={f.notes}
            onChange={(e) => set("notes", e.target.value)}
            onKeyDown={onNotesKey}
          />
          <small>
            Don't paste the question text from official or course material. Write a reference and your own notes.
            {longNotes && <strong style={{ color: "var(--warn)" }}> These notes are long. Keep them to your own summary.</strong>}
          </small>
        </label>
      </div>
      <div className="row" style={{ marginTop: "0.8rem" }}>
        <button className="btn primary" type="submit" disabled={saving}>
          {saving ? "Saving…" : editing ? "Save changes" : "Save entry"}
        </button>
        {editing && (
          <button
            className="btn"
            type="button"
            onClick={() => {
              props.onCancelEdit();
              setF(blank(settings));
              setErrors({});
            }}
          >
            Cancel edit
          </button>
        )}
        {f.sourceType === "ai_drill" && <span className="badge ai_drill">AI practice: not official difficulty</span>}
      </div>
    </form>
  );
}
