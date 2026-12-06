import MapKit
import SwiftUI

/// Live GPS card for a run: the route on a map, distance, pace and active time.
struct RunTrackerCard: View {
    var session: WorkoutSession
    @State private var tracker = RunTracker.shared
    @State private var camera: MapCameraPosition = .userLocation(fallback: .automatic)

    private var mine: Bool { tracker.sessionId == session.id }

    var body: some View {
        Card(padding: 0) {
            Map(position: $camera) {
                if mine, tracker.coordinates.count > 1 {
                    MapPolyline(coordinates: tracker.coordinates)
                        .stroke(Theme.lime, style: StrokeStyle(lineWidth: 5, lineCap: .round, lineJoin: .round))
                }
                UserAnnotation()
            }
            .mapStyle(.standard(elevation: .flat, emphasis: .muted, pointsOfInterest: .excludingAll))
            .mapControls { }
            .frame(height: 190)
            .clipShape(UnevenRoundedRectangle(topLeadingRadius: Theme.rCard, topTrailingRadius: Theme.rCard, style: .continuous))
            .allowsHitTesting(false)

            VStack(alignment: .leading, spacing: 12) {
                TimelineView(.periodic(from: .now, by: 1)) { tl in
                    HStack(spacing: 8) {
                        metric(mine ? RunStore.km(tracker.meters) : "0.00", "ק״מ", big: true)
                        metric(RunStore.pace(mine ? tracker.pace : nil), "קצב לק״מ")
                        metric(Clock.duration(Int(mine ? tracker.active(at: tl.date) : 0)), "זמן ריצה")
                    }
                }
                if mine, !tracker.splits.isEmpty {
                    ScrollView(.horizontal, showsIndicators: false) {
                        HStack(spacing: 6) {
                            ForEach(Array(tracker.splits.enumerated()), id: \.offset) { i, s in
                                Text("ק״מ \(i + 1) · \(RunStore.pace(s))").font(.system(size: 12, weight: .semibold).monospacedDigit())
                                    .padding(.horizontal, 10).padding(.vertical, 5).background(Theme.s3, in: Capsule())
                            }
                        }
                    }
                }
                if tracker.denied {
                    Text("אין גישה למיקום. אפשר לאשר בהגדרות ← FITFLOW ← מיקום.").font(.system(size: 13)).foregroundStyle(Theme.danger)
                    Button("פתיחת ההגדרות") { if let u = URL(string: UIApplication.openSettingsURLString) { UIApplication.shared.open(u) } }
                        .buttonStyle(.secondary)
                } else if mine && tracker.running {
                    Button { Haptics.tap(); tracker.pause() } label: { Label("השהיית המעקב", systemImage: "pause.fill") }.buttonStyle(.secondary)
                } else {
                    Button { Haptics.success(); tracker.start(session: session.id) } label: {
                        Label(mine ? "המשך מעקב" : "התחלת מעקב GPS", systemImage: "location.fill")
                    }
                    .buttonStyle(.primary)
                }
            }
            .padding(16)
        }
    }

    private func metric(_ value: String, _ label: String, big: Bool = false) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(value).font(.system(size: big ? 30 : 20, weight: .bold, design: .rounded).monospacedDigit())
                .foregroundStyle(big ? Theme.lime : Theme.fg).contentTransition(.numericText()).lineLimit(1).minimumScaleFactor(0.7)
            Text(label).font(.system(size: 12)).foregroundStyle(Theme.fg2)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

extension WorkoutSession {
    /// Runs get the GPS card: a free run, or a plan day with running in it.
    func isRun(_ data: Snapshot) -> Bool {
        if name.contains("ריצ") { return true }
        guard let day = workout_day_id else { return false }
        return data.dayExercises(day).contains { data.exercise($0.exercise_id)?.name_he.contains("ריצ") == true }
    }
}
