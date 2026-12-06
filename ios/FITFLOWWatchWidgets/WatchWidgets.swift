import SwiftUI
import WidgetKit

// FITFLOW in the watch Smart Stack (swipe up on the watch face) and as complications.
// Tapping opens the watch app. Data: WatchDay, saved by the watch app in the App Group.

struct DayEntry: TimelineEntry {
    var date: Date
    var day: WatchDay?
}

struct DayProvider: TimelineProvider {
    func placeholder(in context: Context) -> DayEntry { DayEntry(date: Date(), day: Self.preview) }
    func getSnapshot(in context: Context, completion: @escaping (DayEntry) -> Void) {
        completion(DayEntry(date: Date(), day: WatchDay.load() ?? (context.isPreview ? Self.preview : nil)))
    }
    func getTimeline(in context: Context, completion: @escaping (Timeline<DayEntry>) -> Void) {
        let now = Date()
        let cal = Calendar.current
        var day = WatchDay.load()
        if let d = day, d.date != WatchDay.dayKey(now) { day = d.freshDay(WatchDay.dayKey(now)) }
        let midnight = cal.date(byAdding: .day, value: 1, to: cal.startOfDay(for: now))!
        completion(Timeline(entries: [DayEntry(date: now, day: day),
                                      DayEntry(date: midnight, day: day?.freshDay(WatchDay.dayKey(midnight)))],
                            policy: .after(min(midnight, now.addingTimeInterval(30 * 60)))))
    }

    static var preview: WatchDay {
        WatchDay(date: WatchDay.dayKey(), name: nil, kcal: 1340, kcalTarget: 2100, protein: 96, proteinTarget: 150,
                 waterMl: 1500, waterGoal: 2500,
                 meals: [.init(id: "m", name: "ארוחת ערב", time: "19:30", kcal: 610, items: [], done: false, skipped: false)],
                 workoutName: "פלג גוף עליון", restDay: false, workoutDone: false,
                 rows: [.init(id: "r", name: "חתירה במוט", sets: 4, reps: "8-10", weight: 55, rest: 90, done: 2)], coachTip: nil)
    }
}

private let lime = Color(red: 0.878, green: 0.188, blue: 0.247)
private let water = Color(red: 0.325, green: 0.827, blue: 0.918)
private func ltr(_ s: String) -> String { "\u{2066}\(s)\u{2069}" }
private func liters(_ ml: Int) -> String { (Double(ml) / 1000).formatted(.number.precision(.fractionLength(0...1))) }

extension WatchDay {
    var kcalLeft: Int? { kcalTarget.map { max(0, $0 - kcal) } }
    var kcalProgress: Double { Double(kcal) / Double(max(kcalTarget ?? 1, 1)) }
    /// One line on what is next: the set to do, the next meal, or the day's state.
    var nextLine: String? {
        if let r = currentRow, !workoutDone { return "\(r.name) · סט \(ltr("\(r.done + 1)/\(r.sets)"))" }
        if let m = nextMeal { return "\(m.name) · \(ltr(m.time))" }
        if workoutDone { return "האימון הושלם" }
        return nil
    }
}

struct WatchWidgetView: View {
    @Environment(\.widgetFamily) private var family
    var entry: DayEntry

    var body: some View {
        if let d = entry.day {
            switch family {
            case .accessoryCircular: circular(d)
            case .accessoryCorner: corner(d)
            case .accessoryInline: Text("FITFLOW · \(d.kcalLeft.map { "\($0) קלוריות נשארו" } ?? "\(d.kcal) קלוריות")")
            default: rectangular(d)
            }
        } else {
            switch family {
            case .accessoryInline: Text("FITFLOW")
            case .accessoryCircular, .accessoryCorner: Image(systemName: "figure.strengthtraining.traditional").widgetAccentable()
            default:
                VStack(alignment: .leading) {
                    Label("FITFLOW", systemImage: "figure.strengthtraining.traditional").font(.headline).widgetAccentable()
                    Text("פתחו את האפליקציה באייפון כדי לסנכרן").font(.caption)
                }
            }
        }
    }

    private func rectangular(_ d: WatchDay) -> some View {
        HStack(spacing: 8) {
            VStack(alignment: .leading, spacing: 1) {
                HStack(spacing: 4) {
                    Image(systemName: "flame.fill")
                    Text("FITFLOW")
                }
                .font(.system(size: 13, weight: .bold))
                .foregroundStyle(lime)
                .widgetAccentable()
                Text(d.kcalLeft.map { "\($0) קלוריות נשארו" } ?? "\(d.kcal) קלוריות")
                    .font(.system(size: 15, weight: .semibold).monospacedDigit()).lineLimit(1).minimumScaleFactor(0.7)
                if let line = d.nextLine {
                    Text(line).font(.system(size: 13)).lineLimit(1).minimumScaleFactor(0.7).foregroundStyle(.secondary)
                }
                Text("מים \(ltr("\(liters(d.waterMl))/\(liters(d.waterGoal))")) ל׳").font(.system(size: 13).monospacedDigit())
                    .foregroundStyle(water).lineLimit(1)
            }
            Spacer(minLength: 0)
            if d.kcalTarget != nil {
                Gauge(value: min(1, d.kcalProgress)) { EmptyView() }
                    .gaugeStyle(.accessoryCircularCapacity).tint(lime).scaleEffect(0.8)
            }
        }
        .containerBackground(for: .widget) { LinearGradient(colors: [Color(red: 0.35, green: 0.04, blue: 0.07), .black], startPoint: .top, endPoint: .bottom) }
    }

    private func circular(_ d: WatchDay) -> some View {
        Gauge(value: min(1, d.kcalProgress)) {
            Image(systemName: "flame.fill")
        } currentValueLabel: {
            Text("\(d.kcalLeft ?? d.kcal)").font(.system(size: 14, weight: .bold).monospacedDigit()).minimumScaleFactor(0.5)
        }
        .gaugeStyle(.accessoryCircular)
        .tint(lime)
        .widgetAccentable()
        .containerBackground(for: .widget) { LinearGradient(colors: [Color(red: 0.35, green: 0.04, blue: 0.07), .black], startPoint: .top, endPoint: .bottom) }
    }

    private func corner(_ d: WatchDay) -> some View {
        Image(systemName: "flame.fill")
            .font(.system(size: 20, weight: .semibold))
            .foregroundStyle(lime)
            .widgetAccentable()
            .widgetLabel {
                Gauge(value: min(1, d.kcalProgress)) { Text("") } currentValueLabel: { Text("\(d.kcalLeft ?? d.kcal)") }
                    .tint(lime)
            }
            .containerBackground(for: .widget) { LinearGradient(colors: [Color(red: 0.35, green: 0.04, blue: 0.07), .black], startPoint: .top, endPoint: .bottom) }
    }
}

struct FITFLOWWatchWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "FITFLOWWatch", provider: DayProvider()) { entry in
            WatchWidgetView(entry: entry)
                .environment(\.layoutDirection, .rightToLeft)
                .environment(\.locale, Locale(identifier: "he_IL"))
        }
        .configurationDisplayName("FITFLOW")
        .description("קלוריות שנשארו, מים, והסט או הארוחה הבאה. לחיצה פותחת את FITFLOW.")
        .supportedFamilies([.accessoryRectangular, .accessoryCircular, .accessoryCorner, .accessoryInline])
    }
}

@main
struct FITFLOWWatchWidgets: WidgetBundle {
    var body: some Widget { FITFLOWWatchWidget() }
}
