# FITFLOW

אפליקציית אייפון (SwiftUI) לתזונה, אימונים והתקדמות, עם מנוי FITFLOW Pro דרך App Store.
גרסת הווב הופסקה. מה שנשאר כאן מלבד האפליקציה הוא שרת קטן (Next.js על Netlify) שמריץ את פיצ'רי ה-AI ומגיש את דפי התמיכה והפרטיות.

## מבנה

| תיקייה | מה יש בה |
| --- | --- |
| `ios/` | אפליקציית האייפון. ראו `ios/README.md`. |
| `src/app/api/` | נתיבי AI למנויי Pro בלבד: `meal-photo` (צילום ארוחה), `parse` (ייבוא תפריט ותוכנית), `assistant`. |
| `src/app/page.tsx`, `src/app/privacy/` | דף תמיכה (Support URL ל-App Store) ומדיניות פרטיות (Privacy Policy URL). |
| `src/lib/server/` | קריאות ל-Claude ואימות מנוי מול Apple. |
| `src/lib/exercises`, `src/lib/foods.ts` | מקור ספריית התרגילים, האנימציות ומזונות הייחוס שהאפליקציה מקבלת. |
| `scripts/export-ios-data.mjs` | מייצא אותם ל-`ios/FITFLOW/Resources/library.json`. |
| `ios/scripts/build_foods_il.py` | בונה את מאגר התזונה הלאומי (`foods_il.json`). |
| `supabase/migrations/` | סכמת הסנכרון, ומונה שימוש יומי ב-AI. |

## השרת

```bash
npm install
cp .env.example .env.local
npm run dev
```

כל נתיבי ה-AI דורשים מנוי פעיל: האפליקציה שולחת את אישור הרכישה החתום של Apple בכותרת `x-fitflow-entitlement`,
והשרת מאמת אותו מול תעודות השורש של Apple לפני כל קריאה בתשלום. לכל מנוי יש מכסה יומית (`AI_DAILY_LIMIT`).

משתני סביבה: ראו `.env.example`. בפרודקשן חובה `ANTHROPIC_API_KEY` ו-`APPLE_APP_ID`. מומלץ גם `SUPABASE_SERVICE_ROLE_KEY`
(אחרי הרצת `supabase/migrations/0002_ai_usage.sql`) כדי שהמכסה תישמר בין מופעי שרת.

## עדכון נתוני האפליקציה

```bash
node scripts/export-ios-data.mjs          # תרגילים, אנימציות ומזונות ייחוס
python3 ios/scripts/build_foods_il.py     # מאגר התזונה הלאומי
```

## לוח הניהול (/admin)

הצד של השרת נמצא ב-`src/lib/admin`, `src/lib/server` ו-`supabase/migrations/0003_admin.sql`. כל פעולה נבדקת פעמיים: בשרת (`requireAdmin`) ובמסד הנתונים (`_require`), ונרשמת ביומן הפעולות.

**משתני סביבה (בשמות בלבד, בלי ערכים):**
`NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_ANON_KEY`, `ADMIN_ORIGIN`, `ADMIN_SESSION_MAX_HOURS`, `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY`, `CRON_SECRET`,
`APPLE_BUNDLE_ID`, `APPLE_APP_ID`, `APPLE_IAP_KEY_ID`, `APPLE_IAP_ISSUER_ID`, `APPLE_IAP_PRIVATE_KEY`, `APPLE_NOTIFICATIONS_ACCEPT_SANDBOX`, `REQUIRE_APP_ACCOUNT`, `AI_DAILY_LIMIT`.
לפיתוח בלבד: `ADMIN_DEMO=1` (נתונים מדומים, נחסם בבנייה לייצור וב-Netlify), `ADMIN_DEMO_ROLE`, `ADMIN_DEV_SKIP_MFA`.

**הבעלים הראשון:** החשבון חייב להיות שלך בוודאות, כי ההרשמה באפליקציה פתוחה לכל כתובת. לפני ההרצה: מאפסים את הסיסמה של החשבון (Supabase → Authentication → Users → Send password recovery), ובודקים שאין לו גורמי אימות שלא הוגדרו על ידך (השאילתה השנייה צריכה להחזיר 0). אחר כך מריצים פעם אחת ב-SQL Editor:

```sql
insert into public.admins (user_id, role, display_name)
select id, 'owner', 'בעלים' from auth.users
where lower(email) = lower('<האימייל שלך>') and email_confirmed_at is not null;

select count(*) from auth.mfa_factors
where user_id = (select id from auth.users where lower(email) = lower('<האימייל שלך>'));
```

**הוספת הרשאות ניהול נוספות:** רק מהמסך "מנהלים". נוצר חשבון חדש לכתובת ומוצג קישור כניסה חד-פעמי (`/admin/confirm?...`) שמעבירים לבעל הכתובת בערוץ פרטי. בכניסה הראשונה מגדירים אימות דו-שלבי ובוחרים סיסמה. כתובת שכבר רשומה באפליקציה נדחית (`account_exists`): אי אפשר לדעת של מי הסיסמה והמכשירים המחוברים של חשבון קיים. לא נדרש שינוי בתבניות המייל בשביל זה.

**App Store Server Notifications (V2):** בהגדרות האפליקציה ב-App Store Connect, כתובת ה-Production וה-Sandbox היא `https://<הדומיין>/api/apple/notifications`.

**קישור כניסה במייל (לא חובה):** הכפתור "שליחת קישור כניסה למייל" עובד רק אחרי שמחליפים בתבנית Magic Link ב-Supabase את הקישור ל-`{{ .SiteURL }}/admin/confirm?token_hash={{ .TokenHash }}&type=email`. בלי השינוי הזה נכנסים עם סיסמה וקוד אימות.

**חסימה ו-AI:** מכסת ה-AI היומית נספרת לפי מנוי (originalTransactionId), ובקשה עם חשבון ומנוי שעוד לא שויך משייכת אותם. עד שמפעילים `REQUIRE_APP_ACCOUNT=1`, חסימה לא עוצרת AI ממנוי שלא שויך לאף חשבון (גרסאות ישנות של האפליקציה שלא שולחות חשבון).

**בדיקות:** `npm test` (יחידה), `npm run test:db` (pgTAP, דורש Supabase מקומי).
