import Foundation
import UserNotifications

/// Local notifications built from the plan. They fire even when the app is closed.
/// iOS keeps at most 64 pending requests, so only the next few days are scheduled.
enum Notifications {
    static func requestPermission() async -> Bool {
        (try? await UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound, .badge])) ?? false
    }

    static func isAuthorized() async -> Bool {
        let s = await UNUserNotificationCenter.current().notificationSettings()
        return s.authorizationStatus == .authorized || s.authorizationStatus == .provisional
    }

    static func snooze(title: String, minutes: Int) {
        let c = UNMutableNotificationContent()
        c.title = title
        c.body = "הגיע הזמן (נדחה ב-\(minutes) דקות)"
        c.sound = .default
        let t = UNTimeIntervalNotificationTrigger(timeInterval: TimeInterval(minutes * 60), repeats: false)
        UNUserNotificationCenter.current().add(UNNotificationRequest(identifier: "snooze-\(UUID().uuidString)", content: c, trigger: t))
    }

    private struct Item { var date: Date; var id: String; var title: String; var body: String }

    /// Rebuilds every scheduled notification from the current data.
    static func reschedule(_ s: Snapshot) async {
        let center = UNUserNotificationCenter.current()
        guard await isAuthorized(), let profile = s.profile else { return }
        let prefs = profile.reminder_prefs
        let pending = await center.pendingNotificationRequests().map(\.identifier).filter { $0.hasPrefix("plan-") }
        center.removePendingNotificationRequests(withIdentifiers: pending)

        let now = Date()
        var items: [Item] = []
        func quiet(_ d: Date) -> Bool { Clock.inWindow(Clock.nowMinutes(d), prefs.quiet_start, prefs.quiet_end) }

        for offset in 0..<3 {
            let day = Clock.addDays(Clock.today(), offset)
            let timeline = Schedule.timeline(s, date: day, now: now)
            for it in timeline where it.status != .done && it.status != .skipped {
                guard let t = it.time else { continue }
                let d = Clock.at(day, t)
                guard d > now else { continue }
                if it.kind == .meal, prefs.isOn("meal") {
                    items.append(Item(date: d, id: "plan-\(day)-\(it.key)", title: it.title, body: it.detail))
                } else if it.kind == .workout, prefs.isOn("workout") {
                    let pre = d.addingTimeInterval(-30 * 60)
                    if pre > now { items.append(Item(date: pre, id: "plan-\(day)-\(it.key)-pre", title: "אימון בעוד 30 דקות", body: "\(it.title), \(it.detail)")) }
                    items.append(Item(date: d, id: "plan-\(day)-\(it.key)", title: "זמן אימון: \(it.title)", body: it.detail))
                }
            }
            if prefs.isOn("water"), prefs.water_interval_min >= 30 {
                var m = Clock.minutes(prefs.quiet_end) + prefs.water_interval_min
                while m < 24 * 60 {
                    let d = Clock.at(day, Clock.hhmm(m))
                    if d > now && !quiet(d) { items.append(Item(date: d, id: "plan-\(day)-water-\(m)", title: "שתייה", body: "כוס מים?")) }
                    m += prefs.water_interval_min
                }
            }
            if prefs.isOn("weigh_in"), Clock.weekday(day) == prefs.weigh_in_weekday {
                let d = Clock.at(day, prefs.weigh_in_time)
                if d > now { items.append(Item(date: d, id: "plan-\(day)-weigh", title: "שקילה שבועית", body: "על בטן ריקה, אחרי השירותים.")) }
            }
            if prefs.isOn("rest") {
                let d = Clock.at(day, Clock.hhmm(Clock.minutes(prefs.quiet_start) - 30))
                if d > now { items.append(Item(date: d, id: "plan-\(day)-rest", title: "מתכוננים לשינה", body: "חצי שעה לפני שעת השקט.")) }
            }
        }
        for r in s.reminders where r.enabled {
            for offset in 0..<3 {
                let day = Clock.addDays(Clock.today(), offset)
                guard r.days.isEmpty || r.days.contains(Clock.weekday(day)) else { continue }
                let d = Clock.at(day, r.time)
                if d > now { items.append(Item(date: d, id: "plan-\(day)-r-\(r.id)", title: r.title, body: Labels.reminder[r.type] ?? "")) }
            }
        }

        for it in items.sorted(by: { $0.date < $1.date }).prefix(60) {
            let c = UNMutableNotificationContent()
            c.title = it.title
            c.body = it.body
            c.sound = .default
            let comps = Clock.calendar.dateComponents([.year, .month, .day, .hour, .minute], from: it.date)
            try? await center.add(UNNotificationRequest(identifier: it.id, content: c, trigger: UNCalendarNotificationTrigger(dateMatching: comps, repeats: false)))
        }
    }
}
