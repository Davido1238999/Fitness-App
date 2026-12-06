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
