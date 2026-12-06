import Foundation

// Flexible workout: fits a planned day (or a quick workout from scratch) into the minutes the
// user has and the equipment where they train. Pure and deterministic: the same input always
// gives the same plan. Nothing here touches the store or the database.

// MARK: - Types

enum FlexPlace: String, CaseIterable, Codable, Identifiable {
    case gym, home, bodyweight, outdoors
    var id: String { rawValue }
    var title: String {
        switch self {
        case .gym: "חדר כושר"
        case .home: "בבית עם משקולות"
        case .bodyweight: "משקל גוף בלבד"
        case .outdoors: "בחוץ"
        }
    }
    var icon: String {
        switch self {
        case .gym: "dumbbell.fill"
        case .home: "house.fill"
        case .bodyweight: "figure.strengthtraining.functional"
        case .outdoors: "tree.fill"
        }
    }
    /// nil = everything available. A bench and a mat never count as missing (a chair, park bench or floor will do).
    /// Gym only: barbell, cable, machine, smith, sled, box and every cardio machine (treadmill, bike, rower, elliptical,
    /// stair, ski_erg). A jump rope counts at home (cheap and common) but not for "body weight only" or outdoors,
    /// where a missing rope is swapped for rope-free cardio. A plyo box stays gym only: jumping onto a home chair is unsafe.
    var equipment: Set<String>? {
        switch self {
        case .gym: nil
        case .home: ["dumbbell", "kettlebell", "bodyweight", "jump_rope"]
        case .bodyweight: ["bodyweight"]
        case .outdoors: ["bodyweight", "pullup_bar", "dip_bars"]
        }
    }
    /// Equipment typical of the place: +5 when a substitute uses it.
    var signature: String? { self == .home ? "dumbbell" : self == .outdoors ? "pullup_bar" : nil }
    /// "where" phrase for notes ("לגב אין תרגיל מתאים בבית").
    var wherePhrase: String {
        switch self {
        case .gym: "בחדר הכושר"
        case .home: "בבית"
        case .bodyweight: "בלי ציוד"
        case .outdoors: "בחוץ"
        }
    }
}

enum FlexFocus: String, CaseIterable, Codable, Identifiable {   // quick workouts only
    case full, upper, lower, core
    var id: String { rawValue }
    var title: String {
        switch self {
        case .full: "כל הגוף"
        case .upper: "פלג גוף עליון"
        case .lower: "רגליים וישבן"
        case .core: "בטן וליבה"
        }
    }
    var icon: String {
        switch self {
        case .full: "figure.mixed.cardio"
        case .upper: "figure.strengthtraining.traditional"
        case .lower: "figure.step.training"
        case .core: "figure.core.training"
        }
    }
    var groups: [String] {
        switch self {
        case .full: ["legs", "chest", "back", "abs"]
        case .upper: ["chest", "back", "shoulders", "arms"]
        case .lower: ["legs", "glutes"]
        case .core: ["abs"]
        }
    }
}

struct FlexRow: Codable, Hashable {
    enum Change: String, Codable { case kept, trimmed, swapped, added }
    var exercise_id: ID
    var sets: Int
    var reps: String
    var weight_kg: Double?
    var rest_sec: Int
    var pair: Int?                // superset number 1, 2, …; both rows of a pair are adjacent
    var change: Change
    var note: String?             // caption shown in preview and live (supersets, machine stand-ins, warm-up)
    var original_exercise_id: ID? // when swapped
    var original_sets: Int?
    var original_rest: Int?
    var original_reps: String?
    var sourceIndex: Int          // index in the original plan (Int.max for added rows)
}

struct FlexDrop: Codable, Hashable {
    enum Reason: String, Codable { case time, equipment }
    var exercise_id: ID
    var reason: Reason
}

struct FlexPlan: Codable, Equatable {
    var minutes: Int              // budget chosen
    var place: FlexPlace
    var focus: FlexFocus?         // quick only
    var dayId: ID?                // nil = quick from scratch
    var name: String              // session name
    var rows: [FlexRow]
    var dropped: [FlexDrop]
    var notes: [String]           // banner lines
    var warmupSec: Int
    var estMinutes: Int           // ceil(cost/60), always <= minutes unless fitsAsIs
    var originalMinutes: Int?     // day.est_minutes
    var originalCount: Int?
    var fitsAsIs: Bool
    var fallback: Bool
    var shortenedSessionId: ID?   // set by "shorten open workout"
}

extension FlexPlan {
    /// Synthetic plan rows for the live screen, Live Activity and widgets. Never persisted to the DB.
    func workoutRows() -> [WorkoutDayExercise] {
        rows.enumerated().map { i, r in
            WorkoutDayExercise(id: "flex:\(i)", user_id: "", workout_day_id: dayId ?? "", exercise_id: r.exercise_id, sets: r.sets,
                               reps: r.reps, weight_kg: r.weight_kg, rest_sec: r.rest_sec, sort: i, notes: r.note)
        }
    }

    /// Superset number of an exercise in this plan, if it is in one.
    func pair(of exerciseId: ID) -> Int? { rows.first { $0.exercise_id == exerciseId }?.pair }
}

// MARK: - Builder

enum FlexBuilder {
    static let minuteOptions = [10, 15, 20, 30, 45]

    // MARK: Budget table

    enum SupersetMode { case on, whenNeeded, off }

    struct Budget {
        var maxExercises: Int
        var maxSets: Int
        var restFactor: Double
        var warmup: Int
        var supersets: SupersetMode
    }

    static func budget(_ m: Int) -> Budget {
        switch m {
        case ...10: Budget(maxExercises: 3, maxSets: 3, restFactor: 0.5, warmup: 0, supersets: .on)
        case ...15: Budget(maxExercises: 4, maxSets: 3, restFactor: 0.5, warmup: 60, supersets: .on)
        case ...20: Budget(maxExercises: 5, maxSets: 3, restFactor: 0.6, warmup: 120, supersets: .on)
        case ...30: Budget(maxExercises: 6, maxSets: 4, restFactor: 0.75, warmup: 180, supersets: .whenNeeded)
        default: Budget(maxExercises: 8, maxSets: 4, restFactor: 0.9, warmup: 300, supersets: .off)
        }
    }

    // MARK: Small helpers

    static func rank(_ difficulty: String) -> Int { ["beginner": 0, "intermediate": 1, "advanced": 2][difficulty] ?? 1 }
    static func round15(_ x: Double) -> Int { Int((x / 15).rounded()) * 15 }
    static func isCompound(_ e: Exercise?) -> Bool { ["push", "pull", "squat", "hinge", "lunge"].contains(e?.movement ?? "") }

    /// push, pull, lower, core, cardio or mobility.
    static func region(_ e: Exercise?) -> String? {
        guard let e else { return nil }
        switch e.category {
        case "chest", "shoulders", "triceps": return "push"
        case "back", "biceps": return "pull"
        case "legs", "glutes": return "lower"
        case "abs": return "core"
        case "cardio": return "cardio"
        case "mobility": return "mobility"
        default: return nil
        }
    }

    /// Muscles a day's group stands for.
    static func muscles(ofGroup g: String) -> Set<String> {
        switch g {
        case "chest": ["chest"]
        case "back": ["back", "lats"]
        case "legs": ["quads", "glutes", "hamstrings", "calves"]
        case "glutes": ["glutes"]
        case "abs": ["abs", "obliques"]
        case "shoulders": ["shoulders"]
        case "biceps": ["biceps"]
        case "triceps": ["triceps"]
        case "arms": ["biceps", "triceps"]
        default: [g]
        }
    }

    /// Regions a group (or a muscle used as a group) belongs to.
    static func regions(ofGroup g: String) -> Set<String> {
        switch g {
        case "chest", "shoulders", "triceps": ["push"]
        case "back", "lats", "biceps", "traps": ["pull"]
        case "arms": ["push", "pull"]
        case "legs", "glutes", "quads", "hamstrings", "calves", "adductors": ["lower"]
        case "abs", "obliques": ["core"]
        default: []
        }
    }

    static func groupTitle(_ g: String) -> String { PlanBuilder.Group(rawValue: g)?.title ?? Labels.category[g] ?? Labels.muscle[g] ?? g }

    /// Upper bound of a rep range ("8-10" → 10), nil when it is not numeric.
    static func repsUpper(_ reps: String) -> Int? { PlanTarget.parseReps(reps).map { $0.1 ?? $0.0 } }

    static func meters(_ reps: String) -> Double? {
        guard Segment.isDistance(reps) else { return nil }
        let num = Double(String(reps.prefix { $0.isNumber || $0 == "." })) ?? 0
        return reps.contains("ק״מ") ? num * 1000 : num
    }

    /// Seconds of work in one set.
    static func work(_ reps: String) -> Int {
        if let s = Segment.seconds(reps) { return s }
        if let m = meters(reps) { return Int(m / 3) }
        return 40
    }

    static func available(_ e: Exercise, at p: FlexPlace) -> Bool {
        guard let eq = p.equipment else { return true }
        let need = Set(e.equipment).subtracting(["bench", "mat"])   // a chair, park bench or floor will do
        return need.isEmpty || !need.isDisjoint(with: eq)
    }

    static func plankReps(_ level: Int) -> String { ["30 שנ׳", "45 שנ׳", "60 שנ׳"][min(max(level, 0), 2)] }

    static func derivedFocus(_ day: WorkoutDay) -> FlexFocus {
        let g = Set(day.muscle_groups)
        if g.isEmpty { return .full }
        if g.isSubset(of: ["chest", "back", "shoulders", "arms", "biceps", "triceps", "lats"]) { return .upper }
        if g.isSubset(of: ["legs", "glutes", "quads", "hamstrings", "calves"]) { return .lower }
        if g.isSubset(of: ["abs", "obliques"]) { return .core }
        return .full
    }

    /// A timed or distance row, or a cardio exercise.
    static func isCardioRow(_ r: WorkoutDayExercise, _ ex: Exercise?) -> Bool { Segment.applies(r.reps) || ex?.category == "cardio" }

    /// Cardio when every row is cardio work, or when a day tagged cardio is mostly cardio work. A strength day
    /// with a treadmill warm-up (its muscle groups then include "cardio") stays a strength day.
    static func isCardioDay(_ day: WorkoutDay?, rows: [WorkoutDayExercise], exercise: (ID) -> Exercise?) -> Bool {
        guard !rows.isEmpty else { return day?.muscle_groups.contains("cardio") == true }
        let n = rows.filter { isCardioRow($0, exercise($0.exercise_id)) }.count
        if n == rows.count { return true }
        return day?.muscle_groups.contains("cardio") == true && n * 2 > rows.count
    }

    /// Superset captions (old and current wording): dropped when a row is no longer paired.
    static func isPairNote(_ n: String) -> Bool { n.hasPrefix("סופרסט") || n.hasPrefix("לסירוגין עם") }

    /// No load at all (body weight, a bar or bars).
    static func unloaded(_ e: Exercise) -> Bool { Set(e.equipment).isDisjoint(with: ["barbell", "dumbbell", "kettlebell", "cable", "machine"]) }

    /// "2 דק׳" / "45 שנ׳" for a number of seconds.
    static func timeLabel(_ sec: Int) -> String {
        sec < 120 ? "\(max(15, round15(Double(sec)))) שנ׳" : "\(Int((Double(sec) / 60).rounded())) דק׳"
    }

    /// A rough starting weight for a free-weight substitute of a loaded exercise (nil when there is nothing to go on).
    static func guessWeight(_ w: Double?, from o: Exercise, to n: Exercise) -> Double? {
        guard let w, w > 0, !Set(n.equipment).isDisjoint(with: ["dumbbell", "kettlebell"]) else { return nil }
        if !Set(o.equipment).isDisjoint(with: ["dumbbell", "kettlebell"]) { return w }
        // A bar, cable or machine load → about 3/8 of it in each hand, to the nearest 2 kg.
        return max(2, (w * 0.375 / 2).rounded() * 2)
    }

    // MARK: Substitution

    static func substitute(for o: Exercise, at p: FlexPlace, level: Int, exclude: Set<ID>) -> Exercise? {
        let op = Set(o.primary)
        var best: (Exercise, Int)?
        for c in Library.shared.exercises where c.id != o.id && !exclude.contains(c.id) && available(c, at: p) {
            if (c.category == "mobility") != (o.category == "mobility") { continue }
            if (c.category == "cardio") != (o.category == "cardio") { continue }
            let cp = Set(c.primary), cs = Set(c.secondary)
            guard !cp.isDisjoint(with: op) || !cs.isDisjoint(with: op) else { continue }
            var s = 0
            if c.movement == o.movement { s += 40 }
            s += 30 * cp.intersection(op).count
            s += 15 * cs.intersection(op).count
            if c.category == o.category { s += 15 } else if region(c) != nil && region(c) == region(o) { s += 10 }
            if let sig = p.signature, c.equipment.contains(sig) { s += 5 }
            // Cardio for cardio: all share the "cardio" primary, so the closest is the one using the same muscles.
            if o.category == "cardio" { s += 5 * Set(c.secondary).intersection(o.secondary).count }
            s -= 20 * max(0, rank(c.difficulty) - level)
            if s >= 25 && s > (best?.1 ?? Int.min) { best = (c, s) }
        }
        return best?.0
    }

    /// Reps for a substitute, from the original's.
    static func swappedReps(_ reps: String, orig o: Exercise, new n: Exercise, level: Int) -> String {
        if n.id == "plank" { return plankReps(level) }
        // Cardio for cardio keeps its time or distance.
        if n.category == "cardio" && o.category == "cardio" { return reps }
        if Segment.seconds(reps) != nil { return "12" }
        // A loaded movement done with body weight: heavy-set ranges are too few reps to be worth a set.
        if unloaded(n) && !unloaded(o) {
            if let r = ["pushup": "10-15", "dips": "8-12", "pullup": "5-10"][n.id] { return r }
            if let up = repsUpper(reps), up < 12 { return "12-15" }
        }
        return reps
    }

    // MARK: Working rows

    /// A row while the plan is being built.
    struct Work {
        var key: Int
        var exId: ID
        var ex: Exercise?
        var sets: Int
        var origSets: Int
        var reps: String
        var origReps: String
        var weight: Double?
        var rest: Int
        var origRest: Int
        var sourceIndex: Int
        var origExId: ID?
        var added = false
        var priority = 0
        var cap = 0
        var partner: Int?
        var note: String?
        var locked = false   // shorten: already started, never swapped

        var isSegment: Bool { Segment.applies(reps) }
    }

    static func cost(_ kept: [Work], warmup: Int) -> Int {
        var total = warmup
        var seen = Set<Int>()
        for w in kept where !seen.contains(w.key) {
            seen.insert(w.key)
            if let pk = w.partner, let p = kept.first(where: { $0.key == pk }) {
                seen.insert(pk)
                let s = w.sets
                total += s * (work(w.reps) + work(p.reps) + 15) + (s - 1) * max(w.rest, p.rest) + 30
            } else {
                total += w.sets * work(w.reps) + (w.sets - 1) * w.rest + 30
            }
        }
        return total
    }

    private static func eligible(_ a: Work, _ b: Work) -> Bool {
        guard !a.isSegment, !b.isSegment else { return false }
        // Unknown muscles (custom exercises) never pair: they may well work the same muscle.
        guard let pa = a.ex?.primary, let pb = b.ex?.primary, !pa.isEmpty, !pb.isEmpty, Set(pa).isDisjoint(with: pb),
              let ra = region(a.ex), let rb = region(b.ex) else { return false }
        let coreA = ra == "core", coreB = rb == "core"
        return ra != rb || (coreA != coreB)
    }

    private static func cutRest(_ orig: Int, compound: Bool, m: Int, factor: Double) -> Int {
        let floor = compound && m >= 30 ? 45 : 30
        return min(orig, max(floor, round15(Double(orig) * factor)))
    }

    // MARK: Strength core (§2.5 steps 4–12)

    private struct Core {
        var kept: [Work]
        var drops: [FlexDrop]
        var notes: [String]
        var total: Int
    }

    /// Picks, trims, pairs and grows rows to fit `minutes`. `seeds` are rows already available at the place.
    private static func strengthCore(seeds: [Work], groups: [String], minutes m: Int, place: FlexPlace, level: Int,
                                     warmup: Int, exclude: Set<ID>, topUp: Bool, equipmentLost: Set<String>) -> Core {
        let b = budget(m)
        let budgetSec = m * 60
        var targets = Set(groups.flatMap { muscles(ofGroup: $0) })
        if targets.isEmpty {
            let top = seeds.sorted { ($0.sourceIndex, $0.key) < ($1.sourceIndex, $1.key) }.prefix(2)
            targets = Set(top.flatMap { $0.ex?.primary ?? [] })
        }
        var drops: [FlexDrop] = []
        var notes: [String] = []

        // Priority and the cut rest.
        var items = seeds.map { w -> Work in
            var w = w
            let i = w.sourceIndex == Int.max ? 12 : w.sourceIndex
            var p = 100 - 8 * i
            if isCompound(w.ex) { p += 30 }
            if w.ex?.movement == "core" && targets.contains("abs") { p += 15 }
            if w.ex?.category == "mobility" { p -= 50 }
            if w.isSegment && w.ex?.movement != "core" { p -= 30 }
            if !Set(w.ex?.primary ?? []).isDisjoint(with: targets) { p += 20 }
            // A stand-in for a planned exercise ranks below the planned exercises that can be done as they are.
            if let o = w.origExId, o != w.exId { p -= 35 }
            w.priority = p
            w.rest = cutRest(w.origRest, compound: isCompound(w.ex), m: m, factor: b.restFactor)
            w.cap = min(w.origSets, b.maxSets)
            return w
        }
        let byPriority = items.enumerated().sorted { a, c in
            a.element.priority != c.element.priority ? a.element.priority > c.element.priority : a.offset < c.offset
        }.map(\.element)

        // Candidate order: the best row for each group first, then the rest by priority.
        var candidates: [Work] = []
        for g in groups {
            let gm = muscles(ofGroup: g)
            if let w = byPriority.first(where: { !Set($0.ex?.primary ?? []).isDisjoint(with: gm) }), !candidates.contains(where: { $0.key == w.key }) {
                candidates.append(w)
            }
        }
        for w in byPriority where !candidates.contains(where: { $0.key == w.key }) { candidates.append(w) }
        items = candidates

        var kept: [Work] = []
        func fits(_ k: [Work]) -> Bool { cost(k, warmup: warmup) <= budgetSec }

        /// Step 6 for one row: alone or paired, whatever fits; nil when it does not fit at all.
        func fit(_ c: Work, into kept: [Work]) -> [Work]? {
            var w = c
            w.sets = max(1, min(c.origSets, c.isSegment ? 1 : 2))
            let alone = kept + [w]
            var paired: [Work]?
            if b.supersets != .off, let pi = kept.firstIndex(where: { $0.partner == nil && eligible($0, w) }) {
                var k = kept, ww = w
                let s = min(k[pi].sets, ww.sets)
                k[pi].sets = s; ww.sets = s
                k[pi].partner = ww.key; ww.partner = k[pi].key
                paired = k + [ww]
            }
            switch b.supersets {
            case .on:
                if let p = paired, fits(p) { return p }
                if fits(alone) { return alone }
            case .whenNeeded:
                if fits(alone) { return alone }
                if let p = paired, fits(p) { return p }
            case .off:
                if fits(alone) { return alone }
            }
            // A timed row that does not fit whole: as many minutes as are left.
            if let sec = Segment.seconds(w.reps) {
                let remaining = budgetSec - cost(kept, warmup: warmup) - 30
                if remaining >= 60 && remaining < sec {
                    w.sets = 1; w.partner = nil
                    w.reps = "\(max(1, remaining / 60)) דק׳"
                    let a = kept + [w]
                    if fits(a) { return a }
                }
            }
            return nil
        }

        for c in items {
            if kept.count >= b.maxExercises { drops.append(FlexDrop(exercise_id: c.exId, reason: .time)); continue }
            if let k = fit(c, into: kept) { kept = k } else { drops.append(FlexDrop(exercise_id: c.exId, reason: .time)) }
        }
        if kept.isEmpty, var first = items.first {
            first.sets = 1
            kept = [first]
            drops.removeAll { $0.exercise_id == first.exId }
        }

        func grow() {
            let order = kept.enumerated().sorted { a, c in
                a.element.priority != c.element.priority ? a.element.priority > c.element.priority : a.offset < c.offset
            }.map(\.element.key)
            var grew = true
            while grew {
                grew = false
                var done = Set<Int>()
                for key in order where !done.contains(key) {
                    guard let i = kept.firstIndex(where: { $0.key == key }) else { continue }
                    done.insert(key)
                    var k = kept
                    if let pk = kept[i].partner, let j = kept.firstIndex(where: { $0.key == pk }) {
                        done.insert(pk)
                        guard kept[i].sets < min(kept[i].cap, kept[j].cap) else { continue }
                        k[i].sets += 1; k[j].sets += 1
                    } else {
                        guard kept[i].sets < kept[i].cap else { continue }
                        k[i].sets += 1
                    }
                    if fits(k) { kept = k; grew = true }
                }
            }
        }
        grow()

        // Top-up: a short plan with room left gets fillers for the day's regions.
        let dayRegions = Set(groups.flatMap { regions(ofGroup: $0) })
        func topUpWith(_ regionsAllowed: Set<String>) -> Int {
            let keptPrimary = Set(kept.flatMap { $0.ex?.primary ?? [] })
            let used = exclude.union(kept.map(\.exId))
            let fillers = Library.shared.exercises.enumerated().filter { _, e in
                available(e, at: place) && !used.contains(e.id) && e.category != "cardio" && e.category != "mobility"
                    && rank(e.difficulty) <= level + 1 && region(e).map(regionsAllowed.contains) == true
                    && Set(e.primary).isDisjoint(with: keptPrimary)
            }.sorted { a, c in
                let ha = Set(a.element.primary).intersection(targets).count, hc = Set(c.element.primary).intersection(targets).count
                return ha != hc ? ha > hc : a.offset < c.offset
            }.map(\.element)
            var added = 0
            var nextKey = (kept.map(\.key).max() ?? 0) + 1000
            var primaries = keptPrimary
            for e in fillers where added < 2 && kept.count < b.maxExercises {
                guard Set(e.primary).isDisjoint(with: primaries) else { continue }
                let reps = e.id == "plank" ? plankReps(level) : ["pushup", "pullup", "dips"].contains(e.id) ? "8-15" : "10-12"
                let rest = isCompound(e) ? 60 : 45
                var w = Work(key: nextKey, exId: e.id, ex: e, sets: 2, origSets: 3, reps: reps, origReps: reps, weight: nil,
                             rest: rest, origRest: rest, sourceIndex: Int.max, origExId: nil, added: true)
                nextKey += 1
                w.priority = 0
                w.rest = cutRest(rest, compound: isCompound(e), m: m, factor: b.restFactor)
                w.cap = min(3, b.maxSets)
                if let k = fit(w, into: kept) {
                    kept = k
                    added += 1
                    primaries.formUnion(e.primary)
                }
            }
            if added > 0 { grow() }
            return added
        }
        var coreAdded = false
        if topUp, kept.count < b.maxExercises, Double(cost(kept, warmup: warmup)) <= 0.7 * Double(budgetSec), !dayRegions.isEmpty {
            // Nothing for the day's own muscles without equipment, and most of the time unused: core work fills it.
            if topUpWith(dayRegions) == 0, !dayRegions.contains("core"), Double(cost(kept, warmup: warmup)) <= 0.5 * Double(budgetSec),
               topUpWith(["core"]) > 0 {
                coreAdded = true
            }
        }

        // Fill: time still left, so planned rows may go back up to their full sets (past the budget table's cap).
        if cost(kept, warmup: warmup) < budgetSec - 60 {
            for i in kept.indices where !kept[i].added { kept[i].cap = max(kept[i].cap, kept[i].origSets) }
            grow()
        }

        // Groups that lost every exercise to equipment, and what was done about it: one line.
        let coveredMuscles = Set(kept.flatMap { $0.ex?.primary ?? [] })
        let lostTitles = groups.filter { $0 != "cardio" && equipmentLost.contains($0) && muscles(ofGroup: $0).isDisjoint(with: coveredMuscles) }
            .map(groupTitle)
        if !lostTitles.isEmpty {
            let list = lostTitles.enumerated().map { $0.offset == 0 ? "ל\($0.element)" : "ול\($0.element)" }.joined(separator: " ")
            notes.append("\(list) אין היום תרגיל מתאים \(place.wherePhrase)" + (coreAdded ? ", ולכן נוספה עבודת ליבה" : ""))
        } else if coreAdded {
            notes.append("בלי ציוד מתאים נשאר זמן, ולכן נוספה עבודת ליבה")
        }
        return Core(kept: kept, drops: drops, notes: notes, total: cost(kept, warmup: warmup))
    }

    /// Step 9–11: display order, superset rests and notes, change marks.
    private static func finalize(_ kept: [Work]) -> [FlexRow] {
        let sorted = kept.enumerated().sorted { a, c in
            (a.element.sourceIndex, a.offset) < (c.element.sourceIndex, c.offset)
        }.map(\.element)
        var ordered: [Work] = []
        for w in sorted where !ordered.contains(where: { $0.key == w.key }) {
            ordered.append(w)
            if let pk = w.partner, let p = sorted.first(where: { $0.key == pk }) { ordered.append(p) }
        }
        var rows: [FlexRow] = []
        var pairNo = 0
        var i = 0
        while i < ordered.count {
            let w = ordered[i]
            if let pk = w.partner, i + 1 < ordered.count, ordered[i + 1].key == pk {
                pairNo += 1
                let p = ordered[i + 1]
                let restPair = max(w.rest, p.rest)
                rows.append(row(w, rest: 15, pair: pairNo, note: "לסירוגין עם \(p.ex?.name_he ?? "התרגיל הבא")"))
                rows.append(row(p, rest: restPair, pair: pairNo, note: "לסירוגין עם \(w.ex?.name_he ?? "התרגיל הקודם")"))
                i += 2
            } else {
                rows.append(row(w, rest: w.rest, pair: nil, note: w.note))
                i += 1
            }
        }
        return rows
    }

    private static func row(_ w: Work, rest: Int, pair: Int?, note: String?) -> FlexRow {
        let swapped = w.origExId != nil && w.origExId != w.exId
        let change: FlexRow.Change = w.added ? .added : swapped ? .swapped
            : (w.sets != w.origSets || rest != w.origRest || w.reps != w.origReps) ? .trimmed : .kept
        return FlexRow(exercise_id: w.exId, sets: w.sets, reps: w.reps, weight_kg: w.added ? nil : w.weight, rest_sec: rest,
                       pair: pair, change: change, note: note, original_exercise_id: swapped ? w.origExId : nil,
                       original_sets: !w.added && w.sets != w.origSets ? w.origSets : nil,
                       original_rest: !w.added && rest != w.origRest ? w.origRest : nil,
                       original_reps: !w.added && w.reps != w.origReps ? w.origReps : nil,
                       sourceIndex: w.sourceIndex)
    }

    private static func ceilMinutes(_ sec: Int) -> Int { Int((Double(sec) / 60).rounded(.up)) }

    // MARK: Seeds from plan rows

    /// Plan rows as working rows, with equipment swaps applied (§2.5 step 2).
    /// `exclude`: ids a substitute must not be (e.g. exercises already finished in a workout being shortened).
    private static func seeds(_ rows: [WorkoutDayExercise], exercise: (ID) -> Exercise?, place: FlexPlace, level: Int,
                              locked: Set<ID> = [], exclude: Set<ID> = [], drops: inout [FlexDrop], lostGroups: inout Set<String>,
                              groups: [String]) -> [Work] {
        var used = Set(rows.map(\.exercise_id)).union(exclude)
        var seen = Set<ID>()
        var out: [Work] = []
        for (i, r) in rows.enumerated() {
            guard !seen.contains(r.exercise_id) else { drops.append(FlexDrop(exercise_id: r.exercise_id, reason: .time)); continue }
            seen.insert(r.exercise_id)
            let ex = exercise(r.exercise_id)
            var w = Work(key: i, exId: r.exercise_id, ex: ex, sets: r.sets, origSets: max(1, r.sets), reps: r.reps, origReps: r.reps,
                         weight: r.weight_kg, rest: r.rest_sec, origRest: r.rest_sec, sourceIndex: i, origExId: r.exercise_id)
            w.locked = locked.contains(r.exercise_id)
            if let ex, place != .gym, isMachineRow(r, ex) {
                // A machine warm-up or finisher inside a strength day: same time, without the machine.
                w.note = machineNote(place)
            } else if let ex, !ex.isCustom, !w.locked, !available(ex, at: place) {
                if let n = substitute(for: ex, at: place, level: level, exclude: used) {
                    used.insert(n.id)
                    w.exId = n.id; w.ex = n
                    w.reps = swappedReps(r.reps, orig: ex, new: n, level: level)
                    w.origReps = w.reps   // the rep change belongs to the swap, not a trim
                    w.weight = guessWeight(r.weight_kg, from: ex, to: n)
                } else {
                    drops.append(FlexDrop(exercise_id: r.exercise_id, reason: .equipment))
                    for g in groups where !muscles(ofGroup: g).isDisjoint(with: ex.primary) { lostGroups.insert(g) }
                    continue
                }
            }
            out.append(w)
        }
        return out
    }

    // MARK: adapt

    static func adapt(rows: [WorkoutDayExercise], day: WorkoutDay, exercise: (ID) -> Exercise?,
                      minutes: Int, place: FlexPlace, level: Int) -> FlexPlan {
        if rows.isEmpty {
            var q = quick(focus: derivedFocus(day), minutes: minutes, place: place, level: level)
            q.dayId = day.id; q.name = day.name
            return q
        }
        if isCardioDay(day, rows: rows, exercise: exercise) {
            return cardio(rows: rows, day: day, exercise: exercise, minutes: minutes, place: place, warmupAllowed: true, checkFits: true)
        }
        var drops: [FlexDrop] = []
        var lost = Set<String>()
        let s = seeds(rows, exercise: exercise, place: place, level: level, drops: &drops, lostGroups: &lost, groups: day.muscle_groups)
        if s.isEmpty {
            var q = quick(focus: derivedFocus(day), minutes: minutes, place: place, level: level)
            q.dayId = day.id; q.name = day.name; q.fallback = true
            q.originalMinutes = day.est_minutes; q.originalCount = rows.count
            q.dropped = drops + q.dropped
            q.notes.insert("התרגילים בתוכנית דורשים ציוד שאין כאן, אז נבנה אימון חלופי לאותם שרירים.", at: 0)
            return q
        }
        if day.est_minutes <= minutes {
            let swapped = s.contains { $0.origExId != $0.exId } || !drops.isEmpty
            let full = finalize(s)
            return FlexPlan(minutes: minutes, place: place, focus: nil, dayId: day.id, name: day.name, rows: full, dropped: drops,
                            notes: [swapped ? "האימון המלא נכנס בזמן הזה. השינוי היחיד: תרגילים שדורשים ציוד שאין כאן הוחלפו." : "האימון המלא נכנס בזמן הזה."],
                            warmupSec: 0, estMinutes: day.est_minutes, originalMinutes: day.est_minutes, originalCount: rows.count,
                            fitsAsIs: true, fallback: false, shortenedSessionId: nil)
        }
        let b = budget(minutes)
        let core = strengthCore(seeds: s, groups: day.muscle_groups, minutes: minutes, place: place, level: level, warmup: b.warmup,
                                exclude: Set(rows.map(\.exercise_id)).union(s.map(\.exId)), topUp: true, equipmentLost: lost)
        return FlexPlan(minutes: minutes, place: place, focus: nil, dayId: day.id, name: day.name, rows: finalize(core.kept),
                        dropped: drops + core.drops, notes: [warmupNote(b.warmup)] + core.notes, warmupSec: b.warmup,
                        estMinutes: ceilMinutes(core.total), originalMinutes: day.est_minutes, originalCount: rows.count,
                        fitsAsIs: false, fallback: false, shortenedSessionId: nil)
    }

    private static func warmupNote(_ w: Int) -> String { w > 0 ? "חימום קצר · \(w / 60) דק׳" : "הסט הראשון קל, במקום חימום" }

    // MARK: quick

    static func slots(_ f: FlexFocus) -> [[ID]] {
        switch f {
        // The original choices come first; later ids are fallbacks for places where none of them is available
        // (mostly body weight only, which had no back, shoulder or triceps option before).
        case .full: [["goblet_squat", "lunge", "back_squat", "leg_press"], ["pushup", "incline_db_press", "bench_press", "dips"],
                     ["db_row", "pullup", "lat_pulldown", "seated_cable_row", "inverted_row", "superman"], ["rdl", "glute_bridge", "hip_thrust"],
                     ["plank", "dead_bug", "crunch"]]
        case .upper: [["incline_db_press", "pushup", "bench_press"], ["db_row", "pullup", "lat_pulldown", "seated_cable_row", "inverted_row", "superman"],
                      ["db_shoulder_press", "overhead_press", "pike_pushup"], ["lateral_raise", "face_pull"], ["db_curl", "hammer_curl", "barbell_curl"],
                      ["overhead_triceps_ext", "dips", "triceps_pushdown", "bench_dips", "diamond_pushup"], ["plank", "dead_bug"]]
        case .lower: [["goblet_squat", "back_squat", "leg_press", "lunge"], ["rdl", "glute_bridge"], ["bulgarian_split_squat", "lunge"],
                      ["hip_thrust", "glute_bridge"], ["calf_raise"]]
        case .core: [["plank"], ["dead_bug"], ["crunch"], ["hanging_knee_raise"], ["glute_bridge"]]
        }
    }

    static func quick(focus: FlexFocus, minutes: Int, place: FlexPlace, level: Int) -> FlexPlan {
        var drops: [FlexDrop] = []
        var used = Set<ID>()
        var seeds: [Work] = []
        func seed(_ e: Exercise) {
            let reps = e.id == "plank" ? plankReps(level) : ["pushup", "pullup", "dips"].contains(e.id) ? "8-15"
                : ["crunch", "calf_raise"].contains(e.id) ? "15" : "10-12"
            let rest = isCompound(e) ? 60 : 45
            let i = seeds.count
            // Up to 4 sets when there is time for them (the budget table caps short workouts at 3).
            seeds.append(Work(key: i, exId: e.id, ex: e, sets: 3, origSets: 4, reps: reps, origReps: reps, weight: nil, rest: rest,
                              origRest: rest, sourceIndex: i, origExId: e.id))
            used.insert(e.id)
        }
        for slot in slots(focus) {
            let pick = slot.lazy.compactMap { Library.shared.builtIn($0) }
                .first { available($0, at: place) && rank($0.difficulty) <= level + 1 && !used.contains($0.id) }
            if let pick { seed(pick) } else if let first = slot.first { drops.append(FlexDrop(exercise_id: first, reason: .equipment)) }
        }
        var notes: [String] = []
        if focus == .upper && place == .bodyweight && seeds.count <= 2 {
            for id in ["dead_bug", "crunch"] where !used.contains(id) { if let e = Library.shared.builtIn(id) { seed(e) } }
            notes.append("בלי ציוד יש מעט תרגילים לפלג גוף עליון, ולכן נוספה עבודת ליבה")
        }
        let b = budget(minutes)
        let groups = focus == .upper && place == .bodyweight && notes.count > 0 ? focus.groups + ["abs"] : focus.groups
        let core = strengthCore(seeds: seeds, groups: groups, minutes: minutes, place: place, level: level, warmup: b.warmup,
                                exclude: used, topUp: true, equipmentLost: [])
        // Built from scratch: there is no "before", so no struck values and no change marks.
        let rows = finalize(core.kept).map { r -> FlexRow in
            var r = r
            r.change = .kept; r.original_sets = nil; r.original_rest = nil; r.original_reps = nil
            return r
        }
        return FlexPlan(minutes: minutes, place: place, focus: focus, dayId: nil, name: "אימון קצר: \(focus.title)", rows: rows,
                        dropped: drops + core.drops, notes: [warmupNote(b.warmup)] + notes + core.notes, warmupSec: b.warmup,
                        estMinutes: ceilMinutes(core.total), originalMinutes: nil, originalCount: nil, fitsAsIs: false, fallback: false,
                        shortenedSessionId: nil)
    }

    // MARK: Cardio and running (§2.7)

    static let machineIds: Set<ID> = ["treadmill_walk", "bike", "rower", "elliptical", "stair_climber", "assault_bike", "ski_erg"]

    static func isMachine(_ id: ID, name: String) -> Bool {
        machineIds.contains(id) || ["אופני", "חתירה", "הליכון", "שיפוע", "אליפטיקל", "מכונת מדרגות", "סקי-ארג"].contains { name.contains($0) }
    }

    /// A cardio machine row: a cardio exercise, or timed/distance work named after a machine ("חתירה" alone is also a dumbbell row).
    static func isMachineRow(_ r: WorkoutDayExercise, _ ex: Exercise) -> Bool {
        isMachine(ex.id, name: ex.name_he) && (ex.category == "cardio" || Segment.applies(r.reps))
    }

    static func machineNote(_ place: FlexPlace) -> String {
        place == .outdoors ? "בלי מכשיר: הליכה מהירה או ריצה קלה בחוץ, אותו זמן" : "בלי מכשיר: הליכה מהירה, ריצה במקום או מדרגות, אותו זמן"
    }

    private static func cardio(rows: [WorkoutDayExercise], day: WorkoutDay?, exercise: (ID) -> Exercise?, minutes m: Int,
                               place: FlexPlace, warmupAllowed: Bool, checkFits: Bool) -> FlexPlan {
        enum Kind { case warm, cool, main }
        var drops: [FlexDrop] = []
        var notes: [String] = []
        var seen = Set<ID>()
        var used = Set(rows.map(\.exercise_id))
        var items: [(Work, Kind)] = []
        for (i, r) in rows.enumerated() {
            guard !seen.contains(r.exercise_id) else { drops.append(FlexDrop(exercise_id: r.exercise_id, reason: .time)); continue }
            seen.insert(r.exercise_id)
            let ex = exercise(r.exercise_id)
            let name = ex?.name_he ?? ""
            var w = Work(key: i, exId: r.exercise_id, ex: ex, sets: max(1, r.sets), origSets: max(1, r.sets), reps: r.reps, origReps: r.reps,
                         weight: r.weight_kg, rest: r.rest_sec, origRest: r.rest_sec, sourceIndex: i, origExId: r.exercise_id)
            if place != .gym {
                let indoors = place == .home || place == .bodyweight
                if let ex, isMachineRow(r, ex) {
                    w.note = machineNote(place)
                    if let mt = meters(r.reps) {
                        w.reps = "\(max(1, Int((mt / 3 / 60).rounded()))) דק׳"
                        w.origReps = w.reps
                    }
                } else if let ex, !ex.isCustom, !available(ex, at: place), !Segment.applies(r.reps) || ex.category == "cardio" {
                    // A strength row on a cardio day that needs equipment missing here: swapped like on strength days.
                    // So is timed cardio that needs gear (a jump rope without one): rope-free cardio for the same time.
                    if let n = substitute(for: ex, at: place, level: 1, exclude: used) {
                        used.insert(n.id)
                        w.exId = n.id; w.ex = n
                        w.reps = swappedReps(r.reps, orig: ex, new: n, level: 1)
                        w.origReps = w.reps
                        w.weight = guessWeight(r.weight_kg, from: ex, to: n)
                    } else {
                        drops.append(FlexDrop(exercise_id: r.exercise_id, reason: .equipment))
                        continue
                    }
                } else if indoors, let mt = meters(r.reps) {
                    // Distance cannot be measured running in place: the same effort by the clock.
                    w.reps = timeLabel(Int(mt / 3))
                    w.note = "אפשר גם ריצה במקום או הליכה מהירה"
                } else if name.contains("ריצ") && indoors {
                    w.note = "אפשר גם ריצה במקום או הליכה מהירה"
                }
            }
            let kind: Kind = name.contains("חימום") ? .warm : name.contains("שחרור") ? .cool : .main
            items.append((w, kind))
        }
        let est = day?.est_minutes ?? 0
        if checkFits, day != nil, est <= m {
            let ws = items.map(\.0)
            return FlexPlan(minutes: m, place: place, focus: nil, dayId: day?.id, name: day?.name ?? "", rows: finalize(ws), dropped: drops,
                            notes: ["האימון המלא נכנס בזמן הזה."], warmupSec: 0, estMinutes: est, originalMinutes: est,
                            originalCount: rows.count, fitsAsIs: true, fallback: false, shortenedSessionId: nil)
        }
        func minutesOf(_ reps: String) -> Int { (Segment.seconds(reps) ?? work(reps)) / 60 }
        var kept: [Work] = []
        var warmSec = 0, coolSec = 0
        for (w, k) in items where k == .warm {
            var w = w
            if !warmupAllowed { kept.append(w); warmSec += cost([w], warmup: 0); continue }
            if m <= 10 { drops.append(FlexDrop(exercise_id: w.exId, reason: .time)); notes.append("מתחילים בקצב קל"); continue }
            let orig = max(1, minutesOf(w.reps))
            let mins = m <= 20 ? min(orig, 3) : min(orig, 5)
            if Segment.seconds(w.reps) != nil && mins < orig { w.reps = "\(mins) דק׳" }
            w.sets = 1
            kept.append(w)
            warmSec += cost([w], warmup: 0)
        }
        for (w, k) in items where k == .cool {
            var w = w
            if m <= 20 { drops.append(FlexDrop(exercise_id: w.exId, reason: .time)); continue }
            let orig = max(1, minutesOf(w.reps))
            if Segment.seconds(w.reps) != nil && orig > 3 { w.reps = "3 דק׳" }
            w.sets = 1
            kept.append(w)
            coolSec += cost([w], warmup: 0)
        }
        let mains = items.filter { $0.1 == .main }.map(\.0)
        let budgetMain = m * 60 - warmSec - coolSec - 30 * mains.count
        let origCost = mains.map { max(1, $0.sets * work($0.reps) + ($0.sets - 1) * $0.rest) }
        let sumCost = max(1, origCost.reduce(0, +))
        for (idx, w0) in mains.enumerated() {
            var w = w0
            let share = max(0, budgetMain * origCost[idx] / sumCost)
            let len = work(w.reps)
            if w.sets > 1 {
                if m <= 15 { w.rest = min(w.origRest, max(15, round15(Double(w.rest) * 0.75))) }
                if len > share {
                    w.sets = 1
                    w.reps = "\(max(1, share / 60)) דק׳"
                } else {
                    w.sets = min(max(1, (share + w.rest) / max(1, len + w.rest)), w.origSets)
                }
            } else if let sec = Segment.seconds(w.reps), sec > share {
                let origMin = max(1, sec / 60)
                w.reps = "\(min(origMin, max(3, share / 60))) דק׳"
            } else if meters(w.reps) != nil, len > share {
                // One long distance (e.g. 1 × 5 ק״מ) longer than its share: by the clock instead.
                w.reps = "\(max(1, share / 60)) דק׳"
            }
            kept.append(w)
        }
        // Safety: trim the largest main row until the whole fits.
        var guardCount = 0
        while cost(kept, warmup: 0) > m * 60 && guardCount < 200 {
            guardCount += 1
            let mainIdx = kept.indices.filter { i in mains.contains { $0.key == kept[i].key } }
            guard let i = mainIdx.max(by: { cost([kept[$0]], warmup: 0) < cost([kept[$1]], warmup: 0) }) else { break }
            if kept[i].sets > 1 { kept[i].sets -= 1; continue }
            if let sec = Segment.seconds(kept[i].reps), sec >= 120 { kept[i].reps = "\(sec / 60 - 1) דק׳"; continue }
            if meters(kept[i].reps) != nil, work(kept[i].reps) >= 120 { kept[i].reps = "\(work(kept[i].reps) / 60 - 1) דק׳"; continue }
            if let wi = kept.indices.first(where: { i in !mains.contains { $0.key == kept[i].key } }) {
                drops.append(FlexDrop(exercise_id: kept[wi].exId, reason: .time)); kept.remove(at: wi); continue
            }
            break
        }
        let total = cost(kept, warmup: 0)
        return FlexPlan(minutes: m, place: place, focus: nil, dayId: day?.id, name: day?.name ?? "", rows: finalize(kept), dropped: drops,
                        notes: notes, warmupSec: 0, estMinutes: ceilMinutes(total), originalMinutes: est, originalCount: rows.count,
                        fitsAsIs: false, fallback: false, shortenedSessionId: nil)
    }

    // MARK: shorten (§2.8)

    static func shorten(rows: [WorkoutDayExercise], logged: [ID: Int], day: WorkoutDay?, name: String,
                        exercise: (ID) -> Exercise?, minutes: Int, place: FlexPlace, level: Int) -> FlexPlan {
        // What is left of each row.
        var remaining: [WorkoutDayExercise] = []
        var indexOf: [Int] = []        // remaining index → original index
        for (i, r) in rows.enumerated() {
            let left = r.sets - (logged[r.exercise_id] ?? 0)
            if left > 0 { var r = r; r.sets = left; remaining.append(r); indexOf.append(i) }
        }
        let before = cost(remaining.enumerated().map { i, r in
            Work(key: i, exId: r.exercise_id, ex: nil, sets: max(1, r.sets), origSets: r.sets, reps: r.reps, origReps: r.reps,
                 weight: nil, rest: r.rest_sec, origRest: r.rest_sec, sourceIndex: i, origExId: nil)
        }, warmup: 0)
        var plan: FlexPlan
        if remaining.isEmpty {
            plan = FlexPlan(minutes: minutes, place: place, focus: nil, dayId: day?.id, name: name, rows: [], dropped: [], notes: [],
                            warmupSec: 0, estMinutes: 0, originalMinutes: 0, originalCount: 0, fitsAsIs: false, fallback: false,
                            shortenedSessionId: nil)
        } else if isCardioDay(day, rows: rows, exercise: exercise) {
            plan = cardio(rows: remaining, day: day, exercise: exercise, minutes: minutes, place: place, warmupAllowed: false, checkFits: false)
        } else {
            var drops: [FlexDrop] = []
            var lost = Set<String>()
            let groups = day?.muscle_groups ?? []
            let locked = Set(rows.filter { (logged[$0.exercise_id] ?? 0) > 0 }.map(\.exercise_id))
            // A substitute is never an exercise of this workout, finished ones included.
            let s = seeds(remaining, exercise: exercise, place: place, level: level, locked: locked,
                          exclude: Set(rows.map(\.exercise_id)).union(logged.keys), drops: &drops, lostGroups: &lost, groups: groups)
            let core = s.isEmpty ? nil : strengthCore(seeds: s, groups: groups, minutes: minutes, place: place, level: level, warmup: 0,
                                                       exclude: Set(rows.map(\.exercise_id)), topUp: false, equipmentLost: lost)
            plan = FlexPlan(minutes: minutes, place: place, focus: nil, dayId: day?.id, name: name, rows: core.map { finalize($0.kept) } ?? [],
                            dropped: drops + (core?.drops ?? []), notes: core?.notes ?? [], warmupSec: 0,
                            estMinutes: ceilMinutes(core?.total ?? 0), originalMinutes: nil, originalCount: nil,
                            fitsAsIs: false, fallback: false, shortenedSessionId: nil)
        }
        // Map the new rows back to the original indexes, then add what was already logged.
        var out: [FlexRow] = []
        for var r in plan.rows {
            if r.sourceIndex != Int.max, r.sourceIndex < indexOf.count { r.sourceIndex = indexOf[r.sourceIndex] }
            let orig = r.sourceIndex < rows.count ? rows[r.sourceIndex] : nil
            let l = r.change == .swapped ? 0 : (logged[r.exercise_id] ?? 0)
            r.sets += l
            if let orig, r.change != .added {
                r.original_sets = r.sets != orig.sets ? orig.sets : nil
                if r.change == .kept && r.sets != orig.sets { r.change = .trimmed }
            }
            out.append(r)
        }
        for (i, r) in rows.enumerated() where !out.contains(where: { $0.sourceIndex == i }) {
            let l = logged[r.exercise_id] ?? 0
            guard l > 0 else { continue }
            out.append(FlexRow(exercise_id: r.exercise_id, sets: l, reps: r.reps, weight_kg: r.weight_kg, rest_sec: r.rest_sec, pair: nil,
                               change: l >= r.sets ? .kept : .trimmed,
                               note: r.id.hasPrefix("flex:") ? r.notes.flatMap { isPairNote($0) ? nil : $0 } : nil,
                               original_exercise_id: nil, original_sets: l >= r.sets ? nil : r.sets, original_rest: nil, original_reps: nil,
                               sourceIndex: i))
        }
        // Original order, pairs kept together (the builder made them adjacent).
        let sorted = out.enumerated().sorted { a, c in (a.element.sourceIndex, a.offset) < (c.element.sourceIndex, c.offset) }.map(\.element)
        var ordered: [FlexRow] = []
        for r in sorted where !ordered.contains(where: { $0.exercise_id == r.exercise_id }) {
            ordered.append(r)
            if let p = r.pair, let mate = sorted.first(where: { $0.pair == p && $0.exercise_id != r.exercise_id }) { ordered.append(mate) }
        }
        plan.rows = ordered
        plan.dropped = plan.dropped.filter { d in !ordered.contains { $0.exercise_id == d.exercise_id } }
        plan.originalMinutes = ceilMinutes(before)
        plan.originalCount = remaining.count
        plan.dayId = day?.id
        plan.name = name
        return plan
    }

    // MARK: Self-test

    #if DEBUG
    static func selfTest() {
        var pass = 0, fail = 0
        func check(_ ok: Bool, _ what: @autoclosure () -> String) {
            if ok { pass += 1 } else { fail += 1; print("FLEX FAIL \(what())") }
        }
        var customs: [ID: Exercise] = [:]
        func lookup(_ id: ID) -> Exercise? { Library.shared.builtIn(id) ?? customs[id] }

        for kind in PlanBuilder.Kind.allCases {
            for level in PlanBuilder.Level.allCases {
                // Gym plans at 3 and 5 days, plus 6-day cardio (its extra machine sessions) and home strength plans.
                let variants: [(Int, PlanBuilder.Place)] = kind == .strength ? [(3, .gym), (5, .gym), (3, .home), (6, .home)]
                    : kind == .cardio ? [(3, .gym), (5, .gym), (6, .gym)] : [(3, .gym), (5, .gym)]
                for (days, planPlace) in variants {
                    let drafts = PlanBuilder.build(.init(kind: kind, level: level, days: days, place: planPlace))
                    for (di, d) in drafts.enumerated() {
                        let dayId = "d\(di)"
                        let est = d.minutes ?? Training.estimateMinutes(d.exercises.map { ($0.sets, $0.rest_sec) })
                        let day = WorkoutDay(id: dayId, user_id: "t", plan_id: "p", weekday: d.weekday, name: d.name, muscle_groups: d.muscle_groups,
                                             est_minutes: est, time: d.time, is_rest: false, sort: di)
                        let rows: [WorkoutDayExercise] = d.exercises.enumerated().map { j, e in
                            var exId = e.exercise_id
                            if exId == nil {
                                if let c = customs.values.first(where: { $0.name_he == e.name }) { exId = c.id } else {
                                    var c = Exercise.custom(name: e.name, owner: "t")
                                    if d.muscle_groups.contains("cardio") { c.category = "cardio"; c.movement = "cardio" }
                                    customs[c.id] = c
                                    exId = c.id
                                }
                            }
                            return WorkoutDayExercise(id: "r\(j)", user_id: "t", workout_day_id: dayId, exercise_id: exId!, sets: e.sets, reps: e.reps,
                                                      weight_kg: e.weight_kg, rest_sec: e.rest_sec, sort: j, notes: nil)
                        }
                        for m in minuteOptions {
                            for p in FlexPlace.allCases {
                                let tag = "\(kind.rawValue)/\(level.rawValue)/\(days)d\(planPlace == .home ? "-home" : "")/\(d.name)/\(m)m/\(p.rawValue)"
                                let plan = adapt(rows: rows, day: day, exercise: lookup, minutes: m, place: p, level: level.rank)
                                check(!plan.rows.isEmpty, "\(tag) (a) no rows")
                                check(Set(plan.rows.map(\.exercise_id)).count == plan.rows.count, "\(tag) (b) repeated exercise")
                                for r in plan.rows {
                                    let e = lookup(r.exercise_id)
                                    let ok = e.map { $0.isCustom || available($0, at: p) } ?? true
                                    check(ok || (r.note?.hasPrefix("בלי מכשיר") ?? false), "\(tag) (c) \(r.exercise_id) not available")
                                }
                                check(plan.fitsAsIs || plan.estMinutes <= m, "\(tag) (d) est \(plan.estMinutes) > \(m)")
                                let isCardio = isCardioDay(day, rows: rows, exercise: lookup)
                                for (k, r) in plan.rows.enumerated() {
                                    let orig = r.sourceIndex < rows.count ? rows[r.sourceIndex] : nil
                                    // Added fillers: up to 3 sets. A fallback is a quick workout: up to 4 when there is time.
                                    if r.change == .added { check(r.sets >= 1 && r.sets <= 3, "\(tag) (e) added sets \(r.sets)") }
                                    else if plan.fallback { check(r.sets >= 1 && r.sets <= 4, "\(tag) (e) fallback sets \(r.sets)") }
                                    else if let orig { check(r.sets >= 1 && r.sets <= orig.sets, "\(tag) (e) sets \(r.sets)/\(orig.sets)") }
                                    if let orig, !plan.fallback, r.change != .added, orig.rest_sec > 0 {
                                        var maxRest = orig.rest_sec
                                        if let pn = r.pair, let mate = plan.rows.first(where: { $0.pair == pn && $0.exercise_id != r.exercise_id }),
                                           mate.sourceIndex < rows.count { maxRest = max(maxRest, rows[mate.sourceIndex].rest_sec) }
                                        check(r.rest_sec >= min(15, orig.rest_sec) && r.rest_sec <= maxRest, "\(tag) (f) rest \(r.rest_sec)/\(orig.rest_sec)")
                                    }
                                    if let pn = r.pair {
                                        let mates = plan.rows.enumerated().filter { $0.element.pair == pn }
                                        check(mates.count == 2 && mates[1].offset == mates[0].offset + 1, "\(tag) (g) pair \(pn) not adjacent")
                                        if mates.count == 2, mates[0].offset == k {
                                            check(r.rest_sec == 15, "\(tag) (g) pair first rest \(r.rest_sec)")
                                            let a = Set(lookup(mates[0].element.exercise_id)?.primary ?? []), b = Set(lookup(mates[1].element.exercise_id)?.primary ?? [])
                                            check(a.isDisjoint(with: b), "\(tag) (g) pair primaries overlap")
                                        }
                                    }
                                }
                                // (h) The top-priority compound row (same priority formula as the builder) survives when available.
                                let targets = Set(day.muscle_groups.flatMap { muscles(ofGroup: $0) })
                                let compounds = rows.enumerated().filter { _, r in
                                    isCompound(lookup(r.exercise_id)) && lookup(r.exercise_id).map { available($0, at: p) } == true
                                }.map { i, r in (r, 100 - 8 * i + 30 + (Set(lookup(r.exercise_id)?.primary ?? []).isDisjoint(with: targets) ? 0 : 20)) }
                                if !isCardio, !plan.fallback, let top = compounds.max(by: { $0.1 < $1.1 })?.0 {
                                    check(plan.rows.contains { $0.exercise_id == top.exercise_id }, "\(tag) (h) top compound \(top.exercise_id) missing")
                                }
                                let again = adapt(rows: rows, day: day, exercise: lookup, minutes: m, place: p, level: level.rank)
                                check(again == plan, "\(tag) (i) not deterministic")
                            }
                        }
                    }
                }
            }
        }
        for f in FlexFocus.allCases {
            for p in FlexPlace.allCases {
                for m in minuteOptions {
                    for level in 0...2 {
                        let q = quick(focus: f, minutes: m, place: p, level: level)
                        check(!q.rows.isEmpty, "quick \(f.rawValue)/\(p.rawValue)/\(m)/\(level) empty")
                        check(q.estMinutes <= m, "quick \(f.rawValue)/\(p.rawValue)/\(m)/\(level) est \(q.estMinutes)")
                    }
                }
            }
        }
        // shorten: 2 sets already logged on the first row, then 10 minutes left.
        for level in PlanBuilder.Level.allCases {
            for d in PlanBuilder.build(.init(kind: .strength, level: level, days: 3)) {
                let day = WorkoutDay(id: "s", user_id: "t", plan_id: "p", weekday: 0, name: d.name, muscle_groups: d.muscle_groups,
                                     est_minutes: Training.estimateMinutes(d.exercises.map { ($0.sets, $0.rest_sec) }), time: nil, is_rest: false, sort: 0)
                let rows = d.exercises.enumerated().map { j, e in
                    WorkoutDayExercise(id: "r\(j)", user_id: "t", workout_day_id: "s", exercise_id: e.exercise_id ?? "", sets: e.sets, reps: e.reps,
                                       weight_kg: nil, rest_sec: e.rest_sec, sort: j, notes: nil)
                }
                guard let first = rows.first else { continue }
                let p = shorten(rows: rows, logged: [first.exercise_id: 2], day: day, name: d.name, exercise: lookup, minutes: 10, place: .gym,
                                level: level.rank)
                let tag = "shorten/\(level.rawValue)/\(d.name)"
                check((p.rows.first { $0.exercise_id == first.exercise_id }?.sets ?? 0) >= 2, "\(tag) logged sets lost")
                check(p.estMinutes <= 10, "\(tag) est \(p.estMinutes)")
                check(Set(p.rows.map(\.exercise_id)).count == p.rows.count, "\(tag) repeated exercise")
            }
        }
        // Review fixes.
        func r(_ i: Int, _ id: ID, _ sets: Int, _ reps: String, _ rest: Int, w: Double? = nil) -> WorkoutDayExercise {
            WorkoutDayExercise(id: "q\(i)", user_id: "t", workout_day_id: "q", exercise_id: id, sets: sets, reps: reps, weight_kg: w, rest_sec: rest,
                               sort: i, notes: nil)
        }
        func qday(_ groups: [String], _ est: Int) -> WorkoutDay {
            WorkoutDay(id: "q", user_id: "t", plan_id: "p", weekday: 0, name: "בדיקה", muscle_groups: groups, est_minutes: est, time: nil,
                       is_rest: false, sort: 0)
        }
        // A strength day with a treadmill warm-up stays a strength day: equipment is swapped at home.
        let mixed = [r(0, "treadmill_walk", 1, "5 דק׳", 0), r(1, "bench_press", 4, "6-8", 120, w: 60), r(2, "lat_pulldown", 3, "10-12", 90)]
        check(!isCardioDay(qday(["cardio", "chest", "back"], 40), rows: mixed, exercise: lookup), "mixed day counted as cardio")
        let mp = adapt(rows: mixed, day: qday(["cardio", "chest", "back"], 40), exercise: lookup, minutes: 15, place: .home, level: 1)
        check(!mp.rows.contains { $0.exercise_id == "bench_press" || $0.exercise_id == "lat_pulldown" }, "mixed day kept gym rows at home")
        check(mp.rows.first { $0.exercise_id == "incline_db_press" }?.weight_kg == 22, "swapped weight guess \(String(describing: mp.rows.first { $0.exercise_id == "incline_db_press" }?.weight_kg))")
        // Shorten never picks a finished exercise as a substitute.
        let sh = [r(0, "pushup", 3, "10-15", 60), r(1, "bench_press", 4, "6-8", 120), r(2, "plank", 3, "30 שנ׳", 45)]
        let sp = shorten(rows: sh, logged: ["pushup": 3], day: qday(["chest", "abs"], 30), name: "x", exercise: lookup, minutes: 10, place: .bodyweight, level: 1)
        check(Set(sp.rows.map(\.exercise_id)).count == sp.rows.count, "shorten duplicate \(sp.rows.map(\.exercise_id))")
        check(sp.rows.first { $0.exercise_id == "pushup" }?.sets == 3, "shorten lost finished pushups")
        // One long run at 15 minutes fits.
        let run = WorkoutDay(id: "q", user_id: "t", plan_id: "p", weekday: 0, name: "ריצה", muscle_groups: ["cardio"], est_minutes: 30, time: nil,
                             is_rest: false, sort: 0)
        for p in FlexPlace.allCases {
            let rp = adapt(rows: [r(0, "treadmill_walk", 1, "5 ק״מ", 0)], day: run, exercise: lookup, minutes: 15, place: p, level: 1)
            check(rp.estMinutes <= 15, "long run est \(rp.estMinutes) at \(p.rawValue)")
        }
        // Distance is by the clock when training indoors.
        let iv = adapt(rows: [r(0, "treadmill_walk", 6, "400 מ׳", 90)], day: run, exercise: lookup, minutes: 15, place: .home, level: 1)
        check(!iv.rows.contains { Segment.isDistance($0.reps) }, "distance at home \(iv.rows.map(\.reps))")
        // A custom exercise never pairs.
        var custom = Exercise.custom(name: "פרפר במכונה", owner: "t"); custom.category = "chest"
        customs[custom.id] = custom
        let cp = adapt(rows: [r(0, "bench_press", 4, "8-10", 90), r(1, custom.id, 3, "12", 60), r(2, "db_row", 3, "10", 60)],
                       day: qday(["chest", "back"], 40), exercise: lookup, minutes: 10, place: .gym, level: 1)
        check(cp.rows.first { $0.exercise_id == custom.id }?.pair == nil, "custom exercise paired")
        // Where the newer equipment counts: cardio machines, sled, smith and plyo box are gym only; a jump rope also at home.
        let whereOK: [(ID, Set<FlexPlace>)] = [("elliptical", [.gym]), ("stair_climber", [.gym]), ("ski_erg", [.gym]), ("assault_bike", [.gym]),
                                              ("sled_push", [.gym]), ("smith_squat", [.gym]), ("box_jump", [.gym]), ("jump_rope", [.gym, .home]),
                                              ("burpee", Set(FlexPlace.allCases)), ("db_squat", [.gym, .home])]
        for (id, places) in whereOK {
            guard let e = lookup(id) else { check(false, "missing \(id)"); continue }
            for p in FlexPlace.allCases { check(available(e, at: p) == places.contains(p), "\(id) available at \(p.rawValue): \(available(e, at: p))") }
        }
        // A rope interval without a rope: rope-free cardio for the same time.
        let rope = adapt(rows: [r(0, "jump_rope", 4, "1 דק׳", 15), r(1, "burpee", 4, "45 שנ׳", 15)], day: run, exercise: lookup, minutes: 30,
                         place: .bodyweight, level: 1)
        check(!rope.rows.contains { $0.exercise_id == "jump_rope" }, "rope kept without a rope")
        check(rope.rows.first { $0.exercise_id != "burpee" }.map { lookup($0.exercise_id)?.category == "cardio" && $0.reps == "1 דק׳" } == true,
              "rope swap \(rope.rows.map { "\($0.exercise_id) \($0.reps)" })")
        // The new cardio machines are machines: at home they become a by-the-clock note, not a missing row.
        let ell = adapt(rows: [r(0, "elliptical", 1, "20 דק׳", 0)], day: run, exercise: lookup, minutes: 30, place: .home, level: 1)
        check(ell.rows.first?.note?.hasPrefix("בלי מכשיר") == true, "elliptical at home \(ell.rows.map { $0.note ?? "-" })")
        print("FLEX \(fail == 0 ? "PASS" : "FAIL") checks=\(pass + fail) failed=\(fail)")

        // Readable before/after tables.
        func table(_ title: String, _ rows: [WorkoutDayExercise], _ day: WorkoutDay, _ m: Int, _ p: FlexPlace, _ level: Int) {
            let plan = adapt(rows: rows, day: day, exercise: lookup, minutes: m, place: p, level: level)
            print("FLEX TABLE \(title) · \(m) דק׳ · \(p.title) · לפני \(day.est_minutes) דק׳, אחרי \(plan.estMinutes) דק׳")
            for r in rows { print("FLEX   before \(lookup(r.exercise_id)?.name_he ?? r.exercise_id) \(r.sets)×\(r.reps) rest \(r.rest_sec)") }
            for r in plan.rows {
                print("FLEX   after  \(lookup(r.exercise_id)?.name_he ?? r.exercise_id) \(r.sets)×\(r.reps) rest \(r.rest_sec) [\(r.change.rawValue)]"
                      + (r.pair.map { " pair \($0)" } ?? "") + (r.note.map { " · \($0)" } ?? ""))
            }
            for d in plan.dropped { print("FLEX   dropped \(lookup(d.exercise_id)?.name_he ?? d.exercise_id) (\(d.reason.rawValue))") }
            for n in plan.notes { print("FLEX   note \(n)") }
        }
        let beg = PlanBuilder.build(.init(kind: .strength, level: .beginner, days: 3))
        if let d = beg.first(where: { $0.name == "חזה ובטן" }) {
            let day = WorkoutDay(id: "x", user_id: "t", plan_id: "p", weekday: 0, name: d.name, muscle_groups: d.muscle_groups,
                                 est_minutes: Training.estimateMinutes(d.exercises.map { ($0.sets, $0.rest_sec) }), time: nil, is_rest: false, sort: 0)
            let rows = d.exercises.enumerated().map { j, e in
                WorkoutDayExercise(id: "r\(j)", user_id: "t", workout_day_id: "x", exercise_id: e.exercise_id ?? "", sets: e.sets, reps: e.reps,
                                   weight_kg: nil, rest_sec: e.rest_sec, sort: j, notes: nil)
            }
            table("חזה ובטן מתחיל", rows, day, 15, .home, 0)
        }
        let bench = WorkoutDay(id: "b", user_id: "t", plan_id: "p", weekday: 0, name: "לחיצת חזה", muscle_groups: ["chest"], est_minutes: 30,
                               time: nil, is_rest: false, sort: 0)
        table("לחיצת חזה", [WorkoutDayExercise(id: "r0", user_id: "t", workout_day_id: "b", exercise_id: "bench_press", sets: 4, reps: "6-8",
                                                weight_kg: 60, rest_sec: 120, sort: 0, notes: nil)], bench, 10, .bodyweight, 1)
    }
    #endif
}
