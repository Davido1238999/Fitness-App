import Foundation

/// The website's AI routes. Every call carries the App Store's signed proof of the
/// FITFLOW Pro subscription; the server checks it with Apple before doing paid work.
enum SiteAPI {
    static let defaultBase = "https://fitness-app-by-david.netlify.app"

    /// A custom server set in sync settings, or the default. The old address
    /// (davidfit.netlify.app) is no longer served, so a saved copy of it is ignored.
    static var base: String {
        let saved = UserDefaults.standard.string(forKey: "fitflow.site")?.trimmingCharacters(in: CharacterSet(charactersIn: "/ "))
        guard let saved, !saved.isEmpty, !saved.contains("davidfit.netlify.app") else { return defaultBase }
        return saved
    }

    enum Failure: LocalizedError {
        case notConfigured, proRequired(String), limit(String), server(String)
        var errorDescription: String? {
            switch self {
            case .notConfigured: return "ה-AI עוד לא מחובר בשרת. נסו שוב מאוחר יותר."
            case .proRequired(let m), .limit(let m), .server(let m): return m
            }
        }
    }

    /// Development builds only: the owner's key from `Resources/owner.key` (a local file that is
    /// never committed). The server accepts it in place of a purchase when the same value is set
    /// there as FITFLOW_OWNER_KEY, so the AI features can be tried before the store products exist.
    static let ownerKey: String? = {
        #if DEBUG
        guard let url = Bundle.main.url(forResource: "owner", withExtension: "key"),
              let raw = try? String(contentsOf: url, encoding: .utf8) else { return nil }
        let key = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        return key.isEmpty ? nil : key
        #else
        return nil
        #endif
    }()

    @MainActor
    static func post(_ path: String, body: [String: Any], timeout: TimeInterval = 60) async throws -> [String: Any] {
        var req = URLRequest(url: URL(string: "\(base)/api/\(path)")!, timeoutInterval: timeout)
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        if Subscriptions.shared.entitlementJWS == nil, Subscriptions.shared.isPro { await Subscriptions.shared.refresh() }
        if let jws = Subscriptions.shared.entitlementJWS { req.setValue(jws, forHTTPHeaderField: "x-fitflow-entitlement") }
        if let key = ownerKey { req.setValue(key, forHTTPHeaderField: "x-fitflow-owner") }
        req.httpBody = try JSONSerialization.data(withJSONObject: body)
        let (data, resp) = try await URLSession.shared.data(for: req)
        let code = (resp as? HTTPURLResponse)?.statusCode ?? 0
        let json = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] ?? [:]
        var message = json["error"] as? String ?? "שגיאה \(code)"
        // The development build opens the AI screens without a purchase, but the server side of
        // the AI is not working yet: say that plainly instead of showing a raw server error.
        if Subscriptions.unlockAll, Subscriptions.shared.entitlementJWS == nil, !(200..<300).contains(code), code != 429 {
            message = "ה-AI עוד לא פעיל בגרסת הבדיקה. שאר האפליקציה עובדת כרגיל."
        }
        switch code {
        case 200..<300: return json
        case 501: throw Failure.notConfigured
        case 401, 402: throw Failure.proRequired(message)
        case 429: throw Failure.limit(message)
        default: throw Failure.server(message)
        }
    }
}

/// Reads a menu or a workout plan (text, PDF or photo) through the website's /api/parse endpoint,
/// so the Claude API key stays on the server. Values the source does not state are left "missing";
/// foods the reference database knows are filled in and marked as estimates.
enum Importer {
    struct File { var data: Data; var mediaType: String }

    enum ImportError: LocalizedError {
        case server(String)
        case noAI
        var errorDescription: String? {
            switch self {
            case .server(let m): return m
            case .noAI: return "הייבוא החכם עוד לא מחובר באתר (חסר מפתח Claude API בשרת). אפשר להזין ידנית בינתיים."
            }
        }
    }

    private static func call(kind: String, text: String?, file: File?) async throws -> [String: Any] {
        var body: [String: Any] = ["kind": kind]
        if let text, !text.isEmpty { body["text"] = text }
        if let file { body["file"] = ["data": file.data.base64EncodedString(), "media_type": file.mediaType] }
        do {
            return try await SiteAPI.post("parse", body: body, timeout: 120)
        } catch SiteAPI.Failure.notConfigured {
            throw ImportError.noAI
        }
    }

    private static func num(_ v: Any?) -> Double? { (v as? NSNumber)?.doubleValue ?? (v as? String).flatMap(Double.init) }

    /// Fills one food: stated values first, then the reference database, else "missing".
    static func fillFood(name: String, quantity: Double, unit: String, grams: Double?, stated: Macros?) -> DraftFood {
        let g = grams ?? (unit == "g" || unit == "ml" ? quantity : nil)
        if let stated { return DraftFood(name: name, quantity: quantity, unit: unit, grams: g, macros: stated, source: .user) }
        if let ref = Library.shared.matchReference(name) {
            let grams = g ?? ((unit == "unit" || unit == "slice") ? ref.unit_grams.map { $0 * quantity } : nil)
            if let grams { return DraftFood(name: name, quantity: quantity, unit: unit, grams: grams, macros: ref.macros(grams: grams), source: .usda) }
        }
        return DraftFood(name: name, quantity: quantity, unit: unit, grams: g, macros: Macros(), source: .missing)
    }

    static func importMenu(text: String?, file: File?) async throws -> (meals: [DraftMeal], notes: [String]) {
        let json = try await call(kind: "menu", text: text, file: file)
        var snack = 0
        let meals = (json["meals"] as? [[String: Any]] ?? []).map { m -> DraftMeal in
            let name = m["name"] as? String ?? "ארוחה"
            var time = (m["time"] as? String) ?? ""
            if time.range(of: #"^\d{1,2}:\d{2}$"#, options: .regularExpression) != nil { time = time.count == 4 ? "0" + time : time } else {
                if name.contains("בוקר") { time = "07:30" } else if name.contains("צהר") { time = "13:30" } else if name.contains("ערב") { time = "20:00" }
                else { snack += 1; time = snack == 1 ? "10:30" : "16:30" }
            }
            let items = (m["items"] as? [[String: Any]] ?? []).map { f -> DraftFood in
                let kcal = num(f["calories"]), p = num(f["protein_g"])
                let stated = (kcal != nil || p != nil) ? Macros(calories: kcal ?? 0, protein_g: p ?? 0, carbs_g: num(f["carbs_g"]) ?? 0, fat_g: num(f["fat_g"]) ?? 0) : nil
                return fillFood(name: f["name"] as? String ?? "", quantity: num(f["quantity"]) ?? 1, unit: f["unit"] as? String ?? "unit",
                                grams: num(f["grams"]), stated: stated)
            }
            return DraftMeal(name: name, time: time, items: items)
        }
        return (meals, notesOf(json))
    }

    static func importWorkout(text: String?, file: File?, library: [Exercise]) async throws -> (days: [DraftDay], notes: [String]) {
        let json = try await call(kind: "workout", text: text, file: file)
        let days = (json["days"] as? [[String: Any]] ?? []).map { d -> DraftDay in
            let exercises = (d["exercises"] as? [[String: Any]] ?? []).map { e -> DraftExercise in
                let name = e["name"] as? String ?? ""
                let en = e["name_en"] as? String ?? ""
                let match = Library.matchExercise(name, in: library) ?? (en.isEmpty ? nil : Library.matchExercise(en, in: library))
                let reps: String = (e["reps"] as? String) ?? (num(e["reps"]).map { String(Int($0)) } ?? "10")
                return DraftExercise(name: name, exercise_id: match?.id, sets: Int(num(e["sets"]) ?? 3), reps: reps,
                                     weight_kg: num(e["weight_kg"]), rest_sec: Int(num(e["rest_sec"]) ?? 90))
            }
            let muscles = Array(Set(exercises.flatMap { ex in library.first { $0.id == ex.exercise_id }?.primary ?? [] }))
            return DraftDay(name: d["name"] as? String ?? "אימון", weekday: (num(d["weekday"])).map { Int($0) }, time: d["time"] as? String,
                            is_rest: d["is_rest"] as? Bool ?? false, muscle_groups: muscles, exercises: exercises)
        }
        return (days, notesOf(json))
    }

    private static func notesOf(_ json: [String: Any]) -> [String] {
        if let a = json["notes"] as? [String] { return a }
        if let s = json["notes"] as? String, !s.isEmpty { return [s] }
        return []
    }
}

/// Packaged products by name or barcode (crowd-sourced label data, shown as an estimate to verify).
enum OpenFoodFacts {
    static func isBarcode(_ q: String) -> Bool {
        q.trimmingCharacters(in: .whitespaces).range(of: #"^\d{8,14}$"#, options: .regularExpression) != nil
    }

    static func search(_ q: String) async throws -> [CatalogFood] {
        let fields = "code,product_name,product_name_he,brands,nutriments,serving_quantity"
        let trimmed = q.trimmingCharacters(in: .whitespaces)
        var comps: URLComponents
        if isBarcode(trimmed) {
            comps = URLComponents(string: "https://world.openfoodfacts.org/api/v2/product/\(trimmed).json")!
            comps.queryItems = [URLQueryItem(name: "fields", value: fields)]
        } else {
            comps = URLComponents(string: "https://search.openfoodfacts.org/search")!
            comps.queryItems = [URLQueryItem(name: "q", value: trimmed), URLQueryItem(name: "page_size", value: "25"),
                                URLQueryItem(name: "langs", value: "he,en"), URLQueryItem(name: "fields", value: fields)]
        }
        var req = URLRequest(url: comps.url!, timeoutInterval: 20)
        req.setValue("FITFLOW-iOS/1.0", forHTTPHeaderField: "User-Agent")
        let (data, _) = try await URLSession.shared.data(for: req)
        let json = (try JSONSerialization.jsonObject(with: data)) as? [String: Any] ?? [:]
        let products: [[String: Any]] = isBarcode(trimmed)
            ? ((json["product"] as? [String: Any]).map { [$0] } ?? [])
            : (json["hits"] as? [[String: Any]] ?? json["products"] as? [[String: Any]] ?? [])
        return products.compactMap(food)
    }

    private static func food(_ p: [String: Any]) -> CatalogFood? {
        let n = p["nutriments"] as? [String: Any] ?? [:]
        func v(_ k: String) -> Double? { (n[k] as? NSNumber)?.doubleValue ?? (n[k] as? String).flatMap(Double.init) }
        guard let kcal = v("energy-kcal_100g") ?? v("energy_100g").map({ $0 / 4.184 }) else { return nil }
        let code = p["code"] as? String ?? ""
        let name = [p["product_name_he"], p["product_name"]].compactMap { $0 as? String }.first { !$0.isEmpty } ?? "מוצר ללא שם"
        // Brands come as "a,b" (product API) or ["xx:a"] (search API).
        let brandList = (p["brands"] as? [String]) ?? (p["brands"] as? String).map { $0.components(separatedBy: ",") } ?? []
        let brand = brandList.map { $0.replacingOccurrences(of: #"^[a-z]{2}:"#, with: "", options: .regularExpression).trimmingCharacters(in: .whitespaces) }
            .first { !$0.isEmpty }
        let serving = (p["serving_quantity"] as? NSNumber)?.doubleValue ?? (p["serving_quantity"] as? String).flatMap(Double.init)
        return CatalogFood(id: "off_\(code)", user_id: "", name: name, brand: brand, barcode: code.isEmpty ? nil : code,
                           kcal_100g: kcal.round1, protein_100g: (v("proteins_100g") ?? 0).round1, carbs_100g: (v("carbohydrates_100g") ?? 0).round1,
                           fat_100g: (v("fat_100g") ?? 0).round1, unit_grams: serving.flatMap { $0 > 0 ? $0.round1 : nil },
                           source: .openfoodfacts, source_ref: "openfoodfacts.org/product/\(code)")
    }
}
