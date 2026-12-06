import SwiftUI

/// The weekly summary page: what improved, what was hard and what to try next week.
struct WeeklyReviewView: View {
    @Environment(AppStore.self) private var app
    @Environment(\.dismiss) private var dismiss
    var presentedAsSheet = false
    var enforceLowerBound = true
    @State private var week: WeekRange
    @State private var showPaywall = false
    /// Observable, so Home re-renders (and drops the prominent card) as soon as the latest summary is opened.
    @AppStorage(WeeklyReview.seenKey) private var seenWeek = ""

    init(week: WeekRange? = nil, presentedAsSheet: Bool = false, enforceLowerBound: Bool = true) {
        _week = State(initialValue: week ?? WeekRange.latestFinished())
        self.presentedAsSheet = presentedAsSheet
        self.enforceLowerBound = enforceLowerBound
    }

    var body: some View {
        let inp = WeekInputs.live(app)
        let r = WeeklyReview.build(inp, week: week)
        let latest = WeekRange.latestFinished()
        let earliest = WeeklyReview.earliestWeek(inp)
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                WeekSwitcher(week: $week, latest: latest, earliest: earliest, enforceLowerBound: enforceLowerBound, today: inp.today)
                if r.quality == .empty {
                    Card { EmptyState(icon: "calendar", title: "לא תועד כלום בשבוע הזה", text: "כשיתועדו ארוחות, אימונים או שתייה, הסיכום יתמלא כאן.") }
                } else {
                    content(r, isPro: inp.isPro)
                }
            }
            .padding(16)
        }
        .defaultScrollAnchor(Self.debugAnchor)
        .background(ScreenBackground())
        .navigationTitle("הסיכום השבועי")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            if presentedAsSheet { ToolbarItem(placement: .cancellationAction) { Button("סגירה") { dismiss() } } }
        }
        .sheet(isPresented: $showPaywall) { PaywallView(highlight: .coach) }
        .onAppear { markSeen(latest) }
        .onChange(of: week) { _, _ in markSeen(latest) }
    }

    /// Debug: `-weeklyAnchor center|bottom` opens the page scrolled, for screenshots of the lower sections.
    private static var debugAnchor: UnitPoint {
        #if DEBUG
        let a = ProcessInfo.processInfo.arguments
        if let i = a.firstIndex(of: "-weeklyAnchor"), i + 1 < a.count {
            if let y = Double(a[i + 1]) { return UnitPoint(x: 0.5, y: y) }
            return a[i + 1] == "bottom" ? .bottom : .center
        }
        #endif
        return .top
    }

    private func markSeen(_ latest: WeekRange) {
        if week == latest && seenWeek != week.start { seenWeek = week.start }
    }

    @ViewBuilder private func content(_ r: WeekReport, isPro: Bool) -> some View {
        HeroCard(eyebrow: "סיכום שבועי · \(week.label)", title: r.verdict, subtitle: r.verdictSub, symbol: r.symbol, pills: r.pills) { EmptyView() }

        if r.quality == .thin {
            banner("השבוע תועד רק ב\(r.stats.activeDays == 1 ? "יום אחד" : "-\(r.stats.activeDays) ימים"), אז הסיכום חלקי. מה שלא תועד לא נספר.")
        } else if r.isFirstWeek {
            banner("זה השבוע הראשון שמתועד, אז עוד אין למה להשוות. בשבוע הבא יופיעו גם השוואות.")
        } else if r.prev == nil {
            banner("בשבוע הקודם כמעט לא היה תיעוד, אז הפעם אין למה להשוות.")
        }

        LazyVGrid(columns: [GridItem(.flexible(), spacing: 10), GridItem(.flexible(), spacing: 10)], spacing: 10) {
            ForEach(r.tiles) { WeekTileView(tile: $0) }
        }

        Card {
            header("arrow.up.right.circle.fill", Theme.good, "מה השתפר")
            if r.wins.isEmpty {
                Text("השבוע עוד לא נמצא שיפור בולט, וזה בסדר. גם שבוע של החזקה הוא התקדמות.")
                    .font(.system(size: 15)).foregroundStyle(Theme.fg2).fixedSize(horizontal: false, vertical: true)
            }
            ForEach(Array(r.wins.enumerated()), id: \.element.id) { idx, w in
                if idx > 0 { Divider().overlay(Theme.line) }
                WeekInsightRow(insight: w, tint: Theme.good)
            }
        }

        Card {
            header("mountain.2.fill", Theme.carbs, "מה היה קשה")
            if r.verdict == "שבוע מאתגר" {
                Text("שבוע קשה הוא חלק מהדרך. הנה מה שאפשר לקחת ממנו.")
                    .font(.system(size: 14)).foregroundStyle(Theme.fg2).fixedSize(horizontal: false, vertical: true)
            }
            if r.struggles.isEmpty {
                if r.quality == .thin {
                    Text("אין מספיק נתונים כדי לדעת.").font(.system(size: 15)).foregroundStyle(Theme.fg2)
                } else {
                    HStack(spacing: 8) {
                        Image(systemName: "checkmark.circle.fill").foregroundStyle(Theme.good)
                        Text("לא היה משהו שבלט לרעה השבוע. כל הכבוד.").font(.system(size: 15)).foregroundStyle(Theme.fg2)
                    }
                }
            }
            ForEach(Array(r.struggles.enumerated()), id: \.element.id) { idx, s in
                if idx > 0 { Divider().overlay(Theme.line) }
                WeekInsightRow(insight: s, tint: Theme.carbs)
            }
        }

        if !r.tries.isEmpty {
            Card {
                header("target", Theme.lime, "מה לנסות בשבוע הבא")
                ForEach(Array(r.tries.enumerated()), id: \.element.id) { idx, t in
                    if idx > 0 { Divider().overlay(Theme.line) }
                    WeekTryRow(n: idx + 1, item: t)
                }
            }
        }

        SectionTitle("השבוע במבט")
        Card { WeekStrip(days: r.strip) }

        WeekCoachLink(isPro: isPro) {
            if isPro {
                Haptics.tap()
                PendingRoute.set("coach:checkin")
                NotificationCenter.default.post(name: PendingRoute.notification, object: nil)
                if presentedAsSheet { dismiss() }
            } else {
                showPaywall = true
            }
        }

        Text("הסיכום מחושב על המכשיר מתוך מה שתועד. ימים בלי תיעוד לא נספרים כאפס.")
            .font(.system(size: 12)).foregroundStyle(Theme.fg3).multilineTextAlignment(.center)
            .frame(maxWidth: .infinity).fixedSize(horizontal: false, vertical: true)
    }

    private func header(_ icon: String, _ color: Color, _ title: String) -> some View {
        HStack(spacing: 8) {
            Image(systemName: icon).foregroundStyle(color)
            Text(title).font(.system(size: 18, weight: .bold)).foregroundStyle(Theme.fg)
        }
        .accessibilityElement(children: .combine)
        .accessibilityAddTraits(.isHeader)
    }

    private func banner(_ text: String) -> some View {
        HStack(alignment: .top, spacing: 10) {
            Image(systemName: "info.circle").foregroundStyle(Theme.fg2)
            Text(text).font(.system(size: 14)).foregroundStyle(Theme.fg2).fixedSize(horizontal: false, vertical: true)
            Spacer(minLength: 0)
        }
        .padding(12)
        .background(Theme.s1, in: RoundedRectangle(cornerRadius: Theme.rControl, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: Theme.rControl, style: .continuous).stroke(Theme.line))
    }
}

// MARK: - Pieces

private struct WeekSwitcher: View {
    @Binding var week: WeekRange
    var latest: WeekRange
    var earliest: WeekRange?
    var enforceLowerBound: Bool
    var today: ISODate

    private var weeksBack: Int { Clock.daysBetween(week.start, latest.start) / 7 }
    private var canGoBack: Bool {
        if weeksBack >= 52 { return false }
        if enforceLowerBound { guard let e = earliest, week.start > e.start else { return false } }
        return true
    }
    private var canGoForward: Bool { week.start < latest.start }
    private var caption: String {
        if week.contains(today) { return "השבוע הנוכחי" }
        if week == latest { return "השבוע שהסתיים" }
        let k = weeksBack
        return k == 1 ? "לפני שבועיים" : "לפני \(k + 1) שבועות"
    }

    var body: some View {
        HStack {
            Button { Haptics.tap(); withAnimation(.snappy) { week = week.previous } } label: { Image(systemName: "chevron.right") }
                .buttonStyle(CircleIconStyle(size: 40)).accessibilityLabel("שבוע קודם")
                .disabled(!canGoBack).opacity(canGoBack ? 1 : 0.35)
            Spacer()
            VStack(spacing: 2) {
                Text("שבוע \(week.label)").font(.system(size: 17, weight: .semibold)).foregroundStyle(Theme.fg)
                Text(caption).font(.system(size: 13)).foregroundStyle(Theme.fg2)
            }
            .accessibilityElement(children: .combine)
            Spacer()
            Button { Haptics.tap(); withAnimation(.snappy) { week = week.next } } label: { Image(systemName: "chevron.left") }
                .buttonStyle(CircleIconStyle(size: 40)).accessibilityLabel("שבוע הבא")
                .disabled(!canGoForward).opacity(canGoForward ? 1 : 0.35)
        }
    }
}

private struct WeekTileView: View {
    var tile: WeekTile
    private var tint: Color {
        switch tile.tint {
        case .lime: return Theme.lime
        case .good: return Theme.good
        case .protein: return Theme.protein
        case .carbs: return Theme.carbs
        case .water: return Theme.water
        case .fg: return Theme.fg2
        }
    }
    private var deltaColor: Color { tile.deltaGood == true ? Theme.good : tile.deltaGood == false ? Theme.carbs : Theme.fg3 }
    private var arrow: String { tile.direction > 0 ? "arrow.up" : tile.direction < 0 ? "arrow.down" : "minus" }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack {
                Text(tile.title).font(.system(size: 14)).foregroundStyle(Theme.fg2).lineLimit(1).minimumScaleFactor(0.8)
                Spacer()
                Image(systemName: tile.icon).font(.system(size: 13, weight: .semibold)).foregroundStyle(tint)
            }
            Spacer(minLength: 12)
            HStack(alignment: .firstTextBaseline, spacing: 4) {
                Group {
                    if let n = Int(tile.value.replacingOccurrences(of: ",", with: "")) {
                        CountingText(value: Double(n), format: { He.int(Int($0.rounded())) })
                    } else {
                        Text(tile.value)
                    }
                }
                .font(.system(size: 30, weight: .semibold).monospacedDigit()).foregroundStyle(Theme.fg)
                .lineLimit(1).minimumScaleFactor(0.6)
                .environment(\.layoutDirection, .leftToRight)
                if !tile.unit.isEmpty { Text(tile.unit).font(.system(size: 13)).foregroundStyle(Theme.fg2) }
            }
            HStack(spacing: 4) {
                if let d = tile.delta {
                    if tile.direction != 0 { Image(systemName: arrow).font(.system(size: 10, weight: .bold)) }
                    Text(d).lineLimit(1).minimumScaleFactor(0.8)
                } else {
                    Text("אין השוואה")
                }
            }
            .font(.system(size: 12, weight: .medium))
            .foregroundStyle(tile.delta == nil ? Theme.fg3 : deltaColor)
            .padding(.top, 4)
        }
        .padding(14)
        .frame(maxWidth: .infinity, minHeight: 112, alignment: .leading)
        .background(LinearGradient(colors: [Theme.s2, Theme.s1], startPoint: .top, endPoint: .bottom),
                    in: RoundedRectangle(cornerRadius: 18, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 18, style: .continuous).stroke(.white.opacity(0.06)))
        .accessibilityElement(children: .combine)
    }
}

private struct WeekInsightRow: View {
    var insight: WeekInsight
    var tint: Color
    var body: some View {
        HStack(alignment: .top, spacing: 12) {
            Image(systemName: insight.icon).font(.system(size: 15, weight: .semibold)).foregroundStyle(tint)
                .frame(width: 32, height: 32).background(tint.opacity(0.15), in: Circle())
            VStack(alignment: .leading, spacing: 2) {
                Text(insight.text).font(.system(size: 15, weight: .semibold)).foregroundStyle(Theme.fg)
                    .fixedSize(horizontal: false, vertical: true)
                if let d = insight.detail {
                    Text(d).font(.system(size: 13)).foregroundStyle(Theme.fg2).fixedSize(horizontal: false, vertical: true)
                }
            }
            Spacer(minLength: 0)
        }
        .accessibilityElement(children: .combine)
    }
}

private struct WeekTryRow: View {
    var n: Int
    var item: WeekTry
    var body: some View {
        HStack(alignment: .top, spacing: 12) {
            Text("\(n)").font(.system(size: 13, weight: .bold)).foregroundStyle(Theme.limeInk)
                .frame(width: 26, height: 26).background(Theme.lime, in: Circle())
            VStack(alignment: .leading, spacing: 3) {
                Text(item.title).font(.system(size: 16, weight: .semibold)).foregroundStyle(Theme.fg)
                    .fixedSize(horizontal: false, vertical: true)
                Text(item.text).font(.system(size: 14)).foregroundStyle(Theme.fg2).fixedSize(horizontal: false, vertical: true)
            }
            Spacer(minLength: 0)
        }
        .accessibilityElement(children: .combine)
    }
}

private struct WeekStrip: View {
    var days: [WeekDayDot]
    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(spacing: 6) {
                ForEach(days) { d in
                    VStack(spacing: 6) {
                        marker(d).frame(width: 30, height: 30).opacity(d.future ? 0.35 : 1)
                        Text(Clock.weekdaysShort[Clock.weekday(d.date)]).font(.system(size: 12)).foregroundStyle(Theme.fg2)
                    }
                    .frame(maxWidth: .infinity)
                    .accessibilityElement(children: .ignore)
                    .accessibilityLabel(label(d))
                }
            }
            HStack(spacing: 12) {
                legend(Circle().fill(Theme.good), "אימון")
                legend(Circle().stroke(Theme.carbs, lineWidth: 2), "תוכנן ולא בוצע")
                legend(Circle().fill(Theme.s3), "מנוחה")
                legend(Circle().fill(Theme.s2).overlay(Circle().fill(Theme.fg3).frame(width: 3)), "תיעוד")
            }
            .font(.system(size: 11)).foregroundStyle(Theme.fg3)
            .accessibilityHidden(true)
        }
    }

    @ViewBuilder private func marker(_ d: WeekDayDot) -> some View {
        if d.trained {
            Circle().fill(Theme.good).overlay(Image(systemName: "checkmark").font(.system(size: 12, weight: .bold)).foregroundStyle(.white))
        } else if d.planned && !d.future {
            Circle().stroke(Theme.carbs, lineWidth: 2)
        } else if d.rest {
            Circle().fill(Theme.s3).overlay(Image(systemName: "moon.fill").font(.system(size: 11)).foregroundStyle(Theme.fg3))
        } else if d.planned {
            Circle().stroke(Theme.fg3, lineWidth: 1.5)
        } else if d.logged {
            Circle().fill(Theme.s2).overlay(Circle().fill(Theme.fg3).frame(width: 6))
        } else {
            Circle().stroke(Theme.line, style: StrokeStyle(lineWidth: 1.5, dash: [3]))
        }
    }

    private func legend<S: View>(_ shape: S, _ text: String) -> some View {
        HStack(spacing: 4) { shape.frame(width: 8, height: 8); Text(text) }
    }

    private func label(_ d: WeekDayDot) -> String {
        let name = "יום \(Clock.weekdaysHe[Clock.weekday(d.date)])"
        if d.trained { return "\(name): אימון" }
        if d.planned && !d.future { return "\(name): אימון שתוכנן ולא בוצע" }
        if d.rest { return "\(name): מנוחה" }
        if d.future { return "\(name): עוד לא הגיע" }
        return d.logged ? "\(name): יש תיעוד" : "\(name): בלי תיעוד"
    }
}

private struct WeekCoachLink: View {
    var isPro: Bool
    var action: () -> Void
    var body: some View {
        Button(action: action) {
            HStack(spacing: 14) {
                CoachOrb(size: 40)
                VStack(alignment: .leading, spacing: 2) {
                    HStack(spacing: 6) {
                        Text("רוצה מבט מעמיק יותר?").font(.system(size: 16, weight: .semibold)).foregroundStyle(Theme.fg)
                        if !isPro {
                            Text("PRO").font(.system(size: 10, weight: .bold)).foregroundStyle(Theme.limeInk)
                                .padding(.horizontal, 6).padding(.vertical, 2).background(Theme.lime, in: Capsule())
                        }
                    }
                    Text(isPro ? "המאמן יעבור על השבוע ויציע התאמות לתוכנית" : "המאמן האישי ב-Pro עובר על השבוע ומציע התאמות")
                        .font(.system(size: 13)).foregroundStyle(Theme.fg2).fixedSize(horizontal: false, vertical: true)
                }
                Spacer()
                Image(systemName: "chevron.left").foregroundStyle(Theme.fg3)
            }
            .padding(14)
            .background(Theme.s1, in: RoundedRectangle(cornerRadius: Theme.rCard, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: Theme.rCard, style: .continuous).stroke(Theme.lime.opacity(0.25)))
        }
        .buttonStyle(.plain)
    }
}

// MARK: - Entry cards

/// The weekly summary on the home screen: prominent (crimson) when fresh, compact afterwards.
struct WeeklyHomeCard: View {
    let report: WeekReport
    let prominent: Bool

    var body: some View {
        if prominent {
            HStack(spacing: 14) {
                Image(systemName: "calendar.badge.checkmark").font(.system(size: 22)).foregroundStyle(.white)
                    .frame(width: 44, height: 44)
                    .background(.white.opacity(0.14), in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                VStack(alignment: .leading, spacing: 3) {
                    Text("הסיכום השבועי מוכן").font(.system(size: 17, weight: .bold)).foregroundStyle(.white)
                    Text(report.verdictSub.isEmpty ? report.verdict : "\(report.verdict) · \(report.verdictSub)")
                        .font(.system(size: 13)).foregroundStyle(.white.opacity(0.75)).lineLimit(2)
                }
                Spacer(minLength: 0)
                Image(systemName: "chevron.left").foregroundStyle(.white.opacity(0.6))
            }
            .padding(16)
            .background(LinearGradient(colors: [Color(hex: 0x7a0f19), Color(hex: 0x3a0a10), Color(hex: 0x161214)],
                                       startPoint: .topTrailing, endPoint: .bottomLeading),
                        in: RoundedRectangle(cornerRadius: Theme.rCard, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: Theme.rCard, style: .continuous).stroke(.white.opacity(0.08)))
            .cardMotion()
        } else {
            Card {
                HStack(spacing: 12) {
                    Image(systemName: "calendar.badge.checkmark").font(.system(size: 20, weight: .semibold)).foregroundStyle(Theme.lime)
                    VStack(alignment: .leading, spacing: 2) {
                        Text("הסיכום השבועי").font(.system(size: 15, weight: .semibold)).foregroundStyle(Theme.fg)
                        Text("\(report.week.label) · \(report.verdict)").font(.system(size: 13)).foregroundStyle(Theme.fg2)
                    }
                    Spacer()
                    Image(systemName: "chevron.left").foregroundStyle(Theme.fg3)
                }
            }
        }
    }
}

/// Entry to the weekly summary on the progress tab.
struct WeeklyEntryCard: View {
    let report: WeekReport?
    var body: some View {
        HStack(spacing: 14) {
            Image(systemName: "calendar.badge.checkmark").font(.system(size: 26)).foregroundStyle(Theme.lime)
                .frame(width: 48, height: 48).background(Theme.lime.opacity(0.14), in: RoundedRectangle(cornerRadius: 14, style: .continuous))
            VStack(alignment: .leading, spacing: 2) {
                Text("הסיכום השבועי").font(.system(size: 17, weight: .bold)).foregroundStyle(Theme.fg)
                Text(report.flatMap { $0.quality == .empty ? nil : "\($0.week.label) · \($0.verdict)" } ?? "מה השתפר, מה היה קשה ומה לנסות")
                    .font(.system(size: 13)).foregroundStyle(Theme.fg2)
            }
            Spacer()
            Image(systemName: "chevron.left").foregroundStyle(Theme.fg3)
        }
        .padding(14)
        .background(Theme.s1, in: RoundedRectangle(cornerRadius: Theme.rCard, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: Theme.rCard, style: .continuous).stroke(Theme.line))
    }
}
