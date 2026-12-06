import SwiftUI
import StoreKit

/// What FITFLOW Pro unlocks. Only features that exist today: App Review rejects paywalls that sell promises.
enum ProFeature: String, CaseIterable, Identifiable {
    case coach, mealPhoto, barcode, products, smartImport, updates
    var id: String { rawValue }

    var icon: String {
        switch self {
        case .coach: return "sparkles"
        case .mealPhoto: return "camera.macro"
        case .barcode: return "barcode.viewfinder"
        case .products: return "cart"
        case .smartImport: return "doc.viewfinder"
        case .updates: return "sparkles"
        }
    }
    var title: String {
        switch self {
        case .coach: return "מאמן אישי"
        case .mealPhoto: return "צילום ארוחה"
        case .barcode: return "סריקת ברקוד"
        case .products: return "כל המוצרים הארוזים"
        case .smartImport: return "ייבוא חכם"
        case .updates: return "כל מה שחדש, ראשון"
        }
    }
    var text: String {
        switch self {
        case .coach: return "שואלים בעברית ומקבלים תשובה מתוך הנתונים שלך. בדיקה שבועית עם התאמות לתוכנית, באישור שלך."
        case .mealPhoto: return "מצלמים את הצלחת ומקבלים פירוט של כל מה שעליה, עם קלוריות וחלבון. מתקנים כמויות ומוסיפים ליומן."
        case .barcode: return "מכוונים את המצלמה למוצר ומקבלים קלוריות וערכים בשנייה."
        case .products: return "חיפוש במאות אלפי מוצרים מהסופר, בעברית ולפי ברקוד."
        case .smartImport: return "צילום או PDF של תפריט מהדיאטנית או תוכנית מהמאמן הופכים לתוכנית באפליקציה."
        case .updates: return "פיצ'רים חדשים נפתחים למנויי Pro בלי תוספת תשלום."
        }
    }
}

struct PaywallView: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(\.openURL) private var openURL
    /// The feature that led here, shown first.
    var highlight: ProFeature? = nil

    private var subs: Subscriptions { .shared }
    @State private var selectedID = Subscriptions.ID.yearly
    @State private var appeared = false
    @State private var message: String?
    @State private var restoring = false

    private var features: [ProFeature] {
        guard let highlight else { return ProFeature.allCases }
        return [highlight] + ProFeature.allCases.filter { $0 != highlight }
    }
    private var selected: Product? { subs.products.first { $0.id == selectedID } }

    var body: some View {
        ZStack(alignment: .top) {
            AuroraBackground().ignoresSafeArea()
            ScrollView {
                VStack(spacing: 28) {
                    header
                    featureList
                    plans
                    cta
                    legal
                }
                .padding(.horizontal, 22)
                .padding(.top, 64)
                .padding(.bottom, 30)
            }
            .scrollIndicators(.hidden)
            HStack {
                Spacer()
                Button { dismiss() } label: {
                    Image(systemName: "xmark").font(.system(size: 14, weight: .bold)).foregroundStyle(Theme.fg2)
                        .frame(width: 32, height: 32).background(.ultraThinMaterial, in: Circle())
                }
                .accessibilityLabel("סגירה")
            }
            .padding(.horizontal, 18).padding(.top, 14)
        }
        .background(ScreenBackground())
        .task {
            if subs.products.isEmpty { await subs.loadProducts() }
            withAnimation(.spring(duration: 0.9, bounce: 0.25)) { appeared = true }
        }
        .onChange(of: subs.isPro) { _, pro in if pro { dismiss() } }
    }

    // MARK: Sections

    private var header: some View {
        VStack(spacing: 14) {
            ProBadge(size: 76)
                .scaleEffect(appeared ? 1 : 0.6)
                .opacity(appeared ? 1 : 0)
            VStack(spacing: 6) {
                Text("FITFLOW Pro")
                    .font(.system(size: 40, weight: .heavy, design: .rounded))
                    .foregroundStyle(LinearGradient(colors: [Theme.fg, Theme.lime], startPoint: .topLeading, endPoint: .bottomTrailing))
                Text("כל הכלים להגיע למטרה, בלי לנחש.")
                    .font(.system(size: 17)).foregroundStyle(Theme.fg2)
            }
            .offset(y: appeared ? 0 : 14)
            .opacity(appeared ? 1 : 0)
        }
        .frame(maxWidth: .infinity)
    }

    private var featureList: some View {
        VStack(spacing: 12) {
            ForEach(Array(features.enumerated()), id: \.element) { i, f in
                HStack(alignment: .top, spacing: 14) {
                    Image(systemName: f.icon)
                        .font(.system(size: 18, weight: .semibold))
                        .foregroundStyle(Theme.limeInk)
                        .frame(width: 40, height: 40)
                        .background(Theme.lime, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                    VStack(alignment: .leading, spacing: 3) {
                        Text(f.title).font(.system(size: 16, weight: .semibold))
                        Text(f.text).font(.system(size: 14)).foregroundStyle(Theme.fg2).fixedSize(horizontal: false, vertical: true)
                    }
                    Spacer(minLength: 0)
                }
                .offset(x: appeared ? 0 : 30)
                .opacity(appeared ? 1 : 0)
                .animation(.spring(duration: 0.7, bounce: 0.2).delay(0.15 + Double(i) * 0.08), value: appeared)
            }
        }
        .padding(18)
        .background(.ultraThinMaterial.opacity(0.6), in: RoundedRectangle(cornerRadius: 24, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 24, style: .continuous).stroke(.white.opacity(0.08)))
    }

    @ViewBuilder private var plans: some View {
        switch subs.loadState {
        case .loaded:
            VStack(spacing: 10) {
                ForEach(subs.products, id: \.id) { p in
                    PlanCard(product: p, selected: p.id == selectedID,
                             savings: p.id == Subscriptions.ID.yearly ? subs.yearlySavingsPercent : nil,
                             showTrial: subs.trialEligible) {
                        withAnimation(.spring(duration: 0.35)) { selectedID = p.id }
                    }
                }
            }
        case .failed(let msg):
            VStack(spacing: 10) {
                Text(msg).foregroundStyle(Theme.fg2)
                Button("נסה שוב") { Task { await subs.loadProducts() } }.buttonStyle(.secondary)
            }
        default:
            ProgressView().frame(height: 150)
        }
    }

    private var cta: some View {
        VStack(spacing: 10) {
            Button {
                guard let selected else { return }
                Task {
                    switch await subs.purchase(selected) {
                    case .success: dismiss()
                    case .pending: message = "הרכישה ממתינה לאישור. המנוי ייפתח ברגע שתאושר."
                    case .failed(let m): message = m
                    case .cancelled: break
                    }
                }
            } label: {
                ZStack {
                    if subs.purchasing { ProgressView().tint(Theme.limeInk) }
                    else { Text(ctaTitle).font(.system(size: 18, weight: .bold)) }
                }
                .frame(maxWidth: .infinity).frame(height: 58)
                .foregroundStyle(Theme.limeInk)
                .background(Theme.lime, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
                .overlay(Shimmer().clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous)))
                .shadow(color: Theme.lime.opacity(0.35), radius: 24, y: 8)
            }
            .disabled(selected == nil || subs.purchasing)
            .sensoryFeedback(.impact(weight: .medium), trigger: subs.purchasing)

            if let selected { Text(renewalLine(selected)).font(.system(size: 13)).foregroundStyle(Theme.fg2).multilineTextAlignment(.center) }
            if let message { Text(message).font(.system(size: 13)).foregroundStyle(Theme.carbs).multilineTextAlignment(.center) }
        }
    }

    private var legal: some View {
        VStack(spacing: 12) {
            HStack(spacing: 18) {
                Button(restoring ? "משחזר…" : "שחזור רכישות") {
                    restoring = true
                    Task {
                        let ok = await subs.restore()
                        restoring = false
                        message = ok ? nil : "לא נמצא מנוי פעיל ב-Apple ID הזה."
                    }
                }
                Button("תנאי שימוש") { openURL(Legal.terms) }
                Button("פרטיות") { openURL(Legal.privacy) }
            }
            .font(.system(size: 13, weight: .medium)).foregroundStyle(Theme.fg2)
            Text("התשלום מתבצע דרך ה-Apple ID שלך. המנוי מתחדש אוטומטית בסוף כל תקופה אלא אם בוטל לפחות 24 שעות לפני סופה. אפשר לבטל בכל רגע בהגדרות ← Apple ID ← מינויים.")
                .font(.system(size: 11)).foregroundStyle(Theme.fg3).multilineTextAlignment(.center)
        }
    }

    // MARK: Copy

    private var ctaTitle: String {
        if subs.trialEligible, let t = selected?.trialLabel { return "להתחיל \(t) חינם" }
        return "להצטרף ל-Pro"
    }

    private func renewalLine(_ p: Product) -> String {
        if subs.trialEligible, let t = p.trialLabel { return "\(t) חינם, אחר כך \(p.displayPrice) ל\(p.periodLabel). אפשר לבטל בכל רגע." }
        return "\(p.displayPrice) ל\(p.periodLabel). אפשר לבטל בכל רגע."
    }
}

enum Legal {
    /// Apple's standard EULA unless the site publishes its own terms.
    static let terms = URL(string: "https://www.apple.com/legal/internet-services/itunes/dev/stdeula/")!
    static let privacy = URL(string: "\(SiteAPI.defaultBase)/privacy")!
}

// MARK: - Pieces

private struct PlanCard: View {
    var product: Product
    var selected: Bool
    var savings: Int?
    var showTrial: Bool
    var onTap: () -> Void

    var body: some View {
        Button(action: onTap) {
            HStack(spacing: 14) {
                ZStack {
                    Circle().stroke(selected ? Theme.lime : Theme.fg3, lineWidth: 2).frame(width: 24, height: 24)
                    if selected { Circle().fill(Theme.lime).frame(width: 14, height: 14).transition(.scale) }
                }
                VStack(alignment: .leading, spacing: 3) {
                    HStack(spacing: 8) {
                        Text(product.subscription?.subscriptionPeriod.unit == .year ? "שנתי" : "חודשי")
                            .font(.system(size: 17, weight: .semibold)).foregroundStyle(Theme.fg)
                        if let savings {
                            Text("חיסכון \(savings)%")
                                .font(.system(size: 12, weight: .bold)).foregroundStyle(Theme.limeInk)
                                .padding(.horizontal, 8).padding(.vertical, 3)
                                .background(Theme.lime, in: Capsule())
                        }
                    }
                    if showTrial, let t = product.trialLabel {
                        Text("\(t) ניסיון חינם").font(.system(size: 13)).foregroundStyle(Theme.fg2)
                    }
                }
                Spacer()
                VStack(alignment: .trailing, spacing: 2) {
                    Text(product.displayPrice).font(.system(size: 18, weight: .bold).monospacedDigit()).foregroundStyle(Theme.fg)
                    Text(product.monthlyEquivalent.map { "\($0) לחודש" } ?? "ל\(product.periodLabel)")
                        .font(.system(size: 12)).foregroundStyle(Theme.fg2)
                }
            }
            .padding(.horizontal, 16).frame(height: 74)
            .background(selected ? Theme.lime.opacity(0.10) : Color.white.opacity(0.04), in: RoundedRectangle(cornerRadius: 18, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 18, style: .continuous).stroke(selected ? Theme.lime : .white.opacity(0.1), lineWidth: selected ? 2 : 1))
            .scaleEffect(selected ? 1 : 0.98)
        }
        .buttonStyle(.plain)
        .sensoryFeedback(.selection, trigger: selected)
    }
}

/// The Pro mark: a lime disc with a slowly turning ring.
struct ProBadge: View {
    var size: CGFloat = 56
    @State private var spin = false
    var body: some View {
        ZStack {
            Circle()
                .fill(RadialGradient(colors: [Theme.lime, Theme.lime.opacity(0.55)], center: .topLeading, startRadius: 2, endRadius: size))
                .shadow(color: Theme.lime.opacity(0.6), radius: size * 0.4)
            Circle()
                .trim(from: 0, to: 0.72)
                .stroke(AngularGradient(colors: [.white.opacity(0), .white.opacity(0.9)], center: .center), style: StrokeStyle(lineWidth: size * 0.04, lineCap: .round))
                .padding(size * 0.08)
                .rotationEffect(.degrees(spin ? 360 : 0))
            Image(systemName: "bolt.fill").font(.system(size: size * 0.42, weight: .black)).foregroundStyle(Theme.limeInk)
        }
        .frame(width: size, height: size)
        .onAppear { withAnimation(.linear(duration: 6).repeatForever(autoreverses: false)) { spin = true } }
        .accessibilityHidden(true)
    }
}

/// Soft drifting light behind the paywall. Pauses when the user prefers reduced motion.
struct AuroraBackground: View {
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        TimelineView(.animation(paused: reduceMotion)) { tl in
            let t = tl.date.timeIntervalSinceReferenceDate
            Canvas { ctx, size in
                ctx.fill(Path(CGRect(origin: .zero, size: size)), with: .color(Theme.bg))
                ctx.addFilter(.blur(radius: 70))
                let blobs: [(Color, Double, Double, Double)] = [
                    (Theme.lime.opacity(0.55), 0.20, 0.13, 0.9),
                    (Theme.water.opacity(0.35), 0.75, 0.22, 1.3),
                    (Theme.lime.opacity(0.25), 0.55, 0.05, 0.7),
                ]
                for (i, b) in blobs.enumerated() {
                    let phase = t * 0.25 * b.3 + Double(i) * 2
                    let x = size.width * (b.1 + 0.12 * sin(phase))
                    let y = size.height * (b.2 + 0.05 * cos(phase * 1.3))
                    let r = size.width * (0.42 + 0.06 * sin(phase * 0.8))
                    ctx.fill(Path(ellipseIn: CGRect(x: x - r, y: y - r, width: r * 2, height: r * 2)), with: .color(b.0))
                }
            }
        }
        .overlay(LinearGradient(colors: [.clear, Theme.bg.opacity(0.9), Theme.bg], startPoint: .top, endPoint: .center))
        .accessibilityHidden(true)
    }
}

/// A light sweep across the call-to-action every few seconds.
private struct Shimmer: View {
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var x: CGFloat = -1
    var body: some View {
        GeometryReader { geo in
            LinearGradient(colors: [.clear, .white.opacity(0.45), .clear], startPoint: .leading, endPoint: .trailing)
                .frame(width: geo.size.width * 0.35)
                .rotationEffect(.degrees(18))
                .offset(x: x * geo.size.width * 1.4)
        }
        .allowsHitTesting(false)
        .onAppear {
            guard !reduceMotion else { return }
            withAnimation(.easeInOut(duration: 1.6).delay(1.2).repeatForever(autoreverses: false)) { x = 1 }
        }
    }
}
