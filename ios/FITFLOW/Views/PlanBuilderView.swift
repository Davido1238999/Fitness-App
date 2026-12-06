import SwiftUI

/// "Build me a plan": level, workouts a week and place, then a preview where each
/// workout's focus (back, chest, legs, abs) can be changed before saving.
struct PlanBuilderView: View {
    @Environment(AppStore.self) private var app
    @Environment(\.dismiss) private var dismiss
    @State private var o = PlanBuilder.Options()
    @State private var focus = PlanBuilder.split(3)
    @State private var progressive = true
    @State private var time = Calendar.current.date(bySettingHour: 18, minute: 0, second: 0, of: Date()) ?? Date()

    private var drafts: [DraftDay] { PlanBuilder.build(o, focus: focus) }

    var body: some View {
        NavigationStack { ScrollViewReader { proxy in
            ScrollView {
                VStack(alignment: .leading, spacing: 20) {
                    section("סוג תוכנית") {
                        HStack(spacing: 8) {
                            ForEach(PlanBuilder.Kind.allCases) { k in
                                choice(selected: o.kind == k) { o.kind = k } label: {
                                    VStack(spacing: 6) {
                                        Image(systemName: k.icon).font(.system(size: 20))
                                        Text(k.title).font(.system(size: 15, weight: .semibold))
                                    }
                                    .frame(maxWidth: .infinity)
                                }
                            }
                        }
                    }
                    section("רמה") {
                        VStack(spacing: 8) {
                            ForEach(PlanBuilder.Level.allCases) { l in
                                choice(selected: o.level == l) { o.level = l } label: {
                                    VStack(alignment: .leading, spacing: 3) {
                                        Text(l.title).font(.system(size: 16, weight: .semibold))
                                        Text(o.kind.blurb(l)).font(.system(size: 13)).foregroundStyle(Theme.fg2).multilineTextAlignment(.leading)
                                    }
                                }
                            }
                        }
                    }
                    section("כמה אימונים בשבוע") {
                        HStack(spacing: 8) {
                            ForEach(2...6, id: \.self) { n in
                                choice(selected: o.days == n) {
                                    o.days = n
                                    focus = PlanBuilder.split(n)
                                } label: {
                                    Text("\(n)").font(.system(size: 22, weight: .bold).monospacedDigit()).frame(maxWidth: .infinity)
                                }
                            }
                        }
                    }
                    section(o.kind == .strength ? "איפה מתאמנים" : "שעת אימון") {
                        if o.kind == .strength { HStack(spacing: 8) {
                            ForEach(PlanBuilder.Place.allCases) { p in
                                choice(selected: o.place == p) { o.place = p } label: {
                                    Label(p.title, systemImage: p == .gym ? "dumbbell.fill" : "house.fill")
                                        .font(.system(size: 15, weight: .semibold)).frame(maxWidth: .infinity)
                                }
                            }
                        } }
                        DatePicker("שעת אימון", selection: $time, displayedComponents: .hourAndMinute)
                            .padding(.top, 4)
                            .onChange(of: time) { _, t in o.time = Clock.hhmm(from: t) }
                    }
                    Toggle(isOn: $progressive) {
                        VStack(alignment: .leading, spacing: 2) {
                            Text("התקדמות אוטומטית כל שבוע").font(.system(size: 16, weight: .semibold))
                            Text(o.kind == .running && o.level == .beginner
                                 ? "8 שבועות מריצה של דקה ועד 30 דקות ברצף."
                                 : "הקטעים והסטים גדלים בהדרגה, עם שבוע קל בכל חודש.")
                                .font(.system(size: 13)).foregroundStyle(Theme.fg2)
                        }
                    }
                    .tint(Theme.lime)
                    .padding(14)
                    .background(Theme.s1, in: RoundedRectangle(cornerRadius: Theme.rControl, style: .continuous))
                    section("התוכנית שלך" + (progressive ? " · שבוע 1" : "")) {
                        Color.clear.frame(height: 0).id("preview")
                        if o.kind == .strength {
                            Text("לחיצה על קבוצת שריר מוסיפה או מורידה אותה מהאימון.").font(.system(size: 13)).foregroundStyle(Theme.fg3)
                        } else {
                            Text("כל שורה היא קטע באימון. ההפסקה בין החזרות היא הליכה קלה או מנוחה.").font(.system(size: 13)).foregroundStyle(Theme.fg3)
                        }
                        ForEach(Array(drafts.enumerated()), id: \.offset) { i, d in dayPreview(i, d) }
                    }
                }
                .padding(16)
                .animation(.spring(duration: 0.35), value: o)
                .animation(.spring(duration: 0.35), value: focus)
            }
            .background(ScreenBackground())
            .navigationTitle("בניית תוכנית")
            #if DEBUG
            .onAppear {
                // -planRunning: opens on an intermediate running plan, scrolled to the preview (screenshots).
                if ProcessInfo.processInfo.arguments.contains("-planRunning") { o.kind = .running; o.level = .intermediate; o.days = 4 }
                if ProcessInfo.processInfo.arguments.contains("-planScroll") {
                    Task { try? await Task.sleep(for: .seconds(1)); proxy.scrollTo("preview", anchor: .top) }
                }
            }
            #endif
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("ביטול") { dismiss() } } }
            .safeAreaInset(edge: .bottom) {
                Button {
                    Haptics.success()
                    let name = "\(o.kind.title) \(o.level.title) · \(o.days) בשבוע"
                    app.createWorkoutPlan(name: name, drafts: drafts,
                                          sourceText: progressive ? PlanBuilder.encode(o, focus: focus, start: Clock.today()) : nil)
                    app.show(.success, "התוכנית נשמרה והופעלה.")
                    dismiss()
                } label: { Label("שמירה והפעלה", systemImage: "checkmark") }
                .buttonStyle(.primary)
                .disabled(o.kind == .strength && focus.contains { $0.isEmpty })
                .padding(.horizontal, 16).padding(.vertical, 10)
                .background(.ultraThinMaterial)
            }
        } }
    }

    private func dayPreview(_ i: Int, _ d: DraftDay) -> some View {
        Card {
            HStack {
                Text(d.weekday.map { Clock.weekdaysHe[$0] } ?? "").font(.system(size: 13)).foregroundStyle(Theme.lime)
                Spacer()
                Text(d.minutes.map { "כ-\($0) דק׳" } ?? "\(d.exercises.count) תרגילים · \(Training.estimateMinutes(d.exercises.map { ($0.sets, $0.rest_sec) })) דק׳")
                    .font(.system(size: 13)).foregroundStyle(Theme.fg2)
            }
            Text(d.name).font(.system(size: 18, weight: .bold))
            if o.kind == .strength { HStack(spacing: 6) {
                ForEach(PlanBuilder.Group.allCases) { g in
                    let on = focus[i].contains(g)
                    Button {
                        Haptics.tap()
                        if on { focus[i].removeAll { $0 == g } } else { focus[i].append(g) }
                    } label: {
                        Label(g.title, systemImage: g.icon).font(.system(size: 13, weight: .semibold))
                            .padding(.horizontal, 10).padding(.vertical, 6)
                            .foregroundStyle(on ? Theme.limeInk : Theme.fg2)
                            .background(on ? Theme.lime : Theme.s3, in: Capsule())
                    }
                    .buttonStyle(.plain)
                    .accessibilityAddTraits(on ? .isSelected : [])
                }
            } }
            if o.kind == .strength, i < focus.count, focus[i].isEmpty {
                Text("בחר לפחות קבוצת שריר אחת.").font(.system(size: 13)).foregroundStyle(Theme.danger)
            }
            VStack(alignment: .leading, spacing: 6) {
                ForEach(d.exercises) { e in
                    HStack {
                        Text(e.name).font(.system(size: 14))
                        Spacer()
                        Text(e.sets > 1 ? "\(e.sets) × \(e.reps)" : e.reps).font(.system(size: 14).monospacedDigit()).foregroundStyle(Theme.fg2)
                    }
                }
            }
        }
    }

    private func section<C: View>(_ title: String, @ViewBuilder _ c: () -> C) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            Text(title).font(.system(size: 17, weight: .bold))
            c()
        }
    }

    private func choice<L: View>(selected: Bool, _ action: @escaping () -> Void, @ViewBuilder label: () -> L) -> some View {
        Button { Haptics.tap(); action() } label: {
            label()
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(14)
                .background(selected ? Theme.lime.opacity(0.14) : Theme.s1, in: RoundedRectangle(cornerRadius: Theme.rControl, style: .continuous))
                .overlay(RoundedRectangle(cornerRadius: Theme.rControl, style: .continuous).stroke(selected ? Theme.lime : Theme.line, lineWidth: selected ? 2 : 1))
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(selected ? .isSelected : [])
    }
}
