import Foundation

#if canImport(ActivityKit)
import ActivityKit

@available(iOS 16.1, *)
public struct WorkoutActivityAttributes: ActivityAttributes {
    public struct ContentState: Codable, Hashable {
        public var blockLabel: String
        public var blockDetail: String
        public var blockIndex: Int
        public var totalBlocks: Int
        public var remainingSeconds: Int
        public var elapsedSeconds: Int
        public var isCountdown: Bool
        public var isPaused: Bool
        public var heartRateBpm: Int?
        public var metricPrimary: String?
        public var metricSecondary: String?
        public var targetEndDate: Date?
        public var sessionStartDate: Date

        public init(
            blockLabel: String,
            blockDetail: String,
            blockIndex: Int,
            totalBlocks: Int,
            remainingSeconds: Int,
            elapsedSeconds: Int,
            isCountdown: Bool,
            isPaused: Bool,
            heartRateBpm: Int?,
            metricPrimary: String?,
            metricSecondary: String?,
            targetEndDate: Date?,
            sessionStartDate: Date
        ) {
            self.blockLabel = blockLabel
            self.blockDetail = blockDetail
            self.blockIndex = blockIndex
            self.totalBlocks = totalBlocks
            self.remainingSeconds = remainingSeconds
            self.elapsedSeconds = elapsedSeconds
            self.isCountdown = isCountdown
            self.isPaused = isPaused
            self.heartRateBpm = heartRateBpm
            self.metricPrimary = metricPrimary
            self.metricSecondary = metricSecondary
            self.targetEndDate = targetEndDate
            self.sessionStartDate = sessionStartDate
        }
    }

    public var workoutType: String
    public var sessionTitle: String

    public init(workoutType: String, sessionTitle: String) {
        self.workoutType = workoutType
        self.sessionTitle = sessionTitle
    }
}
#endif
