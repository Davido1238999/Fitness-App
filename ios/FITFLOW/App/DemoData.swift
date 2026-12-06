#if DEBUG
import Foundation

/// Debug builds only (-demoData): a realistic menu, training plan and history, so every
/// screen can be checked with content. Runs once, when there is no active menu.
@MainActor
enum DemoData {
    static func seedIfNeeded(_ app: AppStore) {
        seedHabits(app)
        seedWeeks(app)
        guard ProcessInfo.processInfo.arguments.contains("-demoData"), app.data.activeNutritionPlan == nil else { return }
        if app.profile == nil { app.createProfile(name: "דוד") }
        app.updateProfile { p in
            p.calorie_target = 2300; p.protein_target_g = 160; p.carbs_target_g = 250; p.fat_target_g = 70
            p.water_goal_ml = 2500
        }
        func f(_ n: String, _ q: Double, _ u: String, _ k: Double, _ p: Double, _ c: Double, _ fa: Double) -> DraftFood {
            DraftFood(name: n, quantity: q, unit: u, grams: u == "g" ? q : nil, macros: Macros(calories: k, protein_g: p, carbs_g: c, fat_g: fa), source: .usda)
        }
        let meals = [
            DraftMeal(name: "ארוחת בוקר", time: "08:00", items: [f("יוגורט חלבון", 200, "g", 120, 20, 8, 0), f("גרנולה", 40, "g", 180, 4, 26, 6), f("בננה", 1, "unit", 105, 1, 27, 0)]),
            DraftMeal(name: "צהריים", time: "13:00", items: [f("חזה עוף", 200, "g", 330, 62, 0, 7), f("אורז מלא", 150, "g", 170, 4, 36, 1), f("סלט ירקות", 1, "unit", 60, 2, 10, 2)]),
            DraftMeal(name: "ביניים", time: "16:30", items: [f("שייק חלבון", 1, "unit", 160, 30, 6, 2), f("שקדים", 30, "g", 175, 6, 6, 15)]),
            DraftMeal(name: "ארוחת ערב", time: "19:30", items: [f("סלמון", 180, "g", 370, 40, 0, 22), f("בטטה", 200, "g", 180, 4, 41, 0), f("ברוקולי", 150, "g", 50, 4, 10, 1)]),
        ]
        _ = app.createNutritionPlan(name: "חיטוב", drafts: meals, source: "manual", sourceText: nil)
        let today = Clock.weekday(Clock.today())
        func e(_ id: String, _ n: String, _ s: Int, _ r: String, _ w: Double?) -> DraftExercise {
            DraftExercise(name: n, exercise_id: id, sets: s, reps: r, weight_kg: w, rest_sec: 90)
        }
        let upper = DraftDay(name: "פלג גוף עליון", weekday: today, time: "18:00", is_rest: false, muscle_groups: ["chest", "back"],
                             exercises: [e("bench_press", "לחיצת חזה במוט", 4, "6-8", 62.5), e("barbell_row", "חתירה במוט", 4, "8-10", 55),
                                         e("overhead_press", "לחיצת כתפיים", 3, "8-10", 35), e("pullup", "מתח", 3, "8", nil)])
        let lower = DraftDay(name: "רגליים", weekday: (today + 2) % 7, time: "18:00", is_rest: false, muscle_groups: ["legs"],
                             exercises: [e("deadlift", "דדליפט", 4, "5", 100)])
        let rest = DraftDay(name: "מנוחה", weekday: (today + 1) % 7, time: nil, is_rest: true, muscle_groups: [], exercises: [])
        app.createWorkoutPlan(name: "כוח 3 ימים", drafts: [upper, rest, lower])
        // Two weeks of weigh-ins and a past workout.
        for i in stride(from: 14, through: 0, by: -2) {
            app.saveMeasurement(BodyMeasurement(id: UUID().uuidString.lowercased(), user_id: app.userId, date: Clock.addDays(Clock.today(), -i),
                                                weight_kg: 82.4 - Double(14 - i) * 0.09, body_fat_pct: nil, waist_cm: nil, chest_cm: nil,
                                                arm_cm: nil, thigh_cm: nil, notes: nil))
        }
        if let breakfast = app.data.mealsFor(Clock.today()).first { app.markMealEaten(breakfast) }
        app.addWater(750)
        app.toast = nil
        seedHabits(app)
        seedWeeks(app)
    }

    /// Two full weeks before this one, written as history (no "now" stamps, no toasts), so the
    /// weekly summary has a real story: last week has two PRs, every planned workout plus a run,
    /// less protein and sleep; the week before misses Thursday's workout and drinks less.
    static func seedWeeks(_ app: AppStore) {
        guard ProcessInfo.processInfo.arguments.contains("-demoData"), app.profile != nil,
              var plan = app.data.activeWorkoutPlan, var nPlan = app.data.activeNutritionPlan,
              !app.data.workout_sessions.contains(where: { $0.notes == "demo-week" }) else { return }
        let uid = app.userId
        let today = Clock.today()
        let w1 = Clock.addDays(Clock.weekStart(today), -7)   // the finished week
        let w0 = Clock.addDays(w1, -7)
        func d(_ w: ISODate, _ i: Int) -> ISODate { Clock.addDays(w, i) }
        func iso(_ day: ISODate, _ t: HHMM, plus min: Int = 0) -> ISODateTime { Clock.iso(Clock.at(day, t).addingTimeInterval(Double(min) * 60)) }
        let backDate = Clock.at(Clock.addDays(w0, -1), "08:00")
        func isLater(_ s: ISODateTime) -> Bool { (Clock.parseISO(s) ?? Date()) > backDate }

        // A. Profile and plans
        app.updateProfile { p in
            if p.goal == nil || p.goal == "" { p.goal = "fat_loss" }
            p.calorie_target = 2000
            if isLater(p.created_at) { p.created_at = Clock.iso(backDate) }
        }
        if isLater(plan.created_at) { plan.created_at = Clock.iso(backDate); app.upsert(\.workout_plans, .workout_plans, [plan]) }
        if isLater(nPlan.created_at) { nPlan.created_at = Clock.iso(backDate); app.upsert(\.nutrition_plans, .nutrition_plans, [nPlan]) }

        var days = app.data.workout_days.filter { $0.plan_id == plan.id }
        for k in days.indices {
            switch days[k].name {
            case "פלג גוף עליון": days[k].weekday = 0
            case "מנוחה": days[k].weekday = 1
            case "רגליים": days[k].weekday = 2
            default: break
            }
        }
        var newEx: [WorkoutDayExercise] = []
        if !days.contains(where: { $0.weekday == 4 && !$0.is_rest }) {
            let full = WorkoutDay(id: newID(), user_id: uid, plan_id: plan.id, weekday: 4, name: "גוף מלא", muscle_groups: ["full_body"],
                                  est_minutes: 55, time: "18:00", is_rest: false, sort: (days.map(\.sort).max() ?? 0) + 1)
            days.append(full)
            let rows: [(String, String, Double)] = [("deadlift", "5", 95), ("bench_press", "8", 60), ("barbell_row", "10", 55)]
            newEx = rows.enumerated().map { k, r in
                WorkoutDayExercise(id: newID(), user_id: uid, workout_day_id: full.id, exercise_id: r.0, sets: 3, reps: r.1, weight_kg: r.2,
                                   rest_sec: 90, sort: k, notes: nil)
            }
        }
        app.upsert(\.workout_days, .workout_days, days)
        app.upsert(\.workout_day_exercises, .workout_day_exercises, newEx)

        // B-D. Sessions, sets and PRs
        var sessions: [WorkoutSession] = []
        var sets: [WorkoutSet] = []
        var prs: [PersonalRecord] = []
        for (wi, w) in [w0, w1].enumerated() {
            for i in [0, 2, 4] {
                let day = d(w, i)
                guard day < today, let wd = app.data.workoutFor(day), !wd.is_rest else { continue }
                if wi == 0 && i == 4 {
                    sessions.append(WorkoutSession(id: newID(), user_id: uid, workout_day_id: wd.id, name: wd.name, date: day,
                                                   started_at: iso(day, "18:00"), ended_at: nil, status: "abandoned", notes: "demo-week"))
                    continue
                }
                let sid = newID()
                sessions.append(WorkoutSession(id: sid, user_id: uid, workout_day_id: wd.id, name: wd.name, date: day, started_at: iso(day, "18:00"),
                                               ended_at: iso(day, "18:00", plus: wi == 0 ? 55 : 62), status: "completed", notes: "demo-week"))
                var idx = 0
                for ex in app.data.dayExercises(wd.id) {
                    var reps = Int(ex.reps.split(separator: "-").first ?? "8") ?? 8
                    var weight = ex.weight_kg ?? 0
                    if wi == 0 { weight = max(0, weight - (ex.exercise_id == "deadlift" ? 5 : 2.5)) }
                    if ex.exercise_id == "pullup" { weight = 0; reps = wi == 0 ? 8 : 9 }
                    for k in 0..<ex.sets {
                        sets.append(WorkoutSet(id: newID(), user_id: uid, session_id: sid, exercise_id: ex.exercise_id, set_index: k, reps: reps,
                                               weight_kg: weight, completed_at: iso(day, "18:00", plus: 4 + 3 * idx), is_pr: false))
                        idx += 1
                    }
                    let isPR = wi == 1 && ((i == 0 && ex.exercise_id == "bench_press") || (i == 2 && ex.exercise_id == "deadlift"))
                    if isPR, ex.sets > 0 {
                        sets[sets.count - 1].is_pr = true
                        let last = sets[sets.count - 1]
                        prs.append(PersonalRecord(id: newID(), user_id: uid, exercise_id: ex.exercise_id, kind: "weight", value: last.weight_kg,
                                                  weight_kg: last.weight_kg, reps: last.reps, date: day, set_id: last.id))
                        if ex.exercise_id == "bench_press" {
                            prs.append(PersonalRecord(id: newID(), user_id: uid, exercise_id: ex.exercise_id, kind: "e1rm",
                                                      value: Training.e1rm(last.weight_kg, last.reps).round1, weight_kg: last.weight_kg,
                                                      reps: last.reps, date: day, set_id: last.id))
                        }
                    }
                }
            }
        }
        let fri = d(w1, 5)
        if fri < today {
            let runId = newID()
            sessions.append(WorkoutSession(id: runId, user_id: uid, workout_day_id: nil, name: "ריצה", date: fri, started_at: iso(fri, "07:30"),
                                           ended_at: iso(fri, "07:30", plus: 28), status: "completed", notes: "demo-week"))
            RunStore.save(runId, RunRecord(meters: 5000, seconds: 1680, points: [], splits: [330, 335, 340, 335, 340]))
        }
        app.upsert(\.workout_sessions, .workout_sessions, sessions)
        app.upsert(\.workout_sets, .workout_sets, sets)
        app.upsert(\.personal_records, .personal_records, prs)

        // E. Nutrition. F = all eaten, A = dinner swapped, AS = dinner swapped and snack skipped, N = nothing logged.
        let pasta = LoggedItem(name: "פסטה ברוטב עגבניות", quantity: 1, unit: "unit", grams: nil,
                               macros: Macros(calories: 650, protein_g: 18, carbs_g: 110, fat_g: 12), source: .user)
        let patterns: [(ISODate, [String])] = [(w0, ["F", "F", "F", "F", "F", "N", "F"]), (w1, ["F", "A", "AS", "A", "A", "AS", "N"])]
        var logs: [NutritionLog] = []
        for (w, pats) in patterns {
            for i in 0..<7 {
                let day = d(w, i)
                guard day < today, pats[i] != "N" else { continue }
                let meals = app.data.mealsFor(day)
                for (mi, meal) in meals.enumerated() where app.data.mealLog(day, meal.id) == nil {
                    let isDinner = mi == meals.count - 1, isSnack = mi == 2
                    if isSnack && pats[i] == "AS" {
                        logs.append(NutritionLog(id: newID(), user_id: uid, date: day, meal_id: meal.id, status: "skipped", snoozed_until: nil,
                                                 items: [], notes: nil, logged_at: iso(day, meal.time)))
                        continue
                    }
                    let items = isDinner && pats[i].hasPrefix("A") ? [pasta] : app.data.foods(of: meal.id).map(LoggedItem.init(planned:))
                    logs.append(NutritionLog(id: newID(), user_id: uid, date: day, meal_id: meal.id, status: "eaten", snoozed_until: nil,
                                             items: items, notes: nil, logged_at: iso(day, meal.time)))
                }
            }
        }
        if d(w1, 3) < today {
            let cookie = LoggedItem(name: "עוגייה", quantity: 1, unit: "unit", grams: nil, macros: Macros(calories: 220, protein_g: 3, carbs_g: 30, fat_g: 10), source: .user)
            logs.append(NutritionLog(id: newID(), user_id: uid, date: d(w1, 3), meal_id: nil, status: "eaten", snoozed_until: nil,
                                     items: [cookie], notes: nil, logged_at: iso(d(w1, 3), "21:00")))
        }
        app.upsert(\.nutrition_logs, .nutrition_logs, logs)

        // F. Water: 60% at 10:00 and 40% at 16:00.
        let water: [(ISODate, [Int])] = [(w0, [1500, 2600, 1800, 1400, 2500, 1600, 1200]), (w1, [2600, 2500, 2700, 2500, 2200, 2800, 2600])]
        var waterRows: [WaterLog] = []
        for (w, amounts) in water {
            for i in 0..<7 {
                let day = d(w, i)
                guard day < today, app.data.water(day) == 0 else { continue }
                let a = Int(Double(amounts[i]) * 0.6)
                waterRows.append(WaterLog(id: newID(), user_id: uid, date: day, amount_ml: a, logged_at: iso(day, "10:00")))
                waterRows.append(WaterLog(id: newID(), user_id: uid, date: day, amount_ml: amounts[i] - a, logged_at: iso(day, "16:00")))
            }
        }
        app.upsert(\.water_logs, .water_logs, waterRows)

        // G. Habits and supplements, in one batch (same rows setHabit would write).
        var habitRows: [DailyHabit] = []
        func habit(_ key: String, _ value: Double, _ day: ISODate, _ source: String = "manual") {
            guard day < today else { return }
            let prev = app.data.daily_habits.first { $0.date == day && $0.habit == key }
            habitRows.append(DailyHabit(id: prev?.id ?? newID(), user_id: uid, date: day, habit: key, value: value, source: source))
        }
        let sleep: [[Double]] = [[7.4, 7.0, 7.2, 6.9, 7.3, 7.6, 7.0], [6.4, 6.1, 6.5, 5.9, 6.3, 7.1, 6.6]]
        let steps: [[Double]] = [[6200, 7100, 5400, 8000, 6900, 7600, 5800], [9100, 8400, 8800, 10200, 7900, 9600, 8300]]
        let veg: [[Double]] = [[2, 5, 3, 1, 5, 2, 3], [5, 6, 5, 4, 5, 5, 6]]
        let stretchOn: [Set<Int>] = [[0, 2, 4, 6], [1, 4]]
        let ids = Set(SupplementStore.list.map(\.id))
        let supps = ids.isSuperset(of: ["demo-creatine", "demo-whey", "demo-vitd"])
        for (wi, w) in [w0, w1].enumerated() {
            for i in 0..<7 {
                let day = d(w, i)
                habit("sleep_h", sleep[wi][i], day, "apple_health")
                habit("steps", steps[wi][i], day)
                habit("veggies", veg[wi][i], day)
                habit("stretch", stretchOn[wi].contains(i) ? 1 : 0, day)
                if supps {
                    habit("supp:demo-creatine", wi == 0 && i == 2 ? 0 : 1, day)
                    habit("supp:demo-whey", (wi == 0 && i == 1) || (wi == 1 && i == 3) ? 1 : 2, day)
                    habit("supp:demo-vitd", wi == 1 || i % 2 == 0 ? 1 : 0, day)
                }
            }
        }
        app.upsert(\.daily_habits, .daily_habits, habitRows)
        if !app.habitFocus.contains("stretch") && app.habitFocus.count < HabitDef.maxFocus { app.habitFocus.append("stretch") }

        // H. Weigh-ins on Monday, Wednesday and Friday where none exists.
        var weights: [BodyMeasurement] = []
        for w in [w0, w1] {
            for i in [1, 3, 5] {
                let day = d(w, i)
                guard day < today, !app.data.body_measurements.contains(where: { $0.date == day && $0.weight_kg != nil }) else { continue }
                let kg = ((82.3 - 0.09 * Double(Clock.daysBetween(w0, day))) * 10).rounded() / 10
                weights.append(BodyMeasurement(id: newID(), user_id: uid, date: day, weight_kg: kg, body_fat_pct: nil, waist_cm: nil,
                                               chest_cm: nil, arm_cm: nil, thigh_cm: nil, notes: nil))
            }
        }
        app.upsert(\.body_measurements, .body_measurements, weights)

        // I. Smoking (-demoSmoke): 12 a day the week before, fewer last week with one smoke-free Friday.
        if ProcessInfo.processInfo.arguments.contains("-demoSmoke") {
            let hours = [8, 9, 10, 11, 13, 14, 15, 16, 18, 19, 21, 22]
            let perDay: [[Int]] = [Array(repeating: 12, count: 7), [9, 8, 11, 9, 7, 0, 8]]
            var logs: [Date] = []
            for (wi, w) in [w0, w1].enumerated() {
                for i in 0..<7 where d(w, i) < today {
                    for h in hours.prefix(perDay[wi][i]) { logs.append(Clock.at(d(w, i), Clock.hhmm(h * 60))) }
                }
            }
            let cravings = [0, 2, 3, 5].map { Clock.at(d(w1, $0), "15:30") }
            SmokeStore.update {
                $0 = SmokeState(enabled: true, mode: .reduce, baseline: 15, start: Clock.date(w0), weeks: 6)
                $0.logs = logs
                $0.cravingsBeaten = cravings
            }
        }

        app.toast = nil
    }

    /// Two weeks of habit history, so the consistency board has something to show.
    static func seedHabits(_ app: AppStore) {
        guard ProcessInfo.processInfo.arguments.contains("-demoData"), app.profile != nil,
              !app.data.daily_habits.contains(where: { $0.habit == "veggies" }) else { return }
        let veg: [Double] = [5, 3, 5, 6, 2, 5, 5, 4, 5, 5, 1, 5, 6, 2]
        let steps: [Double] = [9100, 6400, 8300, 10200, 4100, 8800, 9500, 7200, 8100, 12000, 3000, 8600, 9900, 5200]
        for i in 0..<14 {
            let d = Clock.addDays(Clock.today(), -13 + i)
            app.setHabit("veggies", value: veg[i], date: d)
            app.setHabit("steps", value: steps[i], date: d)
            if i % 3 != 1 { app.setHabit("stretch", value: 1, date: d) }
        }
        if SupplementStore.list.isEmpty {
            var c = SupplementStore.presets[0]; c.id = "demo-creatine"
            var w = SupplementStore.presets[1]; w.id = "demo-whey"; w.times = ["10:00", "18:30"]
            var dd = SupplementStore.presets[2]; dd.id = "demo-vitd"
            SupplementStore.list = [c, w, dd]
            for i in 0..<13 {
                let d = Clock.addDays(Clock.today(), -13 + i)
                if i % 4 != 2 { app.setHabit("supp:demo-creatine", value: 1, date: d) }
                app.setHabit("supp:demo-whey", value: i % 3 == 0 ? 1 : 2, date: d)
                if i % 2 == 0 { app.setHabit("supp:demo-vitd", value: 1, date: d) }
            }
            app.setHabit("supp:demo-creatine", value: 1, date: Clock.today())
        }
    }
}
#endif
