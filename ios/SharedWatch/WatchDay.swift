import Foundation

/// What the iPhone sends the watch app: today's nutrition, meals, workout and coach tip.
/// Shared by the iPhone app and the watch app (WatchConnectivity application context).
struct WatchDay: Codable, Equatable {
    struct Meal: Codable, Equatable, Hashable, Identifiable {
        var id: String
        var name: String
        var time: String
        var kcal: Int?
        var items: [String]
        var done: Bool
        var skipped: Bool
    }

    struct Row: Codable, Equatable, Hashable, Identifiable {
        var id: String
        var name: String
        var sets: Int
        var reps: String
        var weight: Double?
        var rest: Int
        var done: Int
    }

    var date: String
    var name: String?
    var kcal: Int
    var kcalTarget: Int?
    var protein: Int
    var proteinTarget: Int?
    var waterMl: Int
    var waterGoal: Int
    var meals: [Meal]
    var workoutName: String?
    var restDay: Bool
    var workoutDone: Bool
    var rows: [Row]
    var coachTip: String?
    /// Smoking tracker, when turned on.
    var smokeToday: Int? = nil
    var smokeLimit: Int? = nil
    var smokeLast: Date? = nil

    static let contextKey = "day"

    var currentRow: Row? { rows.first { $0.done < $0.sets } }
    var setsDone: Int { rows.reduce(0) { $0 + $1.done } }
    var setsTotal: Int { rows.reduce(0) { $0 + $1.sets } }
    var nextMeal: Meal? { meals.first { !$0.done && !$0.skipped } }

    static func dayKey(_ d: Date = Date()) -> String {
        let f = DateFormatter()
        f.calendar = Calendar(identifier: .gregorian)
        f.locale = Locale(identifier: "en_US_POSIX")
        f.timeZone = .current
        f.dateFormat = "yyyy-MM-dd"
        return f.string(from: d)
    }
}

/// Messages from the watch to the iPhone. The iPhone applies them like widget taps.
enum WatchMessage {
    /// kind: water | meal_eaten | meal_skipped | set_done | workout_finish | watch_workout | smoke
    static func make(_ kind: String, id: String = "", ml: Int = 0) -> [String: Any] {
        ["kind": kind, "id": id, "ml": ml, "at": Date().timeIntervalSince1970, "date": WatchDay.dayKey()]
    }
}

#if DEBUG
extension WatchDay {
    static let sample = WatchDay(
        date: dayKey(), name: "דוד", kcal: 1340, kcalTarget: 2100, protein: 96, proteinTarget: 150,
        waterMl: 1500, waterGoal: 2500,
        meals: [Meal(id: "m1", name: "ארוחת בוקר", time: "08:00", kcal: 420, items: ["יוגורט", "גרנולה"], done: true, skipped: false),
                Meal(id: "m2", name: "צהריים", time: "13:00", kcal: 650, items: ["סלמון", "קינואה"], done: true, skipped: false),
                Meal(id: "m3", name: "ארוחת ערב", time: "19:30", kcal: 610, items: ["חזה עוף 200 ג׳", "אורז 150 ג׳", "סלט ירקות"], done: false, skipped: false)],
        workoutName: "פלג גוף עליון", restDay: false, workoutDone: false,
        rows: [Row(id: "r1", name: "לחיצת חזה במוט", sets: 4, reps: "6-8", weight: 62.5, rest: 120, done: 4),
               Row(id: "r2", name: "חתירה במוט", sets: 4, reps: "8-10", weight: 55, rest: 90, done: 2),
               Row(id: "r3", name: "לחיצת כתפיים", sets: 3, reps: "10", weight: 18, rest: 90, done: 0)],
        coachTip: "החלבון הוא החוליה החלשה השבוע: 118 גרם ביום מול יעד של 150. חטיף חלבון אחרי האימון יסגור את הפער.",
        smokeToday: 4, smokeLimit: 10, smokeLast: Date().addingTimeInterval(-5400))
}
#endif
