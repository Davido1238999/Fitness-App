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
    @State private var showShorten = false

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
        app.data.plannedRows(s)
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
                    let flex = FlexStore.plan(for: s.id)
                    ForEach(groups(ids, flex: flex), id: \.self) { group in
                        if group.count == 2 {
                            // A superset: both cards joined by a bar on the leading edge.
                            VStack(alignment: .leading, spacing: 14) {
                                ForEach(Array(group.enumerated()), id: \.element) { i, id in
                                    card(s, id).accessibilityElement(children: .contain).accessibilityLabel("סופרסט עם \(app.data.exercise(group[1 - i])?.name_he ?? "")")
                                }
                            }
                            .padding(.leading, 10)
                            .overlay(alignment: .leading) {
                                Capsule().fill(Theme.lime).frame(width: 3).padding(.vertical, 22).accessibilityHidden(true)
                            }
                        } else {
                            ForEach(group, id: \.self) { id in card(s, id) }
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
                    HStack(spacing: 4) { Image(systemName: "chevron.down"); Text("הסתרה") }
                        .font(.system(size: 15, weight: .semibold)).padding(.horizontal, 4)
                }
                    .accessibilityHint("האימון ממשיך ברקע")
            }
            ToolbarItem(placement: .primaryAction) {
                Menu {
                    Button { showPicker = true } label: { Label("הוספת תרגיל", systemImage: "plus") }
                    // Only a workout with a plan behind it can be cut down.
                    if !planned(s).isEmpty {
                        Button { showShorten = true } label: { Label("קיצור האימון", systemImage: "timer") }
                    }
                    Button(role: .destructive) { confirmAbandon = true } label: { Label("ביטול האימון", systemImage: "trash") }
                } label: { Image(systemName: "ellipsis.circle") }
                .accessibilityLabel("אפשרויות")
            }
        }
        .sheet(isPresented: $showPicker) { ExercisePickerSheet(allowsMultiple: true) { ex in
            if ex.isCustom, !app.data.exercises.contains(where: { $0.id == ex.id }) { app.upsert(\.exercises, .exercises, CustomExerciseRow(ex, owner: app.userId)) }
            extra.append(ex.id)
        } }
        .sheet(item: $detail) { ex in NavigationStack { ExerciseDetailView(exercise: ex) } }
        .sheet(isPresented: $showShorten) { FlexWorkoutSheet(mode: .shortenOpen(s)) }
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

    /// Cards in order, with the two exercises of a superset in one group.
    private func groups(_ ids: [ID], flex: FlexPlan?) -> [[ID]] {
        var out: [[ID]] = []
        var i = 0
        while i < ids.count {
            if let p = flex?.pair(of: ids[i]), i + 1 < ids.count, flex?.pair(of: ids[i + 1]) == p {
                out.append([ids[i], ids[i + 1]]); i += 2
            } else {
                out.append([ids[i]]); i += 1
            }
        }
        return out
    }

    @ViewBuilder private func card(_ s: WorkoutSession, _ id: ID) -> some View {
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
            if let p = FlexStore.plan(for: s.id) {
                Label("גרסה קצרה · \(p.estMinutes) דק׳", systemImage: "timer")
                    .font(.system(size: 13)).foregroundStyle(Theme.fg2)
                    .padding(.horizontal, 10).padding(.vertical, 5)
                    .background(Theme.s3, in: Capsule())
            }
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
                    stat("\(app.data.plannedMinutes(s))", "דק׳ מתוכנן")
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
    @State private var reps = 10
    @State private var weight = 0.0
    @State private var loaded = false
    @State private var showFigure = false
    /// Picker ends, widened on load when the plan or last session goes past them.
    @State private var repsMax = 100
    @State private var weightMax = 500.0
    /// The header thumbnail loops only while the card is on screen.
    @State private var onScreen = true
    /// The set just logged: its row springs in with a burst.
    @State private var justLogged: ID?

    var body: some View {
        let ex = app.data.exercise(exerciseId)
        let sets = app.data.workout_sets.filter { $0.session_id == session.id && $0.exercise_id == exerciseId }.sorted { $0.set_index < $1.set_index }
        let target = plan?.sets
        let complete = target.map { sets.count >= $0 } ?? false
        let rig = ex?.animationRig
        Card {
            HStack(alignment: .center, spacing: 12) {
                if rig != nil {
                    Button {
                        Haptics.tap()
                        withAnimation(.spring(duration: 0.45, bounce: 0.2)) { showFigure.toggle() }
                    } label: {
                        // Still while the big figure is open or the card is scrolled away.
                        ExerciseThumb(exercise: ex, size: 52, paused: showFigure || !onScreen)
                            .overlay(alignment: .bottomLeading) {
                                Image(systemName: showFigure ? "chevron.up" : "arrow.up.left.and.arrow.down.right")
                                    .font(.system(size: 8, weight: .bold)).foregroundStyle(.white)
                                    .frame(width: 16, height: 16).background(.black.opacity(0.65), in: Circle())
                                    .padding(3)
                            }
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel(showFigure ? "הסתרת ההדגמה" : "הצגת הדגמה של התרגיל")
                }
                VStack(alignment: .leading, spacing: 3) {
                    Text(ex?.name_he ?? "תרגיל").font(.system(size: 18, weight: .semibold)).lineLimit(2)
                    if let plan {
                        Text("\(plan.sets) × \(plan.reps)" + (plan.weight_kg.map { " · \($0.clean) ק״ג" } ?? "") + " · מנוחה \(plan.rest_sec) שנ׳")
                            .font(.system(size: 13).monospacedDigit()).foregroundStyle(Theme.fg2).lineLimit(1).minimumScaleFactor(0.8)
                    }
                    // Flexible workouts: supersets, swaps and the like.
                    if let n = plan?.notes, plan?.id.hasPrefix("flex:") == true {
                        Text(n).font(.system(size: 13)).foregroundStyle(Theme.fg2).fixedSize(horizontal: false, vertical: true)
                    }
                }
                Spacer(minLength: 0)
                if let target { progressRing(done: sets.count, of: target, complete: complete) }
                Button(action: onInfo) { Image(systemName: "info.circle").font(.system(size: 18)).frame(width: 36, height: 36) }
                    .foregroundStyle(Theme.fg2).accessibilityLabel("הסבר על התרגיל")
            }
            if showFigure, let rig {
                ExerciseAnimationView(rig: rig, style: .inline, category: ex?.category)
                    .frame(maxHeight: 220)
                    .transition(.asymmetric(insertion: .scale(scale: 0.85, anchor: .top).combined(with: .opacity),
                                            removal: .scale(scale: 0.9, anchor: .top).combined(with: .opacity)))
            }
            if let last = lastTime() {
                Label("בפעם הקודמת: " + last, systemImage: "clock.arrow.circlepath")
                    .font(.system(size: 12)).foregroundStyle(Theme.fg3).lineLimit(1)
            }

            if !sets.isEmpty {
                VStack(spacing: 2) {
                    ForEach(sets) { st in setRow(st) }
                }
            }

            pickers

            Button { log(index: sets.count) } label: {
                HStack(spacing: 8) {
                    Image(systemName: "checkmark")
                    Text("רישום סט \(sets.count + 1)").contentTransition(.numericText(value: Double(sets.count)))
                }
            }
            .buttonStyle(.primary)
            .disabled(reps == 0)
            .opacity(reps == 0 ? 0.5 : 1)
            .sensoryFeedback(.impact(weight: .medium), trigger: sets.count) { old, new in new > old }
        }
        .modifier(TrackVisibility(visible: $onScreen))
        .onAppear {
            guard !loaded else { return }
            loaded = true
            weight = plan?.weight_kg ?? lastSet()?.weight_kg ?? 0
            let planned = plan.flatMap { PlanTarget.parseReps($0.reps) }.map { $0.1 ?? $0.0 }
            reps = max(1, planned ?? lastSet()?.reps ?? 10)
            repsMax = max(100, reps)
            weightMax = RulerPicker.ceiling(for: weight)
            #if DEBUG
            // -liveFigure: cards open with the exercise animation showing (screenshots).
            if ProcessInfo.processInfo.arguments.contains("-liveFigure") { showFigure = true }
            // -liveAutoLog: logs one set shortly after opening (screenshots of the logged state).
            if ProcessInfo.processInfo.arguments.contains("-liveAutoLog") {
                Task { try? await Task.sleep(for: .seconds(2.5)); log(index: sets.count) }
            }
            #endif
        }
    }

    private func log(index: Int) {
        Haptics.tap()
        withAnimation(.spring(duration: 0.5, bounce: 0.35)) {
            let prs = app.logSet(session: session.id, exercise: exerciseId, index: index, reps: reps, weight: weight)
            justLogged = app.data.workout_sets.last { $0.session_id == session.id && $0.exercise_id == exerciseId }?.id
            onLogged(plan?.rest_sec ?? 90, prs)
        }
    }

    /// Weight and reps on two horizontal rulers: one sideways swipe each, a tick per step.
    /// Both slide sideways, so scrolling the page up and down never changes a value.
    private var pickers: some View {
        HStack(alignment: .top, spacing: 10) {
            VStack(spacing: 2) {
                Text("משקל").font(.system(size: 12, weight: .medium)).foregroundStyle(Theme.fg2)
                RulerPicker(value: $weight, range: 0...weightMax, step: 0.5, majorEvery: 10, unit: "ק״ג", tickSpacing: 8, compact: true, label: "משקל")
            }
            .frame(maxWidth: .infinity)
            Rectangle().fill(Theme.line).frame(width: 1, height: 96).padding(.top, 14)
            VStack(spacing: 2) {
                Text("חזרות").font(.system(size: 12, weight: .medium)).foregroundStyle(Theme.fg2)
                RulerPicker(value: Binding(get: { Double(reps) }, set: { reps = max(1, Int($0.rounded())) }),
                            range: 1...Double(repsMax), step: 1, majorEvery: 5, unit: "", tickSpacing: 10, compact: true, label: "חזרות")
            }
            .frame(maxWidth: .infinity)
        }
        .padding(.horizontal, 10).padding(.vertical, 8)
        .background(Theme.bg.opacity(0.45), in: RoundedRectangle(cornerRadius: 18, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 18, style: .continuous).stroke(.white.opacity(0.05)))
    }

    private func setRow(_ st: WorkoutSet) -> some View {
        let fresh = st.id == justLogged
        return HStack(spacing: 12) {
            ZStack {
                Circle().fill(fresh ? Theme.lime : Theme.s3)
                Text("\(st.set_index + 1)").font(.system(size: 13, weight: .bold).monospacedDigit())
                    .foregroundStyle(fresh ? Theme.limeInk : Theme.fg)
                if fresh { CheckBurst() }
            }
            .frame(width: 26, height: 26)
            Text("\(st.weight_kg.clean) ק״ג × \(st.reps)").font(.system(size: 16, weight: fresh ? .semibold : .regular).monospacedDigit())
            if st.is_pr { Label("שיא", systemImage: "trophy.fill").font(.system(size: 12, weight: .bold)).foregroundStyle(Theme.carbs) }
            Spacer(minLength: 0)
            Button {
                withAnimation(.spring(duration: 0.35)) { app.deleteSet(st.id) }
            } label: {
                Image(systemName: "xmark").font(.system(size: 13, weight: .semibold)).foregroundStyle(Theme.fg3).frame(width: 36, height: 36)
            }
            .buttonStyle(.borderless).accessibilityLabel("מחיקת סט \(st.set_index + 1)")
        }
        .padding(.vertical, 1).padding(.horizontal, 6)
        .background(fresh ? Theme.lime.opacity(0.1) : .clear, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
        .transition(.asymmetric(insertion: .scale(scale: 0.7, anchor: .top).combined(with: .opacity).combined(with: .offset(y: 16)),
                                removal: .opacity.combined(with: .scale(scale: 0.9))))
    }

    private func progressRing(done: Int, of total: Int, complete: Bool) -> some View {
        ZStack {
            Circle().stroke(Theme.s3, lineWidth: 4)
            Circle().trim(from: 0, to: min(1, Double(done) / Double(max(1, total))))
                .stroke(complete ? Theme.good : Theme.lime, style: StrokeStyle(lineWidth: 4, lineCap: .round))
                .rotationEffect(.degrees(-90))
            if complete {
                Image(systemName: "checkmark").font(.system(size: 13, weight: .heavy)).foregroundStyle(Theme.good)
                    .transition(.scale.combined(with: .opacity))
            } else {
                Text("\(done)/\(total)").font(.system(size: 11, weight: .bold).monospacedDigit())
                    .contentTransition(.numericText(value: Double(done)))
            }
        }
        .frame(width: 40, height: 40)
        .animation(.spring(duration: 0.5, bounce: 0.3), value: done)
        .accessibilityElement()
        .accessibilityLabel("\(done) מתוך \(total) סטים")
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

/// Reports whether the view is on screen in its scroll view (iOS 18+; always visible before).
private struct TrackVisibility: ViewModifier {
    @Binding var visible: Bool
    func body(content: Content) -> some View {
        if #available(iOS 18.0, *) {
            content.onScrollVisibilityChange(threshold: 0.05) { visible = $0 }
        } else {
            content
        }
    }
}
