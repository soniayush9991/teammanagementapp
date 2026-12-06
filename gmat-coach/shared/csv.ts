import type { Entry } from "./types.js";

const COLUMNS: [string, (e: Entry) => string | number][] = [
  ["date", (e) => e.date],
  ["source_type", (e) => e.sourceType],
  ["source", (e) => e.sourceName],
  ["reference", (e) => e.sourceRef],
  ["question_number", (e) => e.questionNumber],
  ["section", (e) => e.section],
  ["question_type", (e) => e.questionType],
  ["topic", (e) => e.topic],
  ["difficulty", (e) => e.difficulty ?? ""],
  ["time_sec", (e) => e.timeSec],
  ["correct", (e) => (e.correct ? "yes" : "no")],
  ["error_cause", (e) => e.errorCause ?? ""],
  ["notes", (e) => e.notes],
];

function cell(v: string | number): string {
  let s = String(v);
  // Stop spreadsheet apps treating a cell as a formula.
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function entriesToCsv(entries: Entry[]): string {
  const lines = [COLUMNS.map(([h]) => h).join(",")];
  for (const e of entries) lines.push(COLUMNS.map(([, f]) => cell(f(e))).join(","));
  return lines.join("\r\n") + "\r\n";
}
