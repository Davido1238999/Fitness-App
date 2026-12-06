import SwiftUI

/// Meal reminders: the time of each meal in the active menu, which meals remind you,
/// how early, and a second "did you eat?" if the meal was not marked.
struct MealRemindersView: View {
    @Environment(AppStore.self) private var app

    private var meals: [Meal] {
        guard let plan = app.data.activeNutritionPlan else { return [] }
        return app.data.meals.filter { $0.plan_id == plan.id }.sorted { $0.time < $1.time }
    }

    var body: some View {
        if let p = app.profile {
            let prefs = p.reminder_prefs
            Form {
                Section {
                    Toggle("תזכורות לארוחות", isOn: Binding(get: { prefs.isOn("meal") }, set: { v in app.updateProfile { $0.reminder_prefs.enabled["meal"] = v } }))
                } footer: {
                    Text("ההתראה מגיעה גם כשהאפליקציה סגורה. לחיצה ארוכה עליה מציגה \"אכלתי\", \"הזכר לי בעוד 15 דקות\" ו\"דילגתי\".")
                }
                if prefs.isOn("meal") {
                    Section {
                        if meals.isEmpty {
                            Text("אין תפריט פעיל. צרו תפריט בלשונית תזונה ואז קבעו כאן את השעות.").foregroundStyle(Theme.fg2)
                        }
                        ForEach(meals) { meal in
                            HStack(spacing: 12) {
                                Toggle(isOn: Binding(get: { prefs.mealOn(meal.id) }, set: { v in app.updateProfile { $0.reminder_prefs.enabled["meal:\(meal.id)"] = v } })) {
                                    VStack(alignment: .leading, spacing: 2) {
                                        Text(meal.name)
                                        if !meal.days.isEmpty && meal.days.count < 7 {
                                            Text(meal.days.sorted().map { Clock.weekdaysHe[$0] }.joined(separator: ", "))
                                                .font(.system(size: 12)).foregroundStyle(Theme.fg3)
                                        }
                                    }
                                }
                                DatePicker("", selection: Binding(get: { Clock.at(Clock.today(), meal.time) },
                                                                  set: { d in var m = meal; m.time = Clock.hhmm(from: d); app.upsert(\.meals, .meals, m) }),
                                           displayedComponents: .hourAndMinute)
                                    .labelsHidden().fixedSize()
                            }
                        }
                    } header: { Text("השעות שלך") } footer: {
                        Text("שינוי שעה כאן משנה את שעת הארוחה בתפריט, וההתראות מתעדכנות מיד.")
                    }
                    Section("מתי להזכיר") {
                        Picker("תזכורת", selection: Binding(get: { prefs.meal_lead_min }, set: { v in app.updateProfile { $0.reminder_prefs.meal_lead_min = v } })) {
                            Text("בשעת הארוחה").tag(0)
                            ForEach([10, 15, 30, 45, 60], id: \.self) { Text("\($0) דקות לפני").tag($0) }
                        }
                        Picker("אם לא סימנתי", selection: Binding(get: { prefs.meal_followup_min }, set: { v in app.updateProfile { $0.reminder_prefs.meal_followup_min = v } })) {
                            Text("בלי תזכורת חוזרת").tag(0)
                            ForEach([15, 30, 60, 90], id: \.self) { Text("לשאול שוב אחרי \($0) דקות").tag($0) }
                        }
                    }
                    if let dinner = meals.last {
                        Section {
                            Text(example(dinner, prefs)).font(.system(size: 14)).foregroundStyle(Theme.fg2)
                        } header: { Text("לדוגמה") }
                    }
                }
            }
            .navigationTitle("תזכורות ארוחות")
            .task { _ = await Notifications.requestPermission() }
        }
    }

    private func example(_ meal: Meal, _ prefs: ReminderPrefs) -> String {
        let t = Clock.minutes(meal.time)
        var s = prefs.meal_lead_min > 0
            ? "ב-\(Clock.hhmm(t - prefs.meal_lead_min)) תקבל: \"\(meal.name) בעוד \(prefs.meal_lead_min) דקות\"."
            : "ב-\(meal.time) תקבל: \"זמן ל\(meal.name)\"."
        if prefs.meal_followup_min > 0 {
            s += " אם לא תסמן, ב-\(Clock.hhmm(t + prefs.meal_followup_min)) תגיע שאלה: \"אכלת \(meal.name)?\"."
        }
        return s
    }
}

#if DEBUG
/// -mealRemindersPreview: the screen once the data has loaded.
struct RemindersPreview: View {
    @Environment(AppStore.self) private var app
    var body: some View {
        if app.phase == .ready { NavigationStack { MealRemindersView() } } else { ProgressView() }
    }
}
#endif

#if DEBUG
/// -livePreview [-liveEmpty] [-flexLive <minutes>]: the live workout screen, presented as in the app.
struct LivePreview: View {
    @Environment(AppStore.self) private var app
    @State private var show = false
    var body: some View {
        VStack(spacing: 16) {
            Text(app.data.openSession == nil ? "אין אימון פתוח" : "יש אימון פתוח").foregroundStyle(Theme.fg2)
            Button("התחלת אימון לבדיקה") { start() }.buttonStyle(.primary).padding(.horizontal, 40)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(ScreenBackground())
        .fullScreenCover(isPresented: $show) { LiveWorkoutView() }
        .sheet(item: Binding(get: { app.finishedSession }, set: { app.finishedSession = $0 })) { WorkoutSummaryView(sessionId: $0.id) }
        .task {
            // Wait for the launch reload to finish so it does not replace the session made here.
            try? await Task.sleep(for: .seconds(3))
            start()
        }
    }

    private func start() {
        if let open = app.data.openSession { app.abandonWorkout(open.id) }
        let args = ProcessInfo.processInfo.arguments
        if let i = args.firstIndex(of: "-flexLive"), i + 1 < args.count, let m = Int(args[i + 1]) {
            // A flexible version of today's workout (or the first plan day) at home.
            let d = app.data.workoutFor(Clock.today()).flatMap { $0.is_rest ? nil : $0 }
                ?? app.data.workout_days.first { !$0.is_rest && !app.data.dayExercises($0.id).isEmpty && app.data.activeWorkoutPlan?.id == $0.plan_id }
            app.startFlexWorkout(app.flexPlan(for: d, minutes: m, place: .home))
            show = true
            return
        }
        var day: WorkoutDay? = nil
        if ProcessInfo.processInfo.arguments.contains("-liveRun") {
            // A running interval day from the plan builder (saved as a template, so the active plan is untouched).
            let o = PlanBuilder.Options(kind: .running, level: .intermediate, days: 4)
            let plan = app.createWorkoutPlan(name: "בדיקת ריצה", drafts: PlanBuilder.build(o), template: true)
            day = app.data.workout_days.first { $0.plan_id == plan.id && $0.name == "אינטרוולים" }
        }
        if ProcessInfo.processInfo.arguments.contains("-liveFreeRun") {
            let s = app.startWorkout(nil, name: "ריצה חופשית")
            RunTracker.shared.start(session: s.id)
            show = true
            return
        }
        let s = app.startWorkout(day)
        if day != nil { show = true; return }
        if !ProcessInfo.processInfo.arguments.contains("-liveEmpty"), let ex = Library.shared.exercises.first {
            app.logSet(session: s.id, exercise: ex.id, index: 0, reps: 10, weight: 40)
            app.logSet(session: s.id, exercise: ex.id, index: 1, reps: 8, weight: 42.5)
        }
        show = true
    }
}
#endif
