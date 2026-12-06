import SwiftUI
import WidgetKit

// FITFLOW widgets: today's calories and macros, water, the next meal and today's
// workout. Data comes from the app through the shared App Group (WidgetSummary);
// the views are in Shared/WidgetViews.swift.

struct TodayProvider: TimelineProvider {
    func placeholder(in context: Context) -> TodayEntry { TodayEntry(date: Date(), summary: .sample) }

    func getSnapshot(in context: Context, completion: @escaping (TodayEntry) -> Void) {
        completion(TodayEntry(date: Date(), summary: context.isPreview ? (WidgetSummary.load() ?? .sample) : WidgetSummary.load()))
    }

    /// One entry now, one at each upcoming meal time (so "next meal" moves on),
    /// and one at midnight that starts a fresh day with the same targets.
    func getTimeline(in context: Context, completion: @escaping (Timeline<TodayEntry>) -> Void) {
        let now = Date()
        let cal = Calendar.current
        let today = WidgetSummary.dayKey(now)
        var summary = WidgetSummary.load()
        if let s = summary, s.date != today { summary = s.freshDay(today) }
        summary = summary?.withQueuedActions()

        var entries = [TodayEntry(date: now, summary: summary)]
        let startOfDay = cal.startOfDay(for: now)
        for meal in summary?.meals ?? [] {
            if let at = cal.date(byAdding: .minute, value: TodayEntry.minutes(meal.time) + 61, to: startOfDay), at > now {
                entries.append(TodayEntry(date: at, summary: summary))
            }
        }
        let midnight = cal.date(byAdding: .day, value: 1, to: startOfDay)!
        entries.append(TodayEntry(date: midnight, summary: summary?.freshDay(WidgetSummary.dayKey(midnight))))
        entries.sort { $0.date < $1.date }
        completion(Timeline(entries: entries, policy: .after(cal.date(byAdding: .hour, value: 1, to: midnight)!)))
    }
}

// MARK: - Widget

struct TodayWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: WidgetSummary.kind, provider: TodayProvider()) { entry in
            TodayWidgetView(entry: entry)
                .environment(\.layoutDirection, .rightToLeft)
                .environment(\.locale, Locale(identifier: "he_IL"))
        }
        .configurationDisplayName("FITFLOW היום")
        .description("קלוריות וחלבון שנשארו להיום, מים, הארוחה הבאה והאימון.")
        .supportedFamilies([.systemSmall, .systemMedium, .accessoryCircular, .accessoryRectangular, .accessoryInline])
    }
}

@main
struct FITFLOWWidgetsBundle: WidgetBundle {
    var body: some Widget {
        TodayWidget()
        StepsWidget()
        StepsWeekWidget()
        HeartWidget()
        WaterWidget()
        SmokeWidget()
        WorkoutWidget()
        MealWidget()
        CoachWidget()
        ScanWidget()
        WorkoutLiveActivity()
        if #available(iOS 18.0, *) { ScanControl() }
    }
}

#Preview(as: .systemMedium) {
    TodayWidget()
} timeline: {
    TodayEntry(date: .now, summary: .sample)
}
