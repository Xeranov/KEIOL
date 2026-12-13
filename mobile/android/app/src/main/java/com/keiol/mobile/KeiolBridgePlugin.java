package com.keiol.mobile;

import android.app.Activity;
import android.app.Dialog;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.os.Message;
import android.os.StatFs;
import android.provider.Settings;
import android.util.Log;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.*;
import java.math.BigInteger;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.KeyFactory;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.KeyStore;
import java.security.MessageDigest;
import java.security.PrivateKey;
import java.security.Signature;
import java.security.interfaces.ECPublicKey;
import java.security.spec.ECGenParameterSpec;
import java.security.spec.PKCS8EncodedKeySpec;
import java.security.spec.X509EncodedKeySpec;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicBoolean;
import org.json.JSONArray;
import org.json.JSONObject;

@CapacitorPlugin(name = "KeiolBridge")
public class KeiolBridgePlugin extends Plugin {
    private static final String TAG = "KeiolBridge";
    private static final String DESKTOP_UA =
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";

    private final ExecutorService executor = Executors.newCachedThreadPool();
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final Map<String, AtomicBoolean> cancelledDownloads = new ConcurrentHashMap<>();

    // Offscreen WebView state for Comix.ws apicore
    private WebView comixWebView;
    private volatile boolean comixReady = false;
    private boolean comixLoading = false;
    private volatile boolean comixUseDohProxy = false;
    private String comixOrigin = "https://comix.ws";
    private final List<Runnable> pendingComixReady = new ArrayList<>();
    private final List<ErrorCallback> pendingComixErrors = new ArrayList<>();
    private final Map<String, PluginCall> pendingJsCalls = new ConcurrentHashMap<>();

    // Offscreen WebView state for Doujindesu SPA
    private WebView doujinWebView;
    private volatile boolean doujinUseDohProxy = false;
    private String doujinOrigin = "https://doujin.desu.xxx";

    private static final String ANDROID_KEYSTORE_PROVIDER = "AndroidKeyStore";
    private static final String DEVICE_EC_KEY_ALIAS = "keiol_device_pop_ecdsa_v1";
    private static final String DEVICE_ID_PREFS = "keiol_device_identity";
    private static final String LICENSE_PREFS = "keiol_license_prefs";
    private static final String LICENSE_SESSION_FILE = "keiol_license_session.dat";
    private static final String DEVICE_ID_FILE = "keiol_device_id.dat";
    private static final String LEGACY_EC_KEY_FILE = "keiol_device_ec22.dat";

    @Override
    public void load() {
        super.load();
        LocalMediaServer.getInstance().setContext(getContext());
    }

    // -------------------------------------------------------------------------
    // 1. Local Server & DoH HTTP Fetch
    // -------------------------------------------------------------------------

    @PluginMethod
    public void getLocalServerPort(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("port", LocalMediaServer.getInstance().getPort());
        call.resolve(ret);
    }

    @PluginMethod
    public void getDeviceIdentity(PluginCall call) {
        try {
            Context ctx = getContext();
            SharedPreferences prefs = ctx.getSharedPreferences(DEVICE_ID_PREFS, Context.MODE_PRIVATE);
            File idFile = new File(ctx.getFilesDir(), DEVICE_ID_FILE);

            String deviceId = prefs.getString("canonical_device_id", null);
            if ((deviceId == null || !deviceId.startsWith("and_")) && idFile.exists()) {
                String fromFile = readTextFileSafe(idFile);
                if (fromFile != null && fromFile.startsWith("and_") && fromFile.length() >= 20) {
                    deviceId = fromFile.trim();
                }
            }

            if (deviceId == null || !deviceId.startsWith("and_")) {
                String androidId = Settings.Secure.getString(ctx.getContentResolver(), Settings.Secure.ANDROID_ID);
                if (androidId == null || androidId.trim().isEmpty() || "9774d56d682e549c".equalsIgnoreCase(androidId)) {
                    androidId = prefs.getString("fallback_install_id", null);
                    if (androidId == null || androidId.isEmpty()) {
                        androidId = UUID.randomUUID().toString();
                        prefs.edit().putString("fallback_install_id", androidId).apply();
                    }
                }
                String rawFingerprint = androidId + ":" + Build.BRAND + ":" + Build.MODEL + ":" + Build.BOARD + ":" + ctx.getPackageName();
                MessageDigest md = MessageDigest.getInstance("SHA-256");
                byte[] digest = md.digest(rawFingerprint.getBytes(StandardCharsets.UTF_8));
                StringBuilder hex = new StringBuilder();
                for (byte b : digest) {
                    hex.append(String.format(Locale.US, "%02x", b));
                }
                deviceId = "and_" + hex.substring(0, 40);
            }

            // Persist canonical deviceId in both SharedPreferences & filesDir so OTA/ROM props never shift it
            prefs.edit().putString("canonical_device_id", deviceId).apply();
            writeTextFileSafe(idFile, deviceId);

            String manufacturer = Build.MANUFACTURER != null ? Build.MANUFACTURER.trim() : "";
            String model = Build.MODEL != null ? Build.MODEL.trim() : "Android";
            String deviceName = model.toLowerCase(Locale.ROOT).startsWith(manufacturer.toLowerCase(Locale.ROOT))
                ? model
                : (manufacturer + " " + model).trim();

            JSObject ret = new JSObject();
            ret.put("deviceId", deviceId);
            ret.put("deviceName", deviceName.isEmpty() ? "Android Device" : deviceName);
            ret.put("platform", "mobile");
            ret.put("osVersion", Build.VERSION.RELEASE != null ? Build.VERSION.RELEASE : "Android");
            call.resolve(ret);
        } catch (Throwable t) {
            call.reject("Gagal membaca identitas perangkat: " + t.getMessage());
        }
    }

    @PluginMethod
    public void getNativeDevicePublicKey(PluginCall call) {
        executor.execute(() -> {
            try {
                Context ctx = getContext();
                NativeEcIdentity identity = getOrCreateNativeEcIdentity(ctx);
                JSObject ret = new JSObject();
                ret.put("publicJwk", identity.publicJwk);
                call.resolve(ret);
            } catch (Throwable t) {
                call.reject("Gagal membaca kunci perangkat native: " + t.getMessage());
            }
        });
    }

    @PluginMethod
    public void signWithNativeDeviceKey(PluginCall call) {
        String message = call.getString("message", "");
        if (message == null || message.isEmpty()) {
            call.reject("Message is required");
            return;
        }
        executor.execute(() -> {
            try {
                Context ctx = getContext();
                NativeEcIdentity identity = getOrCreateNativeEcIdentity(ctx);
                Signature sig = Signature.getInstance("SHA256withECDSA");
                sig.initSign(identity.privateKey);
                sig.update(message.getBytes(StandardCharsets.UTF_8));
                byte[] derSig = sig.sign();
                byte[] p1363Sig = derToP1363(derSig);

                JSObject ret = new JSObject();
                ret.put("signature", base64UrlNoPad(p1363Sig));
                ret.put("publicJwk", identity.publicJwk);
                call.resolve(ret);
            } catch (Throwable t) {
                call.reject("Gagal menandatangani permintaan perangkat: " + t.getMessage());
            }
        });
    }

    @PluginMethod
    public void saveLicenseSession(PluginCall call) {
        String sessionJson = call.getString("sessionJson", "");
        if (sessionJson == null || sessionJson.trim().isEmpty()) {
            call.reject("sessionJson is required");
            return;
        }
        try {
            Context ctx = getContext();
            SharedPreferences prefs = ctx.getSharedPreferences(LICENSE_PREFS, Context.MODE_PRIVATE);
            prefs.edit().putString("session_json", sessionJson).apply();
            writeTextFileSafe(new File(ctx.getFilesDir(), LICENSE_SESSION_FILE), sessionJson);
            call.resolve();
        } catch (Throwable t) {
            call.reject("Gagal menyimpan sesi lisensi native: " + t.getMessage());
        }
    }

    @PluginMethod
    public void loadLicenseSession(PluginCall call) {
        try {
            Context ctx = getContext();
            File f = new File(ctx.getFilesDir(), LICENSE_SESSION_FILE);
            String json = readTextFileSafe(f);
            if (json == null || json.trim().isEmpty()) {
                SharedPreferences prefs = ctx.getSharedPreferences(LICENSE_PREFS, Context.MODE_PRIVATE);
                json = prefs.getString("session_json", "");
            }
            JSObject ret = new JSObject();
            ret.put("sessionJson", json != null ? json : "");
            call.resolve(ret);
        } catch (Throwable t) {
            JSObject ret = new JSObject();
            ret.put("sessionJson", "");
            call.resolve(ret);
        }
    }

    @PluginMethod
    public void clearLicenseSession(PluginCall call) {
        try {
            Context ctx = getContext();
            SharedPreferences prefs = ctx.getSharedPreferences(LICENSE_PREFS, Context.MODE_PRIVATE);
            prefs.edit().remove("session_json").apply();
            File f = new File(ctx.getFilesDir(), LICENSE_SESSION_FILE);
            if (f.exists()) f.delete();
            call.resolve();
        } catch (Throwable t) {
            call.resolve();
        }
    }

    private static class NativeEcIdentity {
        final PrivateKey privateKey;
        final JSObject publicJwk;
        NativeEcIdentity(PrivateKey privateKey, JSObject publicJwk) {
            this.privateKey = privateKey;
            this.publicJwk = publicJwk;
        }
    }

    private synchronized NativeEcIdentity getOrCreateNativeEcIdentity(Context ctx) throws Exception {
        PrivateKey privateKey;
        ECPublicKey publicKey;

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            KeyStore ks = KeyStore.getInstance(ANDROID_KEYSTORE_PROVIDER);
            ks.load(null);
            if (!ks.containsAlias(DEVICE_EC_KEY_ALIAS)) {
                KeyPairGenerator kpg = KeyPairGenerator.getInstance(KeyProperties.KEY_ALGORITHM_EC, ANDROID_KEYSTORE_PROVIDER);
                KeyGenParameterSpec spec = new KeyGenParameterSpec.Builder(
                    DEVICE_EC_KEY_ALIAS,
                    KeyProperties.PURPOSE_SIGN | KeyProperties.PURPOSE_VERIFY
                )
                    .setAlgorithmParameterSpec(new ECGenParameterSpec("secp256r1"))
                    .setDigests(KeyProperties.DIGEST_SHA256)
                    .build();
                kpg.initialize(spec);
                kpg.generateKeyPair();
            }
            KeyStore.Entry entry = ks.getEntry(DEVICE_EC_KEY_ALIAS, null);
            if (!(entry instanceof KeyStore.PrivateKeyEntry)) {
                throw new IllegalStateException("AndroidKeyStore EC entry invalid");
            }
            KeyStore.PrivateKeyEntry pkEntry = (KeyStore.PrivateKeyEntry) entry;
            privateKey = pkEntry.getPrivateKey();
            publicKey = (ECPublicKey) pkEntry.getCertificate().getPublicKey();
        } else {
            File keyFile = new File(ctx.getFilesDir(), LEGACY_EC_KEY_FILE);
            String raw = readTextFileSafe(keyFile);
            if (raw != null && !raw.isEmpty()) {
                JSONObject obj = new JSONObject(raw);
                byte[] privBytes = Base64.decode(obj.getString("priv"), Base64.NO_WRAP);
                byte[] pubBytes = Base64.decode(obj.getString("pub"), Base64.NO_WRAP);
                KeyFactory kf = KeyFactory.getInstance("EC");
                privateKey = kf.generatePrivate(new PKCS8EncodedKeySpec(privBytes));
                publicKey = (ECPublicKey) kf.generatePublic(new X509EncodedKeySpec(pubBytes));
            } else {
                KeyPairGenerator kpg = KeyPairGenerator.getInstance("EC");
                kpg.initialize(new ECGenParameterSpec("secp256r1"));
                KeyPair kp = kpg.generateKeyPair();
                privateKey = kp.getPrivate();
                publicKey = (ECPublicKey) kp.getPublic();
                JSONObject obj = new JSONObject();
                obj.put("priv", Base64.encodeToString(privateKey.getEncoded(), Base64.NO_WRAP));
                obj.put("pub", Base64.encodeToString(publicKey.getEncoded(), Base64.NO_WRAP));
                writeTextFileSafe(keyFile, obj.toString());
            }
        }

        byte[] xBytes = toUnsigned32Bytes(publicKey.getW().getAffineX());
        byte[] yBytes = toUnsigned32Bytes(publicKey.getW().getAffineY());
        JSObject jwk = new JSObject();
        jwk.put("kty", "EC");
        jwk.put("crv", "P-256");
        jwk.put("x", base64UrlNoPad(xBytes));
        jwk.put("y", base64UrlNoPad(yBytes));
        jwk.put("ext", true);
        return new NativeEcIdentity(privateKey, jwk);
    }

    private static byte[] toUnsigned32Bytes(BigInteger v) {
        byte[] raw = v.toByteArray();
        if (raw.length == 32) return raw;
        byte[] out = new byte[32];
        if (raw.length > 32) {
            System.arraycopy(raw, raw.length - 32, out, 0, 32);
        } else {
            System.arraycopy(raw, 0, out, 32 - raw.length, raw.length);
        }
        return out;
    }

    private static byte[] derToP1363(byte[] der) throws IOException {
        if (der == null || der.length < 8 || der[0] != 0x30) {
            throw new IOException("Invalid DER ECDSA signature");
        }
        int offset = 2;
        if ((der[1] & 0x80) != 0) {
            int lenBytes = der[1] & 0x7f;
            offset = 2 + lenBytes;
        }
        if (offset + 2 >= der.length || der[offset] != 0x02) {
            throw new IOException("Invalid DER R marker");
        }
        int rLen = der[offset + 1] & 0xff;
        int rStart = offset + 2;
        int sTag = rStart + rLen;
        if (sTag + 2 >= der.length || der[sTag] != 0x02) {
            throw new IOException("Invalid DER S marker");
        }
        int sLen = der[sTag + 1] & 0xff;
        int sStart = sTag + 2;
        if (sStart + sLen > der.length) {
            throw new IOException("Truncated DER S bytes");
        }
        byte[] p1363 = new byte[64];
        copyComponent32(der, rStart, rLen, p1363, 0);
        copyComponent32(der, sStart, sLen, p1363, 32);
        return p1363;
    }

    private static void copyComponent32(byte[] src, int srcOff, int srcLen, byte[] dst, int dstOff) {
        int sOff = srcOff;
        int sLen = srcLen;
        while (sLen > 32 && sOff < src.length && src[sOff] == 0) {
            sOff++;
            sLen--;
        }
        if (sLen >= 32) {
            System.arraycopy(src, sOff + (sLen - 32), dst, dstOff, 32);
        } else {
            System.arraycopy(src, sOff, dst, dstOff + (32 - sLen), sLen);
        }
    }

    private static String base64UrlNoPad(byte[] data) {
        return Base64.encodeToString(data, Base64.URL_SAFE | Base64.NO_WRAP | Base64.NO_PADDING);
    }

    private static String readTextFileSafe(File file) {
        if (file == null || !file.exists()) return null;
        try (FileInputStream fis = new FileInputStream(file);
             ByteArrayOutputStream bos = new ByteArrayOutputStream()) {
            byte[] buf = new byte[4096];
            int r;
            while ((r = fis.read(buf)) != -1) {
                bos.write(buf, 0, r);
            }
            return new String(bos.toByteArray(), StandardCharsets.UTF_8);
        } catch (Throwable ignored) {
            return null;
        }
    }

    private static void writeTextFileSafe(File file, String content) {
        if (file == null || content == null) return;
        try (FileOutputStream fos = new FileOutputStream(file)) {
            fos.write(content.getBytes(StandardCharsets.UTF_8));
            fos.getFD().sync();
        } catch (Throwable ignored) {}
    }

    @PluginMethod
    public void getAppVersionInfo(PluginCall call) {
        try {
            Context ctx = getContext();
            PackageInfo info = ctx.getPackageManager().getPackageInfo(ctx.getPackageName(), 0);
            JSObject ret = new JSObject();
            ret.put("versionName", info.versionName != null ? info.versionName : "1.0.0");
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                ret.put("versionCode", info.getLongVersionCode());
            } else {
                ret.put("versionCode", info.versionCode);
            }
            call.resolve(ret);
        } catch (Throwable t) {
            JSObject ret = new JSObject();
            ret.put("versionName", "1.0.0");
            ret.put("versionCode", 1);
            call.resolve(ret);
        }
    }

    @PluginMethod
    public void openExternalUrl(PluginCall call) {
        String url = call.getString("url", "");
        if (url == null || (!url.startsWith("https://") && !url.startsWith("http://"))) {
            call.reject("Hanya URL http/https yang diizinkan");
            return;
        }
        try {
            Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            call.resolve();
        } catch (Throwable t) {
            call.reject("Gagal membuka browser: " + t.getMessage());
        }
    }

    @PluginMethod
    public void dohRequest(PluginCall call) {
        String url = call.getString("url", "");
        String method = call.getString("method", "GET");
        String body = call.getString("body", null);
        int timeoutMs = call.getInt("timeoutMs", 15000);
        JSObject headersObj = call.getObject("headers", new JSObject());

        if (url == null || url.isEmpty()) {
            call.reject("URL is required");
            return;
        }

        Map<String, String> headers = new LinkedHashMap<>();
        if (headersObj != null) {
            Iterator<String> keys = headersObj.keys();
            while (keys.hasNext()) {
                String k = keys.next();
                String v = headersObj.getString(k, null);
                if (v != null) headers.put(k, v);
            }
        }

        executor.execute(() -> {
            try {
                byte[] bodyBytes = body != null ? body.getBytes(StandardCharsets.UTF_8) : null;
                LocalMediaServer.HttpFetchResult res = LocalMediaServer.getInstance()
                    .executeDohRequest(url, method, headers, bodyBytes, timeoutMs);

                JSObject respHeaders = new JSObject();
                for (Map.Entry<String, String> e : res.headers.entrySet()) {
                    respHeaders.put(e.getKey(), e.getValue());
                }

                JSObject ret = new JSObject();
                ret.put("status", res.status);
                ret.put("headers", respHeaders);
                ret.put("data", new String(res.body, StandardCharsets.UTF_8));
                ret.put("url", res.finalUrl);
                call.resolve(ret);
            } catch (Throwable e) {
                call.reject("DoH request failed: " + e.getMessage());
            }
        });
    }

    // -------------------------------------------------------------------------
    // 2. Interactive WebView Verification Dialog (LK21 Turnstile / Cloudflare)
    // -------------------------------------------------------------------------

    @PluginMethod
    public void openVerificationDialog(PluginCall call) {
        String url = call.getString("url", "");
        String title = call.getString("title", "Verifikasi Keamanan");
        String mode = call.getString("mode", "cloudflare"); // "lk21" | "cloudflare" | "comix"
        String embedOrigin = call.getString("embedOrigin", "https://videonode.de");
        String embedParent = call.getString("embedParent", "");
        String pageReferer = call.getString("pageReferer", "");

        if (url == null || url.isEmpty()) {
            call.reject("Verification URL is required");
            return;
        }

        mainHandler.post(() -> {
            Activity activity = getActivity();
            if (activity == null || activity.isFinishing()) {
                call.reject("Activity unavailable");
                return;
            }

            final Dialog dialog = new Dialog(activity, android.R.style.Theme_Black_NoTitleBar_Fullscreen);
            dialog.requestWindowFeature(Window.FEATURE_NO_TITLE);

            LinearLayout root = new LinearLayout(activity);
            root.setOrientation(LinearLayout.VERTICAL);
            root.setBackgroundColor(Color.parseColor("#141414"));

            // Header bar
            LinearLayout topBar = new LinearLayout(activity);
            topBar.setOrientation(LinearLayout.HORIZONTAL);
            topBar.setGravity(Gravity.CENTER_VERTICAL);
            topBar.setBackgroundColor(Color.parseColor("#1D1D1D"));
            int pad = dp(activity, 12);
            topBar.setPadding(pad, pad, pad, pad);

            TextView titleView = new TextView(activity);
            titleView.setText(title);
            titleView.setTextColor(Color.WHITE);
            titleView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14);
            titleView.setLayoutParams(new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));

            Button closeBtn = new Button(activity);
            closeBtn.setText("Tutup");
            closeBtn.setTextColor(Color.WHITE);
            closeBtn.setBackgroundColor(Color.parseColor("#E50914"));
            closeBtn.setMinimumHeight(dp(activity, 40));

            topBar.addView(titleView);
            topBar.addView(closeBtn);
            root.addView(topBar, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));

            WebView wv = new WebView(activity);
            configureWebView(wv, true);

            final AtomicBoolean finished = new AtomicBoolean(false);
            final String[] capturedStream = new String[] { null };
            final String[] capturedReferer = new String[] { pageReferer };
            final String[] capturedOrigin = new String[] { embedOrigin };

            final Runnable[] cleanupRef = new Runnable[1];
            final Handler pollHandler = new Handler(Looper.getMainLooper());

            Runnable finishSuccess = () -> {
                if (!finished.compareAndSet(false, true)) return;
                pollHandler.removeCallbacksAndMessages(null);
                String finalUrl = wv.getUrl() != null ? wv.getUrl() : url;
                String cookies = CookieManager.getInstance().getCookie(finalUrl);
                if (cookies == null) cookies = CookieManager.getInstance().getCookie(url);
                JSObject ret = new JSObject();
                ret.put("verified", mode.equals("lk21") ? (capturedStream[0] != null) : true);
                ret.put("streamUrl", capturedStream[0] != null ? capturedStream[0] : "");
                ret.put("referer", capturedReferer[0] != null ? capturedReferer[0] : "");
                ret.put("origin", capturedOrigin[0] != null ? capturedOrigin[0] : "");
                ret.put("cookies", cookies != null ? cookies : "");
                ret.put("finalUrl", finalUrl);
                try { dialog.dismiss(); } catch (Throwable ignored) {}
                try { wv.destroy(); } catch (Throwable ignored) {}
                call.resolve(ret);
            };

            Runnable finishCancelled = () -> {
                if (!finished.compareAndSet(false, true)) return;
                pollHandler.removeCallbacksAndMessages(null);
                String finalUrl = wv.getUrl() != null ? wv.getUrl() : url;
                String cookies = CookieManager.getInstance().getCookie(finalUrl);
                JSObject ret = new JSObject();
                ret.put("verified", capturedStream[0] != null);
                ret.put("streamUrl", capturedStream[0] != null ? capturedStream[0] : "");
                ret.put("referer", capturedReferer[0] != null ? capturedReferer[0] : "");
                ret.put("origin", capturedOrigin[0] != null ? capturedOrigin[0] : "");
                ret.put("cookies", cookies != null ? cookies : "");
                ret.put("finalUrl", finalUrl);
                try { dialog.dismiss(); } catch (Throwable ignored) {}
                try { wv.destroy(); } catch (Throwable ignored) {}
                call.resolve(ret);
            };

            closeBtn.setOnClickListener(v -> finishCancelled.run());
            dialog.setOnCancelListener(d -> finishCancelled.run());

            wv.setWebChromeClient(new WebChromeClient() {
                @Override
                public boolean onCreateWindow(WebView view, boolean isDialog, boolean isUserGesture, Message resultMsg) {
                    // Block popup ad windows
                    return false;
                }
            });

            wv.setWebViewClient(new WebViewClient() {
                private volatile boolean dlgUseDoh = false;

                @Override
                public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && request != null && request.isForMainFrame()) {
                        String reqUrl = request.getUrl() != null ? request.getUrl().toString() : "";
                        if (!dlgUseDoh && reqUrl.startsWith("http")) {
                            dlgUseDoh = true;
                            Log.w(TAG, "Verification WebView main-frame error, retrying via DoH proxy: " + url);
                            mainHandler.post(() -> view.loadUrl(url));
                        }
                    }
                }

                @SuppressWarnings("deprecation")
                @Override
                public void onReceivedError(WebView view, int errorCode, String description, String failingUrl) {
                    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M && !dlgUseDoh &&
                        failingUrl != null && (failingUrl.equals(url) || failingUrl.equals(view.getUrl()))) {
                        dlgUseDoh = true;
                        Log.w(TAG, "Verification WebView error (" + errorCode + "), retrying via DoH proxy: " + url);
                        mainHandler.post(() -> view.loadUrl(url));
                    }
                }

                @Override
                public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                    String reqUrl = request.getUrl().toString();
                    String low = reqUrl.toLowerCase(Locale.ROOT);
                    if (mode.equals("lk21") && capturedStream[0] == null &&
                        (low.contains(".m3u8") || low.contains(".mp4")) &&
                        !low.contains("stopjudi") && !low.contains("donasi.") &&
                        !low.contains("analytics") && !low.contains("doubleclick") &&
                        !low.contains("googlesyndication") && !low.contains("/ads/")) {
                        capturedStream[0] = reqUrl;
                        Map<String, String> rh = request.getRequestHeaders();
                        if (rh != null) {
                            if (rh.get("Referer") != null) capturedReferer[0] = rh.get("Referer");
                            if (rh.get("Origin") != null) capturedOrigin[0] = rh.get("Origin");
                        }
                        mainHandler.postDelayed(finishSuccess, 450);
                    }
                    if (dlgUseDoh && "GET".equalsIgnoreCase(request.getMethod()) &&
                        !low.contains("/cdn-cgi/challenge-platform") &&
                        (low.startsWith("http://") || low.startsWith("https://"))) {
                        WebResourceResponse proxied = proxyWebViewGetViaDoh(reqUrl, request.getRequestHeaders());
                        if (proxied != null) return proxied;
                    }
                    return super.shouldInterceptRequest(view, request);
                }
            });

            root.addView(wv, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));
            dialog.setContentView(root);
            dialog.show();

            Map<String, String> extraHeaders = new LinkedHashMap<>();
            if (pageReferer != null && !pageReferer.isEmpty()) {
                extraHeaders.put("Referer", pageReferer);
            }
            if (embedParent != null && !embedParent.isEmpty()) {
                extraHeaders.put("X-Embed-Origin", embedOrigin);
                extraHeaders.put("X-Embed-Referer", embedOrigin + "/");
                extraHeaders.put("X-Embed-Parent", embedParent);
            }
            if (extraHeaders.isEmpty()) {
                wv.loadUrl(url);
            } else {
                wv.loadUrl(url, extraHeaders);
            }

            if (!mode.equals("lk21")) {
                Runnable pollRunnable = new Runnable() {
                    @Override
                    public void run() {
                        if (finished.get()) return;
                        wv.evaluateJavascript(
                            "(function(){try{var t=document.title||'';var b=(document.body&&document.body.innerText)?document.body.innerText.slice(0,500):'';return JSON.stringify({t:t,b:b,cf:t.indexOf('Just a moment')!==-1||t.indexOf('Attention Required')!==-1||b.indexOf('Attention Required')!==-1||!!document.querySelector('.cf-turnstile')});}catch(e){return '{}';}})()",
                            val -> {
                                try {
                                    if (val != null && val.length() > 2) {
                                        String unwrapped = new JSONArray("[" + val + "]").getString(0);
                                        JSONObject obj = new JSONObject(unwrapped);
                                        boolean cf = obj.optBoolean("cf", true);
                                        String titleNow = obj.optString("t", "");
                                        if (!cf && !titleNow.isEmpty()) {
                                            if (mode.equals("comix")) {
                                                comixReady = false; // Force re-import apicore with fresh cookies
                                            }
                                            finishSuccess.run();
                                            return;
                                        }
                                    }
                                } catch (Throwable ignored) {}
                                if (!finished.get()) {
                                    pollHandler.postDelayed(this, 1400);
                                }
                            }
                        );
                    }
                };
                pollHandler.postDelayed(pollRunnable, 2000);
            }
        });
    }

    // -------------------------------------------------------------------------
    // 3. Comix.ws Offscreen WebView Bridge (apicore-* ES module)
    // -------------------------------------------------------------------------

    @PluginMethod
    public void comixInvoke(PluginCall call) {
        String expr = call.getString("expr", "");
        String argJson = call.getString("argJson", "null");
        boolean forceReload = Boolean.TRUE.equals(call.getBoolean("forceReload", false));
        if (expr == null || expr.isEmpty()) {
            call.reject("expr is required");
            return;
        }

        mainHandler.post(() -> {
            if (forceReload) {
                comixReady = false;
            }
            ensureComixWebView(() -> {
                String callId = UUID.randomUUID().toString();
                pendingJsCalls.put(callId, call);

                String js = "(async function(){" +
                    "try{" +
                    "  if(!window.__keiolComixApi){" +
                    "    var ms=document.querySelector('script[src*=\"main-\"]');" +
                    "    if(!ms) throw new Error('Comix main script not found');" +
                    "    var mSrc=ms.getAttribute('src');" +
                    "    if(mSrc && mSrc.indexOf('http')!==0){ mSrc=location.origin+(mSrc.indexOf('/')===0?'':'/')+mSrc; }" +
                    "    var mTxt=await(await fetch(mSrc)).text();" +
                    "    var af=mTxt.match(/apicore-[^\"']+\\.js/);" +
                    "    if(!af) throw new Error('Comix apicore module not found');" +
                    "    var base=mSrc.replace(/main-[^/]+$/,'');" +
                    "    window.__keiolComixApi=await import(base+af[0]);" +
                    "  }" +
                    "  var api=window.__keiolComixApi;" +
                    "  var arg=" + argJson + ";" +
                    "  var fn=(" + expr + ");" +
                    "  var res=await fn(api,arg);" +
                    "  window.KeiolComixBridge.onResult(" + JSONObject.quote(callId) + ", JSON.stringify({ok:true,data:res===undefined?null:res}));" +
                    "}catch(e){" +
                    "  var msg=String(e&&e.message?e.message:e);" +
                    "  window.KeiolComixBridge.onResult(" + JSONObject.quote(callId) + ", JSON.stringify({ok:false,error:msg}));" +
                    "}" +
                    "})();";

                comixWebView.evaluateJavascript(js, null);

                mainHandler.postDelayed(() -> {
                    PluginCall timedOut = pendingJsCalls.remove(callId);
                    if (timedOut != null) {
                        timedOut.reject("COMIX_TIMEOUT");
                    }
                }, 18000);
            }, err -> call.reject(err));
        });
    }

    private void dispatchComixReady() {
        List<Runnable> readyCopy = new ArrayList<>(pendingComixReady);
        pendingComixReady.clear();
        pendingComixErrors.clear();
        comixLoading = false;
        for (Runnable r : readyCopy) {
            try { r.run(); } catch (Throwable ignored) {}
        }
    }

    private void dispatchComixError(String err) {
        List<ErrorCallback> errCopy = new ArrayList<>(pendingComixErrors);
        pendingComixReady.clear();
        pendingComixErrors.clear();
        comixLoading = false;
        for (ErrorCallback cb : errCopy) {
            try { cb.accept(err); } catch (Throwable ignored) {}
        }
    }

    private void ensureComixWebView(Runnable onReady, ErrorCallback onError) {
        Activity activity = getActivity();
        if (activity == null || activity.isFinishing()) {
            onError.accept("Activity unavailable");
            return;
        }

        if (comixWebView != null && comixReady) {
            onReady.run();
            return;
        }

        pendingComixReady.add(onReady);
        pendingComixErrors.add(onError);
        if (comixLoading) {
            return;
        }
        comixLoading = true;

        if (comixWebView == null) {
            comixWebView = new WebView(activity);
            configureWebView(comixWebView, false);
            comixWebView.addJavascriptInterface(new Object() {
                @JavascriptInterface
                public void onResult(String callId, String jsonPayload) {
                    PluginCall pCall = pendingJsCalls.remove(callId);
                    if (pCall == null) return;
                    try {
                        JSONObject obj = new JSONObject(jsonPayload);
                        if (obj.optBoolean("ok", false)) {
                            JSObject ret = new JSObject();
                            ret.put("json", obj.opt("data") != null ? obj.get("data").toString() : "null");
                            pCall.resolve(ret);
                        } else {
                            String err = obj.optString("error", "Comix error");
                            if (err.contains("main script not found")) {
                                comixReady = false;
                            }
                            if (err.contains("403") || err.contains("captcha_required")) {
                                pCall.reject("COMIX_CAPTCHA_REQUIRED");
                            } else {
                                pCall.reject(err);
                            }
                        }
                    } catch (Throwable e) {
                        pCall.reject("Bridge parse error: " + e.getMessage());
                    }
                }
            }, "KeiolComixBridge");

            ViewGroup contentRoot = activity.findViewById(android.R.id.content);
            if (contentRoot != null) {
                FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams(1, 1);
                comixWebView.setVisibility(View.INVISIBLE);
                contentRoot.addView(comixWebView, lp);
            }

            comixWebView.setWebViewClient(new WebViewClient() {
                private int pollAttempts = 0;

                @Override
                public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && request != null && request.isForMainFrame()) {
                        if (!comixUseDohProxy) {
                            comixUseDohProxy = true;
                            Log.w(TAG, "Comix WebView blocked on system DNS, switching to built-in DoH proxy");
                            mainHandler.post(() -> comixWebView.loadUrl(comixOrigin));
                        }
                    }
                }

                @SuppressWarnings("deprecation")
                @Override
                public void onReceivedError(WebView view, int errorCode, String description, String failingUrl) {
                    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M && !comixUseDohProxy &&
                        failingUrl != null && failingUrl.contains("comix.ws")) {
                        comixUseDohProxy = true;
                        Log.w(TAG, "Comix WebView blocked on system DNS (" + errorCode + "), switching to built-in DoH proxy");
                        mainHandler.post(() -> comixWebView.loadUrl(comixOrigin));
                    }
                }

                @Override
                public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                    String reqUrl = request.getUrl().toString();
                    String low = reqUrl.toLowerCase(Locale.ROOT);
                    if (comixUseDohProxy && "GET".equalsIgnoreCase(request.getMethod()) &&
                        low.contains("comix.ws") && !low.contains("/cdn-cgi/challenge-platform")) {
                        WebResourceResponse proxied = proxyWebViewGetViaDoh(reqUrl, request.getRequestHeaders());
                        if (proxied != null) return proxied;
                    }
                    return super.shouldInterceptRequest(view, request);
                }

                private void checkPageState() {
                    if (!comixLoading) return;
                    comixWebView.evaluateJavascript(
                        "(function(){var t=(document.title||'').toLowerCase();var b=(document.body&&document.body.innerText?document.body.innerText.slice(0,400):'').toLowerCase();" +
                        "if(t.indexOf('just a moment')!==-1||t.indexOf('attention required')!==-1||b.indexOf('attention required')!==-1||document.querySelector('.cf-turnstile')) return 'CAPTCHA';" +
                        "if(b.indexOf('internetbaik')!==-1||b.indexOf('internetpositif')!==-1||b.indexOf('trustpositif')!==-1||b.indexOf('komdigi')!==-1||b.indexOf('lamanlabuh')!==-1) return 'BLOCKED';" +
                        "return document.querySelector('script[src*=\"main-\"]')?'READY':'LOADING';})()",
                        res -> {
                            if (res != null && res.contains("CAPTCHA")) {
                                comixReady = false;
                                dispatchComixError("COMIX_CAPTCHA_REQUIRED");
                            } else if (res != null && res.contains("BLOCKED") && !comixUseDohProxy) {
                                comixUseDohProxy = true;
                                pollAttempts = 0;
                                comixWebView.loadUrl(comixOrigin);
                            } else if (res != null && res.contains("READY")) {
                                comixReady = true;
                                dispatchComixReady();
                            } else if (pollAttempts < 12) {
                                pollAttempts++;
                                mainHandler.postDelayed(this::checkPageState, 500);
                            } else {
                                comixReady = false;
                                dispatchComixError("COMIX_BRIDGE_NOT_READY");
                            }
                        }
                    );
                }

                @Override
                public void onPageFinished(WebView view, String url) {
                    pollAttempts = 0;
                    checkPageState();
                }
            });
        }
        comixWebView.loadUrl(comixOrigin);
    }

    // -------------------------------------------------------------------------
    // 4. Doujindesu Offscreen WebView Bridge
    // -------------------------------------------------------------------------

    @PluginMethod
    public void doujindesuFetch(PluginCall call) {
        String apiPath = call.getString("apiPath", "");
        String origin = call.getString("origin", doujinOrigin);
        String appSecret = call.getString("appSecret", "");
        if (apiPath == null || apiPath.isEmpty()) {
            call.reject("apiPath is required");
            return;
        }
        doujinOrigin = origin;

        mainHandler.post(() -> {
            ensureDoujinWebView(origin, () -> {
                String callId = UUID.randomUUID().toString();
                pendingJsCalls.put(callId, call);

                String js = "(async function(){" +
                    "try{" +
                    "  var t=document.title||'';" +
                    "  var b=document.body?document.body.innerText.slice(0,500):'';" +
                    "  if(t.indexOf('Just a moment')!==-1||t.indexOf('Attention Required')!==-1||b.indexOf('Attention Required')!==-1){" +
                    "    window.KeiolDoujinBridge.onResult(" + JSONObject.quote(callId) + ", JSON.stringify({captcha:true})); return;" +
                    "  }" +
                    "  var resp=await fetch(" + JSONObject.quote(apiPath) + ",{credentials:'include',headers:{'Accept':'application/json,text/plain,*/*','X-App-Secret':" + JSONObject.quote(appSecret) + ",'x-app-secret':" + JSONObject.quote(appSecret) + "}});" +
                    "  var txt=await resp.text();" +
                    "  if(resp.status===403||txt.indexOf('Attention Required')!==-1||txt.indexOf('Just a moment')!==-1||txt.indexOf('cf-turnstile')!==-1){" +
                    "    window.KeiolDoujinBridge.onResult(" + JSONObject.quote(callId) + ", JSON.stringify({captcha:true})); return;" +
                    "  }" +
                    "  if(!resp.ok){ window.KeiolDoujinBridge.onResult(" + JSONObject.quote(callId) + ", JSON.stringify({error:'HTTP '+resp.status})); return; }" +
                    "  window.KeiolDoujinBridge.onResult(" + JSONObject.quote(callId) + ", JSON.stringify({ok:true,body:txt}));" +
                    "}catch(e){" +
                    "  window.KeiolDoujinBridge.onResult(" + JSONObject.quote(callId) + ", JSON.stringify({error:String(e&&e.message?e.message:e)}));" +
                    "}" +
                    "})();";

                doujinWebView.evaluateJavascript(js, null);
                mainHandler.postDelayed(() -> {
                    PluginCall timedOut = pendingJsCalls.remove(callId);
                    if (timedOut != null) timedOut.reject("DOUJINDESU_TIMEOUT");
                }, 15000);
            }, err -> call.reject(err));
        });
    }

    private void ensureDoujinWebView(String origin, Runnable onReady, ErrorCallback onError) {
        Activity activity = getActivity();
        if (activity == null || activity.isFinishing()) {
            onError.accept("Activity unavailable");
            return;
        }

        if (doujinWebView != null && doujinWebView.getUrl() != null && doujinWebView.getUrl().startsWith(origin)) {
            onReady.run();
            return;
        }

        if (doujinWebView == null) {
            doujinWebView = new WebView(activity);
            configureWebView(doujinWebView, false);
            doujinWebView.addJavascriptInterface(new Object() {
                @JavascriptInterface
                public void onResult(String callId, String jsonPayload) {
                    PluginCall pCall = pendingJsCalls.remove(callId);
                    if (pCall == null) return;
                    try {
                        JSONObject obj = new JSONObject(jsonPayload);
                        if (obj.optBoolean("captcha", false)) {
                            pCall.reject("DOUJINDESU_CAPTCHA_REQUIRED");
                        } else if (obj.optBoolean("ok", false)) {
                            JSObject ret = new JSObject();
                            ret.put("body", obj.optString("body", "{}"));
                            pCall.resolve(ret);
                        } else {
                            pCall.reject(obj.optString("error", "Doujindesu error"));
                        }
                    } catch (Throwable e) {
                        pCall.reject(e.getMessage());
                    }
                }
            }, "KeiolDoujinBridge");

            ViewGroup contentRoot = activity.findViewById(android.R.id.content);
            if (contentRoot != null) {
                FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams(1, 1);
                doujinWebView.setVisibility(View.INVISIBLE);
                contentRoot.addView(doujinWebView, lp);
            }
        }

        doujinWebView.setWebViewClient(new WebViewClient() {
            private boolean readyDispatched = false;

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && request != null && request.isForMainFrame()) {
                    if (!doujinUseDohProxy) {
                        doujinUseDohProxy = true;
                        readyDispatched = false;
                        Log.w(TAG, "Doujindesu WebView blocked on system DNS, switching to built-in DoH proxy");
                        mainHandler.post(() -> doujinWebView.loadUrl(origin));
                    }
                }
            }

            @SuppressWarnings("deprecation")
            @Override
            public void onReceivedError(WebView view, int errorCode, String description, String failingUrl) {
                if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M && !doujinUseDohProxy &&
                    failingUrl != null && failingUrl.equals(origin)) {
                    doujinUseDohProxy = true;
                    readyDispatched = false;
                    mainHandler.post(() -> doujinWebView.loadUrl(origin));
                }
            }

            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                String reqUrl = request.getUrl().toString();
                if (doujinUseDohProxy && "GET".equalsIgnoreCase(request.getMethod()) &&
                    !reqUrl.toLowerCase(Locale.ROOT).contains("/cdn-cgi/challenge-platform")) {
                    WebResourceResponse proxied = proxyWebViewGetViaDoh(reqUrl, request.getRequestHeaders());
                    if (proxied != null) return proxied;
                }
                return super.shouldInterceptRequest(view, request);
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                doujinWebView.evaluateJavascript(
                    "(function(){var b=(document.body&&document.body.innerText?document.body.innerText.slice(0,400):'').toLowerCase();" +
                    "return (b.indexOf('internetbaik')!==-1||b.indexOf('internetpositif')!==-1||b.indexOf('trustpositif')!==-1||b.indexOf('komdigi')!==-1||b.indexOf('lamanlabuh')!==-1)?'BLOCKED':'OK';})()",
                    state -> {
                        if (state != null && state.contains("BLOCKED") && !doujinUseDohProxy) {
                            doujinUseDohProxy = true;
                            readyDispatched = false;
                            mainHandler.post(() -> doujinWebView.loadUrl(origin));
                            return;
                        }
                        if (!readyDispatched) {
                            readyDispatched = true;
                            mainHandler.postDelayed(onReady, 700);
                        }
                    }
                );
            }
        });
        doujinWebView.loadUrl(origin);
    }

    private WebResourceResponse proxyWebViewGetViaDoh(String reqUrl, Map<String, String> reqHeaders) {
        try {
            Map<String, String> headers = new LinkedHashMap<>();
            String reqOrigin = null;
            if (reqHeaders != null) {
                for (Map.Entry<String, String> e : reqHeaders.entrySet()) {
                    headers.put(e.getKey(), e.getValue());
                    if ("origin".equalsIgnoreCase(e.getKey())) {
                        reqOrigin = e.getValue();
                    }
                }
            }
            String ck = CookieManager.getInstance().getCookie(reqUrl);
            if (ck != null && !ck.isEmpty() && !headers.containsKey("Cookie")) {
                headers.put("Cookie", ck);
            }
            LocalMediaServer.HttpFetchResult res = LocalMediaServer.getInstance()
                .executeDohRequest(reqUrl, "GET", headers, null, 15000);
            String rawCt = res.headers.get("content-type");
            String mime = "text/html";
            String charset = "UTF-8";
            if (rawCt != null && !rawCt.isEmpty()) {
                int semi = rawCt.indexOf(';');
                mime = semi > 0 ? rawCt.substring(0, semi).trim() : rawCt.trim();
            }
            String pathOnly = reqUrl.split("\\?")[0].toLowerCase(Locale.ROOT);
            if (pathOnly.endsWith(".js") || pathOnly.endsWith(".mjs")) mime = "application/javascript";
            else if (pathOnly.endsWith(".css")) mime = "text/css";
            else if (pathOnly.endsWith(".json")) mime = "application/json";
            else if (pathOnly.endsWith(".wasm")) mime = "application/wasm";
            else if (pathOnly.endsWith(".svg")) mime = "image/svg+xml";

            String setCookie = res.headers.get("set-cookie");
            if (setCookie != null && !setCookie.isEmpty()) {
                for (String c : setCookie.split("\n")) {
                    CookieManager.getInstance().setCookie(reqUrl, c);
                    if (res.finalUrl != null && !res.finalUrl.isEmpty() && !res.finalUrl.equals(reqUrl)) {
                        CookieManager.getInstance().setCookie(res.finalUrl, c);
                    }
                }
            }
            Map<String, String> respHeaders = new LinkedHashMap<>();
            if (reqOrigin != null && !reqOrigin.isEmpty() && !"null".equalsIgnoreCase(reqOrigin)) {
                respHeaders.put("Access-Control-Allow-Origin", reqOrigin);
                respHeaders.put("Access-Control-Allow-Credentials", "true");
                respHeaders.put("Vary", "Origin");
            } else {
                respHeaders.put("Access-Control-Allow-Origin", "*");
            }
            return new WebResourceResponse(
                mime,
                charset,
                res.status >= 100 && res.status < 600 ? res.status : 200,
                "OK",
                respHeaders,
                new ByteArrayInputStream(res.body != null ? res.body : new byte[0])
            );
        } catch (Throwable e) {
            Log.w(TAG, "WebView DoH intercept failed for " + reqUrl + ": " + e.getMessage());
            return null;
        }
    }

    // -------------------------------------------------------------------------
    // 5. Real Storage Stats & Real Cache Clearing
    // -------------------------------------------------------------------------

    @PluginMethod
    public void getStorageStats(PluginCall call) {
        executor.execute(() -> {
            try {
                Context ctx = getContext();
                File filesDir = ctx.getFilesDir();
                StatFs stat = new StatFs(filesDir.getAbsolutePath());
                long totalBytes = stat.getTotalBytes();
                long freeBytes = stat.getAvailableBytes();

                File downloadsRoot = new File(filesDir, "keiol_downloads");
                long videoBytes = folderSize(new File(downloadsRoot, "videos"));
                long comicBytes = folderSize(new File(downloadsRoot, "comics"));
                long cacheBytes = folderSize(ctx.getCacheDir()) +
                    (ctx.getExternalCacheDir() != null ? folderSize(ctx.getExternalCacheDir()) : 0L);

                JSObject ret = new JSObject();
                ret.put("totalBytes", totalBytes);
                ret.put("freeBytes", freeBytes);
                ret.put("videoBytes", videoBytes);
                ret.put("comicBytes", comicBytes);
                ret.put("cacheBytes", cacheBytes);
                ret.put("usedByDownloadsBytes", videoBytes + comicBytes);
                call.resolve(ret);
            } catch (Throwable e) {
                call.reject("Storage stats error: " + e.getMessage());
            }
        });
    }

    @PluginMethod
    public void clearAppCache(PluginCall call) {
        mainHandler.post(() -> {
            try {
                if (comixWebView != null) comixWebView.clearCache(true);
                if (doujinWebView != null) doujinWebView.clearCache(true);
                WebView tmp = new WebView(getContext());
                tmp.clearCache(true);
                tmp.destroy();
            } catch (Throwable ignored) {}

            executor.execute(() -> {
                long freed = 0;
                try {
                    Context ctx = getContext();
                    File cache = ctx.getCacheDir();
                    freed += deleteDirContents(cache);
                    if (ctx.getExternalCacheDir() != null) {
                        freed += deleteDirContents(ctx.getExternalCacheDir());
                    }
                    LocalMediaServer.getInstance().clearDnsCache();
                } catch (Throwable ignored) {}

                JSObject ret = new JSObject();
                ret.put("freedBytes", freed);
                call.resolve(ret);
            });
        });
    }

    // -------------------------------------------------------------------------
    // 6. Real Offline Video (MP4 & HLS .m3u8) & Comic Chapter Downloader
    // -------------------------------------------------------------------------

    @PluginMethod
    public void cancelDownload(PluginCall call) {
        String id = call.getString("id", "");
        if (id != null && !id.isEmpty()) {
            AtomicBoolean flag = cancelledDownloads.get(id);
            if (flag != null) flag.set(true);
        }
        call.resolve();
    }

    @PluginMethod
    public void downloadVideo(PluginCall call) {
        String id = call.getString("id", "");
        String rawUrl = call.getString("url", "");
        String relativePath = call.getString("relativePath", "");
        String referer = call.getString("referer", "");
        String origin = call.getString("origin", "");

        if (id == null || id.isEmpty() || rawUrl == null || rawUrl.isEmpty()) {
            call.reject("Missing id or url");
            return;
        }

        AtomicBoolean cancelFlag = new AtomicBoolean(false);
        cancelledDownloads.put(id, cancelFlag);

        executor.execute(() -> {
            try {
                File filesRoot = getContext().getFilesDir();
                boolean isHls = rawUrl.toLowerCase(Locale.ROOT).contains(".m3u8") ||
                    rawUrl.contains("/hls/") || rawUrl.contains("majorplay");

                if (isHls) {
                    downloadHlsOffline(call, id, rawUrl, referer, origin, filesRoot, cancelFlag);
                } else {
                    downloadDirectVideoOffline(call, id, rawUrl, relativePath, referer, origin, filesRoot, cancelFlag);
                }
            } catch (Throwable e) {
                call.reject(e.getMessage() != null ? e.getMessage() : "Download error");
            } finally {
                cancelledDownloads.remove(id);
            }
        });
    }

    private void downloadDirectVideoOffline(
        PluginCall call,
        String id,
        String rawUrl,
        String relativePath,
        String referer,
        String origin,
        File filesRoot,
        AtomicBoolean cancelFlag
    ) throws Exception {
        File outFile = new File(filesRoot, relativePath);
        if (outFile.getParentFile() != null) outFile.getParentFile().mkdirs();

        HttpURLConnection conn = (HttpURLConnection) new URL(rawUrl).openConnection();
        conn.setRequestProperty("User-Agent", DESKTOP_UA);
        if (referer != null && !referer.isEmpty()) conn.setRequestProperty("Referer", referer);
        if (origin != null && !origin.isEmpty()) conn.setRequestProperty("Origin", origin);
        conn.setConnectTimeout(20000);
        conn.setReadTimeout(30000);
        conn.setInstanceFollowRedirects(true);

        int code = conn.getResponseCode();
        if (code >= 400) {
            throw new IOException("HTTP " + code);
        }

        long total = parseContentLength(conn);
        long received = 0;
        long lastEmit = 0;

        try (InputStream in = conn.getInputStream(); FileOutputStream fos = new FileOutputStream(outFile)) {
            byte[] buf = new byte[32768];
            int r;
            while ((r = in.read(buf)) != -1) {
                if (cancelFlag.get()) {
                    throw new IOException("CANCELLED");
                }
                fos.write(buf, 0, r);
                received += r;
                long now = System.currentTimeMillis();
                if (now - lastEmit > 350) {
                    lastEmit = now;
                    int pct = total > 0 ? (int) Math.min(99, (received * 100L) / total) : 0;
                    emitProgress(id, pct, received, total > 0 ? total : received);
                }
            }
        }

        emitProgress(id, 100, received, received);
        JSObject ret = new JSObject();
        ret.put("localPath", relativePath);
        ret.put("downloadedBytes", received);
        ret.put("totalBytes", received);
        ret.put("fileType", relativePath.endsWith(".mkv") ? "mkv" : "mp4");
        call.resolve(ret);
    }

    private void downloadHlsOffline(
        PluginCall call,
        String id,
        String masterUrl,
        String referer,
        String origin,
        File filesRoot,
        AtomicBoolean cancelFlag
    ) throws Exception {
        String effRef = (referer != null && !referer.isEmpty()) ? referer : inferReferer(masterUrl);
        String effOrg = (origin != null && !origin.isEmpty()) ? origin : inferOrigin(effRef);
        Map<String, String> reqH = new LinkedHashMap<>();
        reqH.put("Referer", effRef);
        reqH.put("Origin", effOrg);

        LocalMediaServer.HttpFetchResult masterRes = LocalMediaServer.getInstance()
            .executeDohRequest(masterUrl, "GET", reqH, null, 20000);
        if (masterRes.status >= 400) {
            throw new IOException("HLS HTTP " + masterRes.status);
        }

        String playlistUrl = masterUrl;
        String playlistText = new String(masterRes.body, StandardCharsets.UTF_8);

        // If master playlist, select highest bandwidth variant
        if (playlistText.contains("#EXT-X-STREAM-INF")) {
            String bestUrl = null;
            long bestBw = -1;
            String[] lines = playlistText.split("\\r?\\n");
            for (int i = 0; i < lines.length; i++) {
                String l = lines[i].trim();
                if (l.startsWith("#EXT-X-STREAM-INF")) {
                    long bw = 0;
                    int idx = l.indexOf("BANDWIDTH=");
                    if (idx != -1) {
                        String tail = l.substring(idx + 10).split("[,\\s]")[0];
                        try { bw = Long.parseLong(tail); } catch (Throwable ignored) {}
                    }
                    if (i + 1 < lines.length) {
                        String next = lines[i + 1].trim();
                        if (!next.isEmpty() && !next.startsWith("#")) {
                            if (bw >= bestBw) {
                                bestBw = bw;
                                bestUrl = LocalMediaServer.resolveRelativeUrl(masterUrl, next);
                            }
                        }
                    }
                }
            }
            if (bestUrl != null) {
                playlistUrl = bestUrl;
                LocalMediaServer.HttpFetchResult varRes = LocalMediaServer.getInstance()
                    .executeDohRequest(playlistUrl, "GET", reqH, null, 20000);
                if (varRes.status >= 400) throw new IOException("HLS variant HTTP " + varRes.status);
                playlistText = new String(varRes.body, StandardCharsets.UTF_8);
            }
        }

        String relDir = "keiol_downloads/videos/" + id;
        File dir = new File(filesRoot, relDir);
        if (!dir.exists()) dir.mkdirs();

        String token = "";
        int qIdx = masterUrl.indexOf('?');
        if (qIdx != -1) token = masterUrl.substring(qIdx + 1);

        String[] lines = playlistText.split("\\r?\\n");
        List<String> segmentUrls = new ArrayList<>();
        for (String line : lines) {
            String t = line.trim();
            if (!t.isEmpty() && !t.startsWith("#")) {
                String abs = LocalMediaServer.resolveRelativeUrl(playlistUrl, t);
                if (!token.isEmpty() && !abs.contains(token)) {
                    abs += (abs.contains("?") ? "&" : "?") + token;
                }
                segmentUrls.add(abs);
            }
        }

        if (segmentUrls.isEmpty()) {
            throw new IOException("Playlist HLS tidak memiliki segmen video");
        }

        StringBuilder localM3u8 = new StringBuilder();
        int segIdx = 0;
        long totalBytesDownloaded = 0;
        int keyIdx = 0;

        for (String line : lines) {
            if (cancelFlag.get()) throw new IOException("CANCELLED");
            String t = line.trim();
            if (t.contains("URI=\"")) {
                int s = t.indexOf("URI=\"") + 5;
                int e = t.indexOf("\"", s);
                if (s > 4 && e > s) {
                    String keyRel = t.substring(s, e);
                    String keyAbs = LocalMediaServer.resolveRelativeUrl(playlistUrl, keyRel);
                    if (!token.isEmpty() && !keyAbs.contains(token)) {
                        keyAbs += (keyAbs.contains("?") ? "&" : "?") + token;
                    }
                    LocalMediaServer.HttpFetchResult keyRes = LocalMediaServer.getInstance()
                        .executeDohRequest(keyAbs, "GET", reqH, null, 15000);
                    String keyName = "key_" + (keyIdx++) + ".bin";
                    try (FileOutputStream kFos = new FileOutputStream(new File(dir, keyName))) {
                        kFos.write(keyRes.body);
                    }
                    totalBytesDownloaded += keyRes.body.length;
                    localM3u8.append(t.substring(0, s)).append(keyName).append(t.substring(e)).append("\n");
                    continue;
                }
            }
            if (!t.isEmpty() && !t.startsWith("#")) {
                String segUrl = segmentUrls.get(segIdx);
                String segFileName = String.format(Locale.ROOT, "seg_%05d.ts", segIdx);
                LocalMediaServer.HttpFetchResult segRes = LocalMediaServer.getInstance()
                    .executeDohRequest(segUrl, "GET", reqH, null, 25000);
                if (segRes.status >= 400) {
                    throw new IOException("Segment HTTP " + segRes.status);
                }
                try (FileOutputStream sFos = new FileOutputStream(new File(dir, segFileName))) {
                    sFos.write(segRes.body);
                }
                totalBytesDownloaded += segRes.body.length;
                localM3u8.append(segFileName).append("\n");
                segIdx++;

                int pct = Math.min(99, (int) Math.round((segIdx * 100.0) / segmentUrls.size()));
                long estTotal = (long) ((totalBytesDownloaded / (double) segIdx) * segmentUrls.size());
                emitProgress(id, pct, totalBytesDownloaded, Math.max(totalBytesDownloaded, estTotal));
            } else {
                localM3u8.append(line).append("\n");
            }
        }

        File indexFile = new File(dir, "index.m3u8");
        try (FileOutputStream mFos = new FileOutputStream(indexFile)) {
            mFos.write(localM3u8.toString().getBytes(StandardCharsets.UTF_8));
        }

        emitProgress(id, 100, totalBytesDownloaded, totalBytesDownloaded);
        JSObject ret = new JSObject();
        ret.put("localPath", relDir + "/index.m3u8");
        ret.put("downloadedBytes", totalBytesDownloaded);
        ret.put("totalBytes", totalBytesDownloaded);
        ret.put("fileType", "m3u8");
        call.resolve(ret);
    }

    @PluginMethod
    public void downloadComicChapter(PluginCall call) {
        String id = call.getString("id", "");
        String relativeDir = call.getString("relativeDir", "");
        String pagesJson = call.getString("pagesJson", "[]");
        String referer = call.getString("referer", "");

        if (id == null || id.isEmpty() || relativeDir == null || relativeDir.isEmpty()) {
            call.reject("Missing id or relativeDir");
            return;
        }

        AtomicBoolean cancelFlag = new AtomicBoolean(false);
        cancelledDownloads.put(id, cancelFlag);

        executor.execute(() -> {
            try {
                JSONArray urls = new JSONArray(pagesJson);
                if (urls.length() == 0) {
                    call.reject("No comic pages provided");
                    return;
                }

                File dir = new File(getContext().getFilesDir(), relativeDir);
                if (!dir.exists()) dir.mkdirs();

                JSArray savedPages = new JSArray();
                long totalBytes = 0;

                for (int i = 0; i < urls.length(); i++) {
                    if (cancelFlag.get()) throw new IOException("CANCELLED");
                    String imgUrl = urls.getString(i);
                    Map<String, String> reqH = new LinkedHashMap<>();
                    reqH.put("Accept", "image/avif,image/webp,image/apng,image/*,*/*;q=0.8");
                    if (referer != null && !referer.isEmpty()) {
                        reqH.put("Referer", referer);
                    }
                    LocalMediaServer.HttpFetchResult res = LocalMediaServer.getInstance()
                        .executeDohRequest(imgUrl, "GET", reqH, null, 20000);
                    if (res.status >= 400 || res.body.length == 0) {
                        throw new IOException("Gagal mengunduh halaman " + (i + 1) + " (HTTP " + res.status + ")");
                    }
                    String ct = res.headers.get("content-type");
                    String ext = "jpg";
                    if (ct != null && ct.contains("png")) ext = "png";
                    else if (ct != null && ct.contains("webp")) ext = "webp";

                    String fileName = String.format(Locale.ROOT, "page_%03d.%s", i + 1, ext);
                    File pageFile = new File(dir, fileName);
                    try (FileOutputStream fos = new FileOutputStream(pageFile)) {
                        fos.write(res.body);
                    }
                    totalBytes += res.body.length;
                    savedPages.put(relativeDir + "/" + fileName);

                    int pct = Math.min(99, (int) Math.round(((i + 1) * 100.0) / urls.length()));
                    long estTotal = (long) ((totalBytes / (double) (i + 1)) * urls.length());
                    emitProgress(id, pct, totalBytes, Math.max(totalBytes, estTotal));
                }

                emitProgress(id, 100, totalBytes, totalBytes);
                JSObject ret = new JSObject();
                ret.put("pages", savedPages);
                ret.put("downloadedBytes", totalBytes);
                ret.put("totalBytes", totalBytes);
                call.resolve(ret);
            } catch (Throwable e) {
                call.reject(e.getMessage() != null ? e.getMessage() : "Comic download failed");
            } finally {
                cancelledDownloads.remove(id);
            }
        });
    }

    @PluginMethod
    public void deleteLocalPath(PluginCall call) {
        String relativePath = call.getString("relativePath", "");
        executor.execute(() -> {
            try {
                if (relativePath != null && !relativePath.isEmpty()) {
                    File filesRoot = getContext().getFilesDir().getCanonicalFile();
                    File target = new File(filesRoot, relativePath).getCanonicalFile();
                    if (target.getPath().startsWith(filesRoot.getPath() + File.separator) && target.exists()) {
                        deleteRecursively(target);
                    }
                }
                call.resolve();
            } catch (Throwable e) {
                call.reject(e.getMessage());
            }
        });
    }

    // -------------------------------------------------------------------------
    // Helpers
    // -------------------------------------------------------------------------

    private void emitProgress(String id, int progress, long downloadedBytes, long totalBytes) {
        JSObject data = new JSObject();
        data.put("id", id);
        data.put("progress", progress);
        data.put("downloadedBytes", downloadedBytes);
        data.put("totalBytes", totalBytes);
        notifyListeners("downloadProgress", data);
    }

    private void configureWebView(WebView wv, boolean interactive) {
        WebSettings ws = wv.getSettings();
        ws.setJavaScriptEnabled(true);
        ws.setDomStorageEnabled(true);
        ws.setDatabaseEnabled(true);
        ws.setUserAgentString(DESKTOP_UA);
        ws.setUseWideViewPort(true);
        ws.setLoadWithOverviewMode(true);
        ws.setMediaPlaybackRequiresUserGesture(false);
        ws.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
        if (interactive) {
            ws.setSupportMultipleWindows(true);
            ws.setJavaScriptCanOpenWindowsAutomatically(false);
        }
        CookieManager.getInstance().setAcceptCookie(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(wv, true);
    }

    private String inferReferer(String url) {
        try {
            URL u = new URL(url);
            String host = u.getHost().toLowerCase(Locale.ROOT);
            if (host.contains("playcdn.de")) return "https://playcdn.de/";
            if (host.contains("idlix") || host.contains("majorplay")) return "https://z4.idlixku.com/";
            return u.getProtocol() + "://" + u.getAuthority() + "/";
        } catch (Throwable e) {
            return "https://z4.idlixku.com/";
        }
    }

    private String inferOrigin(String ref) {
        try {
            URL u = new URL(ref);
            return u.getProtocol() + "://" + u.getAuthority();
        } catch (Throwable e) {
            return "https://z4.idlixku.com";
        }
    }

    private long folderSize(File dir) {
        if (dir == null || !dir.exists()) return 0L;
        if (dir.isFile()) return dir.length();
        long sum = 0L;
        File[] files = dir.listFiles();
        if (files != null) {
            for (File f : files) {
                sum += f.isDirectory() ? folderSize(f) : f.length();
            }
        }
        return sum;
    }

    private long deleteDirContents(File dir) {
        if (dir == null || !dir.exists() || !dir.isDirectory()) return 0L;
        long freed = 0L;
        File[] files = dir.listFiles();
        if (files != null) {
            for (File f : files) {
                freed += deleteRecursively(f);
            }
        }
        return freed;
    }

    private long deleteRecursively(File f) {
        if (f == null || !f.exists()) return 0L;
        long bytes = 0L;
        if (f.isDirectory()) {
            File[] children = f.listFiles();
            if (children != null) {
                for (File c : children) {
                    bytes += deleteRecursively(c);
                }
            }
            f.delete();
        } else {
            bytes = f.length();
            f.delete();
        }
        return bytes;
    }

    private interface ErrorCallback {
        void accept(String message);
    }

    private long parseContentLength(HttpURLConnection conn) {
        String clHeader = conn.getHeaderField("Content-Length");
        if (clHeader != null && !clHeader.isEmpty()) {
            try {
                return Long.parseLong(clHeader.trim());
            } catch (NumberFormatException ignored) {}
        }
        return conn.getContentLength();
    }

    private int dp(Context ctx, int value) {
        return Math.round(TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, value, ctx.getResources().getDisplayMetrics()));
    }
}
