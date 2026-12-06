#if DEBUG
import Foundation

/// Debug builds only: `-weeklyDump` logs the latest report (to check copy without screenshots),
/// `-weeklySelfTest` runs the engine against small fixtures.
enum WeeklyReviewDebug {
    @MainActor static func dump(_ app: AppStore) {
        let inp = WeekInputs.live(app)
        for week in [WeekRange.latestFinished(), WeekRange.latestFinished().previous] {
            let r = WeeklyReview.build(inp, week: week)
            NSLog("WEEKLY week=%@ quality=%@ first=%d verdict=%@ | sub=%@", week.label, "\(r.quality)", r.isFirstWeek ? 1 : 0, r.verdict, r.verdictSub)
            for t in r.tiles { NSLog("WEEKLY TILE %@ %@ %@ %@", t.title, t.value, t.unit, t.delta ?? "אין השוואה") }
            for w in r.wins { NSLog("WIN %@ | %@ | %@", w.id, w.text, w.detail ?? "") }
            for h in r.struggles { NSLog("HARD %@ | %@ | %@", h.id, h.text, h.detail ?? "") }
            for t in r.tries { NSLog("TRY %@ | %@", t.title, t.text) }
        }
    }

    // MARK: Self-test

    private static func profile() -> Profile {
        var p = Profile.fresh(id: "local", name: "בדיקה")
        p.calorie_target = 2000; p.protein_target_g = 160; p.water_goal_ml = 2500; p.goal = "fat_loss"
        p.created_at = "2026-10-01T08:00:00Z"
        return p
    }

    private static func inputs(_ d: Snapshot, today: ISODate = "2026-12-06", now: Int = 600) -> WeekInputs {
        WeekInputs(data: d, today: today, nowMinutes: now, focus: ["water", "workout", "steps", "veggies"], supplements: [],
                   smoke: nil, runKm: [:], isPro: false)
    }

    private static func plan(_ d: inout Snapshot, created: ISODateTime) {
        let plan = WorkoutPlan(id: "p1", user_id: "u", name: "תוכנית", is_active: true, is_template: false, source_text: nil, created_at: created)
        d.workout_plans = [plan]
        d.workout_days = [0, 2, 4].map { wd in
            WorkoutDay(id: "d\(wd)", user_id: "u", plan_id: "p1", weekday: wd, name: "יום \(wd)", muscle_groups: [], est_minutes: 50,
                       time: "18:00", is_rest: false, sort: wd)
        }
    }

    private static func session(_ date: ISODate, _ status: String = "completed") -> WorkoutSession {
        WorkoutSession(id: newID(), user_id: "u", workout_day_id: nil, name: "אימון", date: date, started_at: "\(date)T16:00:00Z",
                       ended_at: status == "completed" ? "\(date)T17:00:00Z" : nil, status: status, notes: nil)
    }

    private static func food(_ date: ISODate, kcal: Double, p: Double, notes: String? = nil) -> NutritionLog {
        let item = LoggedItem(name: "אוכל", quantity: 1, unit: "unit", grams: nil, macros: Macros(calories: kcal, protein_g: p, carbs_g: 0, fat_g: 0), source: .user)
        return NutritionLog(id: newID(), user_id: "u", date: date, meal_id: nil, status: "eaten", snoozed_until: nil, items: [item], notes: notes, logged_at: "\(date)T12:00:00Z")
    }

    private static func weigh(_ date: ISODate, _ kg: Double) -> BodyMeasurement {
        BodyMeasurement(id: newID(), user_id: "u", date: date, weight_kg: kg, body_fat_pct: nil, waist_cm: nil, chest_cm: nil, arm_cm: nil, thigh_cm: nil, notes: nil)
    }

    private static func water(_ date: ISODate, _ ml: Int) -> WaterLog {
        WaterLog(id: newID(), user_id: "u", date: date, amount_ml: ml, logged_at: "\(date)T10:00:00Z")
    }

    static func selfTest() {
        var pass = 0
        var fails: [String] = []
        func check(_ name: String, _ ok: Bool) { if ok { pass += 1 } else { fails.append(name) } }
        let week = WeekRange(start: "2026-11-29")
        let days = week.days

        // 1. Empty snapshot.
        var d0 = Snapshot(); d0.profile = profile()
        let r1 = WeeklyReview.build(inputs(d0), week: week)
        check("1 empty", r1.quality == .empty && r1.tries.isEmpty)

        // 2. Plan Sun/Tue/Thu, sessions Sun and Tue only.
        var d2 = d0
        plan(&d2, created: "2026-11-01T08:00:00Z")
        d2.workout_sessions = [session("2026-11-29"), session("2026-12-01")]
        d2.water_logs = days.map { water($0, 2000) }
        let r2 = WeeklyReview.build(inputs(d2), week: week)
        check("2 missed", r2.struggles.contains { $0.id == "workouts.missed" && $0.text.contains("אימון אחד מתוך 3") })

        // 3. Plan created mid-week: Sunday is not judged.
        var d3 = d2
        plan(&d3, created: "2026-12-01T08:00:00Z")
        d3.workout_sessions = [session("2026-12-01"), session("2026-12-03")]
        let s3 = WeeklyReview.stats(inputs(d3), week: week)
        check("3 plan start", s3.planned == 2 && s3.missedDays.isEmpty)

        // 4. No plan, three sessions.
        var d4 = d0
        d4.workout_sessions = ["2026-11-29", "2026-12-01", "2026-12-03"].map { session($0) }
        d4.water_logs = days.map { water($0, 2000) }
        let r4 = WeeklyReview.build(inputs(d4), week: week)
        check("4 noPlan", r4.wins.contains { $0.id == "workouts.noPlan" } && !r4.struggles.contains { $0.id == "workouts.missed" })

        // 5. Protein 120 over 5 days, target 160.
        var d5 = d0
        d5.nutrition_logs = days.prefix(5).map { food($0, kcal: 2000, p: 120) }
        let r5 = WeeklyReview.build(inputs(d5), week: week)
        check("5 protein low", r5.struggles.contains { $0.id == "protein.low" } && r5.tries.contains { $0.title.contains("40") })

        // 6. No protein target.
        var d6 = d5
        d6.profile?.protein_target_g = nil
        let r6 = WeeklyReview.build(inputs(d6), week: week)
        check("6 no target", !(r6.struggles + r6.wins).contains { $0.id == "protein.low" || $0.id == "protein.target" })

        // 7. Supplement-only logs are not food days.
        var d7 = d0
        d7.nutrition_logs = days.map { food($0, kcal: 120, p: 24, notes: "supp:x") }
        check("7 supp only", WeeklyReview.stats(inputs(d7), week: week).foodDays == 0)

        // 8. Water on two days: no water insight.
        var d8 = d5
        d8.water_logs = [water(days[0], 3000), water(days[1], 3000)]
        let r8 = WeeklyReview.build(inputs(d8), week: week)
        check("8 water thin", !(r8.wins + r8.struggles).contains { $0.domain == .water })

        // 9. Weight noise floor, then a real drop.
        var d9 = d5
        d9.nutrition_logs += week.previous.days.prefix(5).map { food($0, kcal: 2000, p: 120) }
        d9.body_measurements = [weigh("2026-11-24", 82.0), weigh("2026-12-01", 81.9)]
        let r9a = WeeklyReview.build(inputs(d9), week: week)
        d9.body_measurements = [weigh("2026-11-24", 82.0), weigh("2026-12-01", 81.5)]
        let r9b = WeeklyReview.build(inputs(d9), week: week)
        check("9 weight", !(r9a.wins + r9a.struggles).contains { $0.domain == .weight } && r9b.wins.contains { $0.id == "weight.down" })

        // 10. Saturday evening switches the default week.
        check("10 latest", WeekRange.latestFinished(today: "2026-12-05", nowMinutes: 1200).start == "2026-11-29"
              && WeekRange.latestFinished(today: "2026-12-05", nowMinutes: 1000).start == "2026-11-22")

        // 11. No previous data: first week, nothing comparative.
        let r11 = WeeklyReview.build(inputs(d5), week: week)
        check("11 first", r11.isFirstWeek && !(r11.wins + r11.struggles).contains { $0.id.contains("more") || $0.id.contains("up") })

        // 12. Caps.
        var ok12 = true
        for r in [r2, r4, r5, r6, r8, r9a, r9b, r11] {
            let domains = r.tries.map(\.domain)
            ok12 = ok12 && r.wins.count <= 3 && r.struggles.count <= 3 && Set(domains).count == domains.count
            if r.quality == .ok { ok12 = ok12 && (2...3).contains(r.tries.count) }
        }
        check("12 caps", ok12)

        if fails.isEmpty { NSLog("WEEKLY SELFTEST PASS %d", pass) }
        else { for f in fails { NSLog("WEEKLY SELFTEST FAIL %@", f) }; NSLog("WEEKLY SELFTEST passed %d of 12", pass) }
    }
}
#endif
