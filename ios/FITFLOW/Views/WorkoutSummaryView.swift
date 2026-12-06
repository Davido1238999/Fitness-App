import MapKit
import SwiftUI

/// Shown right after a workout is saved: confetti, what was done, records, how it
/// compares with last time, and a card to share.
struct WorkoutSummaryView: View {
    @Environment(AppStore.self) private var app
    @Environment(\.dismiss) private var dismiss
    var sessionId: ID
    @State private var shareImage: Image?

    var body: some View {
        if let s = app.data.workout_sessions.first(where: { $0.id == sessionId }) {
            let info = Summary(s, app.data)
            ZStack(alignment: .top) {
                ScrollView {
                    VStack(spacing: 16) {
                        hero(info)
                        if let p = FlexStore.plan(for: s.id) {
                            Label("גרסה קצרה של \(p.estMinutes) דק׳. נספר כאימון בסיכום השבועי.", systemImage: "timer")
                                .font(.system(size: 13)).foregroundStyle(Theme.fg2).multilineTextAlignment(.center)
                        }
                        stats(info)
                        if let route = info.run, route.points.count > 1 { routeCard(route) }
                        if !info.prs.isEmpty { prsCard(info) }
                        if let cmp = info.comparison { compareCard(cmp) }
                    }
                    .padding(16)
                    .padding(.bottom, 90)
                }
                Confetti().allowsHitTesting(false)
            }
            .background(ScreenBackground())
            .safeAreaInset(edge: .bottom) {
                HStack(spacing: 10) {
                    if let shareImage {
                        ShareLink(item: shareImage, preview: SharePreview(info.title, image: shareImage)) {
                            Label("שיתוף", systemImage: "square.and.arrow.up")
                        }
                        .buttonStyle(.secondary)
                    }
                    Button("סגירה") { dismiss() }.buttonStyle(.primary)
                }
                .padding(.horizontal, 16).padding(.vertical, 10)
                .background(.ultraThinMaterial)
            }
            .onAppear {
                Haptics.success()
                let r = ImageRenderer(content: ShareCard(info: info).environment(\.layoutDirection, .rightToLeft))
                r.scale = 3
                if let ui = r.uiImage { shareImage = Image(uiImage: ui) }
            }
            .presentationDragIndicator(.visible)
        }
    }

    // MARK: Sections

    private func hero(_ i: Summary) -> some View {
        VStack(spacing: 8) {
            Image(systemName: i.prs.isEmpty ? "flag.checkered" : "trophy.fill")
                .font(.system(size: 44, weight: .bold)).foregroundStyle(Theme.limeInk)
                .frame(width: 92, height: 92).background(Theme.lime, in: Circle())
                .shadow(color: Theme.lime.opacity(0.5), radius: 20)
                .modifier(PopIn())
            Text(i.prs.isEmpty ? "כל הכבוד!" : "שיא חדש!").font(.system(size: 30, weight: .heavy))
            Text(i.title).font(.system(size: 17)).foregroundStyle(Theme.fg2)
        }
        .frame(maxWidth: .infinity)
        .padding(.top, 24)
    }

    private func stats(_ i: Summary) -> some View {
        LazyVGrid(columns: [GridItem(.flexible(), spacing: 10), GridItem(.flexible(), spacing: 10)], spacing: 10) {
            ForEach(i.tiles, id: \.label) { t in
                VStack(alignment: .leading, spacing: 4) {
                    CountingText(value: t.value, format: t.format)
                        .font(.system(size: 28, weight: .bold, design: .rounded).monospacedDigit()).foregroundStyle(t.color)
                    Text(t.label).font(.system(size: 13)).foregroundStyle(Theme.fg2)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(14)
                .background(Theme.s1, in: RoundedRectangle(cornerRadius: Theme.rCard, style: .continuous))
                .overlay(RoundedRectangle(cornerRadius: Theme.rCard, style: .continuous).stroke(Theme.line))
            }
        }
    }

    private func routeCard(_ r: RunRecord) -> some View {
        Card(padding: 0) {
            Map(initialPosition: .automatic) {
                MapPolyline(coordinates: r.points.map { .init(latitude: $0.lat, longitude: $0.lon) })
                    .stroke(Theme.lime, style: StrokeStyle(lineWidth: 5, lineCap: .round, lineJoin: .round))
            }
            .mapStyle(.standard(emphasis: .muted, pointsOfInterest: .excludingAll))
            .frame(height: 200)
            .clipShape(RoundedRectangle(cornerRadius: Theme.rCard, style: .continuous))
            .allowsHitTesting(false)
        }
    }

    private func prsCard(_ i: Summary) -> some View {
        Card {
            SectionTitle("שיאים באימון הזה")
            ForEach(i.prs, id: \.self) { p in
                HStack { Image(systemName: "trophy.fill").foregroundStyle(Theme.lime); Text(p).font(.system(size: 15)) }
            }
        }
    }

    private func compareCard(_ c: [(String, Double)]) -> some View {
        Card {
            SectionTitle("לעומת הפעם הקודמת")
            ForEach(c, id: \.0) { label, pct in
                HStack {
                    Text(label).font(.system(size: 15))
                    Spacer()
                    Label("\(pct >= 0 ? "+" : "")\(Int(pct.rounded()))%", systemImage: pct >= 0 ? "arrow.up.right" : "arrow.down.right")
                        .font(.system(size: 15, weight: .semibold).monospacedDigit())
                        .foregroundStyle(pct >= 0 ? Theme.lime : Theme.carbs)
                }
            }
        }
    }
}

// MARK: - What the summary shows

struct Summary {
    struct Tile { var value: Double; var label: String; var color: Color; var format: (Double) -> String }

    var title: String
    var tiles: [Tile] = []
    var prs: [String] = []
    var comparison: [(String, Double)]?
    var run: RunRecord?
    var date: String

    init(_ s: WorkoutSession, _ data: Snapshot) {
        title = s.name
        date = Clock.shortHe(s.date)
        let sets = data.workout_sets.filter { $0.session_id == s.id }
        let start = Clock.parseISO(s.started_at) ?? Date()
        let end = s.ended_at.flatMap(Clock.parseISO) ?? Date()
        let seconds = max(0, end.timeIntervalSince(start))
        run = RunStore.load(s.id)
        let volume = sets.reduce(0) { $0 + $1.weight_kg * Double($1.reps) }
        let timed = sets.contains { $0.weight_kg == 0 } && volume == 0

        tiles.append(Tile(value: seconds, label: "משך האימון", color: Theme.fg) { Clock.duration(Int($0)) })
        if let run, run.meters > 0 {
            tiles.append(Tile(value: run.meters, label: "ק״מ", color: Theme.lime) { RunStore.km($0) })
            tiles.append(Tile(value: Double(run.pace ?? 0), label: "קצב ממוצע לק״מ", color: Theme.fg) { RunStore.pace(Int($0)) })
            tiles.append(Tile(value: Double(run.splits.count), label: "קילומטרים שלמים", color: Theme.fg) { "\(Int($0))" })
        } else if timed {
            tiles.append(Tile(value: Double(sets.reduce(0) { $0 + $1.reps }), label: "זמן פעיל", color: Theme.lime) { Segment.clock(Int($0)) })
            tiles.append(Tile(value: Double(sets.count), label: "קטעים", color: Theme.fg) { "\(Int($0))" })
        } else {
            tiles.append(Tile(value: Double(sets.count), label: "סטים", color: Theme.lime) { "\(Int($0))" })
            tiles.append(Tile(value: volume, label: "ק״ג נפח", color: Theme.fg) { Int($0).formatted() })
            tiles.append(Tile(value: Double(Set(sets.map(\.exercise_id)).count), label: "תרגילים", color: Theme.fg) { "\(Int($0))" })
        }

        let setIds = Set(sets.map(\.id))
        prs = data.personal_records.filter { $0.set_id.map(setIds.contains) == true }.map { p in
            "\(data.exercise(p.exercise_id)?.name_he ?? ""): \(Training.prLabel(p.kind)) \(p.value.clean)"
        }

        // The last finished session of the same plan day (or the same name).
        let previous = data.workout_sessions
            .filter { $0.id != s.id && $0.status == "completed" && $0.started_at < s.started_at
                && ((s.workout_day_id != nil && $0.workout_day_id == s.workout_day_id) || $0.name == s.name)
                // A short version is compared only with short versions.
                && FlexStore.isFlex($0.id) == FlexStore.isFlex(s.id) }
            .max { $0.started_at < $1.started_at }
        if let p = previous {
            let pSets = data.workout_sets.filter { $0.session_id == p.id }
            let pVolume = pSets.reduce(0) { $0 + $1.weight_kg * Double($1.reps) }
            var c: [(String, Double)] = []
            if volume > 0, pVolume > 0 { c.append(("נפח", (volume / pVolume - 1) * 100)) }
            if let a = run?.meters, let b = RunStore.load(p.id)?.meters, a > 0, b > 0 { c.append(("מרחק", (a / b - 1) * 100)) }
            if let a = run?.pace, let b = RunStore.load(p.id)?.pace, a > 0 { c.append(("קצב (מהירות)", (Double(b) / Double(a) - 1) * 100)) }
            if !pSets.isEmpty { c.append((timed ? "קטעים" : "סטים", (Double(sets.count) / Double(pSets.count) - 1) * 100)) }
            comparison = c.isEmpty ? nil : c
        }
    }
}

// MARK: - Share card

private struct ShareCard: View {
    var info: Summary
    var body: some View {
        VStack(alignment: .leading, spacing: 18) {
            Text("FITFLOW").font(.system(size: 22, weight: .heavy)).foregroundStyle(Theme.lime)
            Text(info.title).font(.system(size: 30, weight: .bold)).foregroundStyle(Theme.fg)
            Text(info.date).font(.system(size: 16)).foregroundStyle(Theme.fg2)
            ForEach(info.tiles, id: \.label) { t in
                HStack(alignment: .firstTextBaseline) {
                    Text(t.format(t.value)).font(.system(size: 34, weight: .bold, design: .rounded).monospacedDigit()).foregroundStyle(t.color)
                    Text(t.label).font(.system(size: 16)).foregroundStyle(Theme.fg2)
                }
            }
            if let p = info.prs.first {
                Label(p, systemImage: "trophy.fill").font(.system(size: 16, weight: .semibold)).foregroundStyle(Theme.limeInk)
                    .padding(.horizontal, 14).padding(.vertical, 8).background(Theme.lime, in: Capsule())
            }
        }
        .padding(32)
        .frame(width: 360, alignment: .leading)
        .background(LinearGradient(colors: [Theme.s2, .black], startPoint: .top, endPoint: .bottom))
    }
}

// MARK: - Motion

private struct PopIn: ViewModifier {
    @State private var on = false
    func body(content: Content) -> some View {
        content.scaleEffect(on ? 1 : 0.3).rotationEffect(.degrees(on ? 0 : -30)).opacity(on ? 1 : 0)
            .onAppear { withAnimation(.spring(duration: 0.7, bounce: 0.5).delay(0.1)) { on = true } }
    }
}

/// A short burst of confetti, drawn in one Canvas; stops after a few seconds.
private struct Confetti: View {
    private struct Piece { var x: Double; var vx: Double; var vy: Double; var spin: Double; var color: Color; var w: Double; var h: Double }
    @State private var start = Date()
    @State private var pieces: [Piece] = (0..<90).map { _ in
        Piece(x: .random(in: 0.2...0.8), vx: .random(in: -0.35...0.35), vy: .random(in: -1.3 ... -0.6), spin: .random(in: -8...8),
              color: [Theme.lime, Theme.water, Theme.carbs, Theme.fat, Theme.protein, .white].randomElement()!,
              w: .random(in: 6...10), h: .random(in: 10...16))
    }
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        TimelineView(.animation(minimumInterval: 1.0 / 60, paused: reduceMotion || Date().timeIntervalSince(start) > 4)) { tl in
            Canvas { ctx, size in
                let t = tl.date.timeIntervalSince(start)
                guard t < 4 else { return }
                for p in pieces {
                    let x = (p.x + p.vx * t) * size.width
                    let y = size.height * 0.25 + (p.vy * t + 0.9 * t * t) * size.height * 0.5
                    var c = ctx
                    c.opacity = max(0, 1 - t / 4)
                    c.translateBy(x: x, y: y)
                    c.rotate(by: .radians(p.spin * t))
                    c.fill(Path(CGRect(x: -p.w / 2, y: -p.h / 2, width: p.w, height: p.h)), with: .color(p.color))
                }
            }
        }
        .ignoresSafeArea()
    }
}
