import Foundation
import Observation
import WatchConnectivity
import WatchKit
import WidgetKit

/// The watch's copy of today (from the iPhone), with taps applied at once and sent to the iPhone.
@MainActor @Observable
final class WatchStore {
    static let shared = WatchStore()

    private(set) var day: WatchDay?
    private(set) var connected = false
    /// End of the rest after the last set marked here.
    var restUntil: Date?
    private var restTask: Task<Void, Never>?
    private let relay = Relay()

    init() {
        day = WatchDay.load()
        #if DEBUG
        if ProcessInfo.processInfo.arguments.contains("-sample") || day == nil && ProcessInfo.processInfo.environment["SIMULATOR_DEVICE_NAME"] != nil {
            day = .sample
            WatchDay.sample.save()
        }
        #endif
        relay.onDay = { [weak self] d in Task { @MainActor in self?.receive(d) } }
        relay.onReachable = { [weak self] r in Task { @MainActor in self?.connected = r } }
        relay.start()
    }

    private func receive(_ d: WatchDay) {
        let changed = d != day
        day = d
        d.save()
        if changed { WidgetCenter.shared.reloadAllTimelines() }
    }

    private func update(_ change: (inout WatchDay) -> Void) {
        guard var d = day else { return }
        change(&d)
        receive(d)
    }

    // MARK: Actions

    func smoke() {
        update { d in
            d.smokeToday = (d.smokeToday ?? 0) + 1
            d.smokeLast = Date()
        }
        relay.send(WatchMessage.make("smoke"))
        WKInterfaceDevice.current().play(.click)
    }

    func addWater(_ ml: Int) {
        update { $0.waterMl += ml }
        relay.send(WatchMessage.make("water", ml: ml))
        WKInterfaceDevice.current().play(.click)
    }

    func meal(_ id: String, skip: Bool = false) {
        update { d in
            guard let i = d.meals.firstIndex(where: { $0.id == id }) else { return }
            d.meals[i].done = !skip
            d.meals[i].skipped = skip
            if !skip { d.kcal += d.meals[i].kcal ?? 0 }
        }
        relay.send(WatchMessage.make(skip ? "meal_skipped" : "meal_eaten", id: id))
        WKInterfaceDevice.current().play(.success)
    }

    func setDone(_ row: WatchDay.Row) {
        update { d in
            guard let i = d.rows.firstIndex(where: { $0.id == row.id }) else { return }
            d.rows[i].done = min(d.rows[i].sets, d.rows[i].done + 1)
        }
        relay.send(WatchMessage.make("set_done", id: row.id))
        WKInterfaceDevice.current().play(.success)
        startRest(row.rest)
    }

    func startRest(_ seconds: Int) {
        restTask?.cancel()
        guard seconds > 0, day?.currentRow != nil else { restUntil = nil; return }
        let end = Date().addingTimeInterval(TimeInterval(seconds))
        restUntil = end
        restTask = Task { [weak self] in
            try? await Task.sleep(for: .seconds(seconds))
            guard !Task.isCancelled else { return }
            WKInterfaceDevice.current().play(.notification)
            self?.restUntil = nil
        }
    }

    func skipRest() { restTask?.cancel(); restUntil = nil }

    func finishWorkout(savedToHealth: Bool) {
        if savedToHealth { relay.send(WatchMessage.make("watch_workout")) }
        relay.send(WatchMessage.make("workout_finish"))
        update { $0.workoutDone = true }
        skipRest()
    }
}

/// WatchConnectivity lives off the main actor; it reports back through closures.
private final class Relay: NSObject, WCSessionDelegate, @unchecked Sendable {
    var onDay: ((WatchDay) -> Void)?
    var onReachable: ((Bool) -> Void)?

    func start() {
        guard WCSession.isSupported() else { return }
        WCSession.default.delegate = self
        WCSession.default.activate()
    }

    /// Right away when the iPhone is reachable; otherwise queued and delivered later (in order).
    func send(_ message: [String: Any]) {
        let s = WCSession.default
        guard s.activationState == .activated else { return }
        if s.isReachable {
            s.sendMessage(message, replyHandler: nil) { _ in s.transferUserInfo(message) }
        } else {
            s.transferUserInfo(message)
        }
    }

    private func read(_ context: [String: Any]) {
        if let data = context[WatchDay.contextKey] as? Data, let d = try? JSONDecoder().decode(WatchDay.self, from: data) { onDay?(d) }
    }

    func session(_ session: WCSession, activationDidCompleteWith state: WCSessionActivationState, error: Error?) {
        read(session.receivedApplicationContext)
        onReachable?(session.isReachable)
    }
    func session(_ session: WCSession, didReceiveApplicationContext context: [String: Any]) { read(context) }
    func sessionReachabilityDidChange(_ session: WCSession) { onReachable?(session.isReachable) }
}
