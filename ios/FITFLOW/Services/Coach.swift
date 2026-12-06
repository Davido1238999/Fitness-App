import Foundation
import Observation

// FITFLOW Pro: the personal coach. Answers from a summary of the user's own data
// (built here, on the device) through the site's /api/coach. Proposed changes are
// shown as cards and applied only when the user approves them, with undo.

struct CoachHighlight: Codable, Equatable, Hashable {
    var label: String
    var value: String
    var trend: String     // up | down | flat | none
    var good: Bool?
}

struct CoachAction: Codable, Equatable, Identifiable {
    enum Status: String, Codable { case pending, applied, dismissed }

    var id = UUID()
    var type: String      // set_targets | adjust_exercise | swap_exercise | add_exercise
    var reason: String
    var calorie_target: Int?
    var protein_target_g: Int?
    var carbs_target_g: Int?
    var fat_target_g: Int?
    var water_goal_ml: Int?
    var plan_exercise_id: ID?
    var workout_day_id: ID?
    var exercise_id: ID?
    var sets: Int?
    var reps: String?
    var weight_kg: Double?
    var rest_sec: Int?
    var status: Status = .pending
}

struct CoachMessage: Codable, Equatable, Identifiable {
    enum Role: String, Codable { case user, coach }
    var id = UUID()
    var role: Role
    var text: String
    var date = Date()
    var isCheckin = false
    var highlights: [CoachHighlight] = []
    var actions: [CoachAction] = []
    var followUps: [String] = []
}

@MainActor @Observable
final class CoachStore {
    static let shared = CoachStore()

    private(set) var messages: [CoachMessage] = []
    private(set) var thinking = false
    var error: String?
    var needsPro = false

    private let url: URL = {
        let dir = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        return dir.appendingPathComponent("coach.json")
    }()

    private init() {
        if let data = try? Data(contentsOf: url), let saved = try? JSONDecoder().decode([CoachMessage].self, from: data) {
            messages = saved
        }
    }

    var lastCheckin: Date? { messages.last { $0.isCheckin && $0.role == .coach }?.date }
    var checkinDue: Bool { lastCheckin.map { Date().timeIntervalSince($0) > 6 * 86_400 } ?? true }

    #if DEBUG
    /// Sample conversation for screenshots (debug builds, -coachPreview). Not saved.
    func loadDemo() {
        messages = [
            CoachMessage(role: .user, text: "בדיקה שבועית", isCheckin: true),
            CoachMessage(role: .coach, text: "שבוע טוב! **4 מתוך 4 אימונים** בוצעו, והמשקל ירד ב-**0.6 ק״ג** בשבועיים, בקצב שמתאים לירידה בשומן.\n\nהחלבון הוא החוליה החלשה: ממוצע **118 ג׳** ביום מול יעד של 150. בשני ימים לא תועדה ארוחת ערב.\n\n- בלחיצת חזה עשית 3×8 עם 60 ק״ג פעמיים ברצף, אז הגיע הזמן לעלות.\n- השינה ירדה ל-6.1 שעות בממוצע. כדאי לכוון ל-7.",
                         isCheckin: true,
                         highlights: [CoachHighlight(label: "משקל", value: "81.4 ק״ג", trend: "down", good: true),
                                      CoachHighlight(label: "אימונים", value: "4/4", trend: "flat", good: true),
                                      CoachHighlight(label: "חלבון ממוצע", value: "118 ג׳", trend: "down", good: false),
                                      CoachHighlight(label: "שינה", value: "6.1 ש׳", trend: "down", good: false)],
                         actions: [CoachAction(type: "set_targets", reason: "ב-81 ק״ג, 150 ג׳ חלבון הם כ-1.85 ג׳ לק״ג; הוספת חטיף חלבון אחד תסגור את הפער.", calorie_target: 2050, protein_target_g: 150),
                                   CoachAction(type: "adjust_exercise", reason: "השלמת את כל החזרות פעמיים ברצף.", sets: 3, reps: "6-8", weight_kg: 62.5)],
                         followUps: ["מה לאכול כדי להגיע ל-150 ג׳ חלבון?", "איך לשפר את השינה?"]),
        ]
    }
    #endif

    func clear() {
        messages = []; error = nil
        save()
    }

    private func save() {
        // The conversation stays on this device; the last 120 messages are kept.
        let keep = Array(messages.suffix(120))
        if let data = try? JSONEncoder().encode(keep) { try? data.write(to: url, options: .atomic) }
    }

    func send(_ text: String, app: AppStore) async {
        let t = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !t.isEmpty, !thinking else { return }
        messages.append(CoachMessage(role: .user, text: t))
        save()
        await ask(mode: "chat", message: t, app: app)
    }

    func checkin(app: AppStore) async {
        guard !thinking else { return }
        messages.append(CoachMessage(role: .user, text: "בדיקה שבועית", isCheckin: true))
        save()
        await ask(mode: "checkin", message: nil, app: app)
    }

    /// Re-sends after a failure, without duplicating the user's message.
    func retry(app: AppStore) async {
        guard let last = messages.last, last.role == .user else { return }
        await ask(mode: last.isCheckin ? "checkin" : "chat", message: last.isCheckin ? nil : last.text, app: app)
    }

    private func ask(mode: String, message: String?, app: AppStore) async {
        thinking = true; error = nil; needsPro = false
        defer { thinking = false }
        // Earlier turns, oldest first, without the message being sent now.
        let history = messages.dropLast().suffix(12).map { ["role": $0.role.rawValue, "text": $0.text] }
        var body: [String: Any] = ["mode": mode, "history": Array(history), "context": app.data.coachContext()]
        if let message { body["message"] = message }
        do {
            let json = try await SiteAPI.post("coach", body: body, timeout: 70)
            messages.append(Self.parse(json, checkin: mode == "checkin"))
            save()
        } catch SiteAPI.Failure.proRequired(let m) {
            error = m; needsPro = true
        } catch {
            self.error = error.localizedDescription
        }
    }

    private static func parse(_ json: [String: Any], checkin: Bool) -> CoachMessage {
        let highlights = (json["highlights"] as? [[String: Any]] ?? []).compactMap { h -> CoachHighlight? in
            guard let l = h["label"] as? String, let v = h["value"] as? String else { return nil }
            return CoachHighlight(label: l, value: v, trend: h["trend"] as? String ?? "none", good: h["good"] as? Bool)
        }
        let actions = (json["actions"] as? [[String: Any]] ?? []).compactMap { a -> CoachAction? in
            guard let type = a["type"] as? String else { return nil }
            func i(_ k: String) -> Int? { (a[k] as? NSNumber)?.intValue }
            return CoachAction(type: type, reason: a["reason"] as? String ?? "",
                               calorie_target: i("calorie_target"), protein_target_g: i("protein_target_g"),
                               carbs_target_g: i("carbs_target_g"), fat_target_g: i("fat_target_g"), water_goal_ml: i("water_goal_ml"),
                               plan_exercise_id: a["plan_exercise_id"] as? String, workout_day_id: a["workout_day_id"] as? String,
                               exercise_id: a["exercise_id"] as? String, sets: i("sets"), reps: a["reps"] as? String,
                               weight_kg: (a["weight_kg"] as? NSNumber)?.doubleValue, rest_sec: i("rest_sec"))
        }
        return CoachMessage(role: .coach, text: json["reply"] as? String ?? "", isCheckin: checkin,
                            highlights: highlights, actions: actions, followUps: json["follow_ups"] as? [String] ?? [])
    }

    // MARK: Approving proposals

    func setStatus(_ status: CoachAction.Status, action: CoachAction, in message: CoachMessage) {
        guard let m = messages.firstIndex(where: { $0.id == message.id }),
              let a = messages[m].actions.firstIndex(where: { $0.id == action.id }) else { return }
        messages[m].actions[a].status = status
        save()
    }

    /// Applies one approved proposal. Returns false when what it points at no longer exists.
    @discardableResult
    func apply(_ action: CoachAction, in message: CoachMessage, app: AppStore) -> Bool {
        guard app.applyCoachAction(action) else {
            app.show(.error, "השינוי כבר לא רלוונטי: הפריט לא נמצא בתוכנית.")
            setStatus(.dismissed, action: action, in: message)
            return false
        }
        setStatus(.applied, action: action, in: message)
        return true
    }
}

// MARK: - Applying changes

extension AppStore {
    func applyCoachAction(_ a: CoachAction) -> Bool {
        switch a.type {
        case "set_targets":
            guard let before = profile else { return false }
            updateProfile { p in
                if let v = a.calorie_target { p.calorie_target = v }
                if let v = a.protein_target_g { p.protein_target_g = v }
                if let v = a.carbs_target_g { p.carbs_target_g = v }
                if let v = a.fat_target_g { p.fat_target_g = v }
                if let v = a.water_goal_ml { p.water_goal_ml = v }
            }
            show(.success, "היעדים עודכנו", actionLabel: "ביטול") { [weak self] in
                self?.updateProfile { p in
                    p.calorie_target = before.calorie_target; p.protein_target_g = before.protein_target_g
                    p.carbs_target_g = before.carbs_target_g; p.fat_target_g = before.fat_target_g; p.water_goal_ml = before.water_goal_ml
                }
            }
            return true

        case "adjust_exercise", "swap_exercise":
            guard let rowId = a.plan_exercise_id, let before = data.workout_day_exercises.first(where: { $0.id == rowId }) else { return false }
            var row = before
            if a.type == "swap_exercise" {
                guard let exId = a.exercise_id, data.exercise(exId) != nil else { return false }
                row.exercise_id = exId
            }
            if let v = a.sets { row.sets = v }
            if let v = a.reps, !v.isEmpty { row.reps = v }
            if let v = a.weight_kg { row.weight_kg = v }
            if let v = a.rest_sec { row.rest_sec = v }
            upsert(\.workout_day_exercises, .workout_day_exercises, row)
            recomputeEstimate(row.workout_day_id)
            let name = data.exercise(row.exercise_id)?.name_he ?? "התרגיל"
            show(.success, a.type == "swap_exercise" ? "הוחלף ל\(name)" : "\(name) עודכן", actionLabel: "ביטול") { [weak self] in
                self?.upsert(\.workout_day_exercises, .workout_day_exercises, before)
                self?.recomputeEstimate(before.workout_day_id)
            }
            return true

        case "add_exercise":
            guard let dayId = a.workout_day_id, data.workout_days.contains(where: { $0.id == dayId }),
                  let exId = a.exercise_id, let ex = data.exercise(exId) else { return false }
            let sort = (data.dayExercises(dayId).map(\.sort).max() ?? -1) + 1
            let row = WorkoutDayExercise(id: newID(), user_id: userId, workout_day_id: dayId, exercise_id: ex.id,
                                         sets: a.sets ?? 3, reps: a.reps ?? "8-12", weight_kg: a.weight_kg, rest_sec: a.rest_sec ?? 90, sort: sort, notes: nil)
            upsert(\.workout_day_exercises, .workout_day_exercises, row)
            recomputeEstimate(dayId)
            show(.success, "\(ex.name_he) נוסף לאימון", actionLabel: "ביטול") { [weak self] in
                self?.remove(\.workout_day_exercises, .workout_day_exercises, ids: [row.id])
                self?.recomputeEstimate(dayId)
            }
            return true

        default:
            return false
        }
    }
}

// MARK: - What the coach sees

extension Snapshot {
    /// A compact summary of the user's own data for the coach: profile and targets, the
    /// last 14 days, weight trend, the active plan (with ids it may reference), recent
    /// sessions and records, and the exercises the user's equipment allows.
    @MainActor func coachContext(today: ISODate = Clock.today()) -> [String: Any] {
        var ctx: [String: Any] = ["today": today, "weekday": Clock.weekdaysHe[Clock.weekday(today)]]

        if let p = profile {
            ctx["profile"] = compact([
                "name": p.display_name, "age": p.age, "height_cm": p.height_cm, "weight_kg": latestWeight ?? p.current_weight_kg,
                "target_weight_kg": p.target_weight_kg, "goal": p.goal, "activity_level": p.activity_level, "experience": p.experience,
                "equipment": p.equipment, "limitations": p.limitations, "diet_prefs": p.diet_prefs,
            ])
            ctx["targets"] = compact([
                "calories": p.calorie_target, "protein_g": p.protein_target_g, "carbs_g": p.carbs_target_g, "fat_g": p.fat_target_g,
                "water_ml": p.water_goal_ml, "steps": p.habit_targets["steps"], "sleep_h": p.habit_targets["sleep_h"],
            ])
        }

        // Last 14 days, oldest first.
        ctx["days"] = (0..<14).reversed().map { back -> [String: Any] in
            let d = Clock.addDays(today, -back)
            let m = consumed(d)
            let logged = nutrition_logs.contains { $0.date == d && $0.status == "eaten" }
            let planned = workoutFor(d)
            let done = workout_sessions.filter { $0.date == d && $0.status == "completed" }.map(\.name)
            func habit(_ h: String) -> Double? { daily_habits.first { $0.date == d && $0.habit == h }?.value }
            return compact([
                "date": d,
                "kcal": logged ? Int(m.calories) : nil, "protein_g": logged ? Int(m.protein_g) : nil,
                "carbs_g": logged ? Int(m.carbs_g) : nil, "fat_g": logged ? Int(m.fat_g) : nil,
                "food_logged": logged, "water_ml": water(d) > 0 ? water(d) : nil,
                "steps": habit("steps").map { Int($0) }, "sleep_h": habit("sleep_h").map { ($0 * 10).rounded() / 10 },
                "workout_planned": planned.flatMap { $0.is_rest ? nil : $0.name },
                "workouts_done": done.isEmpty ? nil : done,
            ])
        }

        let weights = body_measurements.filter { $0.weight_kg != nil && Clock.daysBetween($0.date, today) <= 90 }
            .sorted { $0.date < $1.date }.suffix(20)
        ctx["weight_log"] = weights.map { ["date": $0.date, "kg": $0.weight_kg!] }
        if let last = body_measurements.filter({ $0.waist_cm != nil || $0.body_fat_pct != nil }).max(by: { $0.date < $1.date }) {
            ctx["latest_measurements"] = compact(["date": last.date, "waist_cm": last.waist_cm, "body_fat_pct": last.body_fat_pct])
        }

        if let plan = activeWorkoutPlan {
            let days = workout_days.filter { $0.plan_id == plan.id }.sorted { ($0.weekday ?? 9, $0.sort) < ($1.weekday ?? 9, $1.sort) }
            ctx["workout_plan"] = [
                "name": plan.name,
                "days": days.map { d -> [String: Any] in
                    compact([
                        "id": d.id, "name": d.name, "weekday": d.weekday.map { Clock.weekdaysHe[$0] }, "rest_day": d.is_rest,
                        "exercises": dayExercises(d.id).map { e -> [String: Any] in
                            compact(["id": e.id, "exercise_id": e.exercise_id, "name": exercise(e.exercise_id)?.name_he ?? e.exercise_id,
                                     "sets": e.sets, "reps": e.reps, "weight_kg": e.weight_kg, "rest_sec": e.rest_sec])
                        },
                    ])
                },
            ]
        }

        let sessions = workout_sessions.filter { $0.status == "completed" }.sorted { $0.date > $1.date }.prefix(10)
        ctx["recent_workouts"] = sessions.map { s -> [String: Any] in
            let sets = workout_sets.filter { $0.session_id == s.id }
            let byExercise = Dictionary(grouping: sets, by: \.exercise_id)
            return [
                "date": s.date, "name": s.name,
                "exercises": byExercise.map { exId, xs -> [String: Any] in
                    let best = xs.max { Training.e1rm($0.weight_kg, $0.reps) < Training.e1rm($1.weight_kg, $1.reps) }!
                    return ["name": exercise(exId)?.name_he ?? exId, "sets": xs.count, "best_set": "\(best.weight_kg.clean)x\(best.reps)"]
                },
            ]
        }
        ctx["records_last_30_days"] = personal_records.filter { Clock.daysBetween($0.date, today) <= 30 }.prefix(15).map {
            ["exercise": exercise($0.exercise_id)?.name_he ?? $0.exercise_id, "kind": $0.kind, "weight_kg": $0.weight_kg, "reps": $0.reps, "date": $0.date]
        }

        if let h = Health.shared.lastReport, !h.isEmpty {
            func avg(_ xs: [DayValue]) -> Double? { HealthReport.average(xs).map { ($0 * 10).rounded() / 10 } }
            ctx["apple_health"] = compact([
                "steps_avg_7d": avg(h.week), "steps_avg_prev_7d": avg(h.previousWeek),
                "resting_hr_avg_7d": avg(Array(h.restingHR.suffix(7))), "resting_hr_avg_30d": avg(h.restingHR),
                "hrv_ms_avg_7d": avg(Array(h.hrv.suffix(7))), "hrv_ms_avg_30d": avg(h.hrv),
                "sleep_h_avg_7d": avg(h.sleep), "exercise_min_7d": Int(h.exerciseMin.reduce(0) { $0 + $1.value }),
                "vo2max": h.vo2max.last.map { ($0.value * 10).rounded() / 10 }, "walking_hr": h.walkingHR.map { Int($0) },
            ])
        }

        // Exercises the coach may swap in or add: those the user's equipment allows.
        let owned = Set(profile?.equipment ?? [])
        ctx["exercise_library"] = allExercises
            .filter { ex in owned.isEmpty || ex.equipment.allSatisfy { owned.contains($0) || $0 == "bodyweight" || $0 == "mat" } }
            .map { ["id": $0.id, "name": $0.name_he, "primary": $0.primary, "equipment": $0.equipment] }
        return ctx
    }
}

/// Drops nil values so the summary stays small.
private func compact(_ d: [String: Any?]) -> [String: Any] {
    d.compactMapValues { $0 }
}
