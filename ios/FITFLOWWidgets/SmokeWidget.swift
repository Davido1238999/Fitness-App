import SwiftUI
import WidgetKit

struct SmokeEntry: TimelineEntry {
    var date: Date
    var state: SmokeState
}

struct SmokeProvider: TimelineProvider {
    func placeholder(in context: Context) -> SmokeEntry { SmokeEntry(date: Date(), state: .sample) }
    func getSnapshot(in context: Context, completion: @escaping (SmokeEntry) -> Void) {
        let s = SmokeStore.state
        completion(SmokeEntry(date: Date(), state: s.enabled || !context.isPreview ? s : .sample))
    }
    func getTimeline(in context: Context, completion: @escaping (Timeline<SmokeEntry>) -> Void) {
        let now = Date()
        let midnight = Calendar.current.date(byAdding: .day, value: 1, to: Calendar.current.startOfDay(for: now))!
        let s = SmokeStore.state
        completion(Timeline(entries: [SmokeEntry(date: now, state: s), SmokeEntry(date: midnight, state: s)], policy: .after(midnight)))
    }
}

struct SmokeWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: SmokeStore.kind, provider: SmokeProvider()) { entry in
            SmokeWidgetView(entry: entry)
                .environment(\.layoutDirection, .rightToLeft)
                .environment(\.locale, Locale(identifier: "he_IL"))
                .containerBackground(for: .widget) { WidgetBG() }
        }
        .configurationDisplayName("עישון")
        .description("כמה סיגריות היום מול היעד, עם כפתור לסימון בלי לפתוח את האפליקציה.")
        .supportedFamilies([.systemSmall, .systemMedium, .accessoryCircular])
    }
}

private struct SmokeWidgetView: View {
    @Environment(\.widgetFamily) private var family
    var entry: SmokeEntry
    var body: some View {
        if !entry.state.enabled {
            VStack(spacing: 6) {
                Image(systemName: "smoke").font(.system(size: 22)).foregroundStyle(W.lime)
                Text("הפעלת מעקב עישון באפליקציה").font(.system(size: 12)).foregroundStyle(W.fg2).multilineTextAlignment(.center)
            }
        } else {
            switch family {
            case .systemMedium: SmokeMediumView(s: entry.state)
            case .accessoryCircular: SmokeCircularView(s: entry.state)
            default: SmokeSmallView(s: entry.state)
            }
        }
    }
}
