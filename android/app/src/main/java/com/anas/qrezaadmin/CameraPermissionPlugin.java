package com.anas.qrezaadmin;

import android.Manifest;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.util.Log;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

/**
 * Runtime CAMERA permission bridge for QREZA Admin Android.
 *
 * Strictly manages ONLY Manifest.permission.CAMERA (no microphone, location, or storage).
 * Accurately reports:
 * - "granted"
 * - "prompt" (first time / never requested yet)
 * - "denied" (denied once; Android allows showing the runtime prompt again)
 * - "permanently_denied" (denied permanently; directs user to Android App Settings)
 */
@CapacitorPlugin(
    name = "QrezaCameraPermission",
    permissions = {
        @Permission(
            strings = { Manifest.permission.CAMERA },
            alias = "camera"
        )
    }
)
public class CameraPermissionPlugin extends Plugin {

    private static final String DIAG_TAG = "QREZA_CAM_DIAG";
    private static final String PREFS_NAME = "qreza_camera_permission_prefs";
    private static final String KEY_REQUESTED_ONCE = "camera_permission_requested_once";
    private static final String CAMERA_ALIAS = "camera";
    private static final String EVENT_PERMISSION_CHANGED = "permissionChanged";

    private volatile String lastAttemptId = "init";

    private String sanitizeDiagText(String raw, String fallback, int maxLen) {
        if (raw == null || raw.trim().isEmpty()) {
            return fallback;
        }
        String cleaned = raw.replace('\n', ' ').replace('\r', ' ').trim();
        if (cleaned.length() > maxLen) {
            return cleaned.substring(0, maxLen) + "...";
        }
        return cleaned;
    }

    private void diagLog(String level, String attemptId, String stage, String detail) {
        String safeAttempt = sanitizeDiagText(attemptId, "none", 80);
        String safeStage = sanitizeDiagText(stage, "unknown", 80);
        String safeDetail = sanitizeDiagText(detail, "", 1000);
        String message = "attemptId=" + safeAttempt + " stage=" + safeStage + (safeDetail.isEmpty() ? "" : " " + safeDetail);
        if ("error".equalsIgnoreCase(level)) {
            Log.e(DIAG_TAG, message);
        } else if ("warn".equalsIgnoreCase(level)) {
            Log.w(DIAG_TAG, message);
        } else {
            Log.i(DIAG_TAG, message);
        }
    }

    private boolean isCameraGranted() {
        return ContextCompat.checkSelfPermission(getContext(), Manifest.permission.CAMERA)
            == PackageManager.PERMISSION_GRANTED;
    }

    private SharedPreferences getPrefs() {
        return getContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
    }

    private boolean hasRequestedBefore() {
        return getPrefs().getBoolean(KEY_REQUESTED_ONCE, false);
    }

    private void markRequestedBefore(boolean value) {
        getPrefs().edit().putBoolean(KEY_REQUESTED_ONCE, value).apply();
    }

    private JSObject buildStatusPayload() {
        JSObject result = new JSObject();
        boolean granted = isCameraGranted();

        if (granted) {
            markRequestedBefore(false);
            result.put("status", "granted");
            result.put("granted", true);
            result.put("canRequestAgain", false);
            result.put("permanentlyDenied", false);
            return result;
        }

        AppCompatActivity activity = getActivity();
        boolean showRationale =
            activity != null &&
            ActivityCompat.shouldShowRequestPermissionRationale(activity, Manifest.permission.CAMERA);

        if (showRationale) {
            result.put("status", "denied");
            result.put("granted", false);
            result.put("canRequestAgain", true);
            result.put("permanentlyDenied", false);
        } else if (hasRequestedBefore()) {
            result.put("status", "permanently_denied");
            result.put("granted", false);
            result.put("canRequestAgain", false);
            result.put("permanentlyDenied", true);
        } else {
            result.put("status", "prompt");
            result.put("granted", false);
            result.put("canRequestAgain", true);
            result.put("permanentlyDenied", false);
        }

        return result;
    }

    private String describePayload(JSObject payload) {
        AppCompatActivity activity = getActivity();
        boolean showRationale =
            activity != null &&
            ActivityCompat.shouldShowRequestPermissionRationale(activity, Manifest.permission.CAMERA);
        return (
            "status=" + payload.optString("status", "unknown") +
            " granted=" + payload.optBoolean("granted", false) +
            " canRequestAgain=" + payload.optBoolean("canRequestAgain", false) +
            " permanentlyDenied=" + payload.optBoolean("permanentlyDenied", false) +
            " showRationale=" + showRationale +
            " requestedBefore=" + hasRequestedBefore() +
            " sdk=" + Build.VERSION.SDK_INT +
            " thread=" + Thread.currentThread().getName()
        );
    }

    @PluginMethod
    public void logDiag(PluginCall call) {
        String attemptId = call.getString("attemptId", "none");
        String stage = call.getString("stage", "unknown");
        String detail = call.getString("detail", "");
        String level = call.getString("level", "info");
        if (!"none".equals(attemptId)) {
            lastAttemptId = sanitizeDiagText(attemptId, "none", 80);
        }
        diagLog(level, attemptId, "js:" + stage, detail);
        JSObject res = new JSObject();
        res.put("logged", true);
        call.resolve(res);
    }

    @PluginMethod
    public void checkPermission(PluginCall call) {
        String attemptId = call.getString("attemptId", lastAttemptId);
        JSObject payload = buildStatusPayload();
        diagLog("info", attemptId, "native:checkPermission", describePayload(payload));
        call.resolve(payload);
    }

    @PluginMethod
    public void requestPermission(PluginCall call) {
        String attemptId = call.getString("attemptId", lastAttemptId);
        lastAttemptId = sanitizeDiagText(attemptId, "none", 80);
        boolean grantedNow = isCameraGranted();
        diagLog(
            "info",
            attemptId,
            "native:requestPermission_enter",
            "isCameraGranted=" + grantedNow + " sdk=" + Build.VERSION.SDK_INT + " thread=" + Thread.currentThread().getName()
        );
        if (grantedNow) {
            JSObject payload = buildStatusPayload();
            diagLog("info", attemptId, "native:requestPermission_resolve_immediate", describePayload(payload));
            call.resolve(payload);
            return;
        }

        // Always allow Android itself to decide whether the system dialog can still be shown
        // (for instance if the user changed permission in Settings back to "Ask every time").
        diagLog("info", attemptId, "native:requestPermission_launching_alias", "alias=" + CAMERA_ALIAS);
        requestPermissionForAlias(CAMERA_ALIAS, call, "onCameraPermissionResult");
    }

    @PermissionCallback
    private void onCameraPermissionResult(PluginCall call) {
        if (!isCameraGranted()) {
            markRequestedBefore(true);
        } else {
            markRequestedBefore(false);
        }
        JSObject payload = buildStatusPayload();
        diagLog("info", lastAttemptId, "native:onCameraPermissionResult", describePayload(payload));
        notifyListeners(EVENT_PERMISSION_CHANGED, payload);
        call.resolve(payload);
    }

    @PluginMethod
    public void openAppSettings(PluginCall call) {
        diagLog("info", lastAttemptId, "native:openAppSettings_enter", "");
        try {
            Context context = getContext();
            Intent intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
            Uri uri = Uri.fromParts("package", context.getPackageName(), null);
            intent.setData(uri);
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            context.startActivity(intent);
            JSObject res = new JSObject();
            res.put("opened", true);
            diagLog("info", lastAttemptId, "native:openAppSettings_opened", "true");
            call.resolve(res);
        } catch (Exception ex) {
            diagLog(
                "error",
                lastAttemptId,
                "native:openAppSettings_error",
                "exception=" + ex.getClass().getName() + " message=" + ex.getMessage()
            );
            Log.e(DIAG_TAG, "attemptId=" + lastAttemptId + " stage=native:openAppSettings_stacktrace", ex);
            call.reject("Unable to open Android application settings.", ex);
        }
    }

    @Override
    protected void handleOnResume() {
        super.handleOnResume();
        // Immediately notify the WebView when returning from Android Settings or background.
        JSObject payload = buildStatusPayload();
        diagLog("info", lastAttemptId, "native:handleOnResume", describePayload(payload));
        notifyListeners(EVENT_PERMISSION_CHANGED, payload);
    }
}
