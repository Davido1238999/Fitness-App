import Foundation

/// User actions, ported from src/lib/actions.ts. The plan and the actual logs stay separate:
/// tracking a meal or a set writes a log row and never edits the plan.
@MainActor
extension AppStore {
    // MARK: Profile

    func createProfile(name: String) {
        saveProfile(Profile.fresh(id: isCloud ? userId : "local", name: name))
    }

    func updateProfile(_ change: (inout Profile) -> Void) {
        guard var p = data.profile else { return }
        change(&p)
        saveProfile(p)
    }

    // MARK: Nutrition plan

    @discardableResult
    func createNutritionPlan(name: String, drafts: [DraftMeal], source: String, sourceText: String?, makeActive: Bool = true) -> NutritionPlan {
        let plan = NutritionPlan(id: newID(), user_id: userId, name: name, is_active: makeActive, source: source, source_text: sourceText, created_at: Clock.nowISO())
        var meals: [Meal] = []
        var foods: [FoodItem] = []
        for (i, d) in drafts.enumerated() {
            let meal = Meal(id: newID(), user_id: userId, plan_id: plan.id, name: d.name, time: d.time, days: [], sort: i, notes: nil)
            meals.append(meal)
            for (j, it) in d.items.enumerated() {
                foods.append(FoodItem(id: newID(), user_id: userId, meal_id: meal.id, name: it.name, quantity: it.quantity, unit: it.unit, grams: it.grams,
                                      calories: it.macros.calories, protein_g: it.macros.protein_g, carbs_g: it.macros.carbs_g, fat_g: it.macros.fat_g,
                                      source: it.source, sort: j))
            }
        }
        if makeActive {
            let others = data.nutrition_plans.filter(\.is_active).map { p -> NutritionPlan in var p = p; p.is_active = false; return p }
            upsert(\.nutrition_plans, .nutrition_plans, others)
        }
        upsert(\.nutrition_plans, .nutrition_plans, plan)
        upsert(\.meals, .meals, meals)
        upsert(\.food_items, .food_items, foods)
        return plan
    }

    func setActiveNutritionPlan(_ id: ID) {
        upsert(\.nutrition_plans, .nutrition_plans, data.nutrition_plans.map { p -> NutritionPlan in var p = p; p.is_active = p.id == id; return p })
    }

    func deleteNutritionPlan(_ id: ID) {
        let mealIds = data.meals.filter { $0.plan_id == id }.map(\.id)
        remove(\.food_items, .food_items, ids: data.food_items.filter { mealIds.contains($0.meal_id) }.map(\.id))
        remove(\.meals, .meals, ids: mealIds)
        remove(\.nutrition_plans, .nutrition_plans, ids: [id])
    }

    func deleteMeal(_ mealId: ID) {
        remove(\.food_items, .food_items, ids: data.food_items.filter { $0.meal_id == mealId }.map(\.id))
        remove(\.meals, .meals, ids: [mealId])
    }

    // MARK: Meal tracking

    func markMealEaten(_ meal: Meal, date: ISODate = Clock.today(), items: [LoggedItem]? = nil) {
        let prev = data.mealLog(date, meal.id)
        let log = NutritionLog(id: prev?.id ?? newID(), user_id: userId, date: date, meal_id: meal.id, status: "eaten", snoozed_until: nil,
                               items: items ?? data.foods(of: meal.id).map { LoggedItem(planned: $0) }, notes: prev?.notes, logged_at: Clock.nowISO())
        upsert(\.nutrition_logs, .nutrition_logs, log)
        show(.success, "\(meal.name) סומנה כנאכלה", actionLabel: "ביטול") { [weak self] in self?.undoMealLog(log.id, prev) }
    }

    func snoozeMeal(_ meal: Meal, minutes: Int = 15, date: ISODate = Clock.today()) {
        let prev = data.mealLog(date, meal.id)
        let log = NutritionLog(id: prev?.id ?? newID(), user_id: userId, date: date, meal_id: meal.id, status: "snoozed",
                               snoozed_until: Clock.iso(Date().addingTimeInterval(Double(minutes) * 60)),
                               items: prev?.items ?? [], notes: prev?.notes, logged_at: Clock.nowISO())
        upsert(\.nutrition_logs, .nutrition_logs, log)
        Notifications.snooze(title: meal.name, minutes: minutes)
        show(.info, "תזכורת ל\(meal.name) בעוד \(minutes) דקות")
    }

    func skipMeal(_ meal: Meal, date: ISODate = Clock.today()) {
        let prev = data.mealLog(date, meal.id)
        let log = NutritionLog(id: prev?.id ?? newID(), user_id: userId, date: date, meal_id: meal.id, status: "skipped", snoozed_until: nil,
                               items: [], notes: prev?.notes, logged_at: Clock.nowISO())
        upsert(\.nutrition_logs, .nutrition_logs, log)
        show(.info, "\(meal.name) סומנה כדילוג", actionLabel: "ביטול") { [weak self] in self?.undoMealLog(log.id, prev) }
    }

    func clearMealLog(_ meal: Meal, date: ISODate = Clock.today()) {
        if let prev = data.mealLog(date, meal.id) { remove(\.nutrition_logs, .nutrition_logs, ids: [prev.id]) }
    }

    private func undoMealLog(_ id: ID, _ prev: NutritionLog?) {
        if let prev { upsert(\.nutrition_logs, .nutrition_logs, prev) } else { remove(\.nutrition_logs, .nutrition_logs, ids: [id]) }
    }

    func logExtraFood(_ item: LoggedItem, date: ISODate = Clock.today()) {
        let log = NutritionLog(id: newID(), user_id: userId, date: date, meal_id: nil, status: "eaten", snoozed_until: nil, items: [item], notes: nil, logged_at: Clock.nowISO())
        upsert(\.nutrition_logs, .nutrition_logs, log)
        show(.success, "\(item.name) נוסף ליומן", actionLabel: "ביטול") { [weak self] in self?.remove(\.nutrition_logs, .nutrition_logs, ids: [log.id]) }
    }

    @discardableResult
    func saveCatalogFood(_ food: CatalogFood) -> CatalogFood {
        if let dup = data.food_catalog.first(where: { $0.name == food.name && $0.brand == food.brand }) { return dup }
        var row = food
        if row.id.isEmpty || row.id.hasPrefix("usda_") || row.id.hasPrefix("il_") || row.id.hasPrefix("off_") { row.id = newID() }
        upsert(\.food_catalog, .food_catalog, row)
        return row
    }

    /// The personal catalog first (by name, brand or barcode), then the built-in database
    /// (national nutrition database and USDA reference foods) by name or food code.
    func searchFoods(_ q: String) -> [CatalogFood] {
        let n = Library.norm(q)
        guard !n.isEmpty else { return Array(data.food_catalog.prefix(20)) }
        let tokens = n.split(separator: " ").map(String.init)
        let mine = data.food_catalog.filter { f in
            if f.barcode == n { return true }
            let hay = Library.norm(f.name + " " + (f.brand ?? ""))
            return tokens.allSatisfy { hay.contains($0) }
        }
        let names = Set(mine.map(\.name))
        let built = FoodDatabase.shared.search(q).filter { !names.contains($0.name) }
        return Array((mine + built).prefix(60))
    }

    // MARK: Water and habits

    func addWater(_ ml: Int, date: ISODate = Clock.today()) {
        let row = WaterLog(id: newID(), user_id: userId, date: date, amount_ml: ml, logged_at: Clock.nowISO())
        upsert(\.water_logs, .water_logs, row)
        show(.success, "נוספו \(ml) מ״ל", actionLabel: "ביטול") { [weak self] in self?.remove(\.water_logs, .water_logs, ids: [row.id]) }
    }

    /// Moves water added from the widget into the log (no toast: it was already confirmed there).
    func logQueuedWater() {
        let queued = WaterQueue.drain()
        guard !queued.isEmpty else { return }
        for q in queued {
            upsert(\.water_logs, .water_logs, WaterLog(id: newID(), user_id: userId, date: q.date, amount_ml: q.ml, logged_at: Clock.iso(q.at)))
        }
        WidgetBridge.update(data)
    }

    /// Applies what was tapped in the widgets: water, meals eaten or skipped, and sets done.
    func applyWidgetActions() {
        logQueuedWater()
        let actions = WidgetActionQueue.drain()
        guard !actions.isEmpty else { return }
        var sets = 0
        for a in actions {
            switch a.kind {
            case "meal_eaten", "meal_skipped":
                guard let meal = data.mealsFor(a.date).first(where: { $0.id == a.id }) else { continue }
                if a.kind == "meal_eaten" { markMealEaten(meal, date: a.date) } else { skipMeal(meal, date: a.date) }
            case "set_done":
                // Plan rows, or the rows of a flexible workout ("flex:<i>"), open or about to start.
                guard let row = data.workout_day_exercises.first(where: { $0.id == a.id })
                    ?? data.openSession.flatMap({ s in data.plannedRows(s).first { $0.id == a.id } })
                    ?? data.todayRows(a.date)?.first(where: { $0.id == a.id }) else { continue }
                let day = data.workout_days.first { $0.id == row.workout_day_id }
                let session = startWorkout(day)
                let index = data.workout_sets.filter { $0.session_id == session.id && $0.exercise_id == row.exercise_id }.count
                let reps = Int(row.reps.split(whereSeparator: { !$0.isNumber }).first ?? "") ?? 8
                let lastWeight = data.workout_sets.filter { $0.exercise_id == row.exercise_id }.max { $0.completed_at < $1.completed_at }?.weight_kg
                logSet(session: session.id, exercise: row.exercise_id, index: index, reps: reps, weight: row.weight_kg ?? lastWeight ?? 0)
                LiveActivityBridge.restEnd = a.at.addingTimeInterval(TimeInterval(row.rest_sec))
                sets += 1
            case "supp_taken":
                if let sp = supplements.first(where: { $0.id == a.id }) { takeSupplement(sp, on: a.date, quiet: true) }
            case "workout_finish":
                if let open = data.openSession { finishWorkout(open.id, notes: nil) }
            default: break
            }
        }
        if sets > 0 { show(.success, sets == 1 ? "סט אחד מהווידג'ט נרשם באימון" : "\(sets) סטים מהווידג'ט נרשמו באימון") }
        WidgetBridge.update(data)
    }

    func setHabit(_ habit: String, value: Double, date: ISODate = Clock.today(), source: String = "manual") {
        let prev = data.daily_habits.first { $0.date == date && $0.habit == habit }
        upsert(\.daily_habits, .daily_habits, DailyHabit(id: prev?.id ?? newID(), user_id: userId, date: date, habit: habit, value: value, source: source))
    }

    func habit(_ habit: String, date: ISODate = Clock.today()) -> Double? {
        data.daily_habits.first { $0.date == date && $0.habit == habit }?.value
    }

    // MARK: Schedule

    func setOverride(date: ISODate, key: String, time: HHMM) {
        let prev = data.schedule_overrides.first { $0.date == date && $0.item_key == key }
        upsert(\.schedule_overrides, .schedule_overrides, ScheduleOverride(id: prev?.id ?? newID(), user_id: userId, date: date, item_key: key, new_time: time))
    }

    // MARK: Body

    func saveMeasurement(_ m: BodyMeasurement) {
        upsert(\.body_measurements, .body_measurements, m)
        if let w = m.weight_kg, m.date >= (data.body_measurements.filter { $0.id != m.id && $0.weight_kg != nil }.map(\.date).max() ?? "") {
            updateProfile { $0.current_weight_kg = w }
        }
    }

    // MARK: Workout plans

    @discardableResult
    func createWorkoutPlan(name: String, drafts: [DraftDay], sourceText: String? = nil, template: Bool = false) -> WorkoutPlan {
        let plan = WorkoutPlan(id: newID(), user_id: userId, name: name, is_active: !template, is_template: template, source_text: sourceText, created_at: Clock.nowISO())
        var days: [WorkoutDay] = []
        var exs: [WorkoutDayExercise] = []
        var custom: [CustomExerciseRow] = []
        for (i, d) in drafts.enumerated() {
            let est = d.is_rest ? 0 : d.minutes ?? Training.estimateMinutes(d.exercises.map { ($0.sets, $0.rest_sec) })
            let day = WorkoutDay(id: newID(), user_id: userId, plan_id: plan.id, weekday: d.weekday, name: d.name, muscle_groups: d.muscle_groups,
                                 est_minutes: est, time: d.is_rest ? nil : d.time, is_rest: d.is_rest, sort: i)
            days.append(day)
            for (j, e) in d.exercises.enumerated() {
                var exId = e.exercise_id
                // Reuse an exercise with the same name (running segments repeat across plans).
                if exId == nil {
                    exId = data.allExercises.first { $0.name_he == e.name }?.id ?? custom.first { $0.exercise.name_he == e.name }?.exercise.id
                }
                if exId == nil {
                    var c = Exercise.custom(name: e.name, owner: userId)
                    if d.muscle_groups.contains("cardio") { c.category = "cardio"; c.movement = "cardio" }
                    custom.append(CustomExerciseRow(c, owner: userId))
                    exId = c.id
                }
                exs.append(WorkoutDayExercise(id: newID(), user_id: userId, workout_day_id: day.id, exercise_id: exId!, sets: e.sets, reps: e.reps,
                                              weight_kg: e.weight_kg, rest_sec: e.rest_sec, sort: j, notes: nil))
            }
        }
        if plan.is_active {
            let others = data.workout_plans.filter { $0.is_active && !$0.is_template }.map { p -> WorkoutPlan in var p = p; p.is_active = false; return p }
            upsert(\.workout_plans, .workout_plans, others)
        }
        upsert(\.exercises, .exercises, custom)
        upsert(\.workout_plans, .workout_plans, plan)
        upsert(\.workout_days, .workout_days, days)
        upsert(\.workout_day_exercises, .workout_day_exercises, exs)
        return plan
    }

    func setActiveWorkoutPlan(_ id: ID) {
        upsert(\.workout_plans, .workout_plans, data.workout_plans.map { p -> WorkoutPlan in var p = p; p.is_active = p.id == id && !p.is_template; return p })
    }

    func deleteWorkoutPlan(_ id: ID) {
        let dayIds = data.workout_days.filter { $0.plan_id == id }.map(\.id)
        remove(\.workout_day_exercises, .workout_day_exercises, ids: data.workout_day_exercises.filter { dayIds.contains($0.workout_day_id) }.map(\.id))
        remove(\.workout_days, .workout_days, ids: dayIds)
        remove(\.workout_plans, .workout_plans, ids: [id])
    }

    func recomputeEstimate(_ dayId: ID) {
        guard var day = data.workout_days.first(where: { $0.id == dayId }) else { return }
        day.est_minutes = day.is_rest ? 0 : Training.estimateMinutes(data.dayExercises(dayId).map { ($0.sets, $0.rest_sec) })
        upsert(\.workout_days, .workout_days, day)
    }

    /// Move a workout to another weekday. If that day is taken, the two swap.
    func moveWorkoutDay(_ dayId: ID, to weekday: Int) {
        guard var day = data.workout_days.first(where: { $0.id == dayId }) else { return }
        var rows: [WorkoutDay] = []
        if var other = data.workout_days.first(where: { $0.plan_id == day.plan_id && $0.weekday == weekday && $0.id != dayId }) {
            other.weekday = day.weekday
            rows.append(other)
        }
        day.weekday = weekday
        rows.append(day)
        upsert(\.workout_days, .workout_days, rows)
    }

    func addExercise(_ ex: Exercise, to dayId: ID) {
        if ex.isCustom, !data.exercises.contains(where: { $0.id == ex.id }) { upsert(\.exercises, .exercises, CustomExerciseRow(ex, owner: userId)) }
        let sort = (data.dayExercises(dayId).map(\.sort).max() ?? -1) + 1
        upsert(\.workout_day_exercises, .workout_day_exercises, WorkoutDayExercise(id: newID(), user_id: userId, workout_day_id: dayId, exercise_id: ex.id,
                                                                                   sets: 3, reps: "8-12", weight_kg: nil, rest_sec: 90, sort: sort, notes: nil))
        recomputeEstimate(dayId)
    }

    /// Saves a day as a reusable template, or copies a template into the active plan.
    func duplicateDay(_ dayId: ID, planId: ID, weekday: Int?, asTemplateName: String? = nil) {
        guard let day = data.workout_days.first(where: { $0.id == dayId }) else { return }
        var target = planId
        if let name = asTemplateName {
            let tpl = WorkoutPlan(id: newID(), user_id: userId, name: name, is_active: false, is_template: true, source_text: nil, created_at: Clock.nowISO())
            upsert(\.workout_plans, .workout_plans, tpl)
            target = tpl.id
        }
        var copy = day
        copy.id = newID(); copy.plan_id = target; copy.weekday = weekday
        let exs = data.dayExercises(dayId).map { e -> WorkoutDayExercise in var e = e; e.id = newID(); e.workout_day_id = copy.id; return e }
        if let wd = weekday, var clash = data.workout_days.first(where: { $0.plan_id == target && $0.weekday == wd }) {
            clash.weekday = nil
            upsert(\.workout_days, .workout_days, clash)
        }
        upsert(\.workout_days, .workout_days, copy)
        upsert(\.workout_day_exercises, .workout_day_exercises, exs)
        show(.success, asTemplateName != nil ? "נשמר כתבנית" : "התבנית הועתקה לתוכנית")
    }

    // MARK: Live workout

    @discardableResult
    func startWorkout(_ day: WorkoutDay?, name: String? = nil, forceFull: Bool = false) -> WorkoutSession {
        if let open = data.openSession { return open }
        // A busy day: today's planned workout starts as its short version, from every entry point.
        if !forceFull, name == nil, let day, !day.is_rest, day.id == data.workoutFor(Clock.today())?.id,
           let m = data.busyMinutes(Clock.today()) {
            return startFlexWorkout(flexPlan(for: day, minutes: m, place: data.defaultPlace))
        }
        let s = WorkoutSession(id: newID(), user_id: userId, workout_day_id: day?.id, name: name ?? day?.name ?? "אימון חופשי",
                               date: Clock.today(), started_at: Clock.nowISO(), ended_at: nil, status: "in_progress", notes: nil)
        upsert(\.workout_sessions, .workout_sessions, s)
        return s
    }

    @discardableResult
    func logSet(session: ID, exercise: ID, index: Int, reps: Int, weight: Double) -> [Training.NewPR] {
        var set = WorkoutSet(id: newID(), user_id: userId, session_id: session, exercise_id: exercise, set_index: index, reps: reps,
                             weight_kg: weight, completed_at: Clock.nowISO(), is_pr: false)
        let prs = Training.detectPRs(set, history: data.workout_sets)
        set.is_pr = !prs.isEmpty
        upsert(\.workout_sets, .workout_sets, set)
        if !prs.isEmpty {
            let date = Clock.today()
            upsert(\.personal_records, .personal_records, prs.map {
                PersonalRecord(id: newID(), user_id: userId, exercise_id: exercise, kind: $0.kind, value: $0.value, weight_kg: weight, reps: reps, date: date, set_id: set.id)
            })
        }
        return prs
    }

    func deleteSet(_ id: ID) {
        remove(\.personal_records, .personal_records, ids: data.personal_records.filter { $0.set_id == id }.map(\.id))
        remove(\.workout_sets, .workout_sets, ids: [id])
    }

    func finishWorkout(_ id: ID, notes: String?) {
        guard var s = data.workout_sessions.first(where: { $0.id == id }) else { return }
        s.status = "completed"; s.ended_at = Clock.nowISO(); s.notes = notes
        if let run = RunTracker.shared.finish(session: id), run.meters > 0, s.notes == nil {
            s.notes = "\(RunStore.km(run.meters)) ק״מ · קצב \(RunStore.pace(run.pace))"
        }
        upsert(\.workout_sessions, .workout_sessions, s)
        let sets = data.workout_sets.filter { $0.session_id == id }
        Task { await Health.shared.saveWorkout(s, sets: sets) }
        // The summary opens once the workout screen has gone.
        Task { @MainActor [weak self] in
            try? await Task.sleep(for: .milliseconds(700))
            self?.finishedSession = SessionRef(id: id)
        }
    }

    func abandonWorkout(_ id: ID) {
        RunTracker.shared.finish(session: id)
        guard var s = data.workout_sessions.first(where: { $0.id == id }) else { return }
        if !data.workout_sets.contains(where: { $0.session_id == id }) {
            remove(\.workout_sessions, .workout_sessions, ids: [id])
            return
        }
        s.status = "abandoned"; s.ended_at = Clock.nowISO()
        upsert(\.workout_sessions, .workout_sessions, s)
    }
}
