import SwiftUI
import WidgetKit
import AppIntents

// The water widget: today's water against the goal, with buttons that add a glass
// without opening the app (AddWaterIntent).

private func liters(_ ml: Int) -> String {
    (Double(ml) / 1000).formatted(.number.precision(.fractionLength(0...1)))
}

private struct WaterButton: View {
    var ml: Int
    var compact = false
    var body: some View {
        Button(intent: AddWaterIntent(ml: ml)) {
            HStack(spacing: 4) {
                Image(systemName: "plus")
                Text("\(ml) מ״ל")
            }
            .font(.system(size: compact ? 12 : 13, weight: .bold))
            .foregroundStyle(Color.black.opacity(0.85))
            .frame(maxWidth: .infinity)
            .padding(.vertical, compact ? 7 : 9)
            .background(W.water, in: Capsule())
        }
        .buttonStyle(.plain)
    }
}

/// A glass that fills with the day's water.
private struct Glass: View {
    var progress: Double
    var body: some View {
        GeometryReader { g in
            ZStack(alignment: .bottom) {
                RoundedRectangle(cornerRadius: 8, style: .continuous).fill(W.track)
                RoundedRectangle(cornerRadius: 8, style: .continuous)
                    .fill(LinearGradient(colors: [W.water, W.water.opacity(0.6)], startPoint: .top, endPoint: .bottom))
                    .frame(height: max(6, g.size.height * min(1, progress)))
            }
        }
    }
}

struct WaterSmallView: View {
    var s: WidgetSummary
    private var goal: Int { s.waterGoal ?? 2500 }
    private var progress: Double { Double(s.waterMl) / Double(max(goal, 1)) }
    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(alignment: .top, spacing: 10) {
                VStack(alignment: .leading, spacing: 2) {
                    HStack(spacing: 4) {
                        Image(systemName: "drop.fill").foregroundStyle(W.water)
                        Text("מים").foregroundStyle(W.fg2)
                    }
                    .font(.system(size: 13, weight: .semibold))
                    Spacer(minLength: 0)
                    Text("\(liters(s.waterMl)) ל׳")
                        .font(.system(size: 28, weight: .bold, design: .rounded).monospacedDigit())
                        .foregroundStyle(W.fg)
                        .contentTransition(.numericText())
                        .minimumScaleFactor(0.6)
                    Text(progress >= 1 ? "היעד הושג" : "מתוך \(liters(goal)) ל׳")
                        .font(.system(size: 12)).foregroundStyle(W.fg2)
                }
                Spacer(minLength: 0)
                Glass(progress: progress).frame(width: 26)
            }
            WaterButton(ml: 250)
        }
    }
}

struct WaterMediumView: View {
    var s: WidgetSummary
    private var goal: Int { s.waterGoal ?? 2500 }
    private var progress: Double { Double(s.waterMl) / Double(max(goal, 1)) }
    var body: some View {
        HStack(spacing: 16) {
            Glass(progress: progress).frame(width: 34)
            VStack(alignment: .leading, spacing: 6) {
                HStack(spacing: 4) {
                    Image(systemName: "drop.fill").foregroundStyle(W.water)
                    Text("מים היום").foregroundStyle(W.fg2)
                }
                .font(.system(size: 13, weight: .semibold))
                HStack(alignment: .firstTextBaseline, spacing: 6) {
                    Text("\(liters(s.waterMl))")
                        .font(.system(size: 34, weight: .bold, design: .rounded).monospacedDigit())
                        .foregroundStyle(W.fg)
                        .contentTransition(.numericText())
                    Text("מתוך \(liters(goal)) ל׳").font(.system(size: 13)).foregroundStyle(W.fg2)
                }
                Text(progress >= 1 ? "כל הכבוד, הגעת ליעד" : "עוד \(max(0, goal - s.waterMl)) מ״ל ליעד")
                    .font(.system(size: 12)).foregroundStyle(W.fg2)
                Spacer(minLength: 0)
                HStack(spacing: 8) {
                    WaterButton(ml: 250, compact: true)
                    WaterButton(ml: 500, compact: true)
                }
            }
        }
    }
}

/// Lock screen: the whole circle is a button that adds a glass.
struct WaterCircularView: View {
    var s: WidgetSummary
    var body: some View {
        Button(intent: AddWaterIntent(ml: 250)) {
            Gauge(value: min(1, Double(s.waterMl) / Double(max(s.waterGoal ?? 2500, 1)))) {
                Image(systemName: "drop.fill")
            } currentValueLabel: {
                VStack(spacing: -2) {
                    Text(liters(s.waterMl)).font(.system(size: 14, weight: .bold).monospacedDigit())
                    Image(systemName: "plus").font(.system(size: 9, weight: .bold))
                }
            }
            .gaugeStyle(.accessoryCircularCapacity)
        }
        .buttonStyle(.plain)
        .widgetAccentable()
    }
}
