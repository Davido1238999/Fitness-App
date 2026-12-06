#if DEBUG
import Foundation

/// Debug builds only (-demoData): a realistic menu, training plan and history, so every
/// screen can be checked with content. Runs once, when there is no active menu.
@MainActor
enum DemoData {
    static func seedIfNeeded(_ app: AppStore) {
        seedHabits(app)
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
