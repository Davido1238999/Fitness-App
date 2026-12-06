import SwiftUI
import Charts

struct ProgressScreen: View {
    @Environment(AppStore.self) private var app
    @State private var showMeasure = false
    @State private var exerciseId: ID?

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    quickStats
                    NavigationLink { WeeklyReviewView() } label: {
                        WeeklyEntryCard(report: WeeklyReview.build(WeekInputs.live(app), week: WeekRange.latestFinished()))
                    }.buttonStyle(.plain)
                    NavigationLink { HealthDashboard() } label: { HealthEntryCard() }.buttonStyle(.plain)
                    weightCard
                    caloriesCard
                    strengthCard
                    prCard
                }
                .padding(16)
            }
            .background(ScreenBackground())
            .navigationTitle("התקדמות")
            .toolbar { ToolbarItem(placement: .primaryAction) { Button { showMeasure = true } label: { ToolbarLabel("שקילה", icon: "plus") } } }
            .sheet(isPresented: $showMeasure) { MeasurementSheet() }
        }
    }

    /// Last 7 days at a glance: training time, volume, workouts, average calories.
    private var quickStats: some View {
        let from = Clock.addDays(Clock.today(), -6)
        let sessions = app.data.workout_sessions.filter { $0.status == "completed" && $0.date >= from }
        let ids = Set(sessions.map(\.id))
        let minutes = WeeklyReview.trainingMinutes(sessions)
        let volume = app.data.workout_sets.filter { ids.contains($0.session_id) }.reduce(0.0) { $0 + $1.weight_kg * Double($1.reps) }
        let days = (0..<7).map { Clock.addDays(from, $0) }
        let eaten = days.map { app.data.consumed($0).calories }.filter { $0 > 0 }
        return VStack(alignment: .leading, spacing: 10) {
            Text("7 הימים האחרונים").font(.system(size: 13, weight: .semibold)).foregroundStyle(Theme.fg3)
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 10) {
                    StatTile(title: "אימונים", value: "\(sessions.count)", icon: "flame.fill", tint: Theme.lime)
                    StatTile(title: "זמן אימון", value: "\(minutes)", unit: "דק׳", icon: "stopwatch", tint: Theme.fg2)
                    StatTile(title: "נפח כולל", value: Int(volume).formatted(), unit: "ק״ג", icon: "chart.line.uptrend.xyaxis", tint: Theme.good)
                    StatTile(title: "ממוצע ביום", value: eaten.isEmpty ? "—" : Int(eaten.reduce(0, +) / Double(eaten.count)).formatted(), unit: "קלוריות", icon: "fork.knife", tint: Theme.carbs)
                }
                .frame(height: 112)
                .padding(.horizontal, 1)
            }
            .scrollClipDisabled()
        }
    }

    private var weightCard: some View {
        let pts = app.data.body_measurements.filter { $0.weight_kg != nil }.sorted { $0.date < $1.date }
        return Card {
            HStack {
                SectionTitle("משקל")
                if let w = pts.last?.weight_kg {
                    CountingText(value: w, format: { "\($0.round1.clean) ק״ג" }).font(.system(size: 20, weight: .bold).monospacedDigit())
                }
            }
            if pts.count >= 2 {
                Chart {
                    ForEach(pts) { m in
                        LineMark(x: .value("תאריך", Clock.date(m.date)), y: .value("ק״ג", m.weight_kg!)).foregroundStyle(Theme.lime).interpolationMethod(.monotone)
                        PointMark(x: .value("תאריך", Clock.date(m.date)), y: .value("ק״ג", m.weight_kg!)).foregroundStyle(Theme.lime).symbolSize(20)
                    }
                    if let target = app.profile?.target_weight_kg {
                        RuleMark(y: .value("יעד", target)).foregroundStyle(Theme.fg3).lineStyle(StrokeStyle(dash: [4]))
                    }
                }
                .chartYScale(domain: .automatic(includesZero: false))
                .frame(height: 180)
                .chartReveal()
                if let first = pts.first?.weight_kg, let last = pts.last?.weight_kg {
                    let diff = (last - first).round1
                    Text("\(diff > 0 ? "+" : "")\(diff.clean) ק״ג מאז \(Clock.shortHe(pts.first!.date))").font(.system(size: 13)).foregroundStyle(Theme.fg2)
                }
            } else {
                Text("רשום לפחות שתי שקילות כדי לראות גרף.").font(.system(size: 14)).foregroundStyle(Theme.fg2)
            }
            Button("רישום שקילה ומדידות") { showMeasure = true }.buttonStyle(.secondary)
        }
    }

    private var caloriesCard: some View {
        let days = (0..<14).map { Clock.addDays(Clock.today(), -13 + $0) }
        let target = app.profile?.calorie_target
        return Card {
            SectionTitle("קלוריות, 14 ימים")
            Chart {
                ForEach(days, id: \.self) { d in
                    BarMark(x: .value("יום", Clock.date(d), unit: .day), y: .value("קלוריות", app.data.consumed(d).calories))
                        .foregroundStyle(target.map { app.data.consumed(d).calories > Double($0) * 1.05 ? Theme.danger : Theme.lime } ?? Theme.lime)
                }
                if let target { RuleMark(y: .value("יעד", target)).foregroundStyle(Theme.fg3).lineStyle(StrokeStyle(dash: [4])) }
            }
            .frame(height: 150)
            .chartReveal(bars: true)
        }
    }

    private var strengthCard: some View {
        let ids = Array(Set(app.data.workout_sets.map(\.exercise_id)))
        let named = ids.compactMap { id in app.data.exercise(id).map { (id, $0.name_he) } }.sorted { $0.1 < $1.1 }
        let selected = exerciseId ?? named.first?.0
        return Card {
            SectionTitle("כוח (1RM משוער)")
            if named.isEmpty {
                Text("אחרי האימון הראשון יופיע כאן גרף לכל תרגיל.").font(.system(size: 14)).foregroundStyle(Theme.fg2)
            } else {
                Picker("תרגיל", selection: Binding(get: { selected ?? "" }, set: { exerciseId = $0 })) {
                    ForEach(named, id: \.0) { Text($0.1).tag($0.0) }
                }
                .pickerStyle(.menu)
                if let selected {
                    let bests = Training.sessionBests(app.data, exerciseId: selected)
                    Chart(bests) { b in
                        LineMark(x: .value("תאריך", Clock.date(b.date)), y: .value("1RM", b.e1rm > 0 ? b.e1rm : Double(b.reps))).foregroundStyle(Theme.protein)
                        PointMark(x: .value("תאריך", Clock.date(b.date)), y: .value("1RM", b.e1rm > 0 ? b.e1rm : Double(b.reps))).foregroundStyle(Theme.protein)
                    }
                    .chartYScale(domain: .automatic(includesZero: false))
                    .frame(height: 160)
                    .chartReveal()
                    .id(selected)
                    Text("1RM משוער לפי נוסחת Epley. בתרגילי משקל גוף מוצגות חזרות.").font(.system(size: 12)).foregroundStyle(Theme.fg3)
                }
            }
        }
    }

    @ViewBuilder private var prCard: some View {
        let prs = app.data.personal_records.sorted { $0.date > $1.date }.prefix(10)
        if !prs.isEmpty {
            Card {
                SectionTitle("שיאים אחרונים")
                ForEach(Array(prs)) { p in
                    HStack {
                        Image(systemName: "trophy.fill").foregroundStyle(Theme.lime)
                        Text(app.data.exercise(p.exercise_id)?.name_he ?? "")
                        Spacer()
                        Text("\(Training.prLabel(p.kind)) \(p.value.clean)").monospacedDigit()
                        Text(Clock.shortHe(p.date)).foregroundStyle(Theme.fg3)
                    }
                    .font(.system(size: 14))
                }
            }
        }
    }
}

struct MeasurementSheet: View {
    @Environment(AppStore.self) private var app
    @Environment(\.dismiss) private var dismiss
    @State private var m = BodyMeasurement(id: newID(), user_id: "", date: Clock.today(), weight_kg: nil, body_fat_pct: nil, waist_cm: nil,
                                           chest_cm: nil, arm_cm: nil, thigh_cm: nil, notes: nil)
    @State private var day = Date()

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    RulerPicker(value: Binding(get: { m.weight_kg ?? lastWeight }, set: { m.weight_kg = $0 }),
                                range: 35...200, step: 0.1, unit: "ק״ג")
                        .padding(.vertical, 8)
                        .listRowBackground(Color.clear)
                }
                DatePicker("תאריך", selection: $day, in: ...Date(), displayedComponents: .date)
                row("אחוז שומן", \.body_fat_pct)
                row("היקף מותניים (ס״מ)", \.waist_cm)
                row("היקף חזה (ס״מ)", \.chest_cm)
                row("היקף זרוע (ס״מ)", \.arm_cm)
                row("היקף ירך (ס״מ)", \.thigh_cm)
            }
            .scrollContentBackground(.hidden)
            .background(ScreenBackground())
            .navigationTitle("מדידה")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("ביטול") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("שמירה") {
                        let date = Clock.day(day)
                        var rec = app.data.body_measurements.first { $0.date == date } ?? m
                        rec.date = date
                        for kp in [\BodyMeasurement.weight_kg, \.body_fat_pct, \.waist_cm, \.chest_cm, \.arm_cm, \.thigh_cm] where m[keyPath: kp] != nil { rec[keyPath: kp] = m[keyPath: kp] }
                        app.saveMeasurement(rec)
                        if let w = m.weight_kg { Task { await Health.shared.saveWeight(w, date: date) } }
                        dismiss()
                    }
                    .disabled([m.weight_kg, m.body_fat_pct, m.waist_cm, m.chest_cm, m.arm_cm, m.thigh_cm].allSatisfy { $0 == nil })
                }
            }
        }
    }

    private var lastWeight: Double {
        app.data.body_measurements.filter { $0.weight_kg != nil }.max { $0.date < $1.date }?.weight_kg ?? app.profile?.current_weight_kg ?? 75
    }

    private func row(_ label: String, _ kp: WritableKeyPath<BodyMeasurement, Double?>) -> some View {
        HStack {
            Text(label)
            Spacer()
            TextField("—", text: numberBinding({ m[keyPath: kp] }, { m[keyPath: kp] = $0 })).keyboardType(.decimalPad).multilineTextAlignment(.trailing).frame(width: 90)
        }
    }
}

/// Entry to the health dashboard at the top of the progress tab.
private struct HealthEntryCard: View {
    var body: some View {
        HStack(spacing: 14) {
            Image(systemName: "heart.text.square.fill").font(.system(size: 26)).foregroundStyle(Theme.fat)
                .frame(width: 48, height: 48).background(Theme.fat.opacity(0.14), in: RoundedRectangle(cornerRadius: 14, style: .continuous))
            VStack(alignment: .leading, spacing: 2) {
                Text("בריאות וכושר").font(.system(size: 17, weight: .bold)).foregroundStyle(Theme.fg)
                Text("צעדים, דופק, שינה וסיכום שבועי מ-Apple Health").font(.system(size: 13)).foregroundStyle(Theme.fg2)
            }
            Spacer()
            Image(systemName: "chevron.left").foregroundStyle(Theme.fg3)
        }
        .padding(14)
        .background(Theme.s1, in: RoundedRectangle(cornerRadius: Theme.rCard, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: Theme.rCard, style: .continuous).stroke(Theme.line))
    }
}
