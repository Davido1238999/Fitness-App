import Foundation

/// What the widgets show, written by the app into the shared App Group container
/// whenever the data changes. The widget extension only reads it.
struct WidgetSummary: Codable, Equatable {
    struct MealSlot: Codable, Equatable, Hashable {
        var name: String
        var time: String      // HH:mm
        var done: Bool
    }

    var date: String          // yyyy-MM-dd, the day these numbers belong to
    var name: String?
    var kcal: Double
    var kcalTarget: Double?
    var protein: Double
    var proteinTarget: Double?
    var carbs: Double
    var carbsTarget: Double?
    var fat: Double
    var fatTarget: Double?
    var waterMl: Int
    var waterGoal: Int?
    var meals: [MealSlot]
    var workoutName: String?
    var workoutDone: Bool
    var restDay: Bool

    static let appGroup = "group.com.davidfit.fitflow"
    static let kind = "FITFLOWToday"

    private static var url: URL? {
        FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: appGroup)?
            .appendingPathComponent("widget-summary.json")
    }

    static func load() -> WidgetSummary? {
        guard let url, let data = try? Data(contentsOf: url) else { return nil }
        return try? JSONDecoder().decode(WidgetSummary.self, from: data)
    }

    /// Returns true when the stored summary changed.
    @discardableResult
    func save() -> Bool {
        guard let url = Self.url, Self.load() != self, let data = try? JSONEncoder().encode(self) else { return false }
        try? data.write(to: url, options: .atomic)
        return true
    }

    static func dayKey(_ d: Date = Date()) -> String {
        let f = DateFormatter()
        f.calendar = Calendar(identifier: .gregorian)
        f.locale = Locale(identifier: "en_US_POSIX")
        f.timeZone = .current
        f.dateFormat = "yyyy-MM-dd"
        return f.string(from: d)
    }

    /// The same targets with nothing eaten yet: what a new day looks like before the app is opened.
    func freshDay(_ key: String) -> WidgetSummary {
        var s = self
        s.date = key; s.kcal = 0; s.protein = 0; s.carbs = 0; s.fat = 0; s.waterMl = 0
        s.meals = meals.map { MealSlot(name: $0.name, time: $0.time, done: false) }
        s.workoutName = nil; s.workoutDone = false; s.restDay = false
        return s
    }

    static let sample = WidgetSummary(
        date: dayKey(), name: "דוד", kcal: 1340, kcalTarget: 2100, protein: 96, proteinTarget: 150,
        carbs: 140, carbsTarget: 220, fat: 44, fatTarget: 65, waterMl: 1500, waterGoal: 2500,
        meals: [MealSlot(name: "ארוחת בוקר", time: "08:00", done: true),
                MealSlot(name: "צהריים", time: "13:00", done: true),
                MealSlot(name: "ארוחת ערב", time: "19:30", done: false)],
        workoutName: "פלג גוף עליון", workoutDone: false, restDay: false)
}
