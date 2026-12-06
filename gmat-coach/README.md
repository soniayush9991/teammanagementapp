# GMAT Coach

A personal study aid for the GMAT Focus Edition. It runs on your laptop and keeps an
**error log** of questions you did from real sources (Official Guide, official practice
exams, your course), turns it into **insights**, and asks Claude for a **weekly review**.

It is an aid, never a replacement for official material:

- The log stores a **reference** (source, chapter/test, question number) plus **your own
  notes**. It never asks for the question text.
- AI practice (coming in Phase 3) is always labelled *"AI practice: not official
  difficulty"*, counts at half weight in insights, and the dashboard nudges you if it goes
  over about 30% of your week.
- Only **official mocks** set the score estimate.

## What you need

- **Node.js 22.13 or newer** (Node 24 LTS is fine). Check with:

  ```bash
  node -v
  ```

  If it's missing or older, install the LTS version from <https://nodejs.org>.
- An **Anthropic API key**, for the weekly review only. Everything else works without it.

## Install (once)

Open a terminal in the `gmat-coach` folder and run:

```bash
npm install
```

This downloads the libraries the app uses into `gmat-coach/node_modules`. It takes a
minute and only needs doing once (and again after an update).

## Add your API key

1. Get a key at <https://console.anthropic.com> under **API Keys**.
2. In the `gmat-coach` folder, copy `.env.example` to a new file called `.env`:

   ```bash
   cp .env.example .env
   ```

   (On Windows: `copy .env.example .env`.)
3. Open `.env` in any text editor and paste your key after the `=`:

   ```
   ANTHROPIC_API_KEY=sk-ant-...
   ```

`.env` is git-ignored, so the key is never committed. The key stays on the server side of
the app. The browser never sees it. If the key is missing, the app still runs and shows a
"Claude isn't set up" notice.

## Start the app

```bash
npm start
```

Then open **<http://localhost:5177>** in your browser. Stop the app with **Ctrl+C** in the
terminal.

## Using it

- **Error log:** do a set from official or course material, then log each question.
  The form is built for the keyboard:
  - **Tab** moves to the next field.
  - In a dropdown, type a letter to pick an option (**c** = Correct, **i** = Incorrect).
  - **Enter** saves. In the notes box, use **Ctrl+Enter**.
  - After saving, the date, source, chapter, section and type stay filled in, the
    question number goes up by one, and the cursor goes back to it.
- **Insights:** accuracy and average time by section, question type and topic; your top 3
  leaks, ranked by points lost plus time over target; and a weekly trend.
- **Weekly review:** sends a numbers-only summary (no notes, no question references) to
  Claude and returns 3 leaks with what to do about each. Click "See exactly what gets sent"
  to inspect the summary first.
- **Tutor:** for a question you missed (click **Explain** on a row in the error log, or pick
  one on the Tutor page), type how you approached it, step by step, in your own words.
  Claude points to the exact step where it went wrong, explains why, names a faster method,
  and drafts a short note you can add to the entry. Claude **never sees the question**. It gets
  only your reasoning, your notes and the topic (not the source, chapter or question number;
  "See exactly what gets sent" shows it). If your description is too thin it asks you one
  follow-up question instead of guessing. Always check its fix against the official explanation.
- **Mocks:** log official practice exams here. They drive the score estimate: the average
  of your last 3 official mocks.
- **Settings:**
  - Test date, hours per week, and light or dark mode.
  - How much AI drills count in insights.
  - The exam structure: questions, minutes, pacing targets, question types and topics.
    These are the GMAT Focus defaults, so you can edit them if the format changes.

## Back up your data

All your data is in one file: `gmat-coach/data/gmat.db`.

- **Settings → Download full backup (JSON).** Do this weekly and keep the file somewhere
  safe (cloud drive, USB stick).
- **Settings → Restore from backup** loads a backup file and replaces everything in the
  app. Before it does, the app saves a safety copy of your current data in
  `gmat-coach/data/backups/`.
- **Export error log (CSV)** gives you a spreadsheet of the log.

## Tweaking Claude

Every prompt sent to Claude is in `server/prompts.ts`. Edit the text, then restart the app.
The model is `claude-sonnet-5-5`. Claude's answers come back as JSON and are checked
against a schema before the app uses them. Server-side fallback is on, so if the main
model declines a request the API retries it on another model.

## For later: developer commands

```bash
npm test            # run the tests (insights maths, API, tutor)
npm run typecheck   # check the TypeScript
npm run dev         # live-reloading dev mode on http://localhost:5173
```

The project layout:

| Folder | What's in it |
|---|---|
| `src/` | The React pages |
| `server/` | The Express API, SQLite storage (Node's built-in `node:sqlite`) and Claude calls |
| `shared/` | Types, GMAT defaults and the insight calculations both sides use |
