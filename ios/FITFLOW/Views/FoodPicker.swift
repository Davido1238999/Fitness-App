import SwiftUI

/// Search a food (personal catalog, the built-in database, or packaged products online),
/// choose an amount and see its calories and macros before adding it.
struct FoodPickerSheet: View {
    @Environment(AppStore.self) private var app
    @Environment(\.dismiss) private var dismiss
    var title: String
    var onPick: (LoggedItem) -> Void

    @State private var query = ""
    @State private var online: [CatalogFood] = []
    @State private var searchingOnline = false
    @State private var onlineError: String?
    @State private var selected: CatalogFood?
    @State private var showManual = false

    var body: some View {
        NavigationStack {
            List {
                let local = app.searchFoods(query)
                if !local.isEmpty {
                    Section(query.isEmpty ? "המזונות שלך ומזונות נפוצים" : "תוצאות") {
                        ForEach(local, id: \.id) { f in row(f) }
                    }
                }
                Section {
                    Button {
                        Task { await searchOnline() }
                    } label: {
                        Label(searchingOnline ? "מחפש…" : "חיפוש מוצר ארוז או ברקוד באינטרנט", systemImage: "barcode.viewfinder")
                    }
                    .disabled(query.trimmingCharacters(in: .whitespaces).count < 2 || searchingOnline)
                    if let onlineError { Text(onlineError).foregroundStyle(Theme.danger).font(.system(size: 13)) }
                    ForEach(online, id: \.id) { f in row(f) }
                } footer: {
                    Text("נתוני מוצרים ארוזים מ-Open Food Facts (מאגר שיתופי). כדאי לאמת מול התווית.")
                }
                Section {
                    Button { showManual = true } label: { Label("הזנה ידנית מתווית", systemImage: "square.and.pencil") }
                }
            }
            .scrollContentBackground(.hidden)
            .background(Theme.bg)
            .searchable(text: $query, placement: .navigationBarDrawer(displayMode: .always), prompt: "חיפוש: אורז, שניצל, במבה…")
            .onSubmit(of: .search) { if app.searchFoods(query).isEmpty { Task { await searchOnline() } } }
            .navigationTitle(title)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("סגירה") { dismiss() } } }
            .sheet(item: $selected) { f in
                AmountSheet(food: f) { item in
                    if f.source == .openfoodfacts || f.source == .label { app.saveCatalogFood(f) }
                    onPick(item)
                    dismiss()
                }
            }
            .sheet(isPresented: $showManual) {
                ManualFoodSheet { food in
                    let saved = app.saveCatalogFood(food)
                    DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) { selected = saved }
                }
            }
        }
    }

    private func row(_ f: CatalogFood) -> some View {
        Button { selected = f } label: {
            HStack {
                VStack(alignment: .leading, spacing: 2) {
                    HStack(spacing: 6) { Text(f.name).foregroundStyle(Theme.fg); SourceBadge(source: f.source) }
                    Text((f.brand.map { "\($0) · " } ?? "") + "ל-100 ג׳: ח \(f.protein_100g.clean) · פ \(f.carbs_100g.clean) · ש \(f.fat_100g.clean)")
                        .font(.system(size: 12)).foregroundStyle(Theme.fg3)
                }
                Spacer()
                VStack(alignment: .trailing, spacing: 0) {
                    Text("\(Int(f.kcal_100g))").font(.system(size: 17, weight: .bold).monospacedDigit()).foregroundStyle(Theme.lime)
                    Text(f.unit_grams.map { "קק״ל/100ג׳ · יח׳ \(Int($0 * f.kcal_100g / 100))" } ?? "קק״ל/100ג׳").font(.system(size: 11)).foregroundStyle(Theme.fg3)
                }
            }
        }
    }

    private func searchOnline() async {
        searchingOnline = true; onlineError = nil
        do {
            online = try await OpenFoodFacts.search(query)
            if online.isEmpty { onlineError = "לא נמצאו מוצרים. אפשר להזין ידנית מהתווית." }
        } catch { onlineError = "החיפוש נכשל: \(error.localizedDescription)" }
        searchingOnline = false
    }
}

/// Choose an amount; calories update live.
struct AmountSheet: View {
    @Environment(\.dismiss) private var dismiss
    var food: CatalogFood
    var onAdd: (LoggedItem) -> Void
    @State private var qty = ""
    @State private var unit = "g"

    private var units: [(String, String)] {
        var u: [(String, String)] = [("g", "גרם")]
        if food.unit_grams != nil { u.insert(("unit", "יחידה"), at: 0) }
        u.append(("ml", "מ״ל"))
        return u
    }
    private var grams: Double? {
        guard let q = Double(qty.replacingOccurrences(of: ",", with: ".")), q > 0 else { return nil }
        if unit == "unit" { return food.unit_grams.map { $0 * q } }
        return q
    }

    var body: some View {
        NavigationStack {
            VStack(alignment: .leading, spacing: 18) {
                HStack { Text(food.name).font(.system(size: 22, weight: .bold)); SourceBadge(source: food.source) }
                if let ref = food.source_ref { Text("מקור: \(ref)").font(.system(size: 12)).foregroundStyle(Theme.fg3) }
                HStack(spacing: 8) {
                    TextField("כמות", text: $qty).keyboardType(.decimalPad)
                        .font(.system(size: 24, weight: .semibold).monospacedDigit())
                        .padding(.horizontal, 12).frame(height: 52)
                        .background(Theme.s2, in: RoundedRectangle(cornerRadius: Theme.rControl))
                    Picker("יחידה", selection: $unit) { ForEach(units, id: \.0) { Text($0.1).tag($0.0) } }.pickerStyle(.segmented).frame(width: 180)
                }
                HStack(spacing: 8) {
                    ForEach(presets, id: \.self) { p in Chip(text: p.clean, selected: qty == p.clean) { qty = p.clean } }
                }
                let m = grams.map { food.macros(grams: $0) } ?? Macros()
                Card {
                    HStack(alignment: .firstTextBaseline) {
                        Text("\(Int(m.calories))").font(.system(size: 44, weight: .bold).monospacedDigit()).foregroundStyle(Theme.lime)
                        Text("קק״ל").foregroundStyle(Theme.fg2)
                        Spacer()
                        if let g = grams { Text("\(g.clean) ג׳").foregroundStyle(Theme.fg2) }
                    }
                    MacroRow(macros: m)
                }
                Button("הוספה") {
                    guard let g = grams, let q = Double(qty.replacingOccurrences(of: ",", with: ".")) else { return }
                    onAdd(LoggedItem(name: food.name, quantity: q, unit: unit, grams: g.round1, macros: food.macros(grams: g), source: food.source))
                    dismiss()
                }
                .buttonStyle(.primary).disabled(grams == nil)
                Spacer()
            }
            .padding(20)
            .background(Theme.bg)
            .onAppear {
                unit = food.unit_grams != nil ? "unit" : "g"
                qty = food.unit_grams != nil ? "1" : "100"
            }
            .onChange(of: unit) { _, u in qty = u == "unit" ? "1" : "100" }
        }
        .presentationDetents([.large])
    }

    private var presets: [Double] { unit == "unit" ? [0.5, 1, 2, 3] : [30, 50, 100, 150, 200] }
}

/// A food typed in from a nutrition label (values per 100 g).
struct ManualFoodSheet: View {
    @Environment(\.dismiss) private var dismiss
    var onSave: (CatalogFood) -> Void
    @State private var name = ""
    @State private var brand = ""
    @State private var kcal: Double?
    @State private var p: Double?
    @State private var c: Double?
    @State private var f: Double?
    @State private var unitG: Double?

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: 14) {
                    Field(label: "שם המזון", text: $name)
                    Field(label: "מותג (לא חובה)", text: $brand)
                    Text("ערכים ל-100 גרם, כמו בתווית").font(.system(size: 13)).foregroundStyle(Theme.fg2).frame(maxWidth: .infinity, alignment: .leading)
                    HStack {
                        Field(label: "קלוריות", text: numberBinding({ kcal }, { kcal = $0 }), keyboard: .decimalPad)
                        Field(label: "חלבון", text: numberBinding({ p }, { p = $0 }), keyboard: .decimalPad)
                    }
                    HStack {
                        Field(label: "פחמימות", text: numberBinding({ c }, { c = $0 }), keyboard: .decimalPad)
                        Field(label: "שומן", text: numberBinding({ f }, { f = $0 }), keyboard: .decimalPad)
                    }
                    Field(label: "משקל יחידה בגרם (לא חובה)", text: numberBinding({ unitG }, { unitG = $0 }), keyboard: .decimalPad)
                    Button("שמירה") {
                        onSave(CatalogFood(id: newID(), user_id: "", name: name, brand: brand.isEmpty ? nil : brand, barcode: nil,
                                           kcal_100g: kcal ?? 0, protein_100g: p ?? 0, carbs_100g: c ?? 0, fat_100g: f ?? 0,
                                           unit_grams: unitG, source: .label, source_ref: nil))
                        dismiss()
                    }
                    .buttonStyle(.primary).disabled(name.isEmpty || kcal == nil)
                }
                .padding(20)
            }
            .background(Theme.bg)
            .navigationTitle("מזון מתווית")
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("ביטול") { dismiss() } } }
        }
    }
}
