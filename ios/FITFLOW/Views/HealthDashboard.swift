import SwiftUI
import Charts

/// Apple Health at a glance: today's activity, steps over the week, heart rate today,
/// resting heart rate and HRV over a month, sleep, VO2 max, and a weekly summary in words.
struct HealthDashboard: View {
    @Environment(AppStore.self) private var app
    @State private var report: HealthReport?
    @State private var loading = false
    @State private var stalled = false
    @State private var connected = Health.shared.enabled
    var preview: HealthReport? = nil

    private var stepGoal: Double { app.profile?.habit_targets["steps"] ?? 8000 }
    private var sleepGoal: Double { app.profile?.habit_targets["sleep_h"] ?? 7 }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                if !connected && preview == nil {
                    connectCard
                } else if let r = report {
                    if r.isEmpty {
                        Card { EmptyState(icon: "heart.text.square", title: "עוד אין נתונים מ-Apple Health",
                                          text: "כשהאייפון או השעון ימדדו צעדים, דופק ושינה, הם יופיעו כאן.") }
                    } else {
                        if !Self.debugBottom {
                            summaryCard(r)
                            todayGrid(r)
                        }
                        stepsCard(r)
                        if !r.hrToday.isEmpty || r.latestHR != nil { heartTodayCard(r) }
                        if !r.restingHR.isEmpty { trendCard(title: "דופק במנוחה", unit: "פעימות לדקה", values: r.restingHR, color: Theme.fat, lowerIsBetter: true,
                                                            note: "נמדד בשעון בזמן מנוחה. ירידה לאורך זמן מעידה בדרך כלל על שיפור בכושר.") }
                        if !r.hrv.isEmpty { trendCard(title: "שונות דופק (HRV)", unit: "מילישניות", values: r.hrv, color: Theme.protein, lowerIsBetter: false,
                                                      note: "השונות בין פעימות. ערך גבוה מהרגיל שלך מעיד בדרך כלל על התאוששות טובה. משווים רק לעצמך.") }
                        if !r.sleep.isEmpty { sleepCard(r) }
                        if !r.vo2max.isEmpty { vo2Card(r) }
                        vitalsCard(r)
                    }
                    Text("המידע מגיע מ-Apple Health ומיועד למעקב אישי. הוא אינו ייעוץ רפואי ואינו מאבחן מצבים רפואיים. אם משהו במדדים מדאיג אותך, פנו לרופא.")
                        .font(.system(size: 12)).foregroundStyle(Theme.fg3)
                } else if stalled {
                    Card {
                        EmptyState(icon: "exclamationmark.arrow.triangle.2.circlepath", title: "הנתונים לא נטענו",
                                   text: "Apple Health לא החזיר תשובה. אפשר לנסות שוב, או לבדוק את ההרשאות של FITFLOW באפליקציית בריאות.")
                        Button("ניסיון נוסף") { Task { await load() } }.buttonStyle(.primary)
                    }
                } else {
                    ProgressView().frame(maxWidth: .infinity).padding(40)
                }
            }
            .padding(16)
        }
        .background(ScreenBackground())
        .navigationTitle("בריאות וכושר")
        .navigationBarTitleDisplayMode(.inline)
        .refreshable { await load() }
        .task { await load() }
    }

    #if DEBUG
    static let debugBottom = ProcessInfo.processInfo.arguments.contains("-healthBottom")
    #else
    static let debugBottom = false
    #endif

    private func load() async {
        if let preview { report = preview; return }
        guard connected else { return }
        stalled = false
        // Never leave the spinner up forever if Health does not answer.
        let watchdog = Task { @MainActor in
            try? await Task.sleep(for: .seconds(12))
            if !Task.isCancelled, report == nil { stalled = true }
        }
        defer { watchdog.cancel() }
        await Health.shared.requestReportAccess()
        report = await Health.shared.report()
        stalled = false
        await Health.shared.updateWidgets(stepGoal: Int(stepGoal))
    }

    private var connectCard: some View {
        Card {
            VStack(alignment: .leading, spacing: 12) {
                Image(systemName: "heart.text.square.fill").font(.system(size: 34)).foregroundStyle(Theme.fat)
                Text("חיבור ל-Apple Health").font(.system(size: 20, weight: .bold))
                Text("FITFLOW יקרא צעדים, דופק מהשעון, שינה ומדדי כושר, ויציג אותם כאן ובווידג'טים. הנתונים נשארים במכשיר.")
                    .font(.system(size: 15)).foregroundStyle(Theme.fg2)
                Button("חיבור") {
                    Task {
                        connected = await Health.shared.requestAccess()
                        if connected {
                            Health.shared.startBackgroundUpdates()
                            await load()
                        }
                    }
                }
                .buttonStyle(.primary)
                .disabled(!Health.shared.isAvailable)
            }
        }
    }

    // MARK: Weekly summary

    private func summaryCard(_ r: HealthReport) -> some View {
        let lines = Self.summary(r, stepGoal: stepGoal, sleepGoal: sleepGoal)
        return Card {
            HStack {
                SectionTitle("סיכום השבוע")
                Spacer()
                Text("עודכן \(r.updated.formatted(date: .omitted, time: .shortened))").font(.system(size: 12)).foregroundStyle(Theme.fg3)
            }
            VStack(alignment: .leading, spacing: 10) {
                ForEach(lines, id: \.text) { l in
                    HStack(alignment: .top, spacing: 10) {
                        Image(systemName: l.icon).font(.system(size: 14, weight: .semibold)).foregroundStyle(l.good == false ? Theme.carbs : Theme.lime)
                            .frame(width: 20)
                        Text(l.text).font(.system(size: 15)).fixedSize(horizontal: false, vertical: true)
                    }
                }
            }
        }
    }

    struct Line { var icon: String; var text: String; var good: Bool? }

    /// Plain-language observations from the numbers. Comparisons only; no medical judgements.
    static func summary(_ r: HealthReport, stepGoal: Double, sleepGoal: Double) -> [Line] {
        var out: [Line] = []
        if let avg = HealthReport.average(r.week) {
            var t = "ממוצע של \(Int(avg).formatted()) צעדים ביום"
            if let prev = HealthReport.average(r.previousWeek), prev > 0 {
                let pct = Int(((avg - prev) / prev * 100).rounded())
                if abs(pct) >= 3 { t += pct > 0 ? ", \(pct)% יותר מהשבוע הקודם" : ", \(abs(pct))% פחות מהשבוע הקודם" }
            }
            let hit = r.week.filter { $0.value >= stepGoal }.count
            t += ". הגעת ליעד ב-\(hit) מתוך 7 ימים."
            out.append(Line(icon: "figure.walk", text: t, good: hit >= 4))
        }
        if r.restingHR.count >= 10, let recent = HealthReport.average(Array(r.restingHR.suffix(7))),
           let before = HealthReport.average(Array(r.restingHR.dropLast(7))) {
            let d = Int((recent - before).rounded())
            let t = d == 0 ? "הדופק במנוחה יציב, בסביבות \(Int(recent)) פעימות לדקה."
                : "הדופק במנוחה \(d < 0 ? "ירד" : "עלה") ב-\(abs(d)) פעימות לעומת שלושת השבועות הקודמים (ממוצע \(Int(recent)) השבוע)."
            out.append(Line(icon: "heart.fill", text: t, good: d <= 1))
        }
        if let s = HealthReport.average(r.sleep) {
            let short = r.sleep.filter { $0.value < sleepGoal - 0.5 }.count
            let t = "ישנת בממוצע \(s.formatted(.number.precision(.fractionLength(1)))) שעות בלילה" +
                (s < sleepGoal ? ", פחות מהיעד של \(sleepGoal.clean) שעות. \(short) לילות היו קצרים במיוחד." : ", בהתאם ליעד.")
            out.append(Line(icon: "bed.double.fill", text: t, good: s >= sleepGoal - 0.25))
        }
        if let ex = HealthReport.average(r.exerciseMin) {
            let total = Int(r.exerciseMin.reduce(0) { $0 + $1.value })
            out.append(Line(icon: "flame.fill", text: "\(total) דקות פעילות מאומצת השבוע. ההמלצה הכללית היא לפחות 150 דקות בשבוע.", good: total >= 150 || ex >= 21))
        }
        if r.hrv.count >= 10, let recent = HealthReport.average(Array(r.hrv.suffix(7))), let before = HealthReport.average(Array(r.hrv.dropLast(7))), before > 0 {
            let pct = Int(((recent - before) / before * 100).rounded())
            if abs(pct) >= 5 {
                out.append(Line(icon: "waveform.path.ecg", text: "שונות הדופק (HRV) \(pct > 0 ? "גבוהה" : "נמוכה") ב-\(abs(pct))% מהרגיל שלך" +
                                (pct < 0 ? ". זה קורה אחרי אימון קשה, שינה קצרה או עומס. כדאי לשים לב להתאוששות." : "."), good: pct > 0))
            }
        }
        return out
    }

    // MARK: Today

    private func todayGrid(_ r: HealthReport) -> some View {
        LazyVGrid(columns: [GridItem(.flexible(), spacing: 12), GridItem(.flexible(), spacing: 12)], spacing: 12) {
            Tile(icon: "figure.walk", color: Theme.lime, label: "צעדים היום", value: Int(r.stepsToday).formatted(),
                 sub: "יעד \(Int(stepGoal).formatted())", progress: r.stepsToday / max(stepGoal, 1))
            if let hr = r.latestHR {
                Tile(icon: "heart.fill", color: Theme.fat, label: "דופק אחרון", value: "\(Int(hr.bpm))",
                     sub: "פעימות לדקה · \(hr.at.formatted(.relative(presentation: .named)))")
            }
            if let d = r.distanceKm.last?.value, d > 0 {
                Tile(icon: "map.fill", color: Theme.water, label: "מרחק", value: d.formatted(.number.precision(.fractionLength(1))), sub: "ק״מ היום")
            }
            if let k = r.activeKcal.last?.value, k > 0 {
                Tile(icon: "flame.fill", color: Theme.carbs, label: "קלוריות פעילות", value: Int(k).formatted(), sub: "נשרפו בתנועה היום")
            }
            if let m = r.exerciseMin.last?.value {
                Tile(icon: "stopwatch.fill", color: Theme.lime, label: "דקות אימון", value: "\(Int(m))", sub: "היום")
            }
            if let f = r.flights, f > 0 {
                Tile(icon: "stairs", color: Theme.protein, label: "קומות", value: "\(Int(f))", sub: "עלית היום")
            }
        }
    }

    // MARK: Steps

    private func stepsCard(_ r: HealthReport) -> some View {
        let week = r.week
        let avg = HealthReport.average(week) ?? 0
        return Card {
            HStack(alignment: .firstTextBaseline) {
                SectionTitle("צעדים השבוע")
                Spacer()
                Text("ממוצע \(Int(avg).formatted())").font(.system(size: 14, weight: .semibold).monospacedDigit()).foregroundStyle(Theme.fg2)
            }
            Chart {
                ForEach(week) { d in
                    BarMark(x: .value("יום", d.date, unit: .day), y: .value("צעדים", d.value))
                        .foregroundStyle(d.value >= stepGoal ? Theme.lime : Theme.lime.opacity(0.45))
                        .cornerRadius(6)
                }
                RuleMark(y: .value("יעד", stepGoal))
                    .foregroundStyle(Theme.fg3).lineStyle(StrokeStyle(lineWidth: 1, dash: [4]))
                    .annotation(position: .top, alignment: .leading) {
                        Text("יעד").font(.system(size: 11)).foregroundStyle(Theme.fg3)
                    }
            }
            .chartXAxis {
                AxisMarks(values: .stride(by: .day)) { v in
                    AxisValueLabel {
                        if let d = v.as(Date.self) { Text(Clock.weekdaysShort[Calendar.current.component(.weekday, from: d) - 1]) }
                    }
                }
            }
            .frame(height: 180)
            .chartReveal(bars: true)
        }
    }

    // MARK: Heart

    private func heartTodayCard(_ r: HealthReport) -> some View {
        let lo = r.hrToday.map(\.min).min()
        let hi = r.hrToday.map(\.max).max()
        return Card {
            HStack(alignment: .firstTextBaseline) {
                SectionTitle("דופק היום")
                Spacer()
                if let lo, let hi {
                    Text("\(Int(lo))–\(Int(hi))").font(.system(size: 20, weight: .bold).monospacedDigit())
                        .environment(\.layoutDirection, .leftToRight)
                    Text("פעימות לדקה").font(.system(size: 12)).foregroundStyle(Theme.fg2)
                }
            }
            if !r.hrToday.isEmpty {
                Chart {
                    ForEach(r.hrToday) { h in
                        BarMark(x: .value("שעה", h.hour, unit: .hour), yStart: .value("מינימום", h.min), yEnd: .value("מקסימום", h.max), width: .ratio(0.45))
                            .foregroundStyle(Theme.fat.gradient)
                            .cornerRadius(4)
                    }
                    if let last = r.latestHR {
                        PointMark(x: .value("שעה", last.at), y: .value("דופק", last.bpm))
                            .foregroundStyle(.white).symbolSize(40)
                    }
                }
                .chartXAxis { AxisMarks(values: .stride(by: .hour, count: 4)) { _ in AxisGridLine(); AxisValueLabel(format: .dateTime.hour(.twoDigits(amPM: .omitted))) } }
                .chartYScale(domain: .automatic(includesZero: false))
                .frame(height: 170)
                .chartReveal(bars: true)
            }
            if let w = r.walkingHR {
                Text("דופק ממוצע בהליכה: \(Int(w)) פעימות לדקה").font(.system(size: 13)).foregroundStyle(Theme.fg2)
            }
        }
    }

    private func trendCard(title: String, unit: String, values: [DayValue], color: Color, lowerIsBetter: Bool, note: String) -> some View {
        let recent = HealthReport.average(Array(values.suffix(7)))
        let lo = (values.map(\.value).min() ?? 0), hi = (values.map(\.value).max() ?? 1)
        let pad = max(2, (hi - lo) * 0.25)
        let floor = max(0, lo - pad)
        return Card {
            HStack(alignment: .firstTextBaseline) {
                SectionTitle(title)
                Spacer()
                if let recent {
                    Text("\(Int(recent.rounded()))").font(.system(size: 20, weight: .bold).monospacedDigit())
                    Text(unit).font(.system(size: 12)).foregroundStyle(Theme.fg2)
                }
            }
            Chart {
                ForEach(values) { d in
                    LineMark(x: .value("יום", d.date, unit: .day), y: .value(title, d.value))
                        .foregroundStyle(color).interpolationMethod(.monotone)
                    AreaMark(x: .value("יום", d.date, unit: .day), yStart: .value("בסיס", floor), yEnd: .value(title, d.value))
                        .foregroundStyle(LinearGradient(colors: [color.opacity(0.25), .clear], startPoint: .top, endPoint: .bottom))
                        .interpolationMethod(.monotone)
                }
            }
            .chartYScale(domain: floor...(hi + pad))
            .chartXAxis { AxisMarks(values: .stride(by: .day, count: 7)) { _ in AxisGridLine(); AxisValueLabel(format: .dateTime.day().month(.defaultDigits)) } }
            .frame(height: 140)
            .chartReveal()
            Text("ממוצע 7 הימים האחרונים. \(note)").font(.system(size: 13)).foregroundStyle(Theme.fg2)
        }
    }

    // MARK: Sleep, fitness, vitals

    private func sleepCard(_ r: HealthReport) -> some View {
        Card {
            HStack(alignment: .firstTextBaseline) {
                SectionTitle("שינה")
                Spacer()
                if let avg = HealthReport.average(r.sleep) {
                    Text(avg.formatted(.number.precision(.fractionLength(1)))).font(.system(size: 20, weight: .bold).monospacedDigit())
                    Text("שעות בממוצע").font(.system(size: 12)).foregroundStyle(Theme.fg2)
                }
            }
            Chart {
                ForEach(r.sleep) { d in
                    BarMark(x: .value("לילה", d.date, unit: .day), y: .value("שעות", d.value))
                        .foregroundStyle(d.value >= sleepGoal - 0.25 ? Theme.protein : Theme.protein.opacity(0.45))
                        .cornerRadius(6)
                }
                RuleMark(y: .value("יעד", sleepGoal)).foregroundStyle(Theme.fg3).lineStyle(StrokeStyle(lineWidth: 1, dash: [4]))
            }
            .chartXAxis {
                AxisMarks(values: .stride(by: .day)) { v in
                    AxisValueLabel {
                        if let d = v.as(Date.self) { Text(Clock.weekdaysShort[Calendar.current.component(.weekday, from: d) - 1]) }
                    }
                }
            }
            .frame(height: 150)
            .chartReveal(bars: true)
        }
    }

    private func vo2Card(_ r: HealthReport) -> some View {
        let last = r.vo2max.last!.value
        let first = r.vo2max.first!.value
        let diff = last - first
        return Card {
            HStack(alignment: .firstTextBaseline) {
                SectionTitle("כושר אירובי (VO2 max)")
                Spacer()
                Text(last.formatted(.number.precision(.fractionLength(1)))).font(.system(size: 20, weight: .bold).monospacedDigit())
            }
            Text("כמה חמצן הגוף מנצל במאמץ, במ״ל לק״ג לדקה. השעון מעריך אותו בהליכות וריצות בחוץ." +
                 (r.vo2max.count >= 2 && abs(diff) >= 0.3 ? " \(diff > 0 ? "עלה" : "ירד") ב-\(abs(diff).formatted(.number.precision(.fractionLength(1)))) בחצי השנה האחרונה." : ""))
                .font(.system(size: 13)).foregroundStyle(Theme.fg2)
        }
    }

    @ViewBuilder private func vitalsCard(_ r: HealthReport) -> some View {
        if r.spo2 != nil || r.respiratory != nil {
            Card {
                SectionTitle("מדדים נוספים")
                HStack(spacing: 12) {
                    if let s = r.spo2 {
                        Tile(icon: "lungs.fill", color: Theme.water, label: "חמצן בדם", value: "\(s.formatted(.number.precision(.fractionLength(0))))%", sub: "ממוצע השבוע")
                    }
                    if let b = r.respiratory {
                        Tile(icon: "wind", color: Theme.protein, label: "קצב נשימה", value: b.formatted(.number.precision(.fractionLength(1))), sub: "נשימות לדקה בשינה")
                    }
                }
            }
        }
    }
}

private struct Tile: View {
    var icon: String
    var color: Color
    var label: String
    var value: String
    var sub: String
    var progress: Double? = nil

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack(spacing: 6) {
                Image(systemName: icon).font(.system(size: 13, weight: .semibold)).foregroundStyle(color)
                Text(label).font(.system(size: 13)).foregroundStyle(Theme.fg2)
            }
            Text(value).font(.system(size: 26, weight: .bold, design: .rounded).monospacedDigit()).lineLimit(1).minimumScaleFactor(0.6)
            if let progress {
                GeometryReader { g in
                    ZStack(alignment: .leading) {
                        Capsule().fill(Theme.s3)
                        Capsule().fill(color).frame(width: max(6, g.size.width * min(1, progress)))
                    }
                }
                .frame(height: 6)
            }
            Text(sub).font(.system(size: 12)).foregroundStyle(Theme.fg3).lineLimit(1).minimumScaleFactor(0.8)
        }
        .frame(maxWidth: .infinity, minHeight: 112, alignment: .topLeading)
        .padding(14)
        .background(Theme.s1, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 18, style: .continuous).stroke(Theme.line))
    }
}
