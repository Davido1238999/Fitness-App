import Link from "next/link";
import { AUDIT_ACTION_LABELS, formatDate, formatDateTime } from "@/lib/admin/format";
import { ROLE_LABELS } from "@/lib/admin/permissions";
import type { AuditRow } from "@/lib/admin/repo/types";
import { Ltr } from "./ui";

/* Gender-neutral one-line description of an audit row: "השעיה · משתמש 1a2b3c4d · עד 12.1.2027". */

const TARGET_LABELS: Record<string, string> = {
  user: "משתמש",
  promotion: "מבצע",
  offer_batch: "אצווה",
  offer_code: "קוד",
  promo_offer: "הצעת מנוי",
  promo_grant: "זכאות",
  setting: "הגדרה",
  admin: "מנהל",
  subscription: "מנוי",
};

const SETTING_LABELS: Record<string, string> = {
  pricing: "מחירים",
  maintenance: "מצב תחזוקה",
  app_version: "גרסת אפליקציה",
  support: "תמיכה",
  promotions: "קישורים מותרים",
  ai: "מכסת AI",
};

export function targetHref(type: string, id: string | null): string | null {
  if (!id) return null;
  switch (type) {
    case "user":
      return `/admin/users/${id}`;
    case "promotion":
      return `/admin/promotions/${id}`;
    case "offer_batch":
      return `/admin/offer-codes/${id}`;
    case "promo_offer":
      return `/admin/promo-offers/${id}`;
    case "admin":
      return "/admin/admins";
    case "setting":
      return "/admin/settings";
    case "subscription":
      return "/admin/subscriptions";
    default:
      return null;
  }
}

function obj(v: unknown): Record<string, unknown> {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
}

function detail(r: AuditRow): string | null {
  const after = obj(r.after);
  switch (r.action) {
    case "account.suspended":
      return after.suspended_until ? `עד ${formatDate(String(after.suspended_until))}` : null;
    case "offer_code.assign":
      return after.label ? `"${after.label}"${after.is_free ? " · חשבון חינם" : ""}` : null;
    case "offer_codes.import":
      return after.inserted !== undefined ? `${after.inserted} קודים` : null;
    case "offer_codes.export":
    case "offer_codes.void":
      return after.count !== undefined ? `${after.count} קודים` : null;
    case "promo_offer.grant":
      return after.expires_at ? `בתוקף עד ${formatDate(String(after.expires_at))}` : null;
    case "promotion.save":
      return typeof after.internal_name === "string" ? `"${after.internal_name}"` : null;
    case "admin.upsert":
      return typeof after.role === "string" && after.role in ROLE_LABELS ? ROLE_LABELS[after.role as keyof typeof ROLE_LABELS] : null;
    default:
      return null;
  }
}

export function auditLabel(action: string) {
  return AUDIT_ACTION_LABELS[action] ?? action;
}

export function AuditLine({ row, showActor = true, showTarget = true }: { row: AuditRow; showActor?: boolean; showTarget?: boolean }) {
  const href = targetHref(row.target_type, row.target_id);
  const targetName =
    row.target_type === "setting" && row.target_id ? SETTING_LABELS[row.target_id] ?? row.target_id : row.target_id ? row.target_id.slice(-8) : null;
  const d = detail(row);
  const isLabel = row.target_type === "setting";
  const name = isLabel ? <span>{targetName}</span> : <Ltr className="font-mono text-[13px]">{targetName}</Ltr>;
  return (
    <div className="min-w-0">
      <p className="text-[14px] leading-6">
        <span className="font-semibold">{auditLabel(row.action)}</span>
        {showTarget && targetName && (
          <>
            <span className="text-a-fg3"> · </span>
            <span className="text-a-fg2">{TARGET_LABELS[row.target_type] ?? row.target_type} </span>
            {href ? (
              <Link href={href} className="underline decoration-a-fg3 underline-offset-4 hover:decoration-crimson">
                {name}
              </Link>
            ) : (
              name
            )}
          </>
        )}
        {d && (
          <>
            <span className="text-a-fg3"> · </span>
            <span className="text-a-fg2">{d}</span>
          </>
        )}
      </p>
      {row.reason && <p className="mt-0.5 line-clamp-2 text-[13px] text-a-fg2">סיבה: {row.reason}</p>}
      <p className="mt-0.5 text-[12.5px] text-a-fg3">
        {formatDateTime(row.at)}
        {showActor && (
          <>
            {" · "}
            {row.actor_email ? <Ltr>{row.actor_email}</Ltr> : "מערכת"}
            {row.actor_role ? ` (${ROLE_LABELS[row.actor_role]})` : ""}
          </>
        )}
      </p>
    </div>
  );
}
