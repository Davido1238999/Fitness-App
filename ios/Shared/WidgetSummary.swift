import Foundation

/// What the widgets show, written by the app into the shared App Group container
/// whenever the data changes. The widget extension only reads it.
struct WidgetSummary: Codable, Equatable {
    struct MealSlot: Codable, Equatable, Hashable {
        var name: String
        var time: String      // HH:mm
        var done: Bool
        var id: String? = nil
        var kcal: Int? = nil
        var items: [String]? = nil
        var skipped: Bool? = nil
    }

    /// One exercise of today's workout, with how many sets are already logged today.
    struct WorkoutRow: Codable, Equatable, Hashable {
        var id: String        // workout_day_exercises row
        var name: String
        var sets: Int
        var reps: String
        var weight: Double?
        var rest: Int
        var done: Int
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
    var workoutRows: [WorkoutRow]? = nil
    var coachTip: String? = nil
    var coachPending: Int? = nil
    var checkinDue: Bool? = nil
    /// Not stored: set from the widget action queue, the end of the rest after the last set tapped.
    var restUntil: Date? = nil

    private enum CodingKeys: String, CodingKey {
        case date, name, kcal, kcalTarget, protein, proteinTarget, carbs, carbsTarget, fat, fatTarget, waterMl, waterGoal
        case meals, workoutName, workoutDone, restDay, workoutRows, coachTip, coachPending, checkinDue
    }

    /// Every widget that shows this summary, reloaded together after a change.
    static let allKinds = [kind, "FITFLOWWater", "FITFLOWMeal", "FITFLOWWorkout", "FITFLOWCoach", "FITFLOWSmoke"]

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
        s.meals = meals.map { MealSlot(name: $0.name, time: $0.time, done: false, id: $0.id, kcal: $0.kcal, items: $0.items) }
        s.workoutName = nil; s.workoutDone = false; s.restDay = false; s.workoutRows = nil; s.restUntil = nil
        return s
    }

    static let sample = WidgetSummary(
        date: dayKey(), name: "דוד", kcal: 1340, kcalTarget: 2100, protein: 96, proteinTarget: 150,
        carbs: 140, carbsTarget: 220, fat: 44, fatTarget: 65, waterMl: 1500, waterGoal: 2500,
        meals: [MealSlot(name: "ארוחת בוקר", time: "08:00", done: true, id: "m1", kcal: 420),
                MealSlot(name: "צהריים", time: "13:00", done: true, id: "m2", kcal: 650),
                MealSlot(name: "ארוחת ערב", time: "19:30", done: false, id: "m3", kcal: 610,
                         items: ["חזה עוף 200 ג׳", "אורז 150 ג׳", "סלט ירקות"])],
        workoutName: "פלג גוף עליון", workoutDone: false, restDay: false,
        workoutRows: [WorkoutRow(id: "r1", name: "לחיצת חזה במוט", sets: 4, reps: "6-8", weight: 62.5, rest: 120, done: 4),
                      WorkoutRow(id: "r2", name: "חתירה במוט", sets: 4, reps: "8-10", weight: 55, rest: 90, done: 2),
                      WorkoutRow(id: "r3", name: "לחיצת כתפיים במשקולות", sets: 3, reps: "10", weight: 18, rest: 90, done: 0),
                      WorkoutRow(id: "r4", name: "מתח", sets: 3, reps: "8", weight: nil, rest: 90, done: 0)],
        coachTip: "החלבון הוא החוליה החלשה השבוע: 118 גרם ביום מול יעד של 150. חטיף חלבון אחד אחרי האימון יסגור את הפער.",
        coachPending: 2, checkinDue: true)
}
