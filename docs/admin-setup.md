# הקמת דאשבורד המנהל

**מצב:** `npx tsc --noEmit -p .` נקי, `npm run lint` בלי שגיאות (5 אזהרות ב-`src/lib/exercises`, לא נגעתי), `npm run build` עובר, `npm test` עובר (55 בדיקות ב-11 קבצים). בדיקת עשן במצב הדגמה: 20 דפי admin החזירו 200 בלי שגיאות, כולל `/admin/password` החדש וסינונים חדשים; כותרות CSP, X-Frame-Options, X-Robots-Tag ו-no-store קיימות.

**מה לא נבדק:**
- `supabase/migrations/0003_admin.sql` ו-`supabase/tests/admin_test.sql` לא הורצו מול מסד נתונים. השינויים ב-SQL גדולים (טבלה חדשה, עמודות חדשות, חתימות שהשתנו), אז צריך `supabase db reset` ו-`npm run test:db` מקומית לפני ייצור.
- זרימת ההזמנה נשענת על התנהגות GoTrue שלא נבדקה מול Supabase אמיתי: ש-`generateLink` מסוג invite יוצר משתמש בלי סיסמה, וש-`verifyOtp` מסוג magiclink מאשר את האימייל.
- לא צולמו מסכים בדפדפן; רק curl.
- שום דבר לא הורץ מול Supabase או Netlify החיים; אין commit ואין deploy. לא נגעתי ב-`ios/` וב-`src/lib/exercises/`.
- `next dev` שינה את `next-env.d.ts`; החזרתי אותו עם `git checkout -- next-env.d.ts`.

**החלטות שכדאי שהבעלים יאשר:**
- כתובת שכבר רשומה באפליקציה לא יכולה לקבל הרשאת ניהול (צריך כתובת אחרת או מחיקת החשבון).
- מכסת ה-AI מתאפסת עכשיו בחצות שעון ישראל, לא UTC.
- חתימות הצעת מנוי: מותרות עד 2 חתימות פתוחות מעבר למימושים שנותרו.

**קבצים חדשים:** `src/lib/admin/form.ts`, `src/app/admin/(auth)/password/{page.tsx,password-form.tsx,actions.ts}`, `tests/unit/form.test.ts`, `tests/routes/entitlement-cap.test.ts`.

## 1. משתני סביבה ב-Netlify (שמות בלבד)

| שם | מטרה |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | כתובת פרויקט Supabase |
| `SUPABASE_SERVICE_ROLE_KEY` | גישת שרת ל-RPCs, למכסת AI ולמגבלות קצב |
| `SUPABASE_ANON_KEY` | קריאות Auth מהשרת בלבד (כניסה, MFA, רענון, אימות טוקן). לא `NEXT_PUBLIC_` |
| `ADMIN_ORIGIN` | הכתובת הקנונית של האתר; בדיקת Origin בפעולות ניהול והפניית קישור הכניסה במייל |
| `ADMIN_SESSION_MAX_HOURS` | אורך מרבי של session ניהול (ברירת מחדל 12, עד 24) |
| `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY` | מזהי Server Actions יציבים בין מופעים ו-deploys (build ו-runtime) |
| `APPLE_BUNDLE_ID` | ברירת מחדל `com.davidfit.fitflow` |
| `APPLE_APP_ID` | מזהה האפליקציה המספרי; חובה כדי לקבל רכישות והתראות Production |
| `APPLE_IAP_KEY_ID`, `APPLE_IAP_ISSUER_ID`, `APPLE_IAP_PRIVATE_KEY` | מפתח In-App Purchase (תוכן ה-.p8 עם `\n`): חתימת הצעות מנוי, סנכרון, replay, התראת בדיקה, setAppAccountToken. בלעדיו החתימה מחזירה 501 |
| `APPLE_NOTIFICATIONS_ACCEPT_SANDBOX` | ברירת מחדל `1`; `0` מתעלם מהתראות Sandbox |
| `REQUIRE_APP_ACCOUNT` | `1` מחייב Bearer בנתיבי ה-AI; להפעיל רק אחרי גרסת iOS ששולחת חשבון |
| `AI_DAILY_LIMIT` | מכסת AI יומית למנוי (ברירת מחדל 40; ההגדרה בלוח גוברת) |
| `ANTHROPIC_API_KEY`, `AI_COACH_MODEL`, `AI_MEAL_MODEL` | קיימים, לנתיבי ה-AI |
| `FITFLOW_OWNER_KEY` | רשות: עקיפת בעלים בנתיבי ה-AI |
| `CRON_SECRET` | רשות: מפעיל את `/api/cron/reconcile` ואת הפונקציה המתוזמנת |
| `NEXT_PUBLIC_CONTACT_EMAIL` | קיים |

אסור להגדיר ב-Netlify: `ADMIN_DEMO`, `ADMIN_DEMO_ROLE`, `ADMIN_DEV_SKIP_MFA` (הבנייה נכשלת עם `ADMIN_DEMO`).

## 2. App Store Connect

1. **Server Notifications V2:** App Information → App Store Server Notifications. בשדות Production ו-Sandbox: `https://<הדומיין>/api/apple/notifications`, גרסה 2. אחר כך בלוח: מנויים → "שליחת התראת בדיקה".
2. **מפתח In-App Purchase:** Users and Access → Integrations → In-App Purchase → Generate. לשמור את ה-.p8 (מורידים פעם אחת), את ה-Key ID ואת ה-Issuer ID, ולהזין לשלושת משתני `APPLE_IAP_*`.
3. **קודי הטבה:** Subscriptions → המוצר → Offer Codes → יצירת הצעה. את ה-Reference Name מזינים ב"שם ההפניה" בייבוא. מפיקים קודים חד-פעמיים, מורידים CSV ומייבאים ב"קודי הטבה → ייבוא אצווה"; קוד קבוע מייבאים כקובץ עם קוד אחד. במימוש הראשון ב-Sandbox לבדוק מה מגיע ב-`offerIdentifier` ושהמימוש נזקף (אחרת הוא יופיע ב"מימושים שלא זוהו").
4. **הצעות מנוי:** Subscriptions → המוצר → Promotional Offers → יצירה. את ה-Offer Identifier מזינים ב"הצעות מנוי" בלוח, ושם מעניקים זכאות. Apple מאפשרת אותן רק למנויים קיימים או קודמים.
5. **לא חובה:** תבנית Magic Link ב-Supabase עם `{{ .SiteURL }}/admin/confirm?token_hash={{ .TokenHash }}&type=email`, אם רוצים את כפתור "שליחת קישור כניסה למייל".

## 3. מיגרציה 0003 והבעלים הראשון

1. מקומית קודם: `supabase start`, `supabase db reset`, `npm run test:db`. לוודא ש-`extensions.digest` קיים ושהפונקציות קוראות את `auth.users`, `auth.sessions` ו-`auth.mfa_factors`.
2. בייצור: להריץ את `supabase/migrations/0003_admin.sql` ב-SQL Editor או עם `supabase db push`. המיגרציה לא רצה עדיין בשום מקום, אז אין צורך במיגרציית תיקון.
3. הבעלים: לוודא שהחשבון שלך, לאפס לו סיסמה, ואז:

```sql
insert into public.admins (user_id, role, display_name)
select id, 'owner', 'בעלים' from auth.users
where lower(email) = lower('<owner email>') and email_confirmed_at is not null;

-- צריך להחזיר 0 לפני הכניסה הראשונה:
select count(*) from auth.mfa_factors
where user_id = (select id from auth.users where lower(email) = lower('<owner email>'));
```

4. כניסה ב-`/admin/login` עם אימייל וסיסמה, ואז הגדרת TOTP. מנהלים נוספים מוסיפים רק מהמסך "מנהלים" (קישור חד-פעמי).

## 4. חוזה ה-API ל-iOS (לשלב הבא)

- בסיס: `https://<site>/api/app/v1`. כותרות: `Authorization: Bearer <supabase access_token>`, `X-App-Version`, `X-App-Build`.
- שגיאות: `{ "error": "<הודעה בעברית להצגה>", "code": "<קוד>", "account"?: {...} }`.
- קודים: 400 `bad_request`; 401 `unauthenticated` / `account_required` / `entitlement_unverified`; 402 `pro_required`; 403 `account_blocked` / `account_suspended` / `not_eligible` / `subscription_linked_to_other_account`; 409 `subscription_linked_to_other_account` (link); 426 `update_required`; 429 `rate_limited`; 501 `not_configured`; 503 `maintenance`.
- `GET /config` (בלי חשבון): תחזוקה, גרסאות, אימייל תמיכה.
- `GET /bootstrap`: בהפעלה, בחזרה לחזית (עד פעם ב-5 דקות) ואחרי רכישה. מחזיר account, subscription, promotions, offer_codes (בלי טקסט הקוד), promotional_offers.
- `POST /subscription/link { signed_transaction }`: אחרי כל פריט מאומת מ-`Transaction.updates` או `currentEntitlements`, וכש-`subscription.linked=false`.
- `POST /offer-codes/{assignmentId}/reveal`: מחזיר `{ code, label, product_id, redeem_url }`; לפתוח את `redeem_url` או `.offerCodeRedemption`, ואז לקרוא ל-link.
- `POST /offers/promotional/sign { promo_offer_id, transaction_id? }`: מחזיר `{ product_id, offer_id, app_account_token, jws, v1:{key_id, nonce, timestamp, signature} }`. **שינוי:** `jws` יכול להיות `null`; הוא מוחזר רק כש-`transaction_id` שייך למנוי שכבר שויך לקורא (לקרוא קודם ל-link). V1 מוחזר תמיד ותקף 24 שעות. לרכוש עם `.appAccountToken(userId)` ו-`.promotionalOffer(offerID:keyID:nonce:signature:timestamp:)`. יותר מדי חתימות פתוחות מחזיר 429.
- `POST /promotions/events { events:[{promotion_id, kind}] }` (עד 20), מחזיר 204.
- `DELETE /account { confirm: true }`, מחזיר 204.
- PostgREST ישיר: `POST /rest/v1/rpc/my_account_status`. שגיאת `42501` בכתיבה: לקרוא שוב ל-`/bootstrap`.
- נתיבי AI: לשלוח `Authorization: Bearer` לצד `x-fitflow-entitlement`. **שינוי:** המכסה נספרת לפי מנוי; בקשה עם חשבון ומנוי לא משויך משייכת אותם, ומנוי שמשויך לחשבון אחר מחזיר 403.
- בצד iOS: הרשמה חובה, `purchase(options: [.appAccountToken(...)])`, מסכי מושעה / חסום / תחזוקה / עדכון נדרש, כרטיס קוד הטבה, כפתור הצעת מנוי, מחיקת חשבון בהגדרות.