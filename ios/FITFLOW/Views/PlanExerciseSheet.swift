import SwiftUI

extension Exercise {
    /// The stick-figure animation for this exercise, when the library has one.
    var animationRig: Rig? { rig.flatMap { Library.shared.rigs[$0] } }
}

/// A square tile with the exercise's moving figure, or a quiet symbol when there is none.
struct ExerciseThumb: View {
    var exercise: Exercise?
    var size: CGFloat = 52
    /// A still pose instead of a loop, for long lists where many tiles share the screen.
    var paused = false
    var body: some View {
        Group {
            if let rig = exercise?.animationRig {
                ExerciseAnimationView(rig: rig, style: .thumbnail, paused: paused)
            } else {
                Image(systemName: exercise?.category == "cardio" ? "figure.run" : "dumbbell.fill")
                    .font(.system(size: size * 0.38, weight: .semibold))
                    .foregroundStyle(Theme.fg3)
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                    .background(Theme.s3)
            }
        }
        .frame(width: size, height: size)
        .clipShape(RoundedRectangle(cornerRadius: size * 0.27, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: size * 0.27, style: .continuous).stroke(.white.opacity(0.08)))
    }
}

/// A ring that bursts out with a few sparks: played once when it appears.
struct CheckBurst: View {
    var color: Color = Theme.lime
    @State private var go = false
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        ZStack {
            Circle().stroke(color, lineWidth: go ? 0.5 : 3)
                .scaleEffect(go ? 2.1 : 0.7)
                .opacity(go ? 0 : 0.9)
            ForEach(0..<8, id: \.self) { i in
                Circle().fill(i.isMultiple(of: 2) ? color : Theme.carbs)
                    .frame(width: 4, height: 4)
                    .offset(y: go ? -24 : -8)
                    .rotationEffect(.degrees(Double(i) * 45))
                    .opacity(go ? 0 : 1)
            }
        }
        .allowsHitTesting(false)
        .accessibilityHidden(true)
        .onAppear {
            guard !reduceMotion else { return }
            withAnimation(.easeOut(duration: 0.6)) { go = true }
        }
        .opacity(reduceMotion ? 0 : 1)
    }
}

// MARK: - Plan targets

/// What a plan asks for one exercise: sets, reps (or a length), target weight and rest.
struct PlanTarget: Equatable {
    var sets: Int
    var reps: String
    var weight_kg: Double?
    var rest_sec: Int

    init(sets: Int, reps: String, weight_kg: Double?, rest_sec: Int) {
        self.sets = sets; self.reps = reps; self.weight_kg = weight_kg; self.rest_sec = rest_sec
    }
    init(_ e: WorkoutDayExercise) { self.init(sets: e.sets, reps: e.reps, weight_kg: e.weight_kg, rest_sec: e.rest_sec) }
    init(_ e: DraftExercise) { self.init(sets: e.sets, reps: e.reps, weight_kg: e.weight_kg, rest_sec: e.rest_sec) }

    /// Timed or distance segments (running, cardio) have a length, not repetitions or kilos.
    var timed: Bool { Segment.applies(reps) }

    /// "12" → (12, nil); "8-12" → (8, 12); anything else (e.g. "30 שנ׳") → nil.
    static func parseReps(_ s: String) -> (Int, Int?)? {
        let parts = s.replacingOccurrences(of: "–", with: "-").split(separator: "-").map { $0.trimmingCharacters(in: .whitespaces) }
        let nums = parts.compactMap { Int($0) }
        guard nums.count == parts.count else { return nil }
        if nums.count == 1 { return (nums[0], nil) }
        if nums.count == 2 { return (min(nums[0], nums[1]), max(nums[0], nums[1])) }
        return nil
    }

    var summary: String {
        var s = "\(sets) × \(reps)"
        if let w = weight_kg, !timed { s += " · \(w.clean) ק״ג" }
        return s
    }
}

/// One exercise in a plan, as a tappable row: moving figure, name and its targets.
struct PlanExerciseRow: View {
    var exercise: Exercise?
    var name: String
    var target: PlanTarget
    var still = false

    var body: some View {
        HStack(spacing: 12) {
            ExerciseThumb(exercise: exercise, size: 48, paused: still)
            VStack(alignment: .leading, spacing: 5) {
                Text(name).font(.system(size: 15, weight: .semibold)).foregroundStyle(Theme.fg).lineLimit(2)
                ViewThatFits(in: .horizontal) {
                    HStack(spacing: 6) { setsPill; weightPill; restPill }
                    HStack(spacing: 6) { setsPill; weightPill }
                    setsPill
                }
            }
            // Offer the pills the whole row, not just the name's width.
            .frame(maxWidth: .infinity, alignment: .leading)
            .layoutPriority(1)
            Image(systemName: "chevron.left").font(.system(size: 13, weight: .semibold)).foregroundStyle(Theme.fg3)
        }
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
        .accessibilityHint("עריכת סטים, חזרות ומשקל")
    }

    private var setsPill: some View { pill(target.timed ? "repeat" : "square.stack.3d.up.fill", "\(target.sets) × \(target.reps)", strong: true) }
    @ViewBuilder private var weightPill: some View {
        if let w = target.weight_kg, !target.timed { pill("scalemass.fill", "\(w.clean) ק״ג", strong: false) }
    }
    @ViewBuilder private var restPill: some View {
        if target.rest_sec > 0 { pill("timer", "\(target.rest_sec) שנ׳", strong: false) }
    }

    private func pill(_ icon: String, _ text: String, strong: Bool) -> some View {
        HStack(spacing: 4) {
            Image(systemName: icon).font(.system(size: 10, weight: .bold))
            Text(text).font(.system(size: 12, weight: .semibold).monospacedDigit())
        }
        .lineLimit(1).fixedSize()
        .padding(.horizontal, 8).padding(.vertical, 4)
        .foregroundStyle(strong ? Theme.fg : Theme.fg2)
        .background(strong ? Theme.lime.opacity(0.18) : Theme.s3, in: Capsule())
    }
}

/// Sets, reps, target weight and rest for one plan exercise, chosen on wheels and a ruler.
/// Writes through the binding as values change, so swiping the sheet away keeps them.
struct PlanExerciseSheet: View {
    @Environment(AppStore.self) private var app
    @Environment(\.dismiss) private var dismiss
    var exercise: Exercise?
    var name: String
    @Binding var target: PlanTarget

    @State private var sets = 3
    @State private var range = false
    @State private var lo = 8
    @State private var hi = 12
    @State private var numeric = true
    @State private var useWeight = false
    @State private var weight = 20.0
    @State private var ready = false
    /// Picker ends, widened once on load when the stored values go past the defaults.
    @State private var setsMax = 30
    @State private var repsMax = 100
    @State private var weightMax = 500.0

    private static let rests = [0, 30, 45, 60, 75, 90, 120, 150, 180, 240]

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 22) {
                    if let rig = exercise?.animationRig {
                        ExerciseAnimationView(rig: rig, style: .inline, category: exercise?.category)
                            .frame(maxHeight: 230)
                    }
                    summary
                    setsAndReps
                    if !target.timed { weightSection }
                    restSection
                }
                .padding(16)
            }
            .background(ScreenBackground())
            .navigationTitle(name)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) { Button("סיום") { Haptics.success(); dismiss() }.fontWeight(.semibold) }
                if let exercise {
                    ToolbarItem(placement: .cancellationAction) {
                        NavigationLink { ExerciseDetailView(exercise: exercise) } label: { Image(systemName: "info.circle") }
                            .accessibilityLabel("הסבר על התרגיל")
                    }
                }
            }
        }
        .presentationDetents([.large])
        .presentationDragIndicator(.visible)
        .presentationCornerRadius(28)
        .onAppear(perform: load)
        .onChange(of: sets) { _, _ in write() }
        .onChange(of: range) { _, _ in write() }
        .onChange(of: lo) { _, v in if hi < v { hi = v }; write() }
        .onChange(of: hi) { _, v in if lo > v { lo = v }; write() }
        .onChange(of: useWeight) { _, _ in write() }
        .onChange(of: weight) { _, _ in write() }
    }

    // MARK: Sections

    private var summary: some View {
        HStack(alignment: .firstTextBaseline, spacing: 8) {
            Text("\(target.sets)").contentTransition(.numericText(value: Double(target.sets)))
            Text("×").foregroundStyle(Theme.fg3)
            Text(target.reps).contentTransition(.numericText())
            if let w = target.weight_kg, !target.timed {
                Text("·").foregroundStyle(Theme.fg3)
                Text("\(w.clean) ק״ג").contentTransition(.numericText(value: w)).foregroundStyle(Theme.lime)
            }
            Spacer(minLength: 0)
        }
        .font(.system(size: 30, weight: .bold, design: .rounded).monospacedDigit())
        .lineLimit(1).minimumScaleFactor(0.6)
        .animation(.snappy(duration: 0.2), value: target)
        .accessibilityElement(children: .combine)
    }

    private var setsAndReps: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack {
                title(target.timed ? "חזרות ואורך" : "סטים וחזרות")
                Spacer(minLength: 8)
                if numeric && !target.timed {
                    Picker("סוג", selection: $range.animation(.spring(duration: 0.35))) {
                        Text("מספר קבוע").tag(false)
                        Text("טווח").tag(true)
                    }
                    .pickerStyle(.segmented).fixedSize()
                }
            }
            HStack(alignment: .top, spacing: 10) {
                wheel(target.timed ? "חזרות" : "סטים", $sets, 1...setsMax)
                if numeric && !target.timed {
                    wheel(range ? "חזרות, מ-" : "חזרות", $lo, 1...repsMax)
                    if range { wheel("עד", $hi, 1...repsMax).transition(.scale(scale: 0.6).combined(with: .opacity)) }
                } else {
                    VStack(alignment: .leading, spacing: 6) {
                        Text(target.timed ? "אורך" : "חזרות").font(.system(size: 12, weight: .medium)).foregroundStyle(Theme.fg2)
                        TextField("למשל 10 או 30 שנ׳", text: Binding(get: { target.reps }, set: { target.reps = $0 }))
                            .font(.system(size: 20, weight: .bold))
                            .padding(.horizontal, 12).frame(height: 52)
                            .background(Theme.s2, in: RoundedRectangle(cornerRadius: Theme.rControl, style: .continuous))
                    }
                    .frame(maxWidth: .infinity)
                }
            }
        }
        .padding(14)
        .background(panel)
    }

    private var weightSection: some View {
        VStack(alignment: .leading, spacing: 12) {
            Toggle(isOn: $useWeight.animation(.spring(duration: 0.4, bounce: 0.25))) {
                VStack(alignment: .leading, spacing: 2) {
                    title("משקל יעד")
                    Text(useWeight ? "יוצג כנקודת פתיחה באימון." : "בלי יעד: האימון יתחיל מהמשקל של הפעם הקודמת.")
                        .font(.system(size: 12)).foregroundStyle(Theme.fg2)
                }
            }
            .tint(Theme.lime)
            if useWeight {
                RulerPicker(value: $weight, range: 0...weightMax, step: 0.5, majorEvery: 10, unit: "ק״ג", label: "משקל יעד")
                    .frame(maxWidth: .infinity)
                    .transition(.asymmetric(insertion: .scale(scale: 0.92, anchor: .top).combined(with: .opacity), removal: .opacity))
                if let last = lastWeight {
                    Button {
                        Haptics.tap()
                        withAnimation(.snappy) { weight = last }
                    } label: { Label("כמו בפעם הקודמת: \(last.clean) ק״ג", systemImage: "clock.arrow.circlepath") }
                    .buttonStyle(ChipButtonStyle())
                    .frame(maxWidth: .infinity)
                }
            }
        }
        .padding(14)
        .background(panel)
    }

    private var restSection: some View {
        VStack(alignment: .leading, spacing: 10) {
            title(target.timed ? "התאוששות בין חזרות" : "מנוחה בין סטים")
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 8) {
                    ForEach(Self.rests + (Self.rests.contains(target.rest_sec) ? [] : [target.rest_sec]), id: \.self) { r in
                        let on = target.rest_sec == r
                        Button {
                            Haptics.tap()
                            withAnimation(.spring(duration: 0.3, bounce: 0.4)) { target.rest_sec = r }
                        } label: { Text(r == 0 ? "בלי" : r < 60 || r % 60 != 0 ? "\(r) שנ׳" : "\(r / 60) דק׳") }
                        .buttonStyle(ChipButtonStyle(filled: on))
                        .accessibilityAddTraits(on ? .isSelected : [])
                    }
                }
                .padding(.vertical, 2)
            }
        }
        .padding(14)
        .background(panel)
    }

    // MARK: Parts

    private func wheel(_ label: String, _ value: Binding<Int>, _ range: ClosedRange<Int>) -> some View {
        VStack(spacing: 4) {
            Text(label).font(.system(size: 12, weight: .medium)).foregroundStyle(Theme.fg2).lineLimit(1)
            WheelPicker(value: value, range: range, unit: "", rowHeight: 44, visibleRows: 3, bandWidth: .infinity, fontSize: 28, label: label)
        }
        .frame(maxWidth: .infinity)
    }

    private func title(_ s: String) -> some View { Text(s).font(.system(size: 16, weight: .bold)) }

    private var panel: some View {
        RoundedRectangle(cornerRadius: Theme.rCard, style: .continuous)
            .fill(LinearGradient(colors: [Theme.s2, Theme.s1], startPoint: .top, endPoint: .bottom))
            .overlay(RoundedRectangle(cornerRadius: Theme.rCard, style: .continuous).stroke(.white.opacity(0.06)))
    }

    private var lastWeight: Double? {
        guard let id = exercise?.id else { return nil }
        return app.data.workout_sets.filter { $0.exercise_id == id && $0.weight_kg > 0 }.max { $0.completed_at < $1.completed_at }?.weight_kg
    }

    // MARK: State

    private func load() {
        sets = max(1, target.sets)
        if let (a, b) = PlanTarget.parseReps(target.reps) {
            numeric = true
            lo = max(1, a); hi = max(1, b ?? a); range = b != nil
        } else {
            numeric = false
        }
        useWeight = target.weight_kg != nil
        weight = target.weight_kg ?? lastWeight ?? 20
        setsMax = max(30, sets); repsMax = max(100, lo, hi); weightMax = RulerPicker.ceiling(for: weight)
        // Let the onChange handlers fire for the loaded values without writing them back.
        DispatchQueue.main.async { ready = true }
    }

    private func write() {
        guard ready else { return }
        var t = target
        t.sets = sets
        if numeric && !t.timed { t.reps = range && hi > lo ? "\(lo)-\(hi)" : "\(lo)" }
        t.weight_kg = useWeight && !t.timed ? weight : (t.timed ? t.weight_kg : nil)
        if t != target { target = t }
    }
}
