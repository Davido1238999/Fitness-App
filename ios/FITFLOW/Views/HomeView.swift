import SwiftUI

struct HomeView: View {
    @Environment(AppStore.self) private var app
    var openLive: () -> Void
    var openCoach: () -> Void = {}
    @State private var date = Clock.today()
    @State private var showProfile = false
    @State private var timeEdit: TimelineItem?
    @State private var mealDetail: Meal?
    @State private var showExtra = false
    @State private var workoutDetail: ID?
    @State private var flexSheet: FlexSheetRef?
    @AppStorage(WeeklyReview.seenKey) private var weeklySeen = ""

    var body: some View {
        let items = Schedule.timeline(app.data, date: date)
        let next = date == Clock.today() ? Schedule.next(items) : nil
        let resched: (proposals: [Schedule.Proposal], note: String?) = date == Clock.today() ? Schedule.proposeReschedule(items) : (proposals: [], note: nil)
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    header
                    if let open = app.data.openSession {
                        Button(action: openLive) {
                            HStack(spacing: 12) {
                                Image(systemName: "bolt.fill").frame(width: 36, height: 36).background(.white.opacity(0.18), in: Circle())
                                VStack(alignment: .leading, spacing: 1) {
                                    Text("אימון פעיל").font(.system(size: 12)).opacity(0.8)
                                    Text(open.name).font(.system(size: 16, weight: .semibold))
                                }
                                Spacer()
                                Text("המשך").font(.system(size: 14, weight: .bold)).padding(.horizontal, 14).padding(.vertical, 8)
                                    .background(.white, in: Capsule()).foregroundStyle(Theme.accentDeep)
                            }
                            .padding(12).foregroundStyle(.white)
                            .background(LinearGradient(colors: [Theme.lime, Theme.accentDeep], startPoint: .leading, endPoint: .trailing), in: Capsule())
                        }
                        .buttonStyle(.plain)
                    } else if date == Clock.today(), let d = app.data.workoutFor(date), !d.is_rest {
                        if app.data.busyMinutes(date) != nil {
                            // A busy day: the short version, calmly (and its done state once it is done).
                            BusyDayCard(day: d, openLive: openLive)
                        } else if !app.data.workout_sessions.contains(where: { $0.date == date && $0.workout_day_id == d.id && $0.status == "completed" }) {
                            NavigationLink { WorkoutDayPage(day: d) { if app.data.openSession == nil { app.startWorkout(d) }; openLive() } } label: {
                                TodayHero(day: d, eyebrow: "האימון של היום" + (d.time.map { " · \($0)" } ?? "")) {
                                    Button { app.startWorkout(d); openLive() } label: { Label("התחלת אימון", systemImage: "play.fill") }.buttonStyle(.primary)
                                }
                            }
                            .buttonStyle(.plain)
                            FlexChipsRow(day: d, date: date) { flexSheet = FlexSheetRef(mode: .day(d)) }
                        }
                    }
                    NavigationLink { RingsDetailView(date: date) } label: { DailyRings(date: date) }.buttonStyle(.plain)
                    if date == Clock.today() { WeeklyHomeSlot(placement: .top) }
                    if date == Clock.today() { SmokeHomeCard() }
                    NavigationLink { NutritionDayView(date: date) } label: { NutritionSummary(date: date) }.buttonStyle(.plain)
                    if date == Clock.today() && CoachStore.shared.checkinDue && !weeklyProminent { CoachTeaser(onTap: openCoach) }
                    if !resched.proposals.isEmpty || resched.note != nil {
                        RescheduleCard(date: date, proposals: resched.proposals, note: resched.note)
                    }
                    SectionTitle("לוח הזמנים", trailing: AnyView(Button { showExtra = true } label: { Label("אכלתי משהו", systemImage: "plus") }.font(.system(size: 14))))
                    if items.isEmpty {
                        Card { EmptyState(icon: "calendar", title: "אין עדיין תוכנית ליום הזה", text: "ייבא תפריט או תוכנית אימון בלשוניות תזונה ואימונים.") }
                    }
                    ForEach(items) { it in
                        TimelineRow(item: it, isNext: it.key == next?.key, date: date,
                                    onTime: { timeEdit = it }, onOpen: { if let m = it.meal { mealDetail = m } else if let d = it.day { workoutDetail = d.id } },
                                    onStart: { app.startWorkout(it.day); openLive() })
                    }
                    WaterCard(date: date)
                    if date == Clock.today() { HomeSupplementsCard() }
                    HomeHabitsCard(date: date)
                    if date == Clock.today() { WeeklyHomeSlot(placement: .bottom) }
                }
                .padding(16)
            }
            .background(ScreenBackground())
            .toolbar(.hidden, for: .navigationBar)
            .refreshable { await app.reload() }
            .navigationDestination(item: $workoutDetail) { id in
                if let d = app.data.workout_days.first(where: { $0.id == id }) {
                    WorkoutDayPage(day: d) { if app.data.openSession == nil { app.startWorkout(d) }; openLive() }
                }
            }
            .sheet(item: $timeEdit) { it in TimeEditSheet(item: it, date: date) }
            .sheet(item: $flexSheet) { r in FlexWorkoutSheet(mode: r.mode, onStarted: openLive) }
            .sheet(item: $mealDetail) { m in MealLogSheet(meal: m, date: date) }
            .sheet(isPresented: $showExtra) { FoodPickerSheet(title: "מה אכלת?") { item in app.logExtraFood(item, date: date) } }
        }
    }

    private var header: some View {
        HStack(spacing: 10) {
            Button { showProfile = true } label: {
                Text(String((app.profile?.display_name ?? "?").prefix(1)))
                    .font(.system(size: 18, weight: .bold)).foregroundStyle(.white)
                    .frame(width: 44, height: 44)
                    .background(LinearGradient(colors: [Theme.lime, Theme.accentDeep], startPoint: .top, endPoint: .bottom), in: Circle())
                    .overlay(Circle().stroke(.white.opacity(0.15)))
            }
            .accessibilityLabel("פרופיל")
            .sheet(isPresented: $showProfile) { ProfileView() }
            VStack(alignment: .leading, spacing: 1) {
                Text(greeting).font(.system(size: 22, weight: .bold)).lineLimit(1).minimumScaleFactor(0.7)
                Text(Clock.longHe(date)).font(.system(size: 13)).foregroundStyle(Theme.fg2)
            }
            Spacer()
            Button { date = Clock.addDays(date, -1) } label: { Image(systemName: "chevron.right") }.buttonStyle(CircleIconStyle())
                .accessibilityLabel("יום קודם")
            if date != Clock.today() { Button("היום") { date = Clock.today() }.buttonStyle(.secondary) }
            Button { date = Clock.addDays(date, 1) } label: { Image(systemName: "chevron.left") }.buttonStyle(CircleIconStyle())
                .accessibilityLabel("יום הבא")
        }
    }

    /// The fresh weekly summary takes the coach teaser's place, only when the card actually shows (same window,
    /// seen flag and non-empty check as WeeklyHomeSlot).
    private var weeklyProminent: Bool {
        let latest = WeekRange.latestFinished()
        return WeeklyHomeSlot.isProminentWindow(latest: latest, seen: weeklySeen)
            && WeeklyReview.stats(WeekInputs.live(app), week: latest).activeDays > 0
    }

    private var greeting: String {
        let h = Clock.nowMinutes() / 60
        let name = app.profile?.display_name ?? ""
        let g = h < 5 ? "לילה טוב" : h < 12 ? "בוקר טוב" : h < 17 ? "צהריים טובים" : h < 21 ? "ערב טוב" : "לילה טוב"
        return name.isEmpty ? g : "\(g), \(name)"
    }
}

// MARK: - Nutrition summary

struct NutritionSummary: View {
    @Environment(AppStore.self) private var app
    var date: ISODate
    var body: some View {
        let c = app.data.consumed(date)
        let p = app.profile
        Card {
            HStack(alignment: .firstTextBaseline) {
                CountingText(value: c.calories).font(.system(size: 40, weight: .bold).monospacedDigit())
                Text(p?.calorie_target.map { "מתוך \($0) קלוריות" } ?? "קלוריות").foregroundStyle(Theme.fg2)
                Spacer()
                if let t = p?.calorie_target {
                    let left = t - Int(c.calories)
                    Text(left >= 0 ? "נותרו \(left)" : "חריגה של \(-left)").font(.system(size: 14, weight: .semibold))
                        .foregroundStyle(left >= 0 ? Theme.lime : Theme.danger)
                }
            }
            ProgressBar(value: c.calories, target: Double(p?.calorie_target ?? 0), color: Theme.lime)
            HStack(spacing: 12) {
                macro("חלבון", c.protein_g, p?.protein_target_g, Theme.protein)
                macro("פחמימה", c.carbs_g, p?.carbs_target_g, Theme.carbs)
                macro("שומן", c.fat_g, p?.fat_target_g, Theme.fat)
            }
            if p?.calorie_target == nil {
                Text("אין יעד קלורי. אפשר לחשב אחד בפרופיל ← יעדים.").font(.system(size: 13)).foregroundStyle(Theme.fg3)
            }
        }
    }
    private func macro(_ name: String, _ v: Double, _ t: Int?, _ color: Color) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(name).font(.system(size: 12)).foregroundStyle(Theme.fg2)
            Text(t.map { "\(Int(v))/\($0) ג׳" } ?? "\(Int(v)) ג׳").font(.system(size: 14, weight: .semibold).monospacedDigit())
            ProgressBar(value: v, target: Double(t ?? 0), color: color)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

// MARK: - Timeline row

struct TimelineRow: View {
    @Environment(AppStore.self) private var app
    var item: TimelineItem
    var isNext: Bool
    var date: ISODate
    var onTime: () -> Void
    var onOpen: () -> Void
    var onStart: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .top, spacing: 12) {
                Button(action: onTime) {
                    VStack(spacing: 2) {
                        Text(item.time ?? "--:--").font(.system(size: 16, weight: .bold).monospacedDigit())
                        if let p = item.plannedTime, p != item.time { Text(p).font(.system(size: 11)).strikethrough().foregroundStyle(Theme.fg3) }
                    }
                    .frame(width: 58)
                }
                .buttonStyle(.plain)
                VStack(alignment: .leading, spacing: 4) {
                    HStack(spacing: 6) {
                        Image(systemName: item.kind == .meal ? "fork.knife" : "dumbbell").foregroundStyle(Theme.fg3).font(.system(size: 13))
                        Text(item.title).font(.system(size: 16, weight: .semibold))
                        statusBadge
                    }
                    Text(item.detail).font(.system(size: 14)).foregroundStyle(Theme.fg2).lineLimit(2)
                }
                Spacer(minLength: 0)
            }
            .contentShape(Rectangle())
            .onTapGesture { onOpen() }
            actions
        }
        .padding(14)
        .background(isNext ? Theme.s2 : Theme.s1, in: RoundedRectangle(cornerRadius: Theme.rCard))
        .overlay(RoundedRectangle(cornerRadius: Theme.rCard).stroke(isNext ? Theme.lime.opacity(0.6) : Theme.line))
        .opacity(item.status == .done || item.status == .skipped ? 0.6 : 1)
    }

    private var badge: (text: String, color: Color) {
        switch item.status {
        case .done: return ("בוצע", Theme.good)
        case .skipped: return ("דילגת", Theme.fg3)
        case .snoozed: return ("נדחה", Theme.carbs)
        case .due: return ("עכשיו", Theme.lime)
        case .overdue: return ("באיחור", Theme.danger)
        case .pending: return ("", .clear)
        }
    }

    @ViewBuilder private var statusBadge: some View {
        if !badge.text.isEmpty {
            Text(badge.text).font(.system(size: 11, weight: .semibold)).padding(.horizontal, 6).padding(.vertical, 2)
                .foregroundStyle(badge.color).background(badge.color.opacity(0.14), in: Capsule())
        }
    }

    @ViewBuilder private var actions: some View {
        if item.kind == .meal, let meal = item.meal {
            HStack(spacing: 8) {
                if item.status == .done || item.status == .skipped {
                    Button("ביטול סימון") { app.clearMealLog(meal, date: date) }.buttonStyle(.secondary)
                } else {
                    // Compact chips that never wrap: "אכלתי" is the main one, so it is filled.
                    Button { Haptics.success(); app.markMealEaten(meal, date: date) } label: { Label("אכלתי", systemImage: "checkmark") }
                        .buttonStyle(ChipButtonStyle(filled: true))
                    Button("שינויים") { onOpen() }.buttonStyle(ChipButtonStyle())
                    Button("עוד 15 דק׳") { app.snoozeMeal(meal, date: date) }.buttonStyle(ChipButtonStyle())
                    Button("דלג") { app.skipMeal(meal, date: date) }.buttonStyle(ChipButtonStyle())
                }
            }
            .font(.system(size: 14))
        } else if item.kind == .workout {
            if item.status != .done {
                Button(item.session?.status == "in_progress" ? "המשך אימון" : "התחל אימון", action: onStart).buttonStyle(.primary)
            }
        }
    }
}

// MARK: - Sheets

struct TimeEditSheet: View {
    @Environment(AppStore.self) private var app
    @Environment(\.dismiss) private var dismiss
    var item: TimelineItem
    var date: ISODate
    @State private var time = Date()

    var body: some View {
        NavigationStack {
            VStack(spacing: 16) {
                Text("שינוי השעה חל רק על \(Clock.longHe(date)). התוכנית עצמה לא משתנה.").foregroundStyle(Theme.fg2)
                DatePicker("שעה", selection: $time, displayedComponents: .hourAndMinute).datePickerStyle(.wheel).labelsHidden()
                Button("שמירה") {
                    app.setOverride(date: date, key: item.key, time: Clock.hhmm(from: time))
                    dismiss()
                }
                .buttonStyle(.primary)
                Spacer()
            }
            .padding(20)
            .navigationTitle(item.title)
            .onAppear { time = Clock.at(date, item.time ?? "12:00") }
        }
        .presentationDetents([.medium])
    }
}

/// Log a planned meal with changes: remove items, change quantities, add foods.
struct MealLogSheet: View {
    @Environment(AppStore.self) private var app
    @Environment(\.dismiss) private var dismiss
    var meal: Meal
    var date: ISODate
    @State private var items: [LoggedItem] = []
    @State private var showPicker = false

    var body: some View {
        NavigationStack {
            List {
                Section {
                    ForEach(Array(items.enumerated()), id: \.offset) { i, it in
                        HStack {
                            VStack(alignment: .leading, spacing: 2) {
                                HStack { Text(it.name); SourceBadge(source: it.source) }
                                Text("\(it.quantity.clean) \(Labels.unit(it.unit)), \(Int(it.calories)) קלוריות").font(.system(size: 13)).foregroundStyle(Theme.fg2)
                            }
                            Spacer()
                            Stepper("", onIncrement: { scale(i, 1.25) }, onDecrement: { scale(i, 0.8) }).labelsHidden()
                        }
                    }
                    .onDelete { items.remove(atOffsets: $0) }
                    Button { showPicker = true } label: { Label("הוסף מזון", systemImage: "plus") }
                } footer: { MacroRow(macros: items.totalMacros).padding(.top, 6) }
            }
            .scrollContentBackground(.hidden)
            .background(ScreenBackground())
            .navigationTitle(meal.name)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("סגירה") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) { Button("אכלתי את זה") { app.markMealEaten(meal, date: date, items: items); dismiss() } }
            }
            .onAppear {
                items = app.data.mealLog(date, meal.id).flatMap { $0.status == "eaten" ? $0.items : nil }
                    ?? app.data.foods(of: meal.id).map { LoggedItem(planned: $0) }
            }
            .sheet(isPresented: $showPicker) { FoodPickerSheet(title: "הוספה לארוחה") { items.append($0) } }
        }
    }

    private func scale(_ i: Int, _ f: Double) {
        var it = items[i]
        it.quantity = (it.quantity * f).round1
        it.grams = it.grams.map { ($0 * f).round1 }
        it.calories = (it.calories * f).rounded()
        it.protein_g = (it.protein_g * f).round1
        it.carbs_g = (it.carbs_g * f).round1
        it.fat_g = (it.fat_g * f).round1
        items[i] = it
    }
}

struct RescheduleCard: View {
    @Environment(AppStore.self) private var app
    var date: ISODate
    var proposals: [Schedule.Proposal]
    var note: String?
    var body: some View {
        Card {
            SectionTitle("פספסת משהו? הצעה לשאר היום")
            ForEach(proposals) { p in
                HStack { Text(p.title); Spacer(); Text("\(p.from) ← \(p.to)").monospacedDigit().foregroundStyle(Theme.fg2) }.font(.system(size: 14))
            }
            if let note { Text(note).font(.system(size: 13)).foregroundStyle(Theme.carbs) }
            if !proposals.isEmpty {
                Button("להזיז את הכול") { for p in proposals { app.setOverride(date: date, key: p.key, time: p.to) } }.buttonStyle(.primary)
            }
        }
    }
}

// MARK: - Water and habits

struct WaterCard: View {
    @Environment(AppStore.self) private var app
    var date: ISODate
    var linked = true
    var body: some View {
        let ml = app.data.water(date)
        let goal = app.profile?.water_goal_ml ?? 2500
        Card {
            if linked {
                NavigationLink { WaterDetailView(date: date) } label: {
                    MoreHeader(icon: "drop.fill", title: "שתייה", color: Theme.water, trailing: "\(ml) / \(goal) מ״ל")
                }
                .buttonStyle(.plain)
            } else {
                HStack {
                    Image(systemName: "drop.fill").foregroundStyle(Theme.water)
                    Text("שתייה").font(.system(size: 16, weight: .semibold))
                    Spacer()
                    Text("\(ml) / \(goal) מ״ל").monospacedDigit().foregroundStyle(Theme.fg2)
                }
            }
            ProgressBar(value: Double(ml), target: Double(goal), color: Theme.water)
            HStack {
                ForEach([150, 250, 500, 750], id: \.self) { v in
                    Button("+\(v)") { app.addWater(v, date: date) }.buttonStyle(.secondary)
                }
            }
        }
    }
}

struct HabitsCard: View {
    @Environment(AppStore.self) private var app
    var date: ISODate
    @State private var editing: String?
    @State private var value = ""
    var body: some View {
        Card {
            SectionTitle("הרגלים")
            row("steps", "צעדים", "figure.walk", target: app.profile?.habit_targets["steps"])
            row("sleep_h", "שינה (שעות)", "bed.double", target: app.profile?.habit_targets["sleep_h"])
            row("active_kcal", "קלוריות בפעילות", "flame", target: nil)
        }
        .alert("עדכון ערך", isPresented: Binding(get: { editing != nil }, set: { if !$0 { editing = nil } })) {
            TextField("", text: $value).keyboardType(.decimalPad)
            Button("שמירה") { if let h = editing, let v = Double(value) { app.setHabit(h, value: v, date: date) }; editing = nil }
            Button("ביטול", role: .cancel) { editing = nil }
        }
    }
    private func row(_ key: String, _ name: String, _ icon: String, target: Double?) -> some View {
        let v = app.habit(key, date: date)
        return NavigationLink { HabitDetailView(key: key, name: name, icon: icon, date: date) } label: {
            HStack {
                Image(systemName: icon).frame(width: 22).foregroundStyle(Theme.fg3)
                Text(name)
                Spacer()
                Text(v.map { $0.clean } ?? "—").monospacedDigit()
                if let target { Text("/ \(target.clean)").foregroundStyle(Theme.fg3) }
                Image(systemName: "chevron.left").font(.system(size: 12, weight: .semibold)).foregroundStyle(Theme.fg3)
            }
            .font(.system(size: 15))
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }
}

/// Nudges toward the weekly check-in when one is due.
private struct CoachTeaser: View {
    var onTap: () -> Void
    var body: some View {
        Button(action: onTap) {
            HStack(spacing: 14) {
                CoachOrb(size: 40)
                VStack(alignment: .leading, spacing: 2) {
                    Text("הבדיקה השבועית מוכנה").font(.system(size: 16, weight: .semibold)).foregroundStyle(Theme.fg)
                    Text("המאמן יסכם את השבוע ויציע התאמות").font(.system(size: 13)).foregroundStyle(Theme.fg2)
                }
                Spacer()
                Image(systemName: "chevron.left").foregroundStyle(Theme.fg3)
            }
            .padding(14)
            .background(Theme.s1, in: RoundedRectangle(cornerRadius: Theme.rCard, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: Theme.rCard, style: .continuous).stroke(Theme.lime.opacity(0.25)))
        }
        .buttonStyle(.plain)
    }
}

/// The weekly summary card on Home: prominent under the rings on Saturday evening and Sunday
/// until it is opened, compact at the bottom otherwise. Hidden when the week has no data.
private struct WeeklyHomeSlot: View {
    @Environment(AppStore.self) private var app
    let placement: Placement
    enum Placement { case top, bottom }

    @AppStorage(WeeklyReview.seenKey) private var seen = ""

    static func isProminentWindow(latest: WeekRange, seen: String) -> Bool {
        let today = Clock.today()
        let window = Clock.weekday(today) == 0 || (Clock.weekday(today) == 6 && Clock.nowMinutes() >= 19 * 60)
        return window && seen != latest.start
    }

    var body: some View {
        let latest = WeekRange.latestFinished()
        let prominent = Self.isProminentWindow(latest: latest, seen: seen)
        if (placement == .top) == prominent {
            let r = WeeklyReview.build(WeekInputs.live(app), week: latest)
            if r.quality != .empty {
                NavigationLink { WeeklyReviewView() } label: { WeeklyHomeCard(report: r, prominent: prominent) }.buttonStyle(.plain)
            }
        }
    }
}
