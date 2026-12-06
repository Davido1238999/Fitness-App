import AppIntents
import Foundation
import WidgetKit

/// Water added from a widget button. The widget runs outside the app, so a tap is
/// queued in the shared App Group; the widget counts it right away, and the app moves
/// it into the day's water log the next time it becomes active.
enum WaterQueue {
    struct Item: Codable, Equatable {
        var date: String      // yyyy-MM-dd
        var ml: Int
        var at: Date
    }

    private static let key = "fitflow.water.queue"
    private static var defaults: UserDefaults? { UserDefaults(suiteName: WidgetSummary.appGroup) }

    static var items: [Item] {
        guard let data = defaults?.data(forKey: key) else { return [] }
        return (try? JSONDecoder().decode([Item].self, from: data)) ?? []
    }

    private static func store(_ items: [Item]) {
        defaults?.set(try? JSONEncoder().encode(items), forKey: key)
    }

    static func add(_ ml: Int, at date: Date = Date()) {
        // Entries older than a week are dropped; the app normally drains the queue long before.
        let weekAgo = date.addingTimeInterval(-7 * 86_400)
        store(items.filter { $0.at > weekAgo } + [Item(date: WidgetSummary.dayKey(date), ml: ml, at: date)])
    }

    /// Water queued for a day that the app has not logged yet.
    static func pending(_ day: String) -> Int {
        items.filter { $0.date == day }.reduce(0) { $0 + $1.ml }
    }

    /// Removes and returns everything queued (called by the app).
    static func drain() -> [Item] {
        let all = items
        if !all.isEmpty { store([]) }
        return all
    }

    static let kind = "FITFLOWWater"
}

struct AddWaterIntent: AppIntent {
    static var title: LocalizedStringResource = "הוספת מים"
    static var description = IntentDescription("מוסיף כוס מים ליום ב-FITFLOW.")

    @Parameter(title: "כמות במ״ל", default: 250)
    var ml: Int

    init() {}
    init(ml: Int) { self.ml = ml }

    func perform() async throws -> some IntentResult {
        WaterQueue.add(max(50, min(ml, 2000)))
        WidgetCenter.shared.reloadTimelines(ofKind: WaterQueue.kind)
        WidgetCenter.shared.reloadTimelines(ofKind: WidgetSummary.kind)
        return .result()
    }
}

extension WidgetSummary {
    /// The summary with water tapped in widgets (and not yet logged by the app) counted in.
    func withQueuedWater() -> WidgetSummary {
        var s = self
        s.waterMl += WaterQueue.pending(date)
        return s
    }
}
