import SwiftUI
import AVFoundation
import UserNotifications

/// A planned row that is measured in time or distance ("5 דק׳", "30 שנ׳", "400 מ׳"),
/// as in running and cardio plans.
enum Segment {
    /// Seconds for a timed length, nil otherwise.
    static func seconds(_ reps: String) -> Int? {
        guard let n = Int(reps.split(whereSeparator: { !$0.isNumber }).first ?? "") else { return nil }
        if reps.contains("דק") { return n * 60 }
        if reps.contains("שנ") { return n }
        return nil
    }
    static func isDistance(_ reps: String) -> Bool { reps.contains("מ׳") || reps.contains("ק״מ") }
    static func applies(_ reps: String) -> Bool { seconds(reps) != nil || isDistance(reps) }

    static func clock(_ s: Int) -> String { String(format: "%d:%02d", s / 60, s % 60) }
}

/// Runs one segment row: a countdown for each repeat, then the recovery between repeats,
/// with a vibration and a spoken cue at each change, and the lock screen kept in step.
struct SegmentCard: View {
    @Environment(AppStore.self) private var app
    var session: WorkoutSession
    var exerciseId: ID
    var plan: WorkoutDayExercise

    private enum Phase: Equatable {
        case idle
        case work(end: Date)
        case paused(left: TimeInterval)
        case recovery(end: Date)
    }
    @State private var phase: Phase = .idle
    @State private var tick: Task<Void, Never>?
    @AppStorage("fitflow.voiceCues") private var voice = true

    private var done: [WorkoutSet] {
        app.data.workout_sets.filter { $0.session_id == session.id && $0.exercise_id == exerciseId }
    }
    private var length: Int? { Segment.seconds(plan.reps) }

    var body: some View {
        let ex = app.data.exercise(exerciseId)
        let count = done.count
        let complete = count >= plan.sets
        Card {
            HStack(alignment: .firstTextBaseline, spacing: 8) {
                if complete { Image(systemName: "checkmark.circle.fill").foregroundStyle(Theme.good) }
                Text(ex?.name_he ?? "קטע").font(.system(size: 18, weight: .semibold)).lineLimit(2)
                Spacer(minLength: 0)
                if plan.sets > 1 {
                    Text("\(min(count, plan.sets))/\(plan.sets)").font(.system(size: 14, weight: .semibold).monospacedDigit())
                        .foregroundStyle(complete ? Theme.lime : Theme.fg2)
                }
                Button { voice.toggle(); Haptics.tap() } label: {
                    Image(systemName: voice ? "speaker.wave.2.fill" : "speaker.slash.fill").font(.system(size: 15))
                        .foregroundStyle(voice ? Theme.lime : Theme.fg3).frame(width: 36, height: 36)
                }
                .accessibilityLabel(voice ? "כיבוי הכרזה קולית" : "הפעלת הכרזה קולית")
            }
            if plan.sets > 1 {
                Text("\(plan.sets) × \(plan.reps)" + (plan.rest_sec > 0 ? " · התאוששות \(Segment.clock(plan.rest_sec))" : ""))
                    .font(.system(size: 13)).foregroundStyle(Theme.fg2)
            }
            // Flexible workouts: why this row looks the way it does (a stand-in for a machine, and so on).
            if let n = plan.notes, plan.id.hasPrefix("flex:") {
                Text(n).font(.system(size: 13)).foregroundStyle(Theme.fg2).fixedSize(horizontal: false, vertical: true)
            }

            if complete {
                Text("הקטע הושלם").font(.system(size: 14, weight: .semibold)).foregroundStyle(Theme.good)
            } else {
                dial(count: count)
                controls(count: count)
            }
        }
        .onDisappear { tick?.cancel() }
        #if DEBUG
        .onAppear {
            // -segAutoStart: starts the first timed segment (screenshots).
            if ProcessInfo.processInfo.arguments.contains("-segAutoStart"), phase == .idle, done.isEmpty, length != nil,
               app.data.plannedRows(session).first?.exercise_id == exerciseId {
                startWork()
            }
        }
        #endif
    }

    // MARK: Dial

    @ViewBuilder private func dial(count: Int) -> some View {
        let (label, color, end, total): (String, Color, Date?, Double) = {
            switch phase {
            case .work(let e): return ("עכשיו: \(app.data.exercise(exerciseId)?.name_he ?? "")", Theme.lime, e, Double(length ?? 1))
            case .recovery(let e): return ("התאוששות", Theme.water, e, Double(max(plan.rest_sec, 1)))
            case .paused: return ("בהשהיה", Theme.carbs, nil, Double(length ?? 1))
            case .idle: return (plan.sets > 1 ? "חזרה \(count + 1) מתוך \(plan.sets)" : "מוכן?", Theme.fg2, nil, Double(length ?? 1))
            }
        }()
        HStack(spacing: 16) {
            ZStack {
                Circle().stroke(Theme.s3, lineWidth: 8)
                if let end {
                    TimelineView(.periodic(from: .now, by: 0.5)) { tl in
                        let left = max(0, end.timeIntervalSince(tl.date))
                        Circle().trim(from: 0, to: left / total)
                            .stroke(color, style: StrokeStyle(lineWidth: 8, lineCap: .round))
                            .rotationEffect(.degrees(-90))
                            .animation(.linear(duration: 0.5), value: left)
                    }
                    Text(timerInterval: Date()...end, countsDown: true)
                        .font(.system(size: 22, weight: .bold).monospacedDigit()).multilineTextAlignment(.center)
                } else if case .paused(let left) = phase {
                    Circle().trim(from: 0, to: left / total).stroke(color, style: StrokeStyle(lineWidth: 8, lineCap: .round)).rotationEffect(.degrees(-90))
                    Text(Segment.clock(Int(left))).font(.system(size: 22, weight: .bold).monospacedDigit())
                } else {
                    Text(length.map { Segment.clock($0) } ?? plan.reps).font(.system(size: 20, weight: .bold).monospacedDigit())
                }
            }
            .frame(width: 104, height: 104)
            VStack(alignment: .leading, spacing: 6) {
                if case .idle = phase, length != nil { Text(plan.reps).font(.system(size: 13)).foregroundStyle(Theme.fg3) }
                Text(label).font(.system(size: 16, weight: .semibold)).foregroundStyle(color)
                if case .work = phase, plan.sets > 1 { Text("חזרה \(count + 1) מתוך \(plan.sets)").font(.system(size: 13)).foregroundStyle(Theme.fg2) }
                if case .recovery = phase { Text("הבא: חזרה \(count + 1) מתוך \(plan.sets)").font(.system(size: 13)).foregroundStyle(Theme.fg2) }
            }
        }
        .animation(.spring(duration: 0.4), value: phase)
    }

    // MARK: Controls

    @ViewBuilder private func controls(count: Int) -> some View {
        switch phase {
        case .idle:
            if length != nil {
                Button { startWork() } label: { Label(count == 0 ? "התחלה" : "המשך", systemImage: "play.fill") }.buttonStyle(.primary)
            } else {
                // Distance: no clock for the work part; the user says when it is done.
                Button { finishWork() } label: { Label("סיימתי \(plan.reps)", systemImage: "checkmark") }.buttonStyle(.primary)
            }
        case .work:
            HStack(spacing: 10) {
                Button { pause() } label: { Label("השהיה", systemImage: "pause.fill") }.buttonStyle(.secondary)
                Button { finishWork() } label: { Label("סיום מוקדם", systemImage: "forward.end.fill") }.buttonStyle(.secondary)
            }
        case .paused(let left):
            HStack(spacing: 10) {
                Button { resume(left) } label: { Label("המשך", systemImage: "play.fill") }.buttonStyle(.primary)
                Button { finishWork() } label: { Label("סיום", systemImage: "checkmark") }.buttonStyle(.secondary)
            }
        case .recovery:
            Button { endRecovery(auto: false) } label: { Label("דילוג על ההתאוששות", systemImage: "forward.fill") }.buttonStyle(.secondary)
        }
    }

    // MARK: Flow

    private func startWork() {
        guard let length else { return }
        cue("\(app.data.exercise(exerciseId)?.name_he ?? "קדימה"). \(spoken(length))")
        run(.work(end: Date().addingTimeInterval(TimeInterval(length))))
    }

    private func resume(_ left: TimeInterval) {
        cue("ממשיכים")
        run(.work(end: Date().addingTimeInterval(left)))
    }

    private func pause() {
        guard case .work(let end) = phase else { return }
        tick?.cancel()
        phase = .paused(left: max(1, end.timeIntervalSinceNow))
        lockScreen(nil)
        notify(nil, "")
    }

    private func finishWork() {
        tick?.cancel()
        let worked: Int = {
            if case .work(let end) = phase, let length { return max(1, length - Int(end.timeIntervalSinceNow)) }
            if case .paused(let left) = phase, let length { return max(1, length - Int(left)) }
            return length ?? 1
        }()
        let count = done.count
        _ = app.logSet(session: session.id, exercise: exerciseId, index: count, reps: worked, weight: 0)
        Haptics.success()
        if count + 1 >= plan.sets {
            phase = .idle
            lockScreen(nil)
            notify(nil, "")
            cue("הקטע הושלם. כל הכבוד")
        } else if plan.rest_sec > 0 {
            cue("התאוששות. \(spoken(plan.rest_sec))")
            run(.recovery(end: Date().addingTimeInterval(TimeInterval(plan.rest_sec))))
        } else {
            phase = .idle
            if length != nil { startWork() }
        }
    }

    private func endRecovery(auto: Bool) {
        tick?.cancel()
        Haptics.success()
        if length != nil { startWork() } else { phase = .idle; lockScreen(nil); notify(nil, ""); cue("קדימה. \(plan.reps)") }
    }

    /// Enters a timed phase and wakes up when it ends.
    private func run(_ p: Phase) {
        tick?.cancel()
        phase = p
        let end: Date
        switch p {
        case .work(let e): end = e; notify(e, "סוף \(app.data.exercise(exerciseId)?.name_he ?? "הקטע")")
        case .recovery(let e): end = e; notify(e, "סוף ההתאוששות, ממשיכים")
        default: return
        }
        lockScreen(end)
        tick = Task { @MainActor in
            try? await Task.sleep(for: .seconds(max(0, end.timeIntervalSinceNow)))
            guard !Task.isCancelled, phase == p else { return }
            if case .work = p { finishWork() } else { endRecovery(auto: true) }
        }
    }

    // MARK: Cues

    private func spoken(_ s: Int) -> String {
        s >= 60 && s % 60 == 0 ? (s == 60 ? "דקה" : "\(s / 60) דקות") : "\(s) שניות"
    }

    private func cue(_ text: String) {
        guard voice else { return }
        Speaker.shared.say(text)
    }

    /// The lock screen / Dynamic Island countdown follows the current phase.
    private func lockScreen(_ end: Date?) {
        LiveActivityBridge.restEnd = end
        LiveActivityBridge.sync(app.data)
    }

    /// If the phone is locked or the app is in the background, a notification marks the change.
    private func notify(_ end: Date?, _ title: String) {
        let center = UNUserNotificationCenter.current()
        center.removePendingNotificationRequests(withIdentifiers: ["segment"])
        guard let end, end > Date() else { return }
        let c = UNMutableNotificationContent()
        c.title = title
        c.sound = .default
        c.interruptionLevel = .timeSensitive
        center.add(UNNotificationRequest(identifier: "segment", content: c,
                                         trigger: UNTimeIntervalNotificationTrigger(timeInterval: end.timeIntervalSinceNow, repeats: false)))
    }
}

/// Spoken cues in Hebrew, mixed over music (it ducks other audio briefly).
@MainActor
final class Speaker {
    static let shared = Speaker()
    private let synth = AVSpeechSynthesizer()

    func say(_ text: String) {
        if UserDefaults.standard.object(forKey: "fitflow.voiceCues") as? Bool == false { return }
        try? AVAudioSession.sharedInstance().setCategory(.playback, mode: .voicePrompt, options: [.duckOthers, .mixWithOthers])
        try? AVAudioSession.sharedInstance().setActive(true)
        let u = AVSpeechUtterance(string: text)
        u.voice = AVSpeechSynthesisVoice(language: "he-IL")
        u.rate = 0.5
        synth.stopSpeaking(at: .immediate)
        synth.speak(u)
    }
}
