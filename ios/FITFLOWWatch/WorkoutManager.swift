import Foundation
import HealthKit
import Observation

/// A strength workout on the watch: live heart rate and active calories, saved to Apple Health.
@MainActor @Observable
final class WorkoutManager: NSObject {
    static let shared = WorkoutManager()

    private let store = HKHealthStore()
    private var session: HKWorkoutSession?
    private var builder: HKLiveWorkoutBuilder?

    private(set) var running = false
    private(set) var startDate: Date?
    private(set) var heartRate: Int?
    private(set) var activeKcal: Int = 0
    var error: String?

    func start() async {
        guard HKHealthStore.isHealthDataAvailable(), !running else { return }
        let share: Set = [HKObjectType.workoutType(), HKQuantityType(.activeEnergyBurned)]
        let read: Set<HKObjectType> = [HKQuantityType(.heartRate), HKQuantityType(.activeEnergyBurned)]
        do {
            try await store.requestAuthorization(toShare: share, read: read)
            let config = HKWorkoutConfiguration()
            config.activityType = .traditionalStrengthTraining
            config.locationType = .indoor
            let s = try HKWorkoutSession(healthStore: store, configuration: config)
            let b = s.associatedWorkoutBuilder()
            b.dataSource = HKLiveWorkoutDataSource(healthStore: store, workoutConfiguration: config)
            s.delegate = self
            b.delegate = self
            session = s; builder = b
            let start = Date()
            s.startActivity(with: start)
            try await b.beginCollection(at: start)
            startDate = start
            running = true
        } catch {
            self.error = "לא הצלחתי להתחיל אימון: \(error.localizedDescription)"
        }
    }

    /// Ends the workout and saves it to Apple Health. Returns whether it was saved.
    @discardableResult
    func finish() async -> Bool {
        guard let session, let builder, running else { return false }
        session.end()
        running = false
        do {
            try await builder.endCollection(at: Date())
            _ = try await builder.finishWorkout()
            reset()
            return true
        } catch {
            reset()
            return false
        }
    }

    private func reset() {
        session = nil; builder = nil; startDate = nil; heartRate = nil; activeKcal = 0
    }

    fileprivate func update(_ stats: [HKQuantityType: HKStatistics]) {
        if let hr = stats[HKQuantityType(.heartRate)]?.mostRecentQuantity()?.doubleValue(for: .count().unitDivided(by: .minute())) {
            heartRate = Int(hr.rounded())
        }
        if let kcal = stats[HKQuantityType(.activeEnergyBurned)]?.sumQuantity()?.doubleValue(for: .kilocalorie()) {
            activeKcal = Int(kcal.rounded())
        }
    }
}

extension WorkoutManager: HKWorkoutSessionDelegate, HKLiveWorkoutBuilderDelegate {
    nonisolated func workoutSession(_ s: HKWorkoutSession, didChangeTo to: HKWorkoutSessionState, from: HKWorkoutSessionState, date: Date) {}
    nonisolated func workoutSession(_ s: HKWorkoutSession, didFailWithError error: Error) {
        Task { @MainActor in self.error = error.localizedDescription }
    }
    nonisolated func workoutBuilderDidCollectEvent(_ b: HKLiveWorkoutBuilder) {}
    nonisolated func workoutBuilder(_ b: HKLiveWorkoutBuilder, didCollectDataOf types: Set<HKSampleType>) {
        var stats: [HKQuantityType: HKStatistics] = [:]
        for t in types { if let q = t as? HKQuantityType, let s = b.statistics(for: q) { stats[q] = s } }
        Task { @MainActor in self.update(stats) }
    }
}
