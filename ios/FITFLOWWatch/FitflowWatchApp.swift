import SwiftUI

@main
struct FitflowWatchApp: App {
    var body: some Scene {
        WindowGroup {
            WatchRoot()
                .environment(\.layoutDirection, .rightToLeft)
                .environment(\.locale, Locale(identifier: "he_IL"))
                .tint(WT.lime)
        }
    }
}

enum WT {
    static let lime = Color(red: 0.878, green: 0.188, blue: 0.247)   // crimson accent
    static let good = Color(red: 0.188, green: 0.769, blue: 0.420)
    static let water = Color(red: 0.325, green: 0.827, blue: 0.918)
    static let protein = Color(red: 0.490, green: 0.769, blue: 1.0)
    static let heart = Color(red: 1.0, green: 0.36, blue: 0.42)
    static let rest = Color(red: 0.957, green: 0.725, blue: 0.259)
    static let danger = Color(red: 1.0, green: 0.365, blue: 0.365)
}

struct WatchRoot: View {
    @State private var page = Self.startPage
    private var store: WatchStore { .shared }

    /// Debug: -page N opens on a given page (for screenshots).
    private static var startPage: Int {
        let a = ProcessInfo.processInfo.arguments
        if let i = a.firstIndex(of: "-page"), i + 1 < a.count, let n = Int(a[i + 1]) { return n }
        return 0
    }

    var body: some View {
        if let day = store.day {
            TabView(selection: $page) {
                TodayPage(day: day).tag(0)
                WorkoutPage(day: day).tag(1)
                MealsPage(day: day).tag(2)
                CoachPage(day: day).tag(3)
                if day.smokeToday != nil { SmokePage(day: day).tag(4) }
            }
            .tabViewStyle(.verticalPage)
            .containerBackground(LinearGradient(colors: [Color(red: 0.45, green: 0.05, blue: 0.09), .black], startPoint: .top, endPoint: .center), for: .tabView)
        } else {
            VStack(spacing: 8) {
                Image(systemName: "iphone.radiowaves.left.and.right").font(.system(size: 30)).foregroundStyle(WT.lime)
                Text("פתחו את FITFLOW באייפון כדי לסנכרן").font(.system(size: 15, weight: .semibold)).multilineTextAlignment(.center)
            }
            .padding()
        }
    }
}
