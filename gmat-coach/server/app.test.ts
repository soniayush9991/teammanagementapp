import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "./app.js";
import { openDb } from "./db.js";

let server: Server;
let base: string;
const savedKey = process.env.ANTHROPIC_API_KEY;

beforeAll(async () => {
  delete process.env.ANTHROPIC_API_KEY;
  const app = createApp(openDb(":memory:"), { today: () => "2026-12-06" });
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
    const r = await call("POST", "/api/reviews");
    expect(r.status).toBe(503);
    expect(r.body.error).toMatch(/ANTHROPIC_API_KEY/);
  });

  it("round-trips a JSON backup", async () => {
    const exported = await call("GET", "/api/export");
    expect(exported.body.entries.length).toBe(6);
    await call("POST", "/api/entries", sample); // 7 now
    const imported = await call("POST", "/api/import", exported.body);
    expect(imported.body.ok).toBe(true);
    expect((await call("GET", "/api/entries")).body).toHaveLength(6);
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
