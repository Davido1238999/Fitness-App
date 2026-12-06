import SwiftUI
import WidgetKit

// FITFLOW widget views. Shared with the app so debug builds can show them
// (-widgetPreview); the widget itself lives in FITFLOWWidgets.

enum W {
    static let bg = Color(red: 0.043, green: 0.043, blue: 0.047)
    static let fg = Color(red: 0.953, green: 0.957, blue: 0.937)
    static let fg2 = Color(red: 0.953, green: 0.957, blue: 0.937).opacity(0.62)
    static let track = Color.white.opacity(0.1)
    /// The accent: crimson, as in the app.
    static let lime = Color(red: 0.878, green: 0.188, blue: 0.247)
    static let good = Color(red: 0.188, green: 0.769, blue: 0.420)
    static let protein = Color(red: 0.490, green: 0.769, blue: 1.0)
    static let carbs = Color(red: 0.957, green: 0.725, blue: 0.259)
    static let fat = Color(red: 1.0, green: 0.506, blue: 0.412)
    static let water = Color(red: 0.325, green: 0.827, blue: 0.918)
    static let over = Color(red: 1.0, green: 0.506, blue: 0.412)
}

/// Widget background: near black with the app's red glow in a corner.
struct WidgetBG: View {
    var body: some View {
        ZStack {
            W.bg
            RadialGradient(colors: [Color(red: 0.55, green: 0.06, blue: 0.10).opacity(0.75), .clear],
                           center: .topTrailing, startRadius: 0, endRadius: 220)
        }
    }
}

// MARK: - Timeline

struct TodayEntry: TimelineEntry {
    var date: Date
    var summary: WidgetSummary?

    var nextMeal: WidgetSummary.MealSlot? {
        guard let s = summary else { return nil }
        let now = Self.minutes(date)
        return s.meals.filter { !$0.done }.first { Self.minutes($0.time) >= now - 60 } ?? s.meals.first { !$0.done }
    }

    static func minutes(_ d: Date) -> Int {
        let c = Calendar.current.dateComponents([.hour, .minute], from: d)
        return (c.hour ?? 0) * 60 + (c.minute ?? 0)
    }
    static func minutes(_ hhmm: String) -> Int {
        let p = hhmm.split(separator: ":").compactMap { Int($0) }
        return p.count == 2 ? p[0] * 60 + p[1] : 0
    }
}

struct TodayWidgetView: View {
    @Environment(\.widgetFamily) private var family
    var entry: TodayEntry

    var body: some View {
        Group {
            if let s = entry.summary {
                switch family {
                case .systemMedium: MediumView(s: s, next: entry.nextMeal)
                case .accessoryCircular: CircularView(s: s)
                case .accessoryRectangular: RectangularView(s: s, next: entry.nextMeal)
                case .accessoryInline: InlineView(s: s)
                default: SmallView(s: s)
                }
            } else {
                NoDataView(family: family)
            }
        }
        .containerBackground(for: .widget) { WidgetBG() }
    }
}

// MARK: - Numbers

private extension WidgetSummary {
    var left: Int? { kcalTarget.map { Int(($0 - kcal).rounded()) } }
    var kcalProgress: Double { kcalTarget.map { $0 > 0 ? kcal / $0 : 0 } ?? 0 }
    var leftText: String {
        guard let left else { return "\(Int(kcal).formatted())" }
        return abs(left).formatted()
    }
    var leftLabel: String {
        guard let left else { return "קלוריות היום" }
        return left >= 0 ? "קלוריות נשארו" : "קלוריות מעל היעד"
    }
}

private func fraction(_ v: Double, _ t: Double?) -> Double {
    guard let t, t > 0 else { return 0 }
    return min(1, v / t)
}

// MARK: - Home screen

private struct Ring: View {
    var progress: Double
    var lineWidth: CGFloat
    var color: Color
    var body: some View {
        ZStack {
            Circle().stroke(W.track, lineWidth: lineWidth)
            Circle()
                .trim(from: 0, to: min(1, progress))
                .stroke(color, style: StrokeStyle(lineWidth: lineWidth, lineCap: .round))
                .rotationEffect(.degrees(-90))
                .scaleEffect(x: -1) // fill clockwise from the top in a right-to-left layout too
        }
    }
}

private struct CalorieRing: View {
    var s: WidgetSummary
    var size: CGFloat
    var body: some View {
        ZStack {
            Ring(progress: s.kcalProgress, lineWidth: size * 0.11, color: (s.left ?? 0) < 0 ? W.over : W.lime)
            VStack(spacing: 0) {
                Text(s.leftText)
                    .font(.system(size: size * 0.24, weight: .bold, design: .rounded).monospacedDigit())
                    .foregroundStyle(W.fg)
                    .minimumScaleFactor(0.6)
                    .contentTransition(.numericText())
                Text(s.leftLabel)
                    .font(.system(size: size * 0.1, weight: .medium))
                    .foregroundStyle(W.fg2)
                    .lineLimit(1)
                    .minimumScaleFactor(0.7)
            }
            .padding(.horizontal, size * 0.14)
        }
        .frame(width: size, height: size)
    }
}

private struct MacroBar: View {
    var label: String
    var value: Double
    var target: Double?
    var color: Color
    var unit = "ג׳"
    var decimals = 0
    private func num(_ v: Double) -> String { v.formatted(.number.precision(.fractionLength(0...decimals))) }
    var body: some View {
        VStack(alignment: .leading, spacing: 3) {
            HStack(spacing: 4) {
                Text(label).foregroundStyle(W.fg2)
                Spacer(minLength: 2)
                Text(target.map { "\(num(value))/\(num($0))" } ?? num(value))
                    .foregroundStyle(W.fg)
                    .monospacedDigit()
                Text(unit).foregroundStyle(W.fg2)
            }
            .font(.system(size: 11, weight: .medium))
            GeometryReader { g in
                ZStack(alignment: .leading) {
                    Capsule().fill(W.track)
                    if target != nil {
                        Capsule().fill(color).frame(width: max(5, g.size.width * fraction(value, target)))
                    }
                }
            }
            .frame(height: 5)
        }
    }
}

struct SmallView: View {
    var s: WidgetSummary
    var body: some View {
        VStack(spacing: 8) {
            CalorieRing(s: s, size: 92)
            MacroBar(label: "חלבון", value: s.protein, target: s.proteinTarget, color: W.protein)
        }
    }
}

struct MediumView: View {
    var s: WidgetSummary
    var next: WidgetSummary.MealSlot?
    var body: some View {
        HStack(spacing: 14) {
            CalorieRing(s: s, size: 116)
            VStack(alignment: .leading, spacing: 7) {
                MacroBar(label: "חלבון", value: s.protein, target: s.proteinTarget, color: W.protein)
                MacroBar(label: "פחמימות", value: s.carbs, target: s.carbsTarget, color: W.carbs)
                MacroBar(label: "מים", value: Double(s.waterMl) / 1000, target: s.waterGoal.map { Double($0) / 1000 }, color: W.water, unit: "ל׳", decimals: 1)
                Divider().overlay(W.track)
                StatusRow(s: s, next: next)
            }
        }
    }
}

/// The next meal, or today's workout once all meals are logged.
private struct StatusRow: View {
    var s: WidgetSummary
    var next: WidgetSummary.MealSlot?
    var body: some View {
        HStack(spacing: 6) {
            if let next {
                Image(systemName: "fork.knife").foregroundStyle(W.lime)
                Text(next.name).foregroundStyle(W.fg).lineLimit(1)
                Spacer(minLength: 2)
                Text(next.time).foregroundStyle(W.fg2).monospacedDigit()
            } else if let w = s.workoutName {
                Image(systemName: s.workoutDone ? "checkmark.circle.fill" : "dumbbell.fill").foregroundStyle(W.lime)
                Text(s.workoutDone ? "\(w): בוצע" : w).foregroundStyle(W.fg).lineLimit(1)
                Spacer(minLength: 0)
            } else if !s.meals.isEmpty {
                Image(systemName: "checkmark.circle.fill").foregroundStyle(W.lime)
                Text("כל הארוחות תועדו").foregroundStyle(W.fg)
                Spacer(minLength: 0)
            } else {
                Image(systemName: s.restDay ? "moon.zzz.fill" : "flame.fill").foregroundStyle(W.lime)
                Text(s.restDay ? "יום מנוחה" : "\(Int(s.kcal).formatted()) קלוריות נאכלו").foregroundStyle(W.fg)
                Spacer(minLength: 0)
            }
        }
        .font(.system(size: 12, weight: .semibold))
    }
}

// MARK: - Lock screen

struct CircularView: View {
    var s: WidgetSummary
    var body: some View {
        Gauge(value: min(1, s.kcalProgress)) {
            Image(systemName: "flame.fill")
        } currentValueLabel: {
            Text(s.left.map { "\($0)" } ?? "\(Int(s.kcal))")
                .font(.system(size: 14, weight: .bold).monospacedDigit())
                .minimumScaleFactor(0.5)
        }
        .gaugeStyle(.accessoryCircularCapacity)
        .widgetAccentable()
    }
}

struct RectangularView: View {
    var s: WidgetSummary
    var next: WidgetSummary.MealSlot?
    var body: some View {
        VStack(alignment: .leading, spacing: 1) {
            HStack(spacing: 4) {
                Image(systemName: "flame.fill")
                Text("\(s.leftText) \(s.leftLabel)").fontWeight(.semibold)
            }
            .widgetAccentable()
            // The numbers are isolated left-to-right so "96/150" is not reordered inside the Hebrew line.
            Text("חלבון \u{2066}\(Int(s.protein))\(s.proteinTarget.map { "/\(Int($0))" } ?? "")\u{2069} ג׳").monospacedDigit()
            if let next {
                Text("\(next.time) · \(next.name)").lineLimit(1)
            } else if let w = s.workoutName {
                Text(s.workoutDone ? "\(w): בוצע" : "אימון: \(w)").lineLimit(1)
            }
        }
        .font(.system(size: 13))
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

struct InlineView: View {
    var s: WidgetSummary
    var body: some View {
        Label("\(s.leftText) \(s.leftLabel) · חלבון \(Int(s.protein))", systemImage: "flame.fill")
    }
}

private struct NoDataView: View {
    var family: WidgetFamily
    var body: some View {
        switch family {
        case .accessoryInline: Text("פתחו את FITFLOW")
        case .accessoryCircular: Image(systemName: "flame.fill").font(.title2)
        default:
            VStack(spacing: 6) {
                Image(systemName: "flame.fill").font(.system(size: 26)).foregroundStyle(W.lime)
                Text("פתחו את FITFLOW כדי להתחיל").font(.system(size: 13, weight: .semibold))
                    .foregroundStyle(W.fg).multilineTextAlignment(.center)
            }
        }
    }
}

