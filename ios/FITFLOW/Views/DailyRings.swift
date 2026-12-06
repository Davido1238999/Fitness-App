import SwiftUI

/// Three rings for the day, in the spirit of Activity rings: calories eaten against the
/// target, minutes trained against the day's plan, and water against the goal.
struct DailyRings: View {
    @Environment(AppStore.self) private var app
    var date: ISODate

    struct Ring: Identifiable {
        let id: String
        var title: String
        var value: String
        var progress: Double
        var color: Color
        var icon: String
    }

    var body: some View {
        let rings = compute()
        Card {
            HStack(spacing: 18) {
                RingStack(rings: rings)
                    .frame(width: 128, height: 128)
                VStack(alignment: .leading, spacing: 12) {
                    ForEach(rings) { r in
                        HStack(spacing: 8) {
                            Image(systemName: r.icon).font(.system(size: 13, weight: .bold)).foregroundStyle(r.color).frame(width: 18)
                            VStack(alignment: .leading, spacing: 1) {
                                Text(r.title).font(.system(size: 12)).foregroundStyle(Theme.fg2)
                                Text(r.value).font(.system(size: 15, weight: .semibold).monospacedDigit()).foregroundStyle(r.color)
                            }
                            Spacer(minLength: 0)
                            if r.progress >= 1 {
                                Image(systemName: "checkmark.circle.fill").foregroundStyle(r.color).transition(.scale.combined(with: .opacity))
                            }
                        }
                    }
                }
            }
            if rings.allSatisfy({ $0.progress >= 1 }) {
                Label("סגרת את כל הטבעות היום!", systemImage: "sparkles").font(.system(size: 14, weight: .semibold)).foregroundStyle(Theme.lime)
            }
        }
        .accessibilityElement(children: .combine)
    }

    private func compute() -> [Ring] {
        let p = app.profile
        let kcal = app.data.consumed(date).calories
        let kcalTarget = Double(p?.calorie_target ?? 2000)
        let ml = app.data.water(date)
        let mlGoal = p?.water_goal_ml ?? 2500

        let day = app.data.workoutFor(date)
        let sessions = app.data.workout_sessions.filter { $0.date == date && $0.status != "abandoned" }
        let minutes = sessions.reduce(0) { sum, s in
            guard let a = Clock.parseISO(s.started_at) else { return sum }
            let b = s.ended_at.flatMap(Clock.parseISO) ?? Date()
            return sum + max(0, Int(b.timeIntervalSince(a) / 60))
        }
        let rest = day?.is_rest == true && sessions.isEmpty
        // A busy day or a flexible workout aims at its short version.
        let goal = app.data.trainingGoal(date)

        return [
            Ring(id: "food", title: "תזונה", value: "\(Int(kcal).formatted()) / \(Int(kcalTarget).formatted())",
                 progress: kcal / kcalTarget, color: Theme.lime, icon: "fork.knife"),
            Ring(id: "move", title: rest ? "יום מנוחה" : "אימון", value: rest ? "מנוחה זה גם אימון" : "\(minutes) / \(goal) דק׳",
                 progress: rest ? 1 : Double(minutes) / Double(goal), color: Theme.fat, icon: "figure.run"),
            Ring(id: "water", title: "מים", value: "\(ml.formatted()) / \(mlGoal.formatted()) מ״ל",
                 progress: Double(ml) / Double(mlGoal), color: Theme.water, icon: "drop.fill"),
        ]
    }
}

/// Concentric rings that fill with a spring; past 100% a ring keeps going round with a
/// shadow on its tip, as on the Watch.
private struct RingStack: View {
    var rings: [DailyRings.Ring]
    @State private var shown = false
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        GeometryReader { g in
            let size = min(g.size.width, g.size.height)
            let line = size * 0.12
            ZStack {
                ForEach(Array(rings.enumerated()), id: \.element.id) { i, r in
                    let inset = CGFloat(i) * (line + 3)
                    RingShape(progress: shown ? min(r.progress, 2) : 0, color: r.color, line: line)
                        .padding(inset + line / 2)
                        .animation(reduceMotion ? nil : .spring(duration: 1.3, bounce: 0.2).delay(0.15 + Double(i) * 0.12), value: shown)
                        .animation(.spring(duration: 0.7, bounce: 0.25), value: r.progress)
                }
            }
            .frame(width: size, height: size)
        }
        .onAppear { shown = true }
    }
}

private struct RingShape: View, Animatable {
    var progress: Double
    var color: Color
    var line: CGFloat
    var animatableData: Double {
        get { progress }
        set { progress = newValue }
    }

    var body: some View {
        ZStack {
            Circle().stroke(color.opacity(0.18), lineWidth: line)
            Circle().trim(from: 0, to: min(progress, 1))
                .stroke(AngularGradient(colors: [color.opacity(0.75), color], center: .center, startAngle: .degrees(0), endAngle: .degrees(360 * min(progress, 1))),
                        style: StrokeStyle(lineWidth: line, lineCap: .round))
                .rotationEffect(.degrees(-90))
            if progress > 1 {
                // Second lap with a shadowed tip.
                Circle().trim(from: 0, to: progress - 1)
                    .stroke(color, style: StrokeStyle(lineWidth: line, lineCap: .round))
                    .rotationEffect(.degrees(-90))
                    .shadow(color: .black.opacity(0.5), radius: line * 0.3)
            }
        }
        .environment(\.layoutDirection, .leftToRight)   // rings fill clockwise in every language
    }
}
