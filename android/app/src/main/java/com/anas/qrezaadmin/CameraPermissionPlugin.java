package com.anas.qrezaadmin;

import android.Manifest;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.provider.Settings;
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

    private static final String PREFS_NAME = "qreza_camera_permission_prefs";
    private static final String KEY_REQUESTED_ONCE = "camera_permission_requested_once";
    private static final String CAMERA_ALIAS = "camera";
    private static final String EVENT_PERMISSION_CHANGED = "permissionChanged";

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

    @PluginMethod
    public void checkPermission(PluginCall call) {
        call.resolve(buildStatusPayload());
    }

    @PluginMethod
    public void requestPermission(PluginCall call) {
        if (isCameraGranted()) {
            call.resolve(buildStatusPayload());
            return;
        }

        // Always allow Android itself to decide whether the system dialog can still be shown
        // (for instance if the user changed permission in Settings back to "Ask every time").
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
        notifyListeners(EVENT_PERMISSION_CHANGED, payload);
        call.resolve(payload);
    }

    @PluginMethod
    public void openAppSettings(PluginCall call) {
        try {
            Context context = getContext();
            Intent intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
            Uri uri = Uri.fromParts("package", context.getPackageName(), null);
            intent.setData(uri);
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            context.startActivity(intent);
            JSObject res = new JSObject();
            res.put("opened", true);
            call.resolve(res);
        } catch (Exception ex) {
            call.reject("Unable to open Android application settings.", ex);
        }
    }

    @Override
    protected void handleOnResume() {
        super.handleOnResume();
        // Immediately notify the WebView when returning from Android Settings or background.
        notifyListeners(EVENT_PERMISSION_CHANGED, buildStatusPayload());
    }
}
