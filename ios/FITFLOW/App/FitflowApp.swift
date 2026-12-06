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
            Theme.bg.ignoresSafeArea()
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
        case "coach": tab = 2
        case "coach:checkin":
            tab = 2
            Task { await CoachStore.shared.checkin(app: app) }
        default:
            if route.hasPrefix("coach:ask:") {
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
        .sheet(item: Binding(get: { app.finishedSession }, set: { app.finishedSession = $0 })) { ref in
            WorkoutSummaryView(sessionId: ref.id)
        }
        .sheet(isPresented: $showPaywall) { PaywallView() }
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
        .task {
            _ = await Notifications.requestPermission()
            await Notifications.reschedule(app.data)
            await Health.shared.sync(into: app)
        }
    }
}

// MARK: - Onboarding

struct OnboardingView: View {
    @Environment(AppStore.self) private var app
    @State private var name = ""
    @State private var showCloud = false

    var body: some View {
        VStack(alignment: .leading, spacing: 20) {
            Spacer()
            Text("FITFLOW").font(.system(size: 44, weight: .heavy)).foregroundStyle(Theme.lime)
            Text("תזונה, אימונים והתקדמות במקום אחד. התוכנית שלך נשארת שלך: האפליקציה לא משנה אותה בלי אישור.")
                .font(.system(size: 17)).foregroundStyle(Theme.fg2)
            Field(label: "איך לקרוא לך?", text: $name, placeholder: "שם")
            Button("בוא נתחיל") { app.createProfile(name: name.trimmingCharacters(in: .whitespaces)) }
                .buttonStyle(.primary).disabled(name.trimmingCharacters(in: .whitespaces).isEmpty)
            Button("יש לי כבר חשבון באתר") { showCloud = true }.buttonStyle(.secondary).frame(maxWidth: .infinity)
            Spacer()
        }
        .padding(24)
        .sheet(isPresented: $showCloud) { CloudSettingsView() }
    }
}
