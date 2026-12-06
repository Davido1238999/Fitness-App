import Foundation
import WidgetKit

/// Keeps the home and lock screen widgets in step with the app's data.
@MainActor
enum WidgetBridge {
    static func update(_ s: Snapshot, today: ISODate = Clock.today()) {
        guard let p = s.profile else { return }
        let m = s.consumed(today)
        let meals = s.mealsFor(today).map { meal in
            WidgetSummary.MealSlot(name: meal.name, time: meal.time, done: s.mealLog(today, meal.id)?.status == "eaten")
        }
        let day = s.workoutFor(today)
        let done = s.workout_sessions.contains { $0.date == today && $0.status == "completed" }
        let summary = WidgetSummary(
            date: today, name: p.display_name.isEmpty ? nil : p.display_name,
            kcal: m.calories, kcalTarget: p.calorie_target.map(Double.init),
            protein: m.protein_g, proteinTarget: p.protein_target_g.map(Double.init),
            carbs: m.carbs_g, carbsTarget: p.carbs_target_g.map(Double.init),
            fat: m.fat_g, fatTarget: p.fat_target_g.map(Double.init),
            waterMl: s.water(today), waterGoal: p.water_goal_ml,
            meals: meals,
            workoutName: day.flatMap { $0.is_rest ? nil : $0.name }, workoutDone: done, restDay: day?.is_rest ?? false)
        if summary.save() {
            WidgetCenter.shared.reloadTimelines(ofKind: WidgetSummary.kind)
        }
    }
}
