import Foundation
import HealthKit
import UIKit
import Capacitor

@objc(HealthConnectLauncherPlugin)
public class HealthConnectLauncherPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "HealthConnectLauncherPlugin"
    public let jsName = "HealthConnectLauncher"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "openHealthConnectSettings", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "requestHealthPermissions", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getHealthConnectVitalsAndSleep", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getLiveWorkoutHeartRate", returnType: CAPPluginReturnPromise)
    ]

    private let healthStore = HKHealthStore()

    private var readTypes: Set<HKObjectType> {
        var types = Set<HKObjectType>()
        if let sleep = HKObjectType.categoryType(forIdentifier: .sleepAnalysis) {
            types.insert(sleep)
        }
        if let hr = HKObjectType.quantityType(forIdentifier: .heartRate) {
            types.insert(hr)
        }
        if let rhr = HKObjectType.quantityType(forIdentifier: .restingHeartRate) {
            types.insert(rhr)
        }
        if let hrv = HKObjectType.quantityType(forIdentifier: .heartRateVariabilitySDNN) {
            types.insert(hrv)
        }
        if let spo2 = HKObjectType.quantityType(forIdentifier: .oxygenSaturation) {
            types.insert(spo2)
        }
        if let rr = HKObjectType.quantityType(forIdentifier: .respiratoryRate) {
            types.insert(rr)
        }
        if let steps = HKObjectType.quantityType(forIdentifier: .stepCount) {
            types.insert(steps)
        }
        return types
    }

    @objc func requestHealthPermissions(_ call: CAPPluginCall) {
        guard HKHealthStore.isHealthDataAvailable() else {
            call.reject("HEALTHKIT_UNAVAILABLE")
            return
        }

        healthStore.requestAuthorization(toShare: [], read: readTypes) { success, error in
            if let error = error {
                call.reject("HEALTHKIT_AUTH_ERROR: \(error.localizedDescription)")
            } else if success {
                call.resolve()
            } else {
                call.reject("PERMISSIONS_REQUIRED")
            }
        }
    }

    @objc func openHealthConnectSettings(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            if let healthUrl = URL(string: "x-apple-health://"),
               UIApplication.shared.canOpenURL(healthUrl) {
                UIApplication.shared.open(healthUrl, options: [:]) { _ in
                    call.resolve()
                }
                return
            }

            if let settingsUrl = URL(string: UIApplication.openSettingsURLString) {
                UIApplication.shared.open(settingsUrl, options: [:]) { _ in
                    call.resolve()
                }
                return
            }

            call.reject("Unable to open Apple Health settings")
        }
    }

    @objc func getHealthConnectVitalsAndSleep(_ call: CAPPluginCall) {
        guard HKHealthStore.isHealthDataAvailable() else {
            call.reject("HEALTHKIT_UNAVAILABLE")
            return
        }

        let endDate = Date()
        guard let startDate = Calendar.current.date(byAdding: .day, value: -14, to: endDate) else {
            call.reject("DATE_RANGE_ERROR")
            return
        }

        let group = DispatchGroup()
        let lock = NSLock()

        var sleepArr: [[String: Any]] = []
        var rhrArr: [[String: Any]] = []
        var hrvArr: [[String: Any]] = []
        var spo2Arr: [[String: Any]] = []
        var rrArr: [[String: Any]] = []
        var stepsArr: [[String: Any]] = []

        group.enter()
        querySleep(start: startDate, end: endDate) { items in
            lock.lock(); sleepArr = items; lock.unlock()
            group.leave()
        }

        group.enter()
        queryDailyQuantityAverage(
            identifier: .restingHeartRate,
            unit: HKUnit.count().unitDivided(by: HKUnit.minute()),
            scale: 1.0,
            valueKey: "bpm",
            start: startDate,
            end: endDate
        ) { items in
            lock.lock(); rhrArr = items; lock.unlock()
            group.leave()
        }

        group.enter()
        queryDailyQuantityAverage(
            identifier: .heartRateVariabilitySDNN,
            unit: HKUnit.secondUnit(with: .milli),
            scale: 1.0,
            valueKey: "hrvMillis",
            start: startDate,
            end: endDate
        ) { items in
            lock.lock(); hrvArr = items; lock.unlock()
            group.leave()
        }

        group.enter()
        queryDailyQuantityAverage(
            identifier: .oxygenSaturation,
            unit: HKUnit.percent(),
            scale: 100.0,
            valueKey: "percentage",
            start: startDate,
            end: endDate
        ) { items in
            lock.lock(); spo2Arr = items; lock.unlock()
            group.leave()
        }

        group.enter()
        queryDailyQuantityAverage(
            identifier: .respiratoryRate,
            unit: HKUnit.count().unitDivided(by: HKUnit.minute()),
            scale: 1.0,
            valueKey: "rate",
            start: startDate,
            end: endDate
        ) { items in
            lock.lock(); rrArr = items; lock.unlock()
            group.leave()
        }

        group.enter()
        queryDailySteps(start: startDate, end: endDate) { items in
            lock.lock(); stepsArr = items; lock.unlock()
            group.leave()
        }

        group.notify(queue: .main) {
            call.resolve([
                "sleep": sleepArr,
                "rhr": rhrArr,
                "hrv": hrvArr,
                "spo2": spo2Arr,
                "respiratoryRate": rrArr,
                "steps": stepsArr
            ])
        }
    }

    @objc func getLiveWorkoutHeartRate(_ call: CAPPluginCall) {
        guard HKHealthStore.isHealthDataAvailable(),
              let hrType = HKObjectType.quantityType(forIdentifier: .heartRate) else {
            call.resolve(["bpm": NSNull(), "timestamp": Int(Date().timeIntervalSince1970 * 1000)])
            return
        }

        let endDate = Date()
        let startDate = endDate.addingTimeInterval(-300) // last 5 minutes (Apple Watch / BLE HR strap)
        let predicate = HKQuery.predicateForSamples(withStart: startDate, end: endDate, options: .strictStartDate)
        let sort = NSSortDescriptor(key: HKSampleSortIdentifierEndDate, ascending: false)

        let query = HKSampleQuery(sampleType: hrType, predicate: predicate, limit: 1, sortDescriptors: [sort]) { _, samples, _ in
            guard let sample = samples?.first as? HKQuantitySample else {
                call.resolve([
                    "bpm": NSNull(),
                    "timestamp": Int(endDate.timeIntervalSince1970 * 1000),
                    "sourceName": ""
                ])
                return
            }

            let bpm = sample.quantity.doubleValue(for: HKUnit.count().unitDivided(by: HKUnit.minute()))
            call.resolve([
                "bpm": Int(round(bpm)),
                "timestamp": Int(sample.endDate.timeIntervalSince1970 * 1000),
                "sourceName": sample.sourceRevision.source.name
            ])
        }

        healthStore.execute(query)
    }

    private func isoDayString(_ date: Date) -> String {
        let formatter = DateFormatter()
        formatter.calendar = Calendar(identifier: .gregorian)
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.timeZone = TimeZone.current
        formatter.dateFormat = "yyyy-MM-dd"
        return formatter.string(from: date)
    }

    private func querySleep(start: Date, end: Date, completion: @escaping ([[String: Any]]) -> Void) {
        guard let sleepType = HKObjectType.categoryType(forIdentifier: .sleepAnalysis) else {
            completion([])
            return
        }

        let predicate = HKQuery.predicateForSamples(withStart: start, end: end, options: [])
        let sort = NSSortDescriptor(key: HKSampleSortIdentifierEndDate, ascending: true)

        let query = HKSampleQuery(sampleType: sleepType, predicate: predicate, limit: HKObjectQueryNoLimit, sortDescriptors: [sort]) { [weak self] _, samples, _ in
            guard let self = self, let categorySamples = samples as? [HKCategorySample] else {
                completion([])
                return
            }

            struct DaySleep {
                var deep: Double = 0
                var rem: Double = 0
                var light: Double = 0
                var awake: Double = 0
            }

            var byDay: [String: DaySleep] = [:]

            for sample in categorySamples {
                let mins = max(0, sample.endDate.timeIntervalSince(sample.startDate) / 60.0)
                if mins <= 0 { continue }

                let dayKey = self.isoDayString(sample.endDate)
                var bucket = byDay[dayKey] ?? DaySleep()

                if #available(iOS 16.0, *) {
                    switch sample.value {
                    case HKCategoryValueSleepAnalysis.asleepDeep.rawValue:
                        bucket.deep += mins
                    case HKCategoryValueSleepAnalysis.asleepREM.rawValue:
                        bucket.rem += mins
                    case HKCategoryValueSleepAnalysis.asleepCore.rawValue,
                         HKCategoryValueSleepAnalysis.asleepUnspecified.rawValue:
                        bucket.light += mins
                    case HKCategoryValueSleepAnalysis.awake.rawValue:
                        bucket.awake += mins
                    default:
                        continue
                    }
                } else {
                    if sample.value == HKCategoryValueSleepAnalysis.awake.rawValue {
                        bucket.awake += mins
                    } else if sample.value == HKCategoryValueSleepAnalysis.asleep.rawValue {
                        bucket.light += mins
                    } else {
                        continue
                    }
                }

                byDay[dayKey] = bucket
            }

            let sortedKeys = byDay.keys.sorted()
            let results: [[String: Any]] = sortedKeys.compactMap { day in
                guard let b = byDay[day] else { return nil }
                let deep = Int(round(b.deep))
                let rem = Int(round(b.rem))
                let light = Int(round(b.light))
                let awake = Int(round(b.awake))
                let total = deep + rem + light + awake
                if total <= 0 { return nil }
                return [
                    "date": day,
                    "totalMinutes": total,
                    "deepSleepMinutes": deep,
                    "remSleepMinutes": rem,
                    "lightSleepMinutes": light,
                    "awakeMinutes": awake
                ]
            }

            completion(results)
        }

        healthStore.execute(query)
    }

    private func queryDailyQuantityAverage(
        identifier: HKQuantityTypeIdentifier,
        unit: HKUnit,
        scale: Double,
        valueKey: String,
        start: Date,
        end: Date,
        completion: @escaping ([[String: Any]]) -> Void
    ) {
        guard let quantityType = HKObjectType.quantityType(forIdentifier: identifier) else {
            completion([])
            return
        }

        let predicate = HKQuery.predicateForSamples(withStart: start, end: end, options: [])
        let sort = NSSortDescriptor(key: HKSampleSortIdentifierEndDate, ascending: true)

        let query = HKSampleQuery(sampleType: quantityType, predicate: predicate, limit: HKObjectQueryNoLimit, sortDescriptors: [sort]) { [weak self] _, samples, _ in
            guard let self = self, let qtySamples = samples as? [HKQuantitySample] else {
                completion([])
                return
            }

            var totalsByDay: [String: (sum: Double, count: Int)] = [:]
            for s in qtySamples {
                let dayKey = self.isoDayString(s.endDate)
                let val = s.quantity.doubleValue(for: unit) * scale
                let cur = totalsByDay[dayKey] ?? (0, 0)
                totalsByDay[dayKey] = (cur.sum + val, cur.count + 1)
            }

            let results: [[String: Any]] = totalsByDay.keys.sorted().compactMap { day in
                guard let pair = totalsByDay[day], pair.count > 0 else { return nil }
                return [
                    "date": day,
                    valueKey: pair.sum / Double(pair.count)
                ]
            }

            completion(results)
        }

        healthStore.execute(query)
    }

    private func queryDailySteps(start: Date, end: Date, completion: @escaping ([[String: Any]]) -> Void) {
        guard let stepsType = HKObjectType.quantityType(forIdentifier: .stepCount) else {
            completion([])
            return
        }

        let calendar = Calendar.current
        let anchorDate = calendar.startOfDay(for: end)
        let interval = DateComponents(day: 1)
        let predicate = HKQuery.predicateForSamples(withStart: start, end: end, options: .strictStartDate)

        let query = HKStatisticsCollectionQuery(
            quantityType: stepsType,
            quantitySamplePredicate: predicate,
            options: .cumulativeSum,
            anchorDate: anchorDate,
            intervalComponents: interval
        )

        query.initialResultsHandler = { [weak self] _, results, _ in
            guard let self = self, let statsCollection = results else {
                completion([])
                return
            }

            var items: [[String: Any]] = []
            statsCollection.enumerateStatistics(from: start, to: end) { stats, _ in
                let count = Int(round(stats.sumQuantity()?.doubleValue(for: HKUnit.count()) ?? 0))
                items.append([
                    "date": self.isoDayString(stats.startDate),
                    "count": count
                ])
            }
            completion(items)
        }

        healthStore.execute(query)
    }
}
