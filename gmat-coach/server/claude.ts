// The only place the app talks to Claude. Runs on the server; the API key never reaches the browser.

import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { z } from "zod";

export const MODEL = process.env.CLAUDE_MODEL?.trim() || "claude-sonnet-5-5";

export class AiError extends Error {
  constructor(
    message: string,
    public status = 502,
  ) {
    super(message);
  }
}

export function aiConfigured(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY?.trim());
}

let client: Anthropic | null = null;
function getClient(): Anthropic {
  if (!aiConfigured()) {
    throw new AiError(
      "No Anthropic API key found. Open gmat-coach/.env, set ANTHROPIC_API_KEY=your-key, then restart the app.",
      503,
    );
  }
  client ??= new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY!.trim() });
  return client;
}

/**
 * Ask Claude for JSON matching `schema`. The SDK checks the reply against the schema;
 * anything that doesn't match becomes an error instead of reaching the app.
 *
 * Server-side fallback is on: if a safety classifier declines the request on the main
 * model, the API retries on a suitable fallback model within the same call.
 */
export async function askJson<S extends z.ZodType>(opts: {
  system: string;
  user: string;
  schema: S;
  effort?: "low" | "medium" | "high";
  maxTokens?: number;
}): Promise<z.infer<S>> {
  const anthropic = getClient();
  try {
    const response = await anthropic.beta.messages.parse({
      model: MODEL,
      max_tokens: opts.maxTokens ?? 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system: opts.system,
      messages: [{ role: "user", content: opts.user }],
      output_config: { effort: opts.effort ?? "medium", format: betaZodOutputFormat(opts.schema) },
    });
    if (response.stop_reason === "refusal") {
      throw new AiError("Claude declined this request. Try again, or adjust the prompt in server/prompts.ts.");
    }
    if (response.stop_reason === "max_tokens") {
      throw new AiError("Claude's answer was cut off (too long). Try again.");
    }
    if (response.parsed_output == null) {
      throw new AiError("Claude's answer wasn't in the expected format. Try again.");
    }
    return response.parsed_output as z.infer<S>;
  } catch (err) {
    if (err instanceof AiError) throw err;
    if (err instanceof Anthropic.AuthenticationError) {
      throw new AiError("Anthropic rejected the API key. Check ANTHROPIC_API_KEY in gmat-coach/.env and restart.", 401);
    }
    if (err instanceof Anthropic.PermissionDeniedError) {
      throw new AiError("This API key isn't allowed to use the model. Check your Anthropic Console account.", 403);
    }
    if (err instanceof Anthropic.NotFoundError) {
      throw new AiError(`Model "${MODEL}" wasn't found for this API key.`, 502);
    }
    if (err instanceof Anthropic.RateLimitError) {
      throw new AiError("Rate limit or spending limit reached on your Anthropic account. Wait a minute and try again.", 429);
    }
    if (err instanceof Anthropic.APIConnectionError) {
      throw new AiError("Couldn't reach the Anthropic API. Check your internet connection.", 502);
    }
    if (err instanceof Anthropic.APIError) {
      throw new AiError(`Anthropic API error (${err.status ?? "unknown"}): ${err.message}`, 502);
    }
    throw new AiError(`Unexpected error talking to Claude: ${(err as Error).message}`, 500);
  }
}
