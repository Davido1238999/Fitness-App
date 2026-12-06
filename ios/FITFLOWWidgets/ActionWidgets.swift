import SwiftUI
import WidgetKit

// Workout, meal menu, AI coach and quick scan widgets. Buttons run App Intents: taps
// are queued and shown at once; the app applies them to the real data when it opens.

struct SummaryProvider: TimelineProvider {
    func placeholder(in context: Context) -> TodayEntry { TodayEntry(date: Date(), summary: .sample) }

    func getSnapshot(in context: Context, completion: @escaping (TodayEntry) -> Void) {
        completion(TodayEntry(date: Date(), summary: current(Date()) ?? (context.isPreview ? .sample : nil)))
    }

    /// Now, the end of a running rest (so the timer clears), each meal time, and midnight.
    func getTimeline(in context: Context, completion: @escaping (Timeline<TodayEntry>) -> Void) {
        let now = Date()
        let cal = Calendar.current
        let s = current(now)
        var entries = [TodayEntry(date: now, summary: s)]
        if let end = s?.restUntil {
            var after = s; after?.restUntil = nil
            entries.append(TodayEntry(date: end, summary: after))
        }
        let start = cal.startOfDay(for: now)
        for m in s?.meals ?? [] {
            if let at = cal.date(byAdding: .minute, value: TodayEntry.minutes(m.time) + 61, to: start), at > now {
                var later = s; later?.restUntil = nil
                entries.append(TodayEntry(date: at, summary: later))
            }
        }
        let midnight = cal.date(byAdding: .day, value: 1, to: start)!
        entries.append(TodayEntry(date: midnight, summary: s?.freshDay(WidgetSummary.dayKey(midnight)).withQueuedActions()))
        entries.sort { $0.date < $1.date }
        completion(Timeline(entries: entries, policy: .after(midnight)))
    }

    private func current(_ now: Date) -> WidgetSummary? {
        let today = WidgetSummary.dayKey(now)
        guard var s = WidgetSummary.load() else { return nil }
        if s.date != today { s = s.freshDay(today) }
        return s.withQueuedActions()
    }
}

private struct SummaryBody<Content: View>: View {
    var entry: TodayEntry
    @ViewBuilder var content: (WidgetSummary) -> Content
    var body: some View {
        Group {
            if let s = entry.summary { content(s) }
            else { Text("פתחו את FITFLOW כדי להתחיל").font(.system(size: 13, weight: .semibold)).multilineTextAlignment(.center) }
        }
        .environment(\.layoutDirection, .rightToLeft)
        .environment(\.locale, Locale(identifier: "he_IL"))
        .containerBackground(for: .widget) { WidgetBG() }
    }
}

struct WorkoutWidget: Widget {
    @Environment(\.widgetFamily) private var family
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "FITFLOWWorkout", provider: SummaryProvider()) { entry in
            WorkoutFamilyView(entry: entry)
        }
        .configurationDisplayName("אימון")
        .description("התרגיל הבא באימון של היום: סמנו סט בלחיצה, וטיימר המנוחה מתחיל לבד.")
        .supportedFamilies([.systemSmall, .systemMedium, .accessoryRectangular])
    }
}

private struct WorkoutFamilyView: View {
    @Environment(\.widgetFamily) private var family
    var entry: TodayEntry
    var body: some View {
        SummaryBody(entry: entry) { s in
            switch family {
            case .systemMedium: WorkoutMediumView(s: s)
            case .accessoryRectangular: WorkoutRectangularView(s: s)
            default: WorkoutSmallView(s: s)
            }
        }
    }
}

struct MealWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "FITFLOWMeal", provider: SummaryProvider()) { entry in
            MealFamilyView(entry: entry)
        }
        .configurationDisplayName("תפריט")
        .description("הארוחות של היום מהתפריט שלך. סמנו \"אכלתי\" או דלגו בלי לפתוח את האפליקציה.")
        .supportedFamilies([.systemSmall, .systemMedium])
    }
}

private struct MealFamilyView: View {
    @Environment(\.widgetFamily) private var family
    var entry: TodayEntry
    var body: some View {
        SummaryBody(entry: entry) { s in
            if family == .systemMedium { MealMediumView(s: s) } else { MealSmallView(s: s) }
        }
    }
}

struct CoachWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "FITFLOWCoach", provider: SummaryProvider()) { entry in
            CoachFamilyView(entry: entry)
        }
        .configurationDisplayName("מאמן AI")
        .description("התובנה האחרונה מהמאמן, הצעות שמחכות לאישור, ושאלה מהירה בלחיצה.")
        .supportedFamilies([.systemSmall, .systemMedium])
    }
}

private struct CoachFamilyView: View {
    @Environment(\.widgetFamily) private var family
    var entry: TodayEntry
    var body: some View {
        SummaryBody(entry: entry) { s in
            if family == .systemMedium { CoachMediumView(s: s) } else { CoachSmallView(s: s) }
        }
    }
}

struct ScanWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "FITFLOWScan", provider: SummaryProvider()) { _ in
            ScanFamilyView()
                .environment(\.layoutDirection, .rightToLeft)
                .containerBackground(for: .widget) { WidgetBG() }
        }
        .configurationDisplayName("סריקה מהירה")
        .description("פותח ישר את סורק הברקוד כדי להוסיף מוצר ליומן, או את צילום הארוחה.")
        .supportedFamilies([.systemSmall, .accessoryCircular])
    }
}

private struct ScanFamilyView: View {
    @Environment(\.widgetFamily) private var family
    var body: some View {
        if family == .accessoryCircular { ScanCircularView() } else { ScanSmallView() }
    }
}

/// Control Center / Lock Screen / Action button: scan a product.
@available(iOS 18.0, *)
struct ScanControl: ControlWidget {
    var body: some ControlWidgetConfiguration {
        StaticControlConfiguration(kind: "FITFLOWScanControl") {
            ControlWidgetButton(action: OpenFitflowIntent(route: "scan")) {
                Label("סריקת מוצר", systemImage: "barcode.viewfinder")
            }
        }
        .displayName("סריקת מוצר")
        .description("פותח את סורק הברקוד של FITFLOW.")
    }
}
