import Foundation

/// Apple Health numbers for the widgets: steps (today and the last 7 days) and
/// heart rate. Written by the app after every Health sync, including the background
/// wake-ups HealthKit sends when new steps or heart rate samples arrive.
struct WidgetHealth: Codable, Equatable {
    struct DaySteps: Codable, Equatable, Hashable {
        var date: String      // yyyy-MM-dd
        var steps: Int
    }
    struct HourRange: Codable, Equatable, Hashable {
        var hour: Int         // 0-23
        var min: Int
        var max: Int
    }

    var date: String
    var updated: Date
    var steps: Int
    var stepGoal: Int
    var distanceKm: Double?
    var activeKcal: Int?
    var week: [DaySteps]      // 7 days, oldest first, today last
    var heartRate: Int?
    var heartRateAt: Date?
    var restingHR: Int?
    var hrHours: [HourRange]  // today

    static let stepsKind = "FITFLOWSteps"
    static let stepsWeekKind = "FITFLOWStepsWeek"
    static let heartKind = "FITFLOWHeart"
    static let kinds = [stepsKind, stepsWeekKind, heartKind]

    private static var url: URL? {
        FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: WidgetSummary.appGroup)?
            .appendingPathComponent("widget-health.json")
    }

    static func load() -> WidgetHealth? {
        guard let url, let data = try? Data(contentsOf: url) else { return nil }
        return try? JSONDecoder().decode(WidgetHealth.self, from: data)
    }

    /// Returns true when the stored numbers changed (the update time alone does not count).
    @discardableResult
    func save() -> Bool {
        guard let url = Self.url else { return false }
        var old = Self.load()
        old?.updated = updated
        guard old != self, let data = try? JSONEncoder().encode(self) else { return false }
        try? data.write(to: url, options: .atomic)
        return true
    }

    var weekAverage: Int {
        let days = week.filter { $0.steps > 0 }
        return days.isEmpty ? 0 : days.reduce(0) { $0 + $1.steps } / days.count
    }

    /// A new day before the app has synced: today's counters start at zero.
    func freshDay(_ key: String) -> WidgetHealth {
        guard key != date else { return self }
        var s = self
        s.date = key; s.steps = 0; s.distanceKm = nil; s.activeKcal = nil; s.hrHours = []
        if !s.week.contains(where: { $0.date == key }) {
            s.week = Array((s.week + [DaySteps(date: key, steps: 0)]).suffix(7))
        }
        return s
    }

    static var sample: WidgetHealth {
        let cal = Calendar.current
        let counts = [7420, 10230, 5310, 8890, 12040, 6650, 6840]
        let week = counts.enumerated().map { i, n in
            DaySteps(date: WidgetSummary.dayKey(cal.date(byAdding: .day, value: i - 6, to: Date())!), steps: n)
        }
        let hours = (6...14).map { h in HourRange(hour: h, min: 56 + (h % 3) * 3, max: h == 8 ? 142 : 72 + (h * 7) % 25) }
        return WidgetHealth(date: WidgetSummary.dayKey(), updated: Date(), steps: 6840, stepGoal: 8000, distanceKm: 4.9,
                            activeKcal: 412, week: week, heartRate: 74, heartRateAt: Date().addingTimeInterval(-9 * 60),
                            restingHR: 58, hrHours: hours)
    }
}
