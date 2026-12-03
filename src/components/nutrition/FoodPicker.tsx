"use client";

import { Globe, Search } from "lucide-react";
import { useState } from "react";
import { saveCatalogFood } from "@/lib/actions";
import { searchFoods, searchOpenFoodFacts } from "@/lib/foods";
import { fromCatalog, isEstimate, SOURCE_LABEL } from "@/lib/nutrition";
import { useApp } from "@/lib/store";
import type { CatalogFood, LoggedItem } from "@/lib/types";
import { Badge, Button, Field, Segmented, Select } from "../ui";

/** Pick a food from the catalog / USDA references / Open Food Facts, or enter one by hand. */
export function FoodPicker({ onPick, submitLabel = "הוסף" }: { onPick: (item: LoggedItem) => void; submitLabel?: string }) {
  const [tab, setTab] = useState<"search" | "manual">("search");
  return (
    <div>
      <Segmented value={tab} onChange={setTab} options={[{ value: "search", label: "חיפוש" }, { value: "manual", label: "הזנה ידנית" }]} className="mb-4" />
      {tab === "search" ? <SearchTab onPick={onPick} submitLabel={submitLabel} /> : <ManualTab onPick={onPick} submitLabel={submitLabel} />}
    </div>
  );
}

function SearchTab({ onPick, submitLabel }: { onPick: (i: LoggedItem) => void; submitLabel: string }) {
  const catalog = useApp((s) => s.food_catalog);
  const [q, setQ] = useState("");
  const [off, setOff] = useState<CatalogFood[] | null>(null);
  const [offState, setOffState] = useState<"idle" | "loading" | "error">("idle");
  const [offErr, setOffErr] = useState("");
  const [sel, setSel] = useState<CatalogFood | null>(null);
  const [grams, setGrams] = useState("100");

  const local = searchFoods(catalog, q, 12);
  const results = [...local, ...(off ?? [])];

  async function runOff() {
    if (!q.trim()) return;
    setOffState("loading");
    try {
      setOff(await searchOpenFoodFacts(q));
      setOffState("idle");
    } catch (e) {
      setOffErr(e instanceof Error ? e.message : "החיפוש נכשל");
      setOffState("error");
    }
  }

  if (sel) {
    const g = Number(grams) || 0;
    const m = fromCatalog(sel, g);
    return (
      <div>
        <p className="font-semibold">{sel.name}</p>
        {sel.brand ? <p className="text-sm text-fg3">{sel.brand}</p> : null}
        <p className="mt-1 text-xs text-fg3">
          {SOURCE_LABEL[sel.source]}
          {sel.source_ref ? `, ${sel.source_ref}` : ""}
        </p>
        <div className="mt-4 grid grid-cols-2 gap-3">
          <Field label="כמות" type="number" inputMode="decimal" suffix="גרם" value={grams} onChange={(e) => setGrams(e.target.value)} autoFocus />
          {sel.unit_grams ? (
            <Button className="self-end" onClick={() => setGrams(String(sel.unit_grams))}>
              יחידה אחת ({sel.unit_grams} ג׳)
            </Button>
          ) : null}
        </div>
        <MacroLine m={m} />
        <div className="mt-4 flex gap-2">
          <Button onClick={() => setSel(null)}>חזרה</Button>
          <Button
            variant="primary"
            className="flex-1"
            disabled={!g}
            onClick={async () => {
              if (sel.source === "openfoodfacts") await saveCatalogFood(sel);
              onPick({ name: sel.name, quantity: g, unit: "g", grams: g, ...m, source: sel.source, planned_item_id: null });
            }}
          >
            {submitLabel}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="flex gap-2">
        <label className="flex h-11 flex-1 items-center gap-2 rounded-[var(--radius-ctl)] bg-s2 px-3 ring-lime/60 focus-within:ring-2">
          <Search size={17} className="text-fg3" />
          <input
            value={q}
            onChange={(e) => { setQ(e.target.value); setOff(null); }}
            onKeyDown={(e) => e.key === "Enter" && runOff()}
            placeholder="שם מזון או ברקוד"
            aria-label="חיפוש מזון"
            className="h-full flex-1 bg-transparent outline-none placeholder:text-fg3"
          />
        </label>
        <Button onClick={runOff} loading={offState === "loading"} disabled={!q.trim()} title="חיפוש מוצרים ארוזים ב-Open Food Facts">
          <Globe size={16} /> מוצרים
        </Button>
      </div>
      {offState === "error" ? <p className="mt-2 text-sm text-danger">{offErr}</p> : null}
      <ul className="mt-3 divide-y divide-line/60">
        {results.map((f) => (
          <li key={f.id}>
            <button className="flex w-full items-center gap-3 py-2.5 text-start" onClick={() => { setSel(f); setGrams(f.unit_grams ? String(f.unit_grams) : "100"); }}>
              <span className="min-w-0 flex-1">
                <span className="block truncate">{f.name}</span>
                <span className="block text-xs text-fg3">
                  {Math.round(f.kcal_100g)} קק״ל, {f.protein_100g} ג׳ חלבון ל-100 ג׳{f.brand ? `, ${f.brand}` : ""}
                </span>
              </span>
              {isEstimate(f.source) ? <Badge>{f.source === "usda" ? "USDA" : "OFF"}</Badge> : <Badge tone="lime">שלי</Badge>}
            </button>
          </li>
        ))}
        {!results.length ? <li className="py-6 text-center text-sm text-fg3">לא נמצא. נסה חיפוש מוצרים או הזנה ידנית.</li> : null}
      </ul>
    </div>
  );
}

function ManualTab({ onPick, submitLabel }: { onPick: (i: LoggedItem) => void; submitLabel: string }) {
  const [f, setF] = useState({ name: "", quantity: "1", unit: "unit", calories: "", protein: "", carbs: "", fat: "", save: true, grams: "" });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  const num = (v: string) => Number(v) || 0;
  return (
    <form
      className="space-y-3"
      onSubmit={async (e) => {
        e.preventDefault();
        const qty = num(f.quantity);
        const grams = f.unit === "g" || f.unit === "ml" ? qty : f.grams ? num(f.grams) : null;
        const item: LoggedItem = { name: f.name.trim(), quantity: qty, unit: f.unit, grams, calories: num(f.calories), protein_g: num(f.protein), carbs_g: num(f.carbs), fat_g: num(f.fat), source: "user", planned_item_id: null };
        if (f.save && grams) {
          const k = 100 / grams;
          await saveCatalogFood({ name: item.name, brand: null, barcode: null, kcal_100g: item.calories * k, protein_100g: item.protein_g * k, carbs_100g: item.carbs_g * k, fat_100g: item.fat_g * k, unit_grams: f.unit === "unit" ? grams / qty : null, source: "user", source_ref: null });
        }
        onPick(item);
      }}
    >
      <Field label="שם" required value={f.name} onChange={set("name")} />
      <div className="grid grid-cols-2 gap-3">
        <Field label="כמות" type="number" inputMode="decimal" step="any" required value={f.quantity} onChange={set("quantity")} />
        <Select label="יחידה" value={f.unit} onChange={set("unit")}>
          <option value="unit">יחידות</option>
          <option value="g">גרם</option>
          <option value="ml">מ״ל</option>
          <option value="slice">פרוסות</option>
          <option value="tbsp">כפות</option>
          <option value="tsp">כפיות</option>
          <option value="cup">כוסות</option>
        </Select>
      </div>
      {f.unit !== "g" && f.unit !== "ml" ? <Field label="משקל בגרמים (לא חובה)" type="number" inputMode="decimal" hint="מאפשר לשמור את המזון במאגר ולחשב כמויות אחרות" value={f.grams} onChange={set("grams")} /> : null}
      <p className="pt-1 text-xs text-fg3">ערכים לכל הכמות שהוזנה, לפי התווית או מקור שאתה סומך עליו.</p>
      <div className="grid grid-cols-4 gap-2">
        <Field label="קק״ל" type="number" inputMode="decimal" value={f.calories} onChange={set("calories")} />
        <Field label="חלבון" type="number" inputMode="decimal" value={f.protein} onChange={set("protein")} />
        <Field label="פחמ׳" type="number" inputMode="decimal" value={f.carbs} onChange={set("carbs")} />
        <Field label="שומן" type="number" inputMode="decimal" value={f.fat} onChange={set("fat")} />
      </div>
      <Button type="submit" variant="primary" className="w-full">{submitLabel}</Button>
    </form>
  );
}

export function MacroLine({ m, className }: { m: { calories: number; protein_g: number; carbs_g: number; fat_g: number }; className?: string }) {
  return (
    <div className={`mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm ${className ?? ""}`}>
      <span><b className="tabular-nums">{Math.round(m.calories)}</b> <span className="text-fg3">קק״ל</span></span>
      <span className="text-protein"><b className="tabular-nums">{Math.round(m.protein_g)}</b> ח׳</span>
      <span className="text-carbs"><b className="tabular-nums">{Math.round(m.carbs_g)}</b> פ׳</span>
      <span className="text-fat"><b className="tabular-nums">{Math.round(m.fat_g)}</b> ש׳</span>
    </div>
  );
}
