// HTTP routes. Kept separate from index.ts so tests can create the app with an in-memory database.

import express, { type NextFunction, type Request, type Response } from "express";
import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { entriesToCsv } from "../shared/csv.js";
import { addDays } from "../shared/insights.js";
import type { BackupFile } from "../shared/types.js";
import { aiConfigured, AiError, askJson, MODEL } from "./claude.js";
import type { DB } from "./db.js";
import { TUTOR_SYSTEM, WEEKLY_REVIEW_SYSTEM, weeklyReviewSchema, weeklyReviewUserPrompt } from "./prompts.js";
import { buildTutorPrompt } from "./tutor.js";
import { buildReviewSummary } from "./reviewSummary.js";
import { backupSchema, entryInputSchema, formatZodError, mockInputSchema, settingsSchema, tutorRequestSchema, tutorResultSchema } from "./validation.js";

export function localToday(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

function parse<T extends z.ZodType>(schema: T, body: unknown): z.infer<T> {
  const r = schema.safeParse(body);
  if (!r.success) throw new HttpError(400, formatZodError(r.error));
  return r.data;
}

function idParam(req: Request): number {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) throw new HttpError(400, "Bad id");
  return id;
}

export function createApp(
  db: DB,
  opts: { staticDir?: string; backupDir?: string; today?: () => string; ai?: typeof askJson } = {},
) {
  const today = opts.today ?? localToday;
  const ai = opts.ai ?? askJson;
  const app = express();
  app.use(express.json({ limit: "25mb" }));

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true, aiConfigured: aiConfigured(), model: MODEL, today: today() });
  });

  // ── Entries ──
  app.get("/api/entries", (_req, res) => res.json(db.listEntries()));
  app.post("/api/entries", (req, res) => {
    res.status(201).json(db.createEntry(parse(entryInputSchema, req.body)));
  });
  app.put("/api/entries/:id", (req, res) => {
    const updated = db.updateEntry(idParam(req), parse(entryInputSchema, req.body));
    if (!updated) throw new HttpError(404, "Entry not found");
    res.json(updated);
  });
  app.delete("/api/entries/:id", (req, res) => {
    if (!db.deleteEntry(idParam(req))) throw new HttpError(404, "Entry not found");
    res.status(204).end();
  });

  // ── Mocks ──
  const mockSchema = () => {
    const s = db.getSettings();
    return mockInputSchema({ total: s.totalScore, section: s.sectionScore });
  };
  app.get("/api/mocks", (_req, res) => res.json(db.listMocks()));
  app.post("/api/mocks", (req, res) => {
    res.status(201).json(db.createMock(parse(mockSchema(), req.body)));
  });
  app.put("/api/mocks/:id", (req, res) => {
    const updated = db.updateMock(idParam(req), parse(mockSchema(), req.body));
    if (!updated) throw new HttpError(404, "Mock not found");
    res.json(updated);
  });
  app.delete("/api/mocks/:id", (req, res) => {
    if (!db.deleteMock(idParam(req))) throw new HttpError(404, "Mock not found");
    res.status(204).end();
  });

  // ── Settings ──
  app.get("/api/settings", (_req, res) => res.json(db.getSettings()));
  app.put("/api/settings", (req, res) => {
    res.json(db.saveSettings(parse(settingsSchema, req.body)));
  });

  // ── Weekly review (Claude) ──
  app.get("/api/reviews", (_req, res) => res.json(db.listReviews()));
  app.get("/api/reviews/preview", (_req, res) => {
    // Exactly what would be sent to Claude, so you can check nothing private goes out.
    res.json(buildReviewSummary(db.listEntries(), db.listMocks(), db.getSettings(), today()));
  });
  app.post("/api/reviews", async (_req, res) => {
    const t = today();
    const entries = db.listEntries();
    const recent = entries.filter((e) => e.date >= addDays(t, -27) && e.date <= t);
    if (recent.length < 5) {
      throw new HttpError(400, "Log at least 5 questions in the last 4 weeks before running a weekly review.");
    }
    const summary = buildReviewSummary(entries, db.listMocks(), db.getSettings(), t);
    const result = await ai({
      system: WEEKLY_REVIEW_SYSTEM,
      user: weeklyReviewUserPrompt(JSON.stringify(summary, null, 2)),
      schema: weeklyReviewSchema,
      effort: "medium",
    });
    if (result.leaks.length === 0) throw new AiError("Claude returned no leaks. Try again.");
    res.status(201).json(db.saveReview({ ...result, leaks: result.leaks.slice(0, 3) }));
  });

  // ── Explain-it-back tutor (Claude) ──
  app.get("/api/tutor", (_req, res) => res.json(db.listTutorSessions()));
  app.get("/api/tutor/preview", (req, res) => {
    // Exactly what would be sent for this entry and reasoning.
    const entry = db.getEntry(Number(req.query.entryId));
    if (!entry) throw new HttpError(404, "Entry not found");
    res.json({ system: TUTOR_SYSTEM, user: buildTutorPrompt(entry, db.getSettings(), String(req.query.reasoning ?? ""), null) });
  });
  app.post("/api/tutor", async (req, res) => {
    const body = parse(tutorRequestSchema, req.body);
    const entry = db.getEntry(body.entryId);
    if (!entry) throw new HttpError(404, "Entry not found");
    if (entry.correct && !entry.errorCause) {
      throw new HttpError(400, "The tutor is for missed questions (or correct ones you flagged, like a lucky guess).");
    }
    let previous = null;
    if (body.previousId != null) {
      previous = db.getTutorSession(body.previousId);
      if (!previous || previous.entryId !== entry.id) throw new HttpError(400, "That earlier tutor round doesn't belong to this question.");
    }
    const result = await ai({
      system: TUTOR_SYSTEM,
      user: buildTutorPrompt(entry, db.getSettings(), body.reasoning, previous),
      schema: tutorResultSchema,
      effort: "high",
    });
    if (result.status === "found" && !result.errorStep.trim()) {
      throw new AiError("Claude didn't point to a specific step. Try again, or add more detail to your reasoning.");
    }
    if (result.status === "need_more" && !result.followUpQuestion.trim()) {
      throw new AiError("Claude wanted more detail but didn't say what. Try again.");
    }
    res.status(201).json(db.createTutorSession({ entryId: entry.id, parentId: previous?.id ?? null, reasoning: body.reasoning, result }));
  });

  // ── Backup / export ──
  app.get("/api/export", (_req, res) => {
    res.setHeader("Content-Disposition", `attachment; filename="gmat-coach-backup-${today()}.json"`);
    res.json(db.exportAll());
  });
  app.get("/api/export/csv", (_req, res) => {
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="gmat-error-log-${today()}.csv"`);
    res.send("﻿" + entriesToCsv(db.listEntries())); // BOM so Excel reads UTF-8
  });
  app.post("/api/import", (req, res) => {
    const backup = parse(backupSchema, req.body) as BackupFile;
    let safetyCopy: string | null = null;
    if (opts.backupDir) {
      fs.mkdirSync(opts.backupDir, { recursive: true });
      safetyCopy = path.join(opts.backupDir, `before-import-${new Date().toISOString().replace(/[:.]/g, "-")}.json`);
      fs.writeFileSync(safetyCopy, JSON.stringify(db.exportAll(), null, 2));
    }
    db.importAll(backup);
    res.json({
      ok: true,
      entries: backup.entries.length,
      mocks: backup.mocks.length,
      reviews: backup.reviews.length,
      tutorSessions: backup.tutorSessions.length,
      safetyCopy: safetyCopy ? path.basename(safetyCopy) : null,
    });
  });

  app.use("/api", (_req, _res, next) => next(new HttpError(404, "Not found")));

  // ── The built web app ──
  if (opts.staticDir && fs.existsSync(opts.staticDir)) {
    app.use(express.static(opts.staticDir));
    app.get(/^(?!\/api\/).*/, (_req, res) => res.sendFile(path.join(opts.staticDir!, "index.html")));
  }

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof HttpError || err instanceof AiError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    if (err && typeof err === "object" && "type" in err && (err as { type: string }).type === "entity.too.large") {
      res.status(413).json({ error: "File too large" });
      return;
    }
    if (err instanceof SyntaxError) {
      res.status(400).json({ error: "That isn't valid JSON." });
      return;
    }
    console.error(err);
    res.status(500).json({ error: "Something went wrong on the server. See the terminal for details." });
  });

  return app;
}
