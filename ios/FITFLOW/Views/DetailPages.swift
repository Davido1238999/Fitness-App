import Charts
import SwiftUI

// Pages behind the home screen cards: every card opens a page with the full picture.

/// A card header that says "there is more here".
struct MoreHeader: View {
    var icon: String
    var title: String
    var color: Color = Theme.fg3
    var trailing: String? = nil
    var body: some View {
        HStack(spacing: 8) {
            Image(systemName: icon).foregroundStyle(color)
            Text(title).font(.system(size: 16, weight: .semibold))
            Spacer()
            if let trailing { Text(trailing).monospacedDigit().foregroundStyle(Theme.fg2) }
            Image(systemName: "chevron.left").font(.system(size: 13, weight: .semibold)).foregroundStyle(Theme.fg3)
        }
        .contentShape(Rectangle())
    }
}

private func lastDays(_ n: Int, to end: ISODate = Clock.today()) -> [ISODate] { (0..<n).map { Clock.addDays(end, -(n - 1) + $0) } }

// MARK: - Rings

struct RingsDetailView: View {
    @Environment(AppStore.self) private var app
    var date: ISODate

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                DailyRings(date: date)
                Card {
                    SectionTitle("השבוע")
                    HStack(spacing: 6) {
                        ForEach(lastDays(7, to: date), id: \.self) { d in
                            VStack(spacing: 6) {
                                MiniRings(values: values(d)).frame(width: 40, height: 40)
                                Text(Clock.weekdaysShort[Clock.weekday(d)]).font(.system(size: 12)).foregroundStyle(d == date ? Theme.lime : Theme.fg2)
                            }
                            .frame(maxWidth: .infinity)
                        }
                    }
                    let closed = lastDays(7, to: date).filter { values($0).allSatisfy { $0 >= 1 } }.count
                    Text("סגרת את כל הטבעות ב-\(closed) מתוך 7 הימים האחרונים.").font(.system(size: 13)).foregroundStyle(Theme.fg2)
                }
                Card {
                    SectionTitle("מה כל טבעת אומרת")
                    NavigationLink { NutritionDayView(date: date) } label: { explain("fork.knife", Theme.lime, "תזונה", "קלוריות שאכלת מול היעד היומי.") }
                    NavigationLink { TrainingLogView() } label: { explain("figure.run", Theme.fat, "אימון", "דקות אימון מול האורך המתוכנן (30 דקות ביום בלי תוכנית). יום מנוחה נחשב סגור.") }
                    NavigationLink { WaterDetailView(date: date) } label: { explain("drop.fill", Theme.water, "מים", "כמה שתית מול יעד המים.") }
                }
            }
            .padding(16)
        }
        .background(ScreenBackground())
        .navigationTitle("הטבעות של היום")
    }

    private func explain(_ icon: String, _ color: Color, _ title: String, _ text: String) -> some View {
        HStack(alignment: .top, spacing: 10) {
            Image(systemName: icon).foregroundStyle(color).frame(width: 22)
            VStack(alignment: .leading, spacing: 2) {
                Text(title).font(.system(size: 15, weight: .semibold))
                Text(text).font(.system(size: 13)).foregroundStyle(Theme.fg2).multilineTextAlignment(.leading)
            }
            Spacer()
            Image(systemName: "chevron.left").foregroundStyle(Theme.fg3)
        }
        .contentShape(Rectangle())
        .buttonStyle(.plain)
    }

    private func values(_ d: ISODate) -> [Double] {
        let p = app.profile
        let food = app.data.consumed(d).calories / Double(p?.calorie_target ?? 2000)
        let water = Double(app.data.water(d)) / Double(p?.water_goal_ml ?? 2500)
        let day = app.data.workoutFor(d)
        let mins = app.data.workout_sessions.filter { $0.date == d && $0.status != "abandoned" }.reduce(0.0) { sum, s in
            guard let a = Clock.parseISO(s.started_at) else { return sum }
            return sum + max(0, (s.ended_at.flatMap(Clock.parseISO) ?? Date()).timeIntervalSince(a) / 60)
        }
        let move = day?.is_rest == true && mins == 0 ? 1 : mins / Double(app.data.trainingGoal(d))
        return [food, move, water]
    }
}

private struct MiniRings: View {
    var values: [Double]
    var body: some View {
        let colors = [Theme.lime, Theme.fat, Theme.water]
        ZStack {
            ForEach(0..<3, id: \.self) { i in
                let inset = CGFloat(i) * 6
                Circle().stroke(colors[i].opacity(0.2), lineWidth: 4).padding(inset + 2)
                Circle().trim(from: 0, to: min(values[i], 1)).stroke(colors[i], style: StrokeStyle(lineWidth: 4, lineCap: .round))
                    .rotationEffect(.degrees(-90)).padding(inset + 2)
            }
        }
        .environment(\.layoutDirection, .leftToRight)
    }
}

// MARK: - Nutrition for a day

struct NutritionDayView: View {
    @Environment(AppStore.self) private var app
    var date: ISODate
    @State private var showAdd = false

    var body: some View {
        let logs = app.data.nutrition_logs.filter { $0.date == date && $0.status == "eaten" }.sorted { $0.logged_at < $1.logged_at }
        let c = app.data.consumed(date)
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                NutritionSummary(date: date)
                Card {
                    SectionTitle("חלוקה לפי מקור")
                    let kcalP = c.protein_g * 4, kcalC = c.carbs_g * 4, kcalF = c.fat_g * 9
                    let total = max(1, kcalP + kcalC + kcalF)
                    Chart {
                        SectorMark(angle: .value("חלבון", kcalP), innerRadius: .ratio(0.62), angularInset: 2).foregroundStyle(Theme.protein)
                        SectorMark(angle: .value("פחמימה", kcalC), innerRadius: .ratio(0.62), angularInset: 2).foregroundStyle(Theme.carbs)
                        SectorMark(angle: .value("שומן", kcalF), innerRadius: .ratio(0.62), angularInset: 2).foregroundStyle(Theme.fat)
                    }
                    .frame(height: 160)
                    .chartReveal()
                    HStack {
                        pct("חלבון", kcalP / total, Theme.protein)
                        pct("פחמימה", kcalC / total, Theme.carbs)
                        pct("שומן", kcalF / total, Theme.fat)
                    }
                }
                Card {
                    SectionTitle("מה אכלת")
                    if logs.isEmpty {
                        Text("עוד לא נרשם אוכל ביום הזה.").font(.system(size: 14)).foregroundStyle(Theme.fg2)
                    }
                    ForEach(logs) { log in
                        VStack(alignment: .leading, spacing: 4) {
                            HStack {
                                Text(log.meal_id.flatMap { id in app.data.meals.first { $0.id == id }?.name } ?? log.items.first?.name ?? "נוסף ידנית")
                                    .font(.system(size: 15, weight: .semibold))
                                Spacer()
                                Text(Clock.parseISO(log.logged_at).map { $0.formatted(date: .omitted, time: .shortened) } ?? "").font(.system(size: 13)).foregroundStyle(Theme.fg3)
                            }
                            if log.meal_id == nil && log.items.count == 1 {
                                Text("\(Int(log.items[0].macros.calories)) קלוריות").font(.system(size: 13).monospacedDigit()).foregroundStyle(Theme.fg3)
                            } else { ForEach(Array(log.items.enumerated()), id: \.offset) { _, it in
                                HStack {
                                    Text(it.name).font(.system(size: 14)).foregroundStyle(Theme.fg2)
                                    Spacer()
                                    Text("\(Int(it.macros.calories)) קלוריות").font(.system(size: 13).monospacedDigit()).foregroundStyle(Theme.fg3)
                                }
                            } }
                        }
                        .padding(.vertical, 4)
                    }
                    Button { showAdd = true } label: { Label("הוספת מזון", systemImage: "plus") }.buttonStyle(.secondary)
                }
                Card {
                    SectionTitle("קלוריות, 7 ימים")
                    let target = app.profile?.calorie_target
                    Chart {
                        ForEach(lastDays(7, to: date), id: \.self) { d in
                            BarMark(x: .value("יום", Clock.weekdaysShort[Clock.weekday(d)]), y: .value("קלוריות", app.data.consumed(d).calories))
                                .foregroundStyle(d == date ? Theme.lime : Theme.lime.opacity(0.45)).cornerRadius(5)
                        }
                        if let target { RuleMark(y: .value("יעד", target)).foregroundStyle(Theme.fg3).lineStyle(StrokeStyle(dash: [4])) }
                    }
                    .frame(height: 150)
                    .chartReveal(bars: true)
                }
            }
            .padding(16)
        }
        .background(ScreenBackground())
        .navigationTitle(date == Clock.today() ? "תזונה היום" : "תזונה · \(Clock.shortHe(date))")
        .sheet(isPresented: $showAdd) { FoodPickerSheet(title: "מה אכלת?") { app.logExtraFood($0, date: date) } }
    }

    private func pct(_ name: String, _ v: Double, _ color: Color) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text("\(Int((v * 100).rounded()))%").font(.system(size: 18, weight: .bold).monospacedDigit()).foregroundStyle(color)
            Text(name).font(.system(size: 12)).foregroundStyle(Theme.fg2)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

// MARK: - Water

struct WaterDetailView: View {
    @Environment(AppStore.self) private var app
    var date: ISODate
    @State private var goalEdit = false
    @State private var goal = 2500

    var body: some View {
        let entries = app.data.water_logs.filter { $0.date == date }.sorted { $0.logged_at > $1.logged_at }
        let g = app.profile?.water_goal_ml ?? 2500
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                WaterCard(date: date, linked: false)
                Card {
                    SectionTitle("היום")
                    if entries.isEmpty { Text("עוד לא נרשמו מים.").font(.system(size: 14)).foregroundStyle(Theme.fg2) }
                    ForEach(entries) { e in
                        HStack {
                            Image(systemName: "drop.fill").foregroundStyle(Theme.water)
                            Text("\(e.amount_ml) מ״ל").monospacedDigit()
                            Spacer()
                            Text(Clock.parseISO(e.logged_at).map { $0.formatted(date: .omitted, time: .shortened) } ?? "").foregroundStyle(Theme.fg3)
                            Button { app.remove(\.water_logs, .water_logs, ids: [e.id]) } label: {
                                Image(systemName: "xmark").font(.system(size: 12, weight: .semibold)).foregroundStyle(Theme.fg3)
                                    .frame(width: 30, height: 30).background(Theme.s3, in: Circle())
                            }
                            .buttonStyle(.plain).accessibilityLabel("מחיקה")
                        }
                        .font(.system(size: 15))
                    }
                }
                Card {
                    SectionTitle("14 ימים")
                    Chart {
                        ForEach(lastDays(14, to: date), id: \.self) { d in
                            BarMark(x: .value("יום", Clock.date(d), unit: .day), y: .value("מ״ל", app.data.water(d)))
                                .foregroundStyle(app.data.water(d) >= g ? Theme.water : Theme.water.opacity(0.45)).cornerRadius(5)
                        }
                        RuleMark(y: .value("יעד", g)).foregroundStyle(Theme.fg3).lineStyle(StrokeStyle(dash: [4]))
                    }
                    .frame(height: 150)
                    .chartReveal(bars: true)
                    let days = lastDays(14, to: date)
                    Text("עמדת ביעד ב-\(days.filter { app.data.water($0) >= g }.count) מתוך 14 ימים · ממוצע \(days.map { app.data.water($0) }.reduce(0, +) / 14) מ״ל")
                        .font(.system(size: 13)).foregroundStyle(Theme.fg2)
                }
                Button { goal = g; goalEdit = true } label: { Label("שינוי יעד המים (\(g) מ״ל)", systemImage: "target") }.buttonStyle(.secondary)
            }
            .padding(16)
        }
        .background(ScreenBackground())
        .navigationTitle("מים")
        .sheet(isPresented: $goalEdit) {
            NavigationStack {
                Form { Stepper("\(goal) מ״ל ביום", value: $goal, in: 1000...5000, step: 250) }
                    .navigationTitle("יעד מים").navigationBarTitleDisplayMode(.inline)
                    .toolbar { ToolbarItem(placement: .confirmationAction) { Button("שמירה") { app.updateProfile { $0.water_goal_ml = goal }; goalEdit = false } } }
            }
            .presentationDetents([.height(220)])
        }
    }
}

// MARK: - Habits

struct HabitDetailView: View {
    @Environment(AppStore.self) private var app
    var key: String
    var name: String
    var icon: String
    var date: ISODate
    @State private var value = ""
    @FocusState private var focused: Bool

    var body: some View {
        let target = app.profile?.habit_targets[key]
        let days = lastDays(30, to: date)
        let vals = days.compactMap { app.habit(key, date: $0) }
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                Card {
                    HStack {
                        Image(systemName: icon).foregroundStyle(Theme.lime)
                        Text(date == Clock.today() ? "היום" : Clock.shortHe(date)).font(.system(size: 16, weight: .semibold))
                        Spacer()
                        if let target { Text("יעד \(target.clean)").foregroundStyle(Theme.fg3) }
                    }
                    HStack {
                        TextField("ערך", text: $value).keyboardType(.decimalPad).focused($focused)
                            .font(.system(size: 28, weight: .bold).monospacedDigit())
                        Button("שמירה") {
                            if let v = Double(value.replacingOccurrences(of: ",", with: ".")) { app.setHabit(key, value: v, date: date); Haptics.success() }
                            focused = false
                        }
                        .buttonStyle(.primary).frame(width: 110)
                    }
                    if let t = target, let v = app.habit(key, date: date) { ProgressBar(value: v, target: t, color: Theme.lime) }
                }
                Card {
                    SectionTitle("30 ימים")
                    Chart {
                        ForEach(days, id: \.self) { d in
                            if let v = app.habit(key, date: d) {
                                BarMark(x: .value("יום", Clock.date(d), unit: .day), y: .value(name, v))
                                    .foregroundStyle(target.map { v >= $0 ? Theme.lime : Theme.lime.opacity(0.45) } ?? Theme.lime).cornerRadius(4)
                            }
                        }
                        if let target { RuleMark(y: .value("יעד", target)).foregroundStyle(Theme.fg3).lineStyle(StrokeStyle(dash: [4])) }
                    }
                    .frame(height: 170)
                    .chartReveal(bars: true)
                    if vals.isEmpty {
                        Text("אין עדיין נתונים. אפשר לרשום ידנית, וצעדים ושינה מגיעים גם מ-Apple Health.").font(.system(size: 13)).foregroundStyle(Theme.fg2)
                    } else {
                        let avg = vals.reduce(0, +) / Double(vals.count)
                        let hits = target.map { t in vals.filter { $0 >= t }.count }
                        Text("ממוצע \(avg.round1.clean)" + (hits.map { " · ביעד ב-\($0) מתוך \(vals.count) ימים" } ?? ""))
                            .font(.system(size: 13)).foregroundStyle(Theme.fg2)
                    }
                }
            }
            .padding(16)
        }
        .background(ScreenBackground())
        .navigationTitle(name)
        .onAppear { value = app.habit(key, date: date).map { $0.clean } ?? "" }
    }
}

// MARK: - Training history

struct TrainingLogView: View {
    @Environment(AppStore.self) private var app
    @State private var summary: SessionRef?

    var body: some View {
        let sessions = app.data.workout_sessions.filter { $0.status == "completed" }.sorted { $0.started_at > $1.started_at }
        ScrollView {
            VStack(alignment: .leading, spacing: 12) {
                if sessions.isEmpty {
                    Card { EmptyState(icon: "figure.run", title: "עוד אין אימונים", text: "אחרי האימון הראשון הוא יופיע כאן עם הסיכום שלו.") }
                }
                ForEach(sessions) { s in
                    Button { summary = SessionRef(id: s.id) } label: {
                        Card {
                            HStack {
                                VStack(alignment: .leading, spacing: 3) {
                                    Text(s.name).font(.system(size: 16, weight: .semibold))
                                    Text(Clock.shortHe(s.date) + (s.notes.map { " · \($0)" } ?? "")).font(.system(size: 13)).foregroundStyle(Theme.fg2).lineLimit(1)
                                }
                                Spacer()
                                Text("\(app.data.workout_sets.filter { $0.session_id == s.id }.count) סטים").font(.system(size: 13)).foregroundStyle(Theme.fg3)
                                Image(systemName: "chevron.left").foregroundStyle(Theme.fg3)
                            }
                        }
                    }
                    .buttonStyle(.plain)
                }
            }
            .padding(16)
        }
        .background(ScreenBackground())
        .navigationTitle("היסטוריית אימונים")
        .sheet(item: $summary) { WorkoutSummaryView(sessionId: $0.id) }
    }
}

// MARK: - A planned workout

struct WorkoutDayPage: View {
    @Environment(AppStore.self) private var app
    var day: WorkoutDay
    var onStart: () -> Void
    @State private var detail: Exercise?
    @State private var showFlex = false

    var body: some View {
        let rows = app.data.dayExercises(day.id)
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                TodayHero(day: day, eyebrow: [day.weekday.map { Clock.weekdaysHe[$0] }, day.time].compactMap { $0 }.joined(separator: " · ")) {
                    Button { onStart() } label: { Label(app.data.openSession == nil ? "התחלת האימון" : "חזרה לאימון", systemImage: "play.fill") }.buttonStyle(.primary)
                    if !day.is_rest && app.data.openSession == nil {
                        Button { showFlex = true } label: { Label("אימון גמיש", systemImage: "timer").frame(maxWidth: .infinity) }.buttonStyle(.secondary)
                    }
                }
                Card {
                    SectionTitle("תרגילים")
                    ForEach(rows) { r in
                        Button { detail = app.data.exercise(r.exercise_id) } label: {
                            HStack {
                                VStack(alignment: .leading, spacing: 2) {
                                    Text(app.data.exercise(r.exercise_id)?.name_he ?? "").font(.system(size: 15, weight: .semibold))
                                    Text(Segment.applies(r.reps) ? (r.sets > 1 ? "\(r.sets) × \(r.reps)" : r.reps)
                                         : "\(r.sets) × \(r.reps)" + (r.weight_kg.map { " · \($0.clean) ק״ג" } ?? "") + " · מנוחה \(r.rest_sec) שנ׳")
                                        .font(.system(size: 13)).foregroundStyle(Theme.fg2)
                                }
                                Spacer()
                                Image(systemName: "info.circle").foregroundStyle(Theme.fg3)
                            }
                            .contentShape(Rectangle())
                        }
                        .buttonStyle(.plain)
                    }
                }
            }
            .padding(16)
        }
        .background(ScreenBackground())
        .navigationTitle(day.name)
        .sheet(item: $detail) { ExerciseDetailView(exercise: $0) }
        .sheet(isPresented: $showFlex) { FlexWorkoutSheet(mode: .day(day), onStarted: onStart) }
    }
}

#if DEBUG
/// -pagePreview rings|nutrition|water|habit|history|dayeditor|workouts|library|library-filtered|library-empty|picker|picker-multi|exercise:<id>|day: opens one detail page (screenshots).
/// Flexible workout: flex (today's day or the first plan day, 15 min, home) | flex:<min>:<place> | flex-quick |
/// flex-cardio (a running interval day, 15 min, home) | busy (the busy-day card, after marking today busy).
struct DebugPage: View {
    @Environment(AppStore.self) private var app
    var name: String
    var body: some View {
        if name.hasPrefix("flex") {
            // The flexible-workout sheet brings its own navigation stack.
            flexPage.background(ScreenBackground())
        } else {
            pages
        }
    }

    @ViewBuilder private var flexPage: some View {
        switch name {
        case "flex":
            if let d = testDay { FlexWorkoutSheet(mode: .day(d), initialMinutes: 15, initialPlace: .home) } else { ProgressView() }
        case "flex-quick": FlexWorkoutSheet(mode: .quick, initialMinutes: 20, initialPlace: .bodyweight)
        case "flex-cardio": FlexCardioPreview()
        default:
            // flex:<minutes>:<place>, e.g. flex:10:bodyweight or flex:45:gym.
            let parts = name.split(separator: ":").map(String.init)
            if let d = testDay {
                FlexWorkoutSheet(mode: .day(d), initialMinutes: parts.count > 1 ? Int(parts[1]) : nil,
                                 initialPlace: parts.count > 2 ? FlexPlace(rawValue: parts[2]) : nil)
            } else { ProgressView() }
        }
    }

    private var pages: some View {
        NavigationStack {
            switch name {
            case "rings": RingsDetailView(date: Clock.today())
            case "nutrition": NutritionDayView(date: Clock.today())
            case "water": WaterDetailView(date: Clock.today())
            case "habit": HabitDetailView(key: "steps", name: "צעדים", icon: "figure.walk", date: Clock.today())
            case "history": TrainingLogView()
            case "habits": HabitsView()
            case "supps": SupplementsView()
            case "suppadd": SupplementPresets { _ in }
            case "focus": FocusPicker()
            case "weekly": WeeklyReviewView()
            case "weekly-prev": WeeklyReviewView(week: WeekRange.latestFinished().previous)
            case "weekly-empty": WeeklyReviewView(week: WeekRange(start: Clock.addDays(WeekRange.latestFinished().start, -70)), enforceLowerBound: false)
            case "workouts": WorkoutsView(openLive: {})
            case "busy":
                if let d = testDay {
                    ScrollView { BusyDayCard(day: d).padding(16) }
                        .background(ScreenBackground())
                        .onAppear { app.setBusyDay(Clock.today(), minutes: 15, quiet: true) }
                } else { ProgressView() }
            case let n where n.hasPrefix("exercise:"):
                // exercise:<id> opens that exercise's page with its animation.
                if let ex = app.data.exercise(String(n.dropFirst("exercise:".count))) { ExerciseDetailView(exercise: ex) } else { ProgressView() }
            case "library": ExerciseLibraryView()
            case "library-filtered": ExerciseLibraryView(filter: ExerciseFilter(category: "legs", bucket: .dumbbells, difficulty: "beginner"))
            case "library-empty": ExerciseLibraryView(filter: ExerciseFilter(category: "cardio", bucket: .barbell, difficulty: "advanced"))
            case "picker": Color.clear.sheet(isPresented: .constant(true)) { ExercisePickerSheet { _ in } }
            case "picker-multi": Color.clear.sheet(isPresented: .constant(true)) { ExercisePickerSheet(allowsMultiple: true) { _ in } }
            case "dayeditor":
                // The first planned workout with exercises; add -dayEditorSheet to open its first exercise.
                if let d = app.data.workout_days.first(where: { !$0.is_rest && !app.data.dayExercises($0.id).isEmpty && app.data.activeWorkoutPlan?.id == $0.plan_id }) {
                    DayEditorView(day: d)
                } else { ProgressView() }
            case "timeline":
                ScrollView { VStack(spacing: 12) {
                    ForEach(Schedule.timeline(app.data, date: Clock.today())) { it in
                        TimelineRow(item: it, isNext: false, date: Clock.today(), onTime: {}, onOpen: {}, onStart: {})
                    }
                }.padding(16) }.background(ScreenBackground())
            default:
                if let d = app.data.workoutFor(Clock.today()) { WorkoutDayPage(day: d) {} } else { ProgressView() }
            }
        }
    }

    /// Today's workout, or else the first active-plan day with exercises (the "dayeditor" rule).
    private var testDay: WorkoutDay? {
        if let d = app.data.workoutFor(Clock.today()), !d.is_rest, !app.data.dayExercises(d.id).isEmpty { return d }
        return app.data.workout_days.first { !$0.is_rest && !app.data.dayExercises($0.id).isEmpty && app.data.activeWorkoutPlan?.id == $0.plan_id }
    }
}

/// -pagePreview flex-cardio: a running interval day (saved as a template, so the active plan is untouched), 15 min at home.
private struct FlexCardioPreview: View {
    @Environment(AppStore.self) private var app
    @State private var day: WorkoutDay?
    var body: some View {
        Group {
            if let day { FlexWorkoutSheet(mode: .day(day), initialMinutes: 15, initialPlace: .home) } else { ProgressView() }
        }
        .task {
            try? await Task.sleep(for: .seconds(2))
            let plan = app.createWorkoutPlan(name: "בדיקת אירובי", drafts: PlanBuilder.build(.init(kind: .running, level: .intermediate, days: 4)),
                                             template: true)
            day = app.data.workout_days.first { $0.plan_id == plan.id && $0.name == "אינטרוולים" }
        }
    }
}
#endif
