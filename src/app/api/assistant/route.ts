import { z } from "zod";
import { errorResponse, structured } from "@/lib/server/claude";
import { entitlementResponse, requirePro } from "@/lib/server/entitlement";

/*
 * Fitness assistant. Answers from a summary of the user's own data that the
 * client sends with each question. It may propose a change, but the app
 * applies nothing until the user approves it on screen.
 */

const Input = z.object({
  question: z.string().min(1).max(2000),
  context: z.record(z.string(), z.unknown()),
  history: z.array(z.object({ role: z.enum(["user", "assistant"]), text: z.string().max(4000) })).max(12).default([]),
});

const Out = z.object({
  facts: z.array(z.string()).describe("statements drawn directly from the user's data, with the numbers"),
  advice: z.array(z.string()).describe("general guidance that is not derived from the user's data"),
  missing: z.array(z.string()).describe("data that would be needed for a better answer and is not in the context"),
  proposal: z.object({
    summary: z.string(),
    calorie_target: z.number().nullable(),
    protein_target_g: z.number().nullable(),
    carbs_target_g: z.number().nullable(),
    fat_target_g: z.number().nullable(),
  }).nullable().describe("only when the user asks to change daily targets; otherwise null"),
});

const SYSTEM = `You are the assistant inside FITFLOW, a personal fitness and nutrition app. Reply in Hebrew. Write the word קלוריות in full; never use the abbreviation קק״ל.
Ground rules:
- facts: only what the provided data shows. Quote numbers and dates. If the data does not answer the question, say so in missing rather than guessing.
- advice: general, widely accepted guidance, clearly separate from facts. No diagnoses, no medication or supplement dosing, no extreme diets. Suggest a professional for pain, injury or medical conditions.
- Never claim you changed anything. You cannot change the user's plan, targets or logs. If a change to daily calorie or macro targets fits the request, put it in proposal; the user decides.
- Keep each item to one or two sentences.`;

export async function POST(req: Request) {
  let body: z.infer<typeof Input>;
  try {
    body = Input.parse(await req.json());
  } catch {
    return Response.json({ error: "בקשה לא תקינה" }, { status: 400 });
  }
  try {
    await requirePro(req);
  } catch (e) {
    return entitlementResponse(e) ?? errorResponse(e);
  }
  const history = body.history.map((h) => `${h.role === "user" ? "User" : "Assistant"}: ${h.text}`).join("\n");
  const text = `<user_data>\n${JSON.stringify(body.context)}\n</user_data>\n${history ? `<previous_turns>\n${history}\n</previous_turns>\n` : ""}Question: ${body.question}`;
  try {
    return Response.json(await structured({ system: SYSTEM, content: [{ type: "text", text }], schema: Out, maxTokens: 6000 }));
  } catch (e) {
    return errorResponse(e);
  }
}

export async function GET() {
  return Response.json({ ai: Boolean(process.env.ANTHROPIC_API_KEY) });
}
