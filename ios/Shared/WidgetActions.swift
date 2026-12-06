import AppIntents
import Foundation
import WidgetKit

// Interactive widget actions. Widgets run outside the app, so a tap is queued in the
// shared App Group: the widget shows it at once, and the app applies it to the real
// data the next time it becomes active (WidgetActionQueue.drain).

enum WidgetActionQueue {
    struct Item: Codable, Equatable {
        var kind: String      // meal_eaten | meal_skipped | set_done
        var id: String        // meal id, or workout_day_exercises row id
        var date: String      // yyyy-MM-dd
        var at: Date
    }

    private static let key = "fitflow.widget.actions"
    private static var defaults: UserDefaults? { UserDefaults(suiteName: WidgetSummary.appGroup) }

    static var items: [Item] {
        guard let data = defaults?.data(forKey: key) else { return [] }
        return (try? JSONDecoder().decode([Item].self, from: data)) ?? []
    }

    private static func store(_ items: [Item]) {
        defaults?.set(try? JSONEncoder().encode(items), forKey: key)
    }

    static func add(_ kind: String, id: String, at date: Date = Date()) {
        let weekAgo = date.addingTimeInterval(-7 * 86_400)
        var list = items.filter { $0.at > weekAgo }
        // A meal is either eaten or skipped: the latest tap wins.
        if kind.hasPrefix("meal_") { list.removeAll { $0.kind.hasPrefix("meal_") && $0.id == id && $0.date == WidgetSummary.dayKey(date) } }
        store(list + [Item(kind: kind, id: id, date: WidgetSummary.dayKey(date), at: date)])
    }

    static func drain() -> [Item] {
        let all = items
        if !all.isEmpty { store([]) }
        return all
    }

    static func reloadWidgets() {
        for kind in WidgetSummary.allKinds { WidgetCenter.shared.reloadTimelines(ofKind: kind) }
    }
}

extension WidgetSummary {
    /// The summary with taps from the widgets (not yet applied by the app) counted in.
    func withQueuedActions() -> WidgetSummary {
        var s = withQueuedWater()
        let mine = WidgetActionQueue.items.filter { $0.date == date }
        for a in mine {
            switch a.kind {
            case "meal_eaten", "meal_skipped":
                if let i = s.meals.firstIndex(where: { $0.id == a.id }) {
                    s.meals[i].done = a.kind == "meal_eaten"
                    s.meals[i].skipped = a.kind == "meal_skipped"
                    if a.kind == "meal_eaten" { s.kcal += Double(s.meals[i].kcal ?? 0) }
                }
            case "set_done":
                if let i = s.workoutRows?.firstIndex(where: { $0.id == a.id }) {
                    s.workoutRows![i].done = min(s.workoutRows![i].sets, s.workoutRows![i].done + 1)
                }
            default: break
            }
        }
        if let last = mine.filter({ $0.kind == "set_done" }).max(by: { $0.at < $1.at }),
           let row = s.workoutRows?.first(where: { $0.id == last.id }) {
            let end = last.at.addingTimeInterval(TimeInterval(row.rest))
            s.restUntil = end > Date() ? end : nil
        }
        return s
    }

    /// The exercise to do next: the first one with sets left.
    var currentRow: WorkoutRow? { workoutRows?.first { $0.done < $0.sets } }
    var setsDone: Int { workoutRows?.reduce(0) { $0 + $1.done } ?? 0 }
    var setsTotal: Int { workoutRows?.reduce(0) { $0 + $1.sets } ?? 0 }
    var nextOpenMeal: MealSlot? {
        let now = Calendar.current.dateComponents([.hour, .minute], from: Date())
        let mins = (now.hour ?? 0) * 60 + (now.minute ?? 0)
        func m(_ t: String) -> Int { let p = t.split(separator: ":").compactMap { Int($0) }; return p.count == 2 ? p[0] * 60 + p[1] : 0 }
        let open = meals.filter { !$0.done && $0.skipped != true }
        return open.first { m($0.time) >= mins - 90 } ?? open.first
    }
}

// MARK: - Intents

struct MealDoneIntent: AppIntent {
    static var title: LocalizedStringResource = "סימון ארוחה"
    @Parameter(title: "ארוחה") var mealId: String
    @Parameter(title: "דילוג", default: false) var skip: Bool

    init() {}
    init(mealId: String, skip: Bool = false) { self.mealId = mealId; self.skip = skip }

    func perform() async throws -> some IntentResult {
        WidgetActionQueue.add(skip ? "meal_skipped" : "meal_eaten", id: mealId)
        WidgetActionQueue.reloadWidgets()
        return .result()
    }
}

struct SetDoneIntent: AppIntent {
    static var title: LocalizedStringResource = "סט בוצע"
    @Parameter(title: "תרגיל") var rowId: String

    init() {}
    init(rowId: String) { self.rowId = rowId }

    func perform() async throws -> some IntentResult {
        WidgetActionQueue.add("set_done", id: rowId)
        WidgetActionQueue.reloadWidgets()
        return .result()
    }
}

/// Where the app should open after a widget tap: workout | meals | coach | coach:checkin | coach:ask:<question>.
enum PendingRoute {
    private static let key = "fitflow.widget.route"
    private static var defaults: UserDefaults? { UserDefaults(suiteName: WidgetSummary.appGroup) }
    static func set(_ route: String) { defaults?.set(route, forKey: key) }
    static func take() -> String? {
        guard let r = defaults?.string(forKey: key) else { return nil }
        defaults?.removeObject(forKey: key)
        return r
    }
    static let notification = Notification.Name("fitflow.widget.route")
}

struct OpenFitflowIntent: AppIntent {
    static var title: LocalizedStringResource = "פתיחת FITFLOW"
    static var openAppWhenRun = true
    @Parameter(title: "יעד") var route: String

    init() {}
    init(route: String) { self.route = route }

    @MainActor
    func perform() async throws -> some IntentResult {
        PendingRoute.set(route)
        NotificationCenter.default.post(name: PendingRoute.notification, object: nil)
        return .result()
    }
}
