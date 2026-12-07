import SwiftUI
import UIKit
import PhotosUI
import UniformTypeIdentifiers

struct WorkoutsView: View {
    @Environment(AppStore.self) private var app
    var openLive: () -> Void
    @State private var showImport = false
    @State private var showBuilder = false
    @State private var editDay: WorkoutDay?
    @State private var askNew = false
    @State private var newName = ""
    @State private var flexSheet: FlexSheetRef?

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    todayAction
                    if let plan = app.data.activeWorkoutPlan {
                        planHeader(plan)
                        ForEach(0..<7, id: \.self) { wd in dayRow(plan: plan, weekday: wd) }
                        let unscheduled = app.data.workout_days.filter { $0.plan_id == plan.id && $0.weekday == nil }
                        if !unscheduled.isEmpty {
                            SectionTitle("לא משובצים")
                            ForEach(unscheduled) { d in dayCard(d) }
                        }
                    } else {
                        Card {
                            EmptyState(icon: "dumbbell", title: "אין תוכנית אימון פעילה", text: "בנה תוכנית כוח, ריצה או אירובי לפי הרמה שלך, או ייבא את התוכנית מהמאמן.")
                            Button { showBuilder = true } label: { Label("בניית תוכנית לפי רמה", systemImage: "wand.and.stars") }.buttonStyle(.primary)
                            HStack(spacing: 8) {
                                Button { showImport = true } label: { PairLabel("ייבוא תוכנית", icon: "doc.text.viewfinder") }.buttonStyle(.secondary)
                                Button { askNew = true } label: { PairLabel("תוכנית ריקה", icon: "plus") }.buttonStyle(.secondary)
                            }
                        }
                    }
                    if app.data.activeWorkoutPlan != nil {
                        Button { showBuilder = true } label: {
                            Card {
                                HStack(spacing: 12) {
                                    Image(systemName: "wand.and.stars").font(.system(size: 20)).foregroundStyle(Theme.lime)
                                    VStack(alignment: .leading, spacing: 2) {
                                        Text("תוכנית חדשה לפי רמה").font(.system(size: 16, weight: .semibold))
                                        Text("כוח לפי גב, חזה, רגליים ובטן, ריצה או אירובי").font(.system(size: 13)).foregroundStyle(Theme.fg2)
                                    }
                                    Spacer()
                                    Image(systemName: "chevron.left").foregroundStyle(Theme.fg3)
                                }
                            }
                        }
                        .buttonStyle(.plain)
                    }
                    templates
                    NavigationLink { ExerciseLibraryView() } label: {
                        Card { HStack { Image(systemName: "figure.strengthtraining.traditional"); Text("ספריית תרגילים"); Spacer(); Image(systemName: "chevron.left").foregroundStyle(Theme.fg3) } }
                    }
                    .buttonStyle(.plain)
                }
                .padding(16)
            }
            .background(ScreenBackground())
            .navigationTitle("אימונים")
            .toolbar {
                ToolbarItem(placement: .primaryAction) {
                    Menu {
                        Button { showBuilder = true } label: { Label("בניית תוכנית לפי רמה", systemImage: "wand.and.stars") }
                        Button { showImport = true } label: { Label("ייבוא תוכנית", systemImage: "doc.text.viewfinder") }
                        Button { askNew = true } label: { Label("תוכנית ריקה חדשה", systemImage: "plus") }
                    } label: { ToolbarLabel("תוכנית", icon: "plus") }
                }
            }
            .sheet(isPresented: $showImport) { if Subscriptions.shared.isPro { ImportWorkoutSheet() } else { PaywallView(highlight: .smartImport) } }
            .sheet(item: $editDay) { d in DayEditorView(day: d) }
            .sheet(isPresented: $showBuilder) { PlanBuilderView() }
            .sheet(item: $flexSheet) { r in FlexWorkoutSheet(mode: r.mode, onStarted: openLive) }
            .alert("תוכנית חדשה", isPresented: $askNew) {
                TextField("שם", text: $newName)
                Button("יצירה") { app.createWorkoutPlan(name: newName.isEmpty ? "התוכנית שלי" : newName, drafts: []); newName = "" }
                Button("ביטול", role: .cancel) {}
            }
        }
    }

    /// What to do now: continue the open workout, start today's, or start a free one.
    @ViewBuilder private var todayAction: some View {
        let today = app.data.workoutFor(Clock.today())
        if app.data.openSession == nil, let d = today, !d.is_rest {
            let busy = app.data.busyMinutes(Clock.today())
            let preview = app.data.flexPreview(Clock.today())
            TodayHero(day: d, eyebrow: busy.map { "יום עמוס · גרסה של \($0) דק׳" } ?? ("האימון של היום" + (d.time.map { " · \($0)" } ?? "")),
                      facts: preview.map { (count: $0.rows.count, minutes: $0.estMinutes) }) {
                if let m = busy {
                    // A busy day: the short version is the main action, the full one is still there.
                    Button { app.startWorkout(d); openLive() } label: { Label("התחלה · \(m) דק׳", systemImage: "play.fill") }.buttonStyle(.primary)
                    Button { app.startWorkout(d, forceFull: true); openLive() } label: {
                        Text("אימון מלא בכל זאת").font(.system(size: 14)).foregroundStyle(Theme.fg2).frame(maxWidth: .infinity, minHeight: 36)
                    }
                    .buttonStyle(.plain)
                } else {
                    Button { app.startWorkout(d); openLive() } label: { Label("התחלת אימון", systemImage: "play.fill") }.buttonStyle(.primary)
                }
                FlexChipsRow(day: d, date: Clock.today()) { flexSheet = FlexSheetRef(mode: .day(d)) }
                HStack(spacing: 8) {
                    Button("אימון חופשי במקום") { app.startWorkout(nil); openLive() }.buttonStyle(.secondary)
                    Button { app.startWorkout(nil, name: "ריצה חופשית"); openLive() } label: { Label("ריצה עם GPS", systemImage: "figure.run") }
                        .buttonStyle(.secondary)
                }
            }
        } else {
        Card {
            if let open = app.data.openSession {
                Text("אימון בתהליך").font(.system(size: 13)).foregroundStyle(Theme.fg2)
                Text(open.workout_day_id.flatMap { id in app.data.workout_days.first { $0.id == id }?.name } ?? "אימון חופשי")
                    .font(.system(size: 20, weight: .bold))
                Button { openLive() } label: { Label("חזרה לאימון", systemImage: "play.fill") }.buttonStyle(.primary)
            } else if let d = today, !d.is_rest {
                EmptyView()
            } else {
                Text(today?.is_rest == true ? "היום יום מנוחה" : "אין אימון מתוכנן להיום").font(.system(size: 13)).foregroundStyle(Theme.fg2)
                Button { app.startWorkout(nil); openLive() } label: { Label("אימון חופשי", systemImage: "play.fill") }.buttonStyle(.primary)
                HStack(spacing: 8) {
                    Button { flexSheet = FlexSheetRef(mode: .quick) } label: { PairLabel("אימון לפי זמן", icon: "timer") }.buttonStyle(.secondary)
                    Button { app.startWorkout(nil, name: "ריצה חופשית"); openLive() } label: { PairLabel("ריצה עם GPS", icon: "figure.run") }
                        .buttonStyle(.secondary)
                }
            }
        }
        }
    }

    private func planHeader(_ plan: WorkoutPlan) -> some View {
        let plans = app.data.workout_plans.filter { !$0.is_template }
        let week = PlanBuilder.decode(plan.source_text).map { PlanBuilder.week(since: $0.2) }
        return SectionTitle(plan.name + (week.map { " · שבוע \($0)" } ?? ""), trailing: AnyView(Menu {
            ForEach(plans) { p in Button(p.name + (p.is_active ? " ✓" : "")) { app.setActiveWorkoutPlan(p.id) } }
            Divider()
            Button("מחיקת התוכנית", role: .destructive) { app.deleteWorkoutPlan(plan.id) }
        } label: { Image(systemName: "ellipsis.circle") }))
    }

    @ViewBuilder private func dayRow(plan: WorkoutPlan, weekday: Int) -> some View {
        if let d = app.data.workout_days.first(where: { $0.plan_id == plan.id && $0.weekday == weekday }) {
            dayCard(d)
        } else {
            HStack {
                Text(Clock.weekdaysHe[weekday]).font(.system(size: 14)).foregroundStyle(Theme.fg3)
                Spacer()
                Button {
                    let d = WorkoutDay(id: newID(), user_id: app.userId, plan_id: plan.id, weekday: weekday, name: "אימון \(Clock.weekdaysShort[weekday])",
                                       muscle_groups: [], est_minutes: 10, time: "18:00", is_rest: false, sort: weekday)
                    app.upsert(\.workout_days, .workout_days, d)
                    editDay = d
                } label: { Label("הוספה", systemImage: "plus") }
                .font(.system(size: 14, weight: .medium))
                .accessibilityLabel("הוספת אימון ביום \(Clock.weekdaysHe[weekday])")
            }
            .padding(.horizontal, 14).padding(.vertical, 6)
            .overlay(RoundedRectangle(cornerRadius: Theme.rCard).stroke(Theme.line, style: StrokeStyle(lineWidth: 1, dash: [4])))
        }
    }

    private func dayCard(_ d: WorkoutDay) -> some View {
        let exs = app.data.dayExercises(d.id)
        let isToday = d.weekday == Clock.weekday(Clock.today())
        // Busy days are per date: the next time this weekday comes round (today included).
        let date = d.is_rest ? nil : d.weekday.map { AppStore.nextDate(forWeekday: $0) }
        let busy = date.flatMap { app.data.busyMinutes($0) }
        let preview = date.flatMap { app.data.flexPreview($0) }
        return Card {
            HStack {
                Text(d.weekday.map { Clock.weekdaysHe[$0] } ?? "—").font(.system(size: 13)).foregroundStyle(isToday ? Theme.lime : Theme.fg3)
                if let t = d.time { Text(t).font(.system(size: 13).monospacedDigit()).foregroundStyle(Theme.fg3) }
                Spacer()
                if !d.is_rest {
                    Text(preview.map { "\($0.rows.count) תרגילים · \($0.estMinutes) דק׳" } ?? "\(exs.count) תרגילים · \(d.est_minutes) דק׳")
                        .font(.system(size: 13)).foregroundStyle(Theme.fg2).lineLimit(1)
                }
            }
            .modifier(OpensEditor { editDay = d })
            HStack(alignment: .center, spacing: 12) {
                VStack(alignment: .leading, spacing: 6) {
                    Text(d.is_rest ? "מנוחה" : d.name).font(.system(size: 17, weight: .semibold)).lineLimit(2)
                    if let m = busy {
                        Label("יום עמוס · \(m) דק׳", systemImage: "cup.and.saucer.fill")
                            .font(.system(size: 12, weight: .medium)).foregroundStyle(Theme.water)
                            .padding(.horizontal, 8).padding(.vertical, 4)
                            .background(Theme.water.opacity(0.15), in: Capsule())
                    }
                    if !d.is_rest && !exs.isEmpty {
                        Text(exs.prefix(4).compactMap { app.data.exercise($0.exercise_id)?.name_he }.joined(separator: " · ") + (exs.count > 4 ? " …" : ""))
                            .font(.system(size: 13)).foregroundStyle(Theme.fg3).lineLimit(2)
                    }
                }
                .modifier(OpensEditor { editDay = d })
                Spacer(minLength: 0)
                if !d.is_rest { startControl(d) }
            }
        }
        .contentShape(Rectangle())
        .onTapGesture { editDay = d }
        .accessibilityElement(children: .contain)
        .accessibilityAction(named: "עריכת האימון") { editDay = d }
        .accessibilityActions {
            if !d.is_rest {
                Button("אימון גמיש") { flexSheet = FlexSheetRef(mode: .day(d)) }
                if let date, let wd = d.weekday {
                    Button(busy != nil ? "ביטול יום עמוס" : "יום עמוס ב\(Clock.weekdaysHe[wd])") { app.toggleBusyDay(date) }
                }
            }
        }
        .contextMenu {
            if !d.is_rest {
                Button { flexSheet = FlexSheetRef(mode: .day(d)) } label: { Label("אימון גמיש", systemImage: "timer") }
                if let date, let wd = d.weekday {
                    Button { app.toggleBusyDay(date) } label: {
                        Label(busy != nil ? "ביטול יום עמוס" : "יום עמוס ב\(Clock.weekdaysHe[wd])", systemImage: "cup.and.saucer.fill")
                    }
                }
                Divider()
            }
            Menu("העברה ליום") { ForEach(0..<7, id: \.self) { wd in Button(Clock.weekdaysHe[wd]) { app.moveWorkoutDay(d.id, to: wd) } } }
            Button("שמירה כתבנית") { app.duplicateDay(d.id, planId: d.plan_id, weekday: nil, asTemplateName: d.name) }
            Button("מחיקה", role: .destructive) {
                app.remove(\.workout_day_exercises, .workout_day_exercises, ids: exs.map(\.id))
                app.remove(\.workout_days, .workout_days, ids: [d.id])
            }
        }
    }

    /// Starts this day's workout and opens the live screen. While a workout is open the
    /// control resumes it if it is this day, and is off for any other day.
    @ViewBuilder private func startControl(_ d: WorkoutDay) -> some View {
        let open = app.data.openSession
        let isOpen = open?.workout_day_id == d.id
        Button {
            Haptics.tap()
            if !isOpen { app.startWorkout(d) }
            openLive()
        } label: {
            HStack(spacing: 6) {
                Image(systemName: isOpen ? "arrow.uturn.backward" : "play.fill").font(.system(size: 11, weight: .bold))
                Text(isOpen ? "המשך" : "התחלה")
            }
        }
        .buttonStyle(ChipButtonStyle(filled: open == nil || isOpen))
        .disabled(open != nil && !isOpen)
        .opacity(open != nil && !isOpen ? 0.4 : 1)
        .accessibilityLabel(isOpen ? "חזרה לאימון \(d.name)" : "התחלת אימון \(d.name)")
    }

    @ViewBuilder private var templates: some View {
        let tpls = app.data.workout_plans.filter(\.is_template)
        if !tpls.isEmpty, let plan = app.data.activeWorkoutPlan {
            SectionTitle("תבניות")
            ForEach(tpls) { t in
                ForEach(app.data.workout_days.filter { $0.plan_id == t.id }) { d in
                    HStack {
                        Text(d.name)
                        Spacer()
                        Menu("הוספה לתוכנית") {
                            ForEach(0..<7, id: \.self) { wd in Button(Clock.weekdaysHe[wd]) { app.duplicateDay(d.id, planId: plan.id, weekday: wd) } }
                        }
                        .font(.system(size: 14))
                    }
                    .padding(12).background(Theme.s1, in: RoundedRectangle(cornerRadius: Theme.rControl))
                }
            }
        }
    }
}

/// For VoiceOver: the day card's text reads as one button that opens the day editor,
/// next to its own start button (sighted users tap anywhere on the card).
private struct OpensEditor: ViewModifier {
    var action: () -> Void
    func body(content: Content) -> some View {
        content
            .accessibilityElement(children: .combine)
            .accessibilityAddTraits(.isButton)
            .accessibilityHint("עריכת האימון")
            .accessibilityAction { action() }
    }
}

// MARK: - Day editor

struct DayEditorView: View {
    @Environment(AppStore.self) private var app
    @Environment(\.dismiss) private var dismiss
    @State var day: WorkoutDay
    @State private var items: [WorkoutDayExercise] = []
    @State private var removed: [ID] = []
    @State private var hasTime = true
    @State private var time = Date()
    @State private var showPicker = false
    @State private var editing: EditRef?
    struct EditRef: Identifiable { let id: ID }

    var body: some View {
        NavigationStack {
            List {
                Section {
                    TextField("שם האימון", text: $day.name)
                    Toggle("יום מנוחה", isOn: $day.is_rest)
                    Picker("יום", selection: $day.weekday) {
                        Text("לא משובץ").tag(Int?.none)
                        ForEach(0..<7, id: \.self) { Text(Clock.weekdaysHe[$0]).tag(Int?.some($0)) }
                    }
                    Toggle("שעה קבועה", isOn: $hasTime)
                    if hasTime { DatePicker("שעה", selection: $time, displayedComponents: .hourAndMinute) }
                }
                if !day.is_rest {
                    Section {
                        ForEach(items) { e in
                            let ex = app.data.exercise(e.exercise_id)
                            Button { Haptics.tap(); editing = EditRef(id: e.id) } label: {
                                PlanExerciseRow(exercise: ex, name: ex?.name_he ?? "תרגיל", target: PlanTarget(e))
                            }
                            .buttonStyle(.plain)
                        }
                        .onMove { items.move(fromOffsets: $0, toOffset: $1) }
                        .onDelete { idx in removed += idx.map { items[$0].id }; items.remove(atOffsets: idx) }
                        Button { showPicker = true } label: { Label("הוספת תרגיל", systemImage: "plus") }
                    } header: {
                        // Reorder / delete toggle lives in the header: a floating bottom-bar
                        // button would sit on top of the last rows.
                        HStack {
                            Text("תרגילים · כ-\(Training.estimateMinutes(items.map { ($0.sets, $0.rest_sec) })) דק׳")
                            Spacer()
                            EditButton().font(.system(size: 14, weight: .semibold)).textCase(nil)
                        }
                    }
                }
            }
            .scrollContentBackground(.hidden)
            .background(ScreenBackground())
            .navigationTitle(day.name)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("ביטול") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) { Button("שמירה") { save() } }
            }
            .onAppear {
                items = app.data.dayExercises(day.id)
                hasTime = day.time != nil
                time = Clock.at(Clock.today(), day.time ?? "18:00")
            }
            .sheet(isPresented: $showPicker) {
                ExercisePickerSheet { ex in
                    if ex.isCustom, !app.data.exercises.contains(where: { $0.id == ex.id }) { app.upsert(\.exercises, .exercises, CustomExerciseRow(ex, owner: app.userId)) }
                    let row = WorkoutDayExercise(id: newID(), user_id: app.userId, workout_day_id: day.id, exercise_id: ex.id, sets: 3, reps: "8-12",
                                                 weight_kg: nil, rest_sec: 90, sort: items.count, notes: nil)
                    withAnimation(.spring(duration: 0.4)) { items.append(row) }
                    // Straight on to its sets and weight, once the picker has gone.
                    Task { try? await Task.sleep(for: .milliseconds(550)); editing = EditRef(id: row.id) }
                }
            }
            .sheet(item: $editing) { ref in
                let ex = items.first { $0.id == ref.id }.flatMap { app.data.exercise($0.exercise_id) }
                PlanExerciseSheet(exercise: ex, name: ex?.name_he ?? "תרגיל", target: target(ref.id))
            }
            #if DEBUG
            .task {
                // -dayEditorSheet: opens the first exercise's sheet (screenshots).
                if ProcessInfo.processInfo.arguments.contains("-dayEditorSheet"), let first = app.data.dayExercises(day.id).first {
                    try? await Task.sleep(for: .seconds(1)); editing = EditRef(id: first.id)
                }
            }
            #endif
        }
    }

    /// Reads and writes one row's targets inside `items`.
    private func target(_ id: ID) -> Binding<PlanTarget> {
        Binding(get: { items.first { $0.id == id }.map(PlanTarget.init) ?? PlanTarget(sets: 3, reps: "10", weight_kg: nil, rest_sec: 90) },
                set: { t in
                    guard let i = items.firstIndex(where: { $0.id == id }) else { return }
                    items[i].sets = t.sets; items[i].reps = t.reps; items[i].weight_kg = t.weight_kg; items[i].rest_sec = t.rest_sec
                })
    }

    private func save() {
        day.time = hasTime && !day.is_rest ? Clock.hhmm(from: time) : nil
        for i in items.indices { items[i].sort = i }
        day.est_minutes = day.is_rest ? 0 : Training.estimateMinutes(items.map { ($0.sets, $0.rest_sec) })
        let primary = Set(items.flatMap { app.data.exercise($0.exercise_id)?.primary ?? [] })
        day.muscle_groups = Array(primary).sorted()
        if let wd = day.weekday, var clash = app.data.workout_days.first(where: { $0.plan_id == day.plan_id && $0.weekday == wd && $0.id != day.id }) {
            let old = app.data.workout_days.first { $0.id == day.id }?.weekday
            clash.weekday = old
            app.upsert(\.workout_days, .workout_days, clash)
        }
        app.upsert(\.workout_days, .workout_days, day)
        app.upsert(\.workout_day_exercises, .workout_day_exercises, items)
        app.remove(\.workout_day_exercises, .workout_day_exercises, ids: removed)
        dismiss()
    }
}

// MARK: - Import

struct ImportWorkoutSheet: View {
    @Environment(AppStore.self) private var app
    @Environment(\.dismiss) private var dismiss
    @State private var text = ""
    @State private var file: Importer.File?
    @State private var fileName: String?
    @State private var photo: PhotosPickerItem?
    @State private var showFiles = false
    @State private var busy = false
    @State private var error: String?
    @State private var drafts: [DraftDay]?
    @State private var notes: [String] = []
    @State private var name = "תוכנית האימונים שלי"

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    if let drafts {
                        Text("בדוק כל תרגיל לפני השמירה. תרגיל שלא זוהה בספרייה יישמר כתרגיל אישי.").font(.system(size: 14)).foregroundStyle(Theme.fg2)
                        Field(label: "שם התוכנית", text: $name)
                        ForEach(notes, id: \.self) { Text($0).font(.system(size: 13)).foregroundStyle(Theme.carbs) }
                        ForEach(drafts) { d in
                            Card {
                                HStack {
                                    Text(d.weekday.map { Clock.weekdaysHe[$0] } ?? "לא משובץ").foregroundStyle(Theme.lime)
                                    Text(d.is_rest ? "מנוחה" : d.name).bold()
                                    Spacer()
                                    if let t = d.time { Text(t).foregroundStyle(Theme.fg2) }
                                }
                                ForEach(d.exercises) { e in
                                    HStack {
                                        Image(systemName: e.exercise_id == nil ? "questionmark.circle" : "checkmark.circle").foregroundStyle(e.exercise_id == nil ? Theme.carbs : Theme.lime)
                                        Text(e.exercise_id.flatMap { app.data.exercise($0)?.name_he } ?? e.name)
                                        Spacer()
                                        Text("\(e.sets)×\(e.reps)" + (e.weight_kg.map { " · \($0.clean) ק״ג" } ?? "")).foregroundStyle(Theme.fg2)
                                    }
                                    .font(.system(size: 14))
                                }
                            }
                        }
                        Button("שמירה כתוכנית פעילה") {
                            app.createWorkoutPlan(name: name, drafts: drafts, sourceText: text.isEmpty ? nil : text)
                            app.show(.success, "התוכנית נשמרה")
                            dismiss()
                        }
                        .buttonStyle(.primary)
                        Button("התחלה מחדש") { self.drafts = nil }.buttonStyle(.secondary)
                    } else {
                        Text("הדבק את התוכנית, או בחר PDF או צילום.").foregroundStyle(Theme.fg2)
                        TextEditor(text: $text).frame(minHeight: 200).scrollContentBackground(.hidden).padding(8)
                            .background(Theme.s2, in: RoundedRectangle(cornerRadius: Theme.rControl))
                        HStack {
                            PhotosPicker(selection: $photo, matching: .images) { Label("צילום", systemImage: "photo") }.buttonStyle(.secondary)
                            Button { showFiles = true } label: { Label("PDF", systemImage: "doc") }.buttonStyle(.secondary)
                            if let fileName { Text(fileName).font(.system(size: 13)).foregroundStyle(Theme.fg2).lineLimit(1) }
                        }
                        if let error { Text(error).foregroundStyle(Theme.danger).font(.system(size: 14)) }
                        Button(busy ? "קורא את התוכנית…" : "קריאת התוכנית") { run() }
                            .buttonStyle(.primary).disabled(busy || (text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty && file == nil))
                    }
                }
                .padding(16)
            }
            .background(ScreenBackground())
            .navigationTitle("ייבוא תוכנית")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("סגירה") { dismiss() } } }
            .onChange(of: photo) { _, item in
                guard let item else { return }
                Task {
                    if let data = try? await item.loadTransferable(type: Data.self), let img = UIImage(data: data), let jpg = img.jpegData(compressionQuality: 0.8) {
                        file = Importer.File(data: jpg, mediaType: "image/jpeg"); fileName = "צילום נבחר"
                    }
                }
            }
            .fileImporter(isPresented: $showFiles, allowedContentTypes: [.pdf]) { result in
                guard case .success(let url) = result else { return }
                let ok = url.startAccessingSecurityScopedResource()
                defer { if ok { url.stopAccessingSecurityScopedResource() } }
                if let data = try? Data(contentsOf: url) { file = Importer.File(data: data, mediaType: "application/pdf"); fileName = url.lastPathComponent }
            }
        }
    }

    private func run() {
        busy = true; error = nil
        Task {
            do {
                let r = try await Importer.importWorkout(text: text, file: file, library: app.data.allExercises)
                if r.days.isEmpty { error = "לא נמצאו אימונים בטקסט." } else { drafts = r.days; notes = r.notes }
            } catch { self.error = error.localizedDescription }
            busy = false
        }
    }
}

/// Today's workout as a hero card, with its exercise count, length and muscle groups.
struct TodayHero<Actions: View>: View {
    @Environment(AppStore.self) private var app
    var day: WorkoutDay
    var eyebrow: String
    /// Replaces the plan's count and length (the short version on a busy day).
    var facts: (count: Int, minutes: Int)? = nil
    @ViewBuilder var actions: Actions
    var body: some View {
        let n = facts?.count ?? app.data.dayExercises(day.id).count
        let minutes = facts?.minutes ?? day.est_minutes
        let groups = day.muscle_groups.prefix(2).map { PlanBuilder.Group(rawValue: $0)?.title ?? Labels.muscle[$0] ?? $0 }
        HeroCard(eyebrow: eyebrow, title: day.name, subtitle: groups.isEmpty ? nil : groups.joined(separator: " · "),
                 symbol: day.heroSymbol, image: day.heroImage,
                 pills: [("bolt.fill", "\(n) תרגילים"), ("stopwatch", "\(minutes) דק׳")]) { actions }
    }
}

/// Label for two secondary buttons that share a row: each takes half the width and the text
/// shrinks slightly on narrow phones instead of wrapping.
private struct PairLabel: View {
    let title: String
    let icon: String
    init(_ title: String, icon: String) { self.title = title; self.icon = icon }
    var body: some View {
        HStack(spacing: 6) {
            Image(systemName: icon)
            Text(title).lineLimit(1).minimumScaleFactor(0.8)
        }
        .frame(maxWidth: .infinity)
    }
}
