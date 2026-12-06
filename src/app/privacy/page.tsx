import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "מדיניות פרטיות · FITFLOW",
  description: "איזה מידע FITFLOW אוסף, למה, ואיפה הוא נשמר.",
};

const UPDATED = "6 בדצמבר 2026";
const CONTACT = process.env.NEXT_PUBLIC_CONTACT_EMAIL || "davidohayonmain@gmail.com";

const sections: { title: string; body: React.ReactNode }[] = [
  {
    title: "בקצרה",
    body: (
      <ul>
        <li>הנתונים שלך שייכים לך. אין פרסומות, אין מעקב בין אפליקציות, ואנחנו לא מוכרים מידע.</li>
        <li>כברירת מחדל הכול נשמר על המכשיר שלך בלבד.</li>
        <li>מידע יוצא מהמכשיר רק כשאת/ה בוחר/ת בפעולה שדורשת זאת, כמו סנכרון לחשבון, חיפוש מוצר או ניתוח תמונה.</li>
      </ul>
    ),
  },
  {
    title: "מה נשמר ואיפה",
    body: (
      <>
        <p>
          פרופיל (שם, גיל, גובה, משקל, מטרות), תוכניות תזונה ואימונים, יומן אכילה, אימונים, מדידות, שתייה, תזכורות והרגלים.
          בלי חשבון סנכרון, כל אלה נשמרים באייפון בלבד.
        </p>
        <p>
          אם מתחברים לחשבון לסנכרון, הנתונים נשמרים גם בשרת הנתונים של השירות (Supabase), וכל משתמש יכול לגשת רק לשורות של עצמו.
        </p>
      </>
    ),
  },
  {
    title: "Apple Health",
    body: (
      <p>
        רק אם מפעילים זאת: האפליקציה קוראת צעדים, שינה, משקל, קלוריות בפעילות ואימונים, וכותבת שקילות ואימונים שתיעדת.
        נתוני Health משמשים רק להצגת ההרגלים וההתקדמות שלך באפליקציה. הם לא משמשים לפרסום ולא מועברים לאף גורם שלישי.
        סיכומים יומיים (כמו מספר צעדים) נשמרים עם שאר הנתונים שלך, ולכן מסונכרנים לחשבון אם הוא מחובר.
      </p>
    ),
  },
  {
    title: "מצלמה, תמונות וניתוח AI",
    body: (
      <>
        <p>
          כשמצלמים ארוחה, או מייבאים תפריט או תוכנית אימונים מצילום או מ-PDF, הקובץ נשלח לשרת שלנו ומשם ל-Claude API של Anthropic לצורך הניתוח בלבד,
          בהתאם לתנאים המסחריים של Anthropic. אנחנו לא שומרים את התמונה בשרת. התוצאה חוזרת לאפליקציה ונשמרת רק אם אישרת אותה.
        </p>
        <p>סריקת ברקוד נעשית על המכשיר. רק מספר הברקוד נשלח לחיפוש.</p>
      </>
    ),
  },
  {
    title: "חיפוש מוצרים",
    body: (
      <p>
        חיפוש מוצר ארוז לפי שם או ברקוד נשלח ל-Open Food Facts, מאגר מוצרים פתוח. נשלחת רק מילת החיפוש או הברקוד, בלי פרטים מזהים.
        החיפוש במאגר המזונות המובנה (מאגר התזונה הלאומי של משרד הבריאות ו-USDA) נעשה על המכשיר.
      </p>
    ),
  },
  {
    title: "מנוי FITFLOW Pro ותשלום",
    body: (
      <p>
        התשלום מתבצע כולו דרך Apple. אנחנו לא רואים ולא שומרים פרטי תשלום. כדי לאמת שהמנוי פעיל, האפליקציה שולחת לשרת את אישור הרכישה החתום של Apple
        (סוג המנוי, תאריכים ומזהה עסקה). לצורך הגבלת שימוש הוגן, השרת שומר מונה יומי של פעולות AI לפי מזהה העסקה, בלי שם ובלי פרטי קשר.
      </p>
    ),
  },
  {
    title: "מחיקת מידע",
    body: (
      <p>
        בפרופיל באפליקציה: &quot;מחיקת כל הנתונים מהמכשיר&quot;. מחיקת האפליקציה מוחקת גם את המידע המקומי. לביטול מנוי: הגדרות ← Apple ID ← מינויים.
        למחיקת חשבון הסנכרון והנתונים שבו, אפשר לפנות אלינו{CONTACT ? <> בכתובת <a href={`mailto:${CONTACT}`}>{CONTACT}</a></> : null}.
      </p>
    ),
  },
  {
    title: "ילדים",
    body: <p>השירות מיועד לבני 16 ומעלה ואינו מיועד לילדים.</p>,
  },
  {
    title: "שינויים",
    body: <p>אם המדיניות תשתנה, נעדכן את הדף הזה ואת התאריך שבראשו.</p>,
  },
];

export default function PrivacyPage() {
  return (
    <main className="mx-auto max-w-2xl px-6 py-16 text-fg">
      <Link href="/" className="text-sm text-fg3 hover:text-fg2">FITFLOW · תמיכה</Link>
      <h1 className="mt-6 text-4xl font-semibold tracking-tight">מדיניות פרטיות</h1>
      <p className="mt-3 text-sm text-fg3">עודכן לאחרונה: {UPDATED}</p>
      <div className="mt-12 space-y-10">
        {sections.map((s) => (
          <section key={s.title}>
            <h2 className="text-xl font-semibold">{s.title}</h2>
            <div className="mt-3 space-y-3 leading-7 text-fg2 [&_a]:text-lime [&_li]:mr-5 [&_li]:list-disc [&_ul]:space-y-2">{s.body}</div>
          </section>
        ))}
      </div>
      {CONTACT ? (
        <p className="mt-14 border-t border-line pt-6 text-sm text-fg3">
          שאלות: <a className="text-lime" href={`mailto:${CONTACT}`}>{CONTACT}</a>
        </p>
      ) : null}
    </main>
  );
}
