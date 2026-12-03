"use client";

import { create } from "zustand";
import type { DataAdapter } from "./db/adapter";
import { emptySnapshot } from "./db/adapter";
import type { Profile, Snapshot, TableName, Tables } from "./types";
import { uid } from "./ids";

export interface Toast {
  id: string;
  kind: "info" | "success" | "error";
  text: string;
  action?: { label: string; run: () => void };
}

interface AppState extends Snapshot {
  status: "idle" | "loading" | "ready" | "error";
  error: string | null;
  adapter: DataAdapter | null;
  toasts: Toast[];
  init(adapter: DataAdapter): Promise<void>;
  reset(): void;
  saveProfile(p: Profile): Promise<void>;
  upsert<T extends TableName>(table: T, rows: Tables[T] | Tables[T][]): Promise<boolean>;
  remove<T extends TableName>(table: T, ids: string | string[]): Promise<boolean>;
  toast(t: Omit<Toast, "id">): void;
  dismiss(id: string): void;
}

/**
 * Single source of truth on the client. Writes are optimistic: the UI
 * updates at once and rolls back with an error toast if the backend refuses.
 */
export const useApp = create<AppState>((set, get) => ({
  ...emptySnapshot(),
  status: "idle",
  error: null,
  adapter: null,
  toasts: [],

  async init(adapter) {
    set({ status: "loading", adapter, error: null });
    try {
      const snap = await adapter.loadAll();
      set({ ...snap, status: "ready" });
    } catch (e) {
      set({ status: "error", error: e instanceof Error ? e.message : String(e) });
    }
  },

  reset() {
    set({ ...emptySnapshot(), status: "idle", adapter: null, error: null });
  },

  async saveProfile(p) {
    const prev = get().profile;
    const next = { ...p, updated_at: new Date().toISOString() };
    set({ profile: next });
    try {
      await get().adapter!.saveProfile(next);
    } catch (e) {
      set({ profile: prev });
      get().toast({ kind: "error", text: `הפרופיל לא נשמר: ${msg(e)}` });
      throw e;
    }
  },

  async upsert(table, rowOrRows) {
    const rows = (Array.isArray(rowOrRows) ? rowOrRows : [rowOrRows]) as Tables[typeof table][];
    const prev = get()[table] as Tables[typeof table][];
    const byId = new Map(prev.map((r) => [(r as { id: string }).id, r]));
    for (const r of rows) byId.set((r as { id: string }).id, r);
    set({ [table]: [...byId.values()] } as Partial<AppState>);
    try {
      await get().adapter!.upsert(table, rows);
      return true;
    } catch (e) {
      set({ [table]: prev } as Partial<AppState>);
      get().toast({ kind: "error", text: `השמירה נכשלה: ${msg(e)}` });
      return false;
    }
  },

  async remove(table, idOrIds) {
    const ids = Array.isArray(idOrIds) ? idOrIds : [idOrIds];
    const prev = get()[table] as Tables[typeof table][];
    const drop = new Set(ids);
    set({ [table]: prev.filter((r) => !drop.has((r as { id: string }).id)) } as Partial<AppState>);
    try {
      await get().adapter!.remove(table, ids);
      return true;
    } catch (e) {
      set({ [table]: prev } as Partial<AppState>);
      get().toast({ kind: "error", text: `המחיקה נכשלה: ${msg(e)}` });
      return false;
    }
  },

  toast(t) {
    const id = uid();
    set({ toasts: [...get().toasts, { ...t, id }] });
    setTimeout(() => get().dismiss(id), t.action ? 7000 : 3800);
  },
  dismiss(id) {
    set({ toasts: get().toasts.filter((t) => t.id !== id) });
  },
}));

function msg(e: unknown) {
  return e instanceof Error ? e.message : String(e);
}

/** Shorthand for components that need the current user id when creating rows. */
export function userId(): string {
  return useApp.getState().profile?.id ?? "local";
}
