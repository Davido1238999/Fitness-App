/*
 * Date helpers for form fields. The console shows and edits times in Israel time
 * (Asia/Jerusalem) on both server and client, so rendering is deterministic (no
 * hydration mismatch) whatever the browser's time zone is.
 */
export const TZ = "Asia/Jerusalem";

const fmt = new Intl.DateTimeFormat("en-US", {
  timeZone: TZ,
  hourCycle: "h23",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});

/** Offset of Israel time from UTC at an instant, in ms. */
function offsetAt(ms: number): number {
  const parts = fmt.formatToParts(new Date(ms));
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  return Date.UTC(get("year"), get("month") - 1, get("day"), get("hour") % 24, get("minute"), get("second")) - (ms - (ms % 1000));
}

/** ISO instant → "YYYY-MM-DDTHH:mm" wall time in Israel (for <input type="datetime-local">). */
export function isoToLocal(iso: string | null | undefined): string {
  if (!iso) return "";
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return "";
  return new Date(ms + offsetAt(ms)).toISOString().slice(0, 16);
}

/** "YYYY-MM-DDTHH:mm" Israel wall time → ISO instant (UTC). Empty → "". */
export function localToIso(local: string | null | undefined): string {
  if (!local) return "";
  const guess = Date.parse(`${local.length === 10 ? `${local}T00:00` : local}:00Z`);
  if (Number.isNaN(guess)) return "";
  const first = guess - offsetAt(guess);
  return new Date(guess - offsetAt(first)).toISOString();
}

/** Start of the calendar day AFTER "YYYY-MM-DD" in Israel, as an ISO instant (exclusive end bound; DST-safe). */
export function endOfLocalDayIso(date: string | null | undefined): string {
  if (!date) return "";
  const ms = Date.parse(`${date}T00:00:00Z`);
  if (Number.isNaN(ms)) return "";
  return localToIso(new Date(ms + 86_400_000).toISOString().slice(0, 10));
}

/** "YYYY-MM-DD" date in Israel for an instant. */
export function isoToLocalDate(iso: string | null | undefined): string {
  return isoToLocal(iso).slice(0, 10);
}
