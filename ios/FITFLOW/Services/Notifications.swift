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

    static func snooze(title: String, minutes: Int, userInfo: [AnyHashable: Any] = [:]) {
        let c = UNMutableNotificationContent()
        c.userInfo = userInfo
        if userInfo["meal_id"] != nil { c.categoryIdentifier = mealCategory }
        c.title = title
        c.body = "הגיע הזמן (נדחה ב-\(minutes) דקות)"
        c.sound = .default
        let t = UNTimeIntervalNotificationTrigger(timeInterval: TimeInterval(minutes * 60), repeats: false)
        UNUserNotificationCenter.current().add(UNNotificationRequest(identifier: "snooze-\(UUID().uuidString)", content: c, trigger: t))
    }

    private struct Item {
        var date: Date; var id: String; var title: String; var body: String
        var mealId: ID? = nil; var day: ISODate? = nil
    }

    static let mealCategory = "MEAL"

    /// "אכלתי" / "דחה ב-15 דקות" / "דילגתי" on meal reminders (long-press or pull down the banner).
    static func registerCategories() {
        let eaten = UNNotificationAction(identifier: "EAT", title: "אכלתי", options: [], icon: UNNotificationActionIcon(systemImageName: "checkmark"))
        let snooze = UNNotificationAction(identifier: "SNOOZE", title: "הזכר לי בעוד 15 דקות", options: [], icon: UNNotificationActionIcon(systemImageName: "clock"))
        let skip = UNNotificationAction(identifier: "SKIP", title: "דילגתי", options: [.destructive], icon: UNNotificationActionIcon(systemImageName: "xmark"))
        UNUserNotificationCenter.current().setNotificationCategories([
            UNNotificationCategory(identifier: mealCategory, actions: [eaten, snooze, skip], intentIdentifiers: [])
        ])
    }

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
                if it.kind == .meal, let meal = it.meal, prefs.mealOn(meal.id) {
                    let lead = max(0, prefs.meal_lead_min)
                    let at = d.addingTimeInterval(TimeInterval(-lead * 60))
                    if at > now {
                        items.append(Item(date: at, id: "plan-\(day)-\(it.key)",
                                          title: lead > 0 ? "\(it.title) בעוד \(lead) דקות (\(t))" : "זמן ל\(it.title)",
                                          body: it.detail, mealId: meal.id, day: day))
                    }
                    if prefs.meal_followup_min > 0 {
                        let follow = d.addingTimeInterval(TimeInterval(prefs.meal_followup_min * 60))
                        if follow > now, !quiet(follow) {
                            items.append(Item(date: follow, id: "plan-\(day)-\(it.key)-follow", title: "אכלת \(it.title)?",
                                              body: "סמן כדי שהיומן והיעדים יישארו מדויקים.", mealId: meal.id, day: day))
                        }
                    }
                } else if it.kind == .workout, d > now, prefs.isOn("workout") {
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
            if let mealId = it.mealId, let day = it.day {
                c.categoryIdentifier = mealCategory
                c.userInfo = ["meal_id": mealId, "date": day]
                c.interruptionLevel = .timeSensitive
            }
            let comps = Clock.calendar.dateComponents([.year, .month, .day, .hour, .minute], from: it.date)
            try? await center.add(UNNotificationRequest(identifier: it.id, content: c, trigger: UNCalendarNotificationTrigger(dateMatching: comps, repeats: false)))
        }
    }
}

/// Handles taps on notification buttons. They can run while the app is closed (iOS starts
/// it in the background), so the choice goes through the same queue as widget taps.
final class NotificationHandler: NSObject, UNUserNotificationCenterDelegate {
    static let shared = NotificationHandler()
    static let applyNow = Notification.Name("fitflow.apply.queued")

    func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification) async -> UNNotificationPresentationOptions {
        [.banner, .list, .sound]
    }

    func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse) async {
        let info = response.notification.request.content.userInfo
        guard let mealId = info["meal_id"] as? String else { return }
        switch response.actionIdentifier {
        case "EAT": WidgetActionQueue.add("meal_eaten", id: mealId)
        case "SKIP": WidgetActionQueue.add("meal_skipped", id: mealId)
        case "SNOOZE":
            let title = response.notification.request.content.title
            Notifications.snooze(title: title.hasPrefix("אכלת") ? title : "תזכורת: \(title)", minutes: 15, userInfo: info)
            return
        default:
            PendingRoute.set("meals")
        }
        WidgetActionQueue.reloadWidgets()
        await MainActor.run { NotificationCenter.default.post(name: Self.applyNow, object: nil) }
    }
}
