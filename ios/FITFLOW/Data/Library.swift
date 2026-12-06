import Foundation
import CoreGraphics

/// Data shared with the website, exported by scripts/export-ios-data.mjs into Resources/library.json:
/// the built-in exercise library, sampled animation frames and USDA reference foods.
struct RigFrame: Decodable {
    var joints: [String: [Double]?]
    var props: [RigProp]
    var bar: [Double]?

    func point(_ name: String) -> CGPoint? {
        guard let v = joints[name] ?? nil, v.count == 2 else { return nil }
        return CGPoint(x: v[0], y: v[1])
    }
}

struct RigProp: Decodable {
    var kind: String
    var a: [Double]?
    var b: [Double]?
    var pa: CGPoint? { a.flatMap { $0.count == 2 ? CGPoint(x: $0[0], y: $0[1]) : nil } }
    var pb: CGPoint? { b.flatMap { $0.count == 2 ? CGPoint(x: $0[0], y: $0[1]) : nil } }
}

struct RigAngle: Decodable {
    var at: String
    var from: String
    var to: String
    var label: String
}

struct Rig: Decodable {
    var concentric_first: Bool
    var highlight: [String]
    var angles: [RigAngle]
    var tracked: String
    var is_static: Bool
    var frames: [RigFrame]
}

struct ReferenceFood: Decodable {
    var id: String
    var name: String
    var aliases: [String]
    var kcal_100g: Double
    var protein_100g: Double
    var carbs_100g: Double
    var fat_100g: Double
    var unit_grams: Double?
    var source_ref: String

    var catalog: CatalogFood {
        CatalogFood(id: id, user_id: "", name: name, brand: nil, barcode: nil, kcal_100g: kcal_100g, protein_100g: protein_100g,
                    carbs_100g: carbs_100g, fat_100g: fat_100g, unit_grams: unit_grams, source: .usda, source_ref: source_ref)
    }
}

final class Library {
    static let shared = Library()

    let exercises: [Exercise]
    let rigs: [String: Rig]
    let referenceFoods: [ReferenceFood]
    private let byId: [ID: Exercise]

    private init() {
        struct File: Decodable {
            var exercises: [Exercise]
            var rigs: [String: Rig]
            var reference_foods: [ReferenceFood]
        }
        let file: File? = Bundle.main.url(forResource: "library", withExtension: "json")
            .flatMap { try? Data(contentsOf: $0) }
            .flatMap { try? JSONDecoder().decode(File.self, from: $0) }
        exercises = file?.exercises ?? []
        rigs = file?.rigs ?? [:]
        referenceFoods = file?.reference_foods ?? []
        byId = Dictionary(exercises.map { ($0.id, $0) }, uniquingKeysWith: { a, _ in a })
    }

    func builtIn(_ id: ID) -> Exercise? { byId[id] }

    /// Normalises Hebrew/English food and exercise names for matching.
    static func norm(_ s: String) -> String {
        let stripped = s.lowercased().filter { !"״\"'׳.,()".contains($0) }
        return stripped.split(whereSeparator: { $0 == " " || $0 == "\t" }).joined(separator: " ")
    }

    /// Reference food whose alias appears in the name. Longest alias wins.
    func matchReference(_ name: String) -> CatalogFood? {
        let n = Library.norm(name)
        var best: (ReferenceFood, Int)?
        for f in referenceFoods {
            for a in f.aliases {
                let al = Library.norm(a)
                if !al.isEmpty, n.contains(al), al.count > (best?.1 ?? 0) { best = (f, al.count) }
            }
        }
        return best?.0.catalog
    }

    /// Same scoring as the web app's matchExercise.
    static func matchExercise(_ name: String, in library: [Exercise]) -> Exercise? {
        let n = norm(name)
        guard !n.isEmpty else { return nil }
        var best: (Exercise, Int)?
        for ex in library {
            for cand in [ex.name_he, ex.name_en] {
                let c = norm(cand)
                guard !c.isEmpty else { continue }
                var score = 0
                if c == n { score = 100 }
                else if n.contains(c) { score = 60 + c.count }
                else if c.contains(n) && n.count >= 4 { score = 40 + n.count }
                else {
                    let tokens = n.split(separator: " ").map(String.init).filter { $0.count > 2 }
                    let hits = tokens.filter { c.contains($0) }.count
                    if !tokens.isEmpty && Double(hits) / Double(tokens.count) >= 0.6 { score = 20 + hits * 5 }
                }
                if score > 0 && score > (best?.1 ?? 0) { best = (ex, score) }
            }
        }
        return best?.0
    }
}

// MARK: - Labels shared across screens

enum Labels {
    static let muscle: [String: String] = [
        "chest": "חזה", "back": "גב", "lats": "גב רחב", "traps": "טרפזים", "shoulders": "כתפיים", "biceps": "יד קדמית",
        "triceps": "יד אחורית", "forearms": "אמות", "abs": "בטן", "obliques": "אלכסוניים", "lower_back": "גב תחתון",
        "glutes": "ישבן", "quads": "ארבע ראשי", "hamstrings": "המסטרינג", "calves": "תאומים", "adductors": "מקרבים",
        "cardio": "אירובי", "mobility": "מוביליטי",
    ]
    static let category: [String: String] = [
        "chest": "חזה", "back": "גב", "shoulders": "כתפיים", "biceps": "יד קדמית", "triceps": "יד אחורית",
        "legs": "רגליים", "glutes": "ישבן", "abs": "בטן", "cardio": "אירובי", "mobility": "מוביליטי",
    ]
    static let equipment: [String: String] = [
        "barbell": "מוט", "dumbbell": "משקולות יד", "bench": "ספסל", "cable": "כבל", "machine": "מכונה",
        "pullup_bar": "מתח", "bodyweight": "משקל גוף", "mat": "מזרן", "kettlebell": "קטלבל", "band": "גומייה",
        "dip_bars": "מקבילים", "treadmill": "הליכון", "bike": "אופניים", "rower": "חתירה",
        "box": "קופסת קפיצה", "jump_rope": "חבל קפיצה", "smith": "מכונת סמית׳", "elliptical": "אליפטיקל",
        "stair": "מכונת מדרגות", "ski_erg": "סקי-ארג", "sled": "מזחלת",
    ]
    static let difficulty: [String: String] = ["beginner": "מתחיל", "intermediate": "בינוני", "advanced": "מתקדם"]
    static let goal: [String: String] = [
        "fat_loss": "ירידה באחוזי שומן", "muscle_gain": "עלייה במסת שריר", "recomp": "Recomposition",
        "strength": "שיפור כוח", "endurance": "שיפור סיבולת",
    ]
    static let activity: [String: String] = [
        "sedentary": "יושבני", "light": "פעילות קלה (1–3 אימונים)", "moderate": "בינונית (3–5 אימונים)",
        "active": "גבוהה (6–7 אימונים)", "very_active": "גבוהה מאוד",
    ]
    static let experience: [String: String] = ["beginner": "מתחיל", "intermediate": "בינוני", "advanced": "מתקדם"]
    static let reminder: [String: String] = [
        "meal": "ארוחות", "workout": "אימונים", "water": "שתייה", "rest": "מנוחה ושינה", "weigh_in": "שקילה", "photo": "תמונת התקדמות", "weekly": "סיכום שבועי",
    ]
    static let units: [(String, String)] = [("g", "גרם"), ("ml", "מ״ל"), ("unit", "יח׳"), ("slice", "פרוסה"), ("tbsp", "כף"), ("tsp", "כפית"), ("cup", "כוס")]
    static func unit(_ u: String) -> String { units.first { $0.0 == u }?.1 ?? u }
}
