import SwiftUI

/// A flexible-workout sheet to present with `.sheet(item:)`.
struct FlexSheetRef: Identifiable {
    let id = UUID()
    var mode: FlexWorkoutSheet.Mode
}

// MARK: - Sheet

/// "How much time is there, and where?": the plan adapts as the choices change, then starts in one tap.
struct FlexWorkoutSheet: View {
    enum Mode: Equatable { case day(WorkoutDay), quick, shortenOpen(WorkoutSession) }

    @Environment(AppStore.self) private var app
    @Environment(\.dismiss) private var dismiss
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    var mode: Mode
    var initialMinutes: Int? = nil
    var initialPlace: FlexPlace? = nil
    var onStarted: () -> Void = {}

    @State private var minutes = 15
    @State private var place: FlexPlace = .gym
    @State private var focus: FlexFocus = .full
    @State private var ready = false
    @State private var detail: Exercise?
    @State private var showDropped = false

    private var today: ISODate { Clock.today() }
    /// The mode in effect: a day whose workout is already running is shortened, keeping the sets logged so far.
    private var current: Mode {
        if case .day(let d) = mode, let open = app.data.openSession, open.workout_day_id == d.id { return .shortenOpen(open) }
        return mode
    }
    private var day: WorkoutDay? { if case .day(let d) = current { return d }; return nil }
    private var isQuick: Bool { current == .quick }
    private var isShorten: Bool { if case .shortenOpen = current { return true }; return false }
    private var isTodaysDay: Bool { day != nil && day?.id == app.data.workoutFor(today)?.id }

    private var title: String {
        switch current {
        case .day: "אימון גמיש"
        case .quick: "אימון קצר"
        case .shortenOpen: "קיצור האימון"
        }
    }

    private var plan: FlexPlan {
        switch current {
        case .day(let d): return app.flexPlan(for: d, minutes: minutes, place: place)
        case .quick: return app.flexPlan(for: nil, minutes: minutes, place: place, focus: focus)
        case .shortenOpen: return app.shortenPlan(minutes: minutes, place: place) ?? app.flexPlan(for: nil, minutes: minutes, place: place)
        }
    }

    /// Another workout is open: this one cannot start until it ends.
    private func blocked(_ p: FlexPlan) -> Bool {
        guard !isShorten, let open = app.data.openSession else { return false }
        return p.dayId == nil || open.workout_day_id != p.dayId
    }

    var body: some View {
        NavigationStack {
            Group {
                if ready { content(plan) } else { Color.clear }
            }
            .background(ScreenBackground())
            .navigationTitle(title)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("סגירה") { dismiss() } } }
            .sheet(item: $detail) { ex in NavigationStack { ExerciseDetailView(exercise: ex) } }
        }
        .presentationDetents([.large])
        .onAppear(perform: setup)
    }

    private func setup() {
        guard !ready else { return }
        place = initialPlace ?? app.data.defaultPlace
        let options = FlexBuilder.minuteOptions
        var m = initialMinutes ?? ((isTodaysDay ? app.data.busyMinutes(today) : nil) ?? FlexStore.lastMinutes)
        if !options.contains(m) { m = options.last { $0 <= m } ?? options[0] }
        if initialMinutes == nil {
            var limit: Int?
            if let d = day { limit = d.est_minutes }
            if case .shortenOpen(let s) = current { limit = app.data.plannedMinutes(s) }
            // A shorter version than the full one, when there is one.
            if let limit, m >= limit, let best = options.last(where: { $0 < limit }) { m = best }
        }
        minutes = m
        ready = true
    }

    private func change(_ body: () -> Void) {
        Haptics.tap()
        withAnimation(reduceMotion ? nil : .spring(duration: 0.35), body)
    }

    // MARK: Content

    private func content(_ p: FlexPlan) -> some View {
        ScrollViewReader { proxy in
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                if let d = day {
                    Text("\(d.name) · במקום \(d.est_minutes) דק׳").font(.system(size: 13)).foregroundStyle(Theme.fg2)
                }
                timeCard
                placeCard
                if isQuick { focusCard }
                compareCard(p).id("compare")
                banner(p)
                rowsCard(p).id("rows")
                // A quick workout has no plan behind it, so nothing was removed from anything.
                if !isQuick && !p.dropped.isEmpty { droppedCard(p) }
                Text("אימון קצר נספר כאימון. עדיף 15 דקות מאשר דילוג.")
                    .font(.system(size: 13)).foregroundStyle(Theme.fg2).frame(maxWidth: .infinity, alignment: .center)
                    .multilineTextAlignment(.center)
                if isTodaysDay { busyToggle }
                Color.clear.frame(height: 1).id("end")
            }
            .padding(16)
        }
        .safeAreaInset(edge: .bottom) { bottomBar(p) }
        #if DEBUG
        .task {
            // -flexScroll compare|rows|end, and -flexDropped (opens the removed list): screenshots of the lower sections.
            let a = ProcessInfo.processInfo.arguments
            if a.contains("-flexDropped") { showDropped = true }
            if let i = a.firstIndex(of: "-flexScroll"), i + 1 < a.count {
                try? await Task.sleep(for: .seconds(1))
                proxy.scrollTo(a[i + 1], anchor: .top)
            }
        }
        #endif
        }
    }

    private var timeCard: some View {
        Card {
            Text("כמה זמן יש?").font(.system(size: 16, weight: .semibold))
            ViewThatFits(in: .horizontal) {
                HStack(spacing: 8) { minuteChips; Spacer(minLength: 0) }
                ScrollView(.horizontal, showsIndicators: false) { HStack(spacing: 8) { minuteChips } }
            }
        }
    }

    @ViewBuilder private var minuteChips: some View {
        ForEach(FlexBuilder.minuteOptions, id: \.self) { m in
            let on = m == minutes
            Button { if !on { change { minutes = m } } } label: {
                Text(on ? "\(m) דק׳" : "\(m)").monospacedDigit().frame(minWidth: 30)
            }
            .buttonStyle(ChipButtonStyle(filled: on))
            .accessibilityLabel("\(m) דקות")
            .accessibilityAddTraits(on ? .isSelected : [])
        }
    }

    private var placeCard: some View {
        Card {
            Text("איפה מתאמנים?").font(.system(size: 16, weight: .semibold))
            LazyVGrid(columns: [GridItem(.flexible(), spacing: 10), GridItem(.flexible(), spacing: 10)], spacing: 10) {
                ForEach(FlexPlace.allCases) { pl in
                    tile(icon: pl.icon, title: pl.title, selected: pl == place) { change { place = pl } }
                }
            }
        }
    }

    private var focusCard: some View {
        Card {
            Text("על מה להתמקד?").font(.system(size: 16, weight: .semibold))
            LazyVGrid(columns: [GridItem(.flexible(), spacing: 10), GridItem(.flexible(), spacing: 10)], spacing: 10) {
                ForEach(FlexFocus.allCases) { f in
                    tile(icon: f.icon, title: f.title, selected: f == focus) { change { focus = f } }
                }
            }
        }
    }

    private func tile(icon: String, title: String, selected: Bool, action: @escaping () -> Void) -> some View {
        Button { if !selected { action() } } label: {
            VStack(spacing: 6) {
                Image(systemName: icon).font(.system(size: 22))
                Text(title).font(.system(size: 14, weight: .semibold)).multilineTextAlignment(.center).fixedSize(horizontal: false, vertical: true)
            }
            .foregroundStyle(selected ? Theme.fg : Theme.fg2)
            .frame(maxWidth: .infinity, minHeight: 64)
            .padding(.vertical, 8).padding(.horizontal, 6)
            .background(selected ? Theme.lime.opacity(0.12) : Theme.s1, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 16, style: .continuous)
                .stroke(selected ? Theme.lime : Color.white.opacity(0.06), lineWidth: selected ? 1.5 : 1))
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(selected ? .isSelected : [])
    }

    // MARK: Before and after

    @ViewBuilder private func compareCard(_ p: FlexPlan) -> some View {
        if isQuick {
            Card {
                HStack(spacing: 10) {
                    Image(systemName: "stopwatch").font(.system(size: 18)).foregroundStyle(Theme.lime)
                    Text("כ-\(p.estMinutes) דק׳ · \(FlexText.exercises(p.rows.count))").font(.system(size: 17, weight: .semibold)).monospacedDigit()
                }
            }
            .accessibilityElement(children: .combine)
        } else {
            let orig = p.originalMinutes ?? day?.est_minutes ?? p.estMinutes
            let n = p.originalCount ?? p.rows.count
            let k = p.rows.count
            let frac = orig > 0 ? max(0.05, min(1, Double(p.estMinutes) / Double(orig))) : 1
            Card {
                Text("לפני ואחרי").font(.system(size: 16, weight: .semibold))
                bar("לפני · \(orig) דק׳ · \(FlexText.exercises(n))", fraction: 1, fill: AnyShapeStyle(Theme.s3), bold: false)
                bar("אחרי · \(p.estMinutes) דק׳ · \(FlexText.exercises(k))", fraction: frac,
                    fill: AnyShapeStyle(LinearGradient(colors: [Theme.lime, Theme.accentDeep], startPoint: .leading, endPoint: .trailing)), bold: true)
            }
            .accessibilityElement(children: .ignore)
            .accessibilityLabel("לפני: \(orig) דקות, \(n) תרגילים. אחרי: \(p.estMinutes) דקות, \(k) תרגילים")
        }
    }

    /// The label above a thin bar, so the text never straddles the fill.
    private func bar(_ label: String, fraction: Double, fill: AnyShapeStyle, bold: Bool) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(label).font(.system(size: 13, weight: bold ? .semibold : .regular)).monospacedDigit()
                .foregroundStyle(bold ? Theme.fg : Theme.fg2).fixedSize(horizontal: false, vertical: true)
            GeometryReader { g in
                ZStack(alignment: .leading) {
                    Capsule().fill(Theme.s1)
                    Capsule().fill(fill).frame(width: max(10, g.size.width * fraction))
                }
            }
            .frame(height: 8)
        }
        .animation(reduceMotion ? nil : .spring(duration: 0.35), value: fraction)
    }

    @ViewBuilder private func banner(_ p: FlexPlan) -> some View {
        if !p.notes.isEmpty {
            VStack(alignment: .leading, spacing: 6) {
                ForEach(p.notes, id: \.self) { n in
                    HStack(alignment: .firstTextBaseline, spacing: 8) {
                        Image(systemName: "info.circle").font(.system(size: 12)).foregroundStyle(Theme.fg3)
                        Text(n).font(.system(size: 14)).foregroundStyle(Theme.fg2).fixedSize(horizontal: false, vertical: true)
                    }
                }
            }
            .padding(.horizontal, 4)
        }
    }

    // MARK: Rows

    private func rowsCard(_ p: FlexPlan) -> some View {
        let pairs = Set(p.rows.compactMap(\.pair)).count
        return Card {
            Text("התרגילים").font(.system(size: 16, weight: .semibold))
            ForEach(Array(chunks(p.rows).enumerated()), id: \.offset) { _, chunk in
                if chunk.count == 2 {
                    VStack(alignment: .leading, spacing: 10) {
                        ForEach(chunk, id: \.exercise_id) { r in
                            rowView(r, pairName: chunk.first { $0 != r }.flatMap { app.data.exercise($0.exercise_id)?.name_he }, pairs: pairs)
                        }
                    }
                    .padding(.leading, 10)
                    .overlay(alignment: .leading) { Capsule().fill(Theme.fg3).frame(width: 3).padding(.vertical, 4).accessibilityHidden(true) }
                } else {
                    ForEach(chunk, id: \.exercise_id) { r in rowView(r, pairName: nil, pairs: pairs) }
                }
            }
        }
    }

    private func chunks(_ rows: [FlexRow]) -> [[FlexRow]] {
        var out: [[FlexRow]] = []
        var i = 0
        while i < rows.count {
            if let p = rows[i].pair, i + 1 < rows.count, rows[i + 1].pair == p { out.append([rows[i], rows[i + 1]]); i += 2 }
            else { out.append([rows[i]]); i += 1 }
        }
        return out
    }

    private func rowView(_ r: FlexRow, pairName: String?, pairs: Int) -> some View {
        let ex = app.data.exercise(r.exercise_id)
        return Button { detail = ex } label: {
            FlexRowView(row: r, exercise: ex, originalName: r.original_exercise_id.flatMap { app.data.exercise($0)?.name_he }, pairName: pairName,
                        numberPairs: pairs > 1)
        }
        .buttonStyle(.plain)
        .disabled(ex == nil)
    }

    private func droppedCard(_ p: FlexPlan) -> some View {
        Card {
            DisclosureGroup(isExpanded: $showDropped) {
                VStack(alignment: .leading, spacing: 8) {
                    ForEach(p.dropped, id: \.self) { d in
                        HStack {
                            Text(app.data.exercise(d.exercise_id)?.name_he ?? "תרגיל").font(.system(size: 14)).foregroundStyle(Theme.fg3)
                            Spacer(minLength: 8)
                            Text(d.reason == .time ? "בגלל הזמן" : "אין ציוד מתאים כאן").font(.system(size: 12)).foregroundStyle(Theme.fg3)
                        }
                        .accessibilityElement(children: .combine)
                    }
                }
                .padding(.top, 8)
            } label: {
                Text("הוסרו היום (\(p.dropped.count))").font(.system(size: 15, weight: .semibold)).foregroundStyle(Theme.fg)
            }
            .tint(Theme.fg2)
        }
    }

    private var busyToggle: some View {
        Card {
            Toggle(isOn: Binding(get: { app.data.busyMinutes(today) != nil }, set: { on in
                Haptics.tap()
                if on { app.setBusyDay(today, minutes: minutes, quiet: true) } else { app.clearBusyDay(today, quiet: true) }
            })) {
                VStack(alignment: .leading, spacing: 3) {
                    Text("יום עמוס").font(.system(size: 15, weight: .semibold))
                    Text("הגרסה הקצרה תהיה ברירת המחדל להיום, והתזכורות יהיו רכות יותר.")
                        .font(.system(size: 13)).foregroundStyle(Theme.fg2).fixedSize(horizontal: false, vertical: true)
                }
            }
            .tint(Theme.lime)
        }
    }

    // MARK: Bottom

    private func bottomBar(_ p: FlexPlan) -> some View {
        let off = blocked(p) || p.rows.isEmpty
        return VStack(spacing: 6) {
            if blocked(p) {
                Text("יש אימון פתוח. אפשר לסיים אותו קודם.").font(.system(size: 13)).foregroundStyle(Theme.fg2)
            }
            Button { start(p) } label: {
                if isShorten {
                    Label("קיצור האימון הפתוח", systemImage: "timer")
                } else {
                    // "כ-": the plan fills the time it can, which may be a little under the chosen minutes.
                    Label(p.estMinutes < minutes ? "התחלת אימון של כ-\(p.estMinutes) דק׳" : "התחלת אימון של \(p.estMinutes) דק׳",
                          systemImage: "play.fill")
                        .contentTransition(.numericText(value: Double(p.estMinutes)))
                }
            }
            .buttonStyle(.primary)
            .disabled(off)
            .opacity(off ? 0.5 : 1)
        }
        .padding(.horizontal, 16).padding(.top, off ? 28 : 10).padding(.bottom, 6)
        .background(LinearGradient(stops: [.init(color: Theme.bg.opacity(0), location: 0), .init(color: Theme.bg.opacity(0.97), location: off ? 0.3 : 0.5)],
                                   startPoint: .top, endPoint: .bottom).ignoresSafeArea())
    }

    private func start(_ p: FlexPlan) {
        if isShorten {
            app.shortenOpenWorkout(minutes: minutes, place: place)
            dismiss()
            return
        }
        Haptics.tap()
        app.startFlexWorkout(p)
        dismiss()
        // The live screen opens once this sheet has gone (SwiftUI refuses a cover while a sheet is closing).
        let opened = onStarted
        Task { @MainActor in
            try? await Task.sleep(for: .milliseconds(450))
            opened()
        }
    }
}

// MARK: - Row

/// One exercise of a flexible plan: what it is, its sets, and what changed.
struct FlexRowView: View {
    var row: FlexRow
    var exercise: Exercise?
    var originalName: String?
    var pairName: String?
    /// "סופרסט 1", "סופרסט 2" only when there is more than one.
    var numberPairs = false

    var body: some View {
        HStack(alignment: .center, spacing: 12) {
            ExerciseThumb(exercise: exercise, size: 40, paused: true)
            VStack(alignment: .leading, spacing: 3) {
                Text(exercise?.name_he ?? "תרגיל").font(.system(size: 15, weight: .semibold)).lineLimit(2)
                if row.change == .swapped || row.change == .added || row.pair != nil {
                    HStack(spacing: 6) { badges }
                }
                detailText.font(.system(size: 13).monospacedDigit()).foregroundStyle(Theme.fg2)
                if row.change == .swapped, let originalName {
                    Text("במקום \(originalName)").font(.system(size: 12)).foregroundStyle(Theme.fg3)
                }
                if let note = row.note {
                    Text(note).font(.system(size: 12)).foregroundStyle(Theme.fg2).fixedSize(horizontal: false, vertical: true)
                }
            }
            Spacer(minLength: 0)
            Image(systemName: "chevron.left").font(.system(size: 12, weight: .semibold)).foregroundStyle(Theme.fg3)
        }
        .padding(.vertical, 2)
        .contentShape(Rectangle())
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(spoken)
        .accessibilityHint("פרטי התרגיל")
    }

    @ViewBuilder private var badges: some View {
        if row.change == .swapped { badge("הוחלף", icon: "arrow.triangle.2.circlepath", color: Theme.carbs) }
        if row.change == .added { badge("נוסף", icon: nil, color: Theme.good) }
        if let p = row.pair { badge(numberPairs ? "סופרסט \(p)" : "סופרסט", icon: nil, color: Theme.fg2) }
    }

    private func badge(_ text: String, icon: String?, color: Color) -> some View {
        HStack(spacing: 3) {
            if let icon { Image(systemName: icon).font(.system(size: 9, weight: .bold)) }
            Text(text).font(.system(size: 11, weight: .semibold))
        }
        .foregroundStyle(color)
        .padding(.horizontal, 7).padding(.vertical, 2)
        .background(color.opacity(0.14), in: Capsule())
        .fixedSize()
    }

    private var isSegment: Bool { Segment.applies(row.reps) }

    /// "3 × 10-12 · מנוחה 45 שנ׳", with values that changed shown old (struck) then new.
    private var detailText: Text {
        func changed(_ old: String?, _ new: String) -> Text {
            guard let old, old != new else { return Text(new) }
            return Text(old).strikethrough().foregroundStyle(Theme.fg3) + Text(" ") + Text(new).foregroundStyle(Theme.lime)
        }
        if isSegment {
            let cur = row.sets > 1 ? "\(row.sets) × \(row.reps)" : row.reps
            let os = row.original_sets ?? row.sets, oreps = row.original_reps ?? row.reps
            let old = os > 1 ? "\(os) × \(oreps)" : oreps
            return changed(old == cur ? nil : old, cur)
        }
        return changed(row.original_sets.map(String.init), "\(row.sets)") + Text(" × ")
            + changed(row.original_reps, row.reps) + Text(" · מנוחה ")
            + changed(row.original_rest.map { "\($0)" }, "\(row.rest_sec)") + Text(" שנ׳")
    }

    private var spoken: String {
        var parts: [String] = []
        let name = exercise?.name_he ?? "תרגיל"
        switch row.change {
        case .swapped: parts.append("הוחלף: \(name)" + (originalName.map { " במקום \($0)" } ?? ""))
        case .added: parts.append("נוסף: \(name)")
        default: parts.append(name)
        }
        let reps = row.reps.replacingOccurrences(of: "-", with: " עד ")
        parts.append(isSegment ? (row.sets > 1 ? "\(row.sets) פעמים \(reps)" : reps) : "\(row.sets) סטים של \(reps)")
        if !isSegment { parts.append("מנוחה \(row.rest_sec) שניות") }
        if let p = row.pair { parts.append((numberPairs ? "סופרסט \(p)" : "סופרסט") + (pairName.map { " עם \($0)" } ?? "")) }
        if let n = row.note, row.pair == nil { parts.append(n) }
        return parts.joined(separator: ", ")
    }
}

// MARK: - Chips under today's workout

/// "No time?" and "Busy day" under today's workout.
struct FlexChipsRow: View {
    @Environment(AppStore.self) private var app
    var day: WorkoutDay
    var date: ISODate
    var flexTitle = "אימון גמיש"
    var onFlex: () -> Void

    var body: some View {
        let busy = app.data.busyMinutes(date) != nil
        ViewThatFits(in: .horizontal) {
            HStack(spacing: 8) { chips(busy); Spacer(minLength: 0) }
            VStack(alignment: .leading, spacing: 8) { chips(busy) }
        }
    }

    @ViewBuilder private func chips(_ busy: Bool) -> some View {
        Button(action: onFlex) { Label(flexTitle, systemImage: "timer") }
            .buttonStyle(ChipButtonStyle())
        Button { app.toggleBusyDay(date) } label: { Label(busy ? "יום עמוס ✓" : "יום עמוס", systemImage: "cup.and.saucer.fill") }
            .buttonStyle(ChipButtonStyle(filled: busy))
            .accessibilityLabel("יום עמוס")
            .accessibilityAddTraits(busy ? .isSelected : [])
            .accessibilityHint(busy ? "ביטול היום העמוס" : "האימון של היום יהיה בגרסה קצרה")
    }
}

// MARK: - Busy day on Home

/// Today's workout on a busy day: a calm card with the short version, not the crimson hero.
struct BusyDayCard: View {
    @Environment(AppStore.self) private var app
    var day: WorkoutDay
    var openLive: () -> Void = {}
    @State private var sheet: FlexSheetRef?

    private static let lines = [
        "גם 10 דקות שומרות על הרצף.",
        "אימון קצר נספר כאימון. בלי רגשות אשם.",
        "היום מספיק מעט. מחר חוזרים לתוכנית הרגילה.",
        "מה שנכנס היום, נכנס. זה מה שחשוב.",
    ]

    var body: some View {
        let today = Clock.today()
        let m = app.data.busyMinutes(today) ?? FlexStore.lastBusyMinutes
        let preview = app.data.flexPreview(today)
        let doneSession = app.data.workout_sessions.last { $0.date == today && $0.workout_day_id == day.id && $0.status == "completed" }
        let done = doneSession != nil
        let doneShort = doneSession.map { FlexStore.isFlex($0.id) } ?? false
        // Stable between runs (hashValue is not).
        let line = Self.lines[today.unicodeScalars.reduce(0) { $0 + Int($1.value) } % Self.lines.count]
        let tint = done ? Theme.good : Theme.water
        Card {
            HStack(alignment: .top, spacing: 12) {
                Image(systemName: done ? "checkmark.seal.fill" : "cup.and.saucer.fill")
                    .font(.system(size: 17, weight: .semibold)).foregroundStyle(tint)
                    .frame(width: 40, height: 40).background(tint.opacity(0.18), in: Circle())
                    .accessibilityHidden(true)
                VStack(alignment: .leading, spacing: 3) {
                    Text("יום עמוס").font(.system(size: 12, weight: .semibold)).foregroundStyle(Theme.water)
                    Text(done ? (doneShort ? "האימון הקצר בוצע" : "האימון של היום בוצע") : "\(day.name), גרסה של \(m) דק׳").font(.system(size: 18, weight: .bold))
                        .fixedSize(horizontal: false, vertical: true)
                    if !done, let p = preview {
                        Text(verbatim: FlexText.exercises(p.rows.count) + " · " + p.place.title).font(.system(size: 13)).foregroundStyle(Theme.fg2)
                    }
                }
                Spacer(minLength: 0)
            }
            .accessibilityElement(children: .combine)
            Text(done ? "יום עמוס ועדיין אימון. זה נספר בסיכום השבועי." : line)
                .font(.system(size: 14)).foregroundStyle(Theme.fg).fixedSize(horizontal: false, vertical: true)
            if !done {
                Button { app.startWorkout(day); openLive() } label: { Label("התחלה · \(m) דק׳", systemImage: "play.fill") }
                    .buttonStyle(.primary)
                ViewThatFits(in: .horizontal) {
                    HStack(spacing: 10) { changeButton; Spacer(minLength: 0); cancelButton(today) }
                    VStack(alignment: .leading, spacing: 8) { changeButton; cancelButton(today) }
                }
            }
        }
        .sheet(item: $sheet) { r in FlexWorkoutSheet(mode: r.mode, onStarted: openLive) }
    }

    private var changeButton: some View {
        Button("שינוי זמן או מקום") { sheet = FlexSheetRef(mode: .day(day)) }.buttonStyle(.secondary)
    }

    private func cancelButton(_ today: ISODate) -> some View {
        Button("ביטול יום עמוס") { app.clearBusyDay(today) }
            .font(.system(size: 15)).foregroundStyle(Theme.fg2).padding(.horizontal, 6).frame(minHeight: 44)
    }
}
