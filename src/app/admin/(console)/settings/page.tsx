import type { Metadata } from "next";
import { Suspense } from "react";
import { loadSettings } from "@/lib/admin/data";
import { formatDateTime } from "@/lib/admin/format";
import { can } from "@/lib/admin/permissions";
import { TestNotificationButton } from "../subscriptions/sub-tools";
import { Badge, Card, DescList, Ltr, PageHeader, PageSkeleton } from "../../_ui/ui";
import { AiForm, AllowlistForm, AppVersionForm, MaintenanceForm, PricingForm, SupportForm } from "./settings-forms";

export const metadata: Metadata = { title: "הגדרות" };

export default function SettingsPage() {
  return (
    <Suspense fallback={<PageSkeleton title="הגדרות" />}>
      <SettingsView />
    </Suspense>
  );
}

function Updated({ at }: { at: string | null }) {
  return at ? <span className="text-[12px] text-a-fg3">עודכן {formatDateTime(at)}</span> : null;
}

async function SettingsView() {
  const { settings: s, apple, role } = await loadSettings();
  const manage = can(role, "settings.manage");
  const pricing = can(role, "settings.pricing");
  return (
    <>
      <PageHeader title="הגדרות" description="הגדרות שהאפליקציה קוראת מהשרת. שינוי נכנס לתוקף תוך חצי דקה בערך." />
      <div className="grid gap-4 xl:grid-cols-2">
        <Card title="מצב תחזוקה" actions={<Updated at={s.maintenance.updated_at} />} tone={s.maintenance.value.active ? "danger" : undefined}>
          {s.maintenance.value.active && (
            <p className="mb-4">
              <Badge tone="danger">פעיל עכשיו</Badge>
            </p>
          )}
          <MaintenanceForm initial={s.maintenance.value} canEdit={manage} />
        </Card>
        <Card title="גרסת אפליקציה" actions={<Updated at={s.app_version.updated_at} />}>
          <AppVersionForm initial={s.app_version.value} canEdit={manage} />
        </Card>
        <Card title="מחירים לחישוב הכנסה" description="משמשים רק להערכת ההכנסה בסקירה. המחיר בפועל נקבע ב-App Store Connect." actions={<Updated at={s.pricing.updated_at} />}>
          <PricingForm initial={s.pricing.value} canEdit={pricing} />
        </Card>
        <Card title="מכסת AI יומית" actions={<Updated at={s.ai.updated_at} />}>
          <AiForm initial={s.ai.value} canEdit={pricing} />
        </Card>
        <Card title="תמיכה" actions={<Updated at={s.support.updated_at} />}>
          <SupportForm initial={s.support.value} canEdit={manage} />
        </Card>
        <Card title="קישורים מותרים במבצעים" actions={<Updated at={s.promotions.updated_at} />}>
          <AllowlistForm initial={s.promotions.value} canEdit={manage} />
        </Card>
        <Card title="App Store" className="xl:col-span-2" actions={manage ? <TestNotificationButton /> : undefined}>
          <DescList
            items={[
              ["כתובת להתראות (V2) ב-App Store Connect", <Ltr key="u" className="font-mono text-[13px]">/api/apple/notifications</Ltr>],
              ["מפתח In-App Purchase מוגדר", apple.iapConfigured ? <Badge key="k" tone="ok">כן</Badge> : <Badge key="k" tone="warn">לא</Badge>],
              ["מזהה האפליקציה (APPLE_APP_ID) מוגדר", apple.appIdConfigured ? <Badge key="a" tone="ok">כן</Badge> : <Badge key="a" tone="warn">לא</Badge>],
              ["קבלת התראות Sandbox", apple.acceptSandbox ? "כן" : "לא"],
            ]}
          />
          <p className="mt-4 text-[12.5px] text-a-fg3">
            המפתח מוגדר במשתני הסביבה בשרת: <Ltr className="font-mono">APPLE_IAP_KEY_ID</Ltr>, <Ltr className="font-mono">APPLE_IAP_ISSUER_ID</Ltr>, <Ltr className="font-mono">APPLE_IAP_PRIVATE_KEY</Ltr>.
          </p>
        </Card>
      </div>
    </>
  );
}
