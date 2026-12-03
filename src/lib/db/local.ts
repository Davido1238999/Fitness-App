import { openDB, type IDBPDatabase } from "idb";
import { TABLES, type Profile, type Snapshot, type TableName, type Tables } from "../types";
import { emptySnapshot, type DataAdapter } from "./adapter";

const DB_NAME = "fitflow";
const DB_VERSION = 1;

/** Stores everything in this browser's IndexedDB. Used when Supabase is not configured. */
export class LocalAdapter implements DataAdapter {
  readonly kind = "local" as const;
  private dbp: Promise<IDBPDatabase>;
  private urls = new Map<string, string>();

  constructor() {
    this.dbp = openDB(DB_NAME, DB_VERSION, {
      upgrade(db) {
        for (const t of TABLES) if (!db.objectStoreNames.contains(t)) db.createObjectStore(t, { keyPath: "id" });
        if (!db.objectStoreNames.contains("profile")) db.createObjectStore("profile", { keyPath: "id" });
        if (!db.objectStoreNames.contains("photos")) db.createObjectStore("photos");
      },
    });
  }

  async loadAll(): Promise<Snapshot> {
    const db = await this.dbp;
    const snap = emptySnapshot();
    const tx = db.transaction([...TABLES, "profile"], "readonly");
    await Promise.all(
      TABLES.map(async (t) => {
        (snap as Record<string, unknown>)[t] = await tx.objectStore(t).getAll();
      }),
    );
    const profiles = (await tx.objectStore("profile").getAll()) as Profile[];
    snap.profile = profiles[0] ?? null;
    await tx.done;
    return snap;
  }

  async saveProfile(profile: Profile) {
    const db = await this.dbp;
    await db.put("profile", profile);
  }

  async upsert<T extends TableName>(table: T, rows: Tables[T][]) {
    if (!rows.length) return;
    const db = await this.dbp;
    const tx = db.transaction(table, "readwrite");
    await Promise.all(rows.map((r) => tx.store.put(r)));
    await tx.done;
  }

  async remove<T extends TableName>(table: T, ids: string[]) {
    if (!ids.length) return;
    const db = await this.dbp;
    const tx = db.transaction(table, "readwrite");
    await Promise.all(ids.map((id) => tx.store.delete(id)));
    await tx.done;
  }

  async uploadPhoto(file: Blob, path: string) {
    const db = await this.dbp;
    await db.put("photos", file, path);
    return path;
  }

  async photoUrl(path: string) {
    const cached = this.urls.get(path);
    if (cached) return cached;
    const db = await this.dbp;
    const blob = (await db.get("photos", path)) as Blob | undefined;
    if (!blob) throw new Error("התמונה לא נמצאה במכשיר הזה");
    const url = URL.createObjectURL(blob);
    this.urls.set(path, url);
    return url;
  }

  async deletePhoto(path: string) {
    const db = await this.dbp;
    await db.delete("photos", path);
    const url = this.urls.get(path);
    if (url) URL.revokeObjectURL(url);
    this.urls.delete(path);
  }

  /** Used by the profile screen's export / wipe tools. */
  async wipe() {
    const db = await this.dbp;
    const stores = [...TABLES, "profile", "photos"] as const;
    const tx = db.transaction(stores as unknown as string[], "readwrite");
    await Promise.all(stores.map((s) => tx.objectStore(s).clear()));
    await tx.done;
  }
}
