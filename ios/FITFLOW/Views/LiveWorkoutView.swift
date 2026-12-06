import SwiftUI
import UIKit
import UserNotifications

struct LiveWorkoutView: View {
    @Environment(AppStore.self) private var app
    @Environment(\.dismiss) private var dismiss
    @State private var extra: [ID] = []
    @State private var restStart: Date?
    @State private var restEnd: Date?
    @State private var showPicker = false
    @State private var showFinish = false
    @State private var confirmEmpty = false
    @State private var confirmAbandon = false
    @State private var notes = ""
    /// Set by the alert; the work runs once the alert has gone, so the screen is not
    /// dismissed while the alert is still animating out (that can leave the UI stuck).
    @State private var pendingEnd: PendingEnd?
    private enum PendingEnd { case finish, abandon }
    @State private var pr: String?
    @State private var detail: Exercise?

    var body: some View {
        NavigationStack {
            if let s = app.data.openSession {
                content(s)
            } else {
                VStack(spacing: 16) {
                    EmptyState(icon: "checkmark.circle", title: "האימון נשמר", text: "")
                    Button("סגירה") { dismiss() }.buttonStyle(.primary).padding(.horizontal, 40)
                }
                .task {
                    // Nothing to show: close by itself.
                    try? await Task.sleep(for: .milliseconds(600))
                    dismiss()
                }
            }
        }
    }

    private func planned(_ s: WorkoutSession) -> [WorkoutDayExercise] {
        s.workout_day_id.map { app.data.dayExercises($0) } ?? []
    }

    private func exerciseIds(_ s: WorkoutSession) -> [ID] {
        var ids = planned(s).map(\.exercise_id)
        for id in app.data.workout_sets.filter({ $0.session_id == s.id }).map(\.exercise_id) + extra where !ids.contains(id) { ids.append(id) }
        return ids
    }

    private func sets(_ s: WorkoutSession) -> [WorkoutSet] { app.data.workout_sets.filter { $0.session_id == s.id } }

    private func content(_ s: WorkoutSession) -> some View {
        let ids = exerciseIds(s)
        return ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                header(s)
                if s.isRun(app.data) { RunTrackerCard(session: s) }
                restBanner
                if let pr {
                    HStack(spacing: 10) {
                        Image(systemName: "trophy.fill")
                        Text(pr).fontWeight(.semibold)
                        Spacer(minLength: 0)
                        Button { self.pr = nil } label: { Image(systemName: "xmark").font(.system(size: 13, weight: .bold)) }
                            .accessibilityLabel("סגירה")
                    }
                    .padding(14).foregroundStyle(.black)
                    .background(LinearGradient(colors: [Color(hex: 0xffd66b), Theme.carbs], startPoint: .top, endPoint: .bottom), in: Capsule())
                    .transition(.scale.combined(with: .opacity))
                }
                if ids.isEmpty && s.isRun(app.data) {
                    EmptyView()
                } else if ids.isEmpty {
                    emptyState
                } else {
                    ForEach(ids, id: \.self) { id in
                        if let row = planned(s).first(where: { $0.exercise_id == id }), Segment.applies(row.reps) {
                            SegmentCard(session: s, exerciseId: id, plan: row)
                        } else {
                        ExerciseLogCard(session: s, exerciseId: id, plan: planned(s).first { $0.exercise_id == id },
                                        onLogged: { rest, prs in
                                            startRest(rest)
                                            if let p = prs.first {
                                                Haptics.success()
                                                withAnimation(.spring) {
                                                    pr = "שיא חדש! \(Training.prLabel(p.kind)): \(p.value.clean)" + (p.previous.map { " (קודם \($0.clean))" } ?? "")
                                                }
                                            }
                                        },
                                        onInfo: { detail = app.data.exercise(id) })
                        }
                    }
                    Button { showPicker = true } label: { Label("הוספת תרגיל", systemImage: "plus").frame(maxWidth: .infinity) }
                        .buttonStyle(.secondary)
                }
            }
            .padding(16)
            .animation(.spring(duration: 0.3), value: restEnd)
        }
        .scrollDismissesKeyboard(.interactively)
        .background(ScreenBackground())
        .safeAreaInset(edge: .bottom) {
            VStack(spacing: 0) {
                Button { tapFinish(s) } label: {
                    // In RTL the first item sits on the right: text, then the flag on its left.
                    HStack(spacing: 8) {
                        Text("סיום אימון")
                        Image(systemName: "flag.checkered")
                    }
                }
                .buttonStyle(LightButtonStyle())
                .padding(.horizontal, 16).padding(.top, 10).padding(.bottom, 6)
            }
            .background(LinearGradient(colors: [Theme.bg.opacity(0), Theme.bg.opacity(0.95)], startPoint: .top, endPoint: .center).ignoresSafeArea())
        }
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .cancellationAction) {
                Button { dismiss() } label: {
                    HStack(spacing: 4) { Image(systemName: "chevron.down"); Text("מזער") }
                        .font(.system(size: 15, weight: .semibold)).padding(.horizontal, 4)
                }
                    .accessibilityHint("האימון ממשיך ברקע")
            }
            ToolbarItem(placement: .primaryAction) {
                Menu {
                    Button { showPicker = true } label: { Label("הוספת תרגיל", systemImage: "plus") }
                    Button(role: .destructive) { confirmAbandon = true } label: { Label("ביטול האימון", systemImage: "trash") }
                } label: { Image(systemName: "ellipsis.circle") }
                .accessibilityLabel("אפשרויות")
            }
        }
        .sheet(isPresented: $showPicker) { ExercisePickerSheet { ex in
            if ex.isCustom, !app.data.exercises.contains(where: { $0.id == ex.id }) { app.upsert(\.exercises, .exercises, CustomExerciseRow(ex, owner: app.userId)) }
            extra.append(ex.id)
        } }
        .sheet(item: $detail) { ex in NavigationStack { ExerciseDetailView(exercise: ex) } }
        .alert("לסיים את האימון?", isPresented: $showFinish) {
            TextField("הערות (לא חובה)", text: $notes)
            Button("סיום ושמירה") { pendingEnd = .finish }
            Button("להמשיך להתאמן", role: .cancel) {}
        } message: {
            let all = sets(s)
            Text("\(all.count) סטים · \(Int(all.reduce(0) { $0 + $1.weight_kg * Double($1.reps) }).formatted()) ק״ג נפח כולל")
        }
        .alert("עוד לא רשמת אף סט", isPresented: $confirmEmpty) {
            Button("ביטול האימון בלי לשמור", role: .destructive) { pendingEnd = .abandon }
            Button("להמשיך להתאמן", role: .cancel) {}
        } message: { Text("אין מה לשמור באימון הזה.") }
        .confirmationDialog("לבטל את האימון?", isPresented: $confirmAbandon, titleVisibility: .visible) {
            Button("ביטול האימון", role: .destructive) { pendingEnd = .abandon }
            Button("חזרה לאימון", role: .cancel) {}
        } message: { Text("סטים שכבר נרשמו יישמרו ביומן.") }
        .onChange(of: showFinish || confirmEmpty || confirmAbandon) { _, open in
            guard !open, let end = pendingEnd else { return }
            pendingEnd = nil
            let notes = notes.isEmpty ? nil : notes
            self.notes = ""
            Task { @MainActor in
                try? await Task.sleep(for: .milliseconds(350))
                cancelRest()
                dismiss()
                try? await Task.sleep(for: .milliseconds(300))
                if end == .finish { app.finishWorkout(s.id, notes: notes) } else { app.abandonWorkout(s.id) }
            }
        }
        .onAppear {
            UIApplication.shared.isIdleTimerDisabled = true
            // Rest started outside this screen (Live Activity, widget, watch).
            if restEnd == nil, let end = LiveActivityBridge.restEnd, end > Date() { restStart = Date(); restEnd = end }
            LiveActivityBridge.sync(app.data)
            #if DEBUG
            // -liveTapFinish: presses "סיום אימון" (for screenshots of what follows).
            if ProcessInfo.processInfo.arguments.contains("-liveTapFinish") {
                Task { try? await Task.sleep(for: .seconds(2)); tapFinish(s) }
            }
            // -liveAutoFinish: opens "finish", then chooses "סיום ושמירה" (tests the closing path).
            if ProcessInfo.processInfo.arguments.contains("-liveAutoFinish") {
                Task {
                    try? await Task.sleep(for: .seconds(2)); showFinish = true
                    try? await Task.sleep(for: .seconds(2)); pendingEnd = .finish; showFinish = false
                }
            }
            #endif
        }
        .onDisappear { UIApplication.shared.isIdleTimerDisabled = false }
    }

    private func tapFinish(_ s: WorkoutSession) {
        Haptics.tap()
        if sets(s).isEmpty { confirmEmpty = true } else { showFinish = true }
    }

    // MARK: Header

    private func header(_ s: WorkoutSession) -> some View {
        let all = sets(s)
        let volume = all.reduce(0) { $0 + $1.weight_kg * Double($1.reps) }
        let exercises = Set(all.map(\.exercise_id)).count
        return VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 8) {
                Circle().fill(Theme.danger).frame(width: 8, height: 8)
                Text("מתבצע עכשיו").font(.system(size: 13, weight: .semibold)).foregroundStyle(Theme.fg2)
            }
            Text(s.name).font(.system(size: 24, weight: .bold))
            TimelineView(.periodic(from: .now, by: 1)) { ctx in
                let start = Clock.parseISO(s.started_at) ?? ctx.date
                Text(Clock.duration(Int(ctx.date.timeIntervalSince(start))))
                    .font(.system(size: 40, weight: .bold, design: .rounded).monospacedDigit())
                    .contentTransition(.numericText())
            }
            let plan = planned(s)
            if !plan.isEmpty {
                // One segment per planned exercise, filled once its sets are done.
                let done = plan.map { row in all.filter { $0.exercise_id == row.exercise_id }.count >= row.sets }
                VStack(alignment: .leading, spacing: 6) {
                    HStack(spacing: 4) {
                        ForEach(Array(done.enumerated()), id: \.offset) { _, d in
                            Capsule().fill(d ? Color.white : Color.white.opacity(0.15)).frame(height: 4)
                        }
                    }
                    .animation(.spring(duration: 0.4), value: done)
                    Text("\(done.filter { $0 }.count) מתוך \(plan.count) תרגילים הושלמו").font(.system(size: 12)).foregroundStyle(Theme.fg2)
                }
            }
            if !plan.isEmpty && plan.allSatisfy({ Segment.applies($0.reps) }) {
                // Running / cardio: time and repeats, not kilos.
                let active = all.reduce(0) { $0 + $1.reps }
                let total = plan.reduce(0) { $0 + $1.sets }
                HStack(spacing: 8) {
                    stat(Segment.clock(active), "זמן פעיל")
                    stat("\(all.count)/\(total)", "קטעים")
                    stat("\(s.workout_day_id.flatMap { id in app.data.workout_days.first { $0.id == id }?.est_minutes } ?? 0)", "דק׳ מתוכנן")
                }
            } else if plan.isEmpty && s.isRun(app.data) {
                EmptyView()   // the GPS card below carries the numbers
            } else { HStack(spacing: 8) {
                stat("\(all.count)", "סטים")
                stat(volume >= 1000 ? "\((volume / 1000).formatted(.number.precision(.fractionLength(1))))K" : "\(Int(volume))", "ק״ג נפח")
                stat("\(exercises)", "תרגילים")
            } }
        }
    }

    private func stat(_ value: String, _ label: String) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(value).font(.system(size: 18, weight: .bold).monospacedDigit())
            Text(label).font(.system(size: 12)).foregroundStyle(Theme.fg2)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.horizontal, 12).padding(.vertical, 10)
        .background(LinearGradient(colors: [Theme.s2, Theme.s1], startPoint: .top, endPoint: .bottom),
                    in: RoundedRectangle(cornerRadius: 16, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 16, style: .continuous).stroke(.white.opacity(0.06)))
    }

    // MARK: Rest

    @ViewBuilder private var restBanner: some View {
        if let end = restEnd, let start = restStart {
            TimelineView(.periodic(from: .now, by: 1)) { ctx in
                let left = max(0, end.timeIntervalSince(ctx.date))
                let total = max(1, end.timeIntervalSince(start))
                HStack(spacing: 14) {
                    ZStack {
                        Circle().stroke(Theme.s3, lineWidth: 6)
                        Circle().trim(from: 0, to: left / total).stroke(Theme.carbs, style: StrokeStyle(lineWidth: 6, lineCap: .round))
                            .rotationEffect(.degrees(-90)).animation(.linear(duration: 1), value: left)
                        Image(systemName: left > 0 ? "timer" : "bell.fill").foregroundStyle(Theme.carbs)
                    }
                    .frame(width: 48, height: 48)
                    VStack(alignment: .leading, spacing: 0) {
                        Text(left > 0 ? "מנוחה" : "המנוחה נגמרה").font(.system(size: 13, weight: .semibold)).foregroundStyle(Theme.fg2)
                        Text(left > 0 ? Clock.duration(Int(left.rounded(.up))) : "לסט הבא")
                            .font(.system(size: 28, weight: .bold).monospacedDigit()).foregroundStyle(Theme.carbs)
                    }
                    Spacer(minLength: 0)
                    if left > 0 {
                        Button("+15") { adjustRest(15) }.buttonStyle(SecondaryButtonStyle(tint: Theme.fg)).accessibilityLabel("עוד 15 שניות")
                    }
                    Button(left > 0 ? "דלג" : "סגירה") { cancelRest() }.buttonStyle(SecondaryButtonStyle(tint: Theme.fg2))
                }
                .padding(14)
                .background(Theme.carbs.opacity(0.1), in: RoundedRectangle(cornerRadius: Theme.rCard, style: .continuous))
                .overlay(RoundedRectangle(cornerRadius: Theme.rCard, style: .continuous).stroke(Theme.carbs.opacity(0.35), lineWidth: 1))
            }
            .transition(.move(edge: .top).combined(with: .opacity))
        }
    }

    private var emptyState: some View {
        VStack(spacing: 12) {
            Image(systemName: "dumbbell.fill").font(.system(size: 34)).foregroundStyle(Theme.lime)
                .frame(width: 72, height: 72).background(Theme.lime.opacity(0.12), in: Circle())
            Text("בוא נתחיל").font(.system(size: 20, weight: .bold))
            Text("הוסיפו תרגיל ראשון כדי לרשום סטים. הטיימר כבר רץ.")
                .font(.system(size: 15)).foregroundStyle(Theme.fg2).multilineTextAlignment(.center)
            Button { showPicker = true } label: { Label("הוספת תרגיל", systemImage: "plus") }
                .buttonStyle(.primary).padding(.top, 4)
        }
        .padding(24)
        .frame(maxWidth: .infinity)
        .background(Theme.s1, in: RoundedRectangle(cornerRadius: Theme.rCard, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: Theme.rCard, style: .continuous).stroke(Theme.line, lineWidth: 1))
    }

    private func startRest(_ sec: Int) {
        restStart = Date()
        restEnd = Date().addingTimeInterval(Double(sec))
        scheduleRestNotification()
        LiveActivityBridge.restEnd = restEnd
        LiveActivityBridge.sync(app.data)
    }

    private func adjustRest(_ delta: Int) {
        guard let end = restEnd else { return }
        restEnd = end.addingTimeInterval(Double(delta))
        LiveActivityBridge.restEnd = restEnd
        LiveActivityBridge.sync(app.data)
        Haptics.tap()
        scheduleRestNotification()
    }

    private func cancelRest() {
        restEnd = nil; restStart = nil
        LiveActivityBridge.restEnd = nil
        LiveActivityBridge.sync(app.data)
        UNUserNotificationCenter.current().removePendingNotificationRequests(withIdentifiers: ["rest"])
    }

    private func scheduleRestNotification() {
        guard let end = restEnd, end > Date() else { return }
        let c = UNMutableNotificationContent()
        c.title = "המנוחה נגמרה"
        c.body = "לסט הבא"
        c.sound = .default
        c.interruptionLevel = .timeSensitive
        let center = UNUserNotificationCenter.current()
        center.removePendingNotificationRequests(withIdentifiers: ["rest"])
        center.add(UNNotificationRequest(identifier: "rest", content: c,
                                         trigger: UNTimeIntervalNotificationTrigger(timeInterval: end.timeIntervalSinceNow, repeats: false)))
    }
}

struct ExerciseLogCard: View {
    @Environment(AppStore.self) private var app
    var session: WorkoutSession
    var exerciseId: ID
    var plan: WorkoutDayExercise?
    var onLogged: (Int, [Training.NewPR]) -> Void
    var onInfo: () -> Void
    @State private var reps = 0
    @State private var weight = 0.0
    @State private var loaded = false

    var body: some View {
        let ex = app.data.exercise(exerciseId)
        let sets = app.data.workout_sets.filter { $0.session_id == session.id && $0.exercise_id == exerciseId }.sorted { $0.set_index < $1.set_index }
        let target = plan?.sets
        let complete = target.map { sets.count >= $0 } ?? false
        Card {
            HStack(alignment: .firstTextBaseline, spacing: 8) {
                if complete { Image(systemName: "checkmark.circle.fill").foregroundStyle(Theme.good) }
                Text(ex?.name_he ?? "תרגיל").font(.system(size: 18, weight: .semibold)).lineLimit(2)
                Spacer(minLength: 0)
                if let target {
                    Text("\(sets.count)/\(target)").font(.system(size: 14, weight: .semibold).monospacedDigit())
                        .foregroundStyle(complete ? Theme.lime : Theme.fg2)
                }
                Button(action: onInfo) { Image(systemName: "info.circle").font(.system(size: 18)).frame(width: 36, height: 36) }
                    .foregroundStyle(Theme.fg2).accessibilityLabel("הסבר על התרגיל")
            }
            if let plan {
                Text("יעד: \(plan.sets) סטים × \(plan.reps) חזרות" + (plan.weight_kg.map { " · \($0.clean) ק״ג" } ?? "") + " · מנוחה \(plan.rest_sec) שנ׳")
                    .font(.system(size: 13)).foregroundStyle(Theme.fg2)
            }
            if let last = lastTime() { Text("בפעם הקודמת: " + last).font(.system(size: 12)).foregroundStyle(Theme.fg3) }

            if !sets.isEmpty {
                VStack(spacing: 0) {
                    ForEach(sets) { st in
                        HStack(spacing: 12) {
                            Text("\(st.set_index + 1)").font(.system(size: 13, weight: .bold).monospacedDigit())
                                .frame(width: 26, height: 26).background(Theme.s3, in: Circle())
                            Text("\(st.weight_kg.clean) ק״ג × \(st.reps)").font(.system(size: 16).monospacedDigit())
                            if st.is_pr { Label("שיא", systemImage: "trophy.fill").font(.system(size: 12, weight: .bold)).foregroundStyle(Theme.lime) }
                            Spacer(minLength: 0)
                            Button { app.deleteSet(st.id) } label: {
                                Image(systemName: "xmark").font(.system(size: 13, weight: .semibold)).foregroundStyle(Theme.fg3).frame(width: 36, height: 36)
                            }
                            .buttonStyle(.borderless).accessibilityLabel("מחיקת סט \(st.set_index + 1)")
                        }
                        .padding(.vertical, 2)
                    }
                }
            }

            HStack(spacing: 10) {
                StepField(label: "משקל (ק״ג)", text: weight.clean, minus: { weight = max(0, weight - 2.5) }, plus: { weight += 2.5 })
                StepField(label: "חזרות", text: "\(reps)", minus: { reps = max(0, reps - 1) }, plus: { reps += 1 })
            }
            Button {
                Haptics.tap()
                let prs = app.logSet(session: session.id, exercise: exerciseId, index: sets.count, reps: reps, weight: weight)
                onLogged(plan?.rest_sec ?? 90, prs)
            } label: { Label("רישום סט \(sets.count + 1)", systemImage: "checkmark") }
            .buttonStyle(.primary)
            .disabled(reps == 0)
            .opacity(reps == 0 ? 0.5 : 1)
        }
        .onAppear {
            guard !loaded else { return }
            loaded = true
            weight = plan?.weight_kg ?? lastSet()?.weight_kg ?? 0
            reps = plan.flatMap { Int($0.reps.split(separator: "-").last ?? "") } ?? lastSet()?.reps ?? 10
        }
    }

    private func lastSet() -> WorkoutSet? {
        app.data.workout_sets.filter { $0.exercise_id == exerciseId && $0.session_id != session.id }.max { $0.completed_at < $1.completed_at }
    }

    private func lastTime() -> String? {
        guard let l = lastSet() else { return nil }
        let sets = app.data.workout_sets.filter { $0.session_id == l.session_id && $0.exercise_id == exerciseId }.sorted { $0.set_index < $1.set_index }
        return sets.map { "\($0.weight_kg.clean)×\($0.reps)" }.joined(separator: ", ")
    }
}

/// A number with − / + buttons, big enough to hit between sets.
private struct StepField: View {
    var label: String
    var text: String
    var minus: () -> Void
    var plus: () -> Void
    var body: some View {
        VStack(spacing: 6) {
            Text(label).font(.system(size: 12, weight: .medium)).foregroundStyle(Theme.fg2)
            HStack(spacing: 0) {
                button("minus", minus).accessibilityLabel("הפחתה")
                Text(text).font(.system(size: 20, weight: .bold).monospacedDigit()).frame(maxWidth: .infinity)
                    .contentTransition(.numericText())
                button("plus", plus).accessibilityLabel("הוספה")
            }
            .background(Theme.s2, in: RoundedRectangle(cornerRadius: Theme.rControl, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: Theme.rControl, style: .continuous).stroke(Theme.line, lineWidth: 1))
        }
        .frame(maxWidth: .infinity)
        .accessibilityElement(children: .contain)
        .accessibilityLabel("\(label): \(text)")
    }

    private func button(_ icon: String, _ action: @escaping () -> Void) -> some View {
        Button { Haptics.tap(); withAnimation(.snappy) { action() } } label: {
            Image(systemName: icon).font(.system(size: 15, weight: .bold)).frame(width: 44, height: 46)
        }
        .buttonStyle(.borderless)
        .foregroundStyle(Theme.fg)
    }
}
