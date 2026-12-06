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
        if userInfo["supp_id"] != nil { c.categoryIdentifier = suppCategory }
        c.title = title
        c.body = "הגיע הזמן (נדחה ב-\(minutes) דקות)"
        c.sound = .default
        let t = UNTimeIntervalNotificationTrigger(timeInterval: TimeInterval(minutes * 60), repeats: false)
        UNUserNotificationCenter.current().add(UNNotificationRequest(identifier: "snooze-\(UUID().uuidString)", content: c, trigger: t))
    }

    private struct Item {
        var date: Date; var id: String; var title: String; var body: String
        var mealId: ID? = nil; var suppId: String? = nil; var day: ISODate? = nil
        /// Opens a screen when tapped (PendingRoute), e.g. "weekly".
        var route: String? = nil
    }

    static let mealCategory = "MEAL"
    static let suppCategory = "SUPP"

    /// "אכלתי" / "דחה ב-15 דקות" / "דילגתי" on meal reminders (long-press or pull down the banner).
    static func registerCategories() {
        let eaten = UNNotificationAction(identifier: "EAT", title: "אכלתי", options: [], icon: UNNotificationActionIcon(systemImageName: "checkmark"))
        let snooze = UNNotificationAction(identifier: "SNOOZE", title: "הזכר לי בעוד 15 דקות", options: [], icon: UNNotificationActionIcon(systemImageName: "clock"))
        let skip = UNNotificationAction(identifier: "SKIP", title: "דילגתי", options: [.destructive], icon: UNNotificationActionIcon(systemImageName: "xmark"))
        let took = UNNotificationAction(identifier: "TAKE", title: "לקחתי", options: [], icon: UNNotificationActionIcon(systemImageName: "checkmark"))
        UNUserNotificationCenter.current().setNotificationCategories([
            UNNotificationCategory(identifier: mealCategory, actions: [eaten, snooze, skip], intentIdentifiers: []),
            UNNotificationCategory(identifier: suppCategory, actions: [took, snooze], intentIdentifiers: []),
        ])
    }

    nonisolated(unsafe) private static var chain: Task<Void, Never>?

    /// Rebuilds every scheduled notification from the current data. Runs one at a time:
    /// two overlapping rebuilds would remove each other's requests.
    static func reschedule(_ s: Snapshot) async {
        let previous = chain
        let t = Task { await previous?.value; await rebuild(s) }
        chain = t
        await t.value
    }

    private static func rebuild(_ s: Snapshot) async {
        let center = UNUserNotificationCenter.current()
        guard await isAuthorized(), let profile = s.profile else { return }
        let pending = await center.pendingNotificationRequests().map(\.identifier).filter { $0.hasPrefix("plan-") }
        center.removePendingNotificationRequests(withIdentifiers: pending)

        for it in planned(s, profile: profile, now: Date()) {
            let c = UNMutableNotificationContent()
            c.title = it.title
            c.body = it.body
            c.sound = .default
            if let suppId = it.suppId, let day = it.day {
                c.categoryIdentifier = suppCategory
                c.userInfo = ["supp_id": suppId, "date": day]
                c.interruptionLevel = .timeSensitive
            } else if let mealId = it.mealId, let day = it.day {
                c.categoryIdentifier = mealCategory
                c.userInfo = ["meal_id": mealId, "date": day]
                c.interruptionLevel = .timeSensitive
            } else if let route = it.route {
                c.userInfo = ["route": route]
            }
            let comps = Clock.calendar.dateComponents([.year, .month, .day, .hour, .minute], from: it.date)
            try? await center.add(UNNotificationRequest(identifier: it.id, content: c, trigger: UNCalendarNotificationTrigger(dateMatching: comps, repeats: false)))
        }
    }

    #if DEBUG
    /// What would be scheduled now, without touching the notification center (works without permission).
    static func preview(_ s: Snapshot) -> [(id: String, title: String, body: String, date: Date)] {
        guard let profile = s.profile else { return [] }
        return planned(s, profile: profile, now: Date()).map { ($0.id, $0.title, $0.body, $0.date) }
    }
    #endif

    /// Every reminder due in the next three days, capped at the system limit.
    private static func planned(_ s: Snapshot, profile: Profile, now: Date) -> [Item] {
        let prefs = profile.reminder_prefs
        var items: [Item] = []
        func quiet(_ d: Date) -> Bool { Clock.inWindow(Clock.nowMinutes(d), prefs.quiet_start, prefs.quiet_end) }

        for offset in 0..<3 {
            let day = Clock.addDays(Clock.today(), offset)
            let timeline = Schedule.timeline(s, date: day, now: now)
            // A busy day: softer workout reminders and no "did you eat?" follow-ups.
            let busy = s.busyMinutes(day)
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
                    if prefs.meal_followup_min > 0, busy == nil {
                        let follow = d.addingTimeInterval(TimeInterval(prefs.meal_followup_min * 60))
                        if follow > now, !quiet(follow) {
                            items.append(Item(date: follow, id: "plan-\(day)-\(it.key)-follow", title: "אכלת \(it.title)?",
                                              body: "סמן כדי שהיומן והיעדים יישארו מדויקים.", mealId: meal.id, day: day))
                        }
                    }
                } else if it.kind == .workout, d > now, prefs.isOn("workout") {
                    if let m = busy {
                        items.append(Item(date: d, id: "plan-\(day)-\(it.key)", title: "יום עמוס: \(m) דקות מספיקות",
                                          body: "\(it.title) בגרסה קצרה · גם אימון קצר נספר"))
                    } else {
                        let pre = d.addingTimeInterval(-30 * 60)
                        if pre > now { items.append(Item(date: pre, id: "plan-\(day)-\(it.key)-pre", title: "אימון בעוד 30 דקות", body: "\(it.title), \(it.detail)")) }
                        items.append(Item(date: d, id: "plan-\(day)-\(it.key)", title: "זמן אימון: \(it.title)", body: it.detail))
                    }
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
        // Supplements: one reminder per dose not yet taken, ignoring quiet hours (the user chose the time).
        let supps = SupplementStore.list
        for offset in 0..<3 {
            let day = Clock.addDays(Clock.today(), offset)
            for sp in supps where sp.remind {
                let taken = Int(s.daily_habits.first { $0.date == day && $0.habit == sp.habitKey }?.value ?? 0)
                for (i, t) in sp.times.sorted().enumerated() where i >= taken {
                    let d = Clock.at(day, t)
                    if d > now {
                        items.append(Item(date: d, id: "plan-\(day)-supp-\(sp.id)-\(t)", title: "זמן ל\(sp.name)",
                                          body: sp.dose + (sp.times.count > 1 ? " · מנה \(i + 1) מתוך \(sp.times.count)" : ""),
                                          suppId: sp.id, day: day))
                    }
                }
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

        // The weekly summary: Saturday 21:00. Shabbat ends by about 20:50 at the latest in midsummer, so this is after it
        // all year in Israel. It gets a slot of its own outside the cap.
        var weekly: Item? = nil
        if prefs.isOn("weekly") {
            let today = Clock.today()
            var sat = Clock.addDays(today, 6 - Clock.weekday(today))       // this week's Saturday (today when Saturday)
            if Clock.at(sat, "21:00") <= now { sat = Clock.addDays(sat, 7) }
            var at = Clock.at(sat, "21:00")
            if quiet(at) {
                let alt = Clock.minutes(prefs.quiet_start) - 30
                at = alt >= 19 * 60 ? Clock.at(sat, Clock.hhmm(alt)) : .distantPast
            }
            // Only when the week being summarized has something in it. Rebuild runs after every change,
            // so it appears as soon as there is data.
            let ws = Clock.weekStart(sat)
            let active = s.nutrition_logs.contains { $0.date >= ws && $0.status == "eaten" && !($0.notes ?? "").hasPrefix("supp:") }
                || s.workout_sessions.contains { $0.date >= ws && $0.status == "completed" }
                || s.water_logs.contains { $0.date >= ws }
                || s.body_measurements.contains { $0.date >= ws }
            if active && at > now {
                weekly = Item(date: at, id: "plan-\(sat)-weekly", title: "הסיכום השבועי מוכן",
                              body: "מה השתפר, מה היה קשה ומה כדאי לנסות בשבוע הבא.", route: "weekly")
            }
        }
        return Array(items.sorted { $0.date < $1.date }.prefix(weekly == nil ? 60 : 59)) + (weekly.map { [$0] } ?? [])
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
        if let route = info["route"] as? String {
            PendingRoute.set(route)
            await MainActor.run { NotificationCenter.default.post(name: PendingRoute.notification, object: nil) }
            return
        }
        if let suppId = info["supp_id"] as? String {
            switch response.actionIdentifier {
            case "TAKE": WidgetActionQueue.add("supp_taken", id: suppId)
            case "SNOOZE":
                Notifications.snooze(title: response.notification.request.content.title, minutes: 15, userInfo: info)
                return
            default: PendingRoute.set("supplements")
            }
            await MainActor.run { NotificationCenter.default.post(name: Self.applyNow, object: nil) }
            return
        }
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
