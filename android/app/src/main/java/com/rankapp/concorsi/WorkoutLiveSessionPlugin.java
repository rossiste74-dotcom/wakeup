package com.rankapp.concorsi;

import android.Manifest;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.lang.ref.WeakReference;

@CapacitorPlugin(
    name = "WorkoutLiveSession",
    permissions = {
        @Permission(
            alias = "notifications",
            strings = { Manifest.permission.POST_NOTIFICATIONS }
        )
    }
)
public class WorkoutLiveSessionPlugin extends Plugin {

    private static WeakReference<WorkoutLiveSessionPlugin> activeInstance = new WeakReference<>(null);
    private PluginCall pendingStartCall;

    @Override
    public void load() {
        super.load();
        activeInstance = new WeakReference<>(this);
    }

    public static void dispatchControlAction(String action) {
        WorkoutLiveSessionPlugin plugin = activeInstance.get();
        if (plugin == null) return;
        JSObject payload = new JSObject();
        payload.put("action", action);
        plugin.notifyListeners("workoutControl", payload);
    }

    @PluginMethod
    public void startWorkout(PluginCall call) {
        activeInstance = new WeakReference<>(this);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
                && getPermissionState("notifications") != PermissionState.GRANTED) {
            pendingStartCall = call;
            requestPermissionForAlias("notifications", call, "onNotificationPermissionResult");
            // Avvia comunque il servizio in background immediatamente
            pushToService(call);
            return;
        }
        pushToService(call);
        call.resolve();
    }

    @PermissionCallback
    private void onNotificationPermissionResult(PluginCall call) {
        if (pendingStartCall != null) {
            pushToService(pendingStartCall);
            pendingStartCall = null;
        }
        call.resolve();
    }

    @PluginMethod
    public void updateWorkout(PluginCall call) {
        activeInstance = new WeakReference<>(this);
        pushToService(call);
        call.resolve();
    }

    @PluginMethod
    public void stopWorkout(PluginCall call) {
        Context ctx = getContext();
        if (ctx != null) {
            Intent stopIntent = new Intent(ctx, WorkoutForegroundService.class);
            stopIntent.setAction(WorkoutForegroundService.ACTION_STOP);
            try {
                ctx.startService(stopIntent);
            } catch (Exception ignored) {
                ctx.stopService(new Intent(ctx, WorkoutForegroundService.class));
            }
        }
        call.resolve();
    }

    private void pushToService(PluginCall call) {
        Context ctx = getContext();
        if (ctx == null) return;

        Intent intent = new Intent(ctx, WorkoutForegroundService.class);
        intent.setAction(WorkoutForegroundService.ACTION_START_OR_UPDATE);
        intent.putExtra(WorkoutForegroundService.EXTRA_WORKOUT_TYPE, call.getString("workoutType", "guided"));
        intent.putExtra(WorkoutForegroundService.EXTRA_SESSION_TITLE, call.getString("sessionTitle", "WakeUp Allenamento"));
        intent.putExtra(WorkoutForegroundService.EXTRA_BLOCK_LABEL, call.getString("blockLabel", "Allenamento attivo"));
        intent.putExtra(WorkoutForegroundService.EXTRA_BLOCK_DETAIL, call.getString("blockDetail", ""));
        intent.putExtra(WorkoutForegroundService.EXTRA_BLOCK_INDEX, call.getInt("blockIndex", 1));
        intent.putExtra(WorkoutForegroundService.EXTRA_TOTAL_BLOCKS, call.getInt("totalBlocks", 1));
        intent.putExtra(WorkoutForegroundService.EXTRA_REMAINING_SECONDS, call.getInt("remainingSeconds", 0));
        intent.putExtra(WorkoutForegroundService.EXTRA_ELAPSED_SECONDS, call.getInt("elapsedSeconds", 0));
        intent.putExtra(WorkoutForegroundService.EXTRA_IS_COUNTDOWN, Boolean.TRUE.equals(call.getBoolean("isCountdown", true)));
        intent.putExtra(WorkoutForegroundService.EXTRA_IS_PAUSED, Boolean.TRUE.equals(call.getBoolean("isPaused", false)));

        Integer hr = call.getInt("heartRateBpm");
        intent.putExtra(WorkoutForegroundService.EXTRA_HEART_RATE_BPM, hr != null ? hr : -1);

        intent.putExtra(WorkoutForegroundService.EXTRA_METRIC_PRIMARY, call.getString("metricPrimary", ""));
        intent.putExtra(WorkoutForegroundService.EXTRA_METRIC_SECONDARY, call.getString("metricSecondary", ""));

        Double targetEnd = call.getDouble("targetEndEpochMs");
        intent.putExtra(WorkoutForegroundService.EXTRA_TARGET_END_EPOCH_MS, targetEnd != null ? targetEnd.longValue() : 0L);

        Double sessionStart = call.getDouble("sessionStartEpochMs");
        intent.putExtra(
            WorkoutForegroundService.EXTRA_SESSION_START_EPOCH_MS,
            sessionStart != null ? sessionStart.longValue() : System.currentTimeMillis()
        );

        try {
            ContextCompat.startForegroundService(ctx, intent);
        } catch (Exception ignored) {
            // Safe fallback if OS restricts background start
        }
    }
}
