import Foundation
import WatchConnectivity
import WidgetKit

/// Sends today's summary to the Apple Watch app and receives what was tapped there.
/// Watch actions go through the same queue as widget taps (applied by AppStore.applyWidgetActions).
final class WatchBridge: NSObject, WCSessionDelegate {
    static let shared = WatchBridge()
    private var pending: WatchDay?

    func start() {
        guard WCSession.isSupported() else { return }
        WCSession.default.delegate = self
        WCSession.default.activate()
    }

    func send(_ s: WidgetSummary) {
        let day = WatchDay(s.withQueuedActions())
        guard WCSession.isSupported() else { return }
        let session = WCSession.default
        guard session.activationState == .activated else { pending = day; return }
        guard session.isPaired, session.isWatchAppInstalled, let data = try? JSONEncoder().encode(day) else { return }
        try? session.updateApplicationContext([WatchDay.contextKey: data])
    }

    // MARK: WCSessionDelegate

    func session(_ session: WCSession, activationDidCompleteWith state: WCSessionActivationState, error: Error?) {
        if state == .activated, let day = pending, let data = try? JSONEncoder().encode(day), session.isWatchAppInstalled {
            pending = nil
            try? session.updateApplicationContext([WatchDay.contextKey: data])
        }
    }
    func sessionDidBecomeInactive(_ session: WCSession) {}
    func sessionDidDeactivate(_ session: WCSession) { session.activate() }

    func session(_ session: WCSession, didReceiveMessage message: [String: Any], replyHandler: @escaping ([String: Any]) -> Void) {
        handle(message)
        replyHandler(["ok": true])
    }
    func session(_ session: WCSession, didReceiveMessage message: [String: Any]) { handle(message) }
    func session(_ session: WCSession, didReceiveUserInfo userInfo: [String: Any] = [:]) { handle(userInfo) }

    private func handle(_ m: [String: Any]) {
        guard let kind = m["kind"] as? String else { return }
        let id = m["id"] as? String ?? ""
        let at = (m["at"] as? Double).map { Date(timeIntervalSince1970: $0) } ?? Date()
        switch kind {
        case "water": WaterQueue.add(max(50, min(m["ml"] as? Int ?? 250, 2000)), at: at)
        case "meal_eaten", "meal_skipped", "set_done", "workout_finish": WidgetActionQueue.add(kind, id: id, at: at)
        case "smoke": SmokeStore.log(at: at)
        case "watch_workout":
            // The watch saved this workout to Apple Health with heart rate; the iPhone does not save it again.
            UserDefaults.standard.set(true, forKey: "fitflow.watchWorkout.\(m["date"] as? String ?? WatchDay.dayKey())")
        default: return
        }
        WidgetActionQueue.reloadWidgets()
        DispatchQueue.main.async { NotificationCenter.default.post(name: NotificationHandler.applyNow, object: nil) }
    }
}

extension WatchDay {
    init(_ s: WidgetSummary) {
        self.init(date: s.date, name: s.name, kcal: Int(s.kcal.rounded()), kcalTarget: s.kcalTarget.map { Int($0) },
                  protein: Int(s.protein.rounded()), proteinTarget: s.proteinTarget.map { Int($0) },
                  waterMl: s.waterMl, waterGoal: s.waterGoal ?? 2500,
                  meals: s.meals.compactMap { m in
                      m.id.map { Meal(id: $0, name: m.name, time: m.time, kcal: m.kcal, items: m.items ?? [], done: m.done, skipped: m.skipped ?? false) }
                  },
                  workoutName: s.workoutName, restDay: s.restDay, workoutDone: s.workoutDone,
                  rows: (s.workoutRows ?? []).map { Row(id: $0.id, name: $0.name, sets: $0.sets, reps: $0.reps, weight: $0.weight, rest: $0.rest, done: $0.done) },
                  coachTip: s.coachTip)
        let smoke = SmokeStore.state
        if smoke.enabled {
            smokeToday = smoke.count()
            smokeLimit = smoke.limit()
            smokeLast = smoke.last
        }
    }
}
