import SwiftUI
import VisionKit

/// Search a food by name, barcode or food code: the personal catalog, the built-in database
/// (national nutrition database + USDA) and, automatically, packaged products online.
struct FoodPickerSheet: View {
    @Environment(AppStore.self) private var app
    @Environment(\.dismiss) private var dismiss
    var title: String
    var onPick: (LoggedItem) -> Void
    /// "scan" or "photo": opens the barcode scanner or meal photo at once (from a widget).
    var startWith: String? = nil
    @State private var started = false

    @State private var query = ""
    @State private var online: [CatalogFood] = []
    @State private var searchingOnline = false
    @State private var onlineError: String?
    @State private var onlineQuery = ""
    @State private var selected: CatalogFood?
    @State private var showManual = false
    @State private var showScanner = false
    @State private var paywall: ProFeature?
    @State private var showMealPhoto = false
    private var isPro: Bool { Subscriptions.shared.isPro }

    var body: some View {
        NavigationStack {
            List {
                let local = app.searchFoods(query)
                let trimmed = query.trimmingCharacters(in: .whitespaces)
                if trimmed.isEmpty {
                    Section {
                        Button { if isPro { showMealPhoto = true } else { paywall = .mealPhoto } } label: {
                            HStack(spacing: 14) {
                                Image(systemName: "camera.macro")
                                    .font(.system(size: 20, weight: .semibold)).foregroundStyle(Theme.limeInk)
                                    .frame(width: 44, height: 44)
                                    .background(Theme.lime, in: RoundedRectangle(cornerRadius: 13, style: .continuous))
                                VStack(alignment: .leading, spacing: 2) {
                                    HStack(spacing: 6) {
                                        Text("צילום ארוחה").font(.system(size: 16, weight: .semibold)).foregroundStyle(Theme.fg)
                                        if !isPro { Text("PRO").font(.system(size: 10, weight: .heavy)).foregroundStyle(Theme.limeInk)
                                            .padding(.horizontal, 5).padding(.vertical, 2).background(Theme.lime, in: Capsule()) }
                                    }
                                    Text("מצלמים את הצלחת ומקבלים קלוריות לכל פריט").font(.system(size: 13)).foregroundStyle(Theme.fg2)
                                }
                            }
                        }
                    }
                }
                if !local.isEmpty {
                    Section(trimmed.isEmpty ? "המזונות שלך" : "תוצאות (\(local.count))") {
                        ForEach(local, id: \.id) { f in row(f) }
                    }
                } else if trimmed.isEmpty {
                    Section {
                        Text("חפשו מתוך \(FoodDatabase.shared.count.formatted()) מזונות ומוצרים לפי שם, ברקוד או קוד מזון, או סרקו ברקוד של מוצר.")
                            .font(.system(size: 14)).foregroundStyle(Theme.fg2)
                    }
                }
                if trimmed.count >= 2 && !isPro {
                    Section {
                        Button { paywall = .products } label: {
                            HStack(spacing: 12) {
                                ProBadge(size: 30)
                                VStack(alignment: .leading, spacing: 2) {
                                    Text("לחפש \"\(trimmed)\" בכל המוצרים מהסופר").foregroundStyle(Theme.fg)
                                    Text("חיפוש מוצרים ארוזים וברקודים ב-FITFLOW Pro").font(.system(size: 12)).foregroundStyle(Theme.fg2)
                                }
                            }
                        }
                    }
                }
                if trimmed.count >= 2 && isPro {
                    Section {
                        if searchingOnline {
                            HStack(spacing: 8) { ProgressView(); Text("מחפש מוצרים ארוזים…").foregroundStyle(Theme.fg2) }
                        }
                        if let onlineError { Text(onlineError).foregroundStyle(Theme.fg3).font(.system(size: 13)) }
                        ForEach(online, id: \.id) { f in row(f) }
                        if !searchingOnline && onlineQuery != trimmed {
                            Button { Task { await searchOnline(trimmed) } } label: {
                                Label("חיפוש מוצר ארוז באינטרנט", systemImage: "magnifyingglass")
                            }
                        }
                    } header: {
                        Text("מוצרים ארוזים")
                    } footer: {
                        Text("נתוני מוצרים ארוזים מ-Open Food Facts (מאגר שיתופי). כדאי לאמת מול התווית.")
                    }
                }
                Section {
                    Button { if isPro { showScanner = true } else { paywall = .barcode } } label: { Label("סריקת ברקוד", systemImage: "barcode.viewfinder") }
                    Button { showManual = true } label: { Label("הזנה ידנית מתווית", systemImage: "square.and.pencil") }
                } footer: {
                    Text("מזונות כלליים: מאגר התזונה הלאומי של משרד הבריאות ו-USDA. ערכים ל-100 גרם.")
                }
            }
            .scrollContentBackground(.hidden)
            .background(ScreenBackground())
            .searchable(text: $query, placement: .navigationBarDrawer(displayMode: .always), prompt: "שם, ברקוד או מק״ט: אורז, במבה, 7290000066318")
            .onSubmit(of: .search) { if isPro { Task { await searchOnline(query.trimmingCharacters(in: .whitespaces)) } } }
            .task(id: query) {
                // Packaged products are looked up on their own once typing pauses.
                let q = query.trimmingCharacters(in: .whitespaces)
                online = []; onlineError = nil; onlineQuery = ""; searchingOnline = false
                guard isPro, OpenFoodFacts.isBarcode(q) || q.count >= 3 else { return }
                try? await Task.sleep(for: .milliseconds(OpenFoodFacts.isBarcode(q) ? 50 : 700))
                guard !Task.isCancelled else { return }
                await searchOnline(q)
            }
            .navigationTitle(title)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("סגירה") { dismiss() } }
                ToolbarItem(placement: .primaryAction) {
                    Button { if isPro { showScanner = true } else { paywall = .barcode } } label: { Image(systemName: "barcode.viewfinder") }.accessibilityLabel("סריקת ברקוד")
                }
            }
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
            .sheet(item: $paywall) { f in PaywallView(highlight: f) }
            .sheet(isPresented: $showMealPhoto) {
                MealPhotoSheet { items in
                    items.forEach(onPick)
                    DispatchQueue.main.asyncAfter(deadline: .now() + 0.35) { dismiss() }
                }
            }
            .sheet(isPresented: $showScanner) {
                BarcodeScannerSheet { code in query = code }
            }
            .task {
                guard !started, let startWith else { return }
                started = true
                try? await Task.sleep(for: .milliseconds(350))
                if startWith == "scan" { if isPro { showScanner = true } else { paywall = .barcode } }
                if startWith == "photo" { if isPro { showMealPhoto = true } else { paywall = .mealPhoto } }
            }
        }
    }

    private func row(_ f: CatalogFood) -> some View {
        Button { selected = f } label: {
            HStack {
                VStack(alignment: .leading, spacing: 2) {
                    HStack(spacing: 6) { Text(f.name).foregroundStyle(Theme.fg).multilineTextAlignment(.leading); SourceBadge(source: f.source) }
                    Text((f.brand.map { "\($0) · " } ?? "") + "ל-100 ג׳: ח \(f.protein_100g.clean) · פ \(f.carbs_100g.clean) · ש \(f.fat_100g.clean)")
                        .font(.system(size: 12)).foregroundStyle(Theme.fg3)
                }
                Spacer()
                VStack(alignment: .trailing, spacing: 0) {
                    Text("\(Int(f.kcal_100g))").font(.system(size: 17, weight: .bold).monospacedDigit()).foregroundStyle(Theme.lime)
                    Text(f.unit_grams.map { "קלוריות ל-100 ג׳ · \(Int($0 * f.kcal_100g / 100)) ליחידה" } ?? "קלוריות ל-100 ג׳").font(.system(size: 11)).foregroundStyle(Theme.fg3)
                }
            }
        }
    }

    private func searchOnline(_ q: String) async {
        guard q.count >= 2, !searchingOnline || onlineQuery != q else { return }
        searchingOnline = true; onlineError = nil; onlineQuery = q
        defer { if onlineQuery == q { searchingOnline = false } }
        do {
            let found = try await OpenFoodFacts.search(q)
            guard onlineQuery == q else { return }
            let known = Set(app.searchFoods(q).compactMap(\.barcode))
            online = found.filter { $0.barcode.map { !known.contains($0) } ?? true }
            if found.isEmpty { onlineError = OpenFoodFacts.isBarcode(q) ? "הברקוד לא נמצא במאגר. אפשר להזין ידנית מהתווית." : "לא נמצאו מוצרים ארוזים." }
        } catch is CancellationError {
        } catch let e as URLError where e.code == .cancelled {
        } catch {
            if onlineQuery == q { onlineError = "אין חיבור לחיפוש המוצרים כרגע." }
        }
    }
}

/// Live camera barcode scanning (EAN/UPC on product packs). Returns the first code read.
struct BarcodeScannerSheet: View {
    @Environment(\.dismiss) private var dismiss
    var onCode: (String) -> Void
    @State private var manual = ""

    var body: some View {
        NavigationStack {
            Group {
                if DataScannerViewController.isSupported && DataScannerViewController.isAvailable {
                    BarcodeScannerView { code in onCode(code); dismiss() }
                        .ignoresSafeArea(edges: .bottom)
                        .overlay(alignment: .bottom) {
                            Text("כוונו את המצלמה לברקוד שעל האריזה")
                                .font(.system(size: 14, weight: .medium)).padding(.horizontal, 14).padding(.vertical, 8)
                                .background(.ultraThinMaterial, in: Capsule()).padding(.bottom, 30)
                        }
                } else {
                    VStack(spacing: 14) {
                        Image(systemName: "barcode.viewfinder").font(.system(size: 44)).foregroundStyle(Theme.fg3)
                        Text("סריקה במצלמה לא זמינה במכשיר הזה (או שאין הרשאת מצלמה). אפשר להקליד את המספר שמתחת לברקוד:")
                            .multilineTextAlignment(.center).foregroundStyle(Theme.fg2)
                        Field(label: "מספר ברקוד", text: $manual, keyboard: .numberPad)
                        Button("חיפוש") { onCode(manual.filter(\.isNumber)); dismiss() }
                            .buttonStyle(.primary).disabled(manual.filter(\.isNumber).count < 8)
                        Spacer()
                    }
                    .padding(20)
                }
            }
            .background(ScreenBackground())
            .navigationTitle("סריקת ברקוד")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("סגירה") { dismiss() } } }
        }
    }
}

private struct BarcodeScannerView: UIViewControllerRepresentable {
    var onCode: (String) -> Void

    func makeUIViewController(context: Context) -> DataScannerViewController {
        let vc = DataScannerViewController(recognizedDataTypes: [.barcode(symbologies: [.ean13, .ean8, .upce, .code128])],
                                           qualityLevel: .balanced, isHighlightingEnabled: true)
        vc.delegate = context.coordinator
        try? vc.startScanning()
        return vc
    }

    func updateUIViewController(_ vc: DataScannerViewController, context: Context) {}

    static func dismantleUIViewController(_ vc: DataScannerViewController, coordinator: Coordinator) { vc.stopScanning() }

    func makeCoordinator() -> Coordinator { Coordinator(onCode: onCode) }

    final class Coordinator: NSObject, DataScannerViewControllerDelegate {
        let onCode: (String) -> Void
        var done = false
        init(onCode: @escaping (String) -> Void) { self.onCode = onCode }

        func dataScanner(_ scanner: DataScannerViewController, didAdd items: [RecognizedItem], allItems: [RecognizedItem]) {
            guard !done else { return }
            for case let .barcode(b) in items {
                if let code = b.payloadStringValue?.filter(\.isNumber), code.count >= 8 {
                    done = true
                    UINotificationFeedbackGenerator().notificationOccurred(.success)
                    onCode(code)
                    return
                }
            }
        }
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
                        Text("קלוריות").foregroundStyle(Theme.fg2)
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
            .background(ScreenBackground())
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
            .background(ScreenBackground())
            .navigationTitle("מזון מתווית")
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("ביטול") { dismiss() } } }
        }
    }
}
