import SwiftUI
import WidgetKit
import Charts

// Views for the steps, weekly steps and heart rate widgets (data: WidgetHealth).
// Shared with the app so debug builds can show them (-widgetPreview).

extension W {
    static let heart = Color(red: 1.0, green: 0.36, blue: 0.42)
}

struct HealthEntry: TimelineEntry {
    var date: Date
    var health: WidgetHealth?
}

private let shortDays = ["א׳", "ב׳", "ג׳", "ד׳", "ה׳", "ו׳", "ש׳"]

private func dayLetter(_ key: String) -> String {
    let f = DateFormatter()
    f.calendar = Calendar(identifier: .gregorian)
    f.locale = Locale(identifier: "en_US_POSIX")
    f.dateFormat = "yyyy-MM-dd"
    guard let d = f.date(from: key) else { return "" }
    return shortDays[Calendar.current.component(.weekday, from: d) - 1]
}

/// Keeps "6,840/8,000" and "50–156" in left-to-right order inside Hebrew text.
private func ltr(_ s: String) -> String { "\u{2066}\(s)\u{2069}" }

// MARK: - Steps

struct StepsSmallView: View {
    var h: WidgetHealth
    private var progress: Double { h.stepGoal > 0 ? Double(h.steps) / Double(h.stepGoal) : 0 }
    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack(spacing: 5) {
                Image(systemName: "figure.walk").foregroundStyle(W.lime)
                Text("צעדים").foregroundStyle(W.fg2)
                Spacer(minLength: 0)
                if progress >= 1 { Image(systemName: "checkmark.circle.fill").foregroundStyle(W.lime) }
            }
            .font(.system(size: 13, weight: .semibold))
            Spacer(minLength: 0)
            Text(h.steps.formatted())
                .font(.system(size: 34, weight: .bold, design: .rounded).monospacedDigit())
                .foregroundStyle(W.fg)
                .minimumScaleFactor(0.6)
                .contentTransition(.numericText())
            GeometryReader { g in
                ZStack(alignment: .leading) {
                    Capsule().fill(W.track)
                    Capsule().fill(W.lime).frame(width: max(6, g.size.width * min(1, progress)))
                }
            }
            .frame(height: 7)
            Text(progress >= 1 ? "היעד הושג" : "עוד \((h.stepGoal - h.steps).formatted()) ליעד")
                .font(.system(size: 12, weight: .medium)).foregroundStyle(W.fg2)
            if let d = h.distanceKm, d > 0 {
                Text("\(d.formatted(.number.precision(.fractionLength(1)))) ק״מ\(h.activeKcal.map { " · \($0) קלוריות" } ?? "")")
                    .font(.system(size: 11)).foregroundStyle(W.fg2).lineLimit(1).minimumScaleFactor(0.8)
            }
        }
    }
}

struct StepsCircularView: View {
    var h: WidgetHealth
    var body: some View {
        Gauge(value: min(1, Double(h.steps) / Double(max(h.stepGoal, 1)))) {
            Image(systemName: "figure.walk")
        } currentValueLabel: {
            Text(h.steps >= 10000 ? "\((Double(h.steps) / 1000).formatted(.number.precision(.fractionLength(1))))K" : "\(h.steps)")
                .font(.system(size: 13, weight: .bold).monospacedDigit())
                .minimumScaleFactor(0.5)
        }
        .gaugeStyle(.accessoryCircularCapacity)
        .widgetAccentable()
    }
}

struct StepsRectangularView: View {
    var h: WidgetHealth
    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            HStack(spacing: 4) {
                Image(systemName: "figure.walk")
                Text("\(ltr("\(h.steps.formatted())/\(h.stepGoal.formatted())")) צעדים").fontWeight(.semibold)
            }
            .widgetAccentable()
            Chart(h.week, id: \.date) { d in
                BarMark(x: .value("יום", d.date), y: .value("צעדים", d.steps))
                    .opacity(d.steps >= h.stepGoal ? 1 : 0.5)
                    .cornerRadius(2)
            }
            .chartXAxis(.hidden)
            .chartYAxis(.hidden)
        }
        .font(.system(size: 13))
    }
}

struct StepsInlineView: View {
    var h: WidgetHealth
    var body: some View {
        Label("\(h.steps.formatted()) צעדים", systemImage: "figure.walk")
    }
}

/// The last seven days as bars, today highlighted, with the daily goal line.
struct StepsWeekView: View {
    var h: WidgetHealth
    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(alignment: .firstTextBaseline, spacing: 6) {
                Image(systemName: "figure.walk").foregroundStyle(W.lime)
                Text("צעדים השבוע").font(.system(size: 14, weight: .semibold)).foregroundStyle(W.fg)
                Spacer(minLength: 0)
                Text("ממוצע \(h.weekAverage.formatted())").font(.system(size: 12, weight: .medium).monospacedDigit()).foregroundStyle(W.fg2)
            }
            Chart {
                ForEach(h.week, id: \.date) { d in
                    BarMark(x: .value("יום", dayLetter(d.date)), y: .value("צעדים", d.steps))
                        .foregroundStyle(d.date == h.date ? W.lime : (d.steps >= h.stepGoal ? W.lime.opacity(0.7) : W.lime.opacity(0.32)))
                        .cornerRadius(4)
                        .annotation(position: .top, spacing: 2) {
                            if d.date == h.date {
                                Text(d.steps >= 1000 ? "\((Double(d.steps) / 1000).formatted(.number.precision(.fractionLength(1))))K" : "\(d.steps)")
                                    .font(.system(size: 10, weight: .bold).monospacedDigit()).foregroundStyle(W.lime)
                            }
                        }
                }
                RuleMark(y: .value("יעד", h.stepGoal)).foregroundStyle(W.fg2.opacity(0.6)).lineStyle(StrokeStyle(lineWidth: 1, dash: [3]))
            }
            .chartYAxis(.hidden)
            .chartXAxis {
                AxisMarks { _ in AxisValueLabel().font(.system(size: 10)).foregroundStyle(W.fg2) }
            }
        }
    }
}

// MARK: - Heart rate

private extension WidgetHealth {
    var hrRange: (Int, Int)? {
        guard let lo = hrHours.map(\.min).min(), let hi = hrHours.map(\.max).max() else { return nil }
        return (lo, hi)
    }
}

struct HeartSmallView: View {
    var h: WidgetHealth
    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            HStack(spacing: 5) {
                Image(systemName: "heart.fill").foregroundStyle(W.heart)
                Text("דופק").foregroundStyle(W.fg2)
            }
            .font(.system(size: 13, weight: .semibold))
            Spacer(minLength: 0)
            if let bpm = h.heartRate {
                HStack(alignment: .firstTextBaseline, spacing: 4) {
                    Text("\(bpm)").font(.system(size: 38, weight: .bold, design: .rounded).monospacedDigit()).foregroundStyle(W.fg)
                    Text("פעימות").font(.system(size: 12)).foregroundStyle(W.fg2)
                }
                if let at = h.heartRateAt {
                    Text("נמדד ב-\(at.formatted(date: .omitted, time: .shortened))").font(.system(size: 11)).foregroundStyle(W.fg2).lineLimit(1)
                }
            } else {
                Text("אין מדידה היום").font(.system(size: 14, weight: .semibold)).foregroundStyle(W.fg)
            }
            Spacer(minLength: 0)
            HStack(spacing: 8) {
                if let r = h.restingHR { Text("מנוחה \(r)") }
                if let (lo, hi) = h.hrRange { Text("היום \(ltr("\(lo)–\(hi)"))") }
            }
            .font(.system(size: 11, weight: .medium).monospacedDigit()).foregroundStyle(W.fg2)
            .lineLimit(1).minimumScaleFactor(0.7)
        }
    }
}

/// Today's heart rate as hourly min–max bars, with the latest reading and resting rate.
struct HeartMediumView: View {
    var h: WidgetHealth
    var body: some View {
        HStack(spacing: 14) {
            VStack(alignment: .leading, spacing: 4) {
                HStack(spacing: 5) {
                    Image(systemName: "heart.fill").foregroundStyle(W.heart)
                    Text("דופק").foregroundStyle(W.fg2)
                }
                .font(.system(size: 13, weight: .semibold))
                Spacer(minLength: 0)
                Text(h.heartRate.map { "\($0)" } ?? "–").font(.system(size: 36, weight: .bold, design: .rounded).monospacedDigit()).foregroundStyle(W.fg)
                Text("פעימות לדקה").font(.system(size: 11)).foregroundStyle(W.fg2)
                Spacer(minLength: 0)
                if let r = h.restingHR {
                    Text("במנוחה \(r)").font(.system(size: 12, weight: .medium).monospacedDigit()).foregroundStyle(W.fg2)
                }
            }
            .frame(width: 92, alignment: .leading)
            if h.hrHours.isEmpty {
                Text("הדופק מהשעון יופיע כאן במהלך היום").font(.system(size: 13)).foregroundStyle(W.fg2)
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
            } else {
                VStack(alignment: .leading, spacing: 4) {
                    if let (lo, hi) = h.hrRange {
                        Text("היום \(ltr("\(lo)–\(hi)"))").font(.system(size: 12, weight: .semibold).monospacedDigit()).foregroundStyle(W.fg)
                    }
                    Chart(h.hrHours, id: \.hour) { r in
                        BarMark(x: .value("שעה", Double(r.hour) + 0.5), yStart: .value("מינימום", r.min), yEnd: .value("מקסימום", r.max), width: .fixed(5))
                            .foregroundStyle(W.heart.gradient)
                            .cornerRadius(3)
                    }
                    .chartXScale(domain: 0...24)
                    .chartYScale(domain: .automatic(includesZero: false))
                    .chartYAxis(.hidden)
                    .chartXAxis {
                        AxisMarks(values: [0, 6, 12, 18]) { v in
                            AxisValueLabel { Text("\(v.as(Int.self) ?? 0)").font(.system(size: 9)).foregroundStyle(W.fg2) }
                        }
                    }
                }
            }
        }
    }
}

struct HeartRectangularView: View {
    var h: WidgetHealth
    var body: some View {
        VStack(alignment: .leading, spacing: 1) {
            HStack(spacing: 4) {
                Image(systemName: "heart.fill")
                Text(h.heartRate.map { "\($0) פעימות לדקה" } ?? "דופק").fontWeight(.semibold)
            }
            .widgetAccentable()
            if let r = h.restingHR { Text("במנוחה \(r)").monospacedDigit() }
            if let (lo, hi) = h.hrRange { Text("היום \(ltr("\(lo)–\(hi)"))").monospacedDigit() }
        }
        .font(.system(size: 13))
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

struct HealthNoData: View {
    var family: WidgetFamily
    var body: some View {
        switch family {
        case .accessoryInline: Text("חברו את Apple Health ב-FITFLOW")
        case .accessoryCircular: Image(systemName: "heart.fill").font(.title2)
        default:
            VStack(spacing: 6) {
                Image(systemName: "heart.text.square.fill").font(.system(size: 26)).foregroundStyle(W.heart)
                Text("חברו את Apple Health באפליקציה").font(.system(size: 13, weight: .semibold))
                    .foregroundStyle(W.fg).multilineTextAlignment(.center)
            }
        }
    }
}
