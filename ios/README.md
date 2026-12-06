# FITFLOW לאייפון

אפליקציית SwiftUI מלאה (iOS 17 ומעלה) שמשתמשת באותם נתונים כמו האתר.

## הרצה ב-Xcode

1. פותחים את `ios/FITFLOW.xcodeproj`. צריך Xcode 16 ומעלה.
2. בוחרים את ה-Target ‏**FITFLOW** ← לשונית **Signing & Capabilities** ← ב-**Team** בוחרים את ה-Apple ID שלך. אם צריך, משנים את ה-Bundle Identifier לשם ייחודי, למשל `com.yourname.fitflow`.
3. מחברים אייפון בכבל, או בוחרים סימולטור, ולוחצים ▶︎ (Cmd+R).
4. באייפון בפעם הראשונה: הגדרות ← כללי ← VPN וניהול מכשירים ← לאשר את המפתח.

> אם החתימה נכשלת בגלל HealthKit (קורה לפעמים בחשבון Apple חינמי), מוחקים את היכולת HealthKit בלשונית Signing & Capabilities. האפליקציה תעבוד גם בלעדיה.

## סנכרון עם האתר

הנתונים נשמרים ב-Supabase, באותו מסד נתונים שהאתר משתמש בו:

1. יוצרים פרויקט ב-[supabase.com](https://supabase.com) ומריצים את `supabase/migrations/0001_init.sql` ב-SQL Editor.
2. ב-Netlify מגדירים את `NEXT_PUBLIC_SUPABASE_URL` ו-`NEXT_PUBLIC_SUPABASE_ANON_KEY` (מ-Project Settings ← API).
3. באפליקציה: פרופיל ← הגדרות סנכרון ← מדביקים את אותם שני ערכים ← מתחברים עם אותו אימייל כמו באתר.

בלי Supabase האפליקציה עובדת על המכשיר בלבד. אפשר להתחבר בהמשך ולהעלות את הנתונים (פרופיל ← העלאת נתונים מהמכשיר לחשבון).

## ווידג'טים

היעד `FITFLOWWidgets` מוסיף ווידג'ט "FITFLOW היום" למסך הבית (קטן ובינוני) ולמסך הנעילה (עיגול, מלבן ושורה).
האפליקציה כותבת סיכום של היום לקונטיינר המשותף `group.com.davidfit.fitflow`, והווידג'ט קורא ממנו.

בהתקנה על מכשיר: ב-Signing & Capabilities בוחרים את אותו Team גם ל-FITFLOW וגם ל-FITFLOWWidgets.
החתימה האוטומטית יוצרת את ה-App Group. ב-App Store Connect אין צורך בהגדרה נוספת.

## מה יש באפליקציה

- **היום**: לוח זמנים של ארוחות ואימונים, עם הכפתורים אכלתי / שינויים / עוד 15 דקות / דלג, שינוי שעה ליום אחד, הצעה לסידור מחדש של שאר היום אחרי פספוס, מים והרגלים.
- **תזונה**: מאגר של 279 מזונות עם קלוריות וערכים תזונתיים, וחיפוש מוצרים ארוזים לפי שם או ברקוד דרך Open Food Facts. אפשר גם להזין מוצר מהתווית. יש עריכת תפריט וייבוא תפריט מטקסט, PDF או צילום.
- **אימונים**: תוכנית שבועית, עורך יום, תבניות וייבוא תוכנית. ספריית תרגילים עם אנימציה, וגם אימון חי עם טיימר מנוחה וזיהוי שיאים.
- **התקדמות**: גרפים של משקל, קלוריות ו-1RM משוער, ורשימת שיאים.
- **פרופיל**: יעדים עם מחשבון (הצעה בלבד), תזכורות כהתראות מקומיות, Apple Health וסנכרון.

ערכים מהמאגר הם ממוצעים ומסומנים ״משוער״. מוצר ארוז מדויק יותר לפי התווית.

## עדכון המאגר המשותף

התרגילים, האנימציות והמזונות מגיעים מקוד האתר. אחרי שינוי ב-`src/lib/food-db.ts` או בספריית התרגילים מריצים:

```bash
node scripts/export-ios-data.mjs
```

הפקודה מעדכנת את `ios/FITFLOW/Resources/library.json`.

## ייבוא חכם

הייבוא שולח את התפריט או את התוכנית לכתובת `‎/api/parse` באתר. מפתח Claude API נשמר רק בשרת ב-Netlify, ואף פעם לא באפליקציה. כתובת האתר מוגדרת בהגדרות הסנכרון.

## Apple Watch

The FITFLOWWatch target (watchOS 10+) is embedded in the iPhone app and installs on the paired watch.
Pages: today (calories, protein, water +250/+500), workout (set done, rest timer with haptic,
live heart rate and calories through an HKWorkoutSession saved to Apple Health), menu (eaten/skip), coach tip.
Data: the iPhone sends today's summary with WatchConnectivity (WatchBridge); watch taps come back
and are applied like widget taps. In Signing & Capabilities pick the same Team for FITFLOW,
FITFLOWWidgets and FITFLOWWatch.
