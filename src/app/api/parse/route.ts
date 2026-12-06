import { z } from "zod";
import { errorResponse, structured } from "@/lib/server/claude";
import { entitlementResponse, requirePro } from "@/lib/server/entitlement";

/*
 * Turns a menu or a workout plan (text, PDF or photo) into structured data.
 * The model only transcribes: nutrition values that are not written in the
 * source come back as null and are never estimated here. The client then
 * fills gaps from the USDA reference table and marks them as estimates.
 */

const MAX_BYTES = 12 * 1024 * 1024;

const Input = z.object({
  kind: z.enum(["menu", "workout"]),
  text: z.string().max(60_000).optional(),
  file: z.object({ data: z.string(), media_type: z.enum(["application/pdf", "image/jpeg", "image/png", "image/webp", "image/gif"]) }).optional(),
});

const num = z.number().nullable();
const MenuOut = z.object({
  meals: z.array(z.object({
    name: z.string(),
    time: z.string().nullable().describe("HH:MM if stated, otherwise null"),
    items: z.array(z.object({
      name: z.string(),
      quantity: z.number(),
      unit: z.enum(["g", "ml", "unit", "slice", "tbsp", "tsp", "cup"]),
      grams: num.describe("weight in grams when stated or when the unit is g"),
      calories: num, protein_g: num, carbs_g: num, fat_g: num,
    })),
  })),
  notes: z.array(z.string()).describe("anything in the source that could not be placed, such as instructions or alternatives"),
});

const WorkoutOut = z.object({
  days: z.array(z.object({
    name: z.string(),
    weekday: z.number().int().min(0).max(6).nullable().describe("0 = Sunday. null when the source does not tie it to a day"),
    time: z.string().nullable().describe("HH:MM if the source states a time for this day, otherwise null"),
    is_rest: z.boolean(),
    exercises: z.array(z.object({
      name: z.string().describe("exercise name exactly as written"),
      name_en: z.string().nullable().describe("standard English name if you recognise the exercise, else null"),
      sets: z.number().int(),
      reps: z.string(),
      weight_kg: num,
      rest_sec: num,
    })),
  })),
  notes: z.array(z.string()),
});

const SYSTEM_MENU = `You transcribe a personal nutrition plan into structured data. The user is Hebrew-speaking; keep Hebrew names as written.
Rules:
- Transcribe only. Never invent foods, quantities or meals that are not in the source.
- Nutrition values (calories, protein_g, carbs_g, fat_g): copy them only when the source states them for that item. Otherwise return null. Do not estimate.
- If the source gives several alternative options for one slot, use the first option for the item and list the others in notes.
- time: only if stated.
- Every food line under a meal heading is one entry in that meal's items. A meal with no items is a transcription error.`;

const SYSTEM_WORKOUT = `You transcribe a personal workout plan into structured data. Keep exercise names as written (Hebrew or English).
Rules:
- Transcribe only. Never add exercises, sets or days that are not in the source.
- reps is a string such as "8-10" or "12". sets defaults to 3 only if the source clearly lists the exercise without sets; mention that in notes.
- weekday: 0 = Sunday … 6 = Saturday, only if the source names the day. A day labelled A/B/C without a weekday gets null.
- time: HH:MM only if the source states when the workout happens, otherwise null.
- Every line under a day heading that names an exercise is one entry in that day's exercises, in order. A training day with an empty exercises list is a transcription error.`;

export async function POST(req: Request) {
  let body: z.infer<typeof Input>;
  try {
    body = Input.parse(await req.json());
  } catch {
    return Response.json({ error: "בקשה לא תקינה" }, { status: 400 });
  }
  if (!body.text && !body.file) return Response.json({ error: "לא נשלח תוכן" }, { status: 400 });
  try {
    await requirePro(req);
  } catch (e) {
    return entitlementResponse(e) ?? errorResponse(e);
  }
  if (body.file && (body.file.data.length * 3) / 4 > MAX_BYTES) return Response.json({ error: "הקובץ גדול מ-12MB" }, { status: 413 });

  const content: Parameters<typeof structured>[0]["content"] = [];
  if (body.file) {
    content.push(
      body.file.media_type === "application/pdf"
        ? { type: "document", source: { type: "base64", media_type: "application/pdf", data: body.file.data } }
        : { type: "image", source: { type: "base64", media_type: body.file.media_type, data: body.file.data } },
    );
  }
  content.push({ type: "text", text: body.text ? `Source:\n${body.text}` : "Transcribe the attached document." });

  // A day or meal that came back empty is a dropped transcription, not a real result: try once more.
  const run = () => body.kind === "menu"
    ? structured({ system: SYSTEM_MENU, content, schema: MenuOut, maxTokens: 12000 })
    : structured({ system: SYSTEM_WORKOUT, content, schema: WorkoutOut, maxTokens: 12000 });
  const incomplete = (o: Awaited<ReturnType<typeof run>>) =>
    "meals" in o ? o.meals.some((m) => !m.items.length) : o.days.some((d) => !d.is_rest && !d.exercises.length);
  try {
    let out = await run();
    if (incomplete(out)) out = await run();
    return Response.json(out);
  } catch (e) {
    return errorResponse(e);
  }
}
