import Foundation

/// Every synced table, named as in the database.
enum Table: String, CaseIterable, Codable {
    case nutrition_plans, meals, food_items, food_catalog, nutrition_logs
    case workout_plans, workout_days, workout_day_exercises, exercises
    case workout_sessions, workout_sets, body_measurements
    case water_logs, reminders, daily_habits, personal_records, schedule_overrides
}

/// The whole of the user's data, held in memory and persisted by a Backend.
struct Snapshot: Codable {
    var profile: Profile?
    var nutrition_plans: [NutritionPlan] = []
    var meals: [Meal] = []
    var food_items: [FoodItem] = []
    var food_catalog: [CatalogFood] = []
    var nutrition_logs: [NutritionLog] = []
    var workout_plans: [WorkoutPlan] = []
    var workout_days: [WorkoutDay] = []
    var workout_day_exercises: [WorkoutDayExercise] = []
    var exercises: [CustomExerciseRow] = []
    var workout_sessions: [WorkoutSession] = []
    var workout_sets: [WorkoutSet] = []
    var body_measurements: [BodyMeasurement] = []
    var water_logs: [WaterLog] = []
    var reminders: [Reminder] = []
    var daily_habits: [DailyHabit] = []
    var personal_records: [PersonalRecord] = []
    var schedule_overrides: [ScheduleOverride] = []

    init() {}

    // Tolerant decoding: a table missing from an older file decodes as empty.
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        profile = try c.decodeIfPresent(Profile.self, forKey: .profile)
        nutrition_plans = try c.decodeIfPresent([NutritionPlan].self, forKey: .nutrition_plans) ?? []
        meals = try c.decodeIfPresent([Meal].self, forKey: .meals) ?? []
        food_items = try c.decodeIfPresent([FoodItem].self, forKey: .food_items) ?? []
        food_catalog = try c.decodeIfPresent([CatalogFood].self, forKey: .food_catalog) ?? []
        nutrition_logs = try c.decodeIfPresent([NutritionLog].self, forKey: .nutrition_logs) ?? []
        workout_plans = try c.decodeIfPresent([WorkoutPlan].self, forKey: .workout_plans) ?? []
        workout_days = try c.decodeIfPresent([WorkoutDay].self, forKey: .workout_days) ?? []
        workout_day_exercises = try c.decodeIfPresent([WorkoutDayExercise].self, forKey: .workout_day_exercises) ?? []
        exercises = try c.decodeIfPresent([CustomExerciseRow].self, forKey: .exercises) ?? []
        workout_sessions = try c.decodeIfPresent([WorkoutSession].self, forKey: .workout_sessions) ?? []
        workout_sets = try c.decodeIfPresent([WorkoutSet].self, forKey: .workout_sets) ?? []
        body_measurements = try c.decodeIfPresent([BodyMeasurement].self, forKey: .body_measurements) ?? []
        water_logs = try c.decodeIfPresent([WaterLog].self, forKey: .water_logs) ?? []
        reminders = try c.decodeIfPresent([Reminder].self, forKey: .reminders) ?? []
        daily_habits = try c.decodeIfPresent([DailyHabit].self, forKey: .daily_habits) ?? []
        personal_records = try c.decodeIfPresent([PersonalRecord].self, forKey: .personal_records) ?? []
        schedule_overrides = try c.decodeIfPresent([ScheduleOverride].self, forKey: .schedule_overrides) ?? []
    }

    /// Every row of a table as JSON objects (for uploading local data to the cloud).
    func rows(_ t: Table) -> [[String: Any]] {
        switch t {
        case .nutrition_plans: return nutrition_plans.map { JSONRow.object($0) }
        case .meals: return meals.map { JSONRow.object($0) }
        case .food_items: return food_items.map { JSONRow.object($0) }
        case .food_catalog: return food_catalog.map { JSONRow.object($0) }
        case .nutrition_logs: return nutrition_logs.map { JSONRow.object($0) }
        case .workout_plans: return workout_plans.map { JSONRow.object($0) }
        case .workout_days: return workout_days.map { JSONRow.object($0) }
        case .workout_day_exercises: return workout_day_exercises.map { JSONRow.object($0) }
        case .exercises: return exercises.map { JSONRow.object($0) }
        case .workout_sessions: return workout_sessions.map { JSONRow.object($0) }
        case .workout_sets: return workout_sets.map { JSONRow.object($0) }
        case .body_measurements: return body_measurements.map { JSONRow.object($0) }
        case .water_logs: return water_logs.map { JSONRow.object($0) }
        case .reminders: return reminders.map { JSONRow.object($0) }
        case .daily_habits: return daily_habits.map { JSONRow.object($0) }
        case .personal_records: return personal_records.map { JSONRow.object($0) }
        case .schedule_overrides: return schedule_overrides.map { JSONRow.object($0) }
        }
    }

    /// Replaces the owner of every row (local data moving to a signed-in account).
    mutating func reassignOwner(_ uid: ID) {
        func fix<T: OwnedRow>(_ a: inout [T]) { for i in a.indices { a[i].user_id = uid } }
        fix(&nutrition_plans); fix(&meals); fix(&food_items); fix(&food_catalog); fix(&nutrition_logs)
        fix(&workout_plans); fix(&workout_days); fix(&workout_day_exercises); fix(&exercises)
        fix(&workout_sessions); fix(&workout_sets); fix(&body_measurements); fix(&water_logs)
        fix(&reminders); fix(&daily_habits); fix(&personal_records); fix(&schedule_overrides)
        if profile != nil { profile!.id = uid }
    }

    var isEmpty: Bool {
        nutrition_plans.isEmpty && workout_plans.isEmpty && workout_sessions.isEmpty && body_measurements.isEmpty && nutrition_logs.isEmpty
    }
}

/// JSON helpers. Optional properties that are nil are written as explicit nulls,
/// so an upsert clears a column instead of leaving its old value.
enum JSONRow {
    static let encoder = JSONEncoder()
    static let decoder = JSONDecoder()

    static func object<T: Encodable>(_ value: T) -> [String: Any] {
        guard let data = try? encoder.encode(value),
              var dict = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] else { return [:] }
        for child in Mirror(reflecting: value).children {
            guard let label = child.label, dict[label] == nil else { continue }
            let m = Mirror(reflecting: child.value)
            if m.displayStyle == .optional && m.children.isEmpty { dict[label] = NSNull() }
        }
        return dict
    }
}
