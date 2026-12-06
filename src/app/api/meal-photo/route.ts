import { z } from "zod";
import { errorResponse, structured } from "@/lib/server/claude";
import { entitlementResponse, requirePro } from "@/lib/server/entitlement";

/*
 * FITFLOW Pro: estimates what is on a plate from one photo. Every value is an
 * estimate from the picture, returned per item with the assumed weight, so the
 * app can show it as such and let the user correct portions before logging.
 *
 * Env: AI_MEAL_MODEL overrides the model (default claude-opus-5-5).
 */

export const maxDuration = 60;

const MAX_BYTES = 5 * 1024 * 1024;

const Input = z.object({
  image: z.object({ data: z.string().min(1), media_type: z.enum(["image/jpeg", "image/png", "image/webp"]) }),
  note: z.string().max(300).optional(),
});

const Out = z.object({
  is_food: z.boolean().describe("false when the photo does not show food or drink"),
  items: z.array(z.object({
    name: z.string().describe("short Hebrew name of the food as an Israeli would write it in a food diary"),
    grams: z.number().describe("estimated edible weight in grams (ml for drinks)"),
    calories: z.number(),
    protein_g: z.number(),
    carbs_g: z.number(),
    fat_g: z.number(),
    confidence: z.enum(["low", "medium", "high"]).describe("how sure the identification and portion are"),
  })),
  notes: z.array(z.string()).describe("short Hebrew notes on what is uncertain, e.g. hidden oil or sauce; at most 3"),
});

const SYSTEM = `You estimate the nutrition of a meal from one photo for a Hebrew-speaking user in Israel. Write the word קלוריות in full; never use the abbreviation קק״ל.
- List each distinct food or drink you can see as its own item. Do not invent items that are not visible.
- Estimate the portion from visual cues (plate size, cutlery, hands, packaging). Give grams, then calories and macros for that portion using standard nutrition values.
- Account for visible cooking fat, sauces and dressings; if they are likely but not visible, say so in notes rather than adding them as items.
- Use common Israeli names (e.g. "שניצל", "אורז לבן", "סלט ירקות", "חומוס", "פיתה").
- If the user adds a note (for example "חצי מנה" or "בלי שמן"), apply it.
- If the photo shows no food, set is_food to false and return no items.
- Be honest about uncertainty with confidence; never claim precision you do not have.`;

export async function POST(req: Request) {
  let body: z.infer<typeof Input>;
  try {
    body = Input.parse(await req.json());
  } catch {
    return Response.json({ error: "בקשה לא תקינה" }, { status: 400 });
  }
  if ((body.image.data.length * 3) / 4 > MAX_BYTES) return Response.json({ error: "התמונה גדולה מדי" }, { status: 413 });
  try {
    await requirePro(req);
  } catch (e) {
    return entitlementResponse(e) ?? errorResponse(e);
  }
  try {
    const out = await structured({
      system: SYSTEM,
      content: [
        { type: "image", source: { type: "base64", media_type: body.image.media_type, data: body.image.data } },
        { type: "text", text: body.note ? `User note: ${body.note}` : "Estimate this meal." },
      ],
      schema: Out,
      maxTokens: 4000,
      model: process.env.AI_MEAL_MODEL || undefined,
      effort: "low",
    });
    return Response.json(out);
  } catch (e) {
    return errorResponse(e);
  }
}
