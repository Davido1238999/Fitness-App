import SwiftUI
import UIKit

/// A small tick under the finger: one per step, a firmer one on round numbers.
@MainActor
enum Tick {
    private static let light = UISelectionFeedbackGenerator()
    private static let firm = UIImpactFeedbackGenerator(style: .medium)
    static func step(major: Bool) {
        if major { firm.impactOccurred(intensity: 0.8) } else { light.selectionChanged() }
    }
    static func prepare() { light.prepare(); firm.prepare() }
}

/// Vertical wheel: the chosen number large in a highlighted band, neighbours fading out.
struct WheelPicker: View {
    @Binding var value: Int
    var range: ClosedRange<Int>
    var unit: String
    var rowHeight: CGFloat = 56
    var visibleRows = 5
    @State private var pos: Int?

    var body: some View {
        ZStack {
            RoundedRectangle(cornerRadius: 18, style: .continuous)
                .fill(LinearGradient(colors: [Theme.s3, Theme.s2], startPoint: .top, endPoint: .bottom))
                .overlay(RoundedRectangle(cornerRadius: 18, style: .continuous).stroke(.white.opacity(0.08)))
                .frame(width: 170, height: rowHeight + 8)
            ScrollView(.vertical, showsIndicators: false) {
                LazyVStack(spacing: 0) {
                    ForEach(range, id: \.self) { n in
                        HStack(alignment: .firstTextBaseline, spacing: 4) {
                            Text("\(n)").font(.system(size: 34, weight: .bold).monospacedDigit())
                            if n == value { Text(unit).font(.system(size: 14)).foregroundStyle(Theme.fg2) }
                        }
                        .frame(height: rowHeight)
                        .frame(maxWidth: .infinity)
                        .scrollTransition(.interactive, axis: .vertical) { c, phase in
                            c.scaleEffect(1 - abs(phase.value) * 0.45)
                             .opacity(1 - abs(phase.value) * 0.75)
                        }
                        .id(n)
                    }
                }
                .scrollTargetLayout()
            }
            .scrollTargetBehavior(.viewAligned)
            .scrollPosition(id: $pos, anchor: .center)
            .contentMargins(.vertical, rowHeight * CGFloat(visibleRows - 1) / 2, for: .scrollContent)
            .frame(height: rowHeight * CGFloat(visibleRows))
            .mask(LinearGradient(colors: [.clear, .black, .black, .clear], startPoint: .top, endPoint: .bottom))
        }
        .environment(\.layoutDirection, .leftToRight)
        .onAppear { pos = value; Tick.prepare() }
        .onChange(of: pos) { _, p in
            guard let p, p != value else { return }
            value = p
            Tick.step(major: p % 10 == 0)
        }
        .accessibilityElement()
        .accessibilityLabel(unit)
        .accessibilityValue("\(value)")
        .accessibilityAdjustableAction { dir in
            switch dir {
            case .increment: value = min(range.upperBound, value + 1)
            case .decrement: value = max(range.lowerBound, value - 1)
            default: break
            }
            pos = value
        }
    }
}

/// Horizontal ruler: ticks slide under a fixed needle; the value shows large above it.
struct RulerPicker: View {
    @Binding var value: Double
    var range: ClosedRange<Double>
    var step: Double = 0.1
    var majorEvery = 10
    var unit: String
    var tickSpacing: CGFloat = 9
    @State private var pos: Int?

    private var count: Int { Int(((range.upperBound - range.lowerBound) / step).rounded()) }
    private func val(_ i: Int) -> Double { range.lowerBound + Double(i) * step }
    private func index(_ v: Double) -> Int { Int(((v - range.lowerBound) / step).rounded()) }

    var body: some View {
        VStack(spacing: 14) {
            HStack(alignment: .firstTextBaseline, spacing: 4) {
                Text(value.formatted(.number.precision(.fractionLength(step < 1 ? 1 : 0))))
                    .font(.system(size: 56, weight: .bold).monospacedDigit())
                    .contentTransition(.numericText(value: value))
                    .animation(.snappy(duration: 0.15), value: value)
                Text(unit).font(.system(size: 17)).foregroundStyle(Theme.fg2)
            }
            .frame(width: 220, height: 110)
            .background(LinearGradient(colors: [Theme.s3, Theme.s2], startPoint: .top, endPoint: .bottom),
                        in: RoundedRectangle(cornerRadius: 24, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 24, style: .continuous).stroke(.white.opacity(0.08)))

            GeometryReader { geo in
                ZStack(alignment: .top) {
                    ScrollView(.horizontal, showsIndicators: false) {
                        LazyHStack(alignment: .top, spacing: 0) {
                            ForEach(0...count, id: \.self) { i in
                                let major = i % majorEvery == 0
                                let mid = i % (majorEvery / 2) == 0
                                VStack(spacing: 6) {
                                    Rectangle().fill(Theme.fg.opacity(major ? 0.9 : 0.4))
                                        .frame(width: major ? 2 : 1, height: major ? 44 : mid ? 30 : 20)
                                    if major {
                                        Text(Int(val(i).rounded()).formatted()).font(.system(size: 11).monospacedDigit())
                                            .foregroundStyle(Theme.fg2).fixedSize()
                                    }
                                }
                                .frame(width: tickSpacing, alignment: .top)
                                .id(i)
                            }
                        }
                        .scrollTargetLayout()
                    }
                    .scrollTargetBehavior(.viewAligned)
                    .scrollPosition(id: $pos, anchor: .center)
                    .contentMargins(.horizontal, (geo.size.width - tickSpacing) / 2, for: .scrollContent)
                    .mask(LinearGradient(colors: [.clear, .black, .black, .clear], startPoint: .leading, endPoint: .trailing))
                    // The needle.
                    VStack(spacing: 2) {
                        Capsule().fill(Theme.lime).frame(width: 3, height: 54)
                        Image(systemName: "triangle.fill").font(.system(size: 9)).foregroundStyle(Theme.lime)
                    }
                    .offset(y: -4)
                    .allowsHitTesting(false)
                }
            }
            .frame(height: 76)
        }
        .environment(\.layoutDirection, .leftToRight)
        .onAppear { pos = index(value); Tick.prepare() }
        .onChange(of: pos) { _, p in
            guard let p else { return }
            let v = (val(p) / step).rounded() * step
            guard abs(v - value) > step / 2 else { return }
            value = v
            Tick.step(major: p % majorEvery == 0)
        }
        .accessibilityElement()
        .accessibilityLabel(unit)
        .accessibilityValue(value.formatted())
        .accessibilityAdjustableAction { dir in
            let i = index(value) + (dir == .increment ? 1 : dir == .decrement ? -1 : 0)
            let c = min(count, max(0, i))
            value = val(c); pos = c
        }
    }
}
