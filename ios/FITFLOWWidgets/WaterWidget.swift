import SwiftUI
import WidgetKit

/// Water with "+250" / "+500" buttons that work without opening the app.
struct WaterProvider: TimelineProvider {
    func placeholder(in context: Context) -> TodayEntry { TodayEntry(date: Date(), summary: .sample) }

    func getSnapshot(in context: Context, completion: @escaping (TodayEntry) -> Void) {
        completion(TodayEntry(date: Date(), summary: current() ?? (context.isPreview ? .sample : nil)))
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<TodayEntry>) -> Void) {
        let now = Date()
        let cal = Calendar.current
        let midnight = cal.date(byAdding: .day, value: 1, to: cal.startOfDay(for: now))!
        let s = current()
        let next = s?.freshDay(WidgetSummary.dayKey(midnight)).withQueuedWater()
        completion(Timeline(entries: [TodayEntry(date: now, summary: s), TodayEntry(date: midnight, summary: next)], policy: .after(midnight)))
    }

    private func current() -> WidgetSummary? {
        let today = WidgetSummary.dayKey()
        guard var s = WidgetSummary.load() else { return nil }
        if s.date != today { s = s.freshDay(today) }
        return s.withQueuedWater()
    }
}

struct WaterWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: WaterQueue.kind, provider: WaterProvider()) { entry in
            WaterWidgetView(entry: entry)
                .environment(\.layoutDirection, .rightToLeft)
                .environment(\.locale, Locale(identifier: "he_IL"))
                .containerBackground(for: .widget) { WidgetBG() }
        }
        .configurationDisplayName("מים")
        .description("כמה מים שתית היום, עם כפתור להוספת כוס בלי לפתוח את האפליקציה.")
        .supportedFamilies([.systemSmall, .systemMedium, .accessoryCircular])
    }
}

private struct WaterWidgetView: View {
    @Environment(\.widgetFamily) private var family
    var entry: TodayEntry
    var body: some View {
        if let s = entry.summary {
            switch family {
            case .systemMedium: WaterMediumView(s: s)
            case .accessoryCircular: WaterCircularView(s: s)
            default: WaterSmallView(s: s)
            }
        } else {
            Text("פתחו את FITFLOW כדי להתחיל").font(.system(size: 13, weight: .semibold)).multilineTextAlignment(.center)
        }
    }
}
