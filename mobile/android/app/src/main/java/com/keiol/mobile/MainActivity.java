package com.keiol.mobile;

import android.os.Build;
import android.os.Bundle;
import android.util.Log;
import android.view.WindowManager;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    private static final String TAG = "MainActivity";

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        // 1. Allow drawing edge-to-edge into punch-hole and display cutout areas without letterboxing
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                WindowManager.LayoutParams lp = getWindow().getAttributes();
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                    lp.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS;
                } else {
                    lp.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
                }
                getWindow().setAttributes(lp);
            }
        } catch (Throwable t) {
            Log.w(TAG, "Display cutout setup notice: " + t.getMessage());
        }

        // 2. Configure edge-to-edge system window fitting
        try {
            WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
            hideSystemBars();
        } catch (Throwable t) {
            Log.w(TAG, "WindowCompat setup notice: " + t.getMessage());
        }

        // 3. Start embedded Local Media Server asynchronously in background (NEVER blocks Main Thread)
        try {
            LocalMediaServer.getInstance().start(9876);
        } catch (Throwable t) {
            Log.e(TAG, "LocalMediaServer startup notice: " + t.getMessage(), t);
        }
    }

    @Override
    public void onDestroy() {
        super.onDestroy();
        try {
            LocalMediaServer.getInstance().stop();
        } catch (Throwable ignored) {}
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) {
            hideSystemBars();
        }
    }

    @Override
    public void onResume() {
        super.onResume();
        hideSystemBars();
    }

    private void hideSystemBars() {
        try {
            WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
            if (controller != null) {
                controller.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
                controller.hide(WindowInsetsCompat.Type.systemBars());
            }
        } catch (Throwable t) {
            Log.w(TAG, "hideSystemBars notice: " + t.getMessage());
        }
    }
}
