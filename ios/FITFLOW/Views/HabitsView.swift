import SwiftUI

/// One habit for today: icon, progress and its quick action.
struct HabitRow: View {
    @Environment(AppStore.self) private var app
    var h: HabitDef
    var date: ISODate = Clock.today()

    var body: some View {
        let v = app.habitValue(h, on: date) ?? 0
        let t = app.habitTarget(h)
        let done = v >= t
        HStack(spacing: 12) {
            ZStack {
                Circle().stroke(Color.white.opacity(0.1), lineWidth: 4)
                Circle().trim(from: 0, to: min(1, v / t))
                    .stroke(done ? Theme.good : Theme.lime, style: StrokeStyle(lineWidth: 4, lineCap: .round))
                    .rotationEffect(.degrees(-90))
                    .animation(.spring(duration: 0.5), value: v)
                Image(systemName: done ? "checkmark" : h.icon).font(.system(size: 14, weight: .semibold))
                    .foregroundStyle(done ? Theme.good : Theme.fg)
                    .contentTransition(.symbolEffect(.replace))
            }
            .frame(width: 42, height: 42)
            .environment(\.layoutDirection, .leftToRight)

            VStack(alignment: .leading, spacing: 2) {
                Text(h.name).font(.system(size: 16, weight: .semibold))
                Text(detail(v, t)).font(.system(size: 13).monospacedDigit()).foregroundStyle(Theme.fg2)
            }
            Spacer(minLength: 0)
            action(v, done)
        }
        .contentShape(Rectangle())
    }

    private func detail(_ v: Double, _ t: Double) -> String {
        let streak = app.habitStreak(h)
        let s = streak > 1 ? " · 🔥 \(streak) ימים" : ""
        switch h.kind {
        case .check: return (v >= 1 ? "בוצע היום" : "עוד לא היום") + s
        case .auto where h.id == "workout": return (v >= 1 ? "התאמנת היום" : app.data.workoutFor(date)?.is_rest ?? true ? "יום מנוחה" : "עוד לא היום") + s
        default: return "\(fmt(v)) / \(fmt(t)) \(h.unit)" + s
        }
    }
    private func fmt(_ x: Double) -> String { x >= 1000 ? Int(x).formatted() : x.round1.clean }

    @ViewBuilder private func action(_ v: Double, _ done: Bool) -> some View {
        switch h.kind {
        case .counter:
            Button { app.habitTap(h, on: date) } label: { Label("1", systemImage: "plus").labelStyle(.titleAndIcon) }
                .buttonStyle(ChipButtonStyle(filled: !done))
                .accessibilityLabel("הוספת מנה: \(h.name)")
        case .check:
            Button { app.habitTap(h, on: date) } label: { Text(done ? "בוצע" : "סימון") }
                .buttonStyle(ChipButtonStyle(filled: !done))
        case .auto, .entry:
            Image(systemName: "chevron.left").font(.system(size: 13, weight: .semibold)).foregroundStyle(Theme.fg3)
        }
    }
}

/// Where tapping a habit row leads (for the ones without a quick action).
struct HabitLink<Label: View>: View {
    var h: HabitDef
    var date: ISODate
    @ViewBuilder var label: Label
    var body: some View {
        switch h.kind {
        case .auto where h.id == "water": NavigationLink { WaterDetailView(date: date) } label: { label }.buttonStyle(.plain)
        case .auto where h.id == "protein": NavigationLink { NutritionDayView(date: date) } label: { label }.buttonStyle(.plain)
        case .auto: NavigationLink { TrainingLogView() } label: { label }.buttonStyle(.plain)
        case .entry: NavigationLink { HabitDetailView(key: h.id, name: h.name, icon: h.icon, date: date) } label: { label }.buttonStyle(.plain)
        default: label
        }
    }
}

struct HabitsView: View {
    @Environment(AppStore.self) private var app
    @State private var picking = false

    var body: some View {
        let focus = app.habitFocus.compactMap(HabitDef.get)
        let today = Clock.today()
        let done = focus.filter { app.habitMark($0, on: today) == .done }.count
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                Card {
                    HStack(spacing: 16) {
                        ZStack {
                            Circle().stroke(Color.white.opacity(0.1), lineWidth: 10)
                            Circle().trim(from: 0, to: focus.isEmpty ? 0 : Double(done) / Double(focus.count))
                                .stroke(LinearGradient(colors: [Theme.lime, Color(hex: 0xff8a3d)], startPoint: .top, endPoint: .bottom),
                                        style: StrokeStyle(lineWidth: 10, lineCap: .round))
                                .rotationEffect(.degrees(-90))
                                .animation(.spring(duration: 0.6), value: done)
                            Text("\(done)/\(focus.count)").font(.system(size: 22, weight: .bold).monospacedDigit())
                        }
                        .frame(width: 86, height: 86)
                        .environment(\.layoutDirection, .leftToRight)
                        VStack(alignment: .leading, spacing: 4) {
                            Text(done == focus.count && !focus.isEmpty ? "סגרת את כל ההרגלים היום!" : "ההרגלים של היום")
                                .font(.system(size: 19, weight: .bold))
                            Text(encouragement(done, focus.count)).font(.system(size: 14)).foregroundStyle(Theme.fg2)
                        }
                    }
                }
                Card {
                    SectionTitle("היום", trailing: AnyView(Button("שינוי מיקוד") { picking = true }.font(.system(size: 14, weight: .semibold))))
                    ForEach(focus) { h in
                        HabitLink(h: h, date: today) { HabitRow(h: h) }
                        if h.id != focus.last?.id { Divider().overlay(Theme.line) }
                    }
                }
                NavigationLink { SupplementsView() } label: {
                    Card { MoreHeader(icon: "pills.fill", title: "תוספי תזונה", color: Theme.lime,
                                      trailing: app.supplements.isEmpty ? "הוספה" : "\(app.supplements.filter { app.suppDone($0) }.count)/\(app.supplements.count)") }
                }
                .buttonStyle(.plain)
                ConsistencyGrid(habits: focus, days: 14)
                streaks(focus)
            }
            .padding(16)
        }
        .background(ScreenBackground())
        .navigationTitle("הרגלים")
        .sheet(isPresented: $picking) { FocusPicker() }
    }

    private func encouragement(_ done: Int, _ total: Int) -> String {
        switch total - done {
        case 0: return "יום מלא. ככה בונים שגרה."
        case 1: return "נשאר עוד הרגל אחד."
        default: return done == 0 ? "מתחילים מאחד. כל סימון נחשב." : "נשארו עוד \(total - done). אתה בדרך."
        }
    }

    private func streaks(_ focus: [HabitDef]) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("רצפים").font(.system(size: 13, weight: .semibold)).foregroundStyle(Theme.fg3)
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 10) {
                    ForEach(focus) { h in
                        StatTile(title: h.name, value: "\(app.habitStreak(h))", unit: "ימים", icon: h.icon, tint: Theme.lime)
                    }
                }
                .frame(height: 112).padding(.horizontal, 1)
            }
            .scrollClipDisabled()
        }
    }
}

/// Habits × days: a green check where the habit was met (like a training consistency board).
struct ConsistencyGrid: View {
    @Environment(AppStore.self) private var app
    var habits: [HabitDef]
    var days: Int

    var body: some View {
        let ds = (0..<days).map { Clock.addDays(Clock.today(), -(days - 1) + $0) }
        Card {
            SectionTitle("עקביות · \(days) ימים")
            Grid(horizontalSpacing: 4, verticalSpacing: 4) {
                ForEach(habits) { h in
                    GridRow {
                        Image(systemName: h.icon).font(.system(size: 12)).foregroundStyle(Theme.fg2).frame(width: 20)
                        ForEach(ds, id: \.self) { d in cell(app.habitMark(h, on: d), today: d == Clock.today()) }
                    }
                }
                GridRow {
                    Color.clear.frame(width: 20, height: 1)
                    ForEach(ds, id: \.self) { d in
                        Text(Clock.weekdaysShort[Clock.weekday(d)]).font(.system(size: 9)).foregroundStyle(Theme.fg3)
                    }
                }
            }
            // Right to left, like the calendar: the oldest day by the icons, today at the far left.
            HStack(spacing: 14) {
                legend(Theme.good, "הושג"); legend(Theme.lime.opacity(0.5), "חלקי"); legend(Color.white.opacity(0.08), "לא")
            }
            .font(.system(size: 12)).foregroundStyle(Theme.fg2)
        }
    }

    private func cell(_ m: DayMark, today: Bool) -> some View {
        RoundedRectangle(cornerRadius: 4, style: .continuous)
            .fill(m == .done ? Theme.good : m == .partial ? Theme.lime.opacity(0.5) : m == .off ? Color.white.opacity(0.03) : Color.white.opacity(0.08))
            .overlay {
                if m == .done { Image(systemName: "checkmark").font(.system(size: 8, weight: .heavy)).foregroundStyle(.white) }
                else if m == .off { Image(systemName: "moon.fill").font(.system(size: 7)).foregroundStyle(Theme.fg3) }
            }
            .overlay(RoundedRectangle(cornerRadius: 4, style: .continuous).stroke(today ? Color.white.opacity(0.6) : .clear, lineWidth: 1))
            .aspectRatio(1, contentMode: .fit)
            .frame(maxWidth: .infinity)
    }

    private func legend(_ c: Color, _ t: String) -> some View {
        HStack(spacing: 5) { RoundedRectangle(cornerRadius: 3).fill(c).frame(width: 10, height: 10); Text(t) }
    }
}

/// Choose up to five habits to focus on.
struct FocusPicker: View {
    @Environment(AppStore.self) private var app
    @Environment(\.dismiss) private var dismiss
    @State private var chosen: [String] = []

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 10) {
                    Text("בוחרים עד \(HabitDef.maxFocus) הרגלים. מעט הרגלים שעושים כל יום עדיפים על הרבה שנוטשים.")
                        .font(.system(size: 14)).foregroundStyle(Theme.fg2)
                    ForEach(HabitDef.all) { h in
                        let on = chosen.contains(h.id)
                        Button {
                            if on { chosen.removeAll { $0 == h.id } }
                            else if chosen.count < HabitDef.maxFocus { chosen.append(h.id) }
                            Tick.step(major: false)
                        } label: {
                            HStack(spacing: 12) {
                                Image(systemName: h.icon).frame(width: 36, height: 36)
                                    .background(on ? Theme.lime : Theme.s3, in: Circle()).foregroundStyle(.white)
                                VStack(alignment: .leading, spacing: 2) {
                                    Text(h.name).font(.system(size: 16, weight: .semibold))
                                    Text(hint(h)).font(.system(size: 12)).foregroundStyle(Theme.fg2)
                                }
                                Spacer()
                                Image(systemName: on ? "checkmark.circle.fill" : "circle")
                                    .font(.system(size: 22)).foregroundStyle(on ? Theme.lime : Theme.fg3)
                            }
                            .padding(12)
                            .background(Theme.s1, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                            .overlay(RoundedRectangle(cornerRadius: 16, style: .continuous).stroke(on ? Theme.lime.opacity(0.6) : Theme.line))
                            .opacity(!on && chosen.count >= HabitDef.maxFocus ? 0.45 : 1)
                        }
                        .buttonStyle(.plain)
                    }
                }
                .padding(16)
            }
            .background(ScreenBackground())
            .navigationTitle("על מה להתמקד?").navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("ביטול") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("שמירה (\(chosen.count))") { app.habitFocus = chosen; dismiss() }.disabled(chosen.isEmpty)
                }
            }
            .onAppear { chosen = app.habitFocus }
        }
    }

    private func hint(_ h: HabitDef) -> String {
        switch h.kind {
        case .auto: return "מתמלא לבד מהאפליקציה"
        case .entry: return "מ-Apple Health, או ידנית"
        case .counter: return "לחיצה על +1 בכל פעם"
        case .check: return "סימון אחד ביום"
        }
    }
}

/// Home card: today's focus habits with their quick actions.
struct HomeHabitsCard: View {
    @Environment(AppStore.self) private var app
    var date: ISODate
    var body: some View {
        let focus = app.habitFocus.compactMap(HabitDef.get)
        let done = focus.filter { app.habitMark($0, on: date) == .done }.count
        Card {
            NavigationLink { HabitsView() } label: {
                MoreHeader(icon: "checklist", title: "הרגלים", color: Theme.lime, trailing: "\(done)/\(focus.count)")
            }
            .buttonStyle(.plain)
            ForEach(focus) { h in HabitLink(h: h, date: date) { HabitRow(h: h, date: date) } }
        }
    }
}
