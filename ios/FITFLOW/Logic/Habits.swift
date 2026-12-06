import Foundation

/// A habit the user can put in focus. Some fill themselves from data the app already has
/// (water, workouts, protein); steps and sleep come from Apple Health or by hand;
/// the rest are a tap (+1 or done).
struct HabitDef: Identifiable, Hashable {
    enum Kind: Hashable { case auto, counter(Double), check, entry }
    let id: String          // the daily_habits key
    let name: String
    let icon: String
    let unit: String
    let target: Double
    let kind: Kind

    static let all: [HabitDef] = [
        HabitDef(id: "water", name: "שתייה", icon: "drop.fill", unit: "מ״ל", target: 2500, kind: .auto),
        HabitDef(id: "workout", name: "אימון", icon: "dumbbell.fill", unit: "", target: 1, kind: .auto),
        HabitDef(id: "protein", name: "חלבון", icon: "fish.fill", unit: "ג׳", target: 150, kind: .auto),
        HabitDef(id: "steps", name: "הליכה", icon: "figure.walk", unit: "צעדים", target: 8000, kind: .entry),
        HabitDef(id: "sleep_h", name: "שינה", icon: "bed.double.fill", unit: "שעות", target: 7, kind: .entry),
        HabitDef(id: "veggies", name: "ירקות", icon: "carrot.fill", unit: "מנות", target: 5, kind: .counter(1)),
        HabitDef(id: "fruit", name: "פירות", icon: "applelogo", unit: "מנות", target: 2, kind: .counter(1)),
        HabitDef(id: "stretch", name: "מתיחות", icon: "figure.flexibility", unit: "", target: 1, kind: .check),
        HabitDef(id: "no_sugar", name: "בלי מתוק", icon: "birthday.cake", unit: "", target: 1, kind: .check),
        HabitDef(id: "breathe", name: "5 דקות נשימה", icon: "wind", unit: "", target: 1, kind: .check),
        HabitDef(id: "screens", name: "בלי מסכים לפני השינה", icon: "moon.zzz.fill", unit: "", target: 1, kind: .check),
    ]
    static func get(_ id: String) -> HabitDef? { all.first { $0.id == id } }
    static let defaultFocus = ["water", "workout", "steps", "veggies"]
    static let maxFocus = 5
}

enum DayMark { case done, partial, missed, off, future }

extension AppStore {
    /// The habits the user chose to focus on (kept on this device).
    var habitFocus: [String] {
        get { (UserDefaults.standard.array(forKey: "fitflow.habitFocus") as? [String]) ?? HabitDef.defaultFocus }
        set { UserDefaults.standard.set(newValue, forKey: "fitflow.habitFocus"); data = data }   // touch to refresh views
    }

    func habitTarget(_ h: HabitDef) -> Double {
        switch h.id {
        case "water": return Double(profile?.water_goal_ml ?? 2500)
        case "protein": return Double(profile?.protein_target_g ?? 150)
        default: return profile?.habit_targets[h.id] ?? h.target
        }
    }

    func habitValue(_ h: HabitDef, on d: ISODate) -> Double? {
        switch h.id {
        case "water": let ml = data.water(d); return ml > 0 ? Double(ml) : nil
        case "protein": let p = data.consumed(d).protein_g; return p > 0 ? p : nil
        case "workout": return data.workout_sessions.contains { $0.date == d && $0.status == "completed" } ? 1 : nil
        default: return habit(h.id, date: d)
        }
    }

    func habitMark(_ h: HabitDef, on d: ISODate) -> DayMark {
        if d > Clock.today() { return .future }
        let v = habitValue(h, on: d) ?? 0
        if v >= habitTarget(h) { return .done }
        // A planned rest day doesn't break the workout streak.
        if h.id == "workout", data.workoutFor(d)?.is_rest ?? true { return .off }
        if v > 0 { return .partial }
        return .missed
    }

    /// Days in a row the habit was met, counting back from today (today only once it is done).
    func habitStreak(_ h: HabitDef) -> Int {
        var d = Clock.today(), n = 0
        if habitMark(h, on: d) != .done { d = Clock.addDays(d, -1) }
        for _ in 0..<365 {
            switch habitMark(h, on: d) {
            case .done: n += 1
            case .off: break
            default: return n
            }
            d = Clock.addDays(d, -1)
        }
        return n
    }

    /// The tap on a habit row: +step for counters, toggle for checks.
    func habitTap(_ h: HabitDef, on d: ISODate = Clock.today()) {
        let v = habit(h.id, date: d) ?? 0
        switch h.kind {
        case .counter(let step): setHabit(h.id, value: v + step, date: d)
        case .check: setHabit(h.id, value: v >= 1 ? 0 : 1, date: d)
        default: return
        }
        let after = habitValue(h, on: d) ?? 0
        if after >= habitTarget(h) && v < habitTarget(h) { Haptics.success() } else { Haptics.tap() }
    }
}
