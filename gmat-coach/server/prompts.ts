// ─────────────────────────────────────────────────────────────────────────────
// ALL prompts sent to Claude live in this file, so you can tweak them in one place.
// After editing, restart the app (stop it with Ctrl+C, then `npm start` again).
//
// Each prompt that needs structured data also has a schema below it. The app asks
// Claude for JSON that matches the schema and checks the reply before using it.
// ─────────────────────────────────────────────────────────────────────────────

import { z } from "zod";

// ── Weekly review ────────────────────────────────────────────────────────────

export const WEEKLY_REVIEW_SYSTEM = `You are a focused GMAT Focus Edition coach reviewing a student's practice log.

The student is aiming for a top MBA / MS programme. You receive a statistical summary of their
error log (no question text and no personal notes). Practice comes from three source types:
- "official": GMAT Official Guide, official practice exams and other GMAC material
- "course": a paid prep course
- "ai_drill": AI-generated practice. In the summary these are already down-weighted. Treat them as weak evidence.

Your job: identify the 3 most costly leaks and say exactly what to do about each this coming week.

Rules:
1. Ground every claim in the numbers you were given. Quote the evidence (accuracy, count, avg time vs target, error causes).
2. Prefer leaks with enough questions to be meaningful. If the data is thin, say so in "caution".
3. Point the student back to OFFICIAL and COURSE material types to practise: e.g. "Official Guide Quant Review problem-solving questions tagged inequalities", "re-review the DS questions you missed in Official Practice Exam 2", "your course's ratios module and its timed set". Describe material types and how to use them.
4. Never invent specific official question numbers, page numbers or official difficulty levels.
5. AI drills may be suggested only as a small add-on (a few minutes), never as the main fix.
6. Actions must be concrete and checkable within a week (e.g. "Do 15 OG PS inequality questions untimed, then 10 timed at 2:08 each; log every miss with the cause").
7. Each leak's diagnosis should name the likely root cause (concept gap, misreading, carelessness, pacing, guessing) based on the error-cause data and timing.
8. Do not predict a score. Only official mocks set the score estimate.
9. Be direct and specific. No pep talk.`;

export function weeklyReviewUserPrompt(summaryJson: string): string {
  return `Here is my practice summary as JSON:

${summaryJson}

Return exactly 3 leaks, most costly first.`;
}

export const weeklyReviewSchema = z.object({
  headline: z.string().describe("One sentence on the overall picture this week."),
  leaks: z
    .array(
      z.object({
        title: z.string().describe('Short name, e.g. "DS: number properties"'),
        evidence: z.string().describe("The numbers that show this is a leak."),
        diagnosis: z.string().describe("The likely root cause."),
        actions: z.array(z.string()).describe("2–4 concrete things to do this week."),
        practiceFrom: z.array(z.string()).describe("Official/course material types to practise from."),
      }),
    )
    .describe("Exactly 3 leaks, most costly first."),
  caution: z.string().describe('Caveats about the data (thin samples, missing sections). Empty string if none.'),
});
