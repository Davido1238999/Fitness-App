import SwiftUI
import PhotosUI

/// FITFLOW Pro: photograph a plate, get an itemised estimate, fix the portions, log it.
struct MealPhotoSheet: View {
    @Environment(\.dismiss) private var dismiss
    var onAdd: ([LoggedItem]) -> Void

    private enum Phase: Equatable { case pick, analyzing, result, failed(String) }

    @State private var image: UIImage?
    @State private var phase: Phase = .pick
    @State private var items: [MealVision.Item] = []
    @State private var notes: [String] = []
    @State private var note = ""
    @State private var photo: PhotosPickerItem?
    @State private var showCamera = false
    @State private var showPaywall = false

    private var cameraAvailable: Bool { UIImagePickerController.isSourceTypeAvailable(.camera) }
    private var total: Macros { items.filter(\.included).map(\.macros).reduce(Macros(), +) }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: 18) {
                    if let image { PhotoFrame(image: image, scanning: phase == .analyzing) }
                    switch phase {
                    case .pick: picker
                    case .analyzing: analyzing
                    case .result: result
                    case .failed(let message): failed(message)
                    }
                }
                .padding(16)
                .animation(.spring(duration: 0.45, bounce: 0.15), value: phase)
            }
            .scrollDismissesKeyboard(.interactively)
            .background(ScreenBackground())
            .navigationTitle("צילום ארוחה")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("סגירה") { dismiss() } } }
            .fullScreenCover(isPresented: $showCamera) {
                CameraPicker { picked in if let picked { image = picked; analyze() } }.ignoresSafeArea()
            }
            .sheet(isPresented: $showPaywall) { PaywallView(highlight: .mealPhoto) }
            .onChange(of: photo) { _, item in
                guard let item else { return }
                Task {
                    if let data = try? await item.loadTransferable(type: Data.self), let img = UIImage(data: data) {
                        image = img; analyze()
                    }
                    photo = nil
                }
            }
            .onAppear {
                #if DEBUG
                if ProcessInfo.processInfo.arguments.contains("-mealPhotoPreview") { loadDemo(); return }
                #endif
                if image == nil && cameraAvailable { showCamera = true }
            }
        }
    }

    // MARK: Phases

    private var picker: some View {
        VStack(spacing: 14) {
            VStack(spacing: 8) {
                Image(systemName: "camera.macro").font(.system(size: 44, weight: .light)).foregroundStyle(Theme.lime)
                Text("צלמו את הצלחת מלמעלה, באור טוב, עם כל מה שעליה.")
                    .multilineTextAlignment(.center).foregroundStyle(Theme.fg2)
            }
            .padding(.vertical, 24)
            Field(label: "הערה (לא חובה)", text: $note, placeholder: "למשל: חצי מנה, בלי רוטב")
            if cameraAvailable {
                Button { showCamera = true } label: { Label("צילום", systemImage: "camera.fill").frame(maxWidth: .infinity) }.buttonStyle(.primary)
            }
            PhotosPicker(selection: $photo, matching: .images) { Label("בחירה מהגלריה", systemImage: "photo.on.rectangle").frame(maxWidth: .infinity) }
                .buttonStyle(.secondary)
        }
    }

    private var analyzing: some View {
        VStack(spacing: 6) {
            Text("מזהה את המנה…").font(.system(size: 17, weight: .semibold))
            Text("מעריך כמויות וקלוריות לכל פריט").font(.system(size: 14)).foregroundStyle(Theme.fg2)
        }
        .padding(.top, 4)
    }

    private var result: some View {
        VStack(spacing: 14) {
            Card {
                HStack(alignment: .firstTextBaseline) {
                    Text("\(Int(total.calories))")
                        .font(.system(size: 48, weight: .bold, design: .rounded).monospacedDigit())
                        .foregroundStyle(Theme.lime)
                        .contentTransition(.numericText(value: total.calories))
                    Text("קלוריות").foregroundStyle(Theme.fg2)
                    Spacer()
                    SourceBadge(source: .ai_estimate)
                }
                MacroRow(macros: total)
            }
            .animation(.snappy, value: total.calories)

            ForEach($items) { $item in ItemRow(item: $item) }

            if !notes.isEmpty {
                VStack(alignment: .leading, spacing: 6) {
                    ForEach(notes, id: \.self) { n in
                        Label(n, systemImage: "info.circle").font(.system(size: 13)).foregroundStyle(Theme.carbs)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            }
            Text("הערכה מתמונה. כדאי לבדוק את הכמויות לפני ההוספה.")
                .font(.system(size: 12)).foregroundStyle(Theme.fg3).frame(maxWidth: .infinity, alignment: .leading)

            Button {
                onAdd(items.filter(\.included).map(\.logged))
                dismiss()
            } label: {
                Text("הוספה ליומן · \(Int(total.calories)) קלוריות").frame(maxWidth: .infinity)
            }
            .buttonStyle(.primary)
            .disabled(!items.contains(where: \.included))
            .sensoryFeedback(.success, trigger: phase == .result)

            Button("צילום אחר") { reset() }.buttonStyle(.secondary)
        }
    }

    private func failed(_ message: String) -> some View {
        VStack(spacing: 12) {
            Text(message).multilineTextAlignment(.center).foregroundStyle(Theme.fg2)
            Button("לנסות שוב") { analyze() }.buttonStyle(.primary).disabled(image == nil)
            Button("צילום אחר") { reset() }.buttonStyle(.secondary)
        }
    }

    // MARK: Actions

    #if DEBUG
    /// Sample result for screenshots (debug builds, -mealPhotoPreview).
    private func loadDemo() {
        let r = UIGraphicsImageRenderer(size: CGSize(width: 800, height: 600))
        image = r.image { ctx in
            UIColor(white: 0.12, alpha: 1).setFill(); ctx.fill(CGRect(x: 0, y: 0, width: 800, height: 600))
            UIColor(white: 0.92, alpha: 1).setFill(); ctx.cgContext.fillEllipse(in: CGRect(x: 150, y: 50, width: 500, height: 500))
            UIColor(red: 0.85, green: 0.6, blue: 0.3, alpha: 1).setFill(); ctx.cgContext.fillEllipse(in: CGRect(x: 230, y: 150, width: 200, height: 140))
            UIColor(white: 0.98, alpha: 1).setFill(); ctx.cgContext.fillEllipse(in: CGRect(x: 380, y: 260, width: 190, height: 150))
            UIColor(red: 0.35, green: 0.7, blue: 0.3, alpha: 1).setFill(); ctx.cgContext.fillEllipse(in: CGRect(x: 250, y: 320, width: 150, height: 130))
        }
        items = [
            .init(name: "שניצל עוף", baseGrams: 150, base: Macros(calories: 330, protein_g: 33, carbs_g: 15, fat_g: 15), grams: 150, confidence: "high"),
            .init(name: "אורז לבן", baseGrams: 180, base: Macros(calories: 234, protein_g: 4.3, carbs_g: 51, fat_g: 0.5), grams: 180, confidence: "medium"),
            .init(name: "סלט ירקות", baseGrams: 120, base: Macros(calories: 45, protein_g: 1.2, carbs_g: 6, fat_g: 2), grams: 120, confidence: "low"),
        ]
        notes = ["ייתכן שמן בטיגון השניצל שלא נראה בתמונה."]
        phase = .result
    }
    #endif

    private func reset() {
        image = nil; items = []; notes = []; phase = .pick
        if cameraAvailable { showCamera = true }
    }

    private func analyze() {
        guard let image else { return }
        phase = .analyzing
        Task {
            do {
                let r = try await MealVision.analyze(image, note: note)
                if !r.isFood || r.items.isEmpty {
                    phase = .failed("לא זיהינו אוכל בתמונה. נסו לצלם את הצלחת מקרוב ומלמעלה.")
                } else {
                    items = r.items; notes = r.notes; phase = .result
                }
            } catch SiteAPI.Failure.proRequired(let m) {
                phase = .failed(m); showPaywall = true
            } catch {
                phase = .failed(error.localizedDescription)
            }
        }
    }
}

// MARK: - Pieces

/// The photo, with a light sweep while the model looks at it.
private struct PhotoFrame: View {
    var image: UIImage
    var scanning: Bool
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var sweep = false

    var body: some View {
        Image(uiImage: image)
            .resizable().scaledToFill()
            .frame(height: scanning ? 320 : 180)
            .frame(maxWidth: .infinity)
            .clipped()
            .overlay {
                if scanning {
                    GeometryReader { geo in
                        ZStack(alignment: .top) {
                            Color.black.opacity(0.25)
                            LinearGradient(colors: [Theme.lime.opacity(0), Theme.lime.opacity(0.55), Theme.lime.opacity(0)], startPoint: .top, endPoint: .bottom)
                                .frame(height: 90)
                                .overlay(alignment: .center) { Rectangle().fill(Theme.lime).frame(height: 2).shadow(color: Theme.lime, radius: 8) }
                                .offset(y: sweep ? geo.size.height - 45 : -45)
                        }
                    }
                    .transition(.opacity)
                }
            }
            .clipShape(RoundedRectangle(cornerRadius: 24, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 24, style: .continuous).stroke(scanning ? Theme.lime.opacity(0.6) : Theme.line, lineWidth: scanning ? 2 : 1))
            .onChange(of: scanning, initial: true) { _, on in
                guard on, !reduceMotion else { sweep = false; return }
                sweep = false
                withAnimation(.easeInOut(duration: 1.4).repeatForever(autoreverses: true)) { sweep = true }
            }
            .accessibilityLabel("תמונת הארוחה")
    }
}

private struct ItemRow: View {
    @Binding var item: MealVision.Item

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 10) {
                Button { item.included.toggle() } label: {
                    Image(systemName: item.included ? "checkmark.circle.fill" : "circle")
                        .font(.system(size: 22)).foregroundStyle(item.included ? Theme.lime : Theme.fg3)
                }
                .accessibilityLabel(item.included ? "להסיר את \(item.name)" : "להוסיף את \(item.name)")
                VStack(alignment: .leading, spacing: 2) {
                    Text(item.name).font(.system(size: 16, weight: .semibold))
                    if item.confidence == "low" {
                        Text("זיהוי לא ודאי").font(.system(size: 12)).foregroundStyle(Theme.carbs)
                    }
                }
                Spacer()
                Text("\(Int(item.macros.calories))")
                    .font(.system(size: 17, weight: .bold).monospacedDigit())
                    .foregroundStyle(Theme.fg)
                    .contentTransition(.numericText(value: item.macros.calories))
                Text("קלוריות").font(.system(size: 12)).foregroundStyle(Theme.fg3)
            }
            HStack(spacing: 12) {
                stepButton("minus", -step)
                Slider(value: $item.grams, in: 5...max(item.baseGrams * 3, 300), step: 5)
                    .tint(Theme.lime)
                stepButton("plus", step)
                Text("\(Int(item.grams)) ג׳").font(.system(size: 14).monospacedDigit()).foregroundStyle(Theme.fg2).frame(width: 56, alignment: .trailing)
            }
        }
        .padding(14)
        .background(Theme.s1, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 18, style: .continuous).stroke(Theme.line))
        .opacity(item.included ? 1 : 0.45)
        .animation(.snappy, value: item.grams)
    }

    private var step: Double { item.baseGrams >= 150 ? 25 : 10 }

    private func stepButton(_ icon: String, _ delta: Double) -> some View {
        Button { item.grams = max(5, item.grams + delta) } label: {
            Image(systemName: icon).font(.system(size: 13, weight: .bold)).frame(width: 30, height: 30)
                .background(Theme.s3, in: Circle()).foregroundStyle(Theme.fg)
        }
        .buttonStyle(.plain)
        .sensoryFeedback(.selection, trigger: item.grams)
        .accessibilityLabel(delta > 0 ? "יותר" : "פחות")
    }
}

/// The system camera, returning one photo (nil when cancelled).
struct CameraPicker: UIViewControllerRepresentable {
    var onPick: (UIImage?) -> Void
    @Environment(\.dismiss) private var dismiss

    func makeUIViewController(context: Context) -> UIImagePickerController {
        let vc = UIImagePickerController()
        vc.sourceType = .camera
        vc.delegate = context.coordinator
        return vc
    }

    func updateUIViewController(_ vc: UIImagePickerController, context: Context) {}

    func makeCoordinator() -> Coordinator { Coordinator(self) }

    final class Coordinator: NSObject, UIImagePickerControllerDelegate, UINavigationControllerDelegate {
        let parent: CameraPicker
        init(_ parent: CameraPicker) { self.parent = parent }

        func imagePickerController(_ picker: UIImagePickerController, didFinishPickingMediaWithInfo info: [UIImagePickerController.InfoKey: Any]) {
            parent.onPick(info[.originalImage] as? UIImage)
            parent.dismiss()
        }

        func imagePickerControllerDidCancel(_ picker: UIImagePickerController) {
            parent.onPick(nil)
            parent.dismiss()
        }
    }
}
