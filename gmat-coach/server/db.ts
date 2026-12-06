// SQLite storage using Node's built-in node:sqlite (no install, no native build).
// All data lives in one file: gmat-coach/data/gmat.db

import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { mergeSettings } from "../shared/defaults.js";
import type { BackupFile, Entry, EntryInput, Mock, MockInput, Review, Settings, WeeklyReviewResult } from "../shared/types.js";

export type DB = ReturnType<typeof openDb>;

export function openDb(file: string) {
  if (file !== ":memory:") fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS entries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      date TEXT NOT NULL,
      source_type TEXT NOT NULL CHECK (source_type IN ('official','course','ai_drill')),
      source_name TEXT NOT NULL DEFAULT '',
      source_ref TEXT NOT NULL DEFAULT '',
      question_number TEXT NOT NULL DEFAULT '',
      section TEXT NOT NULL CHECK (section IN ('quant','verbal','di')),
      question_type TEXT NOT NULL DEFAULT '',
      topic TEXT NOT NULL DEFAULT '',
      difficulty TEXT,
      time_sec INTEGER NOT NULL DEFAULT 0,
      correct INTEGER NOT NULL,
      error_cause TEXT,
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    );
    CREATE INDEX IF NOT EXISTS entries_date ON entries(date);
    CREATE TABLE IF NOT EXISTS mocks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      date TEXT NOT NULL,
      kind TEXT NOT NULL CHECK (kind IN ('official','course')),
      source_name TEXT NOT NULL DEFAULT '',
      total INTEGER NOT NULL,
      quant INTEGER,
      verbal INTEGER,
      di INTEGER,
      notes TEXT NOT NULL DEFAULT ''
    );
    CREATE TABLE IF NOT EXISTS settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      json TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS reviews (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
      result_json TEXT NOT NULL
    );
  `);

  type Row = Record<string, unknown>;

  const toEntry = (r: Row): Entry => ({
    id: Number(r.id),
    date: String(r.date),
    sourceType: r.source_type as Entry["sourceType"],
    sourceName: String(r.source_name),
    sourceRef: String(r.source_ref),
    questionNumber: String(r.question_number),
    section: r.section as Entry["section"],
    questionType: String(r.question_type),
    topic: String(r.topic),
    difficulty: (r.difficulty as Entry["difficulty"]) ?? null,
    timeSec: Number(r.time_sec),
    correct: Number(r.correct) === 1,
    errorCause: (r.error_cause as Entry["errorCause"]) ?? null,
    notes: String(r.notes),
    createdAt: String(r.created_at),
  });

  const toMock = (r: Row): Mock => ({
    id: Number(r.id),
    date: String(r.date),
    kind: r.kind as Mock["kind"],
    sourceName: String(r.source_name),
    total: Number(r.total),
    quant: r.quant == null ? null : Number(r.quant),
    verbal: r.verbal == null ? null : Number(r.verbal),
    di: r.di == null ? null : Number(r.di),
    notes: String(r.notes),
  });

  const entryParams = (e: EntryInput) => [
    e.date,
    e.sourceType,
    e.sourceName,
    e.sourceRef,
    e.questionNumber,
    e.section,
    e.questionType,
    e.topic,
    e.difficulty,
    Math.round(e.timeSec),
    e.correct ? 1 : 0,
    e.errorCause,
    e.notes,
  ];

  const mockParams = (m: MockInput) => [m.date, m.kind, m.sourceName, m.total, m.quant, m.verbal, m.di, m.notes];

  const api = {
    raw: db,

    listEntries(): Entry[] {
      return (db.prepare("SELECT * FROM entries ORDER BY date DESC, id DESC").all() as Row[]).map(toEntry);
    },
    getEntry(id: number): Entry | null {
      const r = db.prepare("SELECT * FROM entries WHERE id = ?").get(id) as Row | undefined;
      return r ? toEntry(r) : null;
    },
    createEntry(e: EntryInput): Entry {
      const res = db
        .prepare(
          `INSERT INTO entries (date, source_type, source_name, source_ref, question_number, section, question_type, topic, difficulty, time_sec, correct, error_cause, notes)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(...entryParams(e));
      return api.getEntry(Number(res.lastInsertRowid))!;
    },
    updateEntry(id: number, e: EntryInput): Entry | null {
      const res = db
        .prepare(
          `UPDATE entries SET date=?, source_type=?, source_name=?, source_ref=?, question_number=?, section=?, question_type=?, topic=?, difficulty=?, time_sec=?, correct=?, error_cause=?, notes=?
           WHERE id = ?`,
        )
        .run(...entryParams(e), id);
      return res.changes ? api.getEntry(id) : null;
    },
    deleteEntry(id: number): boolean {
      return db.prepare("DELETE FROM entries WHERE id = ?").run(id).changes > 0;
    },

    listMocks(): Mock[] {
      return (db.prepare("SELECT * FROM mocks ORDER BY date DESC, id DESC").all() as Row[]).map(toMock);
    },
    createMock(m: MockInput): Mock {
      const res = db
        .prepare("INSERT INTO mocks (date, kind, source_name, total, quant, verbal, di, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
        .run(...mockParams(m));
      return toMock(db.prepare("SELECT * FROM mocks WHERE id = ?").get(Number(res.lastInsertRowid)) as Row);
    },
    updateMock(id: number, m: MockInput): Mock | null {
      const res = db
        .prepare("UPDATE mocks SET date=?, kind=?, source_name=?, total=?, quant=?, verbal=?, di=?, notes=? WHERE id = ?")
        .run(...mockParams(m), id);
      return res.changes ? toMock(db.prepare("SELECT * FROM mocks WHERE id = ?").get(id) as Row) : null;
    },
    deleteMock(id: number): boolean {
      return db.prepare("DELETE FROM mocks WHERE id = ?").run(id).changes > 0;
    },

    getSettings(): Settings {
      const r = db.prepare("SELECT json FROM settings WHERE id = 1").get() as Row | undefined;
      return mergeSettings(r ? JSON.parse(String(r.json)) : {});
    },
    saveSettings(s: Settings): Settings {
      db.prepare("INSERT INTO settings (id, json) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET json = excluded.json").run(JSON.stringify(s));
      return api.getSettings();
    },

    listReviews(): Review[] {
      return (db.prepare("SELECT * FROM reviews ORDER BY id DESC").all() as Row[]).map((r) => ({
        id: Number(r.id),
        createdAt: String(r.created_at),
        result: JSON.parse(String(r.result_json)) as WeeklyReviewResult,
      }));
    },
    saveReview(result: WeeklyReviewResult): Review {
      const res = db.prepare("INSERT INTO reviews (result_json) VALUES (?)").run(JSON.stringify(result));
      return api.listReviews().find((r) => r.id === Number(res.lastInsertRowid))!;
    },

    exportAll(): BackupFile {
      return {
        app: "gmat-coach",
        version: 1,
        exportedAt: new Date().toISOString(),
        entries: api.listEntries(),
        mocks: api.listMocks(),
        settings: api.getSettings(),
        reviews: api.listReviews(),
      };
    },

    /** Replace everything with the backup's contents, in one transaction. */
    importAll(b: BackupFile): void {
      db.exec("BEGIN");
      try {
        db.exec("DELETE FROM entries; DELETE FROM mocks; DELETE FROM reviews; DELETE FROM settings;");
        const insE = db.prepare(
          `INSERT INTO entries (id, date, source_type, source_name, source_ref, question_number, section, question_type, topic, difficulty, time_sec, correct, error_cause, notes, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        );
        for (const e of b.entries) insE.run(e.id, ...entryParams(e), e.createdAt);
        const insM = db.prepare("INSERT INTO mocks (id, date, kind, source_name, total, quant, verbal, di, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)");
        for (const m of b.mocks) insM.run(m.id, ...mockParams(m));
        const insR = db.prepare("INSERT INTO reviews (id, created_at, result_json) VALUES (?, ?, ?)");
        for (const r of b.reviews) insR.run(r.id, r.createdAt, JSON.stringify(r.result));
        db.prepare("INSERT INTO settings (id, json) VALUES (1, ?)").run(JSON.stringify(mergeSettings(b.settings)));
        db.exec("COMMIT");
      } catch (err) {
        db.exec("ROLLBACK");
        throw err;
      }
    },
  };
  return api;
}
