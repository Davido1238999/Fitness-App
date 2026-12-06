import Foundation

// Data model. Property names are snake_case on purpose: they match the SQL
// columns in supabase/migrations and the web app's types, so rows move
// between the device, the website and Supabase without a mapping layer.

typealias ID = String
typealias ISODate = String      // "2026-12-03"
typealias ISODateTime = String  // full ISO 8601 timestamp
typealias HHMM = String         // "07:30"

/// A row that can be stored in one of the synced tables.
protocol Row: Codable, Identifiable, Equatable where ID == String {
    var id: ID { get }
}

/// A row owned by a user (every table except users_profiles).
protocol OwnedRow: Row {
    var user_id: ID { get set }
}

// MARK: - Profile

struct ReminderPrefs: Codable, Equatable {
    var enabled: [String: Bool] = ["meal": true, "workout": true, "water": true, "rest": true, "weigh_in": true, "photo": true, "weekly": true]
    var quiet_start: HHMM = "23:00"
    var quiet_end: HHMM = "06:30"
    var water_interval_min: Int = 120
    var weigh_in_weekday: Int = 5
    var weigh_in_time: HHMM = "07:00"
    var photo_every_days: Int = 14
    /// Meal reminders: how many minutes before the meal (0 = at its time), and a second
    /// "did you eat?" reminder this many minutes after it if it was not marked (0 = off).
    var meal_lead_min: Int = 0
    var meal_followup_min: Int = 30

    /// Per-meal switch, stored as enabled["meal:<id>"].
    func mealOn(_ id: ID) -> Bool { isOn("meal") && (enabled["meal:\(id)"] ?? true) }

    func isOn(_ type: String) -> Bool { enabled[type] ?? true }

    init() {}

    // The database default is an empty object, so every key is optional when decoding.
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        let d = ReminderPrefs()
        enabled = try c.decodeIfPresent([String: Bool].self, forKey: .enabled) ?? d.enabled
        quiet_start = try c.decodeIfPresent(String.self, forKey: .quiet_start) ?? d.quiet_start
        quiet_end = try c.decodeIfPresent(String.self, forKey: .quiet_end) ?? d.quiet_end
        water_interval_min = try c.decodeIfPresent(Int.self, forKey: .water_interval_min) ?? d.water_interval_min
        weigh_in_weekday = try c.decodeIfPresent(Int.self, forKey: .weigh_in_weekday) ?? d.weigh_in_weekday
        weigh_in_time = try c.decodeIfPresent(String.self, forKey: .weigh_in_time) ?? d.weigh_in_time
        photo_every_days = try c.decodeIfPresent(Int.self, forKey: .photo_every_days) ?? d.photo_every_days
        meal_lead_min = try c.decodeIfPresent(Int.self, forKey: .meal_lead_min) ?? d.meal_lead_min
        meal_followup_min = try c.decodeIfPresent(Int.self, forKey: .meal_followup_min) ?? d.meal_followup_min
    }
}

struct Profile: Row {
    var id: ID
    var display_name: String
    var age: Int?
    var height_cm: Double?
    var current_weight_kg: Double?
    var target_weight_kg: Double?
    var goal: String?            // fat_loss | muscle_gain | recomp | strength | endurance
    var activity_level: String?  // sedentary | light | moderate | active | very_active
    var experience: String?      // beginner | intermediate | advanced
    var diet_prefs: [String]
    var equipment: [String]
    var limitations: [String]
    var units: String            // metric | imperial
    var timezone: String
    var calorie_target: Int?
    var protein_target_g: Int?
    var carbs_target_g: Int?
    var fat_target_g: Int?
    var water_goal_ml: Int
    var habit_targets: [String: Double]
    var reminder_prefs: ReminderPrefs
    var created_at: ISODateTime
    var updated_at: ISODateTime

    static func fresh(id: ID, name: String) -> Profile {
        let ts = Clock.nowISO()
        return Profile(
            id: id, display_name: name, age: nil, height_cm: nil, current_weight_kg: nil, target_weight_kg: nil,
            goal: nil, activity_level: nil, experience: nil, diet_prefs: [],
            equipment: ["barbell", "dumbbell", "bench", "cable", "machine", "pullup_bar", "bodyweight", "mat"],
            limitations: [], units: "metric", timezone: TimeZone.current.identifier,
            calorie_target: nil, protein_target_g: nil, carbs_target_g: nil, fat_target_g: nil,
            water_goal_ml: 2500, habit_targets: ["steps": 8000, "sleep_h": 7], reminder_prefs: ReminderPrefs(),
            created_at: ts, updated_at: ts
        )
    }
}

// MARK: - Nutrition

struct NutritionPlan: OwnedRow {
    var id: ID
    var user_id: ID
    var name: String
    var is_active: Bool
    var source: String           // manual | text | pdf | image | ai
    var source_text: String?
    var created_at: ISODateTime
}

struct Meal: OwnedRow {
    var id: ID
    var user_id: ID
    var plan_id: ID
    var name: String
    var time: HHMM
    var days: [Int]              // weekdays 0-6 (0 = Sunday); empty = every day
    var sort: Int
    var notes: String?
}

/// Where a nutrition value came from. Anything not "user"/"label" is shown as an estimate.
enum NutritionSource: String, Codable, CaseIterable {
    case user, label, usda, openfoodfacts, ai_estimate, missing

    var isEstimate: Bool { self == .usda || self == .openfoodfacts || self == .ai_estimate }
    var label: String {
        switch self {
        case .user: return "הוזן ידנית"
        case .label: return "מתווית"
        case .usda: return "ערך ממוצע ממאגר, משוער"
        case .openfoodfacts: return "Open Food Facts, משוער"
        case .ai_estimate: return "הערכה, משוער"
        case .missing: return "חסרים ערכים"
        }
    }
}

struct Macros: Equatable, Hashable, Codable {
    var calories: Double = 0
    var protein_g: Double = 0
    var carbs_g: Double = 0
    var fat_g: Double = 0

    static func + (a: Macros, b: Macros) -> Macros {
        Macros(calories: a.calories + b.calories, protein_g: a.protein_g + b.protein_g, carbs_g: a.carbs_g + b.carbs_g, fat_g: a.fat_g + b.fat_g)
    }
}

protocol HasMacros {
    var calories: Double { get }
    var protein_g: Double { get }
    var carbs_g: Double { get }
    var fat_g: Double { get }
}

extension HasMacros {
    var macros: Macros { Macros(calories: calories, protein_g: protein_g, carbs_g: carbs_g, fat_g: fat_g) }
}

extension Array where Element: HasMacros {
    var totalMacros: Macros { reduce(Macros()) { $0 + $1.macros } }
}

struct FoodItem: OwnedRow, HasMacros {
    var id: ID
    var user_id: ID
    var meal_id: ID
    var name: String
    var quantity: Double
    var unit: String             // g | ml | unit | slice | tbsp | free text
    var grams: Double?
    var calories: Double
    var protein_g: Double
    var carbs_g: Double
    var fat_g: Double
    var source: NutritionSource
    var sort: Int
}

/// A food in the personal catalog, values per 100 g.
struct CatalogFood: OwnedRow {
    var id: ID
    var user_id: ID
    var name: String
    var brand: String?
    var barcode: String?
    var kcal_100g: Double
    var protein_100g: Double
    var carbs_100g: Double
    var fat_100g: Double
    var unit_grams: Double?
    var source: NutritionSource
    var source_ref: String?

    func macros(grams: Double) -> Macros {
        let f = grams / 100
        return Macros(calories: (kcal_100g * f).rounded(), protein_g: (protein_100g * f).round1, carbs_g: (carbs_100g * f).round1, fat_g: (fat_100g * f).round1)
    }
}

/// What was actually eaten, kept apart from the plan.
struct LoggedItem: Codable, Equatable, Hashable, HasMacros {
    var name: String
    var quantity: Double
    var unit: String
    var grams: Double?
    var calories: Double
    var protein_g: Double
    var carbs_g: Double
    var fat_g: Double
    var source: NutritionSource
    var planned_item_id: ID?

    init(planned i: FoodItem) {
        name = i.name; quantity = i.quantity; unit = i.unit; grams = i.grams
        calories = i.calories; protein_g = i.protein_g; carbs_g = i.carbs_g; fat_g = i.fat_g
        source = i.source; planned_item_id = i.id
    }

    init(name: String, quantity: Double, unit: String, grams: Double?, macros m: Macros, source: NutritionSource) {
        self.name = name; self.quantity = quantity; self.unit = unit; self.grams = grams
        calories = m.calories; protein_g = m.protein_g; carbs_g = m.carbs_g; fat_g = m.fat_g
        self.source = source; planned_item_id = nil
    }
}

struct NutritionLog: OwnedRow {
    var id: ID
    var user_id: ID
    var date: ISODate
    var meal_id: ID?             // nil = extra food outside the plan
    var status: String           // eaten | skipped | snoozed
    var snoozed_until: ISODateTime?
    var items: [LoggedItem]
    var notes: String?
    var logged_at: ISODateTime
}

// MARK: - Training

struct WorkoutPlan: OwnedRow {
    var id: ID
    var user_id: ID
    var name: String
    var is_active: Bool
    var is_template: Bool
    var source_text: String?
    var created_at: ISODateTime
}

struct WorkoutDay: OwnedRow {
    var id: ID
    var user_id: ID
    var plan_id: ID
    var weekday: Int?            // 0-6; nil = not scheduled
    var name: String
    var muscle_groups: [String]
    var est_minutes: Int
    var time: HHMM?
    var is_rest: Bool
    var sort: Int
}

struct WorkoutDayExercise: OwnedRow {
    var id: ID
    var user_id: ID
    var workout_day_id: ID
    var exercise_id: ID
    var sets: Int
    var reps: String             // "8-10" or "12"
    var weight_kg: Double?
    var rest_sec: Int
    var sort: Int
    var notes: String?
}

/// Built-in exercises ship in library.json with user_id = nil; custom ones sync with an owner.
struct Exercise: Codable, Identifiable, Equatable, Hashable {
    var id: ID
    var user_id: ID?
    var name_he: String
    var name_en: String
    var category: String
    var primary: [String]
    var secondary: [String]
    var equipment: [String]
    var difficulty: String
    var movement: String
    var instructions: [String]
    var breathing: String
    var mistakes: [String]
    var tips: [String]
    var range_of_motion: String
    var safety: [String]
    var stresses: [String]
    var rig: String?

    var isCustom: Bool { user_id != nil }

    static func custom(name: String, owner: ID) -> Exercise {
        Exercise(id: UUID().uuidString.lowercased(), user_id: owner, name_he: name, name_en: "", category: "legs", primary: [], secondary: [],
                 equipment: [], difficulty: "intermediate", movement: "isolation", instructions: [], breathing: "", mistakes: [], tips: [],
                 range_of_motion: "", safety: [], stresses: [], rig: nil)
    }
}

/// Custom exercises as stored in the `exercises` table (user_id required).
struct CustomExerciseRow: OwnedRow {
    var id: ID
    var user_id: ID
    var name_he: String
    var name_en: String
    var category: String
    var primary: [String]
    var secondary: [String]
    var equipment: [String]
    var difficulty: String
    var movement: String
    var instructions: [String]
    var breathing: String
    var mistakes: [String]
    var tips: [String]
    var range_of_motion: String
    var safety: [String]
    var stresses: [String]
    var rig: String?

    init(_ e: Exercise, owner: ID) {
        id = e.id; user_id = owner; name_he = e.name_he; name_en = e.name_en; category = e.category; primary = e.primary
        secondary = e.secondary; equipment = e.equipment; difficulty = e.difficulty; movement = e.movement
        instructions = e.instructions; breathing = e.breathing; mistakes = e.mistakes; tips = e.tips
        range_of_motion = e.range_of_motion; safety = e.safety; stresses = e.stresses; rig = e.rig
    }

    var exercise: Exercise {
        Exercise(id: id, user_id: user_id, name_he: name_he, name_en: name_en, category: category, primary: primary, secondary: secondary,
                 equipment: equipment, difficulty: difficulty, movement: movement, instructions: instructions, breathing: breathing,
                 mistakes: mistakes, tips: tips, range_of_motion: range_of_motion, safety: safety, stresses: stresses, rig: rig)
    }
}

struct WorkoutSession: OwnedRow {
    var id: ID
    var user_id: ID
    var workout_day_id: ID?
    var name: String
    var date: ISODate
    var started_at: ISODateTime
    var ended_at: ISODateTime?
    var status: String           // in_progress | completed | abandoned
    var notes: String?
}

struct WorkoutSet: OwnedRow {
    var id: ID
    var user_id: ID
    var session_id: ID
    var exercise_id: ID
    var set_index: Int
    var reps: Int
    var weight_kg: Double
    var completed_at: ISODateTime
    var is_pr: Bool
}

struct PersonalRecord: OwnedRow {
    var id: ID
    var user_id: ID
    var exercise_id: ID
    var kind: String             // weight | e1rm | reps_at_weight | volume
    var value: Double
    var weight_kg: Double
    var reps: Int
    var date: ISODate
    var set_id: ID?
}

// MARK: - Body, habits, schedule

struct BodyMeasurement: OwnedRow {
    var id: ID
    var user_id: ID
    var date: ISODate
    var weight_kg: Double?
    var body_fat_pct: Double?
    var waist_cm: Double?
    var chest_cm: Double?
    var arm_cm: Double?
    var thigh_cm: Double?
    var notes: String?
}

struct WaterLog: OwnedRow {
    var id: ID
    var user_id: ID
    var date: ISODate
    var amount_ml: Int
    var logged_at: ISODateTime
}

struct Reminder: OwnedRow {
    var id: ID
    var user_id: ID
    var type: String             // meal | workout | water | rest | weigh_in | photo
    var title: String
    var time: HHMM
    var days: [Int]
    var enabled: Bool
}

struct DailyHabit: OwnedRow {
    var id: ID
    var user_id: ID
    var date: ISODate
    var habit: String            // steps | sleep_h | active_kcal | ...
    var value: Double
    var source: String           // manual | apple_health
}

struct ScheduleOverride: OwnedRow {
    var id: ID
    var user_id: ID
    var date: ISODate
    var item_key: String         // "meal:<id>" | "workout:<dayId>"
    var new_time: HHMM
}

// MARK: - Helpers

extension Double {
    var round1: Double { (self * 10).rounded() / 10 }
    /// "80" for whole numbers, "80.5" otherwise.
    var clean: String {
        self == rounded() ? String(Int(self)) : String(format: "%.1f", self)
    }
}

func newID() -> ID { UUID().uuidString.lowercased() }
