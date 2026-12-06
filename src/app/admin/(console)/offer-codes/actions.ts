"use server";

import { ActionFailure, run, type ActionState } from "@/lib/admin/action";
import { parseAppleCodes, toCsv } from "@/lib/admin/csv";
import { getRepo } from "@/lib/admin/repo";
import { AddCodes, AssignOfferCode, BatchIdOnly, ExportCodes, ImportBatch, RevealCode, VoidRemaining } from "@/lib/admin/schemas";

/* Offer-code batches (codes are created in App Store Connect and imported here). */

const CSV_REASONS: Record<string, string> = {
  empty: "לא נמצאו קודים בקובץ.",
  too_many: "יותר מ-50,000 קודים בקובץ אחד.",
  too_large: "הקובץ גדול מ-3MB.",
  too_many_invalid: "יותר מ-2% מהשורות לא תקינות.",
};

async function readCodes(file: File): Promise<string[]> {
  const parsed = parseAppleCodes(await file.text());
  if (!parsed.ok) {
    const lines = parsed.invalidLines.length ? ` שורות: ${parsed.invalidLines.join(", ")}` : "";
    const message = (CSV_REASONS[parsed.reason] ?? "הקובץ לא תקין.") + lines;
    throw new ActionFailure("csv_invalid", message, { file: [message] });
  }
  return parsed.codes;
}

export async function importBatch(
  _prev: ActionState,
  fd: FormData,
): Promise<ActionState<{ batch_id: string; inserted: number; duplicates: number }>> {
  return run(
    "codes.manage",
    ImportBatch,
    fd,
    async (admin, i) => {
      const codes = await readCodes(i.file);
      return (await getRepo()).importOfferCodes(
        admin,
        {
          label: i.label,
          description: i.description ?? null,
          kind: i.kind,
          product_id: i.productId,
          offer_reference: i.offerReference,
          benefit: i.benefit,
          offer_period: i.offerPeriod ?? null,
          environment: i.environment,
          codes_expire_at: i.codesExpireAt ?? null,
        },
        codes,
      );
    },
    { limits: [{ bucket: "import", max: 20, windowSec: 3600 }] },
  );
}

export async function addCodes(_prev: ActionState, fd: FormData): Promise<ActionState<{ inserted: number; duplicates: number }>> {
  return run(
    "codes.manage",
    AddCodes,
    fd,
    async (admin, i) => (await getRepo()).addOfferCodes(admin, i.batchId, await readCodes(i.file)),
    { limits: [{ bucket: "import", max: 20, windowSec: 3600 }] },
  );
}

/** Marks N available codes as exported and returns them as a CSV for the browser to download. */
export async function exportCodes(_prev: ActionState, fd: FormData): Promise<ActionState<{ filename: string; csv: string; count: number }>> {
  return run(
    "codes.manage",
    ExportCodes,
    fd,
    async (admin, i) => {
      const codes = await (await getRepo()).exportOfferCodes(admin, i.batchId, i.count);
      const stamp = new Date().toISOString().slice(0, 10);
      return { filename: `fitflow-codes-${stamp}.csv`, csv: toCsv([["code"], ...codes.map((c) => [c])]), count: codes.length };
    },
    { limits: [{ bucket: "export", max: 10, windowSec: 3600 }] },
  );
}

/** The codes already marked exported, as a CSV again (the first download may never have arrived). Audited. */
export async function redownloadExported(_prev: ActionState, fd: FormData): Promise<ActionState<{ filename: string; csv: string; count: number }>> {
  return run(
    "codes.manage",
    BatchIdOnly,
    fd,
    async (admin, i) => {
      const codes = await (await getRepo()).exportedOfferCodes(admin, i.batchId);
      const stamp = new Date().toISOString().slice(0, 10);
      return { filename: `fitflow-codes-exported-${stamp}.csv`, csv: toCsv([["code"], ...codes.map((c) => [c])]), count: codes.length };
    },
    { noRefresh: true, limits: [{ bucket: "export", max: 10, windowSec: 3600 }] },
  );
}

/** Shows one plaintext code (audited). An available one-time code leaves the pool as exported. */
export async function revealCode(_prev: ActionState, fd: FormData): Promise<ActionState<{ code: string }>> {
  return run("codes.reveal", RevealCode, fd, async (admin, i) => ({ code: await (await getRepo()).revealOfferCode(admin, i.codeId) }), {
    limits: [{ bucket: "reveal", max: 30, windowSec: 3600 }],
    successMessage: "הפעולה נרשמה ביומן.",
  });
}

export async function voidRemaining(_prev: ActionState, fd: FormData): Promise<ActionState<{ count: number }>> {
  return run("codes.manage", VoidRemaining, fd, async (admin, i) => ({ count: await (await getRepo()).voidOfferCodes(admin, i.batchId, i.reason) }));
}

export async function archiveBatch(_prev: ActionState, fd: FormData): Promise<ActionState<null>> {
  return run("codes.manage", BatchIdOnly, fd, async (admin, i) => {
    await (await getRepo()).archiveOfferBatch(admin, i.batchId);
    return null;
  });
}

/** Same as users/actions assignOfferCode, for the batch page ("הקצאה למשתמש"). */
export async function assignFromBatch(
  _prev: ActionState,
  fd: FormData,
): Promise<ActionState<{ assignment_id: string; code_masked: string }>> {
  return run(
    "codes.assign",
    AssignOfferCode,
    fd,
    async (admin, i) => (await getRepo()).assignOfferCode(admin, i.userId, i.batchId, i.note ?? null),
    { limits: [{ bucket: "assign", max: 30, windowSec: 3600 }], successMessage: "הקוד הוקצה. הוא יוצג למשתמש בפתיחה הבאה של האפליקציה." },
  );
}
