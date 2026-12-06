import Foundation

// The weekly summary ("הסיכום השבועי"): a pure, deterministic engine. Everything it reads is
// gathered once into WeekInputs (on the main actor), so `today` and the time of day are
// injected and the rules can be tested without SwiftUI or the store.

// MARK: - Hebrew formatting

enum He {
    private static let he = Locale(identifier: "he_IL")

    static func int(_ n: Int) -> String { n.formatted(.number.locale(he)) }

    /// One decimal, a trailing ".0" stripped: "62.5", "0.6", "100".
    static func kg(_ x: Double) -> String {
        var s = String(format: "%.1f", x)
        if s.hasSuffix(".0") { s.removeLast(2) }
        if s == "-0" { s = "0" }
        return s
    }

    static func liters(_ ml: Double) -> String { String(format: "%.1f", ml / 1000) }
    static func hours(_ h: Double) -> String { String(format: "%.1f", h) }

    /// "+0.4" / "−0.4" (U+2212 for minus), isolated left-to-right so the sign stays in front
    /// of the number inside Hebrew text.
    static func signed(_ x: Double) -> String {
        let r = (x * 10).rounded() / 10
        if r == 0 { return "0" }
        return ltr((r > 0 ? "+" : "\u{2212}") + kg(abs(r)))
    }
    static func signed(_ n: Int) -> String {
        n == 0 ? "0" : ltr(n > 0 ? "+\(n)" : "\u{2212}\(abs(n))")
    }
    static func ltr(_ s: String) -> String { "\u{2066}\(s)\u{2069}" }

    static func days(_ n: Int) -> String { n == 1 ? "יום אחד" : n == 2 ? "יומיים" : "\(n) ימים" }
    static func workouts(_ n: Int) -> String { n == 1 ? "אימון אחד" : "\(n) אימונים" }
    static func times(_ n: Int) -> String { n == 1 ? "פעם אחת" : n == 2 ? "פעמיים" : "\(n) פעמים" }
    static func cravingsBeaten(_ n: Int) -> String { n == 1 ? "חשק אחד עבר בלי סיגריה" : "\(n) חשקים עברו בלי סיגריה" }
    static func dayName(_ d: ISODate) -> String { "יום \(Clock.weekdaysHe[Clock.weekday(d)])" }

    /// "a", "a וb", "a, b וc"; "ו-" before a digit.
    static func join(_ items: [String]) -> String {
        guard let last = items.last else { return "" }
        if items.count == 1 { return last }
        let head = items.dropLast().joined(separator: ", ")
        let vav = (last.first?.isNumber ?? false) ? "ו-" : "ו"
        return "\(head) \(vav)\(last)"
    }

    static func weekdayList(_ ds: [ISODate]) -> String { join(ds.map { Clock.weekdaysHe[Clock.weekday($0)] }) }

    static func round5(_ x: Double) -> Int { max(5, Int((x / 5).rounded()) * 5) }
}

// MARK: - Types

struct WeekRange: Hashable {
    let start: ISODate                                   // a Sunday
    var end: ISODate { Clock.addDays(start, 6) }
    var days: [ISODate] { (0..<7).map { Clock.addDays(start, $0) } }
    var previous: WeekRange { WeekRange(start: Clock.addDays(start, -7)) }
    var next: WeekRange { WeekRange(start: Clock.addDays(start, 7)) }
    func contains(_ d: ISODate) -> Bool { d >= start && d <= end }
    func elapsed(today: ISODate) -> [ISODate] { days.filter { $0 <= today } }
    /// "29.11–5.12", isolated as a left-to-right run so it reads the same inside any Hebrew sentence.
    var label: String { "\u{2066}\(Clock.shortHe(start))–\(Clock.shortHe(end))\u{2069}" }

    /// The week the summary is about right now: the current week from Saturday 19:00, else the last finished week.
    static func latestFinished(today: ISODate = Clock.today(), nowMinutes: Int = Clock.nowMinutes()) -> WeekRange {
        let ws = Clock.weekStart(today)
        return (Clock.weekday(today) == 6 && nowMinutes >= 19 * 60) ? WeekRange(start: ws) : WeekRange(start: Clock.addDays(ws, -7))
    }
}

/// Everything the engine reads, gathered once on the main actor. A pure value.
struct WeekInputs {
    var data: Snapshot
    var today: ISODate
    var nowMinutes: Int
    var focus: [String]
    var supplements: [Supplement]
    var smoke: SmokeState?
    var runKm: [ID: Double]
    var isPro: Bool

    /// Run distances by session id (nil = no GPS record). Reading a run is a file read, so remember it.
    @MainActor private static var runCache: [ID: Double?] = [:]

    @MainActor static func live(_ app: AppStore) -> WeekInputs {
        let today = Clock.today()
        let from = Clock.addDays(today, -70)
        var runs: [ID: Double] = [:]
        for s in app.data.workout_sessions where s.status == "completed" && s.date >= from {
            let km: Double?
            if let cached = runCache[s.id] { km = cached } else {
                km = RunStore.load(s.id).map { $0.meters / 1000 }
                runCache[s.id] = km
            }
            if let km { runs[s.id] = km }
        }
        let smoke = SmokeStore.state
        return WeekInputs(data: app.data, today: today, nowMinutes: Clock.nowMinutes(), focus: app.habitFocus,
                          supplements: SupplementStore.list, smoke: smoke.enabled ? smoke : nil, runKm: runs,
                          isPro: Subscriptions.shared.isPro)
    }
}

enum WeekDomain: String, CaseIterable { case smoking, workouts, strength, protein, nutrition, water, weight, sleep, steps, habits, supplements, logging }

enum WeekTryKey: Hashable {
    case missed(weekday: Int, many: Bool), noWorkouts, abandoned, protein(gap: Int), caloriesOver(extras: Int), caloriesUnder,
         mealSkipped(name: String, count: Int), logging, water(goalMl: Int), habit(id: String), supplement(id: String),
         steps(goal: Int), sleep, weightNoise, weightFast, weighIn, smoking
}

struct WeekInsight: Identifiable, Equatable {
    let id: String
    let domain: WeekDomain
    let isWin: Bool
    let priority: Int
    let icon: String
    let text: String
    let detail: String?
    let teaser: String
    let tryKey: WeekTryKey?
}

struct WeekTry: Identifiable, Equatable { let id: String; let domain: WeekDomain; let icon: String; let title: String; let text: String }

enum WeekTint { case lime, good, protein, carbs, water, fg }
struct WeekTile: Identifiable {
    let id: String; let title: String; let value: String; let unit: String; let icon: String; let tint: WeekTint
    let delta: String?; let deltaGood: Bool?
    /// Direction of the change for the arrow: 1 up, -1 down, 0 none.
    var direction: Int = 0
}
struct WeekDayDot: Identifiable { var id: ISODate { date }; let date: ISODate; let planned: Bool; let trained: Bool; let rest: Bool; let logged: Bool; let future: Bool }

enum WeekQuality { case empty, thin, ok }

struct WeekReport {
    let week: WeekRange
    let stats: WeekStats
    let prev: WeekStats?
    let quality: WeekQuality
    let isFirstWeek: Bool
    let inProgress: Bool
    let verdict: String
    let verdictSub: String
    let symbol: String
    let pills: [(String, String)]
    let wins: [WeekInsight]
    let struggles: [WeekInsight]
    let tries: [WeekTry]
    let tiles: [WeekTile]
    let strip: [WeekDayDot]
}

struct WeekPR { let exerciseId: ID; let name: String; let kind: String; let value: Double; let weight: Double; let reps: Int }
struct WeekHabit { let def: HabitDef; let target: Double; let met: Int; let eligible: Int; let tracked: Bool; let bestRun: Int }
struct WeekSupp { let supp: Supplement; let daysDone: Int; let eligible: Int; let doses: Int; let expected: Int }
struct WeekSmoke { let mode: SmokeState.Mode; let eligible: Int; let total: Int; let withinLimit: Int; let overDays: Int; let smokeFree: Int; let cravings: Int; let saved: Double; let peakHour: Int?; let limitToday: Int
    /// The tracker was used this week (a cigarette or a beaten craving logged). Without it, a day with no logs
    /// may just be a day nobody logged, so no smoke-free claims are made.
    let used: Bool }

struct WeekStats {
    var range: WeekRange
    var elapsed: [ISODate]
    // coverage
    var activeDays = 0, foodDays = 0, waterDays = 0, weighIns = 0, habitDays = 0, suppDays = 0, stepDays = 0, sleepDays = 0
    var activeSet: Set<ISODate> = []
    // workouts
    var hasPlan = false
    var planStart: ISODate?
    var planned = 0, donePlanned = 0, extra = 0, total = 0, abandoned = 0
    var plannedDays: [ISODate] = [], missedDays: [ISODate] = [], trainedDays: Set<ISODate> = [], restDays: Set<ISODate> = []
    var minutes = 0, volumeKg = 0.0, sets = 0, reps = 0, weightedSets = 0, runKm = 0.0
    var prs: [WeekPR] = []
    var bestE1rm: [ID: Double] = [:]
    // nutrition (food days only)
    var avgKcal: Int?, avgProtein: Int?
    var avgProteinExact: Double?
    var kcalTarget: Int?, proteinTarget: Int?
    var kcalOnTarget = 0, proteinOnTarget = 0
    var extrasKcalAvg = 0
    var mealsPlanned = 0, mealsEaten = 0, mealsSkipped = 0
    var mostSkipped: (name: String, count: Int)?
    // water
    var waterAvg: Int?, waterGoal = 2500, waterGoalDays = 0
    // habits
    var habits: [WeekHabit] = []
    // supplements
    var supps: [WeekSupp] = []
    var suppPct: Int?
    var suppExpected = 0
    // health
    var stepsAvg: Int?, stepsGoal = 8000, stepsGoalDays = 0
    var sleepAvg: Double?, sleepGoal = 7.0
    // body
    var weightAvg: Double?, weightLast: Double?
    // smoking
    var smoke: WeekSmoke?
}

// MARK: - Engine

enum WeeklyReview {
    static let seenKey = "fitflow.weekly.seen"

    /// Minutes of training: each session's length, clamped to 0…240.
    static func trainingMinutes(_ sessions: [WorkoutSession]) -> Int {
        let total = sessions.reduce(0.0) { sum, s in
            guard let a = Clock.parseISO(s.started_at), let b = s.ended_at.flatMap(Clock.parseISO) else { return sum }
            return sum + min(240, max(0, b.timeIntervalSince(a) / 60))
        }
        return Int(total.rounded())
    }

    static func isFoodLog(_ l: NutritionLog) -> Bool {
        l.status == "eaten" && !(l.notes ?? "").hasPrefix("supp:") && l.items.totalMacros.calories > 0
    }

    private static func createdDay(_ iso: ISODateTime?) -> ISODate? {
        iso.flatMap { Clock.parseISO($0) }.map { Clock.day($0) }
    }

    // MARK: Stats

    static func stats(_ i: WeekInputs, week: WeekRange) -> WeekStats {
        let data = i.data
        let today = i.today
        let E = week.elapsed(today: today)
        var s = WeekStats(range: week, elapsed: E)
        let countable = Clock.weekday(today) == 6 && i.nowMinutes >= 19 * 60
        /// A day whose outcome is final: before today, or today on Saturday evening.
        func closed(_ d: ISODate) -> Bool { d < today || (d == today && countable) }
        func inWeek(_ d: ISODate) -> Bool { d >= week.start && d <= week.end }
        let closedDays = E.filter(closed)

        // Pre-filter each table once.
        let sessions = data.workout_sessions.filter { inWeek($0.date) }
        let logs = data.nutrition_logs.filter { inWeek($0.date) }
        let logsByDate = Dictionary(grouping: logs, by: \.date)
        let water = Dictionary(grouping: data.water_logs.filter { inWeek($0.date) }, by: \.date).mapValues { $0.reduce(0) { $0 + $1.amount_ml } }
        let habitsInWeek = data.daily_habits.filter { inWeek($0.date) }
        var hv: [String: Double] = [:]          // "date|habit" -> value
        for h in habitsInWeek { hv["\(h.date)|\(h.habit)"] = h.value }
        func habitVal(_ key: String, _ d: ISODate) -> Double? { hv["\(d)|\(key)"] }
        let weights = data.body_measurements.filter { inWeek($0.date) && $0.weight_kg != nil }

        // Workouts
        let plan = data.activeWorkoutPlan
        s.hasPlan = plan != nil
        let planStart = createdDay(plan?.created_at)
        s.planStart = planStart
        let completed = sessions.filter { $0.status == "completed" }
        s.trainedDays = Set(completed.map(\.date))
        s.abandoned = sessions.filter { $0.status == "abandoned" }.count
        for d in E {
            guard let wd = data.workoutFor(d), !wd.is_rest else { continue }
            if let ps = planStart, d < ps { continue }
            if d < today || s.trainedDays.contains(d) { s.plannedDays.append(d) }
        }
        s.restDays = Set(week.days.filter { data.workoutFor($0)?.is_rest == true })
        let plannedSet = Set(s.plannedDays)
        s.planned = s.plannedDays.count
        s.donePlanned = s.plannedDays.filter { s.trainedDays.contains($0) }.count
        s.missedDays = s.plannedDays.filter { !s.trainedDays.contains($0) }.sorted()
        s.extra = completed.filter { !plannedSet.contains($0.date) }.count
        s.total = completed.count
        s.minutes = trainingMinutes(completed)
        let ids = Set(completed.map(\.id))
        for set in data.workout_sets where ids.contains(set.session_id) {
            s.volumeKg += set.weight_kg * Double(set.reps)
            s.sets += 1
            s.reps += set.reps
            if set.weight_kg > 0 {
                s.weightedSets += 1
                s.bestE1rm[set.exercise_id] = max(s.bestE1rm[set.exercise_id] ?? 0, Training.e1rm(set.weight_kg, set.reps))
            }
        }
        s.runKm = completed.reduce(0) { $0 + (i.runKm[$1.id] ?? 0) }
        let rank = ["weight": 0, "e1rm": 1, "reps_at_weight": 2, "volume": 3]
        let prGroups = Dictionary(grouping: data.personal_records.filter { inWeek($0.date) }, by: \.exercise_id)
        s.prs = prGroups.compactMap { id, rows -> WeekPR? in
            guard let best = rows.min(by: { a, b in
                let ra = rank[a.kind] ?? 9, rb = rank[b.kind] ?? 9
                return ra != rb ? ra < rb : a.value > b.value
            }) else { return nil }
            return WeekPR(exerciseId: id, name: data.exercise(id)?.name_he ?? "תרגיל", kind: best.kind, value: best.value, weight: best.weight_kg, reps: best.reps)
        }.sorted { $0.name < $1.name }

        // Nutrition
        var kcals: [Double] = [], prots: [Double] = []
        var extras = 0.0
        let kcalTargetD = Double(data.profile?.calorie_target ?? 0)
        for d in E {
            let dayLogs = logsByDate[d] ?? []
            let food = dayLogs.filter(isFoodLog)
            guard !food.isEmpty else { continue }
            let m = dayLogs.filter { $0.status == "eaten" }.flatMap(\.items).totalMacros   // supplement macros are real intake
            // Count only days that look fully logged, so one logged breakfast does not read as a day of eating 450 kcal:
            // two or more foods, half the planned meals answered (eaten or skipped), or at least 40% of the target.
            let planned = data.mealsFor(d)
            let answered = planned.filter { meal in dayLogs.contains { $0.meal_id == meal.id && ($0.status == "eaten" || $0.status == "skipped") } }.count
            let complete = food.count >= 2
                || (!planned.isEmpty && answered * 2 >= planned.count)
                || (kcalTargetD > 0 ? m.calories >= 0.4 * kcalTargetD : true)
            guard complete else { continue }
            kcals.append(m.calories); prots.append(m.protein_g)
            extras += food.filter { $0.meal_id == nil }.reduce(0) { $0 + $1.items.totalMacros.calories }
        }
        s.foodDays = kcals.count
        s.kcalTarget = data.profile?.calorie_target
        s.proteinTarget = data.profile?.protein_target_g
        if s.foodDays > 0 {
            let n = Double(s.foodDays)
            s.avgKcal = Int((kcals.reduce(0, +) / n).rounded())
            let ap = prots.reduce(0, +) / n
            s.avgProteinExact = ap
            s.avgProtein = Int(ap.rounded())
            s.extrasKcalAvg = Int((extras / n).rounded())
            if let t = s.kcalTarget, t > 0 { s.kcalOnTarget = kcals.filter { abs($0 - Double(t)) <= 0.10 * Double(t) }.count }
            if let t = s.proteinTarget, t > 0 { s.proteinOnTarget = prots.filter { $0 >= 0.9 * Double(t) }.count }
        }
        if let nPlan = data.activeNutritionPlan {
            let nStart = createdDay(nPlan.created_at)
            var skips: [String: Int] = [:]
            for d in closedDays where nStart.map({ d >= $0 }) ?? true {
                for meal in data.mealsFor(d) {
                    s.mealsPlanned += 1
                    switch (logsByDate[d] ?? []).first(where: { $0.meal_id == meal.id })?.status {
                    case "eaten": s.mealsEaten += 1
                    case "skipped": s.mealsSkipped += 1; skips[meal.name, default: 0] += 1
                    default: break
                    }
                }
            }
            if let top = skips.max(by: { $0.value != $1.value ? $0.value < $1.value : $0.key > $1.key }), top.value >= 2 {
                s.mostSkipped = (top.key, top.value)
            }
        }

        // Water
        let waterVals = E.compactMap { d -> Int? in let ml = water[d] ?? 0; return ml > 0 ? ml : nil }
        s.waterDays = waterVals.count
        s.waterGoal = data.profile?.water_goal_ml ?? 2500
        if !waterVals.isEmpty { s.waterAvg = Int((Double(waterVals.reduce(0, +)) / Double(waterVals.count)).rounded()) }
        s.waterGoalDays = waterVals.filter { $0 >= s.waterGoal }.count

        // Habits
        let skipHabits: Set<String> = ["water", "workout", "protein", "steps", "sleep_h"]
        let habitFrom = Clock.addDays(week.start, -7)
        let accountDay = createdDay(data.profile?.created_at)
        for id in i.focus where !skipHabits.contains(id) {
            guard let def = HabitDef.get(id) else { continue }
            let target = data.profile?.habit_targets[id] ?? def.target
            // A habit counts from the first day it was marked (looking back a week), and never before the account existed,
            // so a habit added on Thursday is not judged on Sunday to Wednesday.
            var start = data.daily_habits.filter { $0.habit == id && $0.value > 0 && $0.date >= habitFrom && $0.date <= week.end }.map(\.date).min() ?? week.start
            if let a = accountDay, a > start { start = a }
            let days = closedDays.filter { $0 >= start }
            var met = 0, run = 0, best = 0
            for d in days {
                if (habitVal(id, d) ?? 0) >= target { met += 1; run += 1; best = max(best, run) } else { run = 0 }
            }
            let tracked = E.contains { (habitVal(id, $0) ?? 0) > 0 }
            s.habits.append(WeekHabit(def: def, target: target, met: met, eligible: days.count, tracked: tracked, bestRun: best))
        }
        s.habitDays = E.filter { d in s.habits.contains { (habitVal($0.def.id, d) ?? 0) > 0 } }.count

        // Supplements
        var dosesSum = 0, expectedSum = 0
        let searchFrom = Clock.addDays(week.start, -7)
        for sp in i.supplements {
            let n = max(1, sp.times.count)
            let key = sp.habitKey
            guard let first = data.daily_habits.filter({ $0.habit == key && $0.value > 0 && $0.date >= searchFrom && $0.date <= week.end }).map(\.date).min() else { continue }
            let eligible = closedDays.filter { $0 >= first }
            var done = 0, doses = 0
            for d in eligible {
                let taken = Int(habitVal(key, d) ?? 0)
                if taken >= n { done += 1 }
                doses += min(taken, n)
            }
            s.supps.append(WeekSupp(supp: sp, daysDone: done, eligible: eligible.count, doses: doses, expected: eligible.count * n))
            dosesSum += doses; expectedSum += eligible.count * n
        }
        s.suppExpected = expectedSum
        if expectedSum > 0 { s.suppPct = Int((100 * Double(dosesSum) / Double(expectedSum)).rounded()) }
        s.suppDays = E.filter { d in i.supplements.contains { (habitVal($0.habitKey, d) ?? 0) > 0 } }.count

        // Steps and sleep
        s.stepsGoal = Int(data.profile?.habit_targets["steps"] ?? 8000)
        let steps = E.compactMap { d -> Double? in let v = habitVal("steps", d) ?? 0; return v > 0 ? v : nil }
        s.stepDays = steps.count
        if !steps.isEmpty { s.stepsAvg = Int((steps.reduce(0, +) / Double(steps.count)).rounded()) }
        s.stepsGoalDays = steps.filter { $0 >= Double(s.stepsGoal) }.count
        s.sleepGoal = data.profile?.habit_targets["sleep_h"] ?? 7
        let sleep = E.compactMap { d -> Double? in let v = habitVal("sleep_h", d) ?? 0; return v > 0 ? v : nil }
        s.sleepDays = sleep.count
        if !sleep.isEmpty { s.sleepAvg = (sleep.reduce(0, +) / Double(sleep.count)).round1 }

        // Weight
        s.weighIns = weights.count
        if !weights.isEmpty {
            s.weightAvg = weights.compactMap(\.weight_kg).reduce(0, +) / Double(weights.count)
            s.weightLast = weights.max { $0.date < $1.date }?.weight_kg
        }

        // Smoking
        var smokeDays: Set<ISODate> = []
        if let sm = i.smoke, sm.enabled {
            let cal = Calendar.current
            let startDay = cal.startOfDay(for: sm.start)
            let el = E.filter { Clock.date($0) >= startDay }
            var total = 0, within = 0, over = 0, free = 0
            for d in el {
                let date = Clock.date(d)
                let c = sm.count(on: date), l = sm.limit(on: date)
                total += c
                if c <= l { within += 1 } else { over += 1 }
                if c == 0 { free += 1 }
            }
            let wStart = cal.startOfDay(for: Clock.date(week.start))
            let wEnd = cal.date(byAdding: .day, value: 7, to: wStart) ?? wStart
            let weekLogs = sm.logs.filter { $0 >= wStart && $0 < wEnd }
            for l in weekLogs { smokeDays.insert(Clock.day(l)) }
            let cravings = sm.cravingsBeaten.filter { $0 >= wStart && $0 < wEnd }.count
            var peak: Int?
            if weekLogs.count >= 5 {
                let byHour = Dictionary(grouping: weekLogs, by: { cal.component(.hour, from: $0) }).mapValues(\.count)
                peak = byHour.max { $0.value != $1.value ? $0.value < $1.value : $0.key > $1.key }?.key
            }
            if !el.isEmpty {
                let saved = max(0, Double(sm.baseline * el.count - total)) * sm.pricePerCigarette
                s.smoke = WeekSmoke(mode: sm.mode, eligible: el.count, total: total, withinLimit: within, overDays: over, smokeFree: free,
                                    cravings: cravings, saved: saved, peakHour: peak, limitToday: sm.limit(on: Date()),
                                    used: !weekLogs.isEmpty || cravings > 0)
            }
        }

        // Coverage
        for d in E {
            let any = !(logsByDate[d] ?? []).filter(isFoodLog).isEmpty
                || (water[d] ?? 0) > 0
                || sessions.contains { $0.date == d && ($0.status == "completed" || $0.status == "abandoned") }
                || weights.contains { $0.date == d }
                || habitsInWeek.contains { $0.date == d && $0.value > 0 && $0.habit != "busy_day" }
                || smokeDays.contains(d)
            if any { s.activeSet.insert(d) }
        }
        s.activeDays = s.activeSet.count
        return s
    }

    /// The first week with anything in it (nil when there is no data at all). `includeAccount` also counts the
    /// week the account was created.
    static func earliestWeek(_ i: WeekInputs, includeAccount: Bool = true) -> WeekRange? {
        let d = i.data
        var dates: [ISODate] = []
        if let m = d.nutrition_logs.filter(isFoodLog).map(\.date).min() { dates.append(m) }
        if let m = d.water_logs.map(\.date).min() { dates.append(m) }
        if let m = d.workout_sessions.filter({ $0.status == "completed" || $0.status == "abandoned" }).map(\.date).min() { dates.append(m) }
        if let m = d.body_measurements.filter({ $0.weight_kg != nil }).map(\.date).min() { dates.append(m) }
        if let m = d.daily_habits.filter({ $0.value > 0 && $0.habit != "busy_day" }).map(\.date).min() { dates.append(m) }
        if includeAccount, let p = createdDay(d.profile?.created_at) { dates.append(p) }
        guard let min = dates.min() else { return nil }
        return WeekRange(start: Clock.weekStart(min))
    }

    // MARK: Report

    private struct Cmp {
        var workouts = false, nutrition = false, water = false, steps = false, sleep = false, weight = false, smoking = false, any = false
    }

    static func build(_ i: WeekInputs, week: WeekRange) -> WeekReport {
        let cur = stats(i, week: week)
        let p = stats(i, week: week.previous)
        let accountStart = createdDay(i.data.profile?.created_at) ?? earliestWeek(i)?.start
        let prev: WeekStats? = (p.activeDays >= 2 && (accountStart.map { week.previous.end >= $0 } ?? true)) ? p : nil
        let quality: WeekQuality = cur.activeDays == 0 ? .empty
            : (cur.activeDays < 3 || (cur.foodDays < 3 && cur.total == 0 && cur.waterDays < 3)) ? .thin : .ok
        // "First week" only when nothing came before it; a quiet previous week after months of logging is not a first week.
        let hasEarlier = earliestWeek(i, includeAccount: false).map { $0.start < week.start } ?? false
        let isFirst = prev == nil && quality != .empty && !hasEarlier
        let inProgress = week.contains(i.today)

        var cmp = Cmp()
        if let P = prev {
            cmp.any = true
            cmp.workouts = true
            cmp.nutrition = cur.foodDays >= 3 && P.foodDays >= 3
            cmp.water = cur.waterDays >= 3 && P.waterDays >= 3
            cmp.steps = cur.stepDays >= 4 && P.stepDays >= 4
            cmp.sleep = cur.sleepDays >= 4 && P.sleepDays >= 4
            cmp.weight = cur.weighIns >= 1 && P.weighIns >= 1
            cmp.smoking = (cur.smoke?.eligible ?? 0) >= 3 && (P.smoke?.eligible ?? 0) >= 3
        }

        let strip = week.days.map { d in
            let future = d > i.today
            var planned = cur.plannedDays.contains(d)
            if future, let wd = i.data.workoutFor(d), !wd.is_rest, cur.planStart.map({ d >= $0 }) ?? true { planned = true }
            return WeekDayDot(date: d, planned: planned, trained: cur.trainedDays.contains(d), rest: cur.restDays.contains(d),
                              logged: cur.activeSet.contains(d), future: future)
        }

        if quality == .empty {
            return WeekReport(week: week, stats: cur, prev: prev, quality: .empty, isFirstWeek: false, inProgress: inProgress,
                              verdict: "עוד אין מה לסכם", verdictSub: "מתעדים השבוע, ובשבת בערב יחכה כאן סיכום", symbol: "calendar",
                              pills: [], wins: [], struggles: [], tries: [], tiles: [], strip: strip)
        }

        let candidates = rules(i, cur, prev, cmp, quality: quality)
        // One win and one struggle per domain; a struggle beats a win in the same domain.
        let order = WeekDomain.allCases
        var winBy: [WeekDomain: WeekInsight] = [:], hardBy: [WeekDomain: WeekInsight] = [:]
        for c in candidates where c.id != "logging.thin" {   // first in declaration order wins ties
            if c.isWin { if (winBy[c.domain]?.priority ?? -1) < c.priority { winBy[c.domain] = c } }
            else { if (hardBy[c.domain]?.priority ?? -1) < c.priority { hardBy[c.domain] = c } }
        }
        for d in hardBy.keys { winBy[d] = nil }
        func sorted(_ xs: [WeekInsight]) -> [WeekInsight] {
            xs.sorted { a, b in
                a.priority != b.priority ? a.priority > b.priority
                    : (order.firstIndex(of: a.domain) ?? 0) < (order.firstIndex(of: b.domain) ?? 0)
            }
        }
        let allWins = sorted(Array(winBy.values))
        let allHard = sorted(Array(hardBy.values))
        let wins = Array(allWins.prefix(3))
        var struggles = Array(allHard.prefix(3))
        if quality == .thin, let thin = candidates.first(where: { $0.id == "logging.thin" }) {
            struggles = Array(([thin] + struggles.filter { $0.domain != .logging }).prefix(3))
        }

        // Verdict
        let W = allWins.reduce(0) { $0 + $1.priority }
        let S = allHard.reduce(0) { $0 + $1.priority }
        var verdict: String, sub: String, symbol: String
        func teaserLine() -> String {
            var t = wins.isEmpty ? "בלי שיפור בולט השבוע" : He.join(wins.prefix(2).map(\.teaser))
            if let top = struggles.first(where: { $0.id != "logging.thin" }) { t += " · " + top.teaser }
            return t
        }
        if quality == .thin {
            verdict = "שבוע עם מעט תיעוד"; sub = "מה שתועד מופיע כאן. בשבוע הבא אפשר להשלים את התמונה"; symbol = "doc.text.magnifyingglass"
        } else if W >= 150 && Double(S) < 0.6 * Double(W) {
            verdict = cur.prs.count >= 2 ? "שבוע של שיאים" : "שבוע חזק"; sub = teaserLine(); symbol = "flame.fill"
        } else if Double(S) > 1.3 * Double(W) && S >= 120 {
            verdict = "שבוע מאתגר"; sub = "קורה לכולם. הנה מה שכן עבד, וצעד קטן לשבוע הבא"; symbol = "leaf.fill"
        } else {
            verdict = "שבוע יציב, עם מה לשפר"; sub = teaserLine(); symbol = "chart.line.uptrend.xyaxis"
        }
        if inProgress { sub += " · השבוע עוד לא הסתיים" }

        // Hero pills
        var pills: [(String, String)] = []
        if cur.total > 0 { pills.append(("dumbbell.fill", He.workouts(cur.total))) }
        if !cur.prs.isEmpty { pills.append(("trophy.fill", cur.prs.count == 1 ? "שיא אחד" : "\(cur.prs.count) שיאים")) }
        if cur.waterDays >= 3, let a = cur.waterAvg { pills.append(("drop.fill", "\(He.liters(Double(a))) ל׳ ביום")) }
        if let sm = cur.smoke, sm.used, sm.smokeFree > 0 { pills.append(("leaf.fill", "\(He.days(sm.smokeFree)) בלי עישון")) }
        if pills.count < 3 { pills.append(("checkmark.circle.fill", "תיעוד \(cur.activeDays)/\(cur.elapsed.count)")) }
        pills = Array(pills.prefix(3))

        let tries = makeTries(i, cur, prev, wins: wins, struggles: struggles, quality: quality)
        let tiles = makeTiles(i, cur, prev, cmp)

        return WeekReport(week: week, stats: cur, prev: prev, quality: quality, isFirstWeek: isFirst, inProgress: inProgress,
                          verdict: verdict, verdictSub: sub, symbol: symbol, pills: pills, wins: wins, struggles: struggles,
                          tries: tries, tiles: tiles, strip: strip)
    }

    // MARK: Rules

    private static func rules(_ i: WeekInputs, _ S: WeekStats, _ P: WeekStats?, _ cmp: Cmp, quality: WeekQuality) -> [WeekInsight] {
        var out: [WeekInsight] = []
        func add(_ id: String, _ domain: WeekDomain, win: Bool, _ priority: Int, _ icon: String, _ text: String,
                 _ detail: String? = nil, teaser: String = "", tryKey: WeekTryKey? = nil) {
            out.append(WeekInsight(id: id, domain: domain, isWin: win, priority: priority, icon: icon, text: text, detail: detail,
                                   teaser: teaser.isEmpty ? text : teaser, tryKey: tryKey))
        }
        let goal = i.data.profile?.goal

        // WORKOUTS
        var runPart = ""
        if S.runKm >= 1 { runPart = " · \(He.kg(S.runKm)) ק״מ ריצה" }
        let allDone = S.planned >= 2 && S.donePlanned == S.planned
        if allDone {
            var t = S.planned == 2 ? "שני האימונים המתוכננים בוצעו" : "כל \(S.planned) האימונים המתוכננים בוצעו"
            if S.extra > 0 { t += " ועוד \(S.extra == 1 ? "אימון אחד" : "\(S.extra) אימונים") מעבר לתוכנית" }
            add("workouts.allDone", .workouts, win: true, 100, "checkmark.seal.fill", t, "\(S.minutes) דקות אימון בסך הכול" + runPart,
                teaser: "\(S.donePlanned)/\(S.planned) אימונים")
        }
        if S.planned == 1 && S.donePlanned == 1 {
            add("workouts.single", .workouts, win: true, 70, "checkmark.seal.fill", "האימון המתוכנן בוצע",
                "\(S.minutes) דקות אימון בסך הכול" + runPart, teaser: "האימון בוצע")
        }
        var moreFired = false
        if let P, cmp.workouts, S.total > P.total, S.total >= 2, !allDone {
            moreFired = true
            add("workouts.more", .workouts, win: true, min(95, 80 + 5 * (S.total - P.total - 1)), "flame.fill",
                "\(S.total) אימונים השבוע, לעומת \(P.total) בשבוע הקודם", "\(S.minutes) דקות בסך הכול", teaser: "יותר אימונים")
        }
        if !S.hasPlan && S.total >= 3 && !moreFired {
            add("workouts.noPlan", .workouts, win: true, 70, "dumbbell.fill", "\(S.total) אימונים השבוע", "\(S.minutes) דקות בסך הכול",
                teaser: "\(S.total) אימונים")
        }
        let missed = S.missedDays.count
        let noneFires = S.total == 0 && (S.planned >= 1 || (P?.total ?? 0) >= 1)
        var missedFired = false
        if !noneFires, S.planned >= 2, missed >= 1, S.extra < missed {
            missedFired = true
            let text = missed == 1 ? "אימון אחד מתוך \(S.planned) התפספס"
                : S.donePlanned == 0 ? "אף אחד מ-\(S.planned) האימונים המתוכננים לא יצא לפועל"
                : "\(missed) מתוך \(S.planned) האימונים המתוכננים לא יצאו לפועל"
            var detail = "\(missed == 1 ? "ביום" : "בימים") \(He.weekdayList(S.missedDays))"
            if let P, P.planned > 0 { detail += " · בשבוע הקודם \(P.donePlanned) מתוך \(P.planned)" }
            // The weekday missed most across both weeks; ties go to the earliest missed day this week.
            let all = S.missedDays + (P?.missedDays ?? [])
            let counts = Dictionary(grouping: all.map(Clock.weekday), by: { $0 }).mapValues(\.count)
            let topCount = counts.values.max() ?? 0
            let w = S.missedDays.map(Clock.weekday).first { counts[$0] == topCount } ?? Clock.weekday(S.missedDays[0])
            add("workouts.missed", .workouts, win: false, 60 + Int(40 * Double(missed) / Double(S.planned)), "calendar.badge.exclamationmark",
                text, detail, teaser: "אימונים שהתפספסו", tryKey: .missed(weekday: w, many: missed * 2 >= S.planned))
        }
        if noneFires {
            add("workouts.none", .workouts, win: false, 70, "figure.run", "השבוע לא היו אימונים",
                (P?.total ?? 0) > 0 ? "בשבוע הקודם היו \(He.workouts(P!.total))" : nil, teaser: "בלי אימונים", tryKey: .noWorkouts)
        }
        if S.abandoned >= 2 && !missedFired && !noneFires {
            add("workouts.abandoned", .workouts, win: false, 35, "xmark.circle", "\(S.abandoned) אימונים הופסקו באמצע",
                "אולי האימון ארוך מדי לימים עמוסים", teaser: "אימונים שהופסקו", tryKey: .abandoned)
        }

        // STRENGTH
        if !S.prs.isEmpty {
            let n = S.prs.count
            let text: String
            if n == 1 {
                let pr = S.prs[0]
                switch pr.kind {
                case "volume": text = "שיא נפח חדש ב\(pr.name)"
                case "e1rm": text = "שיא אישי חדש ב\(pr.name): 1RM משוער \(He.kg(pr.value)) ק״ג"
                case "weight" where pr.weight > 0: text = "שיא אישי חדש ב\(pr.name): \(He.kg(pr.weight)) ק״ג × \(pr.reps)"
                default: text = "שיא אישי חדש ב\(pr.name): \(pr.reps) חזרות"
                }
            } else {
                text = "\(n) שיאים אישיים: \(He.join(Array(S.prs.prefix(3).map(\.name))))" + (n > 3 ? " ועוד \(n - 3)" : "")
            }
            add("strength.prs", .strength, win: true, min(99, 90 + 3 * (n - 1)), "trophy.fill", text,
                teaser: n == 1 ? "שיא חדש ב\(S.prs[0].name)" : "\(n) שיאים")
        }
        if let P, cmp.workouts {
            let prIds = Set(S.prs.map(\.exerciseId))
            var best: (id: ID, s: Double, p: Double, gain: Double)?
            for (id, sv) in S.bestE1rm where !prIds.contains(id) {
                guard let pv = P.bestE1rm[id], pv > 0 else { continue }
                let gain = sv / pv - 1
                if gain >= 0.025 && sv - pv >= 1, gain > (best?.gain ?? -1) || (gain == best?.gain && id < best!.id) { best = (id, sv, pv, gain) }
            }
            if let b = best {
                let name = i.data.exercise(b.id)?.name_he ?? "תרגיל"
                add("strength.e1rm", .strength, win: true, min(85, 60 + Int(200 * b.gain)), "chart.line.uptrend.xyaxis",
                    "התקדמות ב\(name): 1RM משוער \(He.kg(b.s)) ק״ג", "\(He.signed(b.s - b.p)) ק״ג מהשבוע הקודם", teaser: "התקדמות בכוח")
            }
            if S.weightedSets >= 6 && P.weightedSets >= 6 && P.volumeKg > 0 && S.volumeKg >= 1.10 * P.volumeKg && S.total >= P.total {
                let pct = Int(((S.volumeKg / P.volumeKg - 1) * 100).rounded())
                add("strength.volume", .strength, win: true, 50, "scalemass.fill", "נפח האימונים עלה ב-\(pct)%",
                    "\(He.int(Int(P.volumeKg.rounded()))) ← \(He.int(Int(S.volumeKg.rounded()))) ק״ג", teaser: "נפח גבוה יותר")
            }
        }

        // PROTEIN
        if S.foodDays >= 3, let avg = S.avgProtein {
            let t = S.proteinTarget
            let exact = S.avgProteinExact ?? Double(avg)
            let up = (cmp.nutrition ? (P?.avgProtein).map { avg - $0 } : nil) ?? 0
            let low = t.map { exact < 0.9 * Double($0) } ?? false
            var targetFired = false
            if let t, low {
                let gap = He.round5(Double(t) - exact)
                var detail = "חסרים כ-\(gap) ג׳ ביום"
                if cmp.nutrition, let pa = P?.avgProtein, pa - avg >= 10 { detail = "\(He.signed(avg - pa)) ג׳ מהשבוע הקודם" }
                if up >= 10 { detail = "עלה ב-\(up) ג׳ מהשבוע הקודם, ועדיין מתחת ליעד" }
                add("protein.low", .protein, win: false, 80, "fish.fill", "חלבון: ממוצע \(avg) ג׳ ביום מול יעד של \(t)", detail,
                    teaser: "חלבון מתחת ליעד", tryKey: .protein(gap: gap))
            }
            if let t, S.proteinOnTarget >= Int((0.7 * Double(S.foodDays)).rounded(.up)) {
                targetFired = true
                add("protein.target", .protein, win: true, 75, "fish.fill", "חלבון ביעד ב-\(S.proteinOnTarget) מתוך \(S.foodDays) הימים שתועדו",
                    "ממוצע \(avg) ג׳ ביום מול יעד של \(t)", teaser: "חלבון ביעד")
            }
            if up >= 10 && !targetFired && !low {
                add("protein.up", .protein, win: true, 55, "fish.fill", "ממוצע החלבון עלה ל-\(avg) ג׳ ביום", "\(He.signed(up)) ג׳ מהשבוע הקודם",
                    teaser: "יותר חלבון")
            }
        }

        // NUTRITION
        if S.foodDays >= 3 {
            var calStruggle = false
            if let t = S.kcalTarget, t > 0, let avg = S.avgKcal {
                let td = Double(t), ad = Double(avg)
                if ad > 1.10 * td {
                    calStruggle = true
                    add("calories.over", .nutrition, win: false, 60, "flame", "קלוריות: ממוצע \(He.int(avg)) ביום, מעל היעד של \(He.int(t))",
                        S.extrasKcalAvg >= 150 ? "כ-\(He.int(S.extrasKcalAvg)) קק״ל ביום הגיעו מאוכל מחוץ לתפריט" : nil,
                        teaser: "קלוריות מעל היעד", tryKey: .caloriesOver(extras: S.extrasKcalAvg))
                } else if ad < 0.85 * td {
                    calStruggle = true
                    add("calories.under", .nutrition, win: false, 55, "flame", "קלוריות: ממוצע \(He.int(avg)) ביום, הרבה מתחת ליעד של \(He.int(t))",
                        "אכילה מעטה מדי מקשה על האימונים וההתאוששות", teaser: "מעט מדי קלוריות",
                        tryKey: S.mostSkipped.map { .mealSkipped(name: $0.name, count: $0.count) } ?? .caloriesUnder)
                }
                if S.kcalOnTarget >= Int((0.7 * Double(S.foodDays)).rounded(.up)) && S.foodDays >= 4 {
                    add("calories.target", .nutrition, win: true, 60, "target", "קלוריות בטווח היעד ב-\(S.kcalOnTarget) מתוך \(S.foodDays) ימים",
                        "ממוצע \(He.int(avg)) קק״ל מול \(He.int(t))", teaser: "קלוריות ביעד")
                }
            }
            if !calStruggle && S.mealsSkipped >= 3 {
                var detail: String?
                if let ms = S.mostSkipped, ms.count * 2 >= S.mealsSkipped { detail = "רובן בארוחה '\(ms.name)'" }
                add("meals.skipped", .nutrition, win: false, 45, "clock.arrow.circlepath", "\(S.mealsSkipped) ארוחות מהתפריט סומנו כ'דילגתי'",
                    detail, teaser: "ארוחות שדולגו", tryKey: S.mostSkipped.map { .mealSkipped(name: $0.name, count: $0.count) })
            }
        }

        // WATER
        if S.waterDays >= 3, let avg = S.waterAvg {
            let goal = S.waterGoal
            let goalFired = S.waterGoalDays >= 5
            if goalFired {
                add("water.goal", .water, win: true, 70, "drop.fill", "יעד השתייה הושג ב-\(S.waterGoalDays) מתוך \(S.elapsed.count) ימים",
                    "ממוצע \(He.liters(Double(avg))) ליטר ביום", teaser: "שתייה ביעד")
            }
            var upQualified = false
            if let P, cmp.water, let pa = P.waterAvg, S.waterGoalDays - P.waterGoalDays >= 2 || avg - pa >= 300 { upQualified = true }
            let low = Double(avg) < 0.75 * Double(goal) || S.waterGoalDays <= 1
            if upQualified && !goalFired && !low, let P {
                add("water.up", .water, win: true, 60, "drop.fill", "שתייה: ממוצע \(He.liters(Double(avg))) ליטר ביום",
                    "\(S.waterGoalDays) ימים ביעד, לעומת \(P.waterGoalDays) בשבוע הקודם", teaser: "יותר שתייה")
            }
            if low {
                let text = S.waterGoalDays == 0 ? "יעד השתייה לא הושג השבוע"
                    : "יעד השתייה הושג רק ב\(S.waterGoalDays == 1 ? "יום אחד" : "-\(S.waterGoalDays) ימים")"
                let detail = upQualified ? "\(He.liters(Double(avg))) ליטר בממוצע. יותר מהשבוע הקודם, ועדיין מתחת ליעד"
                    : "ממוצע \(He.liters(Double(avg))) ליטר מול יעד של \(He.liters(Double(goal)))"
                add("water.low", .water, win: false, 65, "drop", text, detail, teaser: "מעט שתייה", tryKey: .water(goalMl: goal))
            }
        }

        // WEIGHT
        if let P, cmp.weight, var sa = S.weightAvg, var pa = P.weightAvg {
            if S.weighIns == 1 || P.weighIns == 1 { sa = S.weightLast ?? sa; pa = P.weightLast ?? pa }
            let d = sa - pa
            if abs(d) >= 0.2 {
                let pct = abs(d) / pa
                if goal == "fat_loss" && d <= -0.2 && pct <= 0.01 {
                    var detail = "קצב בריא ויציב"
                    if let tw = i.data.profile?.target_weight_kg, abs(sa - tw) > 0.5 { detail = "נשארו \(He.kg(abs(sa - tw))) ק״ג ליעד" }
                    add("weight.down", .weight, win: true, 65, "scalemass.fill", "המשקל הממוצע ירד ב-\(He.kg(abs(d))) ק״ג", detail, teaser: "ירידה במשקל")
                }
                if goal == "muscle_gain" && d >= 0.2 && d <= 0.5 {
                    add("weight.gain", .weight, win: true, 55, "scalemass.fill", "עלייה מתונה של \(He.kg(d)) ק״ג", "הקצב המתאים לבניית שריר", teaser: "עלייה מתונה")
                }
                if goal == "fat_loss" && d < 0 && pct > 0.01 {
                    add("weight.fast", .weight, win: false, 50, "scalemass.fill", "ירידה מהירה: \(He.kg(abs(d))) ק״ג בשבוע",
                        "כדאי לוודא שאוכלים מספיק, במיוחד חלבון", teaser: "ירידה מהירה", tryKey: .weightFast)
                }
                if (goal == "fat_loss" && d >= 0.4) || (goal == "muscle_gain" && d <= -0.4) {
                    add("weight.up", .weight, win: false, 40, "scalemass.fill",
                        goal == "fat_loss" ? "המשקל הממוצע עלה ב-\(He.kg(d)) ק״ג" : "המשקל ירד ב-\(He.kg(abs(d))) ק״ג, כשהמטרה היא עלייה",
                        "שינויים של שבוע אחד הם לרוב מים ומלח. מה שחשוב זו המגמה", teaser: "שינוי במשקל", tryKey: .weightNoise)
                }
            }
        }
        if S.weighIns == 0 && ((P?.weighIns ?? 0) >= 1 || goal == "fat_loss" || goal == "muscle_gain") {
            add("weight.none", .weight, win: false, 25, "scalemass", "לא נרשמה שקילה השבוע", teaser: "בלי שקילה", tryKey: .weighIn)
        }

        // SLEEP
        if S.sleepDays >= 4, let avg = S.sleepAvg {
            let goal = S.sleepGoal
            let pAvg = cmp.sleep ? P?.sleepAvg : nil
            let good = avg >= goal
            if good { add("sleep.good", .sleep, win: true, 45, "bed.double.fill", "שינה: ממוצע \(He.hours(avg)) שעות בלילה", teaser: "שינה טובה") }
            if let pa = pAvg, avg - pa >= 0.4, !good {
                add("sleep.up", .sleep, win: true, 45, "bed.double.fill", "השינה השתפרה: \(He.hours(avg)) שעות בממוצע",
                    "\(He.signed(avg - pa)) שעות מהשבוע הקודם", teaser: "שינה טובה יותר")
            }
            // Below the goal, or a clear drop that also left the average under the goal.
            let below = avg < goal - 0.5
            let dropped = avg < goal && (pAvg.map { $0 - avg >= 0.5 } ?? false)
            if below || dropped {
                var detail: String?
                if let pa = pAvg, pa - avg >= 0.3 { detail = "ירידה של \(Int(((pa - avg) * 60).rounded())) דקות בלילה מהשבוע הקודם" }
                let text = below ? "שינה: ממוצע \(He.hours(avg)) שעות בלילה, מתחת ליעד של \(He.kg(goal)) שעות"
                    : "שינה: ממוצע \(He.hours(avg)) שעות בלילה, פחות מהשבוע הקודם"
                add("sleep.low", .sleep, win: false, 60, "bed.double", text, detail, teaser: "פחות שינה", tryKey: .sleep)
            }
        }

        // STEPS
        if S.stepDays >= 4, let avg = S.stepsAvg {
            let goal = S.stepsGoal
            let pAvg = cmp.steps ? P?.stepsAvg : nil
            let good = avg >= goal
            if good {
                add("steps.good", .steps, win: true, 50, "figure.walk", "צעדים: ממוצע \(He.int(avg)) ביום",
                    "\(He.days(S.stepsGoalDays)) מעל \(He.int(goal))", teaser: "יותר תנועה")
            }
            if let pa = pAvg, pa > 0, !good, Double(avg) >= 1.10 * Double(pa), avg - pa >= 700 {
                add("steps.up", .steps, win: true, 45, "figure.walk", "\(Int(((Double(avg) / Double(pa) - 1) * 100).rounded()))% יותר צעדים מהשבוע הקודם",
                    "ממוצע \(He.int(avg)) ביום", teaser: "יותר צעדים")
            }
            // A drop only counts while the average is under the goal; above it, the week is still a good one.
            let drop = !good && (pAvg.map { $0 > 0 && Double(avg) <= 0.85 * Double($0) } ?? false)
            let below = Double(avg) < 0.7 * Double(goal)
            if below || drop {
                let detail = drop ? "\(Int(((1 - Double(avg) / Double(pAvg!)) * 100).rounded()))% פחות מהשבוע הקודם" : nil
                let text = below ? "צעדים: ממוצע \(He.int(avg)) ביום מול יעד של \(He.int(goal))"
                    : "צעדים: ממוצע \(He.int(avg)) ביום, פחות מהשבוע הקודם"
                add("steps.low", .steps, win: false, 40, "figure.walk", text, detail, teaser: "פחות צעדים", tryKey: .steps(goal: goal))
            }
        }

        // HABITS
        let pHabits = Dictionary((P?.habits ?? []).map { ($0.def.id, $0) }, uniquingKeysWith: { a, _ in a })
        let relevant = S.habits.filter { $0.tracked || (pHabits[$0.def.id]?.tracked ?? false) }
        var habitWins: [(h: WeekHabit, ins: WeekInsight)] = []
        var habitHard: [(h: WeekHabit, ins: WeekInsight)] = []
        for h in relevant {
            let ph = pHabits[h.def.id]
            let cmpHabit = P != nil && h.tracked && (ph?.tracked ?? false)
            var cands: [WeekInsight] = []
            func mk(_ id: String, _ win: Bool, _ prio: Int, _ text: String, _ detail: String? = nil, _ tryKey: WeekTryKey? = nil) -> WeekInsight {
                WeekInsight(id: id, domain: .habits, isWin: win, priority: prio, icon: h.def.icon, text: text, detail: detail, teaser: h.def.name, tryKey: tryKey)
            }
            if h.met == h.eligible && h.eligible == 7 { cands.append(mk("habits.perfect", true, 60, "\(h.def.name): כל ימי השבוע")) }
            if h.met >= 5 {
                cands.append(mk("habits.strong", true, 50 + h.met, "\(h.def.name): \(h.met) מתוך \(h.eligible) ימים", h.bestRun >= 3 ? "רצף של \(h.bestRun) ימים" : nil))
            }
            if cmpHabit, let ph, h.met - ph.met >= 2 {
                cands.append(mk("habits.up", true, 52, "\(h.def.name): \(He.days(h.met)), לעומת \(ph.met) בשבוע הקודם"))
            }
            if let best = cands.max(by: { $0.priority < $1.priority }) { habitWins.append((h, best)) }
            if (h.eligible >= 5 && h.met <= 2) || (cmpHabit && ph.map { $0.met - h.met >= 2 } ?? false) {
                habitHard.append((h, mk("habits.weak", false, 40,
                                        h.met == 0 ? "\(h.def.name): לא סומן השבוע"
                                            : h.met == 1 ? "\(h.def.name): רק יום אחד מתוך \(h.eligible)"
                                            : "\(h.def.name): רק \(h.met) מתוך \(h.eligible) ימים",
                                        nil, .habit(id: h.def.id))))
            }
        }
        if let w = habitWins.sorted(by: { $0.h.met != $1.h.met ? $0.h.met > $1.h.met : $0.h.bestRun > $1.h.bestRun }).first { out.append(w.ins) }
        if let w = habitHard.min(by: { $0.h.met < $1.h.met }) { out.append(w.ins) }

        // SUPPLEMENTS
        if let pct = S.suppPct {
            if pct >= 85 && S.suppExpected >= 5 {
                add("supplements.good", .supplements, win: true, 40, "pills.fill", "תוספים: \(pct)% מהמנות נלקחו", teaser: "תוספים בעקביות")
            }
            let weak = S.supps.filter { $0.eligible >= 4 && $0.daysDone * 2 <= $0.eligible }
            if let w = weak.min(by: { Double($0.daysDone) / Double($0.eligible) < Double($1.daysDone) / Double($1.eligible) }) {
                add("supplements.low", .supplements, win: false, 35, "pills.fill", "\(w.supp.name): ב-\(w.daysDone) מתוך \(w.eligible) ימים",
                    teaser: "תוספים", tryKey: .supplement(id: w.supp.id))
            }
        }

        // SMOKING
        if let sm = S.smoke {
            if sm.smokeFree >= 1 && sm.used {
                add("smoking.free", .smoking, win: true, 88, "leaf.fill",
                    sm.smokeFree == sm.eligible && sm.eligible >= 5 ? "שבוע שלם בלי סיגריה" : "\(He.days(sm.smokeFree)) בלי אף סיגריה",
                    sm.cravings > 0 ? He.cravingsBeaten(sm.cravings) : nil, teaser: "ימים בלי עישון")
            }
            if !sm.used {
                // Nothing logged in the tracker: say only what is known.
                add("smoking.unlogged", .smoking, win: true, 30, "leaf.fill", "לא נרשמו סיגריות השבוע",
                    "אם היו, כדאי לרשום אותן במסך העישון כדי שהסיכום יהיה מדויק", teaser: "לא נרשמו סיגריות")
            }
            let ps = cmp.smoking ? P?.smoke : nil
            if sm.used, let ps, ps.total - sm.total >= 3, Double(sm.total) <= 0.9 * Double(ps.total) {
                add("smoking.down", .smoking, win: true, 85, "leaf.fill", "\(ps.total - sm.total) סיגריות פחות מהשבוע הקודם",
                    sm.saved >= 10 ? "נחסכו כ-\(Int(sm.saved)) ₪ השבוע" : nil, teaser: "פחות סיגריות")
            }
            if sm.used && sm.mode == .reduce && sm.eligible >= 5 && sm.overDays == 0 {
                add("smoking.limit", .smoking, win: true, 75, "leaf.fill", "כל ימי השבוע היו בתוך המכסה", teaser: "בתוך המכסה")
            }
            if sm.cravings >= 3 {
                add("smoking.cravings", .smoking, win: true, 50, "leaf.fill", He.cravingsBeaten(sm.cravings), teaser: "חשקים שעברו")
            }
            var upFired = false
            if let ps, sm.total - ps.total >= 3, Double(sm.total) >= 1.1 * Double(ps.total) {
                upFired = true
                add("smoking.up", .smoking, win: false, 55, "wind", "השבוע היה קשה יותר: \(sm.total) סיגריות",
                    "בשבוע הקודם \(ps.total). זה קורה, וכל יום הוא הזדמנות חדשה", teaser: "שבוע קשה יותר", tryKey: .smoking)
            }
            if sm.mode == .reduce && sm.overDays >= 3 && !upFired {
                add("smoking.over", .smoking, win: false, 45, "wind", "היו ימים קשים יותר: \(He.days(sm.overDays)) מעל המכסה",
                    "זה חלק מהתהליך", teaser: "ימים מעל המכסה", tryKey: .smoking)
            }
        }

        // LOGGING
        if quality == .thin {
            add("logging.thin", .logging, win: false, 200, "square.and.pencil", "השבוע תועד מעט",
                "\(He.days(S.activeDays)) עם תיעוד מתוך \(S.elapsed.count), ולכן הסיכום חלקי", teaser: "מעט תיעוד", tryKey: .logging)
        }
        if quality == .ok, S.foodDays < 3, let P, P.foodDays >= 3 {
            add("logging.drop", .logging, win: false, 45, "square.and.pencil",
                "תיעוד האוכל ירד: \(He.days(S.foodDays)) השבוע, לעומת \(P.foodDays) בשבוע הקודם", "ימים בלי תיעוד לא נספרים בסיכום",
                teaser: "פחות תיעוד", tryKey: .logging)
        }
        if S.activeDays == 7 && S.foodDays >= 5 {
            add("logging.all", .logging, win: true, 35, "checkmark.circle.fill", "תיעוד בכל 7 ימי השבוע", "זה מה שמאפשר לראות מגמות אמיתיות",
                teaser: "תיעוד מלא")
        }
        return out
    }

    // MARK: Tries

    private static let anchors: [String: String] = [
        "veggies": "ירק אחד בכל ארוחה, כך מגיעים ל-5 מנות כמעט בלי לשים לב",
        "fruit": "פרי ליד ארוחת הבוקר או בתיק, לנשנוש של אחר הצהריים",
        "stretch": "5 דקות מתיחות מיד אחרי האימון או אחרי צחצוח השיניים בערב",
        "no_sugar": "להחליף את המתוק של אחרי ארוחת הערב בפרי או בתה",
        "breathe": "5 דקות נשימה מיד אחרי הקפה של הבוקר, עם טיימר",
        "screens": "להטעין את הטלפון מחוץ לחדר השינה חצי שעה לפני השינה",
    ]

    private static func tryFor(_ key: WeekTryKey, _ i: WeekInputs, _ S: WeekStats, _ P: WeekStats?) -> WeekTry? {
        func t(_ id: String, _ d: WeekDomain, _ icon: String, _ title: String, _ text: String) -> WeekTry {
            WeekTry(id: id, domain: d, icon: icon, title: title, text: text)
        }
        switch key {
        case .missed(let wd, let many):
            let w = Clock.weekdaysHe[wd]
            if many {
                let n = max(1, S.donePlanned + 1)
                return t("try.missed", .workouts, "calendar.badge.plus", n == 1 ? "להתחיל מאימון אחד בשבוע" : "להתחיל מ-\(n) אימונים בשבוע",
                         "יעד קטן שמחזיקים בו עדיף על יעד גדול שנשבר. אפשר להוסיף עוד אימון כשזה מרגיש קל.")
            }
            let planId = i.data.activeWorkoutPlan?.id
            let time = i.data.workout_days.first { $0.plan_id == planId && $0.weekday == wd && !$0.is_rest }?.time
            return t("try.missed", .workouts, "calendar.badge.plus", "לשריין את האימון של יום \(w)" + (time.map { " ב-\($0)" } ?? ""),
                     "השבוע יום \(w) התפספס. אפשר לקבוע לו שעה קבועה, או להעביר אותו בתוכנית ליום נוח יותר. גם 30 דקות שומרות על הרצף.")
        case .noWorkouts:
            return S.hasPlan
                ? t("try.noWorkouts", .workouts, "figure.run", "אימון אחד קצר בתחילת השבוע", "20 דקות מספיקות כדי לחזור לשגרה.")
                : t("try.noWorkouts", .workouts, "figure.run", "לקבוע שני אימונים קבועים", "למשל ראשון ורביעי. תוכנית אימונים במסך האימונים תזכיר בזמן.")
        case .abandoned:
            return t("try.abandoned", .workouts, "timer", "גרסה קצרה לימים עמוסים", "כשאין זמן לאימון מלא, אפשר לבחור 'אימון גמיש' או לסמן 'יום עמוס'. גם 10 דקות נספרות.")
        case .protein(let gap):
            let text: String
            if let sp = i.supplements.first(where: { ($0.macros?.protein_g ?? 0) >= 15 }) {
                text = "\(sp.name) מרשימת התוספים: דרך קלה (כ-\(Int(sp.macros!.protein_g)) ג׳ למנה)."
            } else if gap <= 25 { text = "למשל יוגורט חלבון בארוחת הביניים (כ-20 ג׳)." }
            else if gap <= 40 { text = "למשל שייק חלבון אחרי האימון (כ-30 ג׳)." }
            else { text = "מנת חלבון נוספת בצהריים ובערב, כמו עוף, טונה או ביצים." }
            return t("try.protein", .protein, "fish.fill", "להוסיף כ-\(gap) ג׳ חלבון ביום", text)
        case .caloriesOver(let extras):
            return extras >= 150
                ? t("try.caloriesOver", .nutrition, "fork.knife", "נשנוש מתוכנן אחד במקום",
                    "בממוצע \(He.int(extras)) קק״ל ביום הגיעו מאוכל מחוץ לתפריט. נשנוש קבוע ומוכן מראש עוזר לשעות הקשות.")
                : t("try.caloriesOver", .nutrition, "fork.knife", "לתכנן מראש את ארוחת הערב", "מנה מעט קטנה יותר בארוחה הגדולה של היום, ולהתחיל אותה עם סלט.")
        case .caloriesUnder:
            return t("try.caloriesUnder", .nutrition, "takeoutbag.and.cup.and.straw.fill", "לא לדלג על ארוחות", "ארוחה קטנה עדיפה על דילוג, במיוחד בימי אימון.")
        case .mealSkipped(let name, let count):
            return t("try.mealSkipped", .nutrition, "clock.arrow.circlepath", "להכין מראש את הארוחה '\(name)'",
                     "הארוחה '\(name)' דולגה \(He.times(count)) השבוע. אפשר להכין אותה מהערב, או להזיז אותה בתפריט לשעה נוחה יותר.")
        case .logging:
            return t("try.logging", .logging, "square.and.pencil", "לתעד לפחות ארוחה אחת ביום",
                     "גם תיעוד חלקי מספיק כדי לראות מגמה. הכי קל להתחיל מארוחת הבוקר.")
        case .water(let goal):
            return t("try.water", .water, "drop.fill", "כוס מים עם כל ארוחה",
                     "היעד הוא \(He.liters(Double(goal))) ליטר, בערך \(Int((Double(goal) / 250).rounded())) כוסות. כוס עם כל ארוחה וכוס בבוקר כבר מכסות חצי מהדרך.")
        case .habit(let id):
            guard let def = HabitDef.get(id) else { return nil }
            let met = S.habits.first { $0.def.id == id }?.met ?? 0
            let pMet = P?.habits.first { $0.def.id == id }?.met ?? 0
            let n = min(7, max(pMet, met) + 2)
            return t("try.habit", .habits, def.icon, "\(def.name) אחרי הרגל קיים",
                     "\(anchors[id] ?? "לחבר את זה למשהו שכבר קורה כל יום, כמו הקפה של הבוקר"). המטרה לשבוע הבא: \(He.days(n)).")
        case .supplement(let id):
            guard let sp = i.supplements.first(where: { $0.id == id }) else { return nil }
            return t("try.supplement", .supplements, "pills.fill", "\(sp.name) במקום שרואים",
                     sp.remind ? "התזכורת ב-\(sp.times.first ?? "") כבר מוגדרת. אפשר להעמיד את הקופסה ליד מברשת השיניים או הקפה, ולסמן מיד."
                               : "אפשר להפעיל תזכורת במסך התוספים, ולהעמיד את הקופסה במקום שרואים.")
        case .steps(let goal):
            return t("try.steps", .steps, "figure.walk", "הליכה של 15 דקות אחרי ארוחה",
                     "זה בערך 1,500–2,000 צעדים ביום, רוב הדרך ליעד של \(He.int(goal)).")
        case .sleep:
            return t("try.sleep", .sleep, "bed.double.fill", "ללכת לישון 30 דקות מוקדם יותר",
                     "בשלושה ערבים בשבוע הבא. חצי שעה בלילה מצטברת לכמעט 4 שעות שינה בשבוע.")
        case .weightNoise:
            return t("try.weightNoise", .weight, "scalemass", "שקילה באותה שעה ובאותם תנאים",
                     "בבוקר, אחרי השירותים ולפני האוכל. כך רואים מגמה אמיתית ולא תנודות.")
        case .weightFast:
            return t("try.weightFast", .weight, "fork.knife.circle", "להוסיף ארוחה קטנה", "ירידה איטית יותר שומרת על השריר ועל האנרגיה.")
        case .weighIn:
            let prefs = i.data.profile?.reminder_prefs ?? ReminderPrefs()
            let wd = min(6, max(0, prefs.weigh_in_weekday))
            return t("try.weighIn", .weight, "scalemass.fill", "שקילה אחת בשבוע",
                     "ביום \(Clock.weekdaysHe[wd]) ב-\(prefs.weigh_in_time), לפני האוכל. כך המגמה ברורה.")
        case .smoking:
            if let peak = S.smoke?.peakHour {
                return t("try.smoking", .smoking, "wind", "להכין תחליף לשעה \(peak):00",
                         "סביב השעה הזאת היה הכי קשה השבוע. הליכה קצרה, כוס מים או 5 נשימות עמוקות. במסך העישון: 'יש לי חשק', וכשהוא עובר 'עבר לי, לא עישנתי'.")
            }
            return t("try.smoking", .smoking, "wind", "לבחור רגע אחד ביום בלי סיגריה", "למשל עם הקפה של הבוקר. כל חשק שעובר נרשם כהצלחה.")
        }
    }

    private static func makeTries(_ i: WeekInputs, _ S: WeekStats, _ P: WeekStats?, wins: [WeekInsight], struggles: [WeekInsight],
                                  quality: WeekQuality) -> [WeekTry] {
        if quality == .empty { return [] }
        var out: [WeekTry] = []
        var used: Set<WeekDomain> = []
        func push(_ t: WeekTry?) { guard let t, !used.contains(t.domain) else { return }; used.insert(t.domain); out.append(t) }

        if quality == .thin {
            push(tryFor(.logging, i, S, P))
            out.append(WeekTry(id: "try.logging2", domain: .logging, icon: "drop.fill", title: "כוס מים בווידג׳ט",
                               text: "לסמן מים מהווידג׳ט במסך הבית לוקח שנייה, וזה כבר יום מתועד."))
            for s in struggles where s.domain != .logging { if let k = s.tryKey { push(tryFor(k, i, S, P)); break } }
            return Array(out.prefix(3))
        }
        for s in struggles { if let k = s.tryKey { push(tryFor(k, i, S, P)) } }
        if out.count < 2 {
            for w in wins where out.count < 2 {
                switch w.domain {
                case .strength:
                    push(WeekTry(id: "keep.strength", domain: .strength, icon: "checkmark.seal.fill", title: "להוסיף עוד קצת משקל",
                                 text: "2.5 ק״ג או חזרה אחת נוספת בתרגילים המרכזיים. זה הצעד הבא אחרי שבוע כזה."))
                case .workouts:
                    push(WeekTry(id: "keep.workouts", domain: .workouts, icon: "checkmark.seal.fill", title: "לשמור על אותו קצב",
                                 text: "\(He.workouts(S.planned > 0 ? S.planned : S.total)) גם בשבוע הבא. עקביות שווה יותר משבוע שיא."))
                case .water:
                    push(WeekTry(id: "keep.water", domain: .water, icon: "drop.fill", title: "להמשיך עם השתייה",
                                 text: "ההרגל כבר עובד. אפשר להשאיר אותו בדיוק כמו שהוא."))
                case .protein:
                    push(WeekTry(id: "keep.protein", domain: .protein, icon: "fish.fill", title: "להמשיך עם אותה שגרת חלבון",
                                 text: "היא עובדת. אפשר לגוון במקורות כדי שלא יימאס."))
                case .habits:
                    let name = w.teaser
                    push(WeekTry(id: "keep.habit", domain: .habits, icon: w.icon, title: "\(name): להמשיך, ולהוסיף הרגל קטן",
                                 text: "כשהרגל אחד יציב, זה הזמן לצרף אליו עוד אחד קטן."))
                default:
                    if !out.contains(where: { $0.id == "keep.generic" }) {
                        out.append(WeekTry(id: "keep.generic", domain: w.domain, icon: "arrow.forward.circle.fill", title: "להמשיך באותו כיוון",
                                           text: "מה שעבד השבוע יעבוד גם בשבוע הבא."))
                        used.insert(w.domain)
                    }
                }
            }
        }
        if out.count < 2 {
            let goal = i.data.profile?.goal
            if S.weighIns == 0 && (goal == "fat_loss" || goal == "muscle_gain") { push(tryFor(.weighIn, i, S, P)) }
        }
        if out.count < 2 && !used.contains(.workouts) {
            push(S.hasPlan
                 ? WeekTry(id: "fallback.plan", domain: .workouts, icon: "calendar", title: "לשריין ביומן את ימי האימון", text: "כבר עכשיו, לפני שהשבוע מתמלא.")
                 : WeekTry(id: "fallback.plan", domain: .workouts, icon: "calendar", title: "לבנות תוכנית אימונים קצרה", text: "אפילו 2 אימונים בשבוע נותנים משהו לכוון אליו."))
        }
        if out.count < 2 && !used.contains(.habits) {
            push(WeekTry(id: "fallback.habit", domain: .habits, icon: "checklist", title: "לבחור הרגל אחד להתמקד בו",
                         text: "ולסמן אותו כל ערב. שינוי קטן אחד בשבוע מצטבר להרבה."))
        }
        if out.count < 2 {
            // Every domain above was already used: still offer two steps.
            out.append(WeekTry(id: "fallback.generic", domain: .logging, icon: "arrow.forward.circle.fill", title: "להמשיך באותו כיוון",
                               text: "מה שעבד השבוע יעבוד גם בשבוע הבא."))
        }
        return Array(out.prefix(3))
    }

    // MARK: Tiles

    private static func makeTiles(_ i: WeekInputs, _ S: WeekStats, _ P: WeekStats?, _ cmp: Cmp) -> [WeekTile] {
        var tiles: [WeekTile] = []
        /// A relative change below 3% reads as "no change".
        func rel(_ s: Double, _ p: Double) -> Bool { p == 0 ? s == 0 : abs(s - p) / abs(p) < 0.03 }
        func dir(_ x: Double) -> Int { x > 0 ? 1 : x < 0 ? -1 : 0 }

        // 1. Workouts
        let wValue = S.planned > 0 ? "\(S.donePlanned)/\(S.planned)" : "\(S.total)"
        if let P, cmp.workouts {
            let d = S.total - P.total
            tiles.append(WeekTile(id: "workouts", title: "אימונים", value: wValue, unit: "", icon: "dumbbell.fill", tint: .lime,
                                  delta: d == 0 ? "ללא שינוי" : "\(He.signed(d)) מהשבוע הקודם", deltaGood: d == 0 ? nil : d > 0, direction: dir(Double(d))))
        } else {
            tiles.append(WeekTile(id: "workouts", title: "אימונים", value: wValue, unit: "", icon: "dumbbell.fill", tint: .lime, delta: nil, deltaGood: nil))
        }

        // 2. Nutrition
        if S.foodDays >= 3, let avg = S.avgProtein {
            var delta: String?, good: Bool?, dr = 0
            if cmp.nutrition, let pa = P?.avgProtein {
                let d = avg - pa
                if rel(Double(avg), Double(pa)) { delta = "ללא שינוי" } else {
                    delta = "\(He.signed(d)) ג׳"; dr = dir(Double(d))
                    if let t = S.proteinTarget, avg < t || pa < t { good = d > 0 }
                }
            }
            tiles.append(WeekTile(id: "nutrition", title: "חלבון ממוצע", value: "\(avg)", unit: "ג׳", icon: "fish.fill", tint: .protein,
                                  delta: delta, deltaGood: good, direction: dr))
        } else if S.foodDays >= 3, let avg = S.avgKcal {
            var delta: String?, dr = 0
            if cmp.nutrition, let pa = P?.avgKcal {
                let d = avg - pa
                if rel(Double(avg), Double(pa)) { delta = "ללא שינוי" } else { delta = "\(He.signed(d)) קק״ל"; dr = dir(Double(d)) }
            }
            tiles.append(WeekTile(id: "nutrition", title: "ממוצע קלוריות", value: He.int(avg), unit: "קק״ל", icon: "fork.knife", tint: .carbs,
                                  delta: delta, deltaGood: nil, direction: dr))
        } else {
            tiles.append(WeekTile(id: "nutrition", title: "ימים עם תיעוד אוכל", value: "\(S.foodDays)", unit: "", icon: "fork.knife", tint: .carbs,
                                  delta: P.map { "בשבוע הקודם \($0.foodDays)" }, deltaGood: nil))
        }

        // 3. Water
        if S.waterDays >= 3, let avg = S.waterAvg {
            var delta: String?, good: Bool?, dr = 0
            if cmp.water, let pa = P?.waterAvg {
                let d = Double(avg - pa)
                if rel(Double(avg), Double(pa)) || abs(d) < 50 { delta = "ללא שינוי" } else {
                    delta = "\(He.signed(d / 1000)) ליטר"; good = d > 0; dr = dir(d)
                }
            }
            tiles.append(WeekTile(id: "water", title: "שתייה ממוצעת", value: He.liters(Double(avg)), unit: "ליטר", icon: "drop.fill", tint: .water,
                                  delta: delta, deltaGood: good, direction: dr))
        } else {
            tiles.append(WeekTile(id: "water", title: "שתייה ממוצעת", value: "—", unit: "", icon: "drop.fill", tint: .water,
                                  delta: S.waterDays == 0 ? "לא תועדה השבוע" : "תועד ב\(He.days(S.waterDays))", deltaGood: nil))
        }

        // 4. Weight, steps, smoking or training minutes
        if S.weighIns >= 1, let last = S.weightLast {
            var delta: String?, good: Bool?, dr = 0
            if let P, cmp.weight, var sa = S.weightAvg, var pa = P.weightAvg {
                if S.weighIns == 1 || P.weighIns == 1 { sa = S.weightLast ?? sa; pa = P.weightLast ?? pa }
                let d = sa - pa
                if abs(d) < 0.2 { delta = "ללא שינוי" } else {
                    delta = "\(He.signed(d)) ק״ג"; dr = dir(d)
                    switch i.data.profile?.goal {
                    case "fat_loss": good = d < 0
                    case "muscle_gain": good = d > 0
                    default: good = nil
                    }
                }
            }
            tiles.append(WeekTile(id: "body", title: "משקל", value: He.kg(last), unit: "ק״ג", icon: "scalemass.fill", tint: .fg,
                                  delta: delta, deltaGood: good, direction: dr))
        } else if S.stepDays >= 1, let avg = S.stepsAvg {
            var delta: String?, good: Bool?, dr = 0
            if S.stepDays < 4 { delta = "חלקי (\(He.days(S.stepDays)))" }
            else if cmp.steps, let pa = P?.stepsAvg {
                let d = avg - pa
                if rel(Double(avg), Double(pa)) { delta = "ללא שינוי" } else { delta = "\(He.signed(d)) ביום"; good = d > 0; dr = dir(Double(d)) }
            }
            tiles.append(WeekTile(id: "body", title: "ממוצע צעדים", value: He.int(avg), unit: "", icon: "figure.walk", tint: .good,
                                  delta: delta, deltaGood: good, direction: dr))
        } else if let sm = S.smoke {
            var delta: String?, good: Bool?, dr = 0
            if cmp.smoking, let ps = P?.smoke {
                let d = sm.total - ps.total
                if rel(Double(sm.total), Double(ps.total)) { delta = "ללא שינוי" } else { delta = "\(He.signed(d)) מהשבוע הקודם"; good = d < 0; dr = dir(Double(d)) }
            }
            tiles.append(WeekTile(id: "body", title: "סיגריות", value: "\(sm.total)", unit: "", icon: "leaf.fill", tint: .good,
                                  delta: delta, deltaGood: good, direction: dr))
        } else {
            var delta: String?, good: Bool?, dr = 0
            if let P, cmp.workouts {
                let d = S.minutes - P.minutes
                if rel(Double(S.minutes), Double(P.minutes)) { delta = "ללא שינוי" } else { delta = "\(He.signed(d)) דק׳"; good = d > 0; dr = dir(Double(d)) }
            }
            tiles.append(WeekTile(id: "body", title: "דקות אימון", value: "\(S.minutes)", unit: "דק׳", icon: "stopwatch", tint: .lime,
                                  delta: delta, deltaGood: good, direction: dr))
        }
        return tiles
    }
}
