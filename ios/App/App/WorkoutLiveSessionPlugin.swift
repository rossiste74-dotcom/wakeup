import Foundation
import AVFoundation
import MediaPlayer
import Capacitor
#if canImport(ActivityKit)
import ActivityKit
#endif

@objc(WorkoutLiveSessionPlugin)
public class WorkoutLiveSessionPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "WorkoutLiveSessionPlugin"
    public let jsName = "WorkoutLiveSession"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "startWorkout", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "updateWorkout", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stopWorkout", returnType: CAPPluginReturnPromise)
    ]

    private static weak var sharedInstance: WorkoutLiveSessionPlugin?

    private var audioEngine: AVAudioEngine?
    private var silentPlayerNode: AVAudioPlayerNode?
    private var remoteCommandsConfigured = false
    private var currentActivityId: String?

    public override func load() {
        super.load()
        WorkoutLiveSessionPlugin.sharedInstance = self
    }

    public static func dispatchControlAction(_ action: String) {
        DispatchQueue.main.async {
            sharedInstance?.notifyListeners("workoutControl", data: ["action": action])
        }
    }

    @objc func startWorkout(_ call: CAPPluginCall) {
        WorkoutLiveSessionPlugin.sharedInstance = self
        let state = parsePayload(call)
        DispatchQueue.main.async { [weak self] in
            guard let self = self else {
                call.resolve()
                return
            }
            if state.isPaused {
                self.stopBackgroundKeepAlive()
            } else {
                self.startBackgroundKeepAlive()
            }
            self.configureRemoteCommandsIfNeeded()
            self.updateNowPlaying(state)
            self.startOrUpdateLiveActivity(state, isStart: true)
            call.resolve()
        }
    }

    @objc func updateWorkout(_ call: CAPPluginCall) {
        WorkoutLiveSessionPlugin.sharedInstance = self
        let state = parsePayload(call)
        DispatchQueue.main.async { [weak self] in
            guard let self = self else {
                call.resolve()
                return
            }
            if state.isPaused {
                self.stopBackgroundKeepAlive()
            } else {
                self.startBackgroundKeepAlive()
            }
            self.updateNowPlaying(state)
            self.startOrUpdateLiveActivity(state, isStart: false)
            call.resolve()
        }
    }

    @objc func stopWorkout(_ call: CAPPluginCall) {
        DispatchQueue.main.async { [weak self] in
            guard let self = self else {
                call.resolve()
                return
            }
            self.stopBackgroundKeepAlive()
            self.clearNowPlaying()
            self.endLiveActivities()
            call.resolve()
        }
    }

    // MARK: - Payload

    private struct ParsedWorkoutState {
        let workoutType: String
        let sessionTitle: String
        let blockLabel: String
        let blockDetail: String
        let blockIndex: Int
        let totalBlocks: Int
        let remainingSeconds: Int
        let elapsedSeconds: Int
        let isCountdown: Bool
        let isPaused: Bool
        let heartRateBpm: Int?
        let metricPrimary: String?
        let metricSecondary: String?
        let targetEndDate: Date?
        let sessionStartDate: Date
    }

    private func parsePayload(_ call: CAPPluginCall) -> ParsedWorkoutState {
        let targetEndMs = call.getDouble("targetEndEpochMs")
        let sessionStartMs = call.getDouble("sessionStartEpochMs") ?? (Date().timeIntervalSince1970 * 1000.0)
        return ParsedWorkoutState(
            workoutType: call.getString("workoutType") ?? "guided",
            sessionTitle: call.getString("sessionTitle") ?? "WakeUp Allenamento",
            blockLabel: call.getString("blockLabel") ?? "Allenamento attivo",
            blockDetail: call.getString("blockDetail") ?? "",
            blockIndex: max(1, call.getInt("blockIndex") ?? 1),
            totalBlocks: max(1, call.getInt("totalBlocks") ?? 1),
            remainingSeconds: max(0, call.getInt("remainingSeconds") ?? 0),
            elapsedSeconds: max(0, call.getInt("elapsedSeconds") ?? 0),
            isCountdown: call.getBool("isCountdown") ?? true,
            isPaused: call.getBool("isPaused") ?? false,
            heartRateBpm: call.getInt("heartRateBpm"),
            metricPrimary: call.getString("metricPrimary"),
            metricSecondary: call.getString("metricSecondary"),
            targetEndDate: targetEndMs.map { Date(timeIntervalSince1970: $0 / 1000.0) },
            sessionStartDate: Date(timeIntervalSince1970: sessionStartMs / 1000.0)
        )
    }

    // MARK: - Background Keep-Alive (Silent Audio Session)

    private func startBackgroundKeepAlive() {
        do {
            let session = AVAudioSession.sharedInstance()
            try session.setCategory(.playback, mode: .default, options: [.mixWithOthers])
            try session.setActive(true)
        } catch {
            // Audio session activation failed; continue gracefully
        }

        if audioEngine?.isRunning == true {
            return
        }

        let engine = AVAudioEngine()
        let player = AVAudioPlayerNode()
        engine.attach(player)

        let format = AVAudioFormat(standardFormatWithSampleRate: 44100, channels: 1)
        if let format = format,
           let buffer = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: 44100) {
            buffer.frameLength = 44100
            if let channelData = buffer.floatChannelData {
                memset(channelData[0], 0, Int(buffer.frameLength) * MemoryLayout<Float>.size)
            }
            engine.connect(player, to: engine.mainMixerNode, format: format)
            engine.mainMixerNode.outputVolume = 0.0
            do {
                try engine.start()
                player.scheduleBuffer(buffer, at: nil, options: [.loops], completionHandler: nil)
                player.play()
                self.audioEngine = engine
                self.silentPlayerNode = player
            } catch {
                engine.stop()
            }
        }
    }

    private func stopBackgroundKeepAlive() {
        silentPlayerNode?.stop()
        audioEngine?.stop()
        silentPlayerNode = nil
        audioEngine = nil
        try? AVAudioSession.sharedInstance().setActive(false, options: [.notifyOthersOnDeactivation])
    }

    // MARK: - Lock Screen Now Playing Fallback & Hardware Controls

    private func configureRemoteCommandsIfNeeded() {
        guard !remoteCommandsConfigured else { return }
        remoteCommandsConfigured = true

        let center = MPRemoteCommandCenter.shared()
        center.playCommand.isEnabled = true
        center.pauseCommand.isEnabled = true
        center.togglePlayPauseCommand.isEnabled = true
        center.nextTrackCommand.isEnabled = true

        center.playCommand.addTarget { _ in
            WorkoutLiveSessionPlugin.dispatchControlAction("togglePause")
            return .success
        }
        center.pauseCommand.addTarget { _ in
            WorkoutLiveSessionPlugin.dispatchControlAction("togglePause")
            return .success
        }
        center.togglePlayPauseCommand.addTarget { _ in
            WorkoutLiveSessionPlugin.dispatchControlAction("togglePause")
            return .success
        }
        center.nextTrackCommand.addTarget { _ in
            WorkoutLiveSessionPlugin.dispatchControlAction("skip")
            return .success
        }
    }

    private func updateNowPlaying(_ state: ParsedWorkoutState) {
        var info: [String: Any] = [
            MPMediaItemPropertyTitle: state.blockLabel,
            MPMediaItemPropertyArtist: state.sessionTitle,
            MPNowPlayingInfoPropertyPlaybackRate: state.isPaused ? 0.0 : 1.0,
            MPNowPlayingInfoPropertyDefaultPlaybackRate: 1.0
        ]

        var subtitleParts: [String] = []
        if let primary = state.metricPrimary, !primary.isEmpty {
            subtitleParts.append(primary)
        }
        if let hr = state.heartRateBpm {
            subtitleParts.append("\(hr) bpm")
        } else if let secondary = state.metricSecondary, !secondary.isEmpty {
            subtitleParts.append(secondary)
        }
        if !subtitleParts.isEmpty {
            info[MPMediaItemPropertyAlbumTitle] = subtitleParts.joined(separator: " · ")
        }

        if state.isCountdown {
            let totalDuration = max(1, state.remainingSeconds + state.elapsedSeconds)
            info[MPMediaItemPropertyPlaybackDuration] = Double(totalDuration)
            info[MPNowPlayingInfoPropertyElapsedPlaybackTime] = Double(state.elapsedSeconds)
        } else {
            info[MPNowPlayingInfoPropertyElapsedPlaybackTime] = Double(state.elapsedSeconds)
        }

        MPNowPlayingInfoCenter.default().nowPlayingInfo = info
    }

    private func clearNowPlaying() {
        MPNowPlayingInfoCenter.default().nowPlayingInfo = nil
    }

    // MARK: - Live Activity (iOS 16.1+ Lock Screen Widget & Dynamic Island)

    private func startOrUpdateLiveActivity(_ state: ParsedWorkoutState, isStart: Bool) {
        #if canImport(ActivityKit)
        if #available(iOS 16.1, *) {
            guard ActivityAuthorizationInfo().areActivitiesEnabled else { return }

            let contentState = WorkoutActivityAttributes.ContentState(
                blockLabel: state.blockLabel,
                blockDetail: state.blockDetail,
                blockIndex: state.blockIndex,
                totalBlocks: state.totalBlocks,
                remainingSeconds: state.remainingSeconds,
                elapsedSeconds: state.elapsedSeconds,
                isCountdown: state.isCountdown,
                isPaused: state.isPaused,
                heartRateBpm: state.heartRateBpm,
                metricPrimary: state.metricPrimary,
                metricSecondary: state.metricSecondary,
                targetEndDate: state.targetEndDate,
                sessionStartDate: state.sessionStartDate
            )

            let existing = Activity<WorkoutActivityAttributes>.activities.first(where: {
                self.currentActivityId == nil || $0.id == self.currentActivityId
            })

            if let activity = existing, !isStart {
                Task {
                    if #available(iOS 16.2, *) {
                        await activity.update(ActivityContent(state: contentState, staleDate: nil))
                    } else {
                        await activity.update(using: contentState)
                    }
                }
                return
            }

            if isStart, let old = existing {
                Task {
                    if #available(iOS 16.2, *) {
                        await old.end(nil, dismissalPolicy: .immediate)
                    } else {
                        await old.end(dismissalPolicy: .immediate)
                    }
                }
            }

            let attributes = WorkoutActivityAttributes(
                workoutType: state.workoutType,
                sessionTitle: state.sessionTitle
            )

            do {
                let activity: Activity<WorkoutActivityAttributes>
                if #available(iOS 16.2, *) {
                    activity = try Activity.request(
                        attributes: attributes,
                        content: ActivityContent(state: contentState, staleDate: nil),
                        pushType: nil
                    )
                } else {
                    activity = try Activity.request(
                        attributes: attributes,
                        contentState: contentState,
                        pushType: nil
                    )
                }
                self.currentActivityId = activity.id
            } catch {
                // Live Activity request failed; Now Playing fallback remains active
            }
        }
        #endif
    }

    private func endLiveActivities() {
        #if canImport(ActivityKit)
        if #available(iOS 16.1, *) {
            currentActivityId = nil
            for activity in Activity<WorkoutActivityAttributes>.activities {
                Task {
                    if #available(iOS 16.2, *) {
                        await activity.end(nil, dismissalPolicy: .immediate)
                    } else {
                        await activity.end(dismissalPolicy: .immediate)
                    }
                }
            }
        }
        #endif
    }
}
