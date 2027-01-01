import ActivityKit
import WidgetKit
import SwiftUI

private func formatClock(_ totalSeconds: Int) -> String {
    let s = max(0, totalSeconds)
    let m = s / 60
    let rem = s % 60
    return String(format: "%02d:%02d", m, rem)
}

@available(iOS 16.2, *)
struct WakeUpWorkoutLiveActivity: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: WorkoutActivityAttributes.self) { context in
            LockScreenWorkoutBanner(
                attributes: context.attributes,
                state: context.state
            )
            .activityBackgroundTint(Color(red: 0.04, green: 0.05, blue: 0.07))
            .activitySystemActionForegroundColor(Color(red: 0.06, green: 0.73, blue: 0.51))
        } dynamicIsland: { context in
            DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    VStack(alignment: .leading, spacing: 2) {
                        Label("WakeUp", systemImage: "figure.run")
                            .font(.caption2.bold())
                            .foregroundColor(Color(red: 0.06, green: 0.73, blue: 0.51))
                        Text(context.state.blockLabel)
                            .font(.caption.bold())
                            .lineLimit(1)
                    }
                }
                DynamicIslandExpandedRegion(.trailing) {
                    VStack(alignment: .trailing, spacing: 2) {
                        WorkoutLiveTimerText(state: context.state)
                            .font(.title3.monospacedDigit().bold())
                            .foregroundColor(context.state.isPaused ? .orange : .white)
                        if let hr = context.state.heartRateBpm {
                            Label("\(hr) bpm", systemImage: "heart.fill")
                                .font(.caption2.bold())
                                .foregroundColor(.pink)
                        }
                    }
                }
                DynamicIslandExpandedRegion(.bottom) {
                    HStack(spacing: 8) {
                        if let primary = context.state.metricPrimary, !primary.isEmpty {
                            Text(primary)
                                .font(.caption2.weight(.semibold))
                                .foregroundColor(.secondary)
                                .lineLimit(1)
                        }
                        Spacer()
                        Link(destination: URL(string: "wakeup://workout?action=togglePause")!) {
                            Label(
                                context.state.isPaused ? "Riprendi" : "Pausa",
                                systemImage: context.state.isPaused ? "play.fill" : "pause.fill"
                            )
                            .font(.caption2.bold())
                            .padding(.horizontal, 10)
                            .padding(.vertical, 5)
                            .background(Color(red: 0.06, green: 0.73, blue: 0.51).opacity(0.2))
                            .foregroundColor(Color(red: 0.06, green: 0.73, blue: 0.51))
                            .clipShape(Capsule())
                        }
                        if context.attributes.workoutType == "guided" && context.state.totalBlocks > 1 {
                            Link(destination: URL(string: "wakeup://workout?action=skip")!) {
                                Image(systemName: "forward.fill")
                                    .font(.caption2.bold())
                                    .padding(.horizontal, 8)
                                    .padding(.vertical, 5)
                                    .background(Color.white.opacity(0.12))
                                    .foregroundColor(.white)
                                    .clipShape(Capsule())
                            }
                        }
                    }
                }
            } compactLeading: {
                HStack(spacing: 4) {
                    Image(systemName: context.state.isPaused ? "pause.circle.fill" : "figure.run")
                        .foregroundColor(context.state.isPaused ? .orange : Color(red: 0.06, green: 0.73, blue: 0.51))
                    if let hr = context.state.heartRateBpm {
                        Text("\(hr)")
                            .font(.caption2.monospacedDigit().bold())
                            .foregroundColor(.pink)
                    }
                }
            } compactTrailing: {
                WorkoutLiveTimerText(state: context.state)
                    .font(.caption.monospacedDigit().bold())
                    .foregroundColor(context.state.isPaused ? .orange : .white)
                    .frame(maxWidth: 54)
            } minimal: {
                Image(systemName: context.state.isPaused ? "pause.fill" : "figure.run")
                    .foregroundColor(context.state.isPaused ? .orange : Color(red: 0.06, green: 0.73, blue: 0.51))
            }
            .widgetURL(URL(string: "wakeup://workout?action=open"))
            .keylineTint(Color(red: 0.06, green: 0.73, blue: 0.51))
        }
    }
}

@available(iOS 16.2, *)
private struct WorkoutLiveTimerText: View {
    let state: WorkoutActivityAttributes.ContentState

    var body: some View {
        if state.isPaused {
            Text(formatClock(state.isCountdown ? state.remainingSeconds : state.elapsedSeconds))
        } else if state.isCountdown, let targetEnd = state.targetEndDate, targetEnd > Date() {
            Text(timerInterval: Date()...targetEnd, countsDown: true)
        } else {
            Text(state.sessionStartDate, style: .timer)
        }
    }
}

@available(iOS 16.2, *)
private struct LockScreenWorkoutBanner: View {
    let attributes: WorkoutActivityAttributes
    let state: WorkoutActivityAttributes.ContentState

    private let emerald = Color(red: 0.06, green: 0.73, blue: 0.51)

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .center) {
                HStack(spacing: 6) {
                    Image(systemName: state.isPaused ? "pause.circle.fill" : "figure.run")
                        .font(.subheadline.bold())
                        .foregroundColor(state.isPaused ? .orange : emerald)
                    VStack(alignment: .leading, spacing: 1) {
                        Text(attributes.sessionTitle)
                            .font(.caption.bold())
                            .foregroundColor(.white.opacity(0.75))
                            .lineLimit(1)
                        Text(state.blockLabel)
                            .font(.subheadline.bold())
                            .foregroundColor(.white)
                            .lineLimit(1)
                    }
                }
                Spacer()
                WorkoutLiveTimerText(state: state)
                    .font(.system(size: 26, weight: .black, design: .rounded).monospacedDigit())
                    .foregroundColor(state.isPaused ? .orange : emerald)
                    .multilineTextAlignment(.trailing)
            }

            if state.totalBlocks > 1 {
                ProgressView(value: Double(state.blockIndex), total: Double(max(1, state.totalBlocks)))
                    .tint(state.isPaused ? .orange : emerald)
            }

            HStack(spacing: 8) {
                if let primary = state.metricPrimary, !primary.isEmpty {
                    Text(primary)
                        .font(.caption2.bold())
                        .foregroundColor(.white.opacity(0.85))
                        .lineLimit(1)
                }
                if let hr = state.heartRateBpm {
                    Label("\(hr) bpm", systemImage: "heart.fill")
                        .font(.caption2.bold())
                        .foregroundColor(.pink)
                } else if let secondary = state.metricSecondary, !secondary.isEmpty {
                    Text("• \(secondary)")
                        .font(.caption2)
                        .foregroundColor(.white.opacity(0.65))
                        .lineLimit(1)
                }

                Spacer()

                Link(destination: URL(string: "wakeup://workout?action=togglePause")!) {
                    Label(
                        state.isPaused ? "Riprendi" : "Pausa",
                        systemImage: state.isPaused ? "play.fill" : "pause.fill"
                    )
                    .font(.caption2.bold())
                    .padding(.horizontal, 10)
                    .padding(.vertical, 5)
                    .background(emerald.opacity(0.22))
                    .foregroundColor(emerald)
                    .clipShape(Capsule())
                }

                if attributes.workoutType == "guided" && state.totalBlocks > 1 {
                    Link(destination: URL(string: "wakeup://workout?action=skip")!) {
                        Label("Salta", systemImage: "forward.fill")
                            .font(.caption2.bold())
                            .padding(.horizontal, 9)
                            .padding(.vertical, 5)
                            .background(Color.white.opacity(0.12))
                            .foregroundColor(.white)
                            .clipShape(Capsule())
                    }
                }
            }
        }
        .padding(14)
    }
}
