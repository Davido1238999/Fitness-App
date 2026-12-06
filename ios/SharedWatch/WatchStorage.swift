import Foundation

/// The watch app and its widgets (Smart Stack, complications) share today's data through the App Group.
extension WatchDay {
    static let appGroup = "group.com.davidfit.fitflow"
    private static let storageKey = "fitflow.watch.day"
    private static var defaults: UserDefaults { UserDefaults(suiteName: appGroup) ?? .standard }

    static func load() -> WatchDay? {
        guard let data = defaults.data(forKey: storageKey) else { return nil }
        return try? JSONDecoder().decode(WatchDay.self, from: data)
    }

    func save() {
        if let data = try? JSONEncoder().encode(self) { Self.defaults.set(data, forKey: Self.storageKey) }
    }

    /// Same targets, nothing logged yet (for the widget's midnight entry).
    func freshDay(_ key: String) -> WatchDay {
        var d = self
        d.date = key; d.kcal = 0; d.protein = 0; d.waterMl = 0
        d.meals = meals.map { var m = $0; m.done = false; m.skipped = false; return m }
        d.workoutName = nil; d.restDay = false; d.workoutDone = false; d.rows = []
        return d
    }
}
