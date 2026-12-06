"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { formatDate } from "@/lib/admin/format";
import { ActionDialog, Modal } from "../../../_ui/dialog";
import { ActionForm, Actions, DateTimeField, Field, Select, SubmitButton, TextArea } from "../../../_ui/forms";
import { btn } from "../../../_ui/styles";
import { useToast } from "../../../_ui/toast";
import type { ActionState } from "../../../_ui/types";
import { Callout, cx } from "../../../_ui/ui";
import {
  addNote,
  assignOfferCode,
  blockUser,
  deleteUser,
  grantPromoOffer,
  reinstateUser,
  revokeAssignment,
  revokePromoGrant,
  suspendUser,
} from "../actions";

export type ControlsUser = {
  id: string;
  email: string | null;
  name: string;
  state: "active" | "suspended" | "blocked";
  until: string | null;
  isAdmin: boolean;
};
export type BatchOption = { id: string; label: string; available: number; kind: "one_time" | "custom"; is_free: boolean; product: string; expired: boolean };
export type OfferOption = { id: string; label: string; product: string };
export type Perms = { suspend: boolean; block: boolean; del: boolean; note: boolean; assign: boolean; grant: boolean };

type BanResult = { banSynced?: boolean | null };

function useBanToast() {
  const toast = useToast();
  return (s: ActionState<BanResult>) => {
    if (s.ok && s.data?.banSynced === false) toast("החסימה נשמרה, אבל הניתוק מהמערכת לא הושלם. אפשר לנסות שוב מהדף.", "warn");
  };
}

const PRESETS = [
  { key: "1d", label: "24 שעות", ms: 86_400_000 },
  { key: "7d", label: "7 ימים", ms: 7 * 86_400_000 },
  { key: "30d", label: "30 יום", ms: 30 * 86_400_000 },
  { key: "custom", label: "תאריך אחר", ms: 0 },
] as const;

function PhoneNote({ title, message }: { title: string; message: string }) {
  return (
    <div aria-label="תצוגה מקדימה באפליקציה" role="img" className="mx-auto w-full max-w-[260px] rounded-[30px] border border-a-line bg-black p-2.5">
      <div className="rounded-[22px] bg-[#121215] px-4 pb-6 pt-8 text-center">
        <div className="mx-auto mb-3 grid size-10 place-items-center rounded-full bg-crimson/15 text-crimson-soft" aria-hidden>
          !
        </div>
        <p className="text-[14px] font-semibold">{title}</p>
        <p className="mt-2 whitespace-pre-line text-[12.5px] leading-5 text-a-fg2">{message || "—"}</p>
      </div>
    </div>
  );
}

function SuspendDialog({ user, support, editing }: { user: ControlsUser; support: string | null; editing: boolean }) {
  const [open, setOpen] = useState(false);
  const [openedAt, setOpenedAt] = useState(0);
  const [preset, setPreset] = useState<(typeof PRESETS)[number]["key"]>("7d");
  const [customIso, setCustomIso] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const onBan = useBanToast();
  const p = PRESETS.find((x) => x.key === preset)!;
  const untilIso = preset === "custom" ? customIso : openedAt ? new Date(openedAt + p.ms).toISOString() : "";
  const defaultMsg = `החשבון מושעה זמנית עד ${untilIso ? formatDate(untilIso) : "{תאריך}"}.${support ? ` לשאלות: ${support}` : ""}`;
  const message = msg ?? defaultMsg;
  return (
    <>
      <button
        type="button"
        className={btn.secondary}
        aria-haspopup="dialog"
        onClick={() => {
          setOpenedAt(Date.now());
          setMsg(null);
          setOpen(true);
        }}
      >
        {editing ? "עריכת ההשעיה" : "השעיה"}
      </button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        wide
        title={editing ? "עריכת השעיה" : "השעיית חשבון"}
        description="בזמן ההשעיה אפשר להיכנס ולצפות בנתונים, אבל לא לשמור שינויים ולא להשתמש ב-AI."
      >
        <ActionForm<BanResult>
          action={suspendUser}
          successMessage="החשבון הושעה."
          beforeSubmit={(fd) => {
            if (preset !== "custom") fd.set("until", new Date(Date.now() + p.ms).toISOString());
          }}
          onDone={(s) => {
            onBan(s);
            if (s.ok) setOpen(false);
          }}
        >
          <input type="hidden" name="userId" value={user.id} />
          <input type="hidden" name="until" value={untilIso} />
          <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_240px]">
            <div className="space-y-4">
              <fieldset>
                <legend className="mb-1.5 text-[13px] font-medium text-a-fg2">עד תאריך</legend>
                <div className="flex flex-wrap gap-2">
                  {PRESETS.map((x) => (
                    <label
                      key={x.key}
                      className={cx(
                        "cursor-pointer rounded-xl border px-3 py-2 text-[13.5px] has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-crimson",
                        preset === x.key ? "border-crimson bg-crimson/15" : "border-a-line bg-a-raised text-a-fg2",
                      )}
                    >
                      <input type="radio" name="_preset" value={x.key} checked={preset === x.key} onChange={() => setPreset(x.key)} className="sr-only" />
                      {x.label}
                    </label>
                  ))}
                </div>
              </fieldset>
              {preset === "custom" && <DateTimeField name="_until_custom" label="סיום ההשעיה" hint="שעון ישראל. עד שנה קדימה." onChangeIso={setCustomIso} />}
              <TextArea name="reason" label="סיבה פנימית (לא מוצגת למשתמש)" required minLength={3} maxLength={1000} />
              <TextArea name="userMessage" label="הודעה שתוצג באפליקציה" value={message} onChange={(e) => setMsg(e.target.value)} maxLength={500} />
            </div>
            <PhoneNote title="החשבון מושעה" message={message} />
          </div>
          <Actions>
            <button type="button" className={btn.ghost} onClick={() => setOpen(false)}>
              ביטול
            </button>
            <SubmitButton disabled={!untilIso}>{editing ? "שמירת ההשעיה" : "השעיית החשבון"}</SubmitButton>
          </Actions>
        </ActionForm>
      </Modal>
    </>
  );
}

function BlockDialog({ user, support }: { user: ControlsUser; support: string | null }) {
  const [typed, setTyped] = useState("");
  const onBan = useBanToast();
  const match = typed.trim().toLowerCase() === (user.email ?? "").toLowerCase();
  return (
    <ActionDialog<BanResult>
      trigger="חסימה"
      triggerVariant="danger"
      title="חסימת חשבון"
      description="החסימה מנתקת את החשבון מכל המכשירים ומונעת כניסה. המנוי ב-App Store לא מתבטל: ביטול והחזר כספי נעשים רק דרך Apple. כדי לאשר, יש להקליד את כתובת האימייל של המשתמש."
      action={blockUser}
      submitLabel="חסימה"
      submitVariant="primary"
      successMessage="החשבון נחסם."
      submitDisabled={!match}
      hidden={{ userId: user.id }}
      onDone={(s) => {
        onBan(s);
        if (s.ok) setTyped("");
      }}
    >
      <TextArea name="reason" label="סיבה פנימית (לא מוצגת למשתמש)" required minLength={3} maxLength={1000} />
      <p className="text-[12.5px] leading-5 text-a-fg3">
        שימוש ב-AI נחסם דרך המנוי המשויך לחשבון. מנוי App Store שעוד לא שויך לחשבון ממשיך לקבל AI בגרסאות ישנות של האפליקציה, עד שמפעילים בשרת חובת חשבון (REQUIRE_APP_ACCOUNT).
      </p>
      <TextArea name="userMessage" label="הודעה שתוצג באפליקציה" optional defaultValue={`החשבון חסום.${support ? ` לשאלות: ${support}` : ""}`} maxLength={500} />
      <Field
        name="confirmEmail"
        label={
          <>
            להקליד את האימייל: <span dir="ltr" className="font-mono text-white">{user.email}</span>
          </>
        }
        type="email"
        autoComplete="off"
        ltr
        required
        value={typed}
        onChange={(e) => setTyped(e.target.value)}
        hint={typed && !match ? "הכתובת עדיין לא תואמת." : undefined}
      />
    </ActionDialog>
  );
}

export function UserActionBar({
  user,
  perms,
  freeBatches,
  batches,
  offers,
  support,
  isSelf,
  canTouchAdmin,
}: {
  user: ControlsUser;
  perms: Perms;
  freeBatches: BatchOption[];
  batches: BatchOption[];
  offers: OfferOption[];
  support: string | null;
  isSelf: boolean;
  canTouchAdmin: boolean;
}) {
  const onBan = useBanToast();
  const locked = isSelf || (user.isAdmin && !canTouchAdmin);
  const batchOptions = (list: BatchOption[]) =>
    list.map((b) => ({
      value: b.id,
      label: `${b.label} · ${b.product} · ${b.kind === "custom" ? "קוד קבוע" : `זמינים: ${b.available}`}${b.expired ? " · פג תוקף" : ""}`,
      disabled: b.expired || (b.kind === "one_time" && b.available === 0),
    }));
  return (
    <div className="flex flex-wrap items-center gap-2">
      {!locked && user.state !== "blocked" && perms.suspend && <SuspendDialog user={user} support={support} editing={user.state === "suspended"} />}
      {!locked && user.state !== "active" && (user.state === "suspended" ? perms.suspend : perms.block) && (
        <ActionDialog<BanResult>
          trigger="החזרה לפעילות"
          title="החזרת החשבון לפעילות"
          description="החשבון יחזור לפעול מיד."
          action={reinstateUser}
          submitLabel="החזרה לפעילות"
          successMessage="החשבון חזר לפעילות."
          hidden={{ userId: user.id }}
          onDone={onBan}
        >
          <TextArea name="reason" label="סיבה פנימית" required minLength={3} maxLength={1000} />
        </ActionDialog>
      )}
      {!locked && user.state !== "blocked" && perms.block && <BlockDialog user={user} support={support} />}

      {perms.assign && user.state !== "blocked" && (
        <ActionDialog
          trigger="מתן חשבון חינם"
          triggerVariant="primary"
          title="מתן חשבון חינם"
          description="הקוד יוצג למשתמש באפליקציה עם כפתור מימוש."
          action={assignOfferCode}
          submitLabel="הקצאת הקוד"
          hidden={{ userId: user.id }}
          disabled={freeBatches.length === 0}
        >
          {freeBatches.length === 0 ? null : (
            <>
              <Select name="batchId" label="בחירת אצווה" options={batchOptions(freeBatches)} required />
              <TextArea name="note" label="הערה פנימית" optional maxLength={300} />
              <p className="text-[12.5px] leading-5 text-a-fg3">קודי הטבה נוצרים ב-App Store Connect ומיובאים בעמוד קודי הטבה. המשתמש מממש את הקוד דרך Apple.</p>
            </>
          )}
        </ActionDialog>
      )}
      {perms.assign && user.state !== "blocked" && batches.length > 0 && (
        <ActionDialog trigger="הקצאת קוד הטבה" title="הקצאת קוד הטבה" description="הקוד יוצג למשתמש באפליקציה עם כפתור מימוש." action={assignOfferCode} submitLabel="הקצאת הקוד" hidden={{ userId: user.id }}>
          <Select name="batchId" label="בחירת אצווה" options={batchOptions(batches)} required />
          <TextArea name="note" label="הערה פנימית" optional maxLength={300} />
        </ActionDialog>
      )}
      {perms.grant && user.state === "active" && offers.length > 0 && (
        <ActionDialog
          trigger="הענקת הצעת מנוי"
          title="הענקת הצעת מנוי"
          description="Apple מאפשרת הצעות כאלה רק למנויים קיימים או קודמים. ההצעה תופיע למשתמש באפליקציה."
          action={grantPromoOffer}
          submitLabel="הענקה"
          successMessage="הזכאות נשמרה."
          hidden={{ "target.kind": "user", "target.userId": user.id }}
        >
          <Select name="offerId" label="הצעה" options={offers.map((o) => ({ value: o.id, label: `${o.label} · ${o.product}` }))} required />
          <div className="grid gap-4 sm:grid-cols-2">
            <DateTimeField name="expiresAt" label="בתוקף עד" hint="שעון ישראל. עד שנה קדימה." />
            <Field name="maxRedemptions" label="מספר מימושים" type="number" min={1} max={12} defaultValue={1} required ltr />
          </div>
          <TextArea name="note" label="הערה פנימית" optional maxLength={300} />
        </ActionDialog>
      )}
      {perms.note && (
        <ActionDialog trigger="הערה" triggerVariant="ghost" title="הערה פנימית" description="ההערה גלויה רק למנהלים ונרשמת ביומן." action={addNote} submitLabel="שמירת ההערה" hidden={{ userId: user.id }}>
          <TextArea name="body" label="הערה" required maxLength={2000} rows={5} />
        </ActionDialog>
      )}
      {locked && (
        <p className="text-[13px] text-a-fg3">{isSelf ? "אי אפשר לבצע פעולות על החשבון שלך." : "לחשבון יש הרשאת ניהול. כדי להשעות או לחסום אותו נדרשת הרשאת בעלים."}</p>
      )}
    </div>
  );
}

export function RevokeAssignmentButton({ id, label }: { id: string; label: string }) {
  return (
    <ActionDialog
      trigger="ביטול"
      triggerSmall
      triggerVariant="ghost"
      title="ביטול הקצאת קוד"
      description={`הקוד מ"${label}" לא יוצג יותר למשתמש. קוד שכבר נחשף יבוטל לגמרי, כי ייתכן שהועתק.`}
      action={revokeAssignment}
      submitLabel="ביטול ההקצאה"
      submitVariant="danger"
      successMessage="ההקצאה בוטלה."
      hidden={{ assignmentId: id }}
    >
      <TextArea name="reason" label="סיבה" required minLength={3} maxLength={1000} />
    </ActionDialog>
  );
}

export function RevokeGrantButton({ id, label }: { id: string; label: string }) {
  return (
    <ActionDialog
      trigger="ביטול"
      triggerSmall
      triggerVariant="ghost"
      title="ביטול זכאות"
      description={`הזכאות ל"${label}" תבוטל מיד. מימוש שכבר בוצע ב-Apple לא מתבטל.`}
      action={revokePromoGrant}
      submitLabel="ביטול הזכאות"
      submitVariant="danger"
      successMessage="הזכאות בוטלה."
      hidden={{ grantId: id }}
    />
  );
}

export function NoteForm({ userId }: { userId: string }) {
  return (
    <ActionForm action={addNote} resetOnSuccess successMessage="ההערה נשמרה." className="space-y-3" aria-label="הוספת הערה">
      <input type="hidden" name="userId" value={userId} />
      <TextArea name="body" label="הערה חדשה" required maxLength={2000} rows={2} />
      <div className="flex justify-end">
        <SubmitButton small variant="secondary">
          הוספה
        </SubmitButton>
      </div>
    </ActionForm>
  );
}

export function DeleteAccount({ user }: { user: ControlsUser }) {
  const router = useRouter();
  const [typed, setTyped] = useState("");
  const match = typed.trim().toLowerCase() === (user.email ?? "").toLowerCase();
  return (
    <ActionDialog<{ deleted: true }>
      trigger="מחיקת החשבון"
      triggerVariant="danger"
      title="מחיקת החשבון"
      description={
        <>
          המחיקה סופית: כל הנתונים והתמונות של המשתמש יימחקו. המנוי ב-App Store לא מתבטל (המשתמש מבטל אותו בהגדרות של האייפון).
          <br />
          כדי לאשר, יש להקליד את כתובת האימייל של המשתמש.
        </>
      }
      action={deleteUser}
      submitLabel="מחיקה סופית"
      submitVariant="primary"
      submitDisabled={!match}
      hidden={{ userId: user.id }}
      onDone={(s) => {
        if (s.ok) router.push("/admin/users");
      }}
    >
      <TextArea name="reason" label="סיבה" required minLength={3} maxLength={1000} />
      <Field
        name="confirmEmail"
        label={
          <>
            להקליד את האימייל: <span dir="ltr" className="font-mono text-white">{user.email}</span>
          </>
        }
        type="email"
        autoComplete="off"
        ltr
        required
        value={typed}
        onChange={(e) => setTyped(e.target.value)}
        hint={typed && !match ? "הכתובת עדיין לא תואמת." : undefined}
      />
      <Callout tone="danger">אי אפשר לשחזר חשבון שנמחק.</Callout>
    </ActionDialog>
  );
}
