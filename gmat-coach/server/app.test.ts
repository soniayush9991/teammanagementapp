import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "./app.js";
import { openDb } from "./db.js";
import type { askJson } from "./claude.js";
import type { TutorResult } from "../shared/types.js";

let server: Server;
let base: string;
const aiCalls: { system: string; user: string }[] = [];
let aiReply: TutorResult | null = null;
const fakeAi = (async (o: { system: string; user: string }) => {
  aiCalls.push({ system: o.system, user: o.user });
  if (!aiReply) throw new Error("no stubbed reply");
  return aiReply;
}) as unknown as typeof askJson;
const savedKey = process.env.ANTHROPIC_API_KEY;

beforeAll(async () => {
  delete process.env.ANTHROPIC_API_KEY;
  const app = createApp(openDb(":memory:"), { today: () => "2026-12-06", ai: fakeAi });
  server = app.listen(0);
  await new Promise((r) => server.once("listening", r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(() => {
  server.close();
  if (savedKey !== undefined) process.env.ANTHROPIC_API_KEY = savedKey;
});

async function call(method: string, path: string, body?: unknown) {
  const res = await fetch(base + path, {
    method,
    headers: body ? { "Content-Type": "application/json" } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  return { status: res.status, body: text ? (res.headers.get("content-type")?.includes("json") ? JSON.parse(text) : text) : null };
}

const sample = {
  date: "2026-12-05",
  sourceType: "official",
  sourceName: "Official Guide",
  sourceRef: "Quant Review Ch 3",
  questionNumber: "42",
  section: "quant",
  questionType: "Problem Solving",
  topic: "ratios",
  difficulty: null,
  timeSec: 150,
  correct: false,
  errorCause: "concept_gap",
  notes: "PRIVATE-NOTE set up the ratio backwards",
};

describe("API", () => {
  it("reports that AI is not configured without a key", async () => {
    const r = await call("GET", "/api/health");
    expect(r.body.aiConfigured).toBe(false);
  });

  it("creates, lists, updates and deletes entries", async () => {
    const created = await call("POST", "/api/entries", sample);
    expect(created.status).toBe(201);
    expect(created.body.id).toBeGreaterThan(0);
    expect(created.body.correct).toBe(false);

    const updated = await call("PUT", `/api/entries/${created.body.id}`, { ...sample, correct: true, errorCause: null });
    expect(updated.body.correct).toBe(true);

    const list = await call("GET", "/api/entries");
    expect(list.body).toHaveLength(1);

    expect((await call("DELETE", `/api/entries/${created.body.id}`)).status).toBe(204);
    expect((await call("GET", "/api/entries")).body).toHaveLength(0);
  });

  it("requires an error cause for a miss and a source for official questions", async () => {
    const r = await call("POST", "/api/entries", { ...sample, errorCause: null, sourceName: "" });
    expect(r.status).toBe(400);
    expect(r.body.error).toMatch(/errorCause/);
    expect(r.body.error).toMatch(/sourceName/);
  });

  it("validates mock scores against the configured range", async () => {
    const bad = await call("POST", "/api/mocks", { date: "2026-12-01", kind: "official", sourceName: "OPE 1", total: 900 });
    expect(bad.status).toBe(400);
    const ok = await call("POST", "/api/mocks", { date: "2026-12-01", kind: "official", sourceName: "OPE 1", total: 555, quant: 78 });
    expect(ok.status).toBe(201);
  });

  it("never sends notes or references to Claude in the weekly review summary", async () => {
    for (let i = 0; i < 6; i++) await call("POST", "/api/entries", { ...sample, questionNumber: String(i) });
    const preview = await call("GET", "/api/reviews/preview");
    const text = JSON.stringify(preview.body);
    expect(text).not.toContain("PRIVATE-NOTE");
    expect(text).not.toContain("Quant Review Ch 3");
    expect(preview.body.last7Days.questions).toBe(6);
  });

  it("gives a clear error for the weekly review when the key is missing", async () => {
    // Use an app without the stub so the real client path runs.
    const real = createApp(openDb(":memory:"), { today: () => "2026-12-06" });
    const s2 = real.listen(0);
    await new Promise((r) => s2.once("listening", r));
    const b2 = `http://127.0.0.1:${(s2.address() as AddressInfo).port}`;
    for (let i = 0; i < 6; i++) {
      await fetch(b2 + "/api/entries", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...sample, questionNumber: String(i) }) });
    }
    const r = await fetch(b2 + "/api/reviews", { method: "POST" });
    expect(r.status).toBe(503);
    expect((await r.json()).error).toMatch(/ANTHROPIC_API_KEY/);
    const t = await fetch(b2 + "/api/tutor", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ entryId: 1, reasoning: "I set the ratio up as part to whole instead of part to part." }) });
    expect(t.status).toBe(503);
    s2.close();
  });

  describe("tutor", () => {
    const found: TutorResult = {
      status: "found",
      summary: "You mixed up part:part and part:whole.",
      errorStep: "I treated 3:2 as 3/2 of the total",
      whatWentWrong: "A ratio of parts is not a fraction of the whole.",
      errorType: "concept_gap",
      correctMethod: "1. Add the parts. 2. Divide the total by the sum. 3. Multiply.",
      fasterMethod: "Plug in the answer choices.",
      rememberThis: "Part:part → add the parts first.",
      selfCheck: "Is this ratio part:part or part:whole?",
      noteDraft: "I used 3:2 as a fraction of the whole. Add the parts first.",
      followUpQuestion: "",
      confidence: "high",
    };
    let missId = 0;
    let correctId = 0;

    it("sets up a missed and a clean entry", async () => {
      missId = (await call("POST", "/api/entries", { ...sample, questionNumber: "777", sourceRef: "SECRET-REF" })).body.id;
      correctId = (await call("POST", "/api/entries", { ...sample, correct: true, errorCause: null })).body.id;
      expect(missId).toBeGreaterThan(0);
    });

    it("rejects too-short reasoning and clean entries", async () => {
      const short = await call("POST", "/api/tutor", { entryId: missId, reasoning: "no idea" });
      expect(short.status).toBe(400);
      const clean = await call("POST", "/api/tutor", { entryId: correctId, reasoning: "I solved it by setting up the ratio boxes correctly." });
      expect(clean.status).toBe(400);
      expect((await call("POST", "/api/tutor", { entryId: 99999, reasoning: "x".repeat(30) })).status).toBe(404);
    });

    it("saves a session and never sends the source name, reference or question number to Claude", async () => {
      aiReply = found;
      aiCalls.length = 0;
      const r = await call("POST", "/api/tutor", { entryId: missId, reasoning: "I read 3:2 as 3/2 of the total, then multiplied by 60." });
      expect(r.status).toBe(201);
      expect(r.body.result.errorStep).toMatch(/3:2/);
      const sent = aiCalls[0]!.user + aiCalls[0]!.system;
      expect(sent).toContain("PRIVATE-NOTE"); // your own notes are part of the tutor input
      expect(sent).toContain("3:2 as 3/2");
      expect(sent).not.toContain("SECRET-REF");
      expect(sent).not.toContain("777");
      expect(sent).not.toContain("Official Guide"); // source name
      expect((await call("GET", "/api/tutor")).body).toHaveLength(1);
    });

    it("preview shows exactly what would be sent", async () => {
      const p = await call("GET", `/api/tutor/preview?entryId=${missId}&reasoning=hello`);
      expect(p.body.user).toContain("hello");
      expect(p.body.user).not.toContain("SECRET-REF");
    });

    it("handles a follow-up round", async () => {
      aiReply = { ...found, status: "need_more", errorStep: "", followUpQuestion: "What did you do with the second statement?" };
      const first = await call("POST", "/api/tutor", { entryId: missId, reasoning: "I tried statement one and then guessed because it was confusing." });
      expect(first.body.result.status).toBe("need_more");
      aiReply = found;
      aiCalls.length = 0;
      const second = await call("POST", "/api/tutor", {
        entryId: missId,
        previousId: first.body.id,
        reasoning: "Statement two: I assumed x was positive without checking.",
      });
      expect(second.status).toBe(201);
      expect(second.body.parentId).toBe(first.body.id);
      expect(aiCalls[0]!.user).toContain("What did you do with the second statement?");
    });

    it("rejects a reply that doesn't pick a step or ask a question", async () => {
      aiReply = { ...found, errorStep: "" };
      expect((await call("POST", "/api/tutor", { entryId: missId, reasoning: "I set up the ratio as part to whole and went on." })).status).toBe(502);
      aiReply = found;
    });

    it("deleting an entry removes its tutor sessions and backups include them", async () => {
      const before = (await call("GET", "/api/export")).body;
      expect(before.tutorSessions.length).toBeGreaterThan(0);
      await call("DELETE", `/api/entries/${missId}`);
      expect((await call("GET", "/api/tutor")).body).toHaveLength(0);
      const restored = await call("POST", "/api/import", before);
      expect(restored.body.tutorSessions).toBe(before.tutorSessions.length);
      expect((await call("GET", "/api/tutor")).body).toHaveLength(before.tutorSessions.length);
    });
  });

  it("round-trips a JSON backup", async () => {
    const exported = await call("GET", "/api/export");
    const n = exported.body.entries.length;
    expect(n).toBeGreaterThanOrEqual(6);
    await call("POST", "/api/entries", sample); // one extra
    const imported = await call("POST", "/api/import", exported.body);
    expect(imported.body.ok).toBe(true);
    expect((await call("GET", "/api/entries")).body).toHaveLength(n);
    expect((await call("GET", "/api/mocks")).body).toHaveLength(1);
  });

  it("rejects a file that isn't a backup", async () => {
    const r = await call("POST", "/api/import", { hello: "world" });
    expect(r.status).toBe(400);
  });

  it("exports CSV with a header row", async () => {
    const r = await call("GET", "/api/export/csv");
    expect(r.status).toBe(200);
    expect(String(r.body)).toContain("date,source_type,source");
  });
});
