import Charts
import SwiftUI

/// Smoking: a gradual reduction plan (or quitting at once), today's count against the
/// allowance, time without a cigarette, money saved, health milestones, and help through
/// a craving.
struct SmokingView: View {
    @State private var s = SmokeStore.state
    @State private var craving = false
    @State private var editing = false
    @State private var confirmStop = false
    @Environment(\.scenePhase) private var phase

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                if s.enabled { tracker } else { SmokeSetup(initial: s) { new in save(new) } }
            }
            .padding(16)
        }
        .background(ScreenBackground())
        .navigationTitle("עישון")
        .toolbar {
            if s.enabled {
                ToolbarItem(placement: .primaryAction) {
                    Menu {
                        Button { editing = true } label: { Label("עריכת התוכנית", systemImage: "slider.horizontal.3") }
                        Button(role: .destructive) { confirmStop = true } label: { Label("הפסקת המעקב", systemImage: "xmark.circle") }
                    } label: { Image(systemName: "ellipsis.circle") }
                }
            }
        }
        .sheet(isPresented: $craving) { CravingSheet { beaten in if beaten { change { $0.cravingsBeaten.append(Date()) } } } }
        .sheet(isPresented: $editing) {
            NavigationStack { ScrollView { SmokeSetup(initial: s, editing: true) { new in save(new); editing = false }.padding(16) }.background(ScreenBackground()) }
        }
        .alert("להפסיק את מעקב העישון?", isPresented: $confirmStop) {
            Button("הפסקה", role: .destructive) { change { $0.enabled = false } }
            Button("ביטול", role: .cancel) {}
        } message: { Text("ההיסטוריה נשמרת, ואפשר להפעיל שוב בכל רגע.") }
        .onAppear { s = SmokeStore.state }
        .onChange(of: phase) { _, p in if p == .active { s = SmokeStore.state } }
    }

    // MARK: Tracking

    @ViewBuilder private var tracker: some View {
        let count = s.count(), limit = s.limit()
        Card {
            HStack(spacing: 18) {
                ZStack {
                    Circle().stroke(Theme.s3, lineWidth: 12)
                    Circle().trim(from: 0, to: limit > 0 ? min(1, Double(count) / Double(limit)) : (count > 0 ? 1 : 0))
                        .stroke(count > limit ? Theme.danger : Theme.lime, style: StrokeStyle(lineWidth: 12, lineCap: .round))
                        .rotationEffect(.degrees(-90))
                        .animation(.spring(duration: 0.6), value: count)
                    VStack(spacing: 0) {
                        CountingText(value: Double(count)).font(.system(size: 34, weight: .bold, design: .rounded).monospacedDigit())
                        Text("מתוך \(limit)").font(.system(size: 13)).foregroundStyle(Theme.fg2)
                    }
                }
                .frame(width: 120, height: 120)
                .environment(\.layoutDirection, .leftToRight)
                VStack(alignment: .leading, spacing: 6) {
                    Text(s.mode == .quit ? "יעד: אפס סיגריות" : "היעד להיום: עד \(limit)").font(.system(size: 15, weight: .semibold))
                    Text(count > limit ? "עברת את היעד היום. מחר מתחילים מחדש." : count == limit && limit > 0 ? "הגעת ליעד. נסה לעצור כאן." : "נשארו \(limit - count) עד סוף היום")
                        .font(.system(size: 13)).foregroundStyle(count > limit ? Theme.danger : Theme.fg2)
                    TimelineView(.periodic(from: .now, by: 1)) { tl in
                        VStack(alignment: .leading, spacing: 0) {
                            Text("בלי סיגריה").font(.system(size: 12)).foregroundStyle(Theme.fg3)
                            Text(Self.span(tl.date.timeIntervalSince(s.smokeFreeSince)))
                                .font(.system(size: 20, weight: .bold, design: .rounded).monospacedDigit()).foregroundStyle(Theme.lime)
                        }
                    }
                }
            }
            HStack(spacing: 10) {
                Button { craving = true } label: { Label("יש לי חשק", systemImage: "wind") }.buttonStyle(.primary)
                Button {
                    Haptics.tap()
                    change { $0.logs.append(Date()) }
                    AppToast.show("סיגריה נרשמה", undo: { SmokeStore.undoLast(); s = SmokeStore.state; syncOthers() })
                } label: { Label("סימנתי סיגריה", systemImage: "plus") }.buttonStyle(.secondary)
            }
        }

        LazyVGrid(columns: [GridItem(.flexible(), spacing: 10), GridItem(.flexible(), spacing: 10)], spacing: 10) {
            tile(s.saved, "₪ נחסכו", Theme.lime) { Int($0).formatted() }
            tile(Double(s.notSmoked), "סיגריות שלא עישנת", Theme.fg) { Int($0).formatted() }
            tile(Double(s.streak), "ימים ברצף ביעד", Theme.carbs) { "\(Int($0))" }
            tile(Double(s.cravingsBeaten.count), "חשקים שעברו", Theme.water) { "\(Int($0))" }
        }

        history
        milestones
        if s.mode == .reduce { planCard }
    }

    private var history: some View {
        let cal = Calendar.current
        let days = (0..<14).map { cal.date(byAdding: .day, value: -13 + $0, to: cal.startOfDay(for: Date()))! }
        return Card {
            SectionTitle("14 הימים האחרונים")
            Chart {
                ForEach(days, id: \.self) { d in
                    BarMark(x: .value("יום", d, unit: .day), y: .value("סיגריות", s.count(on: d)))
                        .foregroundStyle(d >= cal.startOfDay(for: s.start) && s.count(on: d) > s.limit(on: d) ? Theme.danger : Theme.lime)
                        .cornerRadius(5)
                    if d >= cal.startOfDay(for: s.start) {
                        LineMark(x: .value("יום", d, unit: .day), y: .value("יעד", s.limit(on: d)))
                            .foregroundStyle(Theme.fg3).lineStyle(StrokeStyle(lineWidth: 1.5, dash: [4])).interpolationMethod(.stepCenter)
                    }
                }
            }
            .chartXAxis { AxisMarks(values: .stride(by: .day, count: 3)) { _ in AxisValueLabel(format: .dateTime.day().month(.defaultDigits)) } }
            .frame(height: 150)
            .chartReveal(bars: true)
            Text("עמודה אדומה: מעל היעד של אותו יום. הקו המקווקו הוא היעד.").font(.system(size: 12)).foregroundStyle(Theme.fg3)
        }
    }

    private var milestones: some View {
        Card {
            SectionTitle("מה הגוף מרוויח")
            TimelineView(.periodic(from: .now, by: 30)) { tl in
                let t = tl.date.timeIntervalSince(s.smokeFreeSince)
                VStack(alignment: .leading, spacing: 10) {
                    ForEach(SmokeState.milestones, id: \.0) { m in
                        let done = t >= m.0
                        HStack(alignment: .top, spacing: 10) {
                            Image(systemName: done ? "checkmark.circle.fill" : "circle").foregroundStyle(done ? Theme.lime : Theme.fg3)
                            VStack(alignment: .leading, spacing: 4) {
                                Text(m.1).font(.system(size: 14, weight: done ? .semibold : .regular)).foregroundStyle(done ? Theme.fg : Theme.fg2)
                                Text("אחרי " + Self.span(m.0, rough: true)).font(.system(size: 12)).foregroundStyle(Theme.fg3)
                                if !done, s.nextMilestone(now: tl.date)?.0 == m.0 {
                                    ProgressBar(value: t, target: m.0, color: Theme.lime)
                                }
                            }
                        }
                    }
                }
            }
            Text("לפי ארגון הבריאות העולמי. הזמנים נספרים מהסיגריה האחרונה.").font(.system(size: 11)).foregroundStyle(Theme.fg3)
        }
    }

    private var planCard: some View {
        let cal = Calendar.current
        return Card {
            SectionTitle("התוכנית")
            ForEach(0..<s.weeks, id: \.self) { w in
                let d = cal.date(byAdding: .day, value: w * 7, to: s.start)!
                let now = Date() >= d && Date() < cal.date(byAdding: .day, value: 7, to: d)!
                HStack {
                    Text("שבוע \(w + 1)").font(.system(size: 14, weight: now ? .bold : .regular))
                    Spacer()
                    Text("עד \(s.limit(on: d)) ביום").font(.system(size: 14).monospacedDigit()).foregroundStyle(now ? Theme.lime : Theme.fg2)
                }
            }
            HStack { Text("אחרי זה").font(.system(size: 14, weight: .semibold)); Spacer(); Text("0, בלי עישון").foregroundStyle(Theme.lime) }
        }
    }

    private func tile(_ v: Double, _ label: String, _ color: Color, _ f: @escaping (Double) -> String) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            CountingText(value: v, format: f).font(.system(size: 26, weight: .bold, design: .rounded).monospacedDigit()).foregroundStyle(color)
            Text(label).font(.system(size: 13)).foregroundStyle(Theme.fg2)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(14)
        .background(Theme.s1, in: RoundedRectangle(cornerRadius: Theme.rCard, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: Theme.rCard, style: .continuous).stroke(Theme.line))
    }

    // MARK: Changes

    private func change(_ f: (inout SmokeState) -> Void) {
        SmokeStore.update(f)
        s = SmokeStore.state
        syncOthers()
    }

    private func save(_ new: SmokeState) {
        SmokeStore.update { $0 = new }
        s = SmokeStore.state
        syncOthers()
    }

    /// The watch shows today's count too.
    private func syncOthers() {
        if let summary = WidgetSummary.load() { WatchBridge.shared.send(summary) }
    }

    static func span(_ t: TimeInterval, rough: Bool = false) -> String {
        let t = max(0, Int(t))
        let d = t / 86_400, h = (t % 86_400) / 3600, m = (t % 3600) / 60, sec = t % 60
        if rough {
            if d >= 365 { return "שנה" }
            if d >= 1 { return d == 1 ? "יום" : "\(d) ימים" }
            if h >= 1 { return h == 1 ? "שעה" : "\(h) שעות" }
            return "\(m) דקות"
        }
        if d > 0 { return "\(d) ימים \(h) שע׳" }
        return String(format: "%d:%02d:%02d", h, m, sec)
    }
}

/// Toasts from views that do not hold the store.
@MainActor
enum AppToast {
    static weak var store: AppStore?
    static func show(_ text: String, undo: (() -> Void)? = nil) {
        store?.show(.info, text, actionLabel: undo == nil ? nil : "ביטול", action: undo)
    }
}

// MARK: - Setup

struct SmokeSetup: View {
    var initial: SmokeState
    var editing = false
    var onSave: (SmokeState) -> Void
    @State private var s = SmokeState()

    var body: some View {
        VStack(alignment: .leading, spacing: 18) {
            if !editing {
                VStack(alignment: .leading, spacing: 6) {
                    Image(systemName: "smoke").font(.system(size: 34)).foregroundStyle(Theme.lime)
                    Text("מפחיתים בקצב שלך").font(.system(size: 24, weight: .bold))
                    Text("מסמנים כל סיגריה (גם מהווידג׳ט ומהשעון), והיעד היומי יורד פעם בשבוע עד אפס. בלי שיפוטיות: יום קשה לא מוחק את ההתקדמות.")
                        .font(.system(size: 15)).foregroundStyle(Theme.fg2)
                }
            }
            Picker("מסלול", selection: $s.mode) {
                Text("הפחתה הדרגתית").tag(SmokeState.Mode.reduce)
                Text("הפסקה מהיום").tag(SmokeState.Mode.quit)
            }
            .pickerStyle(.segmented)
            Card {
                Stepper("כמה סיגריות ביום היום: \(s.baseline)", value: $s.baseline, in: 1...60)
                if s.mode == .reduce {
                    Stepper("להגיע לאפס תוך \(s.weeks) שבועות", value: $s.weeks, in: 2...16)
                    Text("השבוע הראשון: עד \(SmokeState(mode: .reduce, baseline: s.baseline, start: Date(), weeks: s.weeks).limit()) ביום.")
                        .font(.system(size: 13)).foregroundStyle(Theme.lime)
                }
            }
            Card {
                Stepper("סיגריות בחפיסה: \(s.perPack)", value: $s.perPack, in: 10...40)
                HStack {
                    Text("מחיר חפיסה")
                    Spacer()
                    TextField("₪", value: $s.packPrice, format: .number).keyboardType(.decimalPad).multilineTextAlignment(.leading).frame(width: 70)
                    Text("₪")
                }
            }
            Button {
                var new = s
                new.enabled = true
                if !editing || new.mode != initial.mode || new.weeks != initial.weeks || new.baseline != initial.baseline { new.start = editing ? initial.start : Date() }
                if !editing { new.start = Date() }
                onSave(new)
                Haptics.success()
            } label: { Text(editing ? "שמירה" : "התחלה") }
            .buttonStyle(.primary)
        }
        .onAppear { s = initial }
    }
}

// MARK: - Craving

/// Two minutes of paced breathing; most cravings pass within a few minutes.
struct CravingSheet: View {
    var onDone: (Bool) -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var start = Date()
    @State private var finished = false
    private let total: TimeInterval = 120
    private let tips = ["שתה כוס מים קרים", "צא להליכה קצרה", "לעיסת מסטיק או גזר", "שלח הודעה לחבר", "שטוף פנים במים קרים"]

    var body: some View {
        VStack(spacing: 22) {
            Text("החשק יעבור בעוד כמה דקות").font(.system(size: 22, weight: .bold)).multilineTextAlignment(.center).padding(.top, 30)
            TimelineView(.animation(minimumInterval: 1.0 / 30)) { tl in
                let t = tl.date.timeIntervalSince(start)
                // 4 in, 2 hold, 6 out.
                let c = t.truncatingRemainder(dividingBy: 12)
                let (label, scale): (String, Double) = c < 4 ? ("שאיפה", 0.55 + 0.45 * c / 4) : c < 6 ? ("החזקה", 1) : ("נשיפה", 1 - 0.45 * (c - 6) / 6)
                VStack(spacing: 18) {
                    ZStack {
                        Circle().fill(Theme.water.opacity(0.12)).frame(width: 240, height: 240)
                        Circle().fill(RadialGradient(colors: [Theme.water, Theme.water.opacity(0.25)], center: .center, startRadius: 10, endRadius: 120))
                            .frame(width: 240, height: 240).scaleEffect(scale)
                        Text(label).font(.system(size: 24, weight: .semibold)).foregroundStyle(Theme.limeInk)
                    }
                    Text(Segment.clock(max(0, Int(total - t)))).font(.system(size: 18, weight: .semibold).monospacedDigit()).foregroundStyle(Theme.fg2)
                }
                .onChange(of: t >= total) { _, over in if over { finished = true; Haptics.success() } }
            }
            Text("בינתיים: " + tips[Int(start.timeIntervalSince1970) % tips.count]).font(.system(size: 15)).foregroundStyle(Theme.fg2)
            Spacer()
            VStack(spacing: 10) {
                Button { onDone(true); dismiss() } label: { Label("עבר לי, לא עישנתי", systemImage: "checkmark") }.buttonStyle(.primary)
                Button("סגירה") { onDone(false); dismiss() }.buttonStyle(.secondary)
            }
            .padding(.horizontal, 16)
        }
        .padding(16)
        .background(ScreenBackground())
        .presentationDetents([.large])
    }
}

/// On the home screen when tracking is on: today's count, time without, and a quick +.
struct SmokeHomeCard: View {
    @State private var s = SmokeStore.state
    @Environment(\.scenePhase) private var phase

    var body: some View {
        if s.enabled {
            let count = s.count(), limit = s.limit()
            NavigationLink { SmokingView() } label: {
                Card {
                    HStack(spacing: 12) {
                        Image(systemName: "smoke.fill").font(.system(size: 18)).foregroundStyle(count > limit ? Theme.danger : Theme.lime)
                            .frame(width: 40, height: 40).background(Theme.s3, in: Circle())
                        VStack(alignment: .leading, spacing: 2) {
                            Text("עישון היום \u{2066}\(count)/\(limit)\u{2069}").font(.system(size: 16, weight: .semibold))
                                .foregroundStyle(count > limit ? Theme.danger : Theme.fg)
                            TimelineView(.periodic(from: .now, by: 60)) { tl in
                                Text("בלי סיגריה " + SmokingView.span(tl.date.timeIntervalSince(s.smokeFreeSince), rough: true))
                                    .font(.system(size: 13)).foregroundStyle(Theme.fg2)
                            }
                        }
                        Spacer(minLength: 0)
                        Button {
                            Haptics.tap()
                            SmokeStore.log()
                            s = SmokeStore.state
                            AppToast.show("סיגריה נרשמה", undo: { SmokeStore.undoLast(); s = SmokeStore.state })
                        } label: {
                            Image(systemName: "plus").font(.system(size: 16, weight: .bold)).frame(width: 40, height: 40)
                                .background(Theme.s3, in: Circle())
                        }
                        .buttonStyle(.plain)
                        .accessibilityLabel("סימון סיגריה")
                    }
                }
            }
            .buttonStyle(.plain)
            .onChange(of: phase) { _, p in if p == .active { s = SmokeStore.state } }
            .onAppear { s = SmokeStore.state }
        } else {
            Color.clear.frame(height: 0).onAppear { s = SmokeStore.state }
        }
    }
}
