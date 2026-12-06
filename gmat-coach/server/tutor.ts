// Builds what the tutor sends to Claude. It uses only your own notes and reasoning plus
// topic metadata. It deliberately leaves out the source name, chapter/test and question number.

import { formatTime } from "../shared/insights.js";
import type { Entry, Settings, TutorSession } from "../shared/types.js";
import { CAUSE_LABELS } from "../shared/types.js";
import { tutorUserPrompt } from "./prompts.js";

export function buildTutorPrompt(entry: Entry, settings: Settings, reasoning: string, previous: TutorSession | null): string {
  const cfg = settings.sections[entry.section];
  return tutorUserPrompt({
    section: cfg.label,
    questionType: entry.questionType,
    topic: entry.topic,
    difficulty: entry.difficulty,
    sourceType: entry.sourceType,
    timeText: formatTime(entry.timeSec),
    targetText: formatTime(cfg.targetSec),
    result: entry.correct ? "correct, but flagged for review" : "incorrect",
    studentCause: entry.errorCause ? CAUSE_LABELS[entry.errorCause] : null,
    notes: entry.notes,
    reasoning,
    previous:
      previous && previous.result.status === "need_more" && previous.result.followUpQuestion
        ? { reasoning: previous.reasoning, followUpQuestion: previous.result.followUpQuestion }
        : null,
  });
}
