import Foundation

/// A supplement the user takes: when (one or more times a day), how much, and whether to remind.
/// The list lives on this device; what was taken is logged in daily_habits ("supp:<id>" = doses taken),
/// so it syncs with the rest of the day.
struct Supplement: Codable, Identifiable, Hashable {
    var id: String = newID()
    var name: String
    var dose: String
    var icon: String
    var times: [String]          // "08:00", one per dose
    var remind = true
    /// Protein powder and the like: taking it also adds these macros to the food log.
    var macros: Macros? = nil

    var habitKey: String { "supp:\(id)" }
}

enum SupplementStore {
    private static let key = "fitflow.supplements"
    static var list: [Supplement] {
        get { (UserDefaults.standard.data(forKey: key)).flatMap { try? JSONDecoder().decode([Supplement].self, from: $0) } ?? [] }
        set { UserDefaults.standard.set(try? JSONEncoder().encode(newValue), forKey: key) }
    }

    /// Common choices, so adding one is a tap.
    static let presets: [Supplement] = [
        Supplement(name: "קריאטין", dose: "5 ג׳", icon: "bolt.fill", times: ["09:00"]),
        Supplement(name: "אבקת חלבון", dose: "סקופ (30 ג׳)", icon: "takeoutbag.and.cup.and.straw.fill", times: ["18:30"],
                   macros: Macros(calories: 120, protein_g: 24, carbs_g: 3, fat_g: 1.5)),
        Supplement(name: "ויטמין D", dose: "1000 יחב״ל", icon: "sun.max.fill", times: ["09:00"]),
        Supplement(name: "אומגה 3", dose: "1 כמוסה", icon: "drop.circle.fill", times: ["13:00"]),
        Supplement(name: "מגנזיום", dose: "200 מ״ג", icon: "moon.stars.fill", times: ["22:00"]),
        Supplement(name: "מולטי ויטמין", dose: "1 טבליה", icon: "pills.fill", times: ["09:00"]),
        Supplement(name: "B12", dose: "1 טבליה", icon: "capsule.fill", times: ["09:00"]),
        Supplement(name: "ברזל", dose: "1 טבליה", icon: "circle.hexagongrid.fill", times: ["13:00"]),
        Supplement(name: "אבץ", dose: "15 מ״ג", icon: "shield.fill", times: ["22:00"]),
        Supplement(name: "קפאין / פרה-וורקאאוט", dose: "1 מנה", icon: "flame.fill", times: ["17:30"]),
    ]
}

extension AppStore {
    var supplements: [Supplement] {
        get { SupplementStore.list }
        set {
            SupplementStore.list = newValue
            data = data   // refresh views
            Task { await Notifications.reschedule(data) }
        }
    }

    func dosesTaken(_ s: Supplement, on d: ISODate = Clock.today()) -> Int { Int(habit(s.habitKey, date: d) ?? 0) }
    func suppDone(_ s: Supplement, on d: ISODate = Clock.today()) -> Bool { dosesTaken(s, on: d) >= max(1, s.times.count) }

    /// Mark the next dose as taken (and log its macros, if it has any).
    func takeSupplement(_ s: Supplement, on d: ISODate = Clock.today(), quiet: Bool = false) {
        let n = dosesTaken(s, on: d)
        guard n < max(1, s.times.count) else { return }
        setHabit(s.habitKey, value: Double(n + 1), date: d)
        if let m = s.macros {
            let item = LoggedItem(name: s.name, quantity: 1, unit: s.dose, grams: nil, macros: m, source: .user)
            upsert(\.nutrition_logs, .nutrition_logs, NutritionLog(id: newID(), user_id: userId, date: d, meal_id: nil, status: "eaten",
                                                                  snoozed_until: nil, items: [item], notes: s.habitKey, logged_at: Clock.nowISO()))
        }
        if !quiet {
            suppDone(s, on: d) ? Haptics.success() : Haptics.tap()
            show(.success, "\(s.name) סומן", actionLabel: "ביטול") { [weak self] in self?.untakeSupplement(s, on: d) }
        }
        Task { await Notifications.reschedule(data) }
    }

    func untakeSupplement(_ s: Supplement, on d: ISODate = Clock.today()) {
        let n = dosesTaken(s, on: d)
        guard n > 0 else { return }
        setHabit(s.habitKey, value: Double(n - 1), date: d)
        if s.macros != nil, let log = data.nutrition_logs.filter({ $0.date == d && $0.notes == s.habitKey }).max(by: { $0.logged_at < $1.logged_at }) {
            remove(\.nutrition_logs, .nutrition_logs, ids: [log.id])
        }
        Task { await Notifications.reschedule(data) }
    }

    /// Days in a row with every dose taken (today counts once done).
    func suppStreak(_ s: Supplement) -> Int {
        var d = Clock.today(), n = 0
        if !suppDone(s, on: d) { d = Clock.addDays(d, -1) }
        while n < 365, suppDone(s, on: d) { n += 1; d = Clock.addDays(d, -1) }
        return n
    }
}
