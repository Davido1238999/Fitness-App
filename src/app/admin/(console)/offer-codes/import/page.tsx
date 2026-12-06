import type { Metadata } from "next";
import { forbidden } from "next/navigation";
import { Suspense } from "react";
import { loadShell } from "@/lib/admin/data";
import { can } from "@/lib/admin/permissions";
import { PageHeader, PageSkeleton } from "../../../_ui/ui";
import { ImportForm } from "./import-form";

export const metadata: Metadata = { title: "ייבוא אצווה" };

export default function ImportPage() {
  return (
    <Suspense fallback={<PageSkeleton title="ייבוא אצווה" />}>
      <Gate />
    </Suspense>
  );
}

async function Gate() {
  const { admin } = await loadShell();
  if (!can(admin.role, "codes.manage")) forbidden();
  return (
    <>
      <PageHeader
        back={{ href: "/admin/offer-codes", label: "קודי הטבה" }}
        title="ייבוא אצווה"
        description="ב-App Store Connect: האפליקציה ← מנויים ← הקבוצה ← קודי הטבה. יוצרים הצעה, מפיקים קודים ומורידים את קובץ ה-CSV."
      />
      <ImportForm />
    </>
  );
}
