import UIKit

/// FITFLOW Pro: what is on the plate, from one photo, through the site's /api/meal-photo.
/// Every value is an estimate; the user adjusts portions before anything is logged.
enum MealVision {
    struct Item: Identifiable, Equatable {
        let id = UUID()
        var name: String
        /// Weight the estimate was made for; macros scale from it.
        var baseGrams: Double
        var base: Macros
        var grams: Double
        var confidence: String   // low | medium | high
        var included = true

        var macros: Macros {
            guard baseGrams > 0 else { return base }
            let f = grams / baseGrams
            return Macros(calories: (base.calories * f).rounded(), protein_g: (base.protein_g * f).round1,
                          carbs_g: (base.carbs_g * f).round1, fat_g: (base.fat_g * f).round1)
        }

        var logged: LoggedItem {
            LoggedItem(name: name, quantity: grams.rounded(), unit: "g", grams: grams.rounded(), macros: macros, source: .ai_estimate)
        }
    }

    struct Result {
        var isFood: Bool
        var items: [Item]
        var notes: [String]
    }

    /// Longest side 1024 px, JPEG: enough detail to judge portions, and a small upload.
    static func prepare(_ image: UIImage) -> Data? {
        let maxSide: CGFloat = 1024
        let scale = min(1, maxSide / max(image.size.width, image.size.height))
        let size = CGSize(width: (image.size.width * scale).rounded(), height: (image.size.height * scale).rounded())
        let format = UIGraphicsImageRendererFormat.default()
        format.scale = 1
        let resized = UIGraphicsImageRenderer(size: size, format: format).image { _ in image.draw(in: CGRect(origin: .zero, size: size)) }
        return resized.jpegData(compressionQuality: 0.72)
    }

    @MainActor
    static func analyze(_ image: UIImage, note: String?) async throws -> Result {
        guard let jpg = prepare(image) else { throw SiteAPI.Failure.server("לא הצלחנו לקרוא את התמונה.") }
        var body: [String: Any] = ["image": ["data": jpg.base64EncodedString(), "media_type": "image/jpeg"]]
        if let note, !note.trimmingCharacters(in: .whitespaces).isEmpty { body["note"] = note }
        let json = try await SiteAPI.post("meal-photo", body: body, timeout: 60)
        func n(_ v: Any?) -> Double { (v as? NSNumber)?.doubleValue ?? 0 }
        let items = (json["items"] as? [[String: Any]] ?? []).compactMap { i -> Item? in
            guard let name = i["name"] as? String, !name.isEmpty else { return nil }
            let g = max(n(i["grams"]), 1)
            let m = Macros(calories: n(i["calories"]).rounded(), protein_g: n(i["protein_g"]).round1, carbs_g: n(i["carbs_g"]).round1, fat_g: n(i["fat_g"]).round1)
            return Item(name: name, baseGrams: g, base: m, grams: g.rounded(), confidence: i["confidence"] as? String ?? "medium")
        }
        return Result(isFood: json["is_food"] as? Bool ?? !items.isEmpty, items: items, notes: json["notes"] as? [String] ?? [])
    }
}
