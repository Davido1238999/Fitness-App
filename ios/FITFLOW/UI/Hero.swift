import SwiftUI

/// Big crimson card for the thing to do now (today's workout): a large figure as the image,
/// the title low on the card, chips with the facts, and the actions underneath.
struct HeroCard<Actions: View>: View {
    var eyebrow: String
    var title: String
    var subtitle: String? = nil
    var symbol: String
    /// A photo from the asset catalog; when set it replaces the figure.
    var image: String? = nil
    var pills: [(String, String)] = []
    @ViewBuilder var actions: Actions

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            ZStack(alignment: .bottomLeading) {
                LinearGradient(colors: [Color(hex: 0x7a0f19), Color(hex: 0x3a0a10), Color(hex: 0x161214)],
                               startPoint: .topTrailing, endPoint: .bottomLeading)
                if let image {
                    // Overlay on a flexible colour, so the photo never widens the card.
                    Color.clear
                        .overlay(Image(image).resizable().scaledToFill(), alignment: .center)
                        .clipped()
                        .accessibilityHidden(true)
                    LinearGradient(colors: [.clear, .black.opacity(0.55)], startPoint: .leading, endPoint: .trailing)
                        .environment(\.layoutDirection, .leftToRight)
                } else {
                // The "photo": a large figure with a soft glow behind it.
                Circle().fill(Theme.lime.opacity(0.35)).frame(width: 220).blur(radius: 60)
                    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topTrailing).offset(x: 40, y: -40)
                Image(systemName: symbol)
                    .font(.system(size: 150, weight: .regular))
                    .foregroundStyle(LinearGradient(colors: [.white.opacity(0.9), .white.opacity(0.25)], startPoint: .top, endPoint: .bottom))
                    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topTrailing)
                    .padding(.top, 14).padding(.trailing, 12)
                    .accessibilityHidden(true)
                }
                LinearGradient(colors: [.clear, .black.opacity(0.65)], startPoint: .center, endPoint: .bottom)
                VStack(alignment: .leading, spacing: 8) {
                    Text(eyebrow).font(.system(size: 12, weight: .semibold)).foregroundStyle(.white.opacity(0.75))
                        .padding(.horizontal, 10).padding(.vertical, 5).background(.white.opacity(0.12), in: Capsule())
                    Text(title).font(.system(size: 30, weight: .bold)).foregroundStyle(.white).lineLimit(2).minimumScaleFactor(0.7)
                    if let subtitle { Text(subtitle).font(.system(size: 14)).foregroundStyle(.white.opacity(0.75)) }
                    if !pills.isEmpty {
                        HStack(spacing: 6) { ForEach(pills, id: \.1) { StatPill(icon: $0.0, text: $0.1) } }
                    }
                }
                .padding(18)
            }
            .frame(height: 260)
            .clipShape(RoundedRectangle(cornerRadius: Theme.rCard + 4, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: Theme.rCard + 4, style: .continuous).stroke(.white.opacity(0.08)))
            actions
        }
        .cardMotion()
    }
}

/// A fact in a chip: "⚡ 6 תרגילים".
struct StatPill: View {
    var icon: String
    var text: String
    var body: some View {
        Label(text, systemImage: icon)
            .font(.system(size: 13, weight: .medium))
            .labelStyle(.titleAndIcon)
            .foregroundStyle(.white)
            .padding(.horizontal, 10).padding(.vertical, 6)
            .background(.ultraThinMaterial.opacity(0.9), in: Capsule())
            .overlay(Capsule().stroke(.white.opacity(0.12)))
            .lineLimit(1)
    }
}

/// A quick stat: a label on top and a big number with a small unit at the bottom.
struct StatTile: View {
    var title: String
    var value: String
    var unit: String = ""
    var icon: String? = nil
    var tint: Color = Theme.fg
    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack {
                Text(title).font(.system(size: 14)).foregroundStyle(Theme.fg2)
                Spacer()
                if let icon { Image(systemName: icon).font(.system(size: 13, weight: .semibold)).foregroundStyle(tint) }
            }
            Spacer(minLength: 18)
            HStack(alignment: .firstTextBaseline, spacing: 4) {
                Text(value).font(.system(size: 30, weight: .semibold).monospacedDigit()).foregroundStyle(Theme.fg)
                    .lineLimit(1).minimumScaleFactor(0.6)
                if !unit.isEmpty { Text(unit).font(.system(size: 13)).foregroundStyle(Theme.fg2) }
            }
        }
        .padding(14)
        .frame(minWidth: 150, maxWidth: .infinity, minHeight: 104, alignment: .leading)
        .background(LinearGradient(colors: [Theme.s2, Theme.s1], startPoint: .top, endPoint: .bottom),
                    in: RoundedRectangle(cornerRadius: 18, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 18, style: .continuous).stroke(.white.opacity(0.06)))
    }
}

extension WorkoutDay {
    /// The figure that stands for this workout on hero cards.
    var heroSymbol: String {
        let g = Set(muscle_groups)
        if g.contains("cardio") || name.contains("ריצה") { return "figure.run" }
        if g.contains("abs") && g.count == 1 { return "figure.core.training" }
        if g.contains("legs") || g.contains("quads") || g.contains("glutes") { return "figure.strengthtraining.functional" }
        return "figure.strengthtraining.traditional"
    }

    /// The generated photo that matches this workout.
    var heroImage: String {
        switch heroSymbol {
        case "figure.run": return "hero_run"
        case "figure.core.training": return "hero_core"
        case "figure.strengthtraining.functional": return "hero_legs"
        default: return "hero_strength"
        }
    }
}

/// Light capsule (like a "Log in" button on the reference): ending a workout, secondary emphasis.
struct LightButtonStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.system(size: 16, weight: .semibold))
            .frame(maxWidth: .infinity, minHeight: 50)
            .foregroundStyle(Color(hex: 0x1a1a1c))
            .background(configuration.isPressed ? Color(hex: 0xb9b6b6) : Color(hex: 0xeceaea), in: Capsule())
            .scaleEffect(configuration.isPressed ? 0.97 : 1)
            .animation(.spring(duration: 0.25, bounce: 0.4), value: configuration.isPressed)
    }
}

/// Round glass icon button (back, more, next day).
struct CircleIconStyle: ButtonStyle {
    var size: CGFloat = 40
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.system(size: 15, weight: .semibold))
            .foregroundStyle(Theme.fg)
            .frame(width: size, height: size)
            .background(Theme.s3.opacity(configuration.isPressed ? 0.5 : 0.85), in: Circle())
            .overlay(Circle().stroke(.white.opacity(0.08)))
            .scaleEffect(configuration.isPressed ? 0.92 : 1)
            .animation(.spring(duration: 0.25, bounce: 0.4), value: configuration.isPressed)
    }
}

/// Small capsule action on a card row (one line, never wraps).
struct ChipButtonStyle: ButtonStyle {
    var filled = false
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.system(size: 14, weight: filled ? .semibold : .medium))
            .lineLimit(1).fixedSize()
            .padding(.horizontal, 12).frame(height: 38)
            .foregroundStyle(filled ? .white : Theme.fg)
            .background(filled ? AnyShapeStyle(LinearGradient(colors: [Theme.lime, Color(hex: 0xb81c2a)], startPoint: .top, endPoint: .bottom))
                               : AnyShapeStyle(Theme.s3.opacity(0.9)), in: Capsule())
            .overlay(Capsule().stroke(.white.opacity(filled ? 0 : 0.07)))
            .opacity(configuration.isPressed ? 0.75 : 1)
            .scaleEffect(configuration.isPressed ? 0.95 : 1)
            .animation(.spring(duration: 0.25, bounce: 0.4), value: configuration.isPressed)
    }
}
