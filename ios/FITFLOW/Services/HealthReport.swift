import Foundation
import HealthKit
import WidgetKit

// Health dashboard and widget data from Apple Health: steps, distance, active
// energy, exercise minutes, sleep, heart rate (today by hour, latest, resting),
// HRV, VO2 max, blood oxygen and respiratory rate. Read-only, and every number is
// optional: a missing permission or an empty Health database just leaves it out.

struct DayValue: Identifiable, Equatable {
    var date: Date
    var value: Double
    var id: Date { date }
}

struct HourHR: Identifiable, Equatable {
    var hour: Date
    var min: Double
    var max: Double
    var avg: Double
    var id: Date { hour }
}

struct HealthReport: Equatable {
    var updated = Date()
    var steps: [DayValue] = []          // 28 days, oldest first
    var distanceKm: [DayValue] = []     // 7 days
    var activeKcal: [DayValue] = []     // 7 days
    var exerciseMin: [DayValue] = []    // 7 days
    var flights: Double?
    var sleep: [DayValue] = []          // 7 nights
    var hrToday: [HourHR] = []
    var latestHR: (bpm: Double, at: Date)?
    var restingHR: [DayValue] = []      // 30 days
    var walkingHR: Double?
    var hrv: [DayValue] = []            // 30 days
    var vo2max: [DayValue] = []         // 180 days
    var spo2: Double?                   // 7-day average, percent
    var respiratory: Double?            // 7-day average, breaths per minute

    static func == (a: HealthReport, b: HealthReport) -> Bool {
        a.steps == b.steps && a.hrToday == b.hrToday && a.restingHR == b.restingHR && a.sleep == b.sleep &&
            a.latestHR?.bpm == b.latestHR?.bpm && a.hrv == b.hrv && a.vo2max == b.vo2max
    }

    var isEmpty: Bool { steps.allSatisfy { $0.value == 0 } && hrToday.isEmpty && restingHR.isEmpty && sleep.isEmpty }

    var stepsToday: Double { steps.last?.value ?? 0 }
    var week: [DayValue] { Array(steps.suffix(7)) }
    var previousWeek: [DayValue] { Array(steps.dropLast(7).suffix(7)) }

    static func average(_ xs: [DayValue]) -> Double? {
        let v = xs.map(\.value).filter { $0 > 0 }
        return v.isEmpty ? nil : v.reduce(0, +) / Double(v.count)
    }
}

extension Health {
    static let reportTypes: [HKQuantityTypeIdentifier] = [
        .stepCount, .distanceWalkingRunning, .activeEnergyBurned, .appleExerciseTime, .flightsClimbed,
        .heartRate, .restingHeartRate, .walkingHeartRateAverage, .heartRateVariabilitySDNN, .vo2Max,
        .oxygenSaturation, .respiratoryRate,
    ]

    /// Asks once for the newer heart and fitness types; HealthKit only shows the types not asked before.
    func requestReportAccess() async {
        guard isAvailable, enabled, !UserDefaults.standard.bool(forKey: "fitflow.health.v2") else { return }
        var read: Set<HKObjectType> = [HKObjectType.workoutType()]
        for id in Self.reportTypes { if let t = HKObjectType.quantityType(forIdentifier: id) { read.insert(t) } }
        if let s = HKObjectType.categoryType(forIdentifier: .sleepAnalysis) { read.insert(s) }
        if (try? await store.requestAuthorization(toShare: [], read: read)) != nil {
            UserDefaults.standard.set(true, forKey: "fitflow.health.v2")
        }
    }

    // MARK: Queries

    private func daily(_ id: HKQuantityTypeIdentifier, _ unit: HKUnit, days: Int, average: Bool = false) async -> [DayValue] {
        guard let type = HKQuantityType.quantityType(forIdentifier: id) else { return [] }
        let cal = Calendar.current
        let end = cal.date(byAdding: .day, value: 1, to: cal.startOfDay(for: Date()))!
        let start = cal.date(byAdding: .day, value: -days, to: end)!
        let desc = HKStatisticsCollectionQueryDescriptor(
            predicate: .quantitySample(type: type, predicate: HKQuery.predicateForSamples(withStart: start, end: end)),
            options: average ? .discreteAverage : .cumulativeSum, anchorDate: start, intervalComponents: DateComponents(day: 1))
        guard let coll = try? await desc.result(for: store) else { return [] }
        var out: [DayValue] = []
        coll.enumerateStatistics(from: start, to: end) { s, _ in
            let q = average ? s.averageQuantity() : s.sumQuantity()
            if let v = q?.doubleValue(for: unit) { out.append(DayValue(date: s.startDate, value: v)) }
            else if !average { out.append(DayValue(date: s.startDate, value: 0)) }
        }
        return out
    }

    private func hourlyHeartRate() async -> [HourHR] {
        guard let type = HKQuantityType.quantityType(forIdentifier: .heartRate) else { return [] }
        let start = Calendar.current.startOfDay(for: Date())
        let desc = HKStatisticsCollectionQueryDescriptor(
            predicate: .quantitySample(type: type, predicate: HKQuery.predicateForSamples(withStart: start, end: Date())),
            options: [.discreteMin, .discreteMax, .discreteAverage], anchorDate: start, intervalComponents: DateComponents(hour: 1))
        guard let coll = try? await desc.result(for: store) else { return [] }
        let bpm = HKUnit.count().unitDivided(by: .minute())
        var out: [HourHR] = []
        coll.enumerateStatistics(from: start, to: Date()) { s, _ in
            if let lo = s.minimumQuantity()?.doubleValue(for: bpm), let hi = s.maximumQuantity()?.doubleValue(for: bpm),
               let avg = s.averageQuantity()?.doubleValue(for: bpm) {
                out.append(HourHR(hour: s.startDate, min: lo, max: hi, avg: avg))
            }
        }
        return out
    }

    private func latest(_ id: HKQuantityTypeIdentifier, _ unit: HKUnit, within days: Int = 30) async -> (Double, Date)? {
        guard let type = HKQuantityType.quantityType(forIdentifier: id) else { return nil }
        let since = Calendar.current.date(byAdding: .day, value: -days, to: Date())!
        let desc = HKSampleQueryDescriptor(
            predicates: [.quantitySample(type: type, predicate: HKQuery.predicateForSamples(withStart: since, end: nil))],
            sortDescriptors: [SortDescriptor(\.endDate, order: .reverse)], limit: 1)
        guard let s = try? await desc.result(for: store).first else { return nil }
        return (s.quantity.doubleValue(for: unit), s.endDate)
    }

    // MARK: Report

    func report() async -> HealthReport {
        guard isAvailable, enabled else { return HealthReport() }
        let bpm = HKUnit.count().unitDivided(by: .minute())
        async let steps = daily(.stepCount, .count(), days: 28)
        async let dist = daily(.distanceWalkingRunning, .meterUnit(with: .kilo), days: 7)
        async let kcal = daily(.activeEnergyBurned, .kilocalorie(), days: 7)
        async let ex = daily(.appleExerciseTime, .minute(), days: 7)
        async let flights = daily(.flightsClimbed, .count(), days: 1)
        async let hours = hourlyHeartRate()
        async let last = latest(.heartRate, bpm, within: 2)
        async let resting = daily(.restingHeartRate, bpm, days: 30, average: true)
        async let walking = latest(.walkingHeartRateAverage, bpm, within: 14)
        async let hrv = daily(.heartRateVariabilitySDNN, .secondUnit(with: .milli), days: 30, average: true)
        async let vo2 = daily(.vo2Max, HKUnit(from: "ml/kg*min"), days: 180, average: true)
        async let spo2 = daily(.oxygenSaturation, .percent(), days: 7, average: true)
        async let resp = daily(.respiratoryRate, bpm, days: 7, average: true)

        var nights: [DayValue] = []
        for back in (0..<7).reversed() {
            let d = Clock.addDays(Clock.today(), -back)
            if let h = await sleepHours(night: d) { nights.append(DayValue(date: Clock.date(d), value: h)) }
        }

        let l = await last
        var r = HealthReport()
        r.steps = await steps
        r.distanceKm = await dist
        r.activeKcal = await kcal
        r.exerciseMin = await ex
        r.flights = await flights.last?.value
        r.sleep = nights
        r.hrToday = await hours
        r.latestHR = l.map { (bpm: $0.0, at: $0.1) }
        r.restingHR = await resting
        r.walkingHR = await walking?.0
        r.hrv = await hrv
        r.vo2max = await vo2
        r.spo2 = HealthReport.average(await spo2).map { $0 * 100 }
        r.respiratory = HealthReport.average(await resp)
        lastReport = r
        return r
    }

    /// The last report, kept for the coach's context.
    var lastReport: HealthReport? {
        get { Self.cache }
        set { Self.cache = newValue }
    }
    private static var cache: HealthReport?

    // MARK: Widgets

    /// Recomputes the steps and heart widgets from Apple Health. Cheap enough to run on
    /// every background wake-up: it reads today, the last 7 days, and today's heart rate.
    func updateWidgets(stepGoal: Int? = nil) async {
        guard isAvailable, enabled else { return }
        let bpm = HKUnit.count().unitDivided(by: .minute())
        async let steps = daily(.stepCount, .count(), days: 7)
        async let dist = daily(.distanceWalkingRunning, .meterUnit(with: .kilo), days: 1)
        async let kcal = daily(.activeEnergyBurned, .kilocalorie(), days: 1)
        async let hours = hourlyHeartRate()
        async let last = latest(.heartRate, bpm, within: 2)
        async let resting = latest(.restingHeartRate, bpm, within: 3)

        let goal = stepGoal ?? WidgetHealth.load()?.stepGoal ?? 8000
        let week = await steps
        let l = await last
        let w = WidgetHealth(
            date: WidgetSummary.dayKey(), updated: Date(),
            steps: Int(week.last?.value ?? 0), stepGoal: goal,
            distanceKm: await dist.last.map { ($0.value * 10).rounded() / 10 },
            activeKcal: await kcal.last.map { Int($0.value) },
            week: week.map { WidgetHealth.DaySteps(date: WidgetSummary.dayKey($0.date), steps: Int($0.value)) },
            heartRate: l.map { Int($0.0.rounded()) }, heartRateAt: l?.1,
            restingHR: await resting.map { Int($0.0.rounded()) },
            hrHours: await hours.map { WidgetHealth.HourRange(hour: Calendar.current.component(.hour, from: $0.hour), min: Int($0.min), max: Int($0.max)) })
        if w.save() {
            for kind in WidgetHealth.kinds { WidgetCenter.shared.reloadTimelines(ofKind: kind) }
        }
    }

    /// HealthKit wakes the app when new steps or heart rate samples are saved (at most
    /// hourly), so the widgets stay fresh without opening the app. Must run at every launch.
    func startBackgroundUpdates() {
        guard isAvailable, enabled else { return }
        for id in [HKQuantityTypeIdentifier.stepCount, .heartRate] {
            guard let type = HKQuantityType.quantityType(forIdentifier: id) else { continue }
            let q = HKObserverQuery(sampleType: type, predicate: nil) { _, done, error in
                guard error == nil else { return done() }
                Task { @MainActor in
                    await Health.shared.updateWidgets()
                    done()
                }
            }
            store.execute(q)
            store.enableBackgroundDelivery(for: type, frequency: .hourly) { _, _ in }
        }
    }
}

#if DEBUG
extension HealthReport {
    /// Realistic sample numbers for screenshots (-healthPreview).
    static var sample: HealthReport {
        let cal = Calendar.current
        let today = cal.startOfDay(for: Date())
        func days(_ n: Int, _ f: (Int) -> Double) -> [DayValue] {
            (0..<n).map { i in DayValue(date: cal.date(byAdding: .day, value: i - n + 1, to: today)!, value: f(i)) }
        }
        let stepPattern: [Double] = [6200, 9100, 7400, 11200, 5600, 8300, 10400]
        var r = HealthReport()
        r.steps = days(28) { stepPattern[$0 % 7] * (0.85 + Double($0) / 120) }
        r.steps[27].value = 6840
        r.distanceKm = days(7) { _ in 5.1 }
        r.distanceKm[6].value = 4.9
        r.activeKcal = days(7) { 380 + Double(($0 * 53) % 160) }
        r.exerciseMin = days(7) { [22, 41, 15, 55, 30, 12, 34][$0] }
        r.flights = 9
        r.sleep = days(7) { [6.4, 7.2, 5.9, 6.8, 7.6, 6.1, 6.9][$0] }
        r.hrToday = (0..<15).map { h in
            let base = h < 6 ? 54.0 : 66.0
            let peak = h == 8 ? 78.0 : Double((h * 13) % 20)
            return HourHR(hour: cal.date(byAdding: .hour, value: h, to: today)!, min: base - 4, max: base + 12 + peak, avg: base + 4 + peak / 3)
        }
        r.latestHR = (bpm: 74, at: Date().addingTimeInterval(-9 * 60))
        r.restingHR = days(30) { 62 - Double($0) / 8 + Double(($0 * 7) % 5) / 2 }
        r.walkingHR = 98
        r.hrv = days(30) { 42 + Double($0) / 6 + Double(($0 * 11) % 9) - 4 }
        r.vo2max = days(180) { 41.2 + Double($0) / 90 }.enumerated().filter { $0.offset % 12 == 0 }.map(\.element)
        r.spo2 = 97.4
        r.respiratory = 14.6
        return r
    }
}
#endif
