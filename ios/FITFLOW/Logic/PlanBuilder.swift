import Foundation

/// Builds a weekly training plan from a level, a number of workouts a week and where the
/// user trains. Each workout focuses on some of: back, chest, legs, abs. No AI: the
/// exercises come from the built-in library, chosen by level and equipment.
enum PlanBuilder {
    enum Level: String, CaseIterable, Identifiable {
        case beginner, intermediate, advanced
        var id: String { rawValue }
        var title: String { ["beginner": "מתחיל", "intermediate": "בינוני", "advanced": "מתקדם"][rawValue]! }
        var blurb: String {
            switch self {
            case .beginner: "מכונות ותרגילים פשוטים, 3 סטים של 10-12, מנוחה נוחה."
            case .intermediate: "תרגילים מורכבים עם מוטות ומשקולות, 3-4 סטים של 8-10."
            case .advanced: "נפח גבוה ותרגילי כוח כבדים, 4 סטים של 6-8."
            }
        }
        var rank: Int { Level.allCases.firstIndex(of: self)! }
    }

    enum Place: String, CaseIterable, Identifiable {
        case gym, home
        var id: String { rawValue }
        var title: String { self == .gym ? "חדר כושר" : "בבית" }
        /// Equipment that counts as available here. A bench or mat alone never makes an exercise doable at home
        /// (a barbell bench press needs the barbell); see `fits`. Home matches FlexBuilder's `.home` (no pull-up bar),
        /// so a home plan never needs gear that the flexible workout would then swap out.
        var equipment: Set<String> {
            self == .gym ? [] : ["bodyweight", "mat", "dumbbell", "bench", "kettlebell"]
        }
    }

    enum Group: String, CaseIterable, Identifiable {
        case back, chest, legs, abs
        var id: String { rawValue }
        var title: String { ["back": "גב", "chest": "חזה", "legs": "רגליים", "abs": "בטן"][rawValue]! }
        var icon: String {
            switch self {
            case .back: "figure.rower"
            case .chest: "figure.strengthtraining.traditional"
            case .legs: "figure.step.training"
            case .abs: "figure.core.training"
            }
        }
        /// Library exercises for this group, in order of preference. The first ones are the original picks (so gym
        /// plans stay as they were); the rest widen the choice: at home they replace what needs a gym, and a group
        /// trained twice a week rotates through more of them. Level and place filter the list in `available`.
        var candidates: [String] {
            switch self {
            case .chest: ["bench_press", "incline_db_press", "pushup", "cable_fly", "dips", "close_grip_bench",
                          "machine_chest_press", "db_bench_press", "incline_machine_press", "db_fly", "low_to_high_cable_fly",
                          "incline_pushup", "db_floor_press", "wide_pushup", "incline_db_fly", "decline_pushup", "decline_db_press"]
            case .back: ["lat_pulldown", "barbell_row", "pullup", "seated_cable_row", "db_row", "deadlift", "face_pull",
                         "machine_row", "chest_supported_db_row", "assisted_pullup", "t_bar_row", "chin_up", "straight_arm_pulldown",
                         "negative_pullup", "db_bent_over_row", "inverted_row", "back_extension", "renegade_row", "superman"]
            case .legs: ["back_squat", "goblet_squat", "leg_press", "rdl", "lunge", "bulgarian_split_squat", "leg_curl",
                         "leg_extension", "hip_thrust", "glute_bridge", "calf_raise",
                         "hack_squat", "seated_leg_curl", "db_squat", "db_deadlift", "db_split_squat", "reverse_lunge", "db_step_up",
                         "smith_squat", "db_hip_thrust", "single_leg_db_rdl", "db_sumo_squat", "air_squat", "seated_calf_raise",
                         "db_front_squat", "single_leg_glute_bridge", "nordic_curl"]
            case .abs: ["plank", "hanging_knee_raise", "crunch", "dead_bug",
                        "reverse_crunch", "bicycle_crunch", "cable_crunch", "pallof_press", "lying_leg_raise", "side_plank",
                        "hollow_hold", "bird_dog", "v_up", "hanging_leg_raise"]
            }
        }
    }

    enum Kind: String, CaseIterable, Identifiable {
        case strength, running, cardio
        var id: String { rawValue }
        var title: String { ["strength": "כוח", "running": "ריצה", "cardio": "אירובי"][rawValue]! }
        var icon: String { ["strength": "dumbbell.fill", "running": "figure.run", "cardio": "heart.fill"][rawValue]! }
        func blurb(_ l: Level) -> String {
            switch (self, l) {
            case (.strength, _): l.blurb
            case (.running, .beginner): "מאפס ל-5 ק״מ: ריצה והליכה לסירוגין, בלי לחץ על הקצב."
            case (.running, .intermediate): "5 עד 10 ק״מ: ריצה קלה, אינטרוולים, טמפו וריצה ארוכה."
            case (.running, .advanced): "חצי מרתון: נפח גבוה, אינטרוולים ארוכים וריצת סף."
            case (.cardio, .beginner): "הליכה בשיפוע, אופניים וחתירה בעצימות נוחה."
            case (.cardio, .intermediate): "שילוב של אירובי רציף ואינטרוולים במכשירים."
            case (.cardio, .advanced): "HIIT, מעגלים ואינטרוולים בעצימות גבוהה."
            }
        }
    }

    struct Options: Equatable {
        var kind: Kind = .strength
        var level: Level = .beginner
        var days = 3
        var place: Place = .gym
        var time = "18:00"
        /// Week of the plan, from 1. Later weeks are harder, with a lighter week now and then.
        var week = 1
    }

    /// The focus of each workout for a number of workouts a week.
    static func split(_ days: Int) -> [[Group]] {
        switch days {
        case ...2: [[.chest, .back], [.legs, .abs]]
        case 3: [[.chest, .abs], [.back], [.legs, .abs]]
        case 4: [[.chest], [.back], [.legs], [.abs, .chest, .back]]
        case 5: [[.chest], [.back], [.legs], [.abs], [.chest, .back]]
        default: [[.chest], [.back], [.legs, .abs], [.chest], [.back], [.legs, .abs]]
        }
    }

    /// Spread over the week (0 = Sunday), with rest days in between where possible.
    static func weekdays(_ days: Int) -> [Int] {
        switch days {
        case ...2: [0, 3]
        case 3: [0, 2, 4]
        case 4: [0, 1, 3, 4]
        case 5: [0, 1, 2, 4, 5]
        default: [0, 1, 2, 3, 4, 5]
        }
    }

    static func title(_ groups: [Group]) -> String {
        let names = groups.map(\.title)
        guard names.count > 1 else { return names.first ?? "אימון" }
        return names.dropLast().joined(separator: ", ") + " ו" + names.last!
    }

    static func build(_ o: Options, focus: [[Group]]? = nil) -> [DraftDay] {
        if o.kind != .strength { return buildCardio(o) }
        let focus = focus ?? split(o.days)
        let wds = weekdays(focus.count)
        var used: [Group: Int] = [:]   // so a group trained twice a week gets different exercises
        return focus.enumerated().map { i, groups in
            var exercises: [DraftExercise] = []
            for (j, g) in groups.enumerated() {
                let count = howMany(g, level: o.level, main: j == 0, shared: groups.count > 1)
                let pool = available(g, o)
                let start = used[g, default: 0]
                // Walk the pool from where this group left off, skipping a second vertical pull on the same day.
                var pick: [Exercise] = [], steps = 0
                while pick.count < min(count, pool.count) && steps < pool.count {
                    let ex = pool[(start + steps) % pool.count]
                    steps += 1
                    let taken = exercises.map(\.exercise_id) + pick.map(\.id)
                    if Self.verticalPulls.contains(ex.id) && taken.contains(where: { Self.verticalPulls.contains($0 ?? "") }) { continue }
                    pick.append(ex)
                }
                used[g] = start + max(count, steps)
                exercises += pick.map { progressStrength(draft($0, group: g, level: o.level), group: g, week: o.week) }
            }
            return DraftDay(name: title(groups), weekday: i < wds.count ? wds[i] : nil, time: o.time, is_rest: false,
                            muscle_groups: groups.map(\.rawValue), exercises: exercises)
        }
    }

    /// Whether the exercise can be done at the place: any of its equipment is there, not counting a bench or mat.
    static func fits(_ ex: Exercise, _ place: Place) -> Bool {
        guard place != .gym else { return true }
        let need = Set(ex.equipment).subtracting(["bench", "mat"])
        return need.isEmpty || !need.isDisjoint(with: place.equipment)
    }

    /// Bar pulls that train the same thing: at most one of them a day.
    static let verticalPulls: Set<String> = ["pullup", "chin_up", "assisted_pullup", "negative_pullup"]
    /// Easier versions of a movement, for beginners only: past that level the full movement replaces them.
    static let regressions: Set<String> = ["assisted_pullup", "negative_pullup", "incline_pushup", "knee_pushup"]

    private static func available(_ g: Group, _ o: Options) -> [Exercise] {
        let all = g.candidates.compactMap { Library.shared.builtIn($0) }
        let fits = all.filter { ex in
            let rank = Level(rawValue: ex.difficulty)?.rank ?? 0
            if o.level.rank > 0 && regressions.contains(ex.id) { return false }
            return rank <= o.level.rank && Self.fits(ex, o.place)
        }
        return fits.isEmpty ? all.filter { Self.fits($0, o.place) } : fits
    }

    private static func howMany(_ g: Group, level: Level, main: Bool, shared: Bool) -> Int {
        let base = g == .abs ? [2, 2, 3][level.rank] : [3, 4, 5][level.rank]
        return shared && !main ? max(2, base - 1) : base
    }

    private static func draft(_ ex: Exercise, group: Group, level: Level) -> DraftExercise {
        let compound = ["bench_press", "barbell_row", "pullup", "deadlift", "back_squat", "rdl", "leg_press", "dips",
                        "hip_thrust", "incline_db_press", "lat_pulldown",
                        "machine_chest_press", "db_bench_press", "incline_machine_press", "machine_row", "chest_supported_db_row",
                        "t_bar_row", "chin_up", "db_bent_over_row", "hack_squat", "db_squat", "db_deadlift",
                        "smith_squat", "db_front_squat", "db_hip_thrust"].contains(ex.id)
        if group == .abs {
            // Holds are timed; side plank per side.
            let holds = ["plank": ["30 שנ׳", "45 שנ׳", "60 שנ׳"], "hollow_hold": ["20 שנ׳", "30 שנ׳", "40 שנ׳"],
                         "side_plank": ["20 שנ׳", "30 שנ׳", "45 שנ׳"]]
            let reps = holds[ex.id]?[level.rank] ?? ["12", "15", "15-20"][level.rank]
            return DraftExercise(name: ex.name_he, exercise_id: ex.id, sets: [2, 3, 3][level.rank], reps: reps, weight_kg: nil, rest_sec: 45)
        }
        switch level {
        case .beginner:
            return DraftExercise(name: ex.name_he, exercise_id: ex.id, sets: 3, reps: "10-12", weight_kg: nil, rest_sec: 75)
        case .intermediate:
            return DraftExercise(name: ex.name_he, exercise_id: ex.id, sets: compound ? 4 : 3, reps: compound ? "8-10" : "10-12",
                                 weight_kg: nil, rest_sec: compound ? 90 : 60)
        case .advanced:
            return DraftExercise(name: ex.name_he, exercise_id: ex.id, sets: 4, reps: compound ? "6-8" : "10-12",
                                 weight_kg: nil, rest_sec: compound ? 120 : 60)
        }
    }

    // MARK: Running and cardio

    /// A timed session: segments, each with repeats, a length and the recovery between repeats.
    private struct Session {
        var name: String
        var minutes: Int
        var parts: [(String, Int, String, Int)]   // name, repeats, length, recovery seconds
    }

    private static func sessions(_ kind: Kind, _ l: Level) -> [Session] {
        let warm = ("חימום: הליכה מהירה", 1, "5 דק׳", 0)
        let cool = ("שחרור: הליכה ומתיחות", 1, "5 דק׳", 0)
        switch (kind, l) {
        case (.running, .beginner):
            return [
                Session(name: "ריצה והליכה", minutes: 30, parts: [warm, ("ריצה קלה", 8, "1 דק׳", 90), cool]),
                Session(name: "ריצה והליכה ארוכה", minutes: 35, parts: [warm, ("ריצה קלה", 6, "2 דק׳", 120), cool]),
                Session(name: "הליכה מהירה", minutes: 35, parts: [("הליכה מהירה", 1, "35 דק׳", 0)]),
            ]
        case (.running, .intermediate):
            return [
                Session(name: "ריצה קלה", minutes: 35, parts: [("ריצה קלה (אפשר לדבר)", 1, "30 דק׳", 0), cool]),
                Session(name: "אינטרוולים", minutes: 40, parts: [("ריצה קלה לחימום", 1, "10 דק׳", 0), ("ריצה מהירה", 6, "400 מ׳", 90), cool]),
                Session(name: "ריצת טמפו", minutes: 40, parts: [("ריצה קלה לחימום", 1, "10 דק׳", 0), ("טמפו (קשה אבל יציב)", 1, "20 דק׳", 0), cool]),
                Session(name: "ריצה ארוכה", minutes: 55, parts: [("ריצה ארוכה בקצב נוח", 1, "50 דק׳", 0), cool]),
            ]
        case (.running, .advanced):
            return [
                Session(name: "ריצה קלה", minutes: 50, parts: [("ריצה קלה", 1, "45 דק׳", 0), ("ספרינטים קצרים", 6, "20 שנ׳", 60)]),
                Session(name: "אינטרוולים ארוכים", minutes: 60, parts: [("ריצה קלה לחימום", 1, "15 דק׳", 0), ("ריצה בקצב 10 ק״מ", 6, "800 מ׳", 120), cool]),
                Session(name: "ריצת סף", minutes: 55, parts: [("ריצה קלה לחימום", 1, "10 דק׳", 0), ("קצב סף", 3, "10 דק׳", 120), cool]),
                Session(name: "ריצה ארוכה", minutes: 90, parts: [("ריצה ארוכה, 10 דק׳ אחרונות מהירות", 1, "85 דק׳", 0), cool]),
                Session(name: "ריצת התאוששות", minutes: 30, parts: [("ריצה איטית מאוד", 1, "30 דק׳", 0)]),
            ]
        case (.cardio, .beginner):
            return [
                Session(name: "הליכה בשיפוע", minutes: 35, parts: [("הליכה בשיפוע", 1, "30 דק׳", 0), cool]),
                Session(name: "אופניים וחתירה", minutes: 35, parts: [("אופני כושר", 1, "20 דק׳", 0), ("מכונת חתירה", 1, "10 דק׳", 0), cool]),
                Session(name: "אופניים רציף", minutes: 35, parts: [("אופני כושר בעצימות נוחה", 1, "30 דק׳", 0), cool]),
                // From a fourth workout a week: another gentle machine, so it is not the same three on repeat.
                Session(name: "אליפטיקל", minutes: 30, parts: [("אליפטיקל", 1, "25 דק׳", 0), cool]),
            ]
        case (.cardio, .intermediate):
            return [
                Session(name: "אינטרוולים באופניים", minutes: 35, parts: [warm, ("אופניים מהר", 8, "1 דק׳", 60), cool]),
                Session(name: "הליכה בשיפוע", minutes: 45, parts: [("הליכה בשיפוע גבוה", 1, "40 דק׳", 0), cool]),
                Session(name: "חתירה", minutes: 35, parts: [warm, ("מכונת חתירה", 4, "500 מ׳", 90), cool]),
                Session(name: "אירובי משולב", minutes: 45, parts: [("הליכה בשיפוע", 1, "15 דק׳", 0), ("אופני כושר", 1, "15 דק׳", 0), ("מכונת חתירה", 1, "10 דק׳", 0)]),
                Session(name: "אליפטיקל ומדרגות", minutes: 40, parts: [("אליפטיקל", 1, "20 דק׳", 0), ("מכונת מדרגות", 1, "10 דק׳", 0), cool]),
            ]
        case (.cardio, .advanced):
            return [
                Session(name: "HIIT", minutes: 30, parts: [warm, ("ספרינט באופניים", 10, "30 שנ׳", 30), cool]),
                Session(name: "מעגל אירובי", minutes: 40, parts: [warm, ("ברפי", 4, "45 שנ׳", 15), ("קפיצות חבל", 4, "1 דק׳", 15), ("מטפסי הרים", 4, "45 שנ׳", 60), cool]),
                Session(name: "חתירה עצימה", minutes: 40, parts: [warm, ("מכונת חתירה", 6, "500 מ׳", 60), cool]),
                Session(name: "אירובי ארוך", minutes: 60, parts: [("אופני כושר בקצב יציב", 1, "55 דק׳", 0), cool]),
                Session(name: "אינטרוולים בשיפוע", minutes: 35, parts: [warm, ("הליכה בשיפוע מקסימלי", 8, "1 דק׳", 60), cool]),
                Session(name: "סקי-ארג ואופני אוויר", minutes: 40, parts: [warm, ("סקי-ארג", 6, "250 מ׳", 60), ("אופני אוויר", 6, "30 שנ׳", 30), cool]),
            ]
        case (.strength, _):
            return []
        }
    }

    private static func buildCardio(_ o: Options) -> [DraftDay] {
        let list = sessions(o.kind, o.level)
        let wds = weekdays(o.days)
        let ids = ["אופני כושר": "bike", "מכונת חתירה": "rower", "הליכה בשיפוע": "treadmill_walk", "אופני כושר בעצימות נוחה": "bike",
                   "אופני כושר בקצב יציב": "bike", "אופניים מהר": "bike", "ספרינט באופניים": "assault_bike",
                   "הליכה בשיפוע גבוה": "treadmill_walk", "הליכה בשיפוע מקסימלי": "treadmill_walk",
                   "ברפי": "burpee", "קפיצות חבל": "jump_rope", "מטפסי הרים": "mountain_climber",
                   "אליפטיקל": "elliptical", "מכונת מדרגות": "stair_climber", "סקי-ארג": "ski_erg", "אופני אוויר": "assault_bike",
                   "קפיצות פיסוק": "jumping_jacks", "הרמת ברכיים גבוהה": "high_knees"]
        return (0..<o.days).map { i in
            let s = progressCardio(list[i % list.count], index: i % list.count, o)
            let exercises = s.parts.map { p in
                DraftExercise(name: p.0, exercise_id: ids[p.0], sets: p.1, reps: p.2, weight_kg: nil, rest_sec: p.3)
            }
            return DraftDay(name: s.name, weekday: i < wds.count ? wds[i] : nil, time: o.time, is_rest: false,
                            muscle_groups: ["cardio"], exercises: exercises, minutes: s.minutes)
        }
    }

    // MARK: Weekly progression

    /// Where a week sits in the 4-week wave: build, build, peak, lighter.
    static func isLightWeek(_ week: Int) -> Bool { week > 1 && week % 4 == 0 }

    /// What changes this week, in a sentence (shown when a new week starts).
    static func weekNote(_ o: Options) -> String {
        if isLightWeek(o.week) { return "שבוע קל יותר, כדי שהגוף יתאושש ויתחזק." }
        switch o.kind {
        case .strength: return o.week >= 3 ? "נוסף סט לתרגילים המרכזיים." : "אותו נפח, נסה להוסיף משקל קטן."
        case .running where o.level == .beginner: return "קטעי הריצה מתארכים: \(c25k(o.week).run)."
        case .running, .cardio: return "הקטעים מתארכים מעט ונוספות חזרות."
        }
    }

    private static func progressStrength(_ e: DraftExercise, group: Group, week: Int) -> DraftExercise {
        var e = e
        guard group != .abs else { return e }
        if isLightWeek(week) { e.sets = max(2, e.sets - 1) }
        else if (week - 1) % 4 >= 2 { e.sets = min(5, e.sets + 1) }   // weeks 3 and 7 of each wave: one more set
        return e
    }

    /// Couch to 5K: (repeats, run length, recovery seconds) for a week.
    private static func c25k(_ week: Int) -> (reps: Int, run: String, rest: Int) {
        let table: [(Int, String, Int)] = [(8, "1 דק׳", 90), (6, "90 שנ׳", 120), (5, "3 דק׳", 90), (4, "5 דק׳", 120),
                                           (3, "8 דק׳", 120), (2, "12 דק׳", 120), (1, "25 דק׳", 0), (1, "30 דק׳", 0)]
        return table[min(max(week, 1), table.count) - 1]
    }

    private static func progressCardio(_ s: Session, index: Int, _ o: Options) -> Session {
        var s = s
        let w = o.week
        if o.kind == .running && o.level == .beginner {
            guard index < 2 else {
                // The third session turns from walking into easy running halfway through the programme.
                if w >= 5 { s.name = "ריצה קלה רציפה"; s.parts = [("ריצה קלה", 1, "\(min(30, 10 + (w - 5) * 5)) דק׳", 0)]; s.minutes = min(30, 10 + (w - 5) * 5) + 5 }
                return s
            }
            let c = c25k(w)
            s.parts = s.parts.map { p in p.0 == "ריצה קלה" ? (c.reps > 1 ? "ריצה קלה" : "ריצה רציפה", c.reps, c.run, c.rest) : p }
            s.minutes = 10 + c.reps * ((Segment.seconds(c.run) ?? 60) + c.rest) / 60
            return s
        }
        // Others: long pieces grow about 5% a week (up to +50%), intervals gain a repeat every two weeks.
        let light = isLightWeek(w)
        let grow = light ? 0.85 : min(1.5, 1 + 0.05 * Double(w - 1 - (w - 1) / 4))
        let extra = light ? -1 : min(3, (w - 1) / 2)
        var minutes = 0
        s.parts = s.parts.map { p in
            var p = p
            if p.1 > 1 { p.1 = max(2, p.1 + extra) }
            else if let sec = Segment.seconds(p.2), sec >= 600, !p.0.hasPrefix("שחרור"), !p.0.hasPrefix("חימום") {
                let m = Int((Double(sec / 60) * grow / 5).rounded()) * 5
                p.2 = "\(max(5, m)) דק׳"
            }
            minutes += p.1 * ((Segment.seconds(p.2) ?? 120) + p.3) / 60
            return p
        }
        s.minutes = max(s.minutes / 2, minutes)
        return s
    }

    // MARK: Remembering how a plan was built

    /// Stored in the plan's source_text so later weeks can be rebuilt from the same choices.
    static func encode(_ o: Options, focus: [[Group]], start: ISODate) -> String {
        let f = focus.map { $0.map(\.rawValue).joined(separator: ",") }.joined(separator: ";")
        return ["builder:v1", o.kind.rawValue, o.level.rawValue, "\(o.days)", o.place.rawValue, o.time, f, start].joined(separator: "|")
    }

    static func decode(_ text: String?) -> (Options, [[Group]], ISODate)? {
        guard let parts = text?.components(separatedBy: "|"), parts.count == 8, parts[0] == "builder:v1",
              let kind = Kind(rawValue: parts[1]), let level = Level(rawValue: parts[2]), let days = Int(parts[3]),
              let place = Place(rawValue: parts[4]) else { return nil }
        let focus = parts[6].components(separatedBy: ";").map { $0.components(separatedBy: ",").compactMap(Group.init(rawValue:)) }
        return (Options(kind: kind, level: level, days: days, place: place, time: parts[5]), focus, parts[7])
    }

    static func week(since start: ISODate, today: ISODate = Clock.today()) -> Int { max(1, Clock.daysBetween(start, today) / 7 + 1) }

    #if DEBUG
    static func dump() {
        for kind in Kind.allCases { for level in Level.allCases {
            for week in [1, 2, 3, 4, 5, 8, 12] {
                let o = Options(kind: kind, level: level, days: 3, place: .gym, time: "18:00", week: week)
                let line = build(o).map { d in d.name + "[" + d.exercises.map { "\($0.name) \($0.sets)×\($0.reps)/\($0.rest_sec)" }.joined(separator: ", ") + "]" + (d.minutes.map { " \($0)m" } ?? "") }
                NSLog("PBDUMP \(kind.rawValue) \(level.rawValue) w\(week): " + line.joined(separator: " | "))
            }
        } }
        // Week 1 of every place and level at 3 and 6 days, and 6-day cardio (the new machines show from day 4 on).
        for kind in Kind.allCases { for place in Place.allCases { for level in Level.allCases { for days in [3, 6] {
            if kind != .strength && (place == .home || days == 3) { continue }
            let o = Options(kind: kind, level: level, days: days, place: place, time: "18:00", week: 1)
            let line = build(o).map { d in d.name + "[" + d.exercises.map { "\($0.exercise_id ?? "-"):\($0.sets)×\($0.reps)" }.joined(separator: ", ") + "]" }
            NSLog("PBPLACE \(kind.rawValue) \(place.rawValue) \(level.rawValue) \(days)d: " + line.joined(separator: " | "))
        } } } }
    }
    #endif
}
