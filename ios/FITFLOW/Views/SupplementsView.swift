import SwiftUI

/// One supplement today: a dot per dose, and a button for the next one.
struct SupplementRow: View {
    @Environment(AppStore.self) private var app
    var s: Supplement
    var onEdit: (() -> Void)? = nil

    var body: some View {
        let taken = app.dosesTaken(s)
        let total = max(1, s.times.count)
        let done = taken >= total
        HStack(spacing: 12) {
            Image(systemName: done ? "checkmark" : s.icon)
                .font(.system(size: 16, weight: .semibold))
                .foregroundStyle(.white)
                .frame(width: 42, height: 42)
                .background(done ? AnyShapeStyle(Theme.good) : AnyShapeStyle(LinearGradient(colors: [Theme.lime, Theme.accentDeep], startPoint: .top, endPoint: .bottom)), in: Circle())
                .contentTransition(.symbolEffect(.replace))
            VStack(alignment: .leading, spacing: 3) {
                Text(s.name).font(.system(size: 16, weight: .semibold))
                HStack(spacing: 6) {
                    Text(s.dose).foregroundStyle(Theme.fg2)
                    ForEach(Array(s.times.sorted().enumerated()), id: \.offset) { i, t in
                        Text(t).font(.system(size: 11, weight: .semibold).monospacedDigit())
                            .padding(.horizontal, 6).padding(.vertical, 2)
                            .foregroundStyle(i < taken ? Theme.good : Theme.fg3)
                            .background((i < taken ? Theme.good : Color.white).opacity(0.1), in: Capsule())
                    }
                }
                .font(.system(size: 13))
            }
            Spacer(minLength: 0)
            if done {
                Button { app.untakeSupplement(s) } label: { Text("נלקח") }.buttonStyle(ChipButtonStyle())
                    .accessibilityHint("לחיצה מבטלת את הסימון")
            } else {
                Button { app.takeSupplement(s) } label: { Label(total > 1 ? "\(taken + 1)/\(total)" : "לקחתי", systemImage: "checkmark") }
                    .buttonStyle(ChipButtonStyle(filled: true))
            }
        }
        .contentShape(Rectangle())
        .onTapGesture { onEdit?() }
    }
}

struct SupplementsView: View {
    @Environment(AppStore.self) private var app
    @State private var editing: Supplement?
    @State private var adding = false

    var body: some View {
        let list = app.supplements
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                if list.isEmpty {
                    Card {
                        EmptyState(icon: "pills.fill", title: "עוד אין תוספים",
                                   text: "מוסיפים קריאטין, אבקת חלבון או כל תוסף אחר, בוחרים שעה, והאפליקציה מזכירה לקחת.")
                        Button { adding = true } label: { Label("הוספת תוסף", systemImage: "plus") }.buttonStyle(.primary)
                    }
                } else {
                    let done = list.filter { app.suppDone($0) }.count
                    HStack(spacing: 10) {
                        StatTile(title: "נלקחו היום", value: "\(done)/\(list.count)", icon: "checkmark.circle.fill", tint: Theme.good)
                        StatTile(title: "רצף הכי ארוך", value: "\(list.map { app.suppStreak($0) }.max() ?? 0)", unit: "ימים", icon: "flame.fill", tint: Theme.lime)
                    }
                    Card {
                        SectionTitle("היום")
                        ForEach(list) { s in
                            SupplementRow(s: s) { editing = s }
                            if s.id != list.last?.id { Divider().overlay(Theme.line) }
                        }
                    }
                    Card {
                        SectionTitle("7 ימים")
                        let days = (0..<7).map { Clock.addDays(Clock.today(), -6 + $0) }
                        Grid(horizontalSpacing: 6, verticalSpacing: 6) {
                            ForEach(list) { s in
                                GridRow {
                                    Text(s.name).font(.system(size: 13)).foregroundStyle(Theme.fg2).lineLimit(1).frame(width: 92, alignment: .leading)
                                    ForEach(days, id: \.self) { d in
                                        let n = app.dosesTaken(s, on: d), t = max(1, s.times.count)
                                        Circle().fill(n >= t ? Theme.good : n > 0 ? Theme.lime.opacity(0.6) : Color.white.opacity(0.08))
                                            .overlay { if n >= t { Image(systemName: "checkmark").font(.system(size: 9, weight: .heavy)).foregroundStyle(.white) } }
                                            .frame(width: 24, height: 24)
                                    }
                                }
                            }
                            GridRow {
                                Color.clear.frame(width: 92, height: 1)
                                ForEach(days, id: \.self) { d in Text(Clock.weekdaysShort[Clock.weekday(d)]).font(.system(size: 10)).foregroundStyle(Theme.fg3) }
                            }
                        }
                    }
                    Text("לחיצה על תוסף פותחת עריכה: שעות, מינון ותזכורת.").font(.system(size: 13)).foregroundStyle(Theme.fg3)
                }
            }
            .padding(16)
        }
        .background(ScreenBackground())
        .navigationTitle("תוספי תזונה")
        .toolbar { ToolbarItem(placement: .primaryAction) { Button { adding = true } label: { ToolbarLabel("תוסף", icon: "plus") } } }
        .sheet(isPresented: $adding) { SupplementPresets { p in adding = false; DispatchQueue.main.asyncAfter(deadline: .now() + 0.4) { editing = p } } }
        .sheet(item: $editing) { SupplementEditor(supplement: $0) }
    }
}

/// Step 1 of adding: pick a common supplement or start blank.
struct SupplementPresets: View {
    @Environment(AppStore.self) private var app
    @Environment(\.dismiss) private var dismiss
    var onPick: (Supplement) -> Void
    var body: some View {
        NavigationStack {
            ScrollView {
                LazyVGrid(columns: [GridItem(.flexible(), spacing: 10), GridItem(.flexible(), spacing: 10)], spacing: 10) {
                    ForEach(SupplementStore.presets.filter { p in !app.supplements.contains { $0.name == p.name } }, id: \.name) { p in
                        Button { var n = p; n.id = newID(); onPick(n) } label: { tile(p.icon, p.name, p.dose) }.buttonStyle(.plain)
                    }
                    Button { onPick(Supplement(name: "", dose: "", icon: "pills.fill", times: ["09:00"])) } label: {
                        tile("plus", "תוסף אחר", "שם ומינון משלך")
                    }
                    .buttonStyle(.plain)
                }
                .padding(16)
            }
            .background(ScreenBackground())
            .navigationTitle("איזה תוסף?").navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("ביטול") { dismiss() } } }
        }
    }
    private func tile(_ icon: String, _ name: String, _ dose: String) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            Image(systemName: icon).font(.system(size: 18, weight: .semibold)).foregroundStyle(.white)
                .frame(width: 40, height: 40).background(LinearGradient(colors: [Theme.lime, Theme.accentDeep], startPoint: .top, endPoint: .bottom), in: Circle())
            Text(name).font(.system(size: 15, weight: .semibold)).lineLimit(1).minimumScaleFactor(0.8)
            Text(dose).font(.system(size: 12)).foregroundStyle(Theme.fg2)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(14)
        .background(LinearGradient(colors: [Theme.s2, Theme.s1], startPoint: .top, endPoint: .bottom), in: RoundedRectangle(cornerRadius: 18, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 18, style: .continuous).stroke(.white.opacity(0.06)))
    }
}

/// Step 2: name, dose, times (one per dose), reminder, food log.
struct SupplementEditor: View {
    @Environment(AppStore.self) private var app
    @Environment(\.dismiss) private var dismiss
    @State var supplement: Supplement
    @State private var times: [Date] = []
    @State private var askPermission = false

    private var isNew: Bool { !app.supplements.contains { $0.id == supplement.id } }

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    TextField("שם התוסף", text: $supplement.name)
                    TextField("מינון (למשל 5 ג׳)", text: $supplement.dose)
                }
                Section {
                    ForEach(times.indices, id: \.self) { i in
                        HStack {
                            DatePicker(times.count > 1 ? "מנה \(i + 1)" : "שעה", selection: $times[i], displayedComponents: .hourAndMinute)
                            if times.count > 1 {
                                Button { times.remove(at: i) } label: { Image(systemName: "minus.circle.fill").foregroundStyle(Theme.danger) }
                                    .buttonStyle(.plain).accessibilityLabel("הסרת מנה")
                            }
                        }
                    }
                    if times.count < 4 {
                        Button { times.append(Clock.at(Clock.today(), "20:00")) } label: { Label("מנה נוספת ביום", systemImage: "plus") }
                    }
                } header: { Text("מתי לוקחים") }
                Section {
                    Toggle("תזכורת בשעה הזאת", isOn: $supplement.remind)
                    if supplement.macros != nil {
                        Toggle("להוסיף ליומן התזונה", isOn: Binding(get: { supplement.macros != nil }, set: { if !$0 { supplement.macros = nil } }))
                    }
                } footer: {
                    Text(supplement.macros.map { "כל מנה מוסיפה \(Int($0.calories)) קלוריות ו-\(Int($0.protein_g)) ג׳ חלבון ליומן." }
                         ?? "בתזכורת אפשר ללחוץ \"לקחתי\" ישר מההתראה.")
                }
                if !isNew {
                    Section {
                        Button("מחיקת התוסף", role: .destructive) {
                            app.supplements.removeAll { $0.id == supplement.id }
                            dismiss()
                        }
                    }
                }
            }
            .scrollContentBackground(.hidden)
            .background(ScreenBackground())
            .navigationTitle(isNew ? "תוסף חדש" : supplement.name).navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("ביטול") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("שמירה") { save() }.disabled(supplement.name.trimmingCharacters(in: .whitespaces).isEmpty || times.isEmpty)
                }
            }
            .onAppear { times = supplement.times.map { Clock.at(Clock.today(), $0) } }
        }
    }

    private func save() {
        supplement.name = supplement.name.trimmingCharacters(in: .whitespaces)
        supplement.times = Array(Set(times.map { Clock.hhmm(from: $0) })).sorted()
        var list = app.supplements
        if let i = list.firstIndex(where: { $0.id == supplement.id }) { list[i] = supplement } else { list.append(supplement) }
        app.supplements = list
        if supplement.remind { Task { _ = await Notifications.requestPermission(); await Notifications.reschedule(app.data) } }
        Haptics.success()
        dismiss()
    }
}

/// Home card: today's supplements with a tap to mark them.
struct HomeSupplementsCard: View {
    @Environment(AppStore.self) private var app
    var body: some View {
        let list = app.supplements
        if !list.isEmpty {
            Card {
                NavigationLink { SupplementsView() } label: {
                    MoreHeader(icon: "pills.fill", title: "תוספים", color: Theme.lime,
                               trailing: "\(list.filter { app.suppDone($0) }.count)/\(list.count)")
                }
                .buttonStyle(.plain)
                ForEach(list) { s in SupplementRow(s: s) }
            }
        }
    }
}
