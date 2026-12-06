import Foundation

// Ported from the website: src/lib/schedule.ts, analytics.ts, targets.ts, actions.ts.

// MARK: - Plans and the day's schedule

extension Snapshot {
    var activeNutritionPlan: NutritionPlan? { nutrition_plans.first { $0.is_active } }
    var activeWorkoutPlan: WorkoutPlan? { workout_plans.first { $0.is_active && !$0.is_template } }

    func workoutFor(_ date: ISODate) -> WorkoutDay? {
        guard let plan = activeWorkoutPlan else { return nil }
        let wd = Clock.weekday(date)
        return workout_days.first { $0.plan_id == plan.id && $0.weekday == wd }
    }

    func mealsFor(_ date: ISODate) -> [Meal] {
        guard let plan = activeNutritionPlan else { return [] }
        let wd = Clock.weekday(date)
        return meals.filter { $0.plan_id == plan.id && ($0.days.isEmpty || $0.days.contains(wd)) }.sorted { $0.time < $1.time }
    }

    func foods(of mealId: ID) -> [FoodItem] { food_items.filter { $0.meal_id == mealId }.sorted { $0.sort < $1.sort } }
    func dayExercises(_ dayId: ID) -> [WorkoutDayExercise] { workout_day_exercises.filter { $0.workout_day_id == dayId }.sorted { $0.sort < $1.sort } }

    func mealLog(_ date: ISODate, _ mealId: ID) -> NutritionLog? { nutrition_logs.first { $0.date == date && $0.meal_id == mealId } }

    func consumed(_ date: ISODate) -> Macros {
        nutrition_logs.filter { $0.date == date && $0.status == "eaten" }.flatMap(\.items).totalMacros
    }
    func water(_ date: ISODate) -> Int { water_logs.filter { $0.date == date }.reduce(0) { $0 + $1.amount_ml } }

    /// Built-in exercises first, then the user's own.
    var allExercises: [Exercise] { Library.shared.exercises + exercises.map(\.exercise) }
    func exercise(_ id: ID) -> Exercise? { Library.shared.builtIn(id) ?? exercises.first { $0.id == id }?.exercise }

    var openSession: WorkoutSession? { workout_sessions.first { $0.status == "in_progress" } }

    var latestWeight: Double? {
        body_measurements.filter { $0.weight_kg != nil }.max { $0.date < $1.date }?.weight_kg ?? profile?.current_weight_kg
    }
}

// MARK: - Timeline

enum ItemStatus: String { case done, skipped, snoozed, due, overdue, pending }

struct TimelineItem: Identifiable {
    enum Kind { case meal, workout }
    var key: String
    var kind: Kind
    var title: String
    var detail: String
    var time: HHMM?
    var plannedTime: HHMM?
    var status: ItemStatus
    var meal: Meal?
    var log: NutritionLog?
    var day: WorkoutDay?
    var session: WorkoutSession?
    var id: String { key }
}

enum Schedule {
    static let dueWindow = 45 // minutes an item stays "due" before it counts as overdue

    static func timeline(_ s: Snapshot, date: ISODate, now: Date = Date()) -> [TimelineItem] {
        let today = Clock.day(now)
        let isToday = date == today
        let nm = Clock.nowMinutes(now)
        func override(_ key: String) -> HHMM? { s.schedule_overrides.first { $0.date == date && $0.item_key == key }?.new_time }
        func status(_ time: HHMM?, done: Bool, skipped: Bool, snoozedUntil: String?) -> ItemStatus {
            if done { return .done }
            if skipped { return .skipped }
            if let su = snoozedUntil, let d = Clock.parseISO(su), d > now { return .snoozed }
            guard let time else { return .pending }
            if !isToday { return date < today ? .overdue : .pending }
            let t = Clock.minutes(time)
            if nm < t { return .pending }
            if nm < t + dueWindow { return .due }
            return .overdue
        }

        var items: [TimelineItem] = s.mealsFor(date).map { meal in
            let key = "meal:\(meal.id)"
            let log = s.mealLog(date, meal.id)
            let time = override(key) ?? meal.time
            let foods = s.foods(of: meal.id)
            let kcal = Int(foods.totalMacros.calories.rounded())
            let names = foods.prefix(3).map(\.name).joined(separator: ", ") + (foods.count > 3 ? " ועוד" : "")
            let detail = foods.isEmpty ? "אין מזונות בארוחה" : names + (kcal > 0 ? ", \(kcal) קלוריות" : "")
            return TimelineItem(key: key, kind: .meal, title: meal.name, detail: detail, time: time, plannedTime: meal.time,
                                status: status(time, done: log?.status == "eaten", skipped: log?.status == "skipped",
                                               snoozedUntil: log?.status == "snoozed" ? log?.snoozed_until : nil),
                                meal: meal, log: log)
        }

        if let day = s.workoutFor(date), !day.is_rest {
            let key = "workout:\(day.id)"
            let session = s.workout_sessions.filter { $0.date == date && $0.workout_day_id == day.id }.max { $0.started_at < $1.started_at }
            var count = s.dayExercises(day.id).count
            var detail = "\(count) תרגילים, כ-\(day.est_minutes) דק׳"
            if let p = s.flexPreview(date) {
                count = p.rows.count
                detail = "יום עמוס · גרסה קצרה, כ-\(p.estMinutes) דק׳"
            }
            let time = override(key) ?? day.time
            items.append(TimelineItem(key: key, kind: .workout, title: day.name, detail: detail,
                                      time: time, plannedTime: day.time,
                                      status: status(time, done: session?.status == "completed", skipped: false, snoozedUntil: nil),
                                      day: day, session: session))
        }
        return items.sorted { ($0.time ?? "99:99") < ($1.time ?? "99:99") }
    }

    /// The item to highlight: the first one that still needs doing.
    static func next(_ items: [TimelineItem]) -> TimelineItem? {
        items.first { $0.status == .due || $0.status == .overdue } ?? items.first { $0.status == .pending || $0.status == .snoozed }
    }

    struct Proposal: Identifiable { var key: String; var title: String; var from: HHMM; var to: HHMM; var id: String { key } }

    /// New times for the rest of the day after something was missed. Proposals only.
    static func proposeReschedule(_ items: [TimelineItem], now: Date = Date()) -> (proposals: [Proposal], note: String?) {
        let open = items.filter { $0.time != nil && [.overdue, .pending, .due].contains($0.status) }
        guard open.contains(where: { $0.status == .overdue }) else { return ([], nil) }
        let last = Clock.minutes("23:00")
        var cursor = Int((Double(Clock.nowMinutes(now) + 15) / 5).rounded(.up)) * 5
        var proposals: [Proposal] = []
        var note: String?
        for it in open {
            let t = Clock.minutes(it.time!)
            let target = max(t, cursor)
            if target > last {
                note = "לא נשאר מקום ל\"\(it.title)\" לפני 23:00. אפשר לדלג עליו או לאחד אותו עם הארוחה הקודמת."
                continue
            }
            if target != t { proposals.append(Proposal(key: it.key, title: it.title, from: it.time!, to: Clock.hhmm(target))) }
            cursor = target + (it.kind == .workout ? 90 : 150)
        }
        return (proposals, note)
    }
}

// MARK: - Training math

enum Training {
    /// ~45 s of work per set plus the planned rest, plus 10 minutes of warm-up.
    static func estimateMinutes(_ items: [(sets: Int, rest: Int)]) -> Int {
        let sec = items.reduce(0) { $0 + $1.sets * (45 + $1.rest) }
        return max(10, Int((Double(sec) / 60 + 10).rounded()))
    }

    /// Epley estimate of a one-rep max.
    static func e1rm(_ w: Double, _ reps: Int) -> Double {
        guard w > 0, reps > 0 else { return 0 }
        if reps == 1 { return w }
        return w * (1 + Double(min(reps, 12)) / 30)
    }

    struct NewPR { var kind: String; var value: Double; var previous: Double? }

    /// Compares a set with everything logged before it.
    static func detectPRs(_ set: WorkoutSet, history: [WorkoutSet]) -> [NewPR] {
        let prior = history.filter { $0.exercise_id == set.exercise_id && $0.id != set.id && $0.completed_at < set.completed_at }
        var out: [NewPR] = []
        if set.weight_kg == 0 && set.reps == 0 { return out }
        let maxW = prior.map(\.weight_kg).max() ?? 0
        if set.weight_kg > 0 && set.weight_kg > maxW { out.append(NewPR(kind: "weight", value: set.weight_kg, previous: prior.isEmpty ? nil : maxW)) }
        let est = e1rm(set.weight_kg, set.reps)
        let maxE = prior.map { e1rm($0.weight_kg, $0.reps) }.max() ?? 0
        if est > 0 && est > maxE + 0.01 && !out.contains(where: { $0.kind == "weight" }) {
            out.append(NewPR(kind: "e1rm", value: est.round1, previous: prior.isEmpty ? nil : maxE.round1))
        }
        let sameW = prior.filter { $0.weight_kg == set.weight_kg }
        let maxReps = sameW.map(\.reps).max() ?? 0
        if !sameW.isEmpty && set.reps > maxReps && out.isEmpty {
            out.append(NewPR(kind: "reps_at_weight", value: Double(set.reps), previous: Double(maxReps)))
        }
        if set.weight_kg == 0, !prior.isEmpty, let best = prior.map(\.reps).max(), set.reps > best, out.isEmpty {
            out.append(NewPR(kind: "reps_at_weight", value: Double(set.reps), previous: Double(best)))
        }
        return out
    }

    static func prLabel(_ kind: String) -> String {
        switch kind {
        case "weight": return "משקל שיא"
        case "e1rm": return "1RM משוער"
        case "reps_at_weight": return "שיא חזרות"
        default: return "שיא"
        }
    }

    struct SessionBest: Identifiable { var date: ISODate; var e1rm: Double; var topWeight: Double; var volume: Double; var reps: Int; var id: String { date } }

    /// Best estimated 1RM per session date for one exercise.
    static func sessionBests(_ s: Snapshot, exerciseId: ID) -> [SessionBest] {
        let dateOf = Dictionary(s.workout_sessions.map { ($0.id, $0.date) }, uniquingKeysWith: { a, _ in a })
        var byDate: [ISODate: SessionBest] = [:]
        for set in s.workout_sets where set.exercise_id == exerciseId {
            guard let d = dateOf[set.session_id] else { continue }
            var cur = byDate[d] ?? SessionBest(date: d, e1rm: 0, topWeight: 0, volume: 0, reps: 0)
            cur.e1rm = max(cur.e1rm, e1rm(set.weight_kg, set.reps))
            cur.topWeight = max(cur.topWeight, set.weight_kg)
            cur.volume += set.weight_kg * Double(set.reps)
            cur.reps += set.reps
            byDate[d] = cur
        }
        return byDate.values.sorted { $0.date < $1.date }
    }
}

// MARK: - Target calculator (suggestion only, never applied automatically)

enum Targets {
    static let activity: [String: Double] = ["sedentary": 1.2, "light": 1.375, "moderate": 1.55, "active": 1.725, "very_active": 1.9]
    static let goalAdj: [String: Double] = ["fat_loss": -0.18, "muscle_gain": 0.1, "recomp": -0.05, "strength": 0.05, "endurance": 0]

    struct Suggestion { var bmr: Int; var tdee: Int; var calories: Int; var protein: Int; var carbs: Int; var fat: Int }

    /// BMR by Mifflin-St Jeor (1990), standard activity factors.
    static func suggest(_ p: Profile, male: Bool) -> Suggestion? {
        guard let w = p.current_weight_kg, let h = p.height_cm, let age = p.age,
              let act = p.activity_level.flatMap({ activity[$0] }), let goal = p.goal, let adj = goalAdj[goal] else { return nil }
        let bmr = 10 * w + 6.25 * h - 5 * Double(age) + (male ? 5 : -161)
        let tdee = bmr * act
        let calories = Int((tdee * (1 + adj) / 10).rounded()) * 10
        let protein = Int((w * (goal == "fat_loss" || goal == "recomp" ? 2.0 : 1.8)).rounded())
        let fat = Int((Double(calories) * 0.27 / 9).rounded())
        let carbs = max(0, Int((Double(calories - protein * 4 - fat * 9) / 4).rounded()))
        return Suggestion(bmr: Int(bmr.rounded()), tdee: Int(tdee.rounded()), calories: calories, protein: protein, carbs: carbs, fat: fat)
    }
}

// MARK: - Drafts (imported plans, reviewed before saving)

struct DraftFood: Identifiable, Equatable {
    var id = UUID()
    var name: String
    var quantity: Double
    var unit: String
    var grams: Double?
    var macros: Macros
    var source: NutritionSource
}

struct DraftMeal: Identifiable, Equatable {
    var id = UUID()
    var name: String
    var time: HHMM
    var items: [DraftFood]
}

struct DraftExercise: Identifiable, Equatable {
    var id = UUID()
    var name: String
    var exercise_id: ID?
    var sets: Int
    var reps: String
    var weight_kg: Double?
    var rest_sec: Int
}

struct DraftDay: Identifiable, Equatable {
    var id = UUID()
    var name: String
    var weekday: Int?
    var time: HHMM?
    var is_rest: Bool
    var muscle_groups: [String]
    var exercises: [DraftExercise]
    /// Set for timed sessions (running, cardio), where sets × rest says little about length.
    var minutes: Int? = nil
}
