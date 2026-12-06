import Foundation

// Flexible workouts and busy days, wired into the app. A shortened workout is an in-memory overlay
// keyed by session id and kept on this device (UserDefaults); the plan rows in the database are never
// written. A busy day is a "busy_day" row in daily_habits (value = minutes), so it syncs like any habit.

/// The flexible plans of sessions, and the last choices, kept on this device.
enum FlexStore {
    static let sessionsKey = "fitflow.flex.sessions"   // [sessionId: Entry] as JSON
    static let placeKey = "fitflow.flex.place"
    static let minutesKey = "fitflow.flex.minutes"
    static let busyMinutesKey = "fitflow.flex.busyMinutes"
    static let busyHabit = "busy_day"

    struct Entry: Codable { var plan: FlexPlan; var saved: ISODate }

    /// Decoded once and kept in memory: the live screen asks for the rows many times a second.
    nonisolated(unsafe) private static var cache: [ID: Entry]?

    private static var entries: [ID: Entry] {
        get {
            if let cache { return cache }
            let loaded = UserDefaults.standard.data(forKey: sessionsKey).flatMap { try? JSONDecoder().decode([ID: Entry].self, from: $0) } ?? [:]
            cache = loaded
            return loaded
        }
        set {
            cache = newValue
            UserDefaults.standard.set(try? JSONEncoder().encode(newValue), forKey: sessionsKey)
        }
    }

    static func plan(for sessionId: ID) -> FlexPlan? { entries[sessionId]?.plan }
    static func isFlex(_ sessionId: ID) -> Bool { entries[sessionId] != nil }

    static func save(_ p: FlexPlan, session: ID) {
        var e = entries
        e[session] = Entry(plan: p, saved: Clock.today())
        entries = e
    }

    /// Drops entries whose session is gone or that are older than 60 days.
    static func prune(keep: Set<ID>) {
        let cutoff = Clock.addDays(Clock.today(), -60)
        let e = entries.filter { keep.contains($0.key) && $0.value.saved >= cutoff }
        if e.count != entries.count { entries = e }
    }

    /// nil = not chosen yet.
    static var lastPlace: FlexPlace? {
        get { UserDefaults.standard.string(forKey: placeKey).flatMap(FlexPlace.init(rawValue:)) }
        set { UserDefaults.standard.set(newValue?.rawValue, forKey: placeKey) }
    }
    static var lastMinutes: Int {
        get { (UserDefaults.standard.object(forKey: minutesKey) as? Int) ?? 15 }
        set { UserDefaults.standard.set(newValue, forKey: minutesKey) }
    }
    /// For the one-tap busy toggle.
    static var lastBusyMinutes: Int {
        get { (UserDefaults.standard.object(forKey: busyMinutesKey) as? Int) ?? 15 }
        set { UserDefaults.standard.set(newValue, forKey: busyMinutesKey) }
    }
}

// MARK: - Reading

extension Snapshot {
    /// Rows the live screen follows: the flexible version when this session has one.
    func plannedRows(_ s: WorkoutSession) -> [WorkoutDayExercise] {
        FlexStore.plan(for: s.id)?.workoutRows() ?? s.workout_day_id.map { dayExercises($0) } ?? []
    }

    func plannedMinutes(_ s: WorkoutSession) -> Int {
        FlexStore.plan(for: s.id)?.estMinutes ?? s.workout_day_id.flatMap { id in workout_days.first { $0.id == id }?.est_minutes } ?? 0
    }

    /// Experience rank: beginner 0, intermediate 1, advanced 2.
    var flexLevel: Int {
        if let e = profile?.experience, let l = PlanBuilder.Level(rawValue: e) { return l.rank }
        return PlanBuilder.decode(activeWorkoutPlan?.source_text)?.0.level.rank ?? 0
    }

    var defaultPlace: FlexPlace {
        FlexStore.lastPlace ?? (PlanBuilder.decode(activeWorkoutPlan?.source_text)?.0.place == .home ? .home : .gym)
    }

    /// Minutes chosen for a busy day, nil when the day is not marked busy.
    func busyMinutes(_ date: ISODate) -> Int? {
        guard let h = daily_habits.first(where: { $0.date == date && $0.habit == FlexStore.busyHabit }), h.value > 0 else { return nil }
        return Int(h.value)
    }

    /// The short version of a busy day's workout (nil when the day is not busy or is a rest day).
    func flexPreview(_ date: ISODate) -> FlexPlan? {
        guard let m = busyMinutes(date), let day = workoutFor(date), !day.is_rest else { return nil }
        return FlexBuilder.adapt(rows: dayExercises(day.id), day: day, exercise: exercise(_:), minutes: m, place: defaultPlace, level: flexLevel)
    }

    /// Today's workout rows for widgets, the watch and widget taps.
    func todayRows(_ date: ISODate) -> [WorkoutDayExercise]? {
        // A workout running today: whatever it follows (flexible or full).
        if let open = openSession, open.date == date { return plannedRows(open) }
        let day = workoutFor(date).flatMap { $0.is_rest ? nil : $0 }
        // Today's planned day already done: the version that was done (a quick workout on the side does not count).
        if let day, let done = workout_sessions.filter({ $0.date == date && $0.status == "completed" && $0.workout_day_id == day.id })
            .max(by: { $0.started_at < $1.started_at }) {
            return plannedRows(done)
        }
        if let p = flexPreview(date) { return p.workoutRows() }
        guard let day else { return nil }
        return dayExercises(day.id)
    }

    /// Minutes the training ring aims for: the short version on a busy day or after a flexible workout.
    func trainingGoal(_ date: ISODate) -> Int {
        guard let day = workoutFor(date), !day.is_rest else { return 30 }
        let flex = workout_sessions.filter { $0.date == date && $0.status != "abandoned" && $0.workout_day_id == day.id }
            .compactMap { FlexStore.plan(for: $0.id) }.last
        return max(10, flex?.estMinutes ?? busyMinutes(date) ?? day.est_minutes)
    }

    /// The rows a session follows, as input for shortening it again: superset rests and captions undone.
    func rowsToShorten(_ s: WorkoutSession) -> [WorkoutDayExercise] {
        guard let p = FlexStore.plan(for: s.id) else { return plannedRows(s) }
        return p.workoutRows().enumerated().map { i, r in
            var r = r
            let row = p.rows[i]
            if let pn = row.pair {
                // The first row of a pair rests 15 s only because its partner follows: back to the pair's rest.
                let pairRest = p.rows.filter { $0.pair == pn }.map(\.rest_sec).max() ?? r.rest_sec
                r.rest_sec = max(r.rest_sec, pairRest)
            }
            if let n = r.notes, FlexBuilder.isPairNote(n) { r.notes = nil }
            return r
        }
    }
}

// MARK: - Actions

@MainActor
extension AppStore {
    /// A day with exercises is adapted; nil, a rest day or an empty day gets a quick workout.
    func flexPlan(for day: WorkoutDay?, minutes: Int, place: FlexPlace, focus: FlexFocus = .full) -> FlexPlan {
        if let day, !day.is_rest {
            return FlexBuilder.adapt(rows: data.dayExercises(day.id), day: day, exercise: data.exercise(_:), minutes: minutes, place: place,
                                     level: data.flexLevel)
        }
        return FlexBuilder.quick(focus: focus, minutes: minutes, place: place, level: data.flexLevel)
    }

    @discardableResult
    func startFlexWorkout(_ plan: FlexPlan) -> WorkoutSession {
        if let open = data.openSession {
            if let dayId = plan.dayId, open.workout_day_id == dayId {
                // The same day is already running: cut what is left, keeping the sets already logged.
                shortenOpenWorkout(minutes: plan.minutes, place: plan.place)
            } else {
                show(.info, "יש אימון פתוח. אפשר לסיים אותו קודם.")
            }
            return open
        }
        let plan = withWeights(plan)
        // Built here rather than through startWorkout, which would route a busy day back to this function.
        let s = WorkoutSession(id: newID(), user_id: userId, workout_day_id: plan.dayId, name: plan.name, date: Clock.today(),
                               started_at: Clock.nowISO(), ended_at: nil, status: "in_progress", notes: nil)
        // Saved before the upsert, so the after-change Live Activity sync already sees the rows.
        FlexStore.save(plan, session: s.id)
        FlexStore.prune(keep: Set(data.workout_sessions.map(\.id) + [s.id]))
        upsert(\.workout_sessions, .workout_sessions, s)
        FlexStore.lastPlace = plan.place
        FlexStore.lastMinutes = plan.minutes
        return s
    }

    /// The open session's remaining work cut to fit `minutes` (nil when nothing is open).
    func shortenPlan(minutes: Int, place: FlexPlace) -> FlexPlan? {
        guard let open = data.openSession else { return nil }
        var logged: [ID: Int] = [:]
        for st in data.workout_sets where st.session_id == open.id { logged[st.exercise_id, default: 0] += 1 }
        let day = open.workout_day_id.flatMap { id in data.workout_days.first { $0.id == id } }
        var p = FlexBuilder.shorten(rows: data.rowsToShorten(open), logged: logged, day: day, name: open.name, exercise: data.exercise(_:),
                                    minutes: minutes, place: place, level: data.flexLevel)
        p.shortenedSessionId = open.id
        return p
    }

    func shortenOpenWorkout(minutes: Int, place: FlexPlace) {
        guard let open = data.openSession, var p = shortenPlan(minutes: minutes, place: place), !p.rows.isEmpty else { return }
        // The plan's minutes cover what is left; the session's length counts the time already trained too.
        let elapsed = Clock.parseISO(open.started_at).map { max(0, Int((Date().timeIntervalSince($0) / 60).rounded(.up))) } ?? 0
        p.estMinutes += elapsed
        p = withWeights(p)
        FlexStore.save(p, session: open.id)
        FlexStore.lastPlace = place
        data = data
        LiveActivityBridge.sync(data)
        WidgetBridge.update(data)
        Haptics.success()
        show(.success, "האימון קוצר ל-\(minutes) דק׳")
    }

    /// Swapped exercises start from the weight last logged for them, else the builder's rough conversion.
    private func withWeights(_ plan: FlexPlan) -> FlexPlan {
        var p = plan
        for i in p.rows.indices where p.rows[i].change == .swapped {
            let id = p.rows[i].exercise_id
            if let last = data.workout_sets.filter({ $0.exercise_id == id && $0.weight_kg > 0 }).max(by: { $0.completed_at < $1.completed_at }) {
                p.rows[i].weight_kg = last.weight_kg
            }
        }
        return p
    }

    func setBusyDay(_ date: ISODate, minutes: Int, quiet: Bool = false) {
        setHabit(FlexStore.busyHabit, value: Double(minutes), date: date)
        FlexStore.lastBusyMinutes = minutes
        guard !quiet else { return }
        Haptics.tap()
        show(.success, "יום עמוס הופעל: אימון של \(minutes) דק׳", actionLabel: "ביטול") { [weak self] in self?.clearBusyDay(date, quiet: true) }
    }

    func clearBusyDay(_ date: ISODate, quiet: Bool = false) {
        let rows = data.daily_habits.filter { $0.date == date && $0.habit == FlexStore.busyHabit }
        guard !rows.isEmpty else { return }
        let previous = data.busyMinutes(date) ?? FlexStore.lastBusyMinutes
        remove(\.daily_habits, .daily_habits, ids: rows.map(\.id))
        guard !quiet else { return }
        Haptics.tap()
        show(.info, "יום עמוס בוטל. האימון המלא חזר", actionLabel: "ביטול") { [weak self] in self?.setBusyDay(date, minutes: previous, quiet: true) }
    }

    /// One tap: on with the last minutes used, or off.
    func toggleBusyDay(_ date: ISODate) {
        if data.busyMinutes(date) != nil { clearBusyDay(date) } else { setBusyDay(date, minutes: FlexStore.lastBusyMinutes) }
    }

    /// The next date (today included) that falls on a weekday.
    static func nextDate(forWeekday wd: Int, from today: ISODate = Clock.today()) -> ISODate {
        Clock.addDays(today, (wd - Clock.weekday(today) + 7) % 7)
    }
}

/// Small copy helpers shared by the flexible-workout screens.
enum FlexText {
    /// "תרגיל אחד" / "3 תרגילים".
    static func exercises(_ n: Int) -> String { n == 1 ? "תרגיל אחד" : "\(n) תרגילים" }
}
