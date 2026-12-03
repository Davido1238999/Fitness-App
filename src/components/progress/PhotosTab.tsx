"use client";

import { Camera, Lock, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { formatDateHe, today } from "@/lib/dates";
import { uid } from "@/lib/ids";
import { useApp, userId } from "@/lib/store";
import type { ProgressPhoto } from "@/lib/types";
import { Button, Card, Chip, EmptyState, Field, Segmented, Sheet } from "../ui";

const POSE_HE = { front: "חזית", side: "צד", back: "גב" };

/** Downscale on the device before storing: keeps uploads small and strips EXIF (location). */
async function prepare(file: File): Promise<Blob> {
  const bmp = await createImageBitmap(file);
  const max = 1600;
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * k);
  c.height = Math.round(bmp.height * k);
  c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("עיבוד התמונה נכשל"))), "image/jpeg", 0.85));
}

export function usePhotoUrl(path: string | null) {
  const adapter = useApp((s) => s.adapter);
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    if (!path || !adapter) return;
    adapter.photoUrl(path).then((u) => live && setUrl(u)).catch(() => live && setUrl(null));
    return () => { live = false; };
  }, [path, adapter]);
  return url;
}

function Photo({ p, className }: { p: ProgressPhoto; className?: string }) {
  const url = usePhotoUrl(p.storage_path);
  // eslint-disable-next-line @next/next/no-img-element
  return url ? <img src={url} alt={`תמונת התקדמות ${POSE_HE[p.pose]} ${p.date}`} className={className} /> : <div className={`animate-pulse bg-s2 ${className}`} />;
}

export function PhotosTab() {
  const s = useApp();
  const fileRef = useRef<HTMLInputElement>(null);
  const [pose, setPose] = useState<ProgressPhoto["pose"]>("front");
  const [date, setDate] = useState(today());
  const [busy, setBusy] = useState(false);
  const [view, setView] = useState<ProgressPhoto | null>(null);
  const [cmp, setCmp] = useState<string[]>([]);
  const [split, setSplit] = useState(50);
  const photos = [...s.progress_photos].sort((a, b) => b.date.localeCompare(a.date));

  async function upload(f: File) {
    setBusy(true);
    try {
      const blob = await prepare(f);
      const path = await s.adapter!.uploadPhoto(blob, `${date}_${pose}_${uid().slice(0, 8)}.jpg`);
      await s.upsert("progress_photos", { id: uid(), user_id: userId(), date, storage_path: path, pose, notes: null });
    } catch (e) {
      s.toast({ kind: "error", text: e instanceof Error ? e.message : "ההעלאה נכשלה" });
    } finally {
      setBusy(false);
    }
  }

  const pair = cmp.map((id) => photos.find((p) => p.id === id)!).filter(Boolean).sort((a, b) => a.date.localeCompare(b.date));

  return (
    <div className="space-y-4">
      <Card>
        <p className="mb-3 flex items-center gap-2 text-sm text-fg2"><Lock size={14} /> התמונות פרטיות. {s.adapter?.kind === "supabase" ? "נשמרות בדלי פרטי ונפתחות בקישור זמני." : "נשמרות רק במכשיר הזה."} מיקום ו-EXIF מוסרים לפני השמירה.</p>
        <div className="grid grid-cols-2 gap-3">
          <Field label="תאריך" type="date" dir="ltr" max={today()} value={date} onChange={(e) => setDate(e.target.value)} />
          <div>
            <span className="mb-1.5 block text-[13px] text-fg2">תנוחה</span>
            <Segmented value={pose} onChange={setPose} options={[{ value: "front", label: "חזית" }, { value: "side", label: "צד" }, { value: "back", label: "גב" }]} />
          </div>
        </div>
        <input ref={fileRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void upload(f); }} />
        <Button variant="primary" className="mt-3 w-full" loading={busy} onClick={() => fileRef.current?.click()}><Camera size={17} /> צילום או בחירת תמונה</Button>
      </Card>

      {photos.length >= 2 ? (
        <p className="text-sm text-fg2">{cmp.length < 2 ? `בחר שתי תמונות להשוואה (${cmp.length}/2)` : "השוואה לפני ואחרי"}</p>
      ) : null}
      {pair.length === 2 ? (
        <Card className="p-2">
          <div className="relative aspect-[3/4] overflow-hidden rounded-2xl bg-s2" dir="ltr">
            <Photo p={pair[1]} className="absolute inset-0 h-full w-full object-cover" />
            <div className="absolute inset-0 overflow-hidden" style={{ clipPath: `inset(0 ${100 - split}% 0 0)` }}>
              <Photo p={pair[0]} className="h-full w-full object-cover" />
            </div>
            <div className="absolute inset-y-0 w-0.5 bg-lime" style={{ left: `${split}%` }} />
            <span className="absolute left-2 top-2 rounded-full bg-black/70 px-2 py-0.5 text-xs">{formatDateHe(pair[0].date)}</span>
            <span className="absolute right-2 top-2 rounded-full bg-black/70 px-2 py-0.5 text-xs">{formatDateHe(pair[1].date)}</span>
          </div>
          <input type="range" min={0} max={100} value={split} onChange={(e) => setSplit(Number(e.target.value))} aria-label="מחוון לפני ואחרי" className="mt-3 w-full accent-[var(--color-lime)]" dir="ltr" />
          <Button size="sm" variant="ghost" onClick={() => setCmp([])}>נקה בחירה</Button>
        </Card>
      ) : null}

      {!photos.length ? <EmptyState icon={<Camera size={28} />} title="אין עדיין תמונות" text="תמונה כל שבועיים, באותה תאורה ובאותה תנוחה, מראה שינויים שהמשקל לא מראה." /> : (
        <ul className="grid grid-cols-3 gap-2">
          {photos.map((p) => (
            <li key={p.id} className="relative">
              <button className="block w-full" onClick={() => setView(p)} aria-label={`הצג תמונה מ-${p.date}`}>
                <Photo p={p} className="aspect-[3/4] w-full rounded-xl object-cover" />
              </button>
              <span className="pointer-events-none absolute bottom-1 start-1 rounded-full bg-black/70 px-1.5 text-[10px]">{formatDateHe(p.date, { day: "numeric", month: "short" })}, {POSE_HE[p.pose]}</span>
              {photos.length >= 2 ? (
                <Chip active={cmp.includes(p.id)} className="absolute end-1 top-1 h-6 px-2 text-[11px]" onClick={() => setCmp(cmp.includes(p.id) ? cmp.filter((x) => x !== p.id) : [...cmp, p.id].slice(-2))}>
                  {cmp.includes(p.id) ? "נבחר" : "השווה"}
                </Chip>
              ) : null}
            </li>
          ))}
        </ul>
      )}

      <Sheet open={!!view} onClose={() => setView(null)} title={view ? `${formatDateHe(view.date)}, ${POSE_HE[view.pose]}` : ""}>
        {view ? (
          <>
            <Photo p={view} className="w-full rounded-2xl" />
            <Button variant="danger" className="mt-4 w-full" onClick={async () => {
              try { await s.adapter!.deletePhoto(view.storage_path); } catch { /* file may already be gone */ }
              await s.remove("progress_photos", view.id);
              setCmp(cmp.filter((x) => x !== view.id));
              setView(null);
            }}><Trash2 size={16} /> מחק תמונה</Button>
          </>
        ) : null}
      </Sheet>
    </div>
  );
}
