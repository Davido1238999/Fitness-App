"use client";

import clsx from "clsx";
import { useEffect, useState } from "react";
import { BodyTab } from "@/components/progress/BodyTab";
import { HabitsTab } from "@/components/progress/HabitsTab";
import { InsightsTab } from "@/components/progress/InsightsTab";
import { JourneyTab } from "@/components/progress/JourneyTab";
import { PhotosTab } from "@/components/progress/PhotosTab";
import { StrengthTab } from "@/components/progress/StrengthTab";
import { PageHeader } from "@/components/ui";

const TABS = [
  { v: "body", l: "גוף" },
  { v: "strength", l: "כוח" },
  { v: "insights", l: "ניתוח אימונים" },
  { v: "photos", l: "תמונות" },
  { v: "journey", l: "המסע" },
  { v: "habits", l: "הרגלים" },
] as const;
type Tab = (typeof TABS)[number]["v"];

export default function ProgressPage() {
  const [tab, setTab] = useState<Tab>("body");
  useEffect(() => {
    const t = new URLSearchParams(location.search).get("tab") as Tab | null;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time sync from the URL/browser on mount
    if (t && TABS.some((x) => x.v === t)) setTab(t);
  }, []);
  return (
    <>
      <PageHeader title="התקדמות" />
      <div role="tablist" className="scrollbar-none -mx-4 mb-5 flex gap-1.5 overflow-x-auto px-4">
        {TABS.map((t) => (
          <button key={t.v} role="tab" aria-selected={tab === t.v} onClick={() => setTab(t.v)} className={clsx("h-9 shrink-0 rounded-full px-4 text-sm font-medium transition", tab === t.v ? "bg-fg text-bg" : "bg-s1 text-fg2 hover:text-fg")}>
            {t.l}
          </button>
        ))}
      </div>
      {tab === "body" ? <BodyTab /> : tab === "strength" ? <StrengthTab /> : tab === "insights" ? <InsightsTab /> : tab === "photos" ? <PhotosTab /> : tab === "journey" ? <JourneyTab /> : <HabitsTab />}
    </>
  );
}
