import ActivityKit
import SwiftUI
import WidgetKit

struct WorkoutLiveActivity: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: WorkoutActivityAttributes.self) { ctx in
            LockScreenWorkout(attributes: ctx.attributes, state: ctx.state)
                .environment(\.layoutDirection, .rightToLeft)
                .activityBackgroundTint(W.bg)
                .activitySystemActionForegroundColor(W.lime)
        } dynamicIsland: { ctx in
            let s = ctx.state
            let a = ctx.attributes
            return DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    VStack(alignment: .leading, spacing: 2) {
                        Label(a.name, systemImage: "dumbbell.fill").font(.system(size: 13, weight: .semibold)).foregroundStyle(W.lime).lineLimit(1)
                        Text(a.startedAt, style: .timer).font(.system(size: 22, weight: .bold, design: .rounded).monospacedDigit()).foregroundStyle(W.fg)
                    }
                    .padding(.leading, 4)
                }
                DynamicIslandExpandedRegion(.trailing) {
                    VStack(alignment: .trailing, spacing: 2) {
                        Text("סטים").font(.system(size: 12)).foregroundStyle(W.fg2)
                        Text(s.setsTotal.map { "\(s.setsDone)/\($0)" } ?? "\(s.setsDone)")
                            .font(.system(size: 22, weight: .bold, design: .rounded).monospacedDigit()).foregroundStyle(W.fg)
                    }
                    .padding(.trailing, 4)
                }
                DynamicIslandExpandedRegion(.bottom) {
                    WorkoutNow(state: s, compact: true).padding(.horizontal, 4)
                }
            } compactLeading: {
                // Fixed size and a little inset, so the icon sits inside the island's curve.
                Image(systemName: (s.restEnd ?? .distantPast) > Date() ? "timer" : "dumbbell.fill")
                    .font(.system(size: 13, weight: .semibold))
                    .foregroundStyle((s.restEnd ?? .distantPast) > Date() ? W.carbs : W.lime)
                    .frame(width: 22, height: 22)
                    .padding(.leading, 6)
            } compactTrailing: {
                // Timer text is greedy: give it a fixed width and pin it to the trailing edge.
                Group {
                    if let end = s.restEnd, end > Date() {
                        Text(timerInterval: Date()...end, countsDown: true, showsHours: false).foregroundStyle(W.carbs)
                    } else {
                        Text(timerInterval: a.startedAt...Date.distantFuture, countsDown: false, showsHours: false).foregroundStyle(W.lime)
                    }
                }
                .font(.system(size: 14, weight: .semibold).monospacedDigit())
                .multilineTextAlignment(.trailing)
                .frame(width: 44, alignment: .trailing)
                .padding(.trailing, 2)
            } minimal: {
                if let end = s.restEnd, end > Date() {
                    Image(systemName: "timer").foregroundStyle(W.carbs)
                } else {
                    Image(systemName: "dumbbell.fill").foregroundStyle(W.lime)
                }
            }
            .keylineTint(W.lime)
        }
    }
}

/// Current exercise, rest countdown and the "set done" button.
private struct WorkoutNow: View {
    var state: WorkoutActivityAttributes.ContentState
    var compact = false
    var body: some View {
        HStack(spacing: 10) {
            VStack(alignment: .leading, spacing: 2) {
                if let end = state.restEnd, end > Date() {
                    HStack(spacing: 5) {
                        Image(systemName: "timer")
                        Text("מנוחה")
                        Text(timerInterval: Date()...end, countsDown: true).monospacedDigit()
                    }
                    .font(.system(size: compact ? 17 : 19, weight: .bold)).foregroundStyle(W.carbs)
                    if let ex = state.exercise { Text("הבא: \(ex)").font(.system(size: 13)).foregroundStyle(W.fg2).lineLimit(1) }
                } else if let ex = state.exercise {
                    Text(ex).font(.system(size: compact ? 16 : 18, weight: .bold)).foregroundStyle(W.fg).lineLimit(1)
                    Text([state.setLabel, state.detail].compactMap { $0 }.joined(separator: " · "))
                        .font(.system(size: 13).monospacedDigit()).foregroundStyle(W.fg2).lineLimit(1)
                } else {
                    Text("בחרו תרגיל באפליקציה").font(.system(size: 15, weight: .semibold)).foregroundStyle(W.fg)
                }
            }
            Spacer(minLength: 0)
            if let row = state.rowId {
                Button(intent: LiveSetDoneIntent(rowId: row)) {
                    Label("סט בוצע", systemImage: "checkmark").font(.system(size: 14, weight: .bold))
                        .foregroundStyle(.white)
                        .padding(.horizontal, 14).padding(.vertical, 9)
                        .background(W.lime, in: Capsule())
                }
                .buttonStyle(.plain)
            }
        }
    }
}

private struct LockScreenWorkout: View {
    var attributes: WorkoutActivityAttributes
    var state: WorkoutActivityAttributes.ContentState
    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .firstTextBaseline) {
                Label(attributes.name, systemImage: "dumbbell.fill").font(.system(size: 14, weight: .semibold)).foregroundStyle(W.lime).lineLimit(1)
                Spacer(minLength: 8)
                Text(attributes.startedAt, style: .timer).font(.system(size: 20, weight: .bold, design: .rounded).monospacedDigit())
                    .foregroundStyle(W.fg).multilineTextAlignment(.trailing).frame(maxWidth: 90, alignment: .trailing)
            }
            WorkoutNow(state: state)
            HStack(spacing: 14) {
                Text("\(state.setsTotal.map { "\(state.setsDone)/\($0)" } ?? "\(state.setsDone)") סטים")
                Text("\(state.volumeKg.formatted()) ק״ג נפח")
                if let total = state.setsTotal, total > 0 {
                    ProgressView(value: Double(min(state.setsDone, total)), total: Double(total)).tint(W.lime)
                }
            }
            .font(.system(size: 12, weight: .medium).monospacedDigit()).foregroundStyle(W.fg2)
        }
        .padding(16)
    }
}
