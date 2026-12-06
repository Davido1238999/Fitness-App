import SwiftUI

// Motion used across the app. Everything here is driven by SwiftUI's own animation
// system (no per-frame timers), and respects Reduce Motion.

/// A number that counts to its value: from 0 when it first appears, then from the old
/// value to the new one when it changes.
struct CountingText: View {
    var value: Double
    var format: (Double) -> String = { Int($0.rounded()).formatted() }
    @State private var shown: Double = 0
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        CountingLabel(value: shown, format: format)
            .onAppear {
                if reduceMotion { shown = value; return }
                withAnimation(.easeOut(duration: 0.9).delay(0.1)) { shown = value }
            }
            .onChange(of: value) { _, v in
                withAnimation(reduceMotion ? nil : .spring(duration: 0.6)) { shown = v }
            }
            .accessibilityLabel(format(value))
    }
}

private struct CountingLabel: View, Animatable {
    var value: Double
    var format: (Double) -> String
    var animatableData: Double {
        get { value }
        set { value = newValue }
    }
    var body: some View { Text(format(value)) }
}

/// Charts draw themselves in: a sweep from the first date to the last (right to left in
/// Hebrew), and for bars a rise from the axis as well.
struct ChartReveal: ViewModifier {
    var bars = false
    @State private var sweep: CGFloat = 0
    @State private var rise: CGFloat = 0
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    func body(content: Content) -> some View {
        content
            .mask(alignment: .bottomLeading) {
                GeometryReader { g in
                    Rectangle()
                        .frame(width: g.size.width * sweep, height: g.size.height * (bars ? rise : 1))
                        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .bottomLeading)
                }
            }
            .onAppear {
                if reduceMotion { sweep = 1; rise = 1; return }
                withAnimation(.easeInOut(duration: bars ? 0.7 : 1.1).delay(0.15)) { sweep = 1 }
                withAnimation(.spring(duration: 0.9, bounce: 0.25).delay(0.15)) { rise = 1 }
            }
    }
}

/// Cards rise into place when they first appear, and ease in and out at the screen
/// edges while scrolling.
struct CardMotion: ViewModifier {
    @State private var appeared = false
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    func body(content: Content) -> some View {
        content
            .opacity(appeared || reduceMotion ? 1 : 0)
            .offset(y: appeared || reduceMotion ? 0 : 18)
            .scrollTransition(.animated(.spring(duration: 0.4))) { c, phase in
                c.opacity(phase.isIdentity || reduceMotion ? 1 : 0.55)
                    .scaleEffect(phase.isIdentity || reduceMotion ? 1 : 0.96)
            }
            .onAppear {
                guard !appeared else { return }
                withAnimation(.spring(duration: 0.55, bounce: 0.18).delay(0.04)) { appeared = true }
            }
    }
}

extension View {
    func chartReveal(bars: Bool = false) -> some View { modifier(ChartReveal(bars: bars)) }
    func cardMotion() -> some View { modifier(CardMotion()) }
}
