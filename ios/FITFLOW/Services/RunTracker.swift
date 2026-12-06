import CoreLocation
import Foundation
import Observation

/// One recorded run: distance, active time and the route, kept on the device per session.
struct RunRecord: Codable {
    struct Point: Codable {
        var lat: Double
        var lon: Double
        var t: Date
        var location: CLLocation { CLLocation(coordinate: .init(latitude: lat, longitude: lon), altitude: 0, horizontalAccuracy: 5, verticalAccuracy: -1, timestamp: t) }
    }
    var meters: Double
    var seconds: Int
    var points: [Point]
    var splits: [Int]   // seconds for each full kilometre

    /// Seconds per kilometre.
    var pace: Int? { meters >= 50 ? Int(Double(seconds) / (meters / 1000)) : nil }
}

enum RunStore {
    private static var dir: URL {
        let d = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0].appendingPathComponent("runs", isDirectory: true)
        try? FileManager.default.createDirectory(at: d, withIntermediateDirectories: true)
        return d
    }
    static func save(_ id: String, _ r: RunRecord) {
        try? JSONEncoder().encode(r).write(to: dir.appendingPathComponent("\(id).json"), options: .atomic)
    }
    static func load(_ id: String) -> RunRecord? {
        (try? Data(contentsOf: dir.appendingPathComponent("\(id).json"))).flatMap { try? JSONDecoder().decode(RunRecord.self, from: $0) }
    }

    static func pace(_ secPerKm: Int?) -> String {
        guard let p = secPerKm, p > 0, p < 3600 else { return "–:––" }
        return String(format: "%d:%02d", p / 60, p % 60)
    }
    static func km(_ m: Double) -> String { (m / 1000).formatted(.number.precision(.fractionLength(2))) }
}

/// GPS tracking for a run: distance, pace, route and a spoken split every kilometre.
/// Keeps running with the screen locked (background location).
@MainActor
@Observable
final class RunTracker: NSObject, CLLocationManagerDelegate {
    static let shared = RunTracker()

    private(set) var sessionId: String?
    private(set) var running = false
    private(set) var meters: Double = 0
    private(set) var points: [RunRecord.Point] = []
    private(set) var splits: [Int] = []
    private(set) var denied = false
    private(set) var accuracy: Double?
    /// Active time before the current stretch, plus when the current stretch began.
    private var banked: TimeInterval = 0
    private var resumedAt: Date?

    @ObservationIgnored private let manager = CLLocationManager()
    @ObservationIgnored private var last: CLLocation?

    override init() {
        super.init()
        manager.delegate = self
        manager.activityType = .fitness
        manager.desiredAccuracy = kCLLocationAccuracyBest
        manager.distanceFilter = 5
        manager.pausesLocationUpdatesAutomatically = false
    }

    func active(at date: Date = Date()) -> TimeInterval { banked + (resumedAt.map { date.timeIntervalSince($0) } ?? 0) }
    var pace: Int? { meters >= 50 ? Int(active() / (meters / 1000)) : nil }
    var coordinates: [CLLocationCoordinate2D] { points.map { .init(latitude: $0.lat, longitude: $0.lon) } }

    func start(session: String) {
        if sessionId != session {
            sessionId = session
            meters = 0; points = []; splits = []; banked = 0; last = nil
            if let saved = RunStore.load(session) {   // the app was closed mid-run
                meters = saved.meters; points = saved.points; splits = saved.splits; banked = TimeInterval(saved.seconds)
            }
        }
        switch manager.authorizationStatus {
        case .notDetermined: manager.requestWhenInUseAuthorization()
        case .denied, .restricted: denied = true; return
        default: break
        }
        denied = false
        manager.allowsBackgroundLocationUpdates = true
        manager.showsBackgroundLocationIndicator = true
        manager.startUpdatingLocation()
        running = true
        resumedAt = Date()
        last = nil
        Speaker.shared.say("מעקב ריצה התחיל")
    }

    func pause() {
        guard running else { return }
        banked = active()
        resumedAt = nil
        running = false
        manager.stopUpdatingLocation()
        persist()
        Speaker.shared.say("הריצה בהשהיה")
    }

    /// Ends tracking and returns what was recorded (nil if this session was not tracked).
    @discardableResult
    func finish(session: String) -> RunRecord? {
        guard sessionId == session else { return nil }
        if running { banked = active() }
        running = false
        resumedAt = nil
        manager.stopUpdatingLocation()
        manager.allowsBackgroundLocationUpdates = false
        let r = record
        RunStore.save(session, r)
        sessionId = nil
        return r
    }

    var record: RunRecord { RunRecord(meters: meters, seconds: Int(active()), points: points, splits: splits) }

    private func persist() { if let id = sessionId { RunStore.save(id, record) } }

    // MARK: CLLocationManagerDelegate

    nonisolated func locationManagerDidChangeAuthorization(_ m: CLLocationManager) {
        let status = m.authorizationStatus
        Task { @MainActor in
            denied = status == .denied || status == .restricted
            if running, status == .authorizedWhenInUse || status == .authorizedAlways { manager.startUpdatingLocation() }
        }
    }

    nonisolated func locationManager(_ m: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        Task { @MainActor in
            for loc in locations { add(loc) }
        }
    }

    private func add(_ loc: CLLocation) {
        accuracy = loc.horizontalAccuracy
        guard running, loc.horizontalAccuracy >= 0, loc.horizontalAccuracy < 30, abs(loc.timestamp.timeIntervalSinceNow) < 15 else { return }
        if let prev = last {
            let d = loc.distance(from: prev)
            // Ignore GPS jumps (faster than 12 m/s, about 2:20 per km).
            if d / max(loc.timestamp.timeIntervalSince(prev.timestamp), 0.5) > 12 { return }
            let before = Int(meters / 1000)
            meters += d
            if Int(meters / 1000) > before { split() }
        }
        last = loc
        points.append(.init(lat: loc.coordinate.latitude, lon: loc.coordinate.longitude, t: loc.timestamp))
        if points.count % 20 == 0 { persist() }
    }

    private func split() {
        let total = Int(active())
        let km = Int(meters / 1000)
        let sec = total - splits.reduce(0, +)
        splits.append(sec)
        Speaker.shared.say("קילומטר \(km). קצב \(sec / 60) דקות ו-\(sec % 60) שניות")
    }
}
