"use client";

import { Bell, CalendarPlus, Download, LogOut, Plus, Trash2, Upload } from "lucide-react";
import { useRef, useState } from "react";
import { HealthImport } from "@/components/progress/HealthImport";
import { Button, Card, Chip, Field, PageHeader, SectionTitle, Select, Sheet, Toggle } from "@/components/ui";
import { WEEKDAYS_HE, WEEKDAYS_SHORT } from "@/lib/dates";
import { LocalAdapter } from "@/lib/db/local";
import { supabase, supabaseConfigured } from "@/lib/db/supabase";
import { EQUIPMENT_HE, LIMITATION_HE } from "@/lib/exercises/meta";
import { buildICS, download } from "@/lib/ics";
import { uid } from "@/lib/ids";
import { fromDisplayWeight, GOAL_HE, toDisplayWeight, weightUnit } from "@/lib/profile";
import { fire, REMINDER_LABEL, requestNotificationPermission } from "@/lib/reminders";
import { useApp, userId } from "@/lib/store";
import { ACTIVITY_HE, suggestTargets } from "@/lib/targets";
import { TABLES, type ActivityLevel, type Experience, type Goal, type Profile, type ReminderType, type Snapshot } from "@/lib/types";

const DIETS = ["צמחוני", "טבעוני", "ללא גלוטן", "ללא לקטוז", "כשר", "דל פחמימות"];
const EXP_HE: Record<Experience, string> = { beginner: "מתחיל", intermediate: "בינוני", advanced: "מתקדם" };

export default function ProfilePage() {
  const s = useApp();
  const [p, setP] = useState<Profile>(s.profile!);
  const dirty = JSON.stringify(p) !== JSON.stringify(s.profile);
  const set = <K extends keyof Profile>(k: K, v: Profile[K]) => setP({ ...p, [k]: v });
  const num = (v: string) => (v.trim() === "" ? null : Number(v));
  const toggle = (arr: string[], v: string) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);
  const [sex, setSex] = useState<"male" | "female">("male");
  const sug = suggestTargets(p, sex);
  const rp = p.reminder_prefs;
  const setRp = (patch: Partial<Profile["reminder_prefs"]>) => set("reminder_prefs", { ...rp, ...patch });
  const [perm, setPerm] = useState(typeof Notification === "undefined" ? "unsupported" : Notification.permission);

  async function save() {
    await s.saveProfile(p);
    s.toast({ kind: "success", text: "הפרופיל נשמר" });
  }

  return (
    <>
      <PageHeader title="פרופיל והגדרות" action={dirty ? <Button variant="primary" onClick={save}>שמור</Button> : null} />
      <div className="space-y-4">
        <Card>
          <SectionTitle>פרטים אישיים</SectionTitle>
          <div className="grid grid-cols-2 gap-3">
            <Field label="שם" className="col-span-2" value={p.display_name} onChange={(e) => set("display_name", e.target.value)} />
            <Field label="גיל" type="number" value={p.age ?? ""} onChange={(e) => set("age", num(e.target.value))} />
            <Field label="גובה" type="number" suffix="ס״מ" value={p.height_cm ?? ""} onChange={(e) => set("height_cm", num(e.target.value))} />
            <Field label="משקל נוכחי" type="number" step="0.1" suffix={weightUnit(p.units)} value={p.current_weight_kg != null ? toDisplayWeight(p.current_weight_kg, p.units) : ""} onChange={(e) => set("current_weight_kg", e.target.value ? fromDisplayWeight(Number(e.target.value), p.units) : null)} hint="עדכון שוטף דרך מדידות בדף ההתקדמות" />
            <Field label="משקל יעד" type="number" step="0.1" suffix={weightUnit(p.units)} value={p.target_weight_kg != null ? toDisplayWeight(p.target_weight_kg, p.units) : ""} onChange={(e) => set("target_weight_kg", e.target.value ? fromDisplayWeight(Number(e.target.value), p.units) : null)} />
            <Select label="מטרה" value={p.goal ?? ""} onChange={(e) => set("goal", (e.target.value || null) as Goal | null)}>
              <option value="">לא נבחרה</option>
              {(Object.keys(GOAL_HE) as Goal[]).map((g) => <option key={g} value={g}>{GOAL_HE[g]}</option>)}
            </Select>
            <Select label="ניסיון" value={p.experience ?? ""} onChange={(e) => set("experience", (e.target.value || null) as Experience | null)}>
              <option value="">לא נבחר</option>
              {(Object.keys(EXP_HE) as Experience[]).map((x) => <option key={x} value={x}>{EXP_HE[x]}</option>)}
            </Select>
            <Select label="רמת פעילות" className="col-span-2" value={p.activity_level ?? ""} onChange={(e) => set("activity_level", (e.target.value || null) as ActivityLevel | null)}>
              <option value="">לא נבחרה</option>
              {(Object.keys(ACTIVITY_HE) as ActivityLevel[]).map((a) => <option key={a} value={a}>{ACTIVITY_HE[a]}</option>)}
            </Select>
            <Select label="יחידות" value={p.units} onChange={(e) => set("units", e.target.value as Profile["units"])}>
              <option value="metric">ק״ג / ס״מ</option>
              <option value="imperial">פאונד</option>
            </Select>
            <Field label="אזור זמן" dir="ltr" value={p.timezone} onChange={(e) => set("timezone", e.target.value)} />
          </div>
        </Card>

        <Card>
          <SectionTitle>יעדים יומיים</SectionTitle>
          <p className="mb-3 text-sm text-fg2">היעדים שלך, כפי שקבעת אותם (או קיבלת מדיאטנית). האפליקציה לא משנה אותם בעצמה.</p>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            <Field label="קלוריות" type="number" value={p.calorie_target ?? ""} onChange={(e) => set("calorie_target", num(e.target.value))} />
            <Field label="חלבון" type="number" suffix="ג׳" value={p.protein_target_g ?? ""} onChange={(e) => set("protein_target_g", num(e.target.value))} />
            <Field label="פחמימות" type="number" suffix="ג׳" value={p.carbs_target_g ?? ""} onChange={(e) => set("carbs_target_g", num(e.target.value))} />
            <Field label="שומן" type="number" suffix="ג׳" value={p.fat_target_g ?? ""} onChange={(e) => set("fat_target_g", num(e.target.value))} />
            <Field label="מים" type="number" suffix="מ״ל" value={p.water_goal_ml} onChange={(e) => set("water_goal_ml", Number(e.target.value) || 0)} />
            <Field label="צעדים" type="number" value={p.habit_targets.steps ?? ""} onChange={(e) => set("habit_targets", { ...p.habit_targets, steps: num(e.target.value) ?? undefined })} />
            <Field label="שינה" type="number" step="0.5" suffix="שעות" value={p.habit_targets.sleep_h ?? ""} onChange={(e) => set("habit_targets", { ...p.habit_targets, sleep_h: num(e.target.value) ?? undefined })} />
          </div>
          <details className="mt-4 rounded-2xl bg-s2 p-3">
            <summary className="cursor-pointer text-sm font-medium">מחשבון הערכה (לא חובה)</summary>
            <div className="mt-3 space-y-3 text-sm">
              <div className="flex gap-2">
                <Chip active={sex === "male"} onClick={() => setSex("male")}>זכר</Chip>
                <Chip active={sex === "female"} onClick={() => setSex("female")}>נקבה</Chip>
              </div>
              {sug ? (
                <>
                  <p className="text-fg2">
                    BMR לפי Mifflin-St Jeor: <b className="text-fg">{sug.bmr}</b>, הוצאה יומית משוערת: <b className="text-fg">{sug.tdee}</b> קק״ל.
                    הצעה למטרה שבחרת: <b className="text-fg">{sug.calories} קק״ל</b>, {sug.protein} ג׳ חלבון, {sug.carbs} ג׳ פחמימות, {sug.fat} ג׳ שומן.
                  </p>
                  <p className="text-xs text-fg3">זו הערכה סטטיסטית שיכולה לסטות ב-10% ויותר. אם יש לך יעדים מאיש מקצוע, עדיף להשתמש בהם.</p>
                  <Button size="sm" onClick={() => setP({ ...p, calorie_target: sug.calories, protein_target_g: sug.protein, carbs_target_g: sug.carbs, fat_target_g: sug.fat })}>העתק להצעה (לפני שמירה)</Button>
                </>
              ) : <p className="text-fg3">צריך גיל, גובה, משקל, רמת פעילות ומטרה.</p>}
            </div>
          </details>
        </Card>

        <Card>
          <SectionTitle>ציוד זמין</SectionTitle>
          <div className="flex flex-wrap gap-1.5">{Object.entries(EQUIPMENT_HE).map(([k, v]) => <Chip key={k} active={p.equipment.includes(k)} onClick={() => set("equipment", toggle(p.equipment, k))}>{v}</Chip>)}</div>
          <SectionTitle className="mt-5">מגבלות ורגישויות</SectionTitle>
          <p className="-mt-2 mb-2 text-xs text-fg3">תרגילים שמעמיסים עליהן יסומנו, וההחלפות יעדיפו חלופות.</p>
          <div className="flex flex-wrap gap-1.5">{Object.entries(LIMITATION_HE).map(([k, v]) => <Chip key={k} active={p.limitations.includes(k)} onClick={() => set("limitations", toggle(p.limitations, k))}>{v}</Chip>)}</div>
          <SectionTitle className="mt-5">העדפות תזונה</SectionTitle>
          <div className="flex flex-wrap gap-1.5">{DIETS.map((d) => <Chip key={d} active={p.diet_prefs.includes(d)} onClick={() => set("diet_prefs", toggle(p.diet_prefs, d))}>{d}</Chip>)}</div>
        </Card>

        <Card>
          <SectionTitle>מרכז התזכורות</SectionTitle>
          <div className="mb-3 rounded-2xl bg-s2 p-3 text-sm">
            <p className="flex items-center gap-2"><Bell size={15} /> התראות מערכת: {perm === "granted" ? "מאושרות" : perm === "denied" ? "חסומות בדפדפן" : perm === "unsupported" ? "לא נתמכות בדפדפן הזה" : "לא אושרו"}</p>
            <p className="mt-1 text-xs text-fg3">כשהאפליקציה פתוחה (או מותקנת ופעילה ברקע) מוצגת התראה. כשהיא סגורה לגמרי, התזכורת תופיע בפתיחה הבאה. באייפון צריך להוסיף את האפליקציה למסך הבית כדי לקבל התראות.</p>
            <div className="mt-2 flex gap-2">
              {perm === "default" ? <Button size="sm" variant="primary" onClick={async () => setPerm(await requestNotificationPermission())}>אפשר התראות</Button> : null}
              <Button size="sm" onClick={() => fire({ key: `test:${Date.now()}`, type: "water", title: "תזכורת לבדיקה", body: "כך תיראה תזכורת." })}>שלח תזכורת לבדיקה</Button>
            </div>
          </div>
          {(Object.keys(REMINDER_LABEL) as ReminderType[]).map((t) => (
            <Toggle key={t} label={REMINDER_LABEL[t]} checked={rp.enabled[t]} onChange={(v) => setRp({ enabled: { ...rp.enabled, [t]: v } })} />
          ))}
          <div className="mt-3 grid grid-cols-2 gap-3">
            <Field label="שעות שקט מ-" type="time" dir="ltr" value={rp.quiet_start} onChange={(e) => setRp({ quiet_start: e.target.value })} />
            <Field label="עד" type="time" dir="ltr" value={rp.quiet_end} onChange={(e) => setRp({ quiet_end: e.target.value })} />
            <Field label="תזכורת מים כל" type="number" suffix="דקות" value={rp.water_interval_min} onChange={(e) => setRp({ water_interval_min: Math.max(30, Number(e.target.value) || 120) })} />
            <Field label="תמונת התקדמות כל" type="number" suffix="ימים" value={rp.photo_every_days} onChange={(e) => setRp({ photo_every_days: Math.max(1, Number(e.target.value) || 14) })} />
            <Select label="יום שקילה" value={rp.weigh_in_weekday} onChange={(e) => setRp({ weigh_in_weekday: Number(e.target.value) })}>
              {WEEKDAYS_HE.map((w, i) => <option key={i} value={i}>{w}</option>)}
            </Select>
            <Field label="שעת שקילה" type="time" dir="ltr" value={rp.weigh_in_time} onChange={(e) => setRp({ weigh_in_time: e.target.value })} />
          </div>
          <CustomReminders />
        </Card>

        <Card>
          <SectionTitle>לוח שנה וגיבוי</SectionTitle>
          <Exports />
        </Card>

        <HealthImport />

        <Card>
          <SectionTitle>חשבון ונתונים</SectionTitle>
          <Account />
        </Card>
      </div>
      {dirty ? (
        <div className="fixed inset-x-0 bottom-20 z-30 flex justify-center px-4 md:bottom-6">
          <Button variant="primary" size="lg" className="w-full max-w-sm shadow-2xl shadow-black" onClick={save}>שמור שינויים</Button>
        </div>
      ) : null}
    </>
  );
}

function CustomReminders() {
  const s = useApp();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [type, setType] = useState<ReminderType>("rest");
  const [time, setTime] = useState("22:30");
  const [days, setDays] = useState<number[]>([]);
  return (
    <div className="mt-4">
      <p className="mb-2 text-sm font-medium">תזכורות אישיות</p>
      <ul className="space-y-1.5">
        {s.reminders.map((r) => (
          <li key={r.id} className="flex items-center gap-2 rounded-xl bg-s2 px-3 py-2 text-sm">
            <span className="num text-[20px]">{r.time}</span>
            <span className="flex-1">{r.title} <span className="text-xs text-fg3">({r.days.length ? r.days.map((d) => WEEKDAYS_SHORT[d]).join(" ") : "כל יום"})</span></span>
            <input type="checkbox" aria-label="פעילה" checked={r.enabled} onChange={(e) => s.upsert("reminders", { ...r, enabled: e.target.checked })} className="accent-[var(--color-lime)]" />
            <button aria-label="מחק" onClick={() => s.remove("reminders", r.id)} className="text-fg3 hover:text-danger"><Trash2 size={14} /></button>
          </li>
        ))}
      </ul>
      <Button size="sm" className="mt-2" onClick={() => setOpen(true)}><Plus size={14} /> תזכורת</Button>
      <Sheet open={open} onClose={() => setOpen(false)} title="תזכורת חדשה">
        <div className="space-y-3">
          <Field label="טקסט" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="ללכת לישון" />
          <div className="grid grid-cols-2 gap-3">
            <Select label="סוג" value={type} onChange={(e) => setType(e.target.value as ReminderType)}>
              {(Object.keys(REMINDER_LABEL) as ReminderType[]).map((t) => <option key={t} value={t}>{REMINDER_LABEL[t]}</option>)}
            </Select>
            <Field label="שעה" type="time" dir="ltr" value={time} onChange={(e) => setTime(e.target.value)} />
          </div>
          <div className="flex gap-1.5">{WEEKDAYS_SHORT.map((d, i) => <Chip key={i} className="flex-1 px-0" active={days.includes(i)} onClick={() => setDays(days.includes(i) ? days.filter((x) => x !== i) : [...days, i])}>{d}</Chip>)}</div>
          <Button variant="primary" className="w-full" disabled={!title.trim()} onClick={async () => {
            if (await s.upsert("reminders", { id: uid(), user_id: userId(), type, title: title.trim(), time, days: days.sort(), enabled: true })) { setOpen(false); setTitle(""); setDays([]); }
          }}>הוסף</Button>
        </div>
      </Sheet>
    </div>
  );
}

function Exports() {
  const s = useApp();
  const [meals, setMeals] = useState(true);
  const [workouts, setWorkouts] = useState(true);
  const fileRef = useRef<HTMLInputElement>(null);
  return (
    <div className="space-y-4 text-sm">
      <div>
        <p className="text-fg2">ייצוא הארוחות והאימונים כאירועים חוזרים ללוח שנה (Google, Apple, Outlook).</p>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <Chip active={meals} onClick={() => setMeals(!meals)}>ארוחות</Chip>
          <Chip active={workouts} onClick={() => setWorkouts(!workouts)}>אימונים</Chip>
          <Button size="sm" disabled={!meals && !workouts} onClick={() => {
            const { text, count } = buildICS(s as unknown as Snapshot, { meals, workouts });
            if (!count) return s.toast({ kind: "info", text: "אין מה לייצא. הוסף תפריט או תוכנית אימונים." });
            download("fitflow.ics", text, "text/calendar;charset=utf-8");
          }}><CalendarPlus size={15} /> הורד קובץ ICS</Button>
        </div>
      </div>
      <div>
        <p className="text-fg2">גיבוי מלא של כל הנתונים (בלי התמונות) כקובץ JSON, ושחזור ממנו.</p>
        <div className="mt-2 flex gap-2">
          <Button size="sm" onClick={() => {
            const data: Record<string, unknown> = { version: 1, exported_at: new Date().toISOString(), profile: s.profile };
            for (const t of TABLES) data[t] = s[t];
            download(`fitflow-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(data, null, 1), "application/json");
          }}><Download size={15} /> ייצוא</Button>
          <Button size="sm" onClick={() => fileRef.current?.click()}><Upload size={15} /> שחזור</Button>
          <input ref={fileRef} type="file" accept="application/json" hidden onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (!f) return;
            try {
              const data = JSON.parse(await f.text());
              if (data.version !== 1) throw new Error("קובץ גיבוי לא מוכר");
              const uidv = userId();
              for (const t of TABLES) if (Array.isArray(data[t]) && data[t].length) await s.upsert(t, data[t].map((r: Record<string, unknown>) => ({ ...r, user_id: uidv })) as never);
              if (data.profile) await s.saveProfile({ ...data.profile, id: uidv });
              s.toast({ kind: "success", text: "הנתונים שוחזרו" });
            } catch (err) {
              s.toast({ kind: "error", text: err instanceof Error ? err.message : "השחזור נכשל" });
            }
          }} />
        </div>
      </div>
    </div>
  );
}

function Account() {
  const s = useApp();
  const [confirm, setConfirm] = useState(false);
  return (
    <div className="space-y-3 text-sm">
      <p className="text-fg2">
        {s.adapter?.kind === "supabase"
          ? "הנתונים נשמרים בחשבון שלך בענן (Supabase), עם הרשאות שמאפשרות גישה רק לך."
          : "הנתונים נשמרים בדפדפן במכשיר הזה בלבד. כדי לסנכרן בין מכשירים, מחברים Supabase (ראו README)."}
      </p>
      <div className="flex flex-wrap gap-2">
        {supabaseConfigured ? <Button size="sm" onClick={() => supabase().auth.signOut()}><LogOut size={15} /> התנתק</Button> : null}
        {s.adapter?.kind === "local" ? <Button size="sm" variant="danger" onClick={() => setConfirm(true)}><Trash2 size={15} /> מחיקת כל הנתונים</Button> : null}
      </div>
      <Sheet open={confirm} onClose={() => setConfirm(false)} title="למחוק הכל?">
        <p className="text-sm text-fg2">כל התפריטים, האימונים, היומנים, המדידות והתמונות במכשיר יימחקו. אי אפשר לבטל. כדאי לייצא גיבוי קודם.</p>
        <div className="mt-5 flex gap-2">
          <Button onClick={() => setConfirm(false)}>ביטול</Button>
          <Button variant="danger" className="flex-1" onClick={async () => {
            await (s.adapter as LocalAdapter).wipe();
            localStorage.clear();
            window.location.reload();
          }}>מחק הכל</Button>
        </div>
      </Sheet>
    </div>
  );
}
