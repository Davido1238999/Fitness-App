import Foundation
import HealthKit

/// Apple Health: reads steps, sleep, weight and active energy; writes weigh-ins and finished workouts.
/// Everything is optional: the app works the same when access is denied.
@MainActor
final class Health {
    static let shared = Health()
    let store = HKHealthStore()
    var isAvailable: Bool { HKHealthStore.isHealthDataAvailable() }

    private var readTypes: Set<HKObjectType> {
        var s: Set<HKObjectType> = [HKObjectType.workoutType()]
        for id in [HKQuantityTypeIdentifier.stepCount, .bodyMass, .activeEnergyBurned] {
            if let t = HKObjectType.quantityType(forIdentifier: id) { s.insert(t) }
        }
        if let sleep = HKObjectType.categoryType(forIdentifier: .sleepAnalysis) { s.insert(sleep) }
        return s
    }
    private var writeTypes: Set<HKSampleType> {
        var s: Set<HKSampleType> = [HKObjectType.workoutType(), HKSeriesType.workoutRoute()]
        if let w = HKObjectType.quantityType(forIdentifier: .bodyMass) { s.insert(w) }
        if let d = HKObjectType.quantityType(forIdentifier: .distanceWalkingRunning) { s.insert(d) }
        return s
    }

    func requestAccess() async -> Bool {
        guard isAvailable else { return false }
        do {
            // One permission sheet for everything the app reads. Asking again for the heart and
            // fitness types right after this sheet closes left the Health screen waiting forever.
            var read = readTypes
            for id in Self.reportTypes { if let t = HKObjectType.quantityType(forIdentifier: id) { read.insert(t) } }
            try await store.requestAuthorization(toShare: writeTypes, read: read)
            UserDefaults.standard.set(true, forKey: "fitflow.health")
            UserDefaults.standard.set(true, forKey: "fitflow.health.v2")
            return true
        } catch { return false }
    }

    var enabled: Bool { UserDefaults.standard.bool(forKey: "fitflow.health") }

    private func sum(_ id: HKQuantityTypeIdentifier, unit: HKUnit, day: ISODate) async -> Double? {
        guard let type = HKQuantityType.quantityType(forIdentifier: id) else { return nil }
        let start = Clock.date(day)
        let end = Clock.calendar.date(byAdding: .day, value: 1, to: start)!
        let pred = HKQuery.predicateForSamples(withStart: start, end: end)
        return await withCheckedContinuation { cont in
            let q = HKStatisticsQuery(quantityType: type, quantitySamplePredicate: pred, options: .cumulativeSum) { _, stats, _ in
                cont.resume(returning: stats?.sumQuantity()?.doubleValue(for: unit))
            }
            store.execute(q)
        }
    }

    func sleepHours(night day: ISODate) async -> Double? {
        guard let type = HKObjectType.categoryType(forIdentifier: .sleepAnalysis) else { return nil }
        let end = Clock.at(day, "12:00")
        let start = end.addingTimeInterval(-24 * 3600)
        let pred = HKQuery.predicateForSamples(withStart: start, end: end)
        let asleep: Set<Int> = [HKCategoryValueSleepAnalysis.asleepCore.rawValue, HKCategoryValueSleepAnalysis.asleepDeep.rawValue,
                                HKCategoryValueSleepAnalysis.asleepREM.rawValue, HKCategoryValueSleepAnalysis.asleepUnspecified.rawValue]
        return await withCheckedContinuation { cont in
            let q = HKSampleQuery(sampleType: type, predicate: pred, limit: HKObjectQueryNoLimit, sortDescriptors: nil) { _, samples, _ in
                let secs = (samples as? [HKCategorySample] ?? []).filter { asleep.contains($0.value) }
                    .reduce(0.0) { $0 + $1.endDate.timeIntervalSince($1.startDate) }
                cont.resume(returning: secs > 0 ? (secs / 3600).round1 : nil)
            }
            store.execute(q)
        }
    }

    private func latestWeight() async -> (Double, Date)? {
        guard let type = HKQuantityType.quantityType(forIdentifier: .bodyMass) else { return nil }
        return await withCheckedContinuation { cont in
            let q = HKSampleQuery(sampleType: type, predicate: nil, limit: 1,
                                  sortDescriptors: [NSSortDescriptor(key: HKSampleSortIdentifierEndDate, ascending: false)]) { _, samples, _ in
                guard let s = samples?.first as? HKQuantitySample else { return cont.resume(returning: nil) }
                cont.resume(returning: (s.quantity.doubleValue(for: .gramUnit(with: .kilo)), s.endDate))
            }
            store.execute(q)
        }
    }

    /// Pulls today's numbers into daily habits, and a newer weigh-in into measurements.
    func sync(into app: AppStore) async {
        guard isAvailable, enabled else { return }
        let day = Clock.today()
        if let steps = await sum(.stepCount, unit: .count(), day: day) { app.setHabit("steps", value: steps.rounded(), date: day, source: "apple_health") }
        if let kcal = await sum(.activeEnergyBurned, unit: .kilocalorie(), day: day) { app.setHabit("active_kcal", value: kcal.rounded(), date: day, source: "apple_health") }
        if let sleep = await sleepHours(night: day) { app.setHabit("sleep_h", value: sleep, date: day, source: "apple_health") }
        if let (kg, when) = await latestWeight() {
            let d = Clock.day(when)
            let existing = app.data.body_measurements.first { $0.date == d }
            if existing?.weight_kg == nil {
                var m = existing ?? BodyMeasurement(id: newID(), user_id: app.userId, date: d, weight_kg: nil, body_fat_pct: nil, waist_cm: nil,
                                                    chest_cm: nil, arm_cm: nil, thigh_cm: nil, notes: "Apple Health")
                m.weight_kg = kg.round1
                app.saveMeasurement(m)
            }
        }
        await updateWidgets(stepGoal: Int(app.profile?.habit_targets["steps"] ?? 8000))
    }

    func saveWeight(_ kg: Double, date: ISODate) async {
        guard enabled, let type = HKQuantityType.quantityType(forIdentifier: .bodyMass) else { return }
        let d = Clock.at(date, Clock.hhmm(from: Date()))
        let sample = HKQuantitySample(type: type, quantity: HKQuantity(unit: .gramUnit(with: .kilo), doubleValue: kg), start: d, end: d)
        try? await store.save(sample)
    }

    func saveWorkout(_ s: WorkoutSession, sets: [WorkoutSet]) async {
        // Recorded on the Apple Watch (with heart rate) and already saved to Health there.
        if UserDefaults.standard.bool(forKey: "fitflow.watchWorkout.\(s.date)") { return }
        guard enabled, let start = Clock.parseISO(s.started_at) else { return }
        let end = s.ended_at.flatMap(Clock.parseISO) ?? Date()
        let run = RunStore.load(s.id)
        let config = HKWorkoutConfiguration()
        config.activityType = run != nil ? .running : .traditionalStrengthTraining
        config.locationType = run != nil ? .outdoor : .indoor
        let builder = HKWorkoutBuilder(healthStore: store, configuration: config, device: .local())
        do {
            try await builder.beginCollection(at: start)
            try await builder.addMetadata([HKMetadataKeyWorkoutBrandName: "FITFLOW", "sets": sets.count])
            if let run, run.meters > 0, let type = HKQuantityType.quantityType(forIdentifier: .distanceWalkingRunning) {
                let sample = HKQuantitySample(type: type, quantity: HKQuantity(unit: .meter(), doubleValue: run.meters), start: start, end: end)
                try await builder.addSamples([sample])
            }
            try await builder.endCollection(at: end)
            let workout = try await builder.finishWorkout()
            if let run, let workout, run.points.count > 1 {
                let route = HKWorkoutRouteBuilder(healthStore: store, device: .local())
                try await route.insertRouteData(run.points.map(\.location))
                _ = try await route.finishRoute(with: workout, metadata: nil)
            }
        } catch {}
    }
}
