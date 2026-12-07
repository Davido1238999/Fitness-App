import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { z } from "zod";

export const aiConfigured = () => Boolean(process.env.ANTHROPIC_API_KEY);

let client: Anthropic | null = null;
function claude() {
  client ??= new Anthropic();
  return client;
}

export class AIError extends Error {
  constructor(message: string, public status = 502) {
    super(message);
  }
}

type Block = Anthropic.Beta.Messages.BetaContentBlockParam;

/**
 * One structured call. Server-side fallbacks are on: if the primary model is
 * overloaded the request is retried on a fallback model by the API itself.
 */
export async function structured<S extends z.ZodType>(opts: {
  system: string;
  content: Block[];
  /** Full conversation instead of a single user turn (content is then ignored). */
  messages?: Anthropic.Beta.Messages.BetaMessageParam[];
  schema: S;
  maxTokens?: number;
  /** Defaults to claude-opus-5-5. */
  model?: string;
  /** Thinking depth and token spend; the model's default when omitted. */
  effort?: "low" | "medium" | "high";
}): Promise<z.infer<S>> {
  if (!aiConfigured()) throw new AIError("ANTHROPIC_API_KEY לא מוגדר בשרת", 501);
  const msg = await claude().beta.messages.parse({
    model: opts.model ?? "claude-opus-5-5",
    max_tokens: opts.maxTokens ?? 8000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    system: opts.system,
    messages: opts.messages ?? [{ role: "user", content: opts.content }],
    output_config: { format: betaZodOutputFormat(opts.schema), ...(opts.effort ? { effort: opts.effort } : {}) },
  });
  if (msg.stop_reason === "refusal") throw new AIError("הבקשה נדחתה על ידי המודל", 422);
  if (msg.stop_reason === "max_tokens") throw new AIError("התשובה נקטעה כי הקלט ארוך מדי. נסה לפצל אותו.", 413);
  if (!msg.parsed_output) throw new AIError("לא התקבלה תשובה תקינה מהמודל");
  return msg.parsed_output as z.infer<S>;
}

export function errorResponse(e: unknown) {
  if (e instanceof AIError) return Response.json({ error: e.message }, { status: e.status });
  if (e instanceof Anthropic.APIError) {
    // The client only sees the status; the reason goes to the function log for the owner.
    console.error("[ai] Anthropic API error", e.status, e.type ?? "", e.message);
  }
  if (e instanceof Anthropic.APIError) return Response.json({ error: `שגיאת API (${e.status ?? "?"})` }, { status: 502 });
  return Response.json({ error: "שגיאה לא צפויה בשרת" }, { status: 500 });
}
