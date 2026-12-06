import ActivityKit
import AppIntents
import Foundation

/// The running workout on the Lock Screen and in the Dynamic Island.
struct WorkoutActivityAttributes: ActivityAttributes {
    struct ContentState: Codable, Hashable {
        var exercise: String?
        var setLabel: String?
        var detail: String?
        var rowId: String?        // planned exercise row, for the "set done" button
        var setsDone: Int
        var setsTotal: Int?       // nil in a free workout
        var volumeKg: Int
        var restEnd: Date?
    }

    var sessionId: String
    var name: String
    var startedAt: Date
}

/// "סט בוצע" in the Live Activity. Runs in the app (in the background), through the widget action queue.
struct LiveSetDoneIntent: LiveActivityIntent {
    static var title: LocalizedStringResource = "סט בוצע"
    @Parameter(title: "תרגיל") var rowId: String

    init() {}
    init(rowId: String) { self.rowId = rowId }

    func perform() async throws -> some IntentResult {
        WidgetActionQueue.add("set_done", id: rowId)
        WidgetActionQueue.reloadWidgets()
        await MainActor.run { NotificationCenter.default.post(name: Notification.Name("fitflow.apply.queued"), object: nil) }
        return .result()
    }
}
