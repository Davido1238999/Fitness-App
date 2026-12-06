import SwiftUI
import UserNotifications

@main
struct FitflowApp: App {
    @State private var app = AppStore()
    @Environment(\.scenePhase) private var phase

    init() {
        // Registered at every launch, including the background launches HealthKit makes for new samples.
        Health.shared.startBackgroundUpdates()
        UNUserNotificationCenter.current().delegate = NotificationHandler.shared
        Notifications.registerCategories()
        WatchBridge.shared.start()
        #if DEBUG
        if ProcessInfo.processInfo.arguments.contains("-progressionDump") { PlanBuilder.dump() }
        if ProcessInfo.processInfo.arguments.contains("-smokeSample") { SmokeStore.state = .sample }
        if ProcessInfo.processInfo.arguments.contains("-weeklySelfTest") { WeeklyReviewDebug.selfTest() }
        if ProcessInfo.processInfo.arguments.contains("-flexSelfTest") { FlexBuilder.selfTest() }
        if ProcessInfo.processInfo.arguments.contains("-weeklyUnseen") { UserDefaults.standard.removeObject(forKey: WeeklyReview.seenKey) }
        #endif
    }

    /// Debug builds only: `-paywallPreview` / `-mealPhotoPreview` open straight onto that screen, for screenshots.
    @ViewBuilder private var rootView: some View {
        #if DEBUG
        if ProcessInfo.processInfo.arguments.contains("-paywallPreview") { PaywallView() }
        else if ProcessInfo.processInfo.arguments.contains("-mealPhotoPreview") { MealPhotoSheet { _ in } }
        else if ProcessInfo.processInfo.arguments.contains("-coachPreview") { CoachView().onAppear { CoachStore.shared.loadDemo() } }
        else if ProcessInfo.processInfo.arguments.contains("-coachIntroPreview") { CoachView() }
        else if ProcessInfo.processInfo.arguments.contains("-livePreview") { LivePreview() }
        else if ProcessInfo.processInfo.arguments.contains("-planBuilderPreview") { PlanBuilderView() }
        else if let i = ProcessInfo.processInfo.arguments.firstIndex(of: "-pagePreview") { DebugPage(name: ProcessInfo.processInfo.arguments[i + 1]) }
        else if let i = ProcessInfo.processInfo.arguments.firstIndex(of: "-onboardPreview") { ZStack { ScreenBackground(); OnboardingView(step: Int(ProcessInfo.processInfo.arguments[i + 1]) ?? 0) } }
        else if ProcessInfo.processInfo.arguments.contains("-smokePreview") { NavigationStack { SmokingView() } }
        else if ProcessInfo.processInfo.arguments.contains("-mealRemindersPreview") { RemindersPreview() }
        else if ProcessInfo.processInfo.arguments.contains("-widgetPreview") { WidgetGallery() }
        else if ProcessInfo.processInfo.arguments.contains("-healthPreview") { NavigationStack { HealthDashboard(preview: .sample) } }
        else { RootView() }
        #else
        RootView()
        #endif
    }

    var body: some Scene {
        WindowGroup {
            rootView
                .environment(app)
                .environment(\.layoutDirection, .rightToLeft)
                .environment(\.locale, Locale(identifier: "he_IL"))
                .preferredColorScheme(.dark)
                .tint(Theme.lime)
                .task { AppToast.store = app; await app.start() }
                .task { await Subscriptions.shared.start() }
                .onReceive(NotificationCenter.default.publisher(for: NotificationHandler.applyNow)) { _ in
                    if app.phase == .ready { app.applyWidgetActions() }
                }
                .onChange(of: phase) { _, p in
                    if p == .background, app.phase == .ready { WidgetBridge.update(app.data) }
                    if p == .active, app.phase == .ready { app.applyWidgetActions() }
                    if p == .active, app.phase == .ready {
                        Task {
                            await app.reload()
                            await Health.shared.sync(into: app)
                        }
                    }
                }
        }
    }
}

struct RootView: View {
    @Environment(AppStore.self) private var app

    var body: some View {
        ZStack(alignment: .bottom) {
            ScreenBackground()
            switch app.phase {
            case .loading:
                ProgressView().controlSize(.large)
            case .needsAuth:
                AuthView()
            case .failed(let msg):
                VStack(spacing: 16) {
                    EmptyState(icon: "wifi.exclamationmark", title: "לא הצלחתי לטעון את הנתונים", text: msg)
                    Button("נסה שוב") { Task { await app.reload() } }.buttonStyle(.primary).padding(.horizontal, 40)
                    Button("עבוד על המכשיר בלבד") { Task { await app.configureCloud(nil) } }.buttonStyle(.secondary)
                }
                .padding()
            case .ready:
                if app.profile == nil { OnboardingView() } else { MainTabs() }
            }
            if let t = app.toast { ToastView(toast: t).padding(.bottom, 90).transition(.move(edge: .bottom).combined(with: .opacity)) }
        }
        .animation(.spring(duration: 0.3), value: app.toast?.id)
        .foregroundStyle(Theme.fg)
    }
}

struct ToastView: View {
    @Environment(AppStore.self) private var app
    var toast: Toast
    var body: some View {
        HStack(spacing: 12) {
            Image(systemName: toast.kind == .error ? "exclamationmark.triangle.fill" : toast.kind == .success ? "checkmark.circle.fill" : "info.circle.fill")
                .foregroundStyle(toast.kind == .error ? Theme.danger : Theme.lime)
            Text(toast.text).font(.system(size: 15)).lineLimit(3)
            Spacer(minLength: 0)
            if let label = toast.actionLabel, let action = toast.action {
                Button(label) { action(); app.toast = nil }.font(.system(size: 15, weight: .semibold)).foregroundStyle(Theme.lime)
            }
        }
        .padding(14)
        .background(Theme.s3, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 16, style: .continuous).stroke(Theme.line))
        .padding(.horizontal, 16)
        .onTapGesture { app.toast = nil }
    }
}

struct MainTabs: View {
    @Environment(AppStore.self) private var app
    @State private var tab = MainTabs.startTab
    /// Debug: -tab N opens on a given tab (for screenshots).
    static var startTab: Int {
        let a = ProcessInfo.processInfo.arguments
        if let i = a.firstIndex(of: "-tab"), i + 1 < a.count, let n = Int(a[i + 1]) { return n }
        return 0
    }
    @State private var showLive = false
    @State private var showPaywall = false
    @State private var showSupps = false
    @State private var showWeekly = false
    @State private var quickAdd: String?     // scan | photo, opened from a widget
    @Environment(\.scenePhase) private var scenePhase

    /// Opens the screen a widget button asked for (PendingRoute, set by OpenFitflowIntent).
    private func followWidgetRoute() {
        guard let route = PendingRoute.take() else { return }
        app.applyWidgetActions()
        switch route {
        case "workout":
            if app.data.openSession == nil { app.startWorkout(app.data.workoutFor(Clock.today())) }
            showLive = true
        case "meals": tab = 1
        case "scan", "photo": tab = 1; quickAdd = route
        case "coach": showWeekly = false; tab = 2
        case "supplements": showSupps = true
        case "weekly":
            // Not over a live workout or its summary: keep the route until that screen closes.
            if showLive || app.finishedSession != nil { PendingRoute.set(route); return }
            tab = 0
            let busy = showSupps || showPaywall || quickAdd != nil
            showSupps = false; showPaywall = false; quickAdd = nil
            if busy {
                // Let the open sheet finish dismissing, or SwiftUI refuses the new one.
                Task { try? await Task.sleep(for: .milliseconds(700)); showWeekly = true }
            } else {
                showWeekly = true
            }
        case "coach:checkin":
            showWeekly = false
            tab = 2
            Task { await CoachStore.shared.checkin(app: app) }
        default:
            if route.hasPrefix("coach:ask:") {
                showWeekly = false
                tab = 2
                let q = String(route.dropFirst("coach:ask:".count))
                Task { await CoachStore.shared.send(q, app: app) }
            }
        }
    }

    var body: some View {
        TabView(selection: $tab) {
            HomeView(openLive: { showLive = true }, openCoach: { tab = 2 }).tabItem { Label("היום", systemImage: "sun.max") }.tag(0)
            NutritionView().tabItem { Label("תזונה", systemImage: "fork.knife") }.tag(1)
            CoachView().tabItem { Label("מאמן", systemImage: "sparkles") }.tag(2)
            WorkoutsView(openLive: { showLive = true }).tabItem { Label("אימונים", systemImage: "dumbbell") }.tag(3)
            ProgressScreen().tabItem { Label("התקדמות", systemImage: "chart.line.uptrend.xyaxis") }.tag(4)
        }
        .fullScreenCover(isPresented: $showLive) { LiveWorkoutView() }
        .onChange(of: showLive) { _, live in if !live { followWidgetRoute() } }
        .onChange(of: app.finishedSession == nil) { _, closed in if closed { followWidgetRoute() } }
        .sheet(item: Binding(get: { app.finishedSession }, set: { app.finishedSession = $0 })) { ref in
            WorkoutSummaryView(sessionId: ref.id)
        }
        .sheet(isPresented: $showPaywall) { PaywallView() }
        .sheet(isPresented: $showSupps) { NavigationStack { SupplementsView() } }
        .sheet(isPresented: $showWeekly) { NavigationStack { WeeklyReviewView(presentedAsSheet: true) } }
        .sheet(isPresented: Binding(get: { quickAdd != nil }, set: { if !$0 { quickAdd = nil } })) {
            FoodPickerSheet(title: "מה אכלת?", onPick: { app.logExtraFood($0) }, startWith: quickAdd)
        }
        .onAppear(perform: followWidgetRoute)
        .onReceive(NotificationCenter.default.publisher(for: PendingRoute.notification)) { _ in followWidgetRoute() }
        .onChange(of: scenePhase) { _, p in if p == .active { followWidgetRoute() } }
        .task {
            // Offer the free trial once, right after onboarding.
            if !Subscriptions.shared.isPro && !UserDefaults.standard.bool(forKey: "fitflow.paywallOffered") {
                UserDefaults.standard.set(true, forKey: "fitflow.paywallOffered")
                try? await Task.sleep(for: .seconds(1.2))
                showPaywall = true
            }
        }
        #if DEBUG
        .task {
            if ProcessInfo.processInfo.arguments.contains("-weeklyDump") {
                try? await Task.sleep(for: .seconds(1))
                WeeklyReviewDebug.dump(app)
            }
            // -busyToday marks today as a busy day (15 min); -busyClear removes every busy-day row.
            if ProcessInfo.processInfo.arguments.contains("-busyToday") {
                // After the launch reload (becoming active reloads from disk).
                try? await Task.sleep(for: .seconds(2.5))
                app.setBusyDay(Clock.today(), minutes: 15, quiet: true)
            }
            // -busyDate <yyyy-MM-dd>: the same for another date (to check that day's reminders).
            if let i = ProcessInfo.processInfo.arguments.firstIndex(of: "-busyDate"), i + 1 < ProcessInfo.processInfo.arguments.count {
                try? await Task.sleep(for: .seconds(2.5))
                app.setBusyDay(ProcessInfo.processInfo.arguments[i + 1], minutes: 15, quiet: true)
            }
            if ProcessInfo.processInfo.arguments.contains("-busyClear") {
                try? await Task.sleep(for: .seconds(2.5))
                app.remove(\.daily_habits, .daily_habits, ids: app.data.daily_habits.filter { $0.habit == FlexStore.busyHabit }.map(\.id))
            }
        }
        #endif
        .task {
            #if DEBUG
            // Debug: -skipNotifPrompt keeps the permission alert off screenshots.
            if !ProcessInfo.processInfo.arguments.contains("-skipNotifPrompt") { _ = await Notifications.requestPermission() }
            #else
            _ = await Notifications.requestPermission()
            #endif
            await Notifications.reschedule(app.data)
            #if DEBUG
            if ProcessInfo.processInfo.arguments.contains("-notifDump") {
                // Let -busyToday / -busyClear land first.
                try? await Task.sleep(for: .seconds(4))
                await Notifications.reschedule(app.data)
                let ids = await UNUserNotificationCenter.current().pendingNotificationRequests()
                    .filter { $0.identifier.contains("supp") || $0.identifier.contains("weekly") || $0.identifier.contains("workout")
                        || $0.identifier.contains("-follow") }
                    .sorted { $0.identifier < $1.identifier }
                for r in ids {
                    let when = (r.trigger as? UNCalendarNotificationTrigger)?.nextTriggerDate().map { Clock.iso($0) } ?? "-"
                    NSLog("NOTIF %@ | %@ | %@ | %@", r.identifier, r.content.title, r.content.categoryIdentifier, when)
                }
                let authorized = await Notifications.isAuthorized()
                NSLog("NOTIF total=%d authorized=%d", ids.count, authorized ? 1 : 0)
                if !authorized {
                    // No permission (e.g. -skipNotifPrompt): list what would be scheduled instead.
                    let would = Notifications.preview(app.data)
                        .filter { $0.id.contains("supp") || $0.id.contains("weekly") || $0.id.contains("workout") || $0.id.contains("-follow") }
                        .sorted { $0.id < $1.id }
                    for r in would { NSLog("NOTIF-PREVIEW %@ | %@ | %@ | %@", r.id, r.title, r.body, Clock.iso(r.date)) }
                    NSLog("NOTIF-PREVIEW total=%d", would.count)
                }
            }
            #endif
            await Health.shared.sync(into: app)
        }
    }
}

// MARK: - Onboarding

struct OnboardingView: View {
    @Environment(AppStore.self) private var app
    @State var step = 0
    @State private var name = ""
    @State private var height = 175
    @State private var weight = 75.0
    @State private var goal: String?
    @State private var showCloud = false
    @FocusState private var nameFocused: Bool

    private let goals: [(String, String)] = [("muscle_gain", "בניית שריר"), ("strength", "כוח"), ("fat_loss", "ירידה בשומן"),
                                             ("recomp", "חיטוב"), ("endurance", "סיבולת")]
    private var canNext: Bool { step != 0 || !name.trimmingCharacters(in: .whitespaces).isEmpty }

    var body: some View {
        VStack(spacing: 0) {
            HStack(spacing: 4) {
                ForEach(0..<4, id: \.self) { i in
                    Capsule().fill(i <= step ? Theme.lime : Color.white.opacity(0.15)).frame(height: 4)
                }
            }
            .padding(.horizontal, 24).padding(.top, 12)
            .animation(.spring(duration: 0.4), value: step)

            VStack(spacing: 8) {
                Text(["איך לקרוא לך?", "מה הגובה שלך?", "מה המשקל שלך היום?", "מה המטרה שלך?"][step])
                    .font(.system(size: 26, weight: .bold))
                Text(["תזונה, אימונים והתקדמות במקום אחד.", "עוזר לחשב יעדים מדויקים יותר.",
                      "ממנו נמדוד את ההתקדמות לאורך הזמן.", "בוחרים כיוון, ואפשר לשנות בכל רגע."][step])
                    .font(.system(size: 15)).foregroundStyle(Theme.fg2).multilineTextAlignment(.center)
            }
            .padding(.top, 36).padding(.horizontal, 24)
            .id(step)
            .transition(.asymmetric(insertion: .move(edge: .leading).combined(with: .opacity), removal: .opacity))

            Spacer()
            Group {
                switch step {
                case 0:
                    TextField("שם", text: $name)
                        .font(.system(size: 22, weight: .semibold)).multilineTextAlignment(.center)
                        .padding(.vertical, 16).padding(.horizontal, 20)
                        .background(Theme.s2, in: Capsule()).overlay(Capsule().stroke(.white.opacity(0.08)))
                        .focused($nameFocused).submitLabel(.next).onSubmit(next)
                        .padding(.horizontal, 32)
                case 1: WheelPicker(value: $height, range: 120...220, unit: "ס״מ")
                case 2: RulerPicker(value: $weight, range: 35...200, step: 0.1, unit: "ק״ג")
                default:
                    GoalChips(items: goals, selected: $goal).padding(.horizontal, 24)
                }
            }
            .id("c\(step)")
            .transition(.asymmetric(insertion: .move(edge: .leading).combined(with: .opacity), removal: .opacity))
            Spacer()

            HStack(spacing: 12) {
                if step > 0 {
                    Button { withAnimation(.spring(duration: 0.4)) { step -= 1 } } label: { Image(systemName: "arrow.right") }
                        .buttonStyle(CircleIconStyle(size: 50)).accessibilityLabel("חזרה")
                }
                Button(step == 3 ? "בוא נתחיל" : "הבא", action: next).buttonStyle(.primary).disabled(!canNext).opacity(canNext ? 1 : 0.5)
            }
            .padding(.horizontal, 24)
            if step == 0 {
                Button("יש לי כבר חשבון באתר") { showCloud = true }.font(.system(size: 15)).foregroundStyle(Theme.fg2).padding(.top, 14)
            }
        }
        .padding(.bottom, 16)
        .sheet(isPresented: $showCloud) { CloudSettingsView() }
        .onAppear { nameFocused = true }
    }

    private func next() {
        guard canNext else { return }
        Haptics.tap()
        if step < 3 { nameFocused = false; withAnimation(.spring(duration: 0.4)) { step += 1 }; return }
        app.createProfile(name: name.trimmingCharacters(in: .whitespaces))
        app.updateProfile {
            $0.height_cm = Double(height)
            $0.current_weight_kg = weight
            $0.goal = goal
        }
        let m = BodyMeasurement(id: newID(), user_id: app.userId, date: Clock.today(), weight_kg: weight, body_fat_pct: nil, waist_cm: nil,
                                chest_cm: nil, arm_cm: nil, thigh_cm: nil, notes: nil)
        app.saveMeasurement(m)
    }
}

/// Chips that wrap onto lines; one can be selected.
struct GoalChips: View {
    var items: [(String, String)]
    @Binding var selected: String?
    var body: some View {
        WrapLayout(spacing: 10) {
            ForEach(items, id: \.0) { key, label in
                Button { Haptics.tap(); selected = key } label: {
                    Text(label).font(.system(size: 15, weight: .semibold))
                        .padding(.horizontal, 18).padding(.vertical, 12)
                        .foregroundStyle(selected == key ? .white : Theme.fg2)
                        .background(selected == key ? AnyShapeStyle(LinearGradient(colors: [Theme.lime, Theme.accentDeep], startPoint: .top, endPoint: .bottom)) : AnyShapeStyle(Theme.s2), in: Capsule())
                        .overlay(Capsule().stroke(.white.opacity(selected == key ? 0 : 0.08)))
                        .scaleEffect(selected == key ? 1.05 : 1)
                        .animation(.spring(duration: 0.3, bounce: 0.5), value: selected)
                }
                .buttonStyle(.plain)
            }
        }
    }
}

/// Lays children out in rows, wrapping like text, each row centred.
struct WrapLayout: Layout {
    var spacing: CGFloat = 8
    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let rows = rows(proposal.width ?? 320, subviews)
        let h = rows.map { $0.map { subviews[$0].sizeThatFits(.unspecified).height }.max() ?? 0 }.reduce(0, +) + spacing * CGFloat(max(0, rows.count - 1))
        return CGSize(width: proposal.width ?? 320, height: h)
    }
    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        var y = bounds.minY
        for row in rows(bounds.width, subviews) {
            let sizes = row.map { subviews[$0].sizeThatFits(.unspecified) }
            let w = sizes.map(\.width).reduce(0, +) + spacing * CGFloat(row.count - 1)
            var x = bounds.minX + (bounds.width - w) / 2
            for (i, idx) in row.enumerated() {
                subviews[idx].place(at: CGPoint(x: x, y: y), proposal: ProposedViewSize(sizes[i]))
                x += sizes[i].width + spacing
            }
            y += (sizes.map(\.height).max() ?? 0) + spacing
        }
    }
    private func rows(_ width: CGFloat, _ subviews: Subviews) -> [[Int]] {
        var rows: [[Int]] = [[]]; var x: CGFloat = 0
        for i in subviews.indices {
            let w = subviews[i].sizeThatFits(.unspecified).width
            if x + w > width, !rows[rows.count - 1].isEmpty { rows.append([]); x = 0 }
            rows[rows.count - 1].append(i); x += w + spacing
        }
        return rows
    }
}
