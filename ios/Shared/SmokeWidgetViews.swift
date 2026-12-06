import AppIntents
import SwiftUI
import WidgetKit

/// Smoking widgets (in the app's widget gallery too, so they live in Shared).
struct SmokeSmallView: View {
    var s: SmokeState
    var body: some View {
        let count = s.count(), limit = s.limit()
        VStack(alignment: .leading, spacing: 6) {
            HStack(spacing: 4) {
                Image(systemName: "smoke.fill").foregroundStyle(count > limit ? W.over : W.lime)
                Text("עישון היום").foregroundStyle(W.fg2)
            }
            .font(.system(size: 13, weight: .semibold))
            Text("\u{2066}\(count)/\(limit)\u{2069}")
                .font(.system(size: 30, weight: .bold, design: .rounded).monospacedDigit())
                .foregroundStyle(count > limit ? W.over : W.fg)
                .contentTransition(.numericText())
            SmokeFreeLine(s: s).font(.system(size: 11)).foregroundStyle(W.fg2).lineLimit(1)
            Spacer(minLength: 0)
            Button(intent: LogCigaretteIntent()) {
                HStack(spacing: 4) { Image(systemName: "plus"); Text("סיגריה") }
                    .font(.system(size: 13, weight: .bold)).foregroundStyle(W.fg)
                    .frame(maxWidth: .infinity).padding(.vertical, 9)
                    .background(Color.white.opacity(0.14), in: Capsule())
            }
            .buttonStyle(.plain)
        }
    }
}

struct SmokeMediumView: View {
    var s: SmokeState
    var body: some View {
        let count = s.count(), limit = s.limit()
        HStack(spacing: 14) {
            VStack(alignment: .leading, spacing: 6) {
                Text("עישון היום").font(.system(size: 13, weight: .semibold)).foregroundStyle(W.fg2)
                Text("\u{2066}\(count)/\(limit)\u{2069}")
                    .font(.system(size: 34, weight: .bold, design: .rounded).monospacedDigit())
                    .foregroundStyle(count > limit ? W.over : W.fg)
                SmokeFreeLine(s: s).font(.system(size: 12)).foregroundStyle(W.fg2)
                Text("נחסכו \(Int(s.saved).formatted()) ₪").font(.system(size: 12, weight: .semibold)).foregroundStyle(W.lime)
            }
            Spacer(minLength: 0)
            Button(intent: LogCigaretteIntent()) {
                VStack(spacing: 4) {
                    Image(systemName: "plus").font(.system(size: 22, weight: .bold))
                    Text("סיגריה").font(.system(size: 12, weight: .semibold))
                }
                .foregroundStyle(W.fg)
                .frame(width: 80, height: 80)
                .background(Color.white.opacity(0.14), in: RoundedRectangle(cornerRadius: 20, style: .continuous))
            }
            .buttonStyle(.plain)
        }
    }
}

struct SmokeCircularView: View {
    var s: SmokeState
    var body: some View {
        let count = s.count(), limit = max(s.limit(), 1)
        Gauge(value: Double(min(count, limit)), in: 0...Double(limit)) {
            Image(systemName: "smoke.fill")
        } currentValueLabel: {
            Text("\(count)")
        }
        .gaugeStyle(.accessoryCircular)
        .widgetAccentable()
    }
}

/// "בלי סיגריה 2 שעות" — counts on by itself.
struct SmokeFreeLine: View {
    var s: SmokeState
    var body: some View {
        if s.logs.isEmpty { Text("עוד לא סומנה סיגריה") }
        else { Text("בלי סיגריה ") + Text(s.smokeFreeSince, style: .relative) }
    }
}
