import Foundation

extension AppStore {
    /// For plans made by the plan builder with weekly progression: when a new week of
    /// the plan starts, rewrite this week's sets, lengths and recoveries. Rows the user
    /// replaced with another exercise, or whose sets, reps or rest they changed, are left alone.
    func applyPlanProgression() {
        guard let plan = data.activeWorkoutPlan, let (o0, focus, start) = PlanBuilder.decode(plan.source_text) else { return }
        let week = PlanBuilder.week(since: start)
        let key = "fitflow.planWeek.\(plan.id)"
        let applied = UserDefaults.standard.integer(forKey: key)
        guard applied != week else { return }
        UserDefaults.standard.set(week, forKey: key)
        guard applied != 0 || week > 1 else { return }   // week 1 is what was saved

        var o = o0
        o.week = week
        let drafts = PlanBuilder.build(o, focus: focus)
        // What each earlier week generated: a row still matching one of them was never
        // edited by hand. Rows that match none were set by the user (in the builder or the
        // day editor) and are left alone.
        let earlier: [[DraftDay]] = (1..<max(1, week)).map { w in var ow = o0; ow.week = w; return PlanBuilder.build(ow, focus: focus) }
        let days = data.workout_days.filter { $0.plan_id == plan.id }.sorted { $0.sort < $1.sort }
        var changed: [WorkoutDayExercise] = []
        var changedDays: [WorkoutDay] = []
        for (di, (day, draft)) in zip(days, drafts).enumerated() {
            for (ri, (row, d)) in zip(data.dayExercises(day.id), draft.exercises).enumerated() {
                let sameExercise = d.exercise_id.map { $0 == row.exercise_id } ?? (data.exercise(row.exercise_id)?.name_he == d.name || o.kind != .strength)
                guard sameExercise, row.sets != d.sets || row.reps != d.reps || row.rest_sec != d.rest_sec else { continue }
                let generated = earlier.contains { b in
                    guard di < b.count, ri < b[di].exercises.count else { return false }
                    let e = b[di].exercises[ri]
                    return e.sets == row.sets && e.reps == row.reps && e.rest_sec == row.rest_sec
                }
                guard generated else { continue }
                var r = row
                r.sets = d.sets; r.reps = d.reps; r.rest_sec = d.rest_sec
                if d.exercise_id == nil, data.exercise(row.exercise_id)?.name_he != d.name,
                   let match = data.allExercises.first(where: { $0.name_he == d.name }) { r.exercise_id = match.id }
                changed.append(r)
            }
            if let m = draft.minutes, m != day.est_minutes || draft.name != day.name {
                var dd = day; dd.est_minutes = m; dd.name = draft.name; changedDays.append(dd)
            }
        }
        upsert(\.workout_day_exercises, .workout_day_exercises, changed)
        upsert(\.workout_days, .workout_days, changedDays)
        show(.success, "שבוע \(week) בתוכנית. \(PlanBuilder.weekNote(o))")
    }
}
