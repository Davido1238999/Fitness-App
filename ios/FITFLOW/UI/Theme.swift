import SwiftUI
import UIKit

extension Color {
    init(hex: UInt32, alpha: Double = 1) {
        self.init(.sRGB, red: Double((hex >> 16) & 0xff) / 255, green: Double((hex >> 8) & 0xff) / 255,
                  blue: Double(hex & 0xff) / 255, opacity: alpha)
    }
}

/// Same tokens as the website (src/app/globals.css).
enum Theme {
    static let bg = Color(hex: 0x000000)
    static let s1 = Color(hex: 0x131416)
    static let s2 = Color(hex: 0x1b1c1f)
    static let s3 = Color(hex: 0x25272b)
    static let line = Color(hex: 0x2a2c31)
    static let fg = Color(hex: 0xf3f4ef)
    static let fg2 = Color(hex: 0xa6a9b0)
    static let fg3 = Color(hex: 0x6f727a)
    static let lime = Color(hex: 0xc8f542)
    static let limeInk = Color(hex: 0x0e1400)
    static let protein = Color(hex: 0x7dc4ff)
    static let carbs = Color(hex: 0xf4b942)
    static let fat = Color(hex: 0xff8169)
    static let water = Color(hex: 0x53d3ea)
    static let danger = Color(hex: 0xff5d5d)
    static let dangerPressed = Color(hex: 0xb83a3a)

    static let rCard: CGFloat = 20
    static let rControl: CGFloat = 12
}

// MARK: - Containers

struct Card<Content: View>: View {
    var padding: CGFloat = 16
    @ViewBuilder var content: Content
    var body: some View {
        VStack(alignment: .leading, spacing: 12) { content }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(padding)
            .background(Theme.s1, in: RoundedRectangle(cornerRadius: Theme.rCard, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: Theme.rCard, style: .continuous).stroke(Theme.line, lineWidth: 1))
            .cardMotion()
    }
}

struct SectionTitle: View {
    var text: String
    var trailing: AnyView? = nil
    init(_ text: String, trailing: AnyView? = nil) { self.text = text; self.trailing = trailing }
    var body: some View {
        HStack {
            Text(text).font(.system(size: 17, weight: .semibold)).foregroundStyle(Theme.fg)
            Spacer()
            trailing
        }
    }
}

/// Small label marking a value as an estimate or as missing.
struct SourceBadge: View {
    var source: NutritionSource
    var body: some View {
        if source.isEstimate || source == .missing {
            Text(source == .missing ? "חסר" : "משוער")
                .font(.system(size: 11, weight: .medium))
                .padding(.horizontal, 6).padding(.vertical, 2)
                .foregroundStyle(source == .missing ? Theme.danger : Theme.carbs)
                .background((source == .missing ? Theme.danger : Theme.carbs).opacity(0.12), in: Capsule())
        }
    }
}

struct Chip: View {
    var text: String
    var selected: Bool
    var action: () -> Void
    var body: some View {
        Button(action: { Haptics.tap(); action() }) {
            Text(text)
                .font(.system(size: 14, weight: .medium))
                .padding(.horizontal, 12).padding(.vertical, 7)
                .foregroundStyle(selected ? Theme.limeInk : Theme.fg2)
                .background(selected ? Theme.lime : Theme.s2, in: Capsule())
                .overlay(Capsule().stroke(selected ? Color.clear : Theme.line, lineWidth: 1))
        }
        .buttonStyle(.plain)
    }
}

struct EmptyState: View {
    var icon: String
    var title: String
    var text: String
    var body: some View {
        VStack(spacing: 8) {
            Image(systemName: icon).font(.system(size: 30)).foregroundStyle(Theme.fg3)
            Text(title).font(.headline).foregroundStyle(Theme.fg)
            Text(text).font(.subheadline).foregroundStyle(Theme.fg2).multilineTextAlignment(.center)
        }
        .frame(maxWidth: .infinity)
        .padding(.vertical, 28)
    }
}

// MARK: - Buttons

struct PrimaryButtonStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.system(size: 16, weight: .semibold))
            .frame(maxWidth: .infinity, minHeight: 48)
            .foregroundStyle(Theme.limeInk)
            .background(Theme.lime.opacity(configuration.isPressed ? 0.8 : 1), in: RoundedRectangle(cornerRadius: Theme.rControl, style: .continuous))
            .scaleEffect(configuration.isPressed ? 0.97 : 1)
            .animation(.spring(duration: 0.25, bounce: 0.4), value: configuration.isPressed)
    }
}

struct SecondaryButtonStyle: ButtonStyle {
    var tint: Color = Theme.fg
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.system(size: 15, weight: .medium))
            .padding(.horizontal, 14)
            .frame(minHeight: 44)
            .foregroundStyle(tint)
            .background(Theme.s2.opacity(configuration.isPressed ? 0.7 : 1), in: RoundedRectangle(cornerRadius: Theme.rControl, style: .continuous))
            .scaleEffect(configuration.isPressed ? 0.97 : 1)
            .animation(.spring(duration: 0.25, bounce: 0.4), value: configuration.isPressed)
            .overlay(RoundedRectangle(cornerRadius: Theme.rControl, style: .continuous).stroke(Theme.line, lineWidth: 1))
    }
}

/// For ending or removing something: red, so it is never mistaken for the main action.
struct DangerButtonStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.system(size: 16, weight: .semibold))
            .frame(maxWidth: .infinity, minHeight: 50)
            .foregroundStyle(.white.opacity(configuration.isPressed ? 0.85 : 1))
            .background(configuration.isPressed ? Theme.dangerPressed : Theme.danger, in: RoundedRectangle(cornerRadius: Theme.rControl, style: .continuous))
            .animation(.easeOut(duration: 0.12), value: configuration.isPressed)
            .scaleEffect(configuration.isPressed ? 0.97 : 1)
            .animation(.spring(duration: 0.25, bounce: 0.4), value: configuration.isPressed)
    }
}

extension ButtonStyle where Self == DangerButtonStyle { static var danger: DangerButtonStyle { .init() } }
extension ButtonStyle where Self == PrimaryButtonStyle { static var primary: PrimaryButtonStyle { .init() } }
extension ButtonStyle where Self == SecondaryButtonStyle { static var secondary: SecondaryButtonStyle { .init() } }

// MARK: - Inputs

/// Text field styled like the website inputs.
struct Field: View {
    var label: String
    @Binding var text: String
    var keyboard: UIKeyboardType = .default
    var placeholder: String = ""
    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            if !label.isEmpty { Text(label).font(.system(size: 13)).foregroundStyle(Theme.fg2) }
            TextField(placeholder, text: $text)
                .keyboardType(keyboard)
                .padding(.horizontal, 12).frame(minHeight: 44)
                .background(Theme.s2, in: RoundedRectangle(cornerRadius: Theme.rControl, style: .continuous))
                .overlay(RoundedRectangle(cornerRadius: Theme.rControl, style: .continuous).stroke(Theme.line, lineWidth: 1))
        }
    }
}

/// Text binding for an optional number ("" = nil).
func numberBinding(_ get: @escaping () -> Double?, _ set: @escaping (Double?) -> Void) -> Binding<String> {
    Binding(
        get: { get().map { $0.clean } ?? "" },
        set: { set(Double($0.replacingOccurrences(of: ",", with: "."))) }
    )
}

func intBinding(_ get: @escaping () -> Int?, _ set: @escaping (Int?) -> Void) -> Binding<String> {
    Binding(get: { get().map(String.init) ?? "" }, set: { set(Int($0)) })
}

// MARK: - Macro bar

struct MacroRow: View {
    var macros: Macros
    var body: some View {
        HStack(spacing: 12) {
            Text("\(Int(macros.calories)) קלוריות").foregroundStyle(Theme.fg)
            part("חלבון", macros.protein_g, Theme.protein)
            part("פחמימה", macros.carbs_g, Theme.carbs)
            part("שומן", macros.fat_g, Theme.fat)
        }
        .font(.system(size: 13, weight: .medium).monospacedDigit())
        .lineLimit(1).minimumScaleFactor(0.8)
    }

    private func part(_ name: String, _ g: Double, _ color: Color) -> some View {
        HStack(spacing: 4) {
            Circle().fill(color).frame(width: 6, height: 6)
            Text("\(name) \(Int(g.rounded()))").foregroundStyle(Theme.fg2)
        }
    }
}

struct ProgressBar: View {
    var value: Double
    var target: Double
    var color: Color
    @State private var fill: Double = 0
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    private var fraction: Double { target > 0 ? min(1, value / target) : 0 }
    var body: some View {
        GeometryReader { g in
            ZStack(alignment: .leading) {
                Capsule().fill(Theme.s3)
                Capsule().fill(value > target * 1.05 && target > 0 ? Theme.danger : color)
                    .frame(width: g.size.width * fill)
            }
        }
        .frame(height: 6)
        .onAppear {
            if reduceMotion { fill = fraction; return }
            withAnimation(.spring(duration: 1.0, bounce: 0.2).delay(0.2)) { fill = fraction }
        }
        .onChange(of: fraction) { _, f in withAnimation(.spring(duration: 0.6, bounce: 0.2)) { fill = f } }
    }
}

// MARK: - Haptics

enum Haptics {
    static func tap() { UIImpactFeedbackGenerator(style: .light).impactOccurred() }
    static func success() { UINotificationFeedbackGenerator().notificationOccurred(.success) }
    @MainActor static func notify(_ kind: Toast.Kind) {
        let g = UINotificationFeedbackGenerator()
        switch kind {
        case .success: g.notificationOccurred(.success)
        case .error: g.notificationOccurred(.error)
        case .info: break
        }
    }
}

/// Toolbar button with a word next to the icon (a bare "+" does not say what it adds).
struct ToolbarLabel: View {
    var text: String
    var icon: String
    init(_ text: String, icon: String) { self.text = text; self.icon = icon }
    var body: some View {
        HStack(spacing: 4) {
            Image(systemName: icon).font(.system(size: 14, weight: .semibold))
            Text(text).font(.system(size: 15, weight: .medium))
        }
        .padding(.horizontal, 4)
    }
}
