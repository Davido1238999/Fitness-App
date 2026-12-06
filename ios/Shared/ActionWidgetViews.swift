import SwiftUI
import WidgetKit
import AppIntents

// Interactive widgets: today's workout (a set done with one tap, rest timer), the meal
// menu (eaten / skipped), the AI coach, and quick product scan. Data: WidgetSummary.

private func kg(_ w: Double) -> String { w.formatted(.number.precision(.fractionLength(0...1))) }

private struct Pill<I: AppIntent, Label: View>: View {
    var intent: I
    var filled = true
    var tint: Color = W.lime
    @ViewBuilder var label: Label
    var body: some View {
        Button(intent: intent) {
            label
                .font(.system(size: 13, weight: .bold))
                .foregroundStyle(filled ? Color.black.opacity(0.85) : W.fg)
                .frame(maxWidth: .infinity)
                .padding(.vertical, 8)
                .background(filled ? tint : Color.white.opacity(0.1), in: Capsule())
        }
        .buttonStyle(.plain)
    }
}

private struct Header: View {
    var icon: String
    var title: String
    var tint: Color = W.lime
    var trailing: String? = nil
    var body: some View {
        HStack(spacing: 5) {
            Image(systemName: icon).foregroundStyle(tint)
            Text(title).foregroundStyle(W.fg2).lineLimit(1)
            Spacer(minLength: 0)
            if let trailing { Text(trailing).foregroundStyle(W.fg2).monospacedDigit() }
        }
        .font(.system(size: 13, weight: .semibold))
    }
}

/// Dots for the sets of one exercise.
private struct SetDots: View {
    var done: Int
    var total: Int
    var size: CGFloat = 7
    var body: some View {
        HStack(spacing: 3) {
            ForEach(0..<max(total, 0), id: \.self) { i in
                Circle().fill(i < done ? W.lime : W.track).frame(width: size, height: size)
            }
        }
    }
}

private struct WorkoutEmpty: View {
    var s: WidgetSummary
    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Header(icon: "dumbbell.fill", title: "אימון היום")
            Spacer(minLength: 0)
            if s.restDay {
                Text("יום מנוחה").font(.system(size: 20, weight: .bold)).foregroundStyle(W.fg)
                Text("השרירים גדלים במנוחה. נתראה מחר.").font(.system(size: 12)).foregroundStyle(W.fg2)
            } else if s.workoutDone || (s.setsTotal > 0 && s.currentRow == nil) {
                Label("האימון הושלם", systemImage: "checkmark.seal.fill").font(.system(size: 18, weight: .bold)).foregroundStyle(W.lime)
                Text("\(s.setsDone) סטים היום. כל הכבוד!").font(.system(size: 12)).foregroundStyle(W.fg2)
            } else {
                Text("אין אימון מתוכנן להיום").font(.system(size: 16, weight: .semibold)).foregroundStyle(W.fg)
                Button(intent: OpenFitflowIntent(route: "workout")) {
                    Text("אימון חופשי").font(.system(size: 13, weight: .bold)).foregroundStyle(W.lime)
                }
                .buttonStyle(.plain)
            }
            Spacer(minLength: 0)
        }
    }
}

/// The exercise to do now, with "set done" and the rest countdown after it.
private struct CurrentSet: View {
    var s: WidgetSummary
    var row: WidgetSummary.WorkoutRow
    var compact = false
    var body: some View {
        VStack(alignment: .leading, spacing: compact ? 4 : 6) {
            Text(row.name).font(.system(size: compact ? 15 : 17, weight: .bold)).foregroundStyle(W.fg).lineLimit(compact ? 2 : 1)
                .minimumScaleFactor(0.8)
            HStack(spacing: 8) {
                Text("סט \(row.done + 1) מתוך \(row.sets)").foregroundStyle(W.fg)
                Text("\(row.reps) חזרות\(row.weight.map { " · \(kg($0)) ק״ג" } ?? "")").foregroundStyle(W.fg2)
            }
            .font(.system(size: 12, weight: .medium).monospacedDigit()).lineLimit(1).minimumScaleFactor(0.75)
            SetDots(done: row.done, total: row.sets)
            Spacer(minLength: 0)
            if let end = s.restUntil {
                HStack(spacing: 6) {
                    Image(systemName: "timer")
                    Text("מנוחה")
                    Text(timerInterval: Date()...end, countsDown: true).monospacedDigit().frame(maxWidth: 52)
                    Spacer(minLength: 0)
                    Button(intent: SetDoneIntent(rowId: row.id)) {
                        Image(systemName: "checkmark").font(.system(size: 13, weight: .heavy)).foregroundStyle(.black.opacity(0.85))
                            .frame(width: 30, height: 30).background(W.lime, in: Circle())
                    }
                    .buttonStyle(.plain)
                }
                .font(.system(size: 14, weight: .bold)).foregroundStyle(W.carbs)
            } else {
                Pill(intent: SetDoneIntent(rowId: row.id)) {
                    Label("סט בוצע", systemImage: "checkmark")
                }
            }
        }
    }
}

struct WorkoutSmallView: View {
    var s: WidgetSummary
    var body: some View {
        if let row = s.currentRow {
            VStack(alignment: .leading, spacing: 6) {
                Header(icon: "dumbbell.fill", title: s.workoutName ?? "אימון", trailing: "\(s.setsDone)/\(s.setsTotal)")
                CurrentSet(s: s, row: row, compact: true)
            }
        } else {
            WorkoutEmpty(s: s)
        }
    }
}

struct WorkoutMediumView: View {
    var s: WidgetSummary
    var body: some View {
        if let row = s.currentRow, let rows = s.workoutRows {
            HStack(spacing: 14) {
                VStack(alignment: .leading, spacing: 6) {
                    Header(icon: "dumbbell.fill", title: s.workoutName ?? "אימון")
                    CurrentSet(s: s, row: row)
                }
                VStack(alignment: .leading, spacing: 5) {
                    HStack {
                        Text("\(s.setsDone)/\(s.setsTotal) סטים").font(.system(size: 12, weight: .semibold).monospacedDigit()).foregroundStyle(W.fg2)
                        Spacer(minLength: 0)
                        Button(intent: OpenFitflowIntent(route: "workout")) {
                            Image(systemName: "arrow.up.left.square.fill").font(.system(size: 16)).foregroundStyle(W.fg2)
                        }
                        .buttonStyle(.plain)
                    }
                    ForEach(rows.prefix(5), id: \.id) { r in
                        HStack(spacing: 6) {
                            Image(systemName: r.done >= r.sets ? "checkmark.circle.fill" : (r.id == row.id ? "play.circle.fill" : "circle"))
                                .foregroundStyle(r.done >= r.sets || r.id == row.id ? W.lime : W.fg2)
                            Text(r.name).lineLimit(1).foregroundStyle(r.done >= r.sets ? W.fg2 : W.fg)
                            Spacer(minLength: 0)
                            Text("\(r.done)/\(r.sets)").monospacedDigit().foregroundStyle(W.fg2)
                        }
                        .font(.system(size: 12))
                    }
                    Spacer(minLength: 0)
                }
                .frame(width: 138)
            }
        } else {
            WorkoutEmpty(s: s)
        }
    }
}

struct WorkoutRectangularView: View {
    var s: WidgetSummary
    var body: some View {
        VStack(alignment: .leading, spacing: 1) {
            if let row = s.currentRow {
                HStack(spacing: 4) {
                    Image(systemName: "dumbbell.fill")
                    Text(row.name).fontWeight(.semibold).lineLimit(1)
                }
                .widgetAccentable()
                if let end = s.restUntil {
                    HStack(spacing: 4) { Text("מנוחה"); Text(timerInterval: Date()...end, countsDown: true).monospacedDigit() }
                } else {
                    Text("סט \(row.done + 1)/\(row.sets) · \(row.reps) חזרות").monospacedDigit()
                }
                Text("\(s.setsDone)/\(s.setsTotal) סטים היום").monospacedDigit()
            } else {
                Label(s.restDay ? "יום מנוחה" : (s.workoutDone ? "האימון הושלם" : "אין אימון היום"), systemImage: "dumbbell.fill")
                    .widgetAccentable()
            }
        }
        .font(.system(size: 13))
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

// MARK: - Meals

private func mealDetail(_ m: WidgetSummary.MealSlot) -> String {
    [m.kcal.map { "\($0) קלוריות" }, m.items.flatMap { $0.isEmpty ? nil : $0.prefix(3).joined(separator: ", ") }]
        .compactMap { $0 }.joined(separator: " · ")
}

struct MealSmallView: View {
    var s: WidgetSummary
    var body: some View {
        VStack(alignment: .leading, spacing: 5) {
            Header(icon: "fork.knife", title: "הארוחה הבאה", trailing: "\(s.meals.filter(\.done).count)/\(s.meals.count)")
            if let m = s.nextOpenMeal {
                Spacer(minLength: 0)
                Text(m.name).font(.system(size: 18, weight: .bold)).foregroundStyle(W.fg).lineLimit(1).minimumScaleFactor(0.8)
                Text("\u{2066}\(m.time)\u{2069}\(m.kcal.map { " · \($0) קלוריות" } ?? "")").font(.system(size: 12).monospacedDigit()).foregroundStyle(W.fg2)
                if let items = m.items, !items.isEmpty {
                    Text(items.prefix(2).joined(separator: ", ")).font(.system(size: 11)).foregroundStyle(W.fg2).lineLimit(1)
                }
                Spacer(minLength: 0)
                if let id = m.id {
                    Pill(intent: MealDoneIntent(mealId: id)) { Label("אכלתי", systemImage: "checkmark") }
                }
            } else {
                Spacer(minLength: 0)
                Label(s.meals.isEmpty ? "אין תפריט פעיל" : "כל הארוחות סומנו", systemImage: s.meals.isEmpty ? "list.bullet" : "checkmark.seal.fill")
                    .font(.system(size: 15, weight: .bold)).foregroundStyle(s.meals.isEmpty ? W.fg : W.lime)
                Spacer(minLength: 0)
            }
        }
    }
}

struct MealMediumView: View {
    var s: WidgetSummary
    var body: some View {
        VStack(alignment: .leading, spacing: 7) {
            Header(icon: "fork.knife", title: "התפריט של היום",
                   trailing: s.kcalTarget.map { "\(Int(s.kcal))/\(Int($0)) קלוריות" })
            if s.meals.isEmpty {
                Spacer(minLength: 0)
                Text("אין תפריט פעיל. אפשר ליצור אחד בלשונית תזונה.").font(.system(size: 13)).foregroundStyle(W.fg2)
                Spacer(minLength: 0)
            } else {
                let next = s.nextOpenMeal
                ForEach(s.meals.prefix(4), id: \.self) { m in
                    HStack(spacing: 8) {
                        Text(m.time).font(.system(size: 12).monospacedDigit()).foregroundStyle(W.fg2).frame(width: 38, alignment: .leading)
                        VStack(alignment: .leading, spacing: 0) {
                            Text(m.name).font(.system(size: 13, weight: m.id == next?.id ? .bold : .medium))
                                .foregroundStyle(m.done || m.skipped == true ? W.fg2 : W.fg).strikethrough(m.skipped == true)
                            if m.id == next?.id, !mealDetail(m).isEmpty {
                                Text(mealDetail(m)).font(.system(size: 10)).foregroundStyle(W.fg2).lineLimit(1)
                            }
                        }
                        Spacer(minLength: 0)
                        if let id = m.id {
                            if m.done {
                                Image(systemName: "checkmark.circle.fill").font(.system(size: 22)).foregroundStyle(W.lime)
                            } else if m.skipped == true {
                                Text("דילגת").font(.system(size: 11)).foregroundStyle(W.fg2)
                            } else {
                                if m.id == next?.id {
                                    Button(intent: MealDoneIntent(mealId: id, skip: true)) {
                                        Text("דלג").font(.system(size: 11, weight: .semibold)).foregroundStyle(W.fg2)
                                            .padding(.horizontal, 8).padding(.vertical, 5).background(Color.white.opacity(0.08), in: Capsule())
                                    }
                                    .buttonStyle(.plain)
                                }
                                Button(intent: MealDoneIntent(mealId: id)) {
                                    Image(systemName: "circle").font(.system(size: 22)).foregroundStyle(m.id == next?.id ? W.lime : W.fg2)
                                }
                                .buttonStyle(.plain)
                            }
                        }
                    }
                }
                Spacer(minLength: 0)
            }
        }
    }
}

// MARK: - AI coach

/// A small glowing orb, the coach's mark (as in the app's coach tab).
private struct Orb: View {
    var size: CGFloat = 30
    var body: some View {
        ZStack {
            Circle().fill(RadialGradient(colors: [W.lime, W.lime.opacity(0.35), .clear], center: .center, startRadius: 0, endRadius: size * 0.6))
            Image(systemName: "sparkles").font(.system(size: size * 0.45, weight: .bold)).foregroundStyle(.black.opacity(0.8))
        }
        .frame(width: size, height: size)
    }
}

struct CoachSmallView: View {
    var s: WidgetSummary
    var body: some View {
        Button(intent: OpenFitflowIntent(route: "coach")) {
            VStack(alignment: .leading, spacing: 6) {
                HStack(spacing: 6) {
                    Orb(size: 26)
                    Text("המאמן").font(.system(size: 13, weight: .semibold)).foregroundStyle(W.fg2)
                    Spacer(minLength: 0)
                    if let n = s.coachPending, n > 0 {
                        Text("\(n)").font(.system(size: 11, weight: .heavy)).foregroundStyle(.black)
                            .frame(minWidth: 18, minHeight: 18).background(W.lime, in: Circle())
                    }
                }
                Text(s.coachTip ?? "שאלו אותי כל דבר על התזונה, האימונים וההתקדמות שלכם.")
                    .font(.system(size: 13, weight: .medium)).foregroundStyle(W.fg).lineLimit(5)
                    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
                Label("שאל את המאמן", systemImage: "bubble.left.fill").font(.system(size: 12, weight: .bold)).foregroundStyle(W.lime)
            }
        }
        .buttonStyle(.plain)
    }
}

struct CoachMediumView: View {
    var s: WidgetSummary
    private let questions = [("חלבון", "האם אני אוכל מספיק חלבון?"), ("אימון הבא", "מה להעלות באימון הבא?")]
    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 8) {
                Orb()
                Text("המאמן האישי").font(.system(size: 14, weight: .semibold)).foregroundStyle(W.fg)
                Spacer(minLength: 0)
                if let n = s.coachPending, n > 0 {
                    Text(n == 1 ? "הצעה אחת מחכה" : "\(n) הצעות מחכות").font(.system(size: 11, weight: .bold)).foregroundStyle(.black.opacity(0.85))
                        .padding(.horizontal, 8).padding(.vertical, 4).background(W.lime, in: Capsule())
                }
            }
            Button(intent: OpenFitflowIntent(route: "coach")) {
                Text(s.coachTip ?? "שאלו אותי כל דבר על התזונה, האימונים וההתקדמות שלכם. אני רואה את הנתונים שלכם ועונה בהתאם.")
                    .font(.system(size: 13)).foregroundStyle(W.fg).lineLimit(3)
                    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
            }
            .buttonStyle(.plain)
            HStack(spacing: 6) {
                if s.checkinDue == true {
                    Pill(intent: OpenFitflowIntent(route: "coach:checkin")) { Label("בדיקה שבועית", systemImage: "chart.bar.doc.horizontal") }
                }
                ForEach(questions.prefix(s.checkinDue == true ? 1 : 2), id: \.0) { q in
                    Pill(intent: OpenFitflowIntent(route: "coach:ask:\(q.1)"), filled: false) { Text(q.0) }
                }
            }
        }
    }
}

// MARK: - Quick scan

struct ScanSmallView: View {
    var body: some View {
        VStack(spacing: 8) {
            Button(intent: OpenFitflowIntent(route: "scan")) {
                VStack(spacing: 6) {
                    Image(systemName: "barcode.viewfinder").font(.system(size: 34, weight: .semibold)).foregroundStyle(.black.opacity(0.85))
                    Text("סריקת מוצר").font(.system(size: 14, weight: .bold)).foregroundStyle(.black.opacity(0.85))
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .background(W.lime, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
            }
            .buttonStyle(.plain)
            Button(intent: OpenFitflowIntent(route: "photo")) {
                Label("צילום ארוחה", systemImage: "camera.fill").font(.system(size: 12, weight: .bold)).foregroundStyle(W.fg)
                    .frame(maxWidth: .infinity).padding(.vertical, 8).background(Color.white.opacity(0.1), in: Capsule())
            }
            .buttonStyle(.plain)
        }
    }
}

struct ScanCircularView: View {
    var body: some View {
        Button(intent: OpenFitflowIntent(route: "scan")) {
            ZStack {
                AccessoryWidgetBackground()
                Image(systemName: "barcode.viewfinder").font(.system(size: 24, weight: .semibold))
            }
        }
        .buttonStyle(.plain)
        .widgetAccentable()
    }
}
