// Starts the app: `npm start` builds the web pages, then runs this file.

import "./env.js";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createApp } from "./app.js";
import { aiConfigured, MODEL } from "./claude.js";
import { openDb } from "./db.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dataDir = path.join(root, "data");
const port = Number(process.env.PORT) || 5177;

const db = openDb(path.join(dataDir, "gmat.db"));
const app = createApp(db, { staticDir: path.join(root, "dist"), backupDir: path.join(dataDir, "backups") });

app.listen(port, "127.0.0.1", () => {
  console.log("");
  console.log(`  GMAT Coach is running → http://localhost:${port}`);
  console.log(`  Your data: ${path.join(dataDir, "gmat.db")}`);
  console.log(
    aiConfigured()
      ? `  Claude: ready (${MODEL})`
      : "  Claude: NOT set up. AI features are off until you add ANTHROPIC_API_KEY to gmat-coach/.env and restart.",
  );
  console.log("  Stop the app with Ctrl+C.");
  console.log("");
});
