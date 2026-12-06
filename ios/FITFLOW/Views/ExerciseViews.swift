import SwiftUI

// MARK: - Filters shared by the library and the picker

/// Friendly equipment groups for filtering. Every equipment key in the library belongs to exactly one;
/// an exercise matches a group when any of its equipment keys is in it.
enum EquipmentBucket: String, CaseIterable, Identifiable {
    case bodyweight, dumbbells, barbell, machines, cardio
    var id: String { rawValue }
    var title: String {
        switch self {
        case .bodyweight: "משקל גוף"
        case .dumbbells: "משקולות יד"
        case .barbell: "מוט"
        case .machines: "מכונות וכבלים"
        case .cardio: "אירובי"
        }
    }
    var keys: Set<String> {
        switch self {
        // Simple home gear (bench, box, band) lives here: only a couple of exercises need it alone.
        case .bodyweight: ["bodyweight", "mat", "pullup_bar", "dip_bars", "bench", "box", "band"]
        case .dumbbells: ["dumbbell", "kettlebell"]
        case .barbell: ["barbell"]
        case .machines: ["machine", "cable", "smith", "sled"]
        case .cardio: ["treadmill", "bike", "rower", "elliptical", "stair", "ski_erg", "jump_rope"]
        }
    }
    /// Bench and mat only count when they are the exercise's only gear (same rule as the row caption and
    /// FlexBuilder.available), so a barbell bench press is not "body weight" just because it uses a bench.
    func matches(_ ex: Exercise) -> Bool {
        ex.equipment.contains { (($0 != "bench" && $0 != "mat") || ex.equipment.count == 1) && keys.contains($0) }
    }
}

struct ExerciseFilter: Equatable {
    static let categories = ["chest", "back", "shoulders", "biceps", "triceps", "legs", "glutes", "abs", "cardio", "mobility"]
    static let difficulties = ["beginner", "intermediate", "advanced"]

    var query = ""
    var category: String?
    var bucket: EquipmentBucket?
    var difficulty: String?

    var searching: Bool { !Library.norm(query).isEmpty }
    var isActive: Bool { category != nil || bucket != nil || difficulty != nil || searching }

    func matches(_ ex: Exercise, norm n: String) -> Bool {
        (category == nil || ex.category == category) &&
        (bucket == nil || bucket!.matches(ex)) &&
        (difficulty == nil || ex.difficulty == difficulty) &&
        (n.isEmpty || Library.norm(ex.name_he).contains(n) || Library.norm(ex.name_en).contains(n))
    }

    /// Matching exercises: by category (in the chips' order), then by name. A search lists best matches first.
    func apply(_ all: [Exercise]) -> [Exercise] {
        let n = Library.norm(query)
        let list = all.filter { matches($0, norm: n) }
        let order = Dictionary(uniqueKeysWithValues: Self.categories.enumerated().map { ($1, $0) })
        return list.sorted { a, b in
            if !n.isEmpty {
                let pa = Library.norm(a.name_he).hasPrefix(n) || Library.norm(a.name_en).hasPrefix(n)
                let pb = Library.norm(b.name_he).hasPrefix(n) || Library.norm(b.name_en).hasPrefix(n)
                if pa != pb { return pa }
            }
            let ca = order[a.category] ?? 99, cb = order[b.category] ?? 99
            if ca != cb { return ca < cb }
            return a.name_he.localizedStandardCompare(b.name_he) == .orderedAscending
        }
    }

    /// Sections by category, for browsing without a search.
    static func sections(_ list: [Exercise]) -> [(key: String, items: [Exercise])] {
        var out: [(key: String, items: [Exercise])] = []
        for ex in list {
            if out.last?.key == ex.category { out[out.count - 1].items.append(ex) } else { out.append((ex.category, [ex])) }
        }
        return out
    }

    static func countLabel(_ n: Int) -> String {
        switch n {
        case 0: "אין תרגילים מתאימים"
        case 1: "תרגיל אחד"
        default: "\(n) תרגילים"
        }
    }
}

/// Category, equipment and level chips with a result count. Placed in a top safe-area inset, so it stays put while the list scrolls.
struct ExerciseFilterBar: View {
    @Binding var filter: ExerciseFilter
    var count: Int

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            chipRow(selected: filter.category ?? "all") {
                Chip(text: "הכול", selected: filter.category == nil) { filter.category = nil }.id("all")
                ForEach(ExerciseFilter.categories, id: \.self) { c in
                    Chip(text: Labels.category[c] ?? c, selected: filter.category == c) { filter.category = filter.category == c ? nil : c }.id(c)
                }
            }
            chipRow(selected: filter.bucket?.rawValue ?? "none") {
                Image(systemName: "dumbbell").font(.system(size: 12)).foregroundStyle(Theme.fg3).accessibilityHidden(true).id("none")
                ForEach(EquipmentBucket.allCases) { b in
                    Chip(text: b.title, selected: filter.bucket == b) { filter.bucket = filter.bucket == b ? nil : b }
                        .accessibilityHint("סינון לפי ציוד").id(b.rawValue)
                }
            }
            HStack(spacing: 10) {
                Text(ExerciseFilter.countLabel(count)).font(.system(size: 13)).foregroundStyle(Theme.fg2).monospacedDigit()
                    .contentTransition(.numericText())
                Spacer()
                levelMenu
                if filter.isActive {
                    Button {
                        Haptics.tap()
                        withAnimation(.snappy) { filter = ExerciseFilter() }
                    } label: {
                        Label("ניקוי סינון", systemImage: "xmark.circle.fill").font(.system(size: 13, weight: .semibold))
                    }
                    .buttonStyle(.plain).foregroundStyle(Theme.lime)
                    .transition(.opacity)
                }
            }
            .frame(height: 28)
            .padding(.horizontal, 16)
        }
        .padding(.vertical, 6)
        // Material, not ScreenBackground: that one ignores the safe area and would cover the navigation title.
        .background {
            Rectangle().fill(.ultraThinMaterial).overlay(Theme.bg.opacity(0.35))
                .overlay(alignment: .bottom) { Rectangle().fill(Theme.line).frame(height: 0.5) }
        }
        .animation(.snappy(duration: 0.2), value: count)
    }

    /// A horizontal chip row that keeps the selected chip in view (also when a filter is set from outside).
    private func chipRow<Content: View>(selected: String, @ViewBuilder _ content: () -> Content) -> some View {
        let row = HStack(spacing: 6) { content() }.padding(.horizontal, 16)
        return ScrollViewReader { proxy in
            ScrollView(.horizontal, showsIndicators: false) { row }
            .task {
                // After the first layout, or the scroll has nowhere to go.
                try? await Task.sleep(for: .milliseconds(80))
                proxy.scrollTo(selected, anchor: .center)
            }
            .onChange(of: selected) { _, id in withAnimation(.snappy) { proxy.scrollTo(id, anchor: .center) } }
        }
    }

    private var levelMenu: some View {
        Menu {
            Picker("רמה", selection: $filter.difficulty) {
                Text("כל הרמות").tag(String?.none)
                ForEach(ExerciseFilter.difficulties, id: \.self) { d in Text(Labels.difficulty[d] ?? d).tag(Optional(d)) }
            }
        } label: {
            HStack(spacing: 4) {
                Text(filter.difficulty.flatMap { Labels.difficulty[$0] } ?? "כל הרמות")
                Image(systemName: "chevron.down").font(.system(size: 10, weight: .semibold))
            }
            .font(.system(size: 13, weight: .medium))
            .padding(.horizontal, 10).frame(height: 28)
            .foregroundStyle(filter.difficulty == nil ? Theme.fg2 : Theme.limeInk)
            .background(filter.difficulty == nil ? Theme.s2 : Theme.lime, in: Capsule())
            .overlay(Capsule().stroke(filter.difficulty == nil ? Theme.line : .clear, lineWidth: 1))
        }
        .accessibilityLabel("סינון לפי רמה")
        .accessibilityValue(filter.difficulty.flatMap { Labels.difficulty[$0] } ?? "כל הרמות")
    }
}

// MARK: - Library

struct ExerciseLibraryView: View {
    @Environment(AppStore.self) private var app
    @State private var filter: ExerciseFilter

    init(filter: ExerciseFilter = ExerciseFilter()) { _filter = State(initialValue: filter) }

    var body: some View {
        let list = filter.apply(app.data.allExercises)
        List {
            if list.isEmpty {
                ExerciseFilterEmptyState(filter: $filter)
            } else if filter.searching {
                ForEach(list) { row($0) }
            } else {
                ForEach(ExerciseFilter.sections(list), id: \.key) { s in
                    Section {
                        ForEach(s.items) { row($0) }
                    } header: { sectionHeader(s.key, s.items.count) }
                }
            }
        }
        .scrollContentBackground(.hidden)
        .background(ScreenBackground())
        .searchable(text: $filter.query, prompt: "חיפוש תרגיל")
        .safeAreaInset(edge: .top, spacing: 0) { ExerciseFilterBar(filter: $filter, count: list.count) }
        .navigationTitle("ספריית תרגילים")
    }

    private func row(_ ex: Exercise) -> some View {
        NavigationLink { ExerciseDetailView(exercise: ex) } label: { ExerciseRowLabel(exercise: ex) }
    }

}

/// Shown in a List when the search and filters leave nothing; offers to clear them.
struct ExerciseFilterEmptyState: View {
    @Binding var filter: ExerciseFilter
    var body: some View {
        VStack(spacing: 8) {
            Image(systemName: "line.3.horizontal.decrease.circle").font(.system(size: 30)).foregroundStyle(Theme.fg3)
            Text("לא נמצאו תרגילים").font(.system(size: 15, weight: .semibold))
            Text("אפשר לשנות את הסינון או לנקות אותו").font(.system(size: 13)).foregroundStyle(Theme.fg2)
            if filter.isActive {
                Button("ניקוי סינון") {
                    Haptics.tap()
                    withAnimation(.snappy) { filter = ExerciseFilter() }
                }
                .buttonStyle(.borderless)
                .font(.system(size: 14, weight: .semibold)).foregroundStyle(Theme.lime)
                .padding(.top, 4)
            }
        }
        .frame(maxWidth: .infinity).padding(.vertical, 30)
        .listRowBackground(Color.clear)
    }
}

func sectionHeader(_ category: String, _ count: Int) -> some View {
    HStack {
        Text(Labels.category[category] ?? "אחר")
        Spacer()
        Text("\(count)").monospacedDigit()
    }
    .font(.system(size: 13, weight: .semibold)).foregroundStyle(Theme.fg2).textCase(nil)
}

struct ExerciseRowLabel: View {
    var exercise: Exercise
    var body: some View {
        HStack {
            VStack(alignment: .leading, spacing: 2) {
                Text(exercise.name_he).foregroundStyle(Theme.fg)
                Text(caption).font(.system(size: 12)).foregroundStyle(Theme.fg3).lineLimit(1)
            }
            Spacer()
            if exercise.rig != nil { Image(systemName: "play.rectangle").foregroundStyle(Theme.lime).accessibilityLabel("יש הדגמה") }
            if exercise.isCustom { Text("אישי").font(.system(size: 11)).foregroundStyle(Theme.fg3) }
        }
    }

    /// Main muscles, then equipment (body weight alone is left out unless it is all there is).
    private var caption: String {
        let muscles = exercise.primary.compactMap { Labels.muscle[$0] }.joined(separator: ", ")
        let gear = exercise.equipment.filter { $0 != "mat" && $0 != "bench" || exercise.equipment.count == 1 }.compactMap { Labels.equipment[$0] }
        return [muscles, gear.joined(separator: ", ")].filter { !$0.isEmpty }.joined(separator: " · ")
    }
}

/// Pick an exercise from the library, or create a custom one by name. With `allowsMultiple`,
/// rows toggle a check and "הוספה" hands back every chosen exercise, in the order picked.
struct ExercisePickerSheet: View {
    @Environment(AppStore.self) private var app
    @Environment(\.dismiss) private var dismiss
    var allowsMultiple = false
    var onPick: (Exercise) -> Void
    @State private var filter = ExerciseFilter()
    @State private var chosen: [Exercise] = []
    @State private var confirmClose = false

    var body: some View {
        NavigationStack {
            let list = filter.apply(app.data.allExercises)
            let custom = filter.query.trimmingCharacters(in: .whitespaces)
            List {
                if !custom.isEmpty {
                    Button { addCustom(custom) } label: {
                        Label("יצירת תרגיל אישי: \(custom)", systemImage: "plus")
                    }
                }
                if list.isEmpty {
                    if custom.isEmpty { ExerciseFilterEmptyState(filter: $filter) }
                } else if filter.searching {
                    ForEach(list) { row($0) }
                } else {
                    ForEach(ExerciseFilter.sections(list), id: \.key) { s in
                        Section {
                            ForEach(s.items) { row($0) }
                        } header: { sectionHeader(s.key, s.items.count) }
                    }
                }
            }
            .scrollContentBackground(.hidden)
            .background(ScreenBackground())
            .searchable(text: $filter.query, placement: .navigationBarDrawer(displayMode: .always), prompt: "חיפוש תרגיל")
            .safeAreaInset(edge: .top, spacing: 0) { ExerciseFilterBar(filter: $filter, count: list.count) }
            .navigationTitle("בחירת תרגיל")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("סגירה") { if chosen.isEmpty { dismiss() } else { confirmClose = true } }
                        .confirmationDialog("לסגור בלי להוסיף?", isPresented: $confirmClose, titleVisibility: .visible) {
                            Button(chosen.count == 1 ? "הוספת התרגיל שנבחר" : "הוספת \(chosen.count) התרגילים שנבחרו") { finish(chosen) }
                            Button("סגירה בלי להוסיף", role: .destructive) { dismiss() }
                            Button("המשך בחירה", role: .cancel) {}
                        } message: {
                            Text(chosen.count == 1 ? "יש תרגיל אחד מסומן." : "יש \(chosen.count) תרגילים מסומנים.")
                        }
                }
                if allowsMultiple {
                    ToolbarItem(placement: .confirmationAction) {
                        Button(chosen.isEmpty ? "הוספה" : "הוספה (\(chosen.count))") { finish(chosen) }
                            .disabled(chosen.isEmpty)
                    }
                }
            }
            #if DEBUG
            .onAppear {
                // -pickerChosen: two rows already checked (screenshots).
                if allowsMultiple, ProcessInfo.processInfo.arguments.contains("-pickerChosen") {
                    chosen = ["incline_db_press", "lat_pulldown"].compactMap { Library.shared.builtIn($0) }
                }
            }
            #endif
        }
    }

    private func row(_ ex: Exercise) -> some View {
        let on = chosen.contains { $0.id == ex.id }
        return Button {
            if allowsMultiple {
                Haptics.tap()
                if on { chosen.removeAll { $0.id == ex.id } } else { chosen.append(ex) }
            } else {
                finish([ex])
            }
        } label: {
            HStack(spacing: 10) {
                if allowsMultiple {
                    Image(systemName: on ? "checkmark.circle.fill" : "circle")
                        .font(.system(size: 20)).foregroundStyle(on ? Theme.lime : Theme.fg3)
                }
                ExerciseRowLabel(exercise: ex)
            }
            .contentShape(Rectangle())
        }
        .accessibilityAddTraits(on ? .isSelected : [])
    }

    /// Single mode: pick it and close. Multi mode: check it like any other row and keep choosing.
    private func addCustom(_ name: String) {
        let ex = Exercise.custom(name: name, owner: app.userId)
        guard allowsMultiple else { finish([ex]); return }
        Haptics.tap()
        chosen.append(ex)
        filter.query = ""
    }

    private func finish(_ list: [Exercise]) {
        for ex in list { onPick(ex) }
        dismiss()
    }
}

// MARK: - Detail

struct ExerciseDetailView: View {
    @Environment(AppStore.self) private var app
    var exercise: Exercise

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                if let key = exercise.rig, let rig = Library.shared.rigs[key] {
                    ExerciseAnimationView(rig: rig, category: exercise.category)
                }
                HStack(spacing: 6) {
                    tag(Labels.category[exercise.category] ?? exercise.category)
                    tag(Labels.difficulty[exercise.difficulty] ?? exercise.difficulty)
                    ForEach(exercise.equipment, id: \.self) { tag(Labels.equipment[$0] ?? $0) }
                }
                block("שרירים עיקריים", [exercise.primary.compactMap { Labels.muscle[$0] }.joined(separator: ", ")])
                if !exercise.secondary.isEmpty { block("שרירים משניים", [exercise.secondary.compactMap { Labels.muscle[$0] }.joined(separator: ", ")]) }
                block("ביצוע", exercise.instructions, numbered: true)
                if !exercise.breathing.isEmpty { block("נשימה", [exercise.breathing]) }
                if !exercise.range_of_motion.isEmpty { block("טווח תנועה", [exercise.range_of_motion]) }
                block("טעויות נפוצות", exercise.mistakes)
                block("טיפים", exercise.tips)
                block("בטיחות", exercise.safety)
                history
            }
            .padding(16)
        }
        .background(ScreenBackground())
        .navigationTitle(exercise.name_he)
        .navigationBarTitleDisplayMode(.inline)
    }

    private func tag(_ s: String) -> some View {
        Text(s).font(.system(size: 12)).padding(.horizontal, 8).padding(.vertical, 4).background(Theme.s2, in: Capsule()).foregroundStyle(Theme.fg2)
    }

    @ViewBuilder private func block(_ title: String, _ lines: [String], numbered: Bool = false) -> some View {
        let lines = lines.filter { !$0.isEmpty }
        if !lines.isEmpty {
            VStack(alignment: .leading, spacing: 6) {
                Text(title).font(.system(size: 15, weight: .semibold))
                ForEach(Array(lines.enumerated()), id: \.offset) { i, l in
                    HStack(alignment: .top, spacing: 6) {
                        Text(numbered ? "\(i + 1)." : "•").foregroundStyle(Theme.fg3)
                        Text(l).foregroundStyle(Theme.fg2).fixedSize(horizontal: false, vertical: true)
                    }
                    .font(.system(size: 14))
                }
            }
        }
    }

    @ViewBuilder private var history: some View {
        let bests = Training.sessionBests(app.data, exerciseId: exercise.id)
        if !bests.isEmpty {
            VStack(alignment: .leading, spacing: 6) {
                Text("ההיסטוריה שלך").font(.system(size: 15, weight: .semibold))
                ForEach(Array(bests.suffix(6).reversed())) { b in
                    HStack {
                        Text(Clock.shortHe(b.date)).foregroundStyle(Theme.fg2)
                        Spacer()
                        Text("עליון \(b.topWeight.clean) ק״ג · 1RM משוער \(b.e1rm.round1.clean)").monospacedDigit()
                    }
                    .font(.system(size: 14))
                }
            }
        }
    }
}

// MARK: - Animation

/// Side-view schematic, interpolated from the frames sampled out of the website's rig code.
struct ExerciseAnimationView: View {
    /// full: the library page with all toggles; inline: the figure with its phase label
    /// and a pause button; thumbnail: just the moving figure, for small tiles.
    enum Style { case full, inline, thumbnail }
    var rig: Rig
    var style: Style = .full
    /// The exercise category: stretches and cardio get neutral phase labels.
    var category: String?
    /// Thumbnail only: draw a still mid-movement pose instead of looping.
    var paused = false
    @State private var playing = true
    @State private var slow = false
    @State private var mirror = false
    @State private var muscles = true
    @State private var path = true
    @State private var angles = true
    @State private var t: Double = 0
    @State private var anchor = Date()
    @State private var anchorT: Double = 0
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    private let period = 3.6

    init(rig: Rig, style: Style = .full, category: String? = nil, paused: Bool = false) {
        self.rig = rig
        self.style = style
        self.category = category
        self.paused = paused
    }

    /// Strength phases name the muscle action; stretches and cardio use plain words.
    private var phaseKind: LoopPhase.Kind {
        switch category {
        case "mobility": .stretch
        case "cardio": .cardio
        default: .strength
        }
    }

    /// Phase label in a band above the figure, so it never covers the head.
    private func phaseBand(_ lp: LoopPhase) -> some View {
        let strong = lp.concentric && !rig.is_static && phaseKind == .strength
        return Text(lp.label(rig, kind: phaseKind))
            .font(.system(size: 11)).padding(.horizontal, 8).padding(.vertical, 3)
            .foregroundStyle(strong ? Theme.limeInk : Theme.fg2)
            .background(strong ? Theme.lime : Color.black.opacity(0.6), in: Capsule())
            .lineLimit(1).minimumScaleFactor(0.8)
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.horizontal, 10).padding(.top, 10)
    }

    private var background: some ShapeStyle {
        RadialGradient(colors: [Color(hex: 0x1c1e22), Color(hex: 0x0b0b0c)], center: UnitPoint(x: 0.5, y: 0.3), startRadius: 0, endRadius: 260)
    }

    var body: some View {
        switch style {
        case .thumbnail: thumbnail
        case .inline: stage
        case .full: fullView
        }
    }

    /// A small looping figure; drawn at a lower frame rate since several can be on screen.
    private var thumbnail: some View {
        TimelineView(.animation(minimumInterval: 1.0 / 24, paused: reduceMotion || paused)) { ctx in
            let lp = LoopPhase(t: reduceMotion || paused ? 0.5 : current(ctx.date), rig: rig)
            Canvas { g, size in draw(g, size: size, p: rig.is_static ? 0 : lp.p, goingToTurn: lp.phase == .toTurn, showArrow: false) }
                .environment(\.layoutDirection, .leftToRight)
                .scaleEffect(1.1)
        }
        .background(background)
        .accessibilityHidden(true)
    }

    /// The figure with its phase label and a play / pause button.
    private var stage: some View {
        ZStack(alignment: .top) {
            TimelineView(.animation(paused: !playing)) { ctx in
                let lp = LoopPhase(t: playing ? current(ctx.date) : t, rig: rig)
                VStack(spacing: 0) {
                    phaseBand(lp)
                    Canvas { g, size in draw(g, size: size, p: rig.is_static ? 0 : lp.p, goingToTurn: lp.phase == .toTurn, showArrow: lp.phase == .toTurn || lp.phase == .back) }
                        .environment(\.layoutDirection, .leftToRight)
                        .aspectRatio(200.0 / 190.0, contentMode: .fit)
                        .frame(maxWidth: .infinity)
                }
            }
        }
        .background(background, in: RoundedRectangle(cornerRadius: Theme.rCard, style: .continuous))
        .overlay(alignment: .bottomLeading) {
            Button { togglePlay() } label: { Image(systemName: playing ? "pause.fill" : "play.fill").frame(width: 36, height: 36).background(.black.opacity(0.7), in: Circle()) }
                .accessibilityLabel(playing ? "השהיה" : "הפעלה")
                .padding(8)
        }
        .onAppear { if reduceMotion { playing = false } }
    }

    private var fullView: some View {
        VStack(alignment: .leading, spacing: 8) {
            ZStack(alignment: .top) {
                TimelineView(.animation(paused: !playing)) { ctx in
                    let lp = LoopPhase(t: playing ? current(ctx.date) : t, rig: rig)
                    VStack(spacing: 0) {
                        phaseBand(lp)
                        Canvas { g, size in draw(g, size: size, p: rig.is_static ? 0 : lp.p, goingToTurn: lp.phase == .toTurn, showArrow: lp.phase == .toTurn || lp.phase == .back) }
                            .environment(\.layoutDirection, .leftToRight)
                            .aspectRatio(200.0 / 190.0, contentMode: .fit)
                    }
                }
            }
            .background(RadialGradient(colors: [Color(hex: 0x1c1e22), Color(hex: 0x0b0b0c)], center: UnitPoint(x: 0.5, y: 0.3), startRadius: 0, endRadius: 260),
                        in: RoundedRectangle(cornerRadius: Theme.rCard))
            .overlay(alignment: .bottomLeading) {
                HStack {
                    Button { togglePlay() } label: { Image(systemName: playing ? "pause.fill" : "play.fill").frame(width: 36, height: 36).background(.black.opacity(0.7), in: Circle()) }
                    if !playing && !rig.is_static { Slider(value: $t, in: 0...1).tint(Theme.lime) }
                }
                .padding(8)
            }
            ScrollView(.horizontal, showsIndicators: false) {
                HStack {
                    Chip(text: "הילוך איטי", selected: slow) { anchorT = current(Date()); anchor = Date(); slow.toggle() }
                    Chip(text: "צד שני", selected: mirror) { mirror.toggle() }
                    Chip(text: "שרירים", selected: muscles) { muscles.toggle() }
                    Chip(text: "מסלול", selected: path) { path.toggle() }
                    Chip(text: "זוויות", selected: angles) { angles.toggle() }
                }
            }
            Text("איור סכמטי במבט צד, נבנה מאורכי גפיים קבועים ומגבלות ביומכניות. זו המחשה ולא צילום תנועה.")
                .font(.system(size: 12)).foregroundStyle(Theme.fg3)
        }
        .onAppear { if reduceMotion { playing = false } }
    }

    private func current(_ now: Date) -> Double {
        (anchorT + now.timeIntervalSince(anchor) / period * (slow ? 0.5 : 1)).truncatingRemainder(dividingBy: 1)
    }

    private func togglePlay() {
        if playing { t = current(Date()); playing = false }
        else { anchorT = t; anchor = Date(); playing = true }
    }

    // Frames are samples at p = i/24; interpolate between neighbours.
    private func frame(_ p: Double) -> (joints: [String: CGPoint], props: [(String, CGPoint?, CGPoint?)], bar: CGPoint?) {
        let n = rig.frames.count - 1
        guard n > 0 else {
            let f = rig.frames.first
            return (f?.joints.keys.reduce(into: [:]) { $0[$1] = f?.point($1) } ?? [:], f?.props.map { ($0.kind, $0.pa, $0.pb) } ?? [], f?.bar.map { CGPoint(x: $0[0], y: $0[1]) })
        }
        let x = min(max(p, 0), 1) * Double(n)
        let i = min(Int(x), n - 1)
        let k = x - Double(i)
        let a = rig.frames[i], b = rig.frames[i + 1]
        func mix(_ u: CGPoint?, _ v: CGPoint?) -> CGPoint? {
            guard let u else { return v }
            guard let v else { return u }
            return CGPoint(x: u.x + (v.x - u.x) * k, y: u.y + (v.y - u.y) * k)
        }
        var joints: [String: CGPoint] = [:]
        for name in Set(a.joints.keys).union(b.joints.keys) { joints[name] = mix(a.point(name), b.point(name)) }
        let props = a.props.enumerated().map { j, pa -> (String, CGPoint?, CGPoint?) in
            let pb = j < b.props.count ? b.props[j] : pa
            return (pa.kind, mix(pa.pa, pb.pa), mix(pa.pb, pb.pb))
        }
        let bar = mix(a.bar.map { CGPoint(x: $0[0], y: $0[1]) }, b.bar.map { CGPoint(x: $0[0], y: $0[1]) })
        return (joints, props, bar)
    }

    private func draw(_ g: GraphicsContext, size: CGSize, p: Double, goingToTurn: Bool, showArrow: Bool) {
        var g = g
        let s = min(size.width / 200, size.height / 190)
        g.translateBy(x: (size.width - 200 * s) / 2, y: (size.height - 190 * s) / 2)
        g.scaleBy(x: s, y: s)
        if mirror { g.translateBy(x: 200, y: 0); g.scaleBy(x: -1, y: 1) }

        let f = frame(p)
        let j = f.joints
        func line(_ a: CGPoint?, _ b: CGPoint?, _ color: Color, _ w: CGFloat) {
            guard let a, let b else { return }
            var path = Path(); path.move(to: a); path.addLine(to: b)
            g.stroke(path, with: .color(color), style: StrokeStyle(lineWidth: w, lineCap: .round))
        }
        func dot(_ c: CGPoint?, _ r: CGFloat, _ color: Color) {
            guard let c else { return }
            g.fill(Path(ellipseIn: CGRect(x: c.x - r, y: c.y - r, width: 2 * r, height: 2 * r)), with: .color(color))
        }

        // Props
        for (kind, a, b) in f.props {
            guard let a else { continue }
            switch kind {
            case "floor": line(CGPoint(x: 0, y: a.y + 1), CGPoint(x: 200, y: a.y + 1), Theme.line, 2)
            case "bar":
                g.stroke(Path(ellipseIn: CGRect(x: a.x - 11, y: a.y - 11, width: 22, height: 22)), with: .color(Theme.fg3), lineWidth: 4)
                dot(a, 2.2, Theme.fg2)
            case "dumbbell": g.fill(Path(roundedRect: CGRect(x: a.x - 6, y: a.y - 4, width: 12, height: 8), cornerRadius: 2), with: .color(Theme.fg3))
            case "bench":
                if let b {
                    line(CGPoint(x: a.x, y: a.y + 3), CGPoint(x: b.x, y: b.y + 3), Theme.s3, 6)
                    line(CGPoint(x: a.x + 10, y: a.y + 5), CGPoint(x: a.x + 10, y: 178), Theme.s3, 3)
                    line(CGPoint(x: b.x - 10, y: b.y + 5), CGPoint(x: b.x - 10, y: 178), Theme.s3, 3)
                }
            case "pullbar": line(CGPoint(x: a.x - 40, y: a.y), CGPoint(x: a.x + 40, y: a.y), Theme.fg3, 3)
            case "cable": line(a, b, Theme.fg3, 1.2)
            case "step": g.fill(Path(CGRect(x: a.x - 18, y: a.y, width: 36, height: max(0, 178 - a.y))), with: .color(Theme.s3))
            case "mat": if let b { line(CGPoint(x: a.x, y: a.y + 1), CGPoint(x: b.x, y: b.y + 1), Theme.s3, 3) }
            case "pad":   // mat seen from above
                if let b {
                    let r = CGRect(x: min(a.x, b.x), y: min(a.y, b.y), width: abs(b.x - a.x), height: abs(b.y - a.y))
                    g.fill(Path(roundedRect: r, cornerRadius: 10), with: .color(Theme.s2.opacity(0.7)))
                }
            case "limb": line(a, b, Theme.fg3, 5)   // far support arm, behind the figure
            case "post": line(a, b, Theme.s3, 3)
            default: break
            }
        }

        // Figure
        line(j["ankle2"], j["knee2"], Theme.fg3, 5)
        line(j["knee2"], j["hip"], Theme.fg3, 5)
        line(j["heel2"], j["toe2"], Theme.fg3, 3)
        line(j["heel"], j["toe"], Theme.fg2, 3.5)
        line(j["ankle"], j["heel"], Theme.fg2, 3.5)
        let segments: [(String, String, String)] = [("shank", "ankle", "knee"), ("thigh", "knee", "hip"), ("trunk", "hip", "shoulder"),
                                                     ("upper_arm", "shoulder", "elbow"), ("forearm", "elbow", "hand")]
        for (seg, a, b) in segments {
            let hi = muscles && rig.highlight.contains(seg)
            line(j[a], j[b], hi ? Theme.lime : Theme.fg, hi ? 6.5 : 5)
        }
        if muscles && rig.highlight.contains("hip") { dot(j["hip"], 5.5, Theme.lime) }
        if muscles && rig.highlight.contains("shoulder") { dot(j["shoulder"], 5, Theme.lime) }
        line(j["shoulder"], j["neck"], Theme.fg, 4)
        dot(j["head"], 8.5, Theme.fg)
        for k in ["knee", "elbow", "hip", "shoulder"] { dot(j[k], 1.6, Theme.bg) }

        // Path of the tracked point, with a direction arrow
        if path && !rig.is_static {
            let pts: [CGPoint] = (0...24).compactMap { i in
                let fr = frame(Double(i) / 24)
                return rig.tracked == "bar" ? fr.bar : fr.joints[rig.tracked]
            }
            if pts.count > 1 {
                var pl = Path(); pl.addLines(pts)
                g.stroke(pl, with: .color(Theme.water.opacity(0.8)), style: StrokeStyle(lineWidth: 1, dash: [2, 3]))
                if showArrow {
                    let i = pts.count / 2
                    let a = pts[goingToTurn ? max(0, i - 1) : min(pts.count - 1, i + 1)], b = pts[i]
                    let ang = atan2(b.y - a.y, b.x - a.x)
                    var tri = Path()
                    tri.move(to: CGPoint(x: 0, y: -3.5)); tri.addLine(to: CGPoint(x: 6, y: 0)); tri.addLine(to: CGPoint(x: 0, y: 3.5)); tri.closeSubpath()
                    g.fill(tri.applying(CGAffineTransform(rotationAngle: ang).concatenating(CGAffineTransform(translationX: b.x, y: b.y))), with: .color(Theme.water))
                }
            }
        }

        // Joint angles
        if angles && style != .thumbnail {
            for a in rig.angles {
                guard let at = j[a.at], let from = j[a.from], let to = j[a.to] else { continue }
                let a1 = atan2(from.y - at.y, from.x - at.x)
                var d = atan2(to.y - at.y, to.x - at.x) - a1
                while d > .pi { d -= 2 * .pi }
                while d < -.pi { d += 2 * .pi }
                var arc = Path()
                arc.addArc(center: at, radius: 11, startAngle: .radians(a1), endAngle: .radians(a1 + d), clockwise: d < 0)
                g.stroke(arc, with: .color(Theme.carbs), lineWidth: 1.2)
                let mid = a1 + d / 2
                let lp = CGPoint(x: at.x + 20 * cos(mid), y: at.y + 20 * sin(mid))
                var tg = g
                if mirror { tg.translateBy(x: 2 * lp.x, y: 0); tg.scaleBy(x: -1, y: 1) }
                // A dark chip behind the number keeps it readable where it sits on a limb.
                let label = tg.resolve(Text("\(Int(abs(d) * 180 / .pi))°").font(.system(size: 7, weight: .semibold)).foregroundStyle(Theme.carbs))
                let sz = label.measure(in: CGSize(width: 40, height: 20))
                tg.fill(Path(roundedRect: CGRect(x: lp.x - sz.width / 2 - 2, y: lp.y - sz.height / 2 - 0.5, width: sz.width + 4, height: sz.height + 1), cornerRadius: 3),
                        with: .color(Color.black.opacity(0.7)))
                tg.draw(label, at: lp)
            }
        }
    }
}

/// Where in the repetition we are (same timing as the website's loopProgress).
struct LoopPhase {
    enum Phase { case start, toTurn, turn, back }
    var phase: Phase
    var p: Double
    var concentric: Bool

    init(t: Double, rig: Rig) {
        func ease(_ x: Double) -> Double { x < 0.5 ? 2 * x * x : 1 - pow(-2 * x + 2, 2) / 2 }
        if t < 0.12 { phase = .start; p = 0 }
        else if t < 0.47 { phase = .toTurn; p = ease((t - 0.12) / 0.35) }
        else if t < 0.6 { phase = .turn; p = 1 }
        else if t < 0.95 { phase = .back; p = 1 - ease((t - 0.6) / 0.35) }
        else { phase = .start; p = 0 }
        concentric = (phase == .toTurn && rig.concentric_first) || (phase == .back && !rig.concentric_first)
    }

    enum Kind { case strength, stretch, cardio }

    func label(_ rig: Rig, kind: Kind = .strength) -> String {
        if rig.is_static { return "החזקה סטטית" }
        switch kind {
        case .stretch:
            switch phase {
            case .start: return "מנח התחלה"
            case .toTurn: return "כניסה למתיחה"
            case .turn: return "החזקה במתיחה"
            case .back: return "חזרה למנח ההתחלה"
            }
        case .cardio: return "תנועה רציפה בקצב קבוע"
        case .strength: break
        }
        switch phase {
        case .start: return "מנח התחלה"
        case .turn: return "נקודת היפוך"
        default: return concentric ? "שלב קונצנטרי: השריר מתקצר" : "שלב אקסצנטרי: השריר מתארך בשליטה"
        }
    }
}
