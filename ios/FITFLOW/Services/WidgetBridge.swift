import Foundation
import WidgetKit

/// Keeps the home and lock screen widgets in step with the app's data.
@MainActor
enum WidgetBridge {
    static func update(_ s: Snapshot, today: ISODate = Clock.today()) {
        guard let p = s.profile else { return }
        let m = s.consumed(today)
        let meals = s.mealsFor(today).map { meal in
            let foods = s.foods(of: meal.id)
            let log = s.mealLog(today, meal.id)
            return WidgetSummary.MealSlot(name: meal.name, time: meal.time, done: log?.status == "eaten", id: meal.id,
                                          kcal: Int(foods.reduce(0) { $0 + $1.calories }.rounded()),
                                          items: foods.prefix(4).map { $0.name }, skipped: log?.status == "skipped")
        }
        let day = s.workoutFor(today)
        let done = s.workout_sessions.contains { $0.date == today && $0.status == "completed" }
        let todaySessions = Set(s.workout_sessions.filter { $0.date == today }.map(\.id))
        let rows: [WidgetSummary.WorkoutRow]? = s.todayRows(today).map { list in
            list.map { r in
                WidgetSummary.WorkoutRow(id: r.id, name: s.exercise(r.exercise_id)?.name_he ?? "תרגיל", sets: r.sets, reps: r.reps,
                                         weight: r.weight_kg, rest: r.rest_sec,
                                         done: s.workout_sets.filter { todaySessions.contains($0.session_id) && $0.exercise_id == r.exercise_id }.count)
            }
        }
        let coach = CoachStore.shared
        let tip = coach.messages.last { $0.role == .coach }?.text
        let pending = coach.messages.reduce(0) { $0 + $1.actions.filter { $0.status == .pending }.count }
        let due = coach.lastCheckin.map { Date().timeIntervalSince($0) > 6 * 86_400 } ?? true
        let summary = WidgetSummary(
            date: today, name: p.display_name.isEmpty ? nil : p.display_name,
            kcal: m.calories, kcalTarget: p.calorie_target.map(Double.init),
            protein: m.protein_g, proteinTarget: p.protein_target_g.map(Double.init),
            carbs: m.carbs_g, carbsTarget: p.carbs_target_g.map(Double.init),
            fat: m.fat_g, fatTarget: p.fat_target_g.map(Double.init),
            waterMl: s.water(today), waterGoal: p.water_goal_ml,
            meals: meals,
            workoutName: day.flatMap { $0.is_rest ? nil : $0.name + (s.busyMinutes(today).map { " · \($0) דק׳" } ?? "") }, workoutDone: done, restDay: day?.is_rest ?? false,
            workoutRows: rows, coachTip: tip.map { String($0.prefix(220)) }, coachPending: pending, checkinDue: due)
        WatchBridge.shared.send(summary)
        if summary.save() {
            for kind in WidgetSummary.allKinds { WidgetCenter.shared.reloadTimelines(ofKind: kind) }
        }
    }
}
