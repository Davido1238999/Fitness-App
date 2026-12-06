import AppIntents
import Foundation
import WidgetKit

/// Smoking tracker and quit plan. Kept in the App Group so the widget button, the watch
/// and the app all log to the same place. Stays on this device.
struct SmokeState: Codable, Equatable {
    enum Mode: String, Codable, CaseIterable { case reduce, quit }

    var enabled = false
    var mode: Mode = .reduce
    /// Cigarettes a day before starting.
    var baseline = 15
    var perPack = 20
    var packPrice = 38.0
    /// The day the plan started.
    var start = Date()
    /// Length of the gradual reduction, in weeks (reduce mode).
    var weeks = 6
    var logs: [Date] = []
    var cravingsBeaten: [Date] = []

    // MARK: Numbers

    private var cal: Calendar { Calendar.current }

    func count(on day: Date = Date()) -> Int { logs.filter { cal.isDate($0, inSameDayAs: day) }.count }

    /// Today's allowance: steps down from the baseline to 0 over the plan (reduce), or 0 (quit).
    func limit(on day: Date = Date()) -> Int {
        guard mode == .reduce else { return 0 }
        let days = max(0, cal.dateComponents([.day], from: cal.startOfDay(for: start), to: cal.startOfDay(for: day)).day ?? 0)
        let total = max(1, weeks * 7)
        let week = days / 7   // drops once a week, so each step is predictable
        let perWeek = Double(baseline) / Double(max(1, weeks))
        return max(0, Int((Double(baseline) - perWeek * Double(week + 1)).rounded(.up))) * (days < total ? 1 : 0)
    }

    var last: Date? { logs.max() }
    /// Since the last cigarette (or the start, when none was logged).
    var smokeFreeSince: Date { max(last ?? start, start) }

    var pricePerCigarette: Double { packPrice / Double(max(1, perPack)) }

    /// Money not spent since the start, against the old habit.
    var saved: Double {
        let days = max(1, Double(Date().timeIntervalSince(start)) / 86_400)
        let expected = Double(baseline) * days
        return max(0, (expected - Double(logs.filter { $0 >= start }.count)) * pricePerCigarette)
    }

    var notSmoked: Int {
        let days = max(0, Date().timeIntervalSince(start) / 86_400)
        return max(0, Int(Double(baseline) * days) - logs.filter { $0 >= start }.count)
    }

    /// Days in a row (ending yesterday, plus today if still on track) within the allowance.
    var streak: Int {
        var n = 0
        var day = cal.startOfDay(for: Date())
        if count(on: day) <= limit(on: day) { n += 1 }
        day = cal.date(byAdding: .day, value: -1, to: day)!
        while day >= cal.startOfDay(for: start), count(on: day) <= limit(on: day) {
            n += 1
            day = cal.date(byAdding: .day, value: -1, to: day)!
        }
        return n
    }

    /// What the body has gained since the last cigarette.
    static let milestones: [(TimeInterval, String)] = [
        (20 * 60, "הדופק ולחץ הדם חוזרים לנורמה"),
        (12 * 3600, "רמת הפחמן החד-חמצני בדם יורדת לנורמה"),
        (48 * 3600, "חוש הטעם והריח מתחילים להשתפר"),
        (72 * 3600, "הנשימה קלה יותר, הסמפונות נרגעים"),
        (14 * 86_400, "זרימת הדם ותפקוד הריאות משתפרים"),
        (30 * 86_400, "פחות שיעול וקוצר נשימה"),
        (365 * 86_400, "הסיכון למחלת לב יורד בחצי"),
    ]

    func nextMilestone(now: Date = Date()) -> (TimeInterval, String)? {
        let t = now.timeIntervalSince(smokeFreeSince)
        return Self.milestones.first { $0.0 > t }
    }
    func reachedMilestones(now: Date = Date()) -> [(TimeInterval, String)] {
        let t = now.timeIntervalSince(smokeFreeSince)
        return Self.milestones.filter { $0.0 <= t }
    }
}

enum SmokeStore {
    static let kind = "FITFLOWSmoke"
    private static let key = "fitflow.smoke"
    private static var defaults: UserDefaults? { UserDefaults(suiteName: WidgetSummary.appGroup) }

    static var state: SmokeState {
        get { defaults?.data(forKey: key).flatMap { try? JSONDecoder().decode(SmokeState.self, from: $0) } ?? SmokeState() }
        set { defaults?.set(try? JSONEncoder().encode(newValue), forKey: key) }
    }

    static func update(_ change: (inout SmokeState) -> Void) {
        var s = state
        change(&s)
        // Keep a year of history.
        let yearAgo = Date().addingTimeInterval(-366 * 86_400)
        s.logs.removeAll { $0 < yearAgo }
        s.cravingsBeaten.removeAll { $0 < yearAgo }
        state = s
        WidgetCenter.shared.reloadTimelines(ofKind: kind)
    }

    static func log(at date: Date = Date()) { update { $0.logs.append(date) } }
    static func undoLast() { update { s in if let i = s.logs.indices.max(by: { s.logs[$0] < s.logs[$1] }) { s.logs.remove(at: i) } } }
}

/// The widget button: marks a cigarette without opening the app.
struct LogCigaretteIntent: AppIntent {
    static var title: LocalizedStringResource = "סימון סיגריה"
    static var description = IntentDescription("רושם סיגריה ב-FITFLOW.")
    func perform() async throws -> some IntentResult {
        SmokeStore.log()
        return .result()
    }
}

extension SmokeState {
    static var sample: SmokeState {
        var s = SmokeState(enabled: true, mode: .reduce, baseline: 15, start: Date().addingTimeInterval(-9 * 86_400), weeks: 6)
        s.logs = (0..<6).map { Date().addingTimeInterval(-Double($0) * 5400 - 3600) }
        return s
    }
}
