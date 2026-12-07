import Foundation
import StoreKit
import Observation

/// FITFLOW Pro: auto-renewing subscriptions through the App Store (StoreKit 2).
/// Apple handles payment (Apple Pay, cards on the Apple ID), the free trial, renewals and refunds;
/// the app only reads the signed entitlements StoreKit hands it.
@MainActor @Observable
final class Subscriptions {
    static let shared = Subscriptions()

    /// Product IDs. Create the same IDs in App Store Connect, in one subscription group.
    enum ID {
        static let monthly = "com.davidfit.fitflow.pro.monthly"
        static let yearly = "com.davidfit.fitflow.pro.yearly"
        static let all = [yearly, monthly]
    }

    enum LoadState: Equatable { case idle, loading, loaded, failed(String) }

    private(set) var products: [Product] = []
    private(set) var loadState: LoadState = .idle
    private(set) var isPro = false
    /// Development builds (run from Xcode) open every Pro feature without a purchase, so the
    /// whole app can be tried before the products exist in App Store Connect. App Store and
    /// TestFlight builds are Release builds, where this is always false.
    static let unlockAll: Bool = {
        #if DEBUG
        return true
        #else
        return false
        #endif
    }()
    private(set) var activeProductID: String?
    private(set) var renewalDate: Date?
    private(set) var willRenew = true
    /// Whether this Apple ID can still get the introductory free trial.
    private(set) var trialEligible = true
    private(set) var purchasing = false
    /// The App Store's signed transaction for the active plan. Sent to the site's AI routes,
    /// which verify it with Apple's certificates before doing any paid work.
    private(set) var entitlementJWS: String?

    private var updates: Task<Void, Never>?

    private init() {
        // Cached so premium features don't flash locked at launch; refreshed from StoreKit right away.
        isPro = Self.unlockAll || UserDefaults.standard.bool(forKey: "fitflow.pro")
        updates = Task { [weak self] in
            for await result in Transaction.updates {
                if case .verified(let t) = result { await t.finish() }
                await self?.refresh()
            }
        }
    }

    var monthly: Product? { products.first { $0.id == ID.monthly } }
    var yearly: Product? { products.first { $0.id == ID.yearly } }

    /// Yearly price against twelve months of the monthly plan, as a whole percentage.
    var yearlySavingsPercent: Int? {
        guard let m = monthly?.price, let y = yearly?.price, m > 0 else { return nil }
        let full = m * 12
        let pct = ((full - y) / full * 100) as NSDecimalNumber
        let v = pct.intValue
        return v > 0 ? v : nil
    }

    func start() async {
        await loadProducts()
        await refresh()
    }

    func loadProducts() async {
        guard loadState != .loading else { return }
        loadState = .loading
        do {
            let found = try await Product.products(for: ID.all)
            products = found.sorted { ID.all.firstIndex(of: $0.id)! < ID.all.firstIndex(of: $1.id)! }
            loadState = products.isEmpty ? .failed("המנויים עוד לא זמינים בחנות.") : .loaded
            if let group = products.first?.subscription {
                trialEligible = await group.isEligibleForIntroOffer
            }
        } catch {
            loadState = .failed("אין חיבור ל-App Store כרגע.")
        }
    }

    /// Re-reads current entitlements (purchases, renewals, expiry, refunds, Family Sharing).
    func refresh() async {
        var active: Transaction?
        var jws: String?
        for await result in Transaction.currentEntitlements {
            guard case .verified(let t) = result, ID.all.contains(t.productID), t.revocationDate == nil else { continue }
            if let exp = t.expirationDate, exp < .now { continue }
            if active == nil || (t.expirationDate ?? .distantFuture) > (active?.expirationDate ?? .distantPast) {
                active = t
                jws = result.jwsRepresentation
            }
        }
        isPro = Self.unlockAll || active != nil
        entitlementJWS = jws
        activeProductID = active?.productID
        renewalDate = active?.expirationDate
        willRenew = true
        if let active, let product = products.first(where: { $0.id == active.productID }),
           let statuses = try? await product.subscription?.status {
            for s in statuses {
                if case .verified(let info) = s.renewalInfo, info.originalTransactionID == active.originalID {
                    willRenew = info.willAutoRenew
                }
            }
        }
        UserDefaults.standard.set(active != nil, forKey: "fitflow.pro")
    }

    enum PurchaseOutcome { case success, cancelled, pending, failed(String) }

    func purchase(_ product: Product) async -> PurchaseOutcome {
        purchasing = true
        defer { purchasing = false }
        do {
            switch try await product.purchase() {
            case .success(.verified(let t)):
                await t.finish()
                await refresh()
                return .success
            case .success(.unverified):
                return .failed("לא הצלחנו לאמת את הרכישה מול App Store.")
            case .pending:
                return .pending   // Ask to Buy or a payment that needs approval
            case .userCancelled:
                return .cancelled
            @unknown default:
                return .cancelled
            }
        } catch {
            return .failed(error.localizedDescription)
        }
    }

    /// "Restore purchases": syncs with the App Store, then re-reads entitlements.
    func restore() async -> Bool {
        try? await StoreKit.AppStore.sync()
        await refresh()
        return isPro
    }
}

extension Product {
    /// "חודש" / "שנה" for the plan's renewal period.
    var periodLabel: String {
        guard let p = subscription?.subscriptionPeriod else { return "" }
        switch p.unit {
        case .year: return p.value == 1 ? "שנה" : "\(p.value) שנים"
        case .month: return p.value == 1 ? "חודש" : "\(p.value) חודשים"
        case .week: return p.value == 1 ? "שבוע" : "\(p.value) שבועות"
        case .day: return p.value == 1 ? "יום" : "\(p.value) ימים"
        @unknown default: return ""
        }
    }

    /// The free-trial length ("7 ימים"), when the plan has one.
    var trialLabel: String? {
        guard let offer = subscription?.introductoryOffer, offer.paymentMode == .freeTrial else { return nil }
        let p = offer.period
        switch p.unit {
        case .day: return "\(p.value) ימים"
        case .week: return p.value == 1 ? "7 ימים" : "\(p.value * 7) ימים"
        case .month: return p.value == 1 ? "חודש" : "\(p.value) חודשים"
        case .year: return "שנה"
        @unknown default: return nil
        }
    }

    /// Yearly price spread over twelve months, for comparison.
    var monthlyEquivalent: String? {
        guard subscription?.subscriptionPeriod.unit == .year else { return nil }
        return (price / 12).formatted(priceFormatStyle)
    }
}
