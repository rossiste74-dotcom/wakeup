import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';

export type WorkoutSessionKind = 'guided' | 'run800' | 'reps';
export type WorkoutControlAction = 'togglePause' | 'skip' | 'stop';

export interface WorkoutLiveState {
  workoutType: WorkoutSessionKind;
  sessionTitle: string;
  blockLabel: string;
  blockDetail?: string;
  blockIndex: number;
  totalBlocks: number;
  remainingSeconds: number;
  elapsedSeconds: number;
  isCountdown: boolean;
  isPaused: boolean;
  heartRateBpm?: number | null;
  metricPrimary?: string | null;
  metricSecondary?: string | null;
  /** Epoch ms when the current countdown block will reach 0 (null if paused or count-up). */
  targetEndEpochMs?: number | null;
  /** Effective epoch ms when the workout started (adjusted for pause time) for count-up chronometers. */
  sessionStartEpochMs: number;
}

interface WorkoutControlEvent {
  action: WorkoutControlAction;
}

interface WorkoutLiveSessionNativePlugin {
  startWorkout(options: WorkoutLiveState): Promise<void>;
  updateWorkout(options: WorkoutLiveState): Promise<void>;
  stopWorkout(): Promise<void>;
  addListener(
    eventName: 'workoutControl',
    listenerFunc: (event: WorkoutControlEvent) => void,
  ): Promise<PluginListenerHandle>;
}

const WorkoutLiveSessionNative =
  registerPlugin<WorkoutLiveSessionNativePlugin>('WorkoutLiveSession');

export interface BlockDurationSpec {
  durationSeconds: number;
}

export interface GuidedTimelineProgress {
  blockIndex: number;
  remainingSeconds: number;
  elapsedSeconds: number;
  isFinished: boolean;
}

/**
 * Pure wall-clock projection for multi-block guided workouts.
 * Given total active (non-paused) elapsed seconds and an optional override
 * of the current block's remaining seconds (e.g., after skip or AI +rest),
 * advances cleanly across one or more blocks if time passed in background.
 */
export function advanceGuidedWorkoutByDelta(
  blocks: BlockDurationSpec[],
  currentBlockIndex: number,
  currentRemainingSeconds: number,
  currentElapsedSeconds: number,
  deltaSeconds: number,
): GuidedTimelineProgress {
  if (blocks.length === 0) {
    return {
      blockIndex: 0,
      remainingSeconds: 0,
      elapsedSeconds: currentElapsedSeconds,
      isFinished: true,
    };
  }

  const safeDelta = Math.max(0, Math.floor(deltaSeconds));
  if (safeDelta === 0) {
    return {
      blockIndex: Math.min(currentBlockIndex, blocks.length - 1),
      remainingSeconds: Math.max(0, currentRemainingSeconds),
      elapsedSeconds: currentElapsedSeconds,
      isFinished: false,
    };
  }

  let idx = Math.min(Math.max(0, currentBlockIndex), blocks.length - 1);
  let rem = Math.max(0, currentRemainingSeconds);
  let leftToConsume = safeDelta;
  let elapsed = currentElapsedSeconds;

  while (leftToConsume > 0) {
    if (leftToConsume < rem) {
      rem -= leftToConsume;
      elapsed += leftToConsume;
      leftToConsume = 0;
    } else {
      elapsed += rem;
      leftToConsume -= rem;
      if (idx + 1 < blocks.length) {
        idx += 1;
        rem = Math.max(1, blocks[idx].durationSeconds);
      } else {
        return {
          blockIndex: idx,
          remainingSeconds: 0,
          elapsedSeconds: elapsed,
          isFinished: true,
        };
      }
    }
  }

  return {
    blockIndex: idx,
    remainingSeconds: rem,
    elapsedSeconds: elapsed,
    isFinished: false,
  };
}

function syncWebMediaSession(state: WorkoutLiveState): void {
  if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
  try {
    const ms = navigator.mediaSession;
    if (typeof MediaMetadata !== 'undefined') {
      const details = [state.blockLabel, state.metricPrimary, state.metricSecondary]
        .filter(Boolean)
        .join(' · ');
      ms.metadata = new MediaMetadata({
        title: state.sessionTitle,
        artist: details || 'WakeUp Allenamento',
        album: `Blocco ${state.blockIndex}/${state.totalBlocks}`,
      });
    }
    ms.playbackState = state.isPaused ? 'paused' : 'playing';
  } catch {
    // ignore unsupported web MediaSession features
  }
}

function clearWebMediaSession(): void {
  if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
  try {
    navigator.mediaSession.playbackState = 'none';
    navigator.mediaSession.metadata = null;
  } catch {
    // ignore
  }
}

export const workoutLiveSession = {
  isNative(): boolean {
    return Capacitor.isNativePlatform();
  },

  async start(state: WorkoutLiveState): Promise<void> {
    syncWebMediaSession(state);
    if (!Capacitor.isNativePlatform()) return;
    try {
      await WorkoutLiveSessionNative.startWorkout(state);
    } catch {
      // ignore if native plugin unavailable
    }
  },

  async update(state: WorkoutLiveState): Promise<void> {
    syncWebMediaSession(state);
    if (!Capacitor.isNativePlatform()) return;
    try {
      await WorkoutLiveSessionNative.updateWorkout(state);
    } catch {
      // ignore if native plugin unavailable
    }
  },

  async stop(): Promise<void> {
    clearWebMediaSession();
    if (!Capacitor.isNativePlatform()) return;
    try {
      await WorkoutLiveSessionNative.stopWorkout();
    } catch {
      // ignore
    }
  },

  async addControlListener(
    onAction: (action: WorkoutControlAction) => void,
  ): Promise<() => void> {
    const cleanups: Array<() => void> = [];

    if (typeof navigator !== 'undefined' && 'mediaSession' in navigator) {
      try {
        const ms = navigator.mediaSession;
        ms.setActionHandler('play', () => onAction('togglePause'));
        ms.setActionHandler('pause', () => onAction('togglePause'));
        ms.setActionHandler('nexttrack', () => onAction('skip'));
        ms.setActionHandler('stop', () => onAction('stop'));
        cleanups.push(() => {
          try {
            ms.setActionHandler('play', null);
            ms.setActionHandler('pause', null);
            ms.setActionHandler('nexttrack', null);
            ms.setActionHandler('stop', null);
          } catch {
            // ignore
          }
        });
      } catch {
        // ignore
      }
    }

    if (Capacitor.isNativePlatform()) {
      try {
        const handle = await WorkoutLiveSessionNative.addListener(
          'workoutControl',
          (event) => {
            if (event?.action) {
              onAction(event.action);
            }
          },
        );
        cleanups.push(() => {
          void handle.remove();
        });
      } catch {
        // ignore
      }
    }

    return () => {
      for (const fn of cleanups) fn();
    };
  },
};
