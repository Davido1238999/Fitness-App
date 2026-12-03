"use client";

import { useEffect, useState } from "react";
import { today } from "./dates";
import { useApp } from "./store";
import type { Snapshot } from "./types";

/** Re-renders every `ms` so time-based status (due, overdue) stays current. */
export function useNow(ms = 30_000) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}

export function useToday() {
  const now = useNow(60_000);
  void now;
  return today();
}

/** The whole data snapshot. Fine for a single user's data. */
export function useSnapshot(): Snapshot {
  return useApp() as unknown as Snapshot;
}
