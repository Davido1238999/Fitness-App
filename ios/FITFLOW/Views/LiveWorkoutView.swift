import SwiftUI
import UIKit
import UserNotifications

struct LiveWorkoutView: View {
    @Environment(AppStore.self) private var app
    @Environment(\.dismiss) private var dismiss
    @State private var extra: [ID] = []
    @State private var restEnd: Date?
    @State private var showPicker = false
    @State private var showFinish = false
    @State private var notes = ""
    @State private var pr: String?
    @State private var detail: Exercise?

    var body: some View {
        NavigationStack {
            if let s = app.data.openSession {
                content(s)
            } else {
                VStack(spacing: 16) {
                    EmptyState(icon: "checkmark.circle", title: "אין אימון פעיל", text: "")
                    Button("סגירה") { dismiss() }.buttonStyle(.primary).padding(.horizontal, 40)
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

    private func content(_ s: WorkoutSession) -> some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                TimelineView(.periodic(from: .now, by: 1)) { ctx in
                    let start = Clock.parseISO(s.started_at) ?? ctx.date
                    HStack {
                        VStack(alignment: .leading) {
                            Text(s.name).font(.system(size: 22, weight: .bold))
                            Text(Clock.duration(Int(ctx.date.timeIntervalSince(start)))).font(.system(size: 15).monospacedDigit()).foregroundStyle(Theme.fg2)
                        }
                        Spacer()
                        if let end = restEnd, end > ctx.date {
                            VStack(alignment: .trailing) {
                                Text("מנוחה").font(.system(size: 12)).foregroundStyle(Theme.fg2)
                                Text(Clock.duration(Int(end.timeIntervalSince(ctx.date).rounded(.up)))).font(.system(size: 28, weight: .bold).monospacedDigit()).foregroundStyle(Theme.lime)
                            }
                            .onTapGesture { restEnd = nil }
                        }
                    }
                }
                if let pr {
                    HStack { Image(systemName: "trophy.fill"); Text(pr).fontWeight(.semibold) }
                        .padding(12).frame(maxWidth: .infinity).foregroundStyle(Theme.limeInk).background(Theme.lime, in: RoundedRectangle(cornerRadius: Theme.rControl))
                        .onTapGesture { self.pr = nil }
                }
                ForEach(exerciseIds(s), id: \.self) { id in
                    ExerciseLogCard(session: s, exerciseId: id, plan: planned(s).first { $0.exercise_id == id },
                                    onLogged: { rest, prs in
                                        startRest(rest)
                                        if let p = prs.first {
                                            Haptics.success()
                                            pr = "שיא חדש! \(Training.prLabel(p.kind)): \(p.value.clean)" + (p.previous.map { " (קודם \($0.clean))" } ?? "")
                                        }
                                    },
                                    onInfo: { detail = app.data.exercise(id) })
                }
                Button { showPicker = true } label: { Label("הוספת תרגיל", systemImage: "plus") }.buttonStyle(.secondary)
                Button("סיום אימון") { showFinish = true }.buttonStyle(.primary).padding(.top, 8)
            }
            .padding(16)
        }
        .background(Theme.bg)
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .cancellationAction) { Button("מזעור") { dismiss() } }
            ToolbarItem(placement: .destructiveAction) {
                Menu { Button("ביטול האימון", role: .destructive) { app.abandonWorkout(s.id); dismiss() } } label: { Image(systemName: "ellipsis.circle") }
            }
        }
        .sheet(isPresented: $showPicker) { ExercisePickerSheet { ex in
            if ex.isCustom, !app.data.exercises.contains(where: { $0.id == ex.id }) { app.upsert(\.exercises, .exercises, CustomExerciseRow(ex, owner: app.userId)) }
            extra.append(ex.id)
        } }
        .sheet(item: $detail) { ex in NavigationStack { ExerciseDetailView(exercise: ex) } }
        .alert("לסיים את האימון?", isPresented: $showFinish) {
            TextField("הערות (לא חובה)", text: $notes)
            Button("סיום ושמירה") { app.finishWorkout(s.id, notes: notes.isEmpty ? nil : notes); dismiss() }
            Button("עוד לא", role: .cancel) {}
        }
        .onAppear { UIApplication.shared.isIdleTimerDisabled = true }
        .onDisappear { UIApplication.shared.isIdleTimerDisabled = false }
    }

    private func startRest(_ sec: Int) {
        restEnd = Date().addingTimeInterval(Double(sec))
        let c = UNMutableNotificationContent()
        c.title = "המנוחה נגמרה"
        c.body = "לסט הבא"
        c.sound = .default
        let center = UNUserNotificationCenter.current()
        center.removePendingNotificationRequests(withIdentifiers: ["rest"])
        center.add(UNNotificationRequest(identifier: "rest", content: c, trigger: UNTimeIntervalNotificationTrigger(timeInterval: Double(sec), repeats: false)))
    }
}

struct ExerciseLogCard: View {
    @Environment(AppStore.self) private var app
    var session: WorkoutSession
    var exerciseId: ID
    var plan: WorkoutDayExercise?
    var onLogged: (Int, [Training.NewPR]) -> Void
    var onInfo: () -> Void
    @State private var reps = ""
    @State private var weight = ""

    var body: some View {
        let ex = app.data.exercise(exerciseId)
        let sets = app.data.workout_sets.filter { $0.session_id == session.id && $0.exercise_id == exerciseId }.sorted { $0.set_index < $1.set_index }
        let last = lastTime()
        Card {
            HStack {
                Text(ex?.name_he ?? "תרגיל").font(.system(size: 17, weight: .semibold))
                Spacer()
                Button(action: onInfo) { Image(systemName: "play.circle") }.foregroundStyle(Theme.lime)
            }
            if let plan {
                Text("יעד: \(plan.sets)×\(plan.reps)" + (plan.weight_kg.map { " · \($0.clean) ק״ג" } ?? "") + " · מנוחה \(plan.rest_sec) שנ׳")
                    .font(.system(size: 13)).foregroundStyle(Theme.fg2)
            }
            if let last { Text("בפעם הקודמת: " + last).font(.system(size: 12)).foregroundStyle(Theme.fg3) }
            ForEach(sets) { st in
                HStack {
                    Text("סט \(st.set_index + 1)").foregroundStyle(Theme.fg2)
                    Spacer()
                    Text("\(st.weight_kg.clean) ק״ג × \(st.reps)").monospacedDigit()
                    if st.is_pr { Image(systemName: "trophy.fill").foregroundStyle(Theme.lime) }
                    Button { app.deleteSet(st.id) } label: { Image(systemName: "xmark").foregroundStyle(Theme.fg3) }.buttonStyle(.borderless)
                }
                .font(.system(size: 15))
            }
            HStack(spacing: 8) {
                TextField("ק״ג", text: $weight).keyboardType(.decimalPad).frame(width: 70).textFieldStyle(.roundedBorder)
                TextField("חזרות", text: $reps).keyboardType(.numberPad).frame(width: 70).textFieldStyle(.roundedBorder)
                Button {
                    guard let r = Int(reps) else { return }
                    let w = Double(weight.replacingOccurrences(of: ",", with: ".")) ?? 0
                    let prs = app.logSet(session: session.id, exercise: exerciseId, index: sets.count, reps: r, weight: w)
                    onLogged(plan?.rest_sec ?? 90, prs)
                } label: { Label("סט", systemImage: "checkmark") }
                .buttonStyle(SecondaryButtonStyle(tint: Theme.lime))
                .disabled(Int(reps) == nil)
            }
        }
        .onAppear {
            if weight.isEmpty { weight = plan?.weight_kg?.clean ?? lastSet()?.weight_kg.clean ?? "" }
            if reps.isEmpty { reps = plan.map { String($0.reps.split(separator: "-").last ?? "") } ?? lastSet().map { String($0.reps) } ?? "" }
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
