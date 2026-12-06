import Foundation

/// One food from the Israeli national nutrition database (Ministry of Health, data.gov.il),
/// built into Resources/foods_il.json by scripts/build_foods_il.py. Values per 100 g.
struct NationalFood: Decodable {
    var c: String        // food code in the national database
    var n: String        // Hebrew name
    var e: String?       // English name
    var k: Double        // kcal
    var p: Double        // protein
    var cb: Double       // carbohydrates
    var f: Double        // fat
    var u: Double?       // grams in one item (pita, roll, cup…), when known

    var catalog: CatalogFood {
        CatalogFood(id: "il_\(c)", user_id: "", name: n, brand: nil, barcode: nil, kcal_100g: k, protein_100g: p,
                    carbs_100g: cb, fat_100g: f, unit_grams: u, source: .usda,
                    source_ref: "מאגר התזונה הלאומי, משרד הבריאות · קוד \(c)")
    }
}

/// Every built-in food (national database plus the USDA reference foods), searchable by
/// name in Hebrew or English, by any word order, or by food code.
final class FoodDatabase {
    static let shared = FoodDatabase()

    private struct Entry {
        let food: CatalogFood
        let code: String?
        let name: String      // normalised Hebrew name
        let words: [String]
        let extra: String     // normalised English name and aliases
    }
    private let entries: [Entry]

    var count: Int { entries.count }

    private init() {
        let national: [NationalFood] = Bundle.main.url(forResource: "foods_il", withExtension: "json")
            .flatMap { try? Data(contentsOf: $0) }
            .flatMap { try? JSONDecoder().decode([NationalFood].self, from: $0) } ?? []
        var list: [Entry] = Library.shared.referenceFoods.map { r in
            let n = Library.norm(r.name)
            return Entry(food: r.catalog, code: nil, name: n, words: FoodDatabase.words(n),
                         extra: r.aliases.map(Library.norm).joined(separator: " | "))
        }
        list += national.map { f in
            let n = Library.norm(f.n)
            return Entry(food: f.catalog, code: f.c, name: n, words: FoodDatabase.words(n), extra: Library.norm(f.e ?? ""))
        }
        entries = list
    }

    private static func words(_ s: String) -> [String] {
        s.split(whereSeparator: { $0 == " " || $0 == "-" || $0 == "/" }).map(String.init)
    }

    /// Best matches first. Every word of the query must appear (any order); a name that starts
    /// with the query, or whose words start with its words, ranks above one that merely contains it.
    func search(_ query: String, limit: Int = 60) -> [CatalogFood] {
        let q = Library.norm(query)
        guard !q.isEmpty else { return [] }
        if q.allSatisfy(\.isNumber) {
            return entries.filter { $0.code?.hasPrefix(q) == true }.prefix(limit).map(\.food)
        }
        let tokens = FoodDatabase.words(q)
        var scored: [(Int, Int, CatalogFood)] = []
        for (i, e) in entries.enumerated() {
            var score = 0
            var ok = true
            for t in tokens {
                if e.words.contains(t) { score += 30 }
                else if e.words.contains(where: { $0.hasPrefix(t) }) { score += 20 }
                else if e.name.contains(t) { score += 8 }
                else if e.extra.contains(t) { score += 5 }
                else { ok = false; break }
            }
            guard ok else { continue }
            if e.name == q { score += 100 }
            else if e.name.hasPrefix(q) { score += 40 }
            if e.words.first.map({ $0.hasPrefix(tokens[0]) }) == true { score += 15 }
            score -= min(e.name.count / 6, 15)   // shorter, more generic names first
            scored.append((score, i, e.food))
        }
        scored.sort { $0.0 != $1.0 ? $0.0 > $1.0 : $0.1 < $1.1 }
        return scored.prefix(limit).map(\.2)
    }
}
