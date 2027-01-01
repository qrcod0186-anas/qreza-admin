package com.anas.qrezaadmin;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(CameraPermissionPlugin.class);
        registerPlugin(NativePdfSaverPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
