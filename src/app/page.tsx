import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "FITFLOW · תמיכה",
  description: "FITFLOW לאייפון: תזונה, אימונים והתקדמות. תמיכה, מנוי ופרטיות.",
};

const CONTACT = process.env.NEXT_PUBLIC_CONTACT_EMAIL || "davidohayonmain@gmail.com";

const faq: { q: string; a: React.ReactNode }[] = [
  {
    q: "איפה האפליקציה?",
    a: "FITFLOW זמינה לאייפון. גרסת האתר הקודמת הופסקה.",
  },
  {
    q: "איך מבטלים מנוי FITFLOW Pro?",
    a: "באייפון: הגדרות ← השם שלך ← מינויים ← FITFLOW. אפשר לבטל בכל רגע, והמנוי נשאר פעיל עד סוף התקופה ששולמה.",
  },
  {
    q: "החלפתי מכשיר והמנוי לא מופיע",
    a: "בפרופיל באפליקציה: \"שחזור רכישות\". המנוי משויך ל-Apple ID שאיתו נרכש.",
  },
  {
    q: "איך מבקשים החזר כספי?",
    a: <>החזרים מטופלים על ידי Apple בכתובת <a href="https://reportaproblem.apple.com">reportaproblem.apple.com</a>.</>,
  },
  {
    q: "הערכים של צילום הארוחה מדויקים?",
    a: "הם הערכה מתמונה. כדאי לבדוק ולתקן את הכמויות לפני ההוספה ליומן. ערכים מתוך התווית או ממאגר התזונה מדויקים יותר.",
  },
];

export default function Home() {
  return (
    <main className="mx-auto max-w-2xl px-6 py-16 text-fg">
      <p className="font-display text-5xl font-bold tracking-tight text-lime">FITFLOW</p>
      <h1 className="mt-4 text-2xl font-semibold">תזונה, אימונים והתקדמות במקום אחד</h1>
      <p className="mt-3 leading-7 text-fg2">FITFLOW היא אפליקציה לאייפון. בדף הזה תמצאו תשובות על המנוי, על הנתונים שלכם ועל יצירת קשר.</p>

      <div className="mt-12 space-y-8">
        {faq.map((f) => (
          <section key={f.q}>
            <h2 className="text-lg font-semibold">{f.q}</h2>
            <p className="mt-2 leading-7 text-fg2 [&_a]:text-lime">{f.a}</p>
          </section>
        ))}
      </div>

      <footer className="mt-14 flex flex-wrap gap-x-6 gap-y-2 border-t border-line pt-6 text-sm text-fg3">
        {CONTACT ? <a className="text-lime" href={`mailto:${CONTACT}`}>{CONTACT}</a> : null}
        <Link href="/privacy" className="hover:text-fg2">מדיניות פרטיות</Link>
      </footer>
    </main>
  );
}
