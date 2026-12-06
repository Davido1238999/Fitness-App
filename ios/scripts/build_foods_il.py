#!/usr/bin/env python3
"""Builds FITFLOW/Resources/foods_il.json from the Israeli national nutrition database
(Ministry of Health, data.gov.il dataset "nutrition-database"), values per 100 g.

    python3 ios/scripts/build_foods_il.py
"""
import json, os, urllib.parse, urllib.request

FOODS = "c3cb0630-0650-46c1-a068-82d575c094b2"
UNIT_WEIGHTS = "755d28c0-75f7-40e1-9c8c-ecdd106f9b2d"
OUT = os.path.join(os.path.dirname(__file__), "..", "FITFLOW", "Resources", "foods_il.json")

# Units that read as "one item" in the app, best first:
# unit, medium unit, small, large, pita, home pita, roll, snack bar, medium/small snack,
# personal pack, cup (yogurt), medium/small cup, can, small can, medium/small whole, medium slice, slice.
ITEM_UNITS = ["100", "103", "102", "104", "1226", "1227", "1224", "1219", "1222", "1221",
              "905", "600", "603", "602", "1104", "1105", "1236", "1235", "502", "500"]


def fetch(rid, fields=None):
    out, off = [], 0
    while True:
        q = {"resource_id": rid, "limit": 5000, "offset": off}
        if fields:
            q["fields"] = ",".join(fields)
        url = "https://data.gov.il/api/3/action/datastore_search?" + urllib.parse.urlencode(q)
        req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
        r = json.load(urllib.request.urlopen(req))["result"]
        out += r["records"]
        off += len(r["records"])
        if not r["records"] or off >= r["total"]:
            return out


def num(v):
    try:
        return round(float(v), 1)
    except (TypeError, ValueError):
        return None


def main():
    foods = fetch(FOODS, ["Code", "smlmitzrach", "shmmitzrach", "english_name",
                          "protein", "total_fat", "carbohydrates", "food_energy"])
    weights = {}
    for w in fetch(UNIT_WEIGHTS):
        weights.setdefault(str(w["mmitzrach"]), {})[str(w["mida"])] = num(w["mishkal"])

    out, seen = [], set()
    for f in foods:
        name = " ".join(str(f.get("shmmitzrach") or "").split())
        kcal = num(f.get("food_energy"))
        # FFQ-* rows are survey composites, not foods anyone would search for.
        if not name or kcal is None or name in seen or name.upper().startswith("FFQ"):
            continue
        seen.add(name)
        unit = next((g for u in ITEM_UNITS if (g := weights.get(str(f["Code"]), {}).get(u))), None)
        row = {"c": str(f["smlmitzrach"]), "n": name, "k": kcal,
               "p": num(f.get("protein")) or 0, "cb": num(f.get("carbohydrates")) or 0, "f": num(f.get("total_fat")) or 0}
        en = " ".join(str(f.get("english_name") or "").split())
        if en:
            row["e"] = en
        if unit and unit >= 5:
            row["u"] = unit
        out.append(row)

    out.sort(key=lambda r: (len(r["n"]), r["n"]))
    with open(OUT, "w", encoding="utf-8") as fh:
        json.dump(out, fh, ensure_ascii=False, separators=(",", ":"))
    print(f"{len(out)} foods -> {os.path.normpath(OUT)}")


if __name__ == "__main__":
    main()
