"use client";

import { useState } from "react";
import { NutritionAnalytics } from "@/components/nutrition/NutritionAnalytics";
import { PlanView } from "@/components/nutrition/PlanView";
import { TodayLog } from "@/components/nutrition/TodayLog";
import { PageHeader, Segmented } from "@/components/ui";

export default function NutritionPage() {
  const [tab, setTab] = useState<"today" | "plan" | "stats">("today");
  return (
    <>
      <PageHeader title="תזונה" />
      <Segmented value={tab} onChange={setTab} className="mb-5" options={[{ value: "today", label: "יומן" }, { value: "plan", label: "התפריט" }, { value: "stats", label: "ניתוח" }]} />
      {tab === "today" ? <TodayLog /> : tab === "plan" ? <PlanView /> : <NutritionAnalytics />}
    </>
  );
}
