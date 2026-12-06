import SwiftUI

private func ltr(_ s: String) -> String { "\u{2066}\(s)\u{2069}" }

// MARK: - Today

struct TodayPage: View {
    var day: WatchDay
    private var store: WatchStore { .shared }
    private var kcalProgress: Double { Double(day.kcal) / Double(max(day.kcalTarget ?? 1, 1)) }

    var body: some View {
        ScrollView {
            VStack(spacing: 10) {
                ZStack {
                    Circle().stroke(Color.white.opacity(0.12), lineWidth: 9)
                    Circle().trim(from: 0, to: min(1, kcalProgress)).stroke(WT.lime, style: StrokeStyle(lineWidth: 9, lineCap: .round)).rotationEffect(.degrees(-90))
                    if let t = day.proteinTarget, t > 0 {
                        Circle().stroke(Color.white.opacity(0.1), lineWidth: 6).padding(13)
                        Circle().trim(from: 0, to: min(1, Double(day.protein) / Double(t))).stroke(WT.protein, style: StrokeStyle(lineWidth: 6, lineCap: .round))
                            .rotationEffect(.degrees(-90)).padding(13)
                    }
                    VStack(spacing: 0) {
                        Text(day.kcalTarget.map { "\(max(0, $0 - day.kcal))" } ?? "\(day.kcal)")
                            .font(.system(size: 26, weight: .bold, design: .rounded).monospacedDigit())
                        Text(day.kcalTarget != nil ? "קלוריות נשארו" : "קלוריות").font(.system(size: 11)).foregroundStyle(.secondary)
                    }
                }
                .frame(width: 118, height: 118)
                if let t = day.proteinTarget {
                    Label("חלבון \(ltr("\(day.protein)/\(t)")) ג׳", systemImage: "circle.fill")
                        .font(.system(size: 13)).foregroundStyle(WT.protein).labelStyle(.titleAndIcon)
                }
                VStack(spacing: 6) {
                    HStack {
                        Image(systemName: "drop.fill").foregroundStyle(WT.water)
                        Text("\(ltr("\(liters(day.waterMl))/\(liters(day.waterGoal))")) ל׳").monospacedDigit()
                        Spacer()
                    }
                    .font(.system(size: 14, weight: .semibold))
                    ProgressView(value: min(1, Double(day.waterMl) / Double(max(day.waterGoal, 1)))).tint(WT.water)
                    HStack(spacing: 6) {
                        Button("+250") { store.addWater(250) }.tint(WT.water)
                        Button("+500") { store.addWater(500) }.tint(WT.water)
                    }
                    .font(.system(size: 14, weight: .bold))
                }
            }
            .padding(.horizontal, 4)
        }
        .navigationTitle("היום")
    }

    private func liters(_ ml: Int) -> String { (Double(ml) / 1000).formatted(.number.precision(.fractionLength(0...1))) }
}

// MARK: - Workout

struct WorkoutPage: View {
    var day: WatchDay
    private var store: WatchStore { .shared }
    private var workout: WorkoutManager { .shared }
    @State private var confirmFinish = false

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 8) {
                HStack {
                    Image(systemName: "dumbbell.fill").foregroundStyle(WT.lime)
                    Text(day.workoutName ?? "אימון").font(.system(size: 14, weight: .semibold)).lineLimit(1)
                    Spacer()
                    if day.setsTotal > 0 { Text("\(day.setsDone)/\(day.setsTotal)").font(.system(size: 13).monospacedDigit()).foregroundStyle(.secondary) }
                }
                if workout.running { liveStats }
                if let row = day.currentRow, !day.workoutDone {
                    current(row)
                } else if day.restDay {
                    Text("יום מנוחה. נתראה מחר.").font(.system(size: 15, weight: .semibold))
                } else if day.workoutDone || day.setsTotal > 0 {
                    Label("האימון הושלם", systemImage: "checkmark.seal.fill").font(.system(size: 16, weight: .bold)).foregroundStyle(WT.lime)
                } else {
                    Text("אין אימון מתוכנן היום").font(.system(size: 15, weight: .semibold))
                }
                if !day.restDay && !day.workoutDone {
                    if workout.running {
                        Button("סיום אימון", role: .destructive) { confirmFinish = true }
                    } else {
                        Button { Task { await workout.start() } } label: { Label("התחל מדידה", systemImage: "heart.fill") }
                            .tint(WT.heart)
                    }
                }
                if let e = workout.error { Text(e).font(.system(size: 11)).foregroundStyle(.secondary) }
            }
            .padding(.horizontal, 4)
        }
        .confirmationDialog("לסיים את האימון?", isPresented: $confirmFinish) {
            Button("סיום ושמירה") {
                Task {
                    let saved = await workout.finish()
                    store.finishWorkout(savedToHealth: saved)
                }
            }
            Button("ביטול", role: .cancel) {}
        }
    }

    private var liveStats: some View {
        HStack(spacing: 10) {
            Label("\(workout.heartRate.map(String.init) ?? "–")", systemImage: "heart.fill").foregroundStyle(WT.heart)
            Label("\(workout.activeKcal)", systemImage: "flame.fill").foregroundStyle(WT.rest)
            Spacer()
            if let start = workout.startDate {
                Text(start, style: .timer).monospacedDigit().foregroundStyle(.secondary)
            }
        }
        .font(.system(size: 14, weight: .semibold).monospacedDigit())
    }

    @ViewBuilder private func current(_ row: WatchDay.Row) -> some View {
        Text(row.name).font(.system(size: 17, weight: .bold)).lineLimit(2).minimumScaleFactor(0.8)
        Text("סט \(row.done + 1) מתוך \(row.sets) · \(row.reps) חזרות\(row.weight.map { " · \($0.formatted(.number.precision(.fractionLength(0...1)))) ק״ג" } ?? "")")
            .font(.system(size: 13).monospacedDigit()).foregroundStyle(.secondary)
        HStack(spacing: 3) {
            ForEach(0..<row.sets, id: \.self) { i in Circle().fill(i < row.done ? WT.lime : Color.white.opacity(0.15)).frame(width: 7, height: 7) }
        }
        if let end = store.restUntil, end > Date() {
            HStack {
                Image(systemName: "timer")
                Text("מנוחה")
                Text(timerInterval: Date()...end, countsDown: true).monospacedDigit()
                Spacer()
                Button { store.skipRest() } label: { Image(systemName: "forward.fill") }.buttonStyle(.plain)
            }
            .font(.system(size: 16, weight: .bold)).foregroundStyle(WT.rest)
        }
        Button { store.setDone(row) } label: { Label("סט בוצע", systemImage: "checkmark") }
            .tint(WT.lime).font(.system(size: 15, weight: .bold))
    }
}

// MARK: - Meals

struct MealsPage: View {
    var day: WatchDay
    private var store: WatchStore { .shared }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 8) {
                HStack {
                    Image(systemName: "fork.knife").foregroundStyle(WT.lime)
                    Text("התפריט").font(.system(size: 14, weight: .semibold))
                    Spacer()
                    Text("\(day.meals.filter(\.done).count)/\(day.meals.count)").font(.system(size: 13).monospacedDigit()).foregroundStyle(.secondary)
                }
                if day.meals.isEmpty {
                    Text("אין תפריט פעיל").foregroundStyle(.secondary)
                }
                if let m = day.nextMeal {
                    VStack(alignment: .leading, spacing: 4) {
                        Text("\(m.name) · \(ltr(m.time))").font(.system(size: 16, weight: .bold))
                        if let k = m.kcal { Text("\(k) קלוריות").font(.system(size: 12)).foregroundStyle(.secondary) }
                        if !m.items.isEmpty { Text(m.items.prefix(3).joined(separator: ", ")).font(.system(size: 12)).foregroundStyle(.secondary).lineLimit(2) }
                        HStack(spacing: 6) {
                            Button { store.meal(m.id) } label: { Label("אכלתי", systemImage: "checkmark") }.tint(WT.lime)
                            Button("דלג") { store.meal(m.id, skip: true) }.tint(.gray)
                        }
                        .font(.system(size: 14, weight: .bold))
                    }
                    .padding(8)
                    .background(Color.white.opacity(0.08), in: RoundedRectangle(cornerRadius: 12))
                }
                ForEach(day.meals.filter { $0.id != day.nextMeal?.id }) { m in
                    HStack {
                        Image(systemName: m.done ? "checkmark.circle.fill" : (m.skipped ? "xmark.circle" : "circle"))
                            .foregroundStyle(m.done ? WT.lime : .secondary)
                        Text(m.name).lineLimit(1)
                        Spacer()
                        Text(m.time).monospacedDigit().foregroundStyle(.secondary)
                    }
                    .font(.system(size: 13))
                }
            }
            .padding(.horizontal, 4)
        }
    }
}

// MARK: - Coach

struct CoachPage: View {
    var day: WatchDay
    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 8) {
                HStack(spacing: 6) {
                    Image(systemName: "sparkles").foregroundStyle(WT.lime)
                    Text("המאמן").font(.system(size: 14, weight: .semibold))
                }
                Text(day.coachTip ?? "שאלו את המאמן באייפון, והתובנה האחרונה תופיע כאן.")
                    .font(.system(size: 15))
                Text("לשיחה מלאה פתחו את לשונית המאמן באייפון.").font(.system(size: 11)).foregroundStyle(.secondary)
            }
            .padding(.horizontal, 4)
        }
    }
}

// MARK: - Smoking

struct SmokePage: View {
    var day: WatchDay
    @State private var confirm = false
    private var store: WatchStore { .shared }

    var body: some View {
        let count = day.smokeToday ?? 0
        let limit = day.smokeLimit ?? 0
        let over = count > limit
        VStack(spacing: 8) {
            Text("עישון היום").font(.system(size: 13)).foregroundStyle(.secondary)
            Text(ltr("\(count)/\(limit)")).font(.system(size: 34, weight: .bold, design: .rounded).monospacedDigit())
                .foregroundStyle(over ? WT.danger : WT.lime)
            if let last = day.smokeLast {
                (Text("בלי סיגריה ") + Text(last, style: .relative)).font(.system(size: 12)).foregroundStyle(.secondary)
                    .multilineTextAlignment(.center)
            }
            Button {
                store.smoke()
            } label: {
                Label("סימון סיגריה", systemImage: "plus")
            }
            .tint(over ? WT.danger : .gray)
        }
        .padding(.horizontal, 6)
    }
}
