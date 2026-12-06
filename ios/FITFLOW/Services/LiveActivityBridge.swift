import ActivityKit
import Foundation

/// Keeps the workout Live Activity (Lock Screen, Dynamic Island) in step with the open session.
@MainActor
enum LiveActivityBridge {
    /// End of the current rest, set by the workout screen and by "set done" from outside the app.
    static var restEnd: Date?

    static func sync(_ s: Snapshot) {
        guard ActivityAuthorizationInfo().areActivitiesEnabled else { return }
        let activities = Activity<WorkoutActivityAttributes>.activities
        guard let session = s.openSession else {
            restEnd = nil
            for a in activities { Task { await a.end(nil, dismissalPolicy: .immediate) } }
            return
        }
        if let end = restEnd, end < Date() { restEnd = nil }
        let content = ActivityContent(state: state(s, session), staleDate: nil)
        for a in activities where a.attributes.sessionId != session.id { Task { await a.end(nil, dismissalPolicy: .immediate) } }
        if let current = activities.first(where: { $0.attributes.sessionId == session.id }) {
            Task { await current.update(content) }
        } else {
            let attrs = WorkoutActivityAttributes(sessionId: session.id, name: session.name,
                                                  startedAt: Clock.parseISO(session.started_at) ?? Date())
            _ = try? Activity.request(attributes: attrs, content: content)
        }
    }

    private static func state(_ s: Snapshot, _ session: WorkoutSession) -> WorkoutActivityAttributes.ContentState {
        let sets = s.workout_sets.filter { $0.session_id == session.id }
        let volume = Int(sets.reduce(0) { $0 + $1.weight_kg * Double($1.reps) })
        let plan = session.workout_day_id.map { s.dayExercises($0) } ?? []
        if !plan.isEmpty {
            let done = { (r: WorkoutDayExercise) in sets.filter { $0.exercise_id == r.exercise_id }.count }
            let total = plan.reduce(0) { $0 + $1.sets }
            if let row = plan.first(where: { done($0) < $0.sets }) {
                return .init(exercise: s.exercise(row.exercise_id)?.name_he, setLabel: "סט \(done(row) + 1) מתוך \(row.sets)",
                             detail: Segment.applies(row.reps) ? row.reps : "\(row.reps) חזרות" + (row.weight_kg.map { " · \($0.clean) ק״ג" } ?? ""),
                             rowId: row.id, setsDone: sets.count, setsTotal: total, volumeKg: volume, restEnd: restEnd)
            }
            return .init(exercise: "כל הסטים בוצעו", setLabel: "אפשר לסיים את האימון", detail: nil, rowId: nil,
                         setsDone: sets.count, setsTotal: total, volumeKg: volume, restEnd: restEnd)
        }
        // A free workout: the exercise logged last.
        let last = sets.max { $0.completed_at < $1.completed_at }
        let count = last.map { l in sets.filter { $0.exercise_id == l.exercise_id }.count } ?? 0
        return .init(exercise: last.flatMap { s.exercise($0.exercise_id)?.name_he },
                     setLabel: last.map { _ in "\(count) סטים" }, detail: last.map { "אחרון: \($0.weight_kg.clean) ק״ג × \($0.reps)" },
                     rowId: nil, setsDone: sets.count, setsTotal: nil, volumeKg: volume, restEnd: restEnd)
    }
}
