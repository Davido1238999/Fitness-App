"use client";

import { useState, type ReactNode } from "react";
import { PRO_MONTHLY, PRO_YEARLY, type Settings } from "@/lib/settings-schema";
import { ActionForm, Actions, Check, Field, Select, SubmitButton, TextArea } from "../../_ui/forms";
import { saveSetting } from "./actions";

/*
 * Each section posts `key` plus `value` (the whole setting as JSON). The server validates
 * it again with the same zod schema; field errors come back as "value.<field>".
 */

const nul = (s: string) => (s.trim() === "" ? null : s.trim());

function SettingForm({ k, value, canEdit, children, label }: { k: string; value: unknown; canEdit: boolean; children: ReactNode; label: string }) {
  return (
    <ActionForm action={saveSetting} successMessage="נשמר." className="space-y-4" aria-label={label}>
      <input type="hidden" name="key" value={k} />
      <input type="hidden" name="value" value={JSON.stringify(value)} />
      <fieldset disabled={!canEdit} className="space-y-4 disabled:opacity-80">
        {children}
      </fieldset>
      {canEdit ? (
        <Actions className="mt-2">
          <SubmitButton variant="secondary" pendingLabel="שומרים…">
            שמירה
          </SubmitButton>
        </Actions>
      ) : (
        <p className="text-[12.5px] text-a-fg3">צפייה בלבד בתפקיד שלך.</p>
      )}
    </ActionForm>
  );
}

export function PricingForm({ initial, canEdit }: { initial: Settings["pricing"]; canEdit: boolean }) {
  const [currency, setCurrency] = useState(initial.currency);
  const [vat, setVat] = useState(String(Math.round(initial.vat_rate * 1000) / 10));
  const [fee, setFee] = useState(String(Math.round(initial.commission_rate * 1000) / 10));
  const [monthly, setMonthly] = useState(String(initial.products[PRO_MONTHLY].price));
  const [yearly, setYearly] = useState(String(initial.products[PRO_YEARLY].price));
  const value = {
    currency,
    vat_rate: Number(vat) / 100,
    commission_rate: Number(fee) / 100,
    products: { [PRO_MONTHLY]: { price: Number(monthly), months: 1 }, [PRO_YEARLY]: { price: Number(yearly), months: 12 } },
  };
  return (
    <SettingForm k="pricing" value={value} canEdit={canEdit} label="מחירים לחישוב הכנסה">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field name="_monthly" label="מחיר חודשי" type="number" min={0} step="0.01" value={monthly} onChange={(e) => setMonthly(e.target.value)} errorKey={`value.products.${PRO_MONTHLY}.price`} ltr />
        <Field name="_yearly" label="מחיר שנתי" type="number" min={0} step="0.01" value={yearly} onChange={(e) => setYearly(e.target.value)} errorKey={`value.products.${PRO_YEARLY}.price`} ltr />
        <Select
          name="_currency"
          label="מטבע"
          value={currency}
          onChange={(e) => setCurrency(e.target.value as typeof currency)}
          options={[
            { value: "ILS", label: "₪ שקל" },
            { value: "USD", label: "$ דולר" },
            { value: "EUR", label: "€ אירו" },
          ]}
        />
        <Field name="_vat" label='מע"מ (%)' type="number" min={0} max={30} step="0.1" value={vat} onChange={(e) => setVat(e.target.value)} errorKey="value.vat_rate" ltr />
        <Field name="_fee" label="עמלת Apple (%)" type="number" min={0} max={30} step="0.1" value={fee} onChange={(e) => setFee(e.target.value)} errorKey="value.commission_rate" ltr hint="15% בתוכנית לעסקים קטנים, 30% בשנה הראשונה למנוי בלעדיה." />
      </div>
    </SettingForm>
  );
}

const MAINT_DEFAULT = "FITFLOW בתחזוקה קצרה. נחזור בקרוב.";

export function MaintenanceForm({ initial, canEdit }: { initial: Settings["maintenance"]; canEdit: boolean }) {
  const [active, setActive] = useState(initial.active);
  const [message, setMessage] = useState(initial.message ?? MAINT_DEFAULT);
  const [blocksApp, setBlocksApp] = useState(initial.blocks_app);
  const [blocksAi, setBlocksAi] = useState(initial.blocks_ai);
  return (
    <SettingForm k="maintenance" value={{ active, message: nul(message), blocks_app: blocksApp, blocks_ai: blocksAi }} canEdit={canEdit} label="מצב תחזוקה">
      <Check name="_active" label="מצב תחזוקה פעיל" checked={active} onChange={setActive} />
      <TextArea name="_message" label="הודעה" value={message} onChange={(e) => setMessage(e.target.value)} maxLength={300} errorKey="value.message" />
      <Check name="_app" label="חוסם את האפליקציה" hint="המשתמשים יראו רק את ההודעה." checked={blocksApp} onChange={setBlocksApp} />
      <Check name="_ai" label="חוסם פיצ'רי AI" checked={blocksAi} onChange={setBlocksAi} />
    </SettingForm>
  );
}

const VERSION_DEFAULT = "יש גרסה חדשה של FITFLOW. כדי להמשיך צריך לעדכן.";

export function AppVersionForm({ initial, canEdit }: { initial: Settings["app_version"]; canEdit: boolean }) {
  const [min, setMin] = useState(initial.minimum ?? "");
  const [latest, setLatest] = useState(initial.latest ?? "");
  const [message, setMessage] = useState(initial.message ?? VERSION_DEFAULT);
  const [url, setUrl] = useState(initial.store_url ?? "");
  return (
    <SettingForm k="app_version" value={{ minimum: nul(min), latest: nul(latest), message: nul(message), store_url: nul(url) }} canEdit={canEdit} label="גרסת אפליקציה">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field name="_min" label="גרסה מינימלית" placeholder="1.5.0" value={min} onChange={(e) => setMin(e.target.value)} errorKey="value.minimum" ltr hint="גרסאות ישנות יותר יתבקשו לעדכן." />
        <Field name="_latest" label="גרסה אחרונה" placeholder="1.6.0" value={latest} onChange={(e) => setLatest(e.target.value)} errorKey="value.latest" ltr />
      </div>
      <TextArea name="_vmsg" label="הודעה" value={message} onChange={(e) => setMessage(e.target.value)} maxLength={300} errorKey="value.message" />
      <Field name="_url" label="קישור ל-App Store" type="url" placeholder="https://apps.apple.com/app/…" value={url} onChange={(e) => setUrl(e.target.value)} errorKey="value.store_url" ltr />
    </SettingForm>
  );
}

export function SupportForm({ initial, canEdit }: { initial: Settings["support"]; canEdit: boolean }) {
  const [email, setEmail] = useState(initial.email ?? "");
  return (
    <SettingForm k="support" value={{ email: nul(email) }} canEdit={canEdit} label="תמיכה">
      <Field name="_email" label="אימייל לתמיכה" type="email" value={email} onChange={(e) => setEmail(e.target.value)} errorKey="value.email" ltr hint="מוצג למשתמשים במסכי השעיה, חסימה ותחזוקה." />
    </SettingForm>
  );
}

export function AllowlistForm({ initial, canEdit }: { initial: Settings["promotions"]; canEdit: boolean }) {
  const [text, setText] = useState(initial.url_allowlist.join("\n"));
  const hosts = text
    .split(/[\s,]+/)
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean);
  return (
    <SettingForm k="promotions" value={{ url_allowlist: hosts }} canEdit={canEdit} label="קישורים מותרים במבצעים">
      <TextArea
        name="_hosts"
        label="דומיינים מותרים (אחד בכל שורה)"
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={4}
        dir="ltr"
        placeholder={"fitflow.app\ninstagram.com"}
        errorKey="value.url_allowlist"
        hint="תת-דומיינים מותרים אוטומטית. עד 20. אסור לקשר לרכישה מחוץ ל-App Store."
      />
    </SettingForm>
  );
}

export function AiForm({ initial, canEdit }: { initial: Settings["ai"]; canEdit: boolean }) {
  const [limit, setLimit] = useState(initial.daily_limit === null ? "" : String(initial.daily_limit));
  return (
    <SettingForm k="ai" value={{ daily_limit: limit.trim() === "" ? null : Number(limit) }} canEdit={canEdit} label="מכסת AI יומית">
      <Field
        name="_limit"
        label="פעולות AI ליום למשתמש"
        type="number"
        min={1}
        max={1000}
        value={limit}
        onChange={(e) => setLimit(e.target.value)}
        errorKey="value.daily_limit"
        ltr
        hint="ריק = ברירת המחדל של השרת (40)."
      />
    </SettingForm>
  );
}
