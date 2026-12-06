import SwiftUI
import UIKit
import PhotosUI
import UniformTypeIdentifiers

struct NutritionView: View {
    @Environment(AppStore.self) private var app
    @State private var showImport = false
    @State private var editMeal: Meal?
    @State private var showExtra = false
    @State private var newPlanName = ""
    @State private var askNewPlan = false

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    NutritionSummary(date: Clock.today())
                    TodayLog()
                    Button { showExtra = true } label: { Label("הוספת מזון ליומן", systemImage: "plus.circle.fill") }.buttonStyle(.primary)
                    planSection
                }
                .padding(16)
            }
            .background(ScreenBackground())
            .navigationTitle("תזונה")
            .toolbar {
                ToolbarItem(placement: .primaryAction) {
                    Menu {
                        Button { showImport = true } label: { Label("ייבוא תפריט (טקסט, PDF, תמונה)", systemImage: "doc.text.viewfinder") }
                        Button { askNewPlan = true } label: { Label("תפריט ריק חדש", systemImage: "plus") }
                    } label: { ToolbarLabel("תפריט", icon: "plus") }
                }
            }
            .sheet(isPresented: $showImport) { if Subscriptions.shared.isPro { ImportMenuSheet() } else { PaywallView(highlight: .smartImport) } }
            .sheet(item: $editMeal) { m in MealEditorSheet(meal: m) }
            .sheet(isPresented: $showExtra) { FoodPickerSheet(title: "מה אכלת?") { app.logExtraFood($0) } }
            .alert("תפריט חדש", isPresented: $askNewPlan) {
                TextField("שם", text: $newPlanName)
                Button("יצירה") { app.createNutritionPlan(name: newPlanName.isEmpty ? "התפריט שלי" : newPlanName, drafts: [], source: "manual", sourceText: nil); newPlanName = "" }
                Button("ביטול", role: .cancel) {}
            }
        }
    }

    @ViewBuilder private var planSection: some View {
        let plans = app.data.nutrition_plans.sorted { $0.created_at > $1.created_at }
        if let plan = app.data.activeNutritionPlan {
            let meals = app.data.meals.filter { $0.plan_id == plan.id }.sorted { $0.time < $1.time }
            SectionTitle(plan.name, trailing: AnyView(Menu {
                ForEach(plans) { p in Button(p.name + (p.is_active ? " ✓" : "")) { app.setActiveNutritionPlan(p.id) } }
                Divider()
                Button("מחיקת התפריט", role: .destructive) { app.deleteNutritionPlan(plan.id) }
            } label: { Image(systemName: "ellipsis.circle") }))
            let total = meals.flatMap { app.data.foods(of: $0.id) }.totalMacros
            Text("סה״כ בתפריט ליום מלא").font(.system(size: 13)).foregroundStyle(Theme.fg2)
            MacroRow(macros: total)
            ForEach(meals) { meal in
                Button { editMeal = meal } label: { MealCard(meal: meal) }.buttonStyle(.plain)
            }
            Button {
                let m = Meal(id: newID(), user_id: app.userId, plan_id: plan.id, name: "ארוחה חדשה", time: "12:00", days: [], sort: meals.count, notes: nil)
                app.upsert(\.meals, .meals, m)
                editMeal = m
            } label: { Label("הוספת ארוחה", systemImage: "plus") }.buttonStyle(.secondary)
        } else {
            Card {
                EmptyState(icon: "fork.knife", title: "אין תפריט פעיל", text: "ייבא את התפריט מהדיאטנית (טקסט, PDF או צילום), או בנה תפריט בעצמך.")
                Button("ייבוא תפריט") { showImport = true }.buttonStyle(.primary)
                if !plans.isEmpty {
                    ForEach(plans) { p in Button("הפעלת \(p.name)") { app.setActiveNutritionPlan(p.id) }.buttonStyle(.secondary) }
                }
            }
        }
    }
}

struct MealCard: View {
    @Environment(AppStore.self) private var app
    var meal: Meal
    var body: some View {
        let foods = app.data.foods(of: meal.id)
        Card {
            HStack {
                Text(meal.time).font(.system(size: 15, weight: .bold).monospacedDigit()).foregroundStyle(Theme.lime)
                Text(meal.name).font(.system(size: 16, weight: .semibold))
                Spacer()
                Text("\(Int(foods.totalMacros.calories)) קלוריות").font(.system(size: 14).monospacedDigit()).foregroundStyle(Theme.fg2)
            }
            if !meal.days.isEmpty {
                Text("רק בימים: " + meal.days.sorted().map { Clock.weekdaysShort[$0] }.joined(separator: " ")).font(.system(size: 12)).foregroundStyle(Theme.fg3)
            }
            ForEach(foods) { f in
                HStack {
                    Text(f.name)
                    SourceBadge(source: f.source)
                    Spacer()
                    Text("\(f.quantity.clean) \(Labels.unit(f.unit))").foregroundStyle(Theme.fg2)
                    Text("\(Int(f.calories))").monospacedDigit().foregroundStyle(Theme.fg3).frame(width: 44, alignment: .trailing)
                }
                .font(.system(size: 14))
            }
        }
    }
}

/// What was eaten today (separate from the plan).
struct TodayLog: View {
    @Environment(AppStore.self) private var app
    var body: some View {
        let logs = app.data.nutrition_logs.filter { $0.date == Clock.today() && $0.status == "eaten" }.sorted { $0.logged_at < $1.logged_at }
        if !logs.isEmpty {
            Card {
                SectionTitle("נאכל היום")
                ForEach(logs) { log in
                    let title = log.meal_id.flatMap { id in app.data.meals.first { $0.id == id }?.name } ?? log.items.first?.name ?? "נוסף ידנית"
                    VStack(alignment: .leading, spacing: 4) {
                        HStack {
                            Text(title).font(.system(size: 15, weight: .semibold))
                            Spacer()
                            Text("\(Int(log.items.totalMacros.calories)) קלוריות").monospacedDigit().foregroundStyle(Theme.fg2)
                            Button {
                                app.remove(\.nutrition_logs, .nutrition_logs, ids: [log.id])
                                app.show(.info, "\(title) הוסר מהיומן", actionLabel: "ביטול") { app.upsert(\.nutrition_logs, .nutrition_logs, log) }
                            } label: {
                                Image(systemName: "xmark").font(.system(size: 13, weight: .semibold)).foregroundStyle(Theme.fg3)
                                    .frame(width: 32, height: 32).background(Theme.s3, in: Circle())
                            }
                            .accessibilityLabel("הסרת \(title) מהיומן")
                        }
                        if log.meal_id != nil || log.items.count > 1 {
                            Text(log.items.map(\.name).joined(separator: ", ")).font(.system(size: 13)).foregroundStyle(Theme.fg3)
                        }
                    }
                }
            }
        }
    }
}

/// Edit a planned meal. This changes the plan itself, so it is a deliberate screen with a save button.
struct MealEditorSheet: View {
    @Environment(AppStore.self) private var app
    @Environment(\.dismiss) private var dismiss
    @State var meal: Meal
    @State private var foods: [FoodItem] = []
    @State private var removed: [ID] = []
    @State private var time = Date()
    @State private var showPicker = false
    @State private var confirmDelete = false

    var body: some View {
        NavigationStack {
            List {
                Section {
                    TextField("שם הארוחה", text: $meal.name)
                    DatePicker("שעה", selection: $time, displayedComponents: .hourAndMinute)
                    VStack(alignment: .leading) {
                        Text("ימים (ריק = כל יום)").font(.system(size: 13)).foregroundStyle(Theme.fg2)
                        HStack {
                            ForEach(0..<7, id: \.self) { d in
                                Chip(text: Clock.weekdaysShort[d], selected: meal.days.contains(d)) {
                                    if let i = meal.days.firstIndex(of: d) { meal.days.remove(at: i) } else { meal.days.append(d) }
                                }
                            }
                        }
                    }
                }
                Section {
                    ForEach($foods) { $f in
                        VStack(alignment: .leading, spacing: 6) {
                            HStack { TextField("מזון", text: $f.name).font(.system(size: 15, weight: .medium)); SourceBadge(source: f.source) }
                            HStack {
                                TextField("כמות", text: numberBinding({ f.quantity }, { f.quantity = $0 ?? 0 })).keyboardType(.decimalPad).frame(width: 60)
                                Text(Labels.unit(f.unit)).foregroundStyle(Theme.fg2)
                                Spacer()
                                TextField("קלוריות", text: numberBinding({ f.calories }, { f.calories = $0 ?? 0; f.source = .user })).keyboardType(.decimalPad).frame(width: 60)
                                Text("קלוריות").foregroundStyle(Theme.fg3)
                            }
                            .font(.system(size: 14))
                        }
                    }
                    .onDelete { idx in removed += idx.map { foods[$0].id }; foods.remove(atOffsets: idx) }
                    Button { showPicker = true } label: { Label("הוספת מזון מהמאגר", systemImage: "magnifyingglass") }
                } header: { Text("מזונות") } footer: { MacroRow(macros: foods.totalMacros).padding(.top, 6) }
                Section { Button("מחיקת הארוחה מהתפריט", role: .destructive) { confirmDelete = true } }
            }
            .scrollContentBackground(.hidden)
            .background(ScreenBackground())
            .navigationTitle("עריכת ארוחה")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("ביטול") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) { Button("שמירה") { save() } }
            }
            .onAppear {
                foods = app.data.foods(of: meal.id)
                time = Clock.at(Clock.today(), meal.time)
            }
            .sheet(isPresented: $showPicker) {
                FoodPickerSheet(title: "הוספה לתפריט") { it in
                    foods.append(FoodItem(id: newID(), user_id: app.userId, meal_id: meal.id, name: it.name, quantity: it.quantity, unit: it.unit, grams: it.grams,
                                          calories: it.calories, protein_g: it.protein_g, carbs_g: it.carbs_g, fat_g: it.fat_g, source: it.source, sort: foods.count))
                }
            }
            .confirmationDialog("למחוק את הארוחה?", isPresented: $confirmDelete) {
                Button("מחיקה", role: .destructive) { app.deleteMeal(meal.id); dismiss() }
            }
        }
    }

    private func save() {
        meal.time = Clock.hhmm(from: time)
        app.upsert(\.meals, .meals, meal)
        for i in foods.indices { foods[i].sort = i }
        app.upsert(\.food_items, .food_items, foods)
        app.remove(\.food_items, .food_items, ids: removed)
        dismiss()
    }
}

// MARK: - Import

struct ImportMenuSheet: View {
    @Environment(AppStore.self) private var app
    @Environment(\.dismiss) private var dismiss
    @State private var text = ""
    @State private var file: Importer.File?
    @State private var fileName: String?
    @State private var photo: PhotosPickerItem?
    @State private var showFiles = false
    @State private var busy = false
    @State private var error: String?
    @State private var drafts: [DraftMeal]?
    @State private var notes: [String] = []
    @State private var name = "התפריט שלי"

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    if let drafts {
                        Text("בדוק כל שורה לפני השמירה. ערכים שסומנו ״משוער״ הם ממוצעים, ו״חסר״ לא הופיעו במקור.")
                            .font(.system(size: 14)).foregroundStyle(Theme.fg2)
                        Field(label: "שם התפריט", text: $name)
                        ForEach(notes, id: \.self) { Text($0).font(.system(size: 13)).foregroundStyle(Theme.carbs) }
                        ForEach(drafts) { m in
                            Card {
                                HStack { Text(m.time).bold().foregroundStyle(Theme.lime); Text(m.name).bold(); Spacer(); Text("\(Int(m.items.map(\.macros).reduce(Macros(), +).calories)) קלוריות").foregroundStyle(Theme.fg2) }
                                ForEach(m.items) { f in
                                    HStack { Text(f.name); SourceBadge(source: f.source); Spacer(); Text("\(f.quantity.clean) \(Labels.unit(f.unit))").foregroundStyle(Theme.fg2); Text("\(Int(f.macros.calories))").foregroundStyle(Theme.fg3) }
                                        .font(.system(size: 14))
                                }
                            }
                        }
                        Button("שמירה כתפריט פעיל") {
                            app.createNutritionPlan(name: name, drafts: drafts, source: file == nil ? "text" : (file?.mediaType == "application/pdf" ? "pdf" : "image"),
                                                    sourceText: text.isEmpty ? nil : text)
                            app.show(.success, "התפריט נשמר")
                            dismiss()
                        }
                        .buttonStyle(.primary)
                        Button("התחלה מחדש") { self.drafts = nil }.buttonStyle(.secondary)
                    } else {
                        Text("הדבק את התפריט, או בחר קובץ PDF או צילום. הקריאה נעשית דרך האתר שלך.").foregroundStyle(Theme.fg2)
                        TextEditor(text: $text)
                            .frame(minHeight: 200)
                            .scrollContentBackground(.hidden)
                            .padding(8)
                            .background(Theme.s2, in: RoundedRectangle(cornerRadius: Theme.rControl))
                        HStack {
                            PhotosPicker(selection: $photo, matching: .images) { Label("צילום", systemImage: "photo") }.buttonStyle(.secondary)
                            Button { showFiles = true } label: { Label("PDF", systemImage: "doc") }.buttonStyle(.secondary)
                            if let fileName { Text(fileName).font(.system(size: 13)).foregroundStyle(Theme.fg2).lineLimit(1) }
                        }
                        if let error { Text(error).foregroundStyle(Theme.danger).font(.system(size: 14)) }
                        Button(busy ? "קורא את התפריט…" : "קריאת התפריט") { run() }
                            .buttonStyle(.primary).disabled(busy || (text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty && file == nil))
                    }
                }
                .padding(16)
            }
            .background(ScreenBackground())
            .navigationTitle("ייבוא תפריט")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("סגירה") { dismiss() } } }
            .onChange(of: photo) { _, item in loadPhoto(item) }
            .fileImporter(isPresented: $showFiles, allowedContentTypes: [.pdf]) { result in
                if case .success(let url) = result { loadFile(url) }
            }
        }
    }

    private func run() {
        busy = true; error = nil
        Task {
            do {
                let r = try await Importer.importMenu(text: text, file: file)
                if r.meals.isEmpty { error = "לא נמצאו ארוחות. נסה להדביק טקסט ברור יותר." } else { drafts = r.meals; notes = r.notes }
            } catch { self.error = error.localizedDescription }
            busy = false
        }
    }

    private func loadPhoto(_ item: PhotosPickerItem?) {
        guard let item else { return }
        Task {
            if let data = try? await item.loadTransferable(type: Data.self), let img = UIImage(data: data), let jpg = img.jpegData(compressionQuality: 0.8) {
                file = Importer.File(data: jpg, mediaType: "image/jpeg"); fileName = "צילום נבחר"
            }
        }
    }

    private func loadFile(_ url: URL) {
        let ok = url.startAccessingSecurityScopedResource()
        defer { if ok { url.stopAccessingSecurityScopedResource() } }
        if let data = try? Data(contentsOf: url) { file = Importer.File(data: data, mediaType: "application/pdf"); fileName = url.lastPathComponent }
    }
}
