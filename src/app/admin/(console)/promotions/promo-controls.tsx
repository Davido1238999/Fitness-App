"use client";

import { useRouter } from "next/navigation";
import { useOptimistic, useState } from "react";
import { ActionDialog, Modal } from "../../_ui/dialog";
import { ActionForm, Actions, SubmitButton } from "../../_ui/forms";
import { btn } from "../../_ui/styles";
import { cx } from "../../_ui/ui";
import { archivePromotion, duplicatePromotion, setPromotionActive } from "./actions";

/** On/off switch. Asks first, flips at once while saving, and flips back if the save fails. */
export function PromotionToggle({ id, name, active, disabled }: { id: string; name: string; active: boolean; disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  const [shown, setShown] = useOptimistic(active);
  return (
    <>
      <button
        type="button"
        role="switch"
        aria-checked={shown}
        aria-label={`${shown ? "השבתת" : "הפעלת"} המבצע ${name}`}
        disabled={disabled}
        onClick={() => setOpen(true)}
        className={cx(
          "relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors disabled:opacity-40",
          shown ? "border-crimson bg-crimson" : "border-a-line bg-a-raised",
        )}
      >
        <span aria-hidden className={cx("absolute top-1/2 size-5 -translate-y-1/2 rounded-full bg-white shadow transition-all", shown ? "start-[calc(100%-22px)]" : "start-[2px]")} />
      </button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={active ? "השבתת המבצע" : "הפעלת המבצע"}
        description={
          active
            ? `"${name}" יפסיק להופיע באפליקציה מיד.`
            : `"${name}" יתחיל להופיע באפליקציה לקהל שנבחר${" "}(לפי תאריך ההתחלה).`
        }
      >
        <ActionForm
          action={setPromotionActive}
          successMessage={active ? "המבצע הושבת." : "המבצע הופעל."}
          beforeSubmit={() => setShown(!active)}
          onDone={() => setOpen(false)}
        >
          <input type="hidden" name="id" value={id} />
          <input type="hidden" name="active" value={active ? "false" : "true"} />
          <Actions>
            <button type="button" className={btn.ghost} onClick={() => setOpen(false)}>
              ביטול
            </button>
            <SubmitButton>{active ? "השבתה" : "הפעלה"}</SubmitButton>
          </Actions>
        </ActionForm>
      </Modal>
    </>
  );
}

export function DuplicateButton({ id }: { id: string }) {
  const router = useRouter();
  return (
    <ActionDialog<{ id: string }>
      trigger="שכפול"
      triggerSmall
      title="שכפול מבצע"
      description="נוצרת טיוטה חדשה (לא פעילה) עם אותם פרטים."
      action={duplicatePromotion}
      submitLabel="שכפול"
      successMessage="נוצרה טיוטה חדשה."
      hidden={{ id }}
      onDone={(s) => {
        if (s.ok && s.data?.id) router.push(`/admin/promotions/${s.data.id}`);
      }}
    />
  );
}

export function ArchiveButton({ id, name }: { id: string; name: string }) {
  const router = useRouter();
  return (
    <ActionDialog
      trigger="העברה לארכיון"
      triggerSmall
      triggerVariant="danger"
      title="העברת מבצע לארכיון"
      description={`"${name}" יושבת ויוסתר מהרשימות. הנתונים נשמרים ביומן.`}
      action={archivePromotion}
      submitLabel="העברה לארכיון"
      submitVariant="danger"
      successMessage="המבצע הועבר לארכיון."
      hidden={{ id }}
      onDone={(s) => {
        if (s.ok) router.push("/admin/promotions");
      }}
    />
  );
}
