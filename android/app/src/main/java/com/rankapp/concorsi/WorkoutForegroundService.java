package com.rankapp.concorsi;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;
import androidx.annotation.Nullable;
import androidx.core.app.NotificationCompat;

/**
 * Foreground Service che mantiene attivo l'allenamento in background (con partial WakeLock)
 * e mostra un widget interattivo persistente nella schermata di blocco schermo
 * con cronometro/countdown nativo e controlli Pausa / Riprendi / Salta / Termina.
 */
public class WorkoutForegroundService extends Service {

    public static final String CHANNEL_ID = "wakeup_workout_live";
    public static final int NOTIFICATION_ID = 4108;

    public static final String ACTION_START_OR_UPDATE = "com.rankapp.concorsi.action.WORKOUT_START_OR_UPDATE";
    public static final String ACTION_STOP = "com.rankapp.concorsi.action.WORKOUT_STOP";
    public static final String ACTION_CONTROL = "com.rankapp.concorsi.action.WORKOUT_CONTROL";

    public static final String EXTRA_CONTROL_ACTION = "control_action";
    public static final String EXTRA_WORKOUT_TYPE = "workout_type";
    public static final String EXTRA_SESSION_TITLE = "session_title";
    public static final String EXTRA_BLOCK_LABEL = "block_label";
    public static final String EXTRA_BLOCK_DETAIL = "block_detail";
    public static final String EXTRA_BLOCK_INDEX = "block_index";
    public static final String EXTRA_TOTAL_BLOCKS = "total_blocks";
    public static final String EXTRA_REMAINING_SECONDS = "remaining_seconds";
    public static final String EXTRA_ELAPSED_SECONDS = "elapsed_seconds";
    public static final String EXTRA_IS_COUNTDOWN = "is_countdown";
    public static final String EXTRA_IS_PAUSED = "is_paused";
    public static final String EXTRA_HEART_RATE_BPM = "heart_rate_bpm";
    public static final String EXTRA_METRIC_PRIMARY = "metric_primary";
    public static final String EXTRA_METRIC_SECONDARY = "metric_secondary";
    public static final String EXTRA_TARGET_END_EPOCH_MS = "target_end_epoch_ms";
    public static final String EXTRA_SESSION_START_EPOCH_MS = "session_start_epoch_ms";

    private static final long WAKE_LOCK_TIMEOUT_MS = 2L * 60L * 60L * 1000L; // 2 ore max
    private PowerManager.WakeLock wakeLock;

    @Override
    public void onCreate() {
        super.onCreate();
        ensureNotificationChannel();
    }

    @Override
    public int onStartCommand(@Nullable Intent intent, int flags, int startId) {
        if (intent == null) {
            return START_NOT_STICKY;
        }

        String action = intent.getAction();
        if (ACTION_STOP.equals(action)) {
            releaseWakeLock();
            stopForeground(STOP_FOREGROUND_REMOVE);
            stopSelf();
            return START_NOT_STICKY;
        }

        if (ACTION_CONTROL.equals(action)) {
            String controlAction = intent.getStringExtra(EXTRA_CONTROL_ACTION);
            if (controlAction != null) {
                WorkoutLiveSessionPlugin.dispatchControlAction(controlAction);
                if ("stop".equals(controlAction)) {
                    releaseWakeLock();
                    stopForeground(STOP_FOREGROUND_REMOVE);
                    stopSelf();
                }
            }
            return START_STICKY;
        }

        boolean isPaused = intent.getBooleanExtra(EXTRA_IS_PAUSED, false);
        if (isPaused) {
            releaseWakeLock();
        } else {
            acquireWakeLock();
        }

        Notification notification = buildLockScreenNotification(intent);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(
                NOTIFICATION_ID,
                notification,
                ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK
            );
        } else {
            startForeground(NOTIFICATION_ID, notification);
        }

        return START_STICKY;
    }

    @Override
    public void onDestroy() {
        releaseWakeLock();
        super.onDestroy();
    }

    @Nullable
    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    private void ensureNotificationChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;

        NotificationChannel channel = new NotificationChannel(
            CHANNEL_ID,
            "Allenamento in corso",
            NotificationManager.IMPORTANCE_DEFAULT
        );
        channel.setDescription("Mostra timer, blocco e controlli dell'allenamento nella schermata di blocco.");
        channel.setSound(null, null);
        channel.enableVibration(false);
        channel.setShowBadge(false);
        channel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        nm.createNotificationChannel(channel);
    }

    private Notification buildLockScreenNotification(Intent intent) {
        String workoutType = nonEmpty(intent.getStringExtra(EXTRA_WORKOUT_TYPE), "guided");
        String sessionTitle = nonEmpty(intent.getStringExtra(EXTRA_SESSION_TITLE), "WakeUp Allenamento");
        String blockLabel = nonEmpty(intent.getStringExtra(EXTRA_BLOCK_LABEL), "Allenamento attivo");
        String blockDetail = intent.getStringExtra(EXTRA_BLOCK_DETAIL);
        int blockIndex = Math.max(1, intent.getIntExtra(EXTRA_BLOCK_INDEX, 1));
        int totalBlocks = Math.max(1, intent.getIntExtra(EXTRA_TOTAL_BLOCKS, 1));
        int remainingSeconds = Math.max(0, intent.getIntExtra(EXTRA_REMAINING_SECONDS, 0));
        int elapsedSeconds = Math.max(0, intent.getIntExtra(EXTRA_ELAPSED_SECONDS, 0));
        boolean isCountdown = intent.getBooleanExtra(EXTRA_IS_COUNTDOWN, true);
        boolean isPaused = intent.getBooleanExtra(EXTRA_IS_PAUSED, false);
        int hrBpm = intent.getIntExtra(EXTRA_HEART_RATE_BPM, -1);
        String metricPrimary = intent.getStringExtra(EXTRA_METRIC_PRIMARY);
        String metricSecondary = intent.getStringExtra(EXTRA_METRIC_SECONDARY);
        long targetEndEpochMs = intent.getLongExtra(EXTRA_TARGET_END_EPOCH_MS, 0L);
        long sessionStartEpochMs = intent.getLongExtra(EXTRA_SESSION_START_EPOCH_MS, System.currentTimeMillis());

        // Tap notification -> bring app to foreground
        Intent openIntent = new Intent(this, MainActivity.class);
        openIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent contentPendingIntent = PendingIntent.getActivity(
            this,
            100,
            openIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        StringBuilder contentLine = new StringBuilder(blockLabel);
        if (metricPrimary != null && !metricPrimary.isEmpty()) {
            contentLine.append(" • ").append(metricPrimary);
        }

        StringBuilder subLine = new StringBuilder();
        if (isPaused) {
            subLine.append("IN PAUSA • ");
            subLine.append(formatClock(isCountdown ? remainingSeconds : elapsedSeconds));
        } else if (totalBlocks > 1) {
            subLine.append("Blocco ").append(blockIndex).append("/").append(totalBlocks);
        } else {
            subLine.append("Allenamento live");
        }
        if (hrBpm > 0) {
            subLine.append(" • ").append(hrBpm).append(" bpm");
        } else if (metricSecondary != null && !metricSecondary.isEmpty()) {
            subLine.append(" • ").append(metricSecondary);
        }

        StringBuilder bigText = new StringBuilder(contentLine);
        if (blockDetail != null && !blockDetail.isEmpty()) {
            bigText.append("\n").append(blockDetail);
        }

        NotificationCompat.Builder builder = new NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.mipmap.ic_launcher)
            .setColor(0xFF10B981)
            .setContentTitle(sessionTitle)
            .setContentText(contentLine.toString())
            .setSubText(subLine.toString())
            .setStyle(new NotificationCompat.BigTextStyle().bigText(bigText.toString()))
            .setContentIntent(contentPendingIntent)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setSilent(true)
            .setCategory(NotificationCompat.CATEGORY_WORKOUT)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setPriority(NotificationCompat.PRIORITY_DEFAULT)
            .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE);

        if (!isPaused) {
            builder.setShowWhen(true);
            builder.setUsesChronometer(true);
            if (isCountdown && targetEndEpochMs > 0L) {
                builder.setChronometerCountDown(true);
                builder.setWhen(targetEndEpochMs);
            } else {
                builder.setChronometerCountDown(false);
                builder.setWhen(sessionStartEpochMs);
            }
        } else {
            builder.setShowWhen(false);
            builder.setUsesChronometer(false);
        }

        if (totalBlocks > 1) {
            builder.setProgress(totalBlocks, Math.min(blockIndex, totalBlocks), false);
        }

        // Action 1: Pause / Resume
        builder.addAction(
            isPaused ? android.R.drawable.ic_media_play : android.R.drawable.ic_media_pause,
            isPaused ? "Riprendi" : "Pausa",
            buildControlPendingIntent("togglePause", 201)
        );

        // Action 2: Skip block (for guided multi-block workouts)
        if ("guided".equals(workoutType) && totalBlocks > 1) {
            builder.addAction(
                android.R.drawable.ic_media_next,
                "Salta",
                buildControlPendingIntent("skip", 202)
            );
        }

        // Action 3: Stop
        builder.addAction(
            android.R.drawable.ic_menu_close_clear_cancel,
            "Termina",
            buildControlPendingIntent("stop", 203)
        );

        return builder.build();
    }

    private PendingIntent buildControlPendingIntent(String controlAction, int requestCode) {
        Intent controlIntent = new Intent(this, WorkoutForegroundService.class);
        controlIntent.setAction(ACTION_CONTROL);
        controlIntent.putExtra(EXTRA_CONTROL_ACTION, controlAction);
        return PendingIntent.getService(
            this,
            requestCode,
            controlIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
    }

    private void acquireWakeLock() {
        try {
            if (wakeLock == null) {
                PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
                if (pm != null) {
                    wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "WakeUp:WorkoutActiveLock");
                    wakeLock.setReferenceCounted(false);
                }
            }
            if (wakeLock != null && !wakeLock.isHeld()) {
                wakeLock.acquire(WAKE_LOCK_TIMEOUT_MS);
            }
        } catch (Exception ignored) {
            // Safe fallback if WakeLock cannot be acquired
        }
    }

    private void releaseWakeLock() {
        try {
            if (wakeLock != null && wakeLock.isHeld()) {
                wakeLock.release();
            }
        } catch (Exception ignored) {
            // Safe fallback
        }
    }

    private static String nonEmpty(@Nullable String value, String fallback) {
        return (value != null && !value.trim().isEmpty()) ? value : fallback;
    }

    private static String formatClock(int totalSeconds) {
        int s = Math.max(0, totalSeconds);
        int m = s / 60;
        int rem = s % 60;
        return String.format(java.util.Locale.ITALY, "%02d:%02d", m, rem);
    }
}
