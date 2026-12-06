/*
 * CSV helpers for offer codes and exports. Pure; safe in client components (the import
 * screen previews a file before upload with the same parser the server uses).
 */

export const CODE_RE = /^[A-Z0-9]{4,64}$/;
export const MAX_CODES = 50_000;
export const MAX_CSV_BYTES = 3 * 1024 * 1024;
const HEADER_WORDS = new Set(["CODE", "CODES", "OFFERCODE", "OFFERCODES", "קוד", "קודים"]);

/** A first line is a header only when it reads like one: a known header word, or text with a space in it. */
function isHeader(cell: string): boolean {
  return HEADER_WORDS.has(cell.replace(/[\s_-]+/g, "")) || /\s/.test(cell);
}

export type ParsedCodes =
  | { ok: true; codes: string[]; total: number; duplicates: number; invalid: number; invalidLines: number[] }
  | { ok: false; reason: "empty" | "too_many" | "too_large" | "too_many_invalid"; total: number; invalid: number; invalidLines: number[] };

function firstCell(line: string): string {
  const t = line.trim();
  if (t.startsWith('"')) {
    const end = t.indexOf('"', 1);
    return end > 0 ? t.slice(1, end) : t.slice(1);
  }
  const i = t.search(/[,;\t]/);
  return i >= 0 ? t.slice(0, i) : t;
}

/** Parses an App Store Connect offer-code CSV/TXT: first column, optional header, BOM, CRLF. */
export function parseAppleCodes(text: string): ParsedCodes {
  if (text.length > MAX_CSV_BYTES) return { ok: false, reason: "too_large", total: 0, invalid: 0, invalidLines: [] };
  const lines = text.replace(/^\uFEFF/, "").split(/\r\n|\r|\n/);
  const seen = new Set<string>();
  const codes: string[] = [];
  const invalidLines: number[] = [];
  let invalid = 0;
  let total = 0;
  let duplicates = 0;
  let first = true;
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    if (!raw.trim()) continue;
    const cell = firstCell(raw).trim().toUpperCase();
    const isFirst = first;
    first = false;
    if (!CODE_RE.test(cell)) {
      // Anything else that is not a code counts as invalid, including on the first line.
      if (isFirst && isHeader(cell)) continue;
      total++;
      invalid++;
      if (invalidLines.length < 20) invalidLines.push(i + 1);
      continue;
    }
    if (isFirst && isHeader(cell)) continue;
    total++;
    if (seen.has(cell)) {
      duplicates++;
      continue;
    }
    seen.add(cell);
    codes.push(cell);
    if (codes.length > MAX_CODES) return { ok: false, reason: "too_many", total, invalid, invalidLines };
  }
  if (total === 0) return { ok: false, reason: "empty", total, invalid, invalidLines };
  if (invalid / total > 0.02) return { ok: false, reason: "too_many_invalid", total, invalid, invalidLines };
  return { ok: true, codes, total, duplicates, invalid, invalidLines };
}

/** Escapes one cell: neutralizes spreadsheet formulas and quotes when needed. */
export function csvCell(v: unknown): string {
  let s = v === null || v === undefined ? "" : typeof v === "object" ? JSON.stringify(v) : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(rows: readonly (readonly unknown[])[]): string {
  return "\uFEFF" + rows.map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}
