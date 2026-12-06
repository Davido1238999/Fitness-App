import SwiftUI
import WidgetKit

// Steps, weekly steps and heart rate widgets. The app writes WidgetHealth after every
// Apple Health sync, including HealthKit's background wake-ups for new samples.

struct HealthProvider: TimelineProvider {
    func placeholder(in context: Context) -> HealthEntry { HealthEntry(date: Date(), health: .sample) }

    func getSnapshot(in context: Context, completion: @escaping (HealthEntry) -> Void) {
        completion(HealthEntry(date: Date(), health: WidgetHealth.load() ?? (context.isPreview ? .sample : nil)))
    }

    /// Now, and midnight (a fresh day). The app reloads the widgets whenever new numbers arrive.
    func getTimeline(in context: Context, completion: @escaping (Timeline<HealthEntry>) -> Void) {
        let now = Date()
        let cal = Calendar.current
        let health = WidgetHealth.load().map { $0.freshDay(WidgetSummary.dayKey(now)) }
        let midnight = cal.date(byAdding: .day, value: 1, to: cal.startOfDay(for: now))!
        let entries = [HealthEntry(date: now, health: health),
                       HealthEntry(date: midnight, health: health?.freshDay(WidgetSummary.dayKey(midnight)))]
        completion(Timeline(entries: entries, policy: .after(min(midnight, now.addingTimeInterval(30 * 60)))))
    }
}

private struct HealthWidgetBody<Content: View>: View {
    @Environment(\.widgetFamily) private var family
    var entry: HealthEntry
    @ViewBuilder var content: (WidgetHealth, WidgetFamily) -> Content
    var body: some View {
        Group {
            if let h = entry.health { content(h, family) } else { HealthNoData(family: family) }
        }
        .environment(\.layoutDirection, .rightToLeft)
        .environment(\.locale, Locale(identifier: "he_IL"))
        .containerBackground(for: .widget) { WidgetBG() }
    }
}

struct StepsWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: WidgetHealth.stepsKind, provider: HealthProvider()) { entry in
            HealthWidgetBody(entry: entry) { h, family in
                switch family {
                case .accessoryCircular: StepsCircularView(h: h)
                case .accessoryRectangular: StepsRectangularView(h: h)
                case .accessoryInline: StepsInlineView(h: h)
                default: StepsSmallView(h: h)
                }
            }
        }
        .configurationDisplayName("צעדים")
        .description("הצעדים של היום מול היעד, מרחק וקלוריות פעילות.")
        .supportedFamilies([.systemSmall, .accessoryCircular, .accessoryRectangular, .accessoryInline])
    }
}

struct StepsWeekWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: WidgetHealth.stepsWeekKind, provider: HealthProvider()) { entry in
            HealthWidgetBody(entry: entry) { h, _ in StepsWeekView(h: h) }
        }
        .configurationDisplayName("צעדים השבוע")
        .description("גרף הצעדים של 7 הימים האחרונים מול היעד היומי.")
        .supportedFamilies([.systemMedium])
    }
}

struct HeartWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: WidgetHealth.heartKind, provider: HealthProvider()) { entry in
            HealthWidgetBody(entry: entry) { h, family in
                switch family {
                case .systemMedium: HeartMediumView(h: h)
                case .accessoryRectangular: HeartRectangularView(h: h)
                default: HeartSmallView(h: h)
                }
            }
        }
        .configurationDisplayName("דופק")
        .description("הדופק האחרון מהשעון, דופק במנוחה, וגרף הדופק של היום.")
        .supportedFamilies([.systemSmall, .systemMedium, .accessoryRectangular])
    }
}
