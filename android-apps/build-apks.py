#!/usr/bin/env python3
"""
Builds three independent, signed, installable Android APK files for CampusKart:
  1. CampusKart-Customer.apk (in.campuskart.customer -> /app)
  2. CampusKart-Rider.apk    (in.campuskart.rider    -> /rider)
  3. CampusKart-Vendor.apk   (in.campuskart.vendor   -> /vendor)
"""
import os
import shutil
import subprocess
from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path("/home/antigravity")
WORK = ROOT / "android-apps"
OUT_APKS = ROOT / "apks"
PUBLIC_DL = ROOT / "public" / "downloads"
DIST_DL = ROOT / "dist" / "downloads"

SDK = Path("/opt/android-sdk")
ANDROID_JAR = SDK / "platforms" / "android-35" / "android.jar"
BT = SDK / "build-tools" / "35.0.0"
AAPT2 = str(BT / "aapt2")
D8 = str(BT / "d8")
ZIPALIGN = str(BT / "zipalign")
APKSIGNER = str(BT / "apksigner")

BASE_URL = "https://campuskart-115151936297.asia-southeast1.run.app"
KEYSTORE = WORK / "campuskart-signing.jks"
KEY_ALIAS = "campuskart"
KEY_PASS = os.environ.get("CK_KEYSTORE_PASS", "campuskart2026")

APPS = [
    {
        "slug": "customer",
        "apk_name": "CampusKart-Customer.apk",
        "package": "in.campuskart.customer",
        "label": "CampusKart",
        "subtitle": "Food & Essentials",
        "url": f"{BASE_URL}/app",
        "primary": "#FF5B22",
        "primary_dark": "#E11D48",
        "bg": "#FFF7ED",
        "icon_type": "bag",
    },
    {
        "slug": "rider",
        "apk_name": "CampusKart-Rider.apk",
        "package": "in.campuskart.rider",
        "label": "CampusKart Rider",
        "subtitle": "Delivery Partner",
        "url": f"{BASE_URL}/rider",
        "primary": "#059669",
        "primary_dark": "#0F766E",
        "bg": "#ECFDF5",
        "icon_type": "bolt",
    },
    {
        "slug": "vendor",
        "apk_name": "CampusKart-Vendor.apk",
        "package": "in.campuskart.vendor",
        "label": "CampusKart Vendor",
        "subtitle": "Restaurant & Shop",
        "url": f"{BASE_URL}/vendor",
        "primary": "#4F46E5",
        "primary_dark": "#7C3AED",
        "bg": "#EEF2FF",
        "icon_type": "store",
    },
]

DENSITIES = {
    "mipmap-mdpi": 48,
    "mipmap-hdpi": 72,
    "mipmap-xhdpi": 96,
    "mipmap-xxhdpi": 144,
    "mipmap-xxxhdpi": 192,
}


def hex_to_rgb(h: str):
    h = h.lstrip("#")
    return tuple(int(h[i : i + 2], 16) for i in (0, 2, 4))


def generate_icon(size: int, c1_hex: str, c2_hex: str, icon_type: str) -> Image.Image:
    # Supersample 4x for crisp anti-aliasing
    s = 512
    img = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    c1 = hex_to_rgb(c1_hex)
    c2 = hex_to_rgb(c2_hex)

    grad = Image.new("RGBA", (s, s))
    gd = ImageDraw.Draw(grad)
    for y in range(s):
        t = y / (s - 1)
        r = int(c1[0] * (1 - t) + c2[0] * t)
        g = int(c1[1] * (1 - t) + c2[1] * t)
        b = int(c1[2] * (1 - t) + c2[2] * t)
        gd.line([(0, y), (s, y)], fill=(r, g, b, 255))

    mask = Image.new("L", (s, s), 0)
    md = ImageDraw.Draw(mask)
    md.rounded_rectangle((20, 20, s - 20, s - 20), radius=120, fill=255)
    img.paste(grad, (0, 0), mask)

    d = ImageDraw.Draw(img)
    white = (255, 255, 255, 255)
    soft = (255, 255, 255, 215)

    if icon_type == "bag":
        # Shopping bag outline + handle
        d.arc((186, 118, 326, 258), start=180, end=360, fill=white, width=28)
        d.polygon([(136, 198), (376, 198), (350, 392), (162, 392)], fill=white)
        # Smile eyes accent
        d.ellipse((202, 266, 232, 296), fill=c1)
        d.ellipse((280, 266, 310, 296), fill=c1)
        d.arc((210, 296, 302, 356), start=15, end=165, fill=c2, width=18)
    elif icon_type == "bolt":
        # Express delivery badge + lightning bolt
        d.ellipse((116, 116, 396, 396), outline=soft, width=18)
        d.polygon(
            [(276, 134), (178, 274), (252, 274), (232, 382), (336, 234), (262, 234)],
            fill=white,
        )
    else:
        # Storefront awning + building
        d.rounded_rectangle((136, 232, 376, 388), radius=22, fill=white)
        d.polygon([(118, 236), (146, 152), (366, 152), (394, 236)], fill=white)
        d.rounded_rectangle((222, 294, 290, 388), radius=12, fill=c1)
        d.rectangle((164, 268, 204, 306), fill=c2)
        d.rectangle((308, 268, 348, 306), fill=c2)

    return img.resize((size, size), Image.Resampling.LANCZOS)


def write_manifest(app_dir: Path, app: dict):
    manifest = f'''<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android"
    package="{app["package"]}"
    android:versionCode="4"
    android:versionName="1.3.0">

    <uses-sdk android:minSdkVersion="24" android:targetSdkVersion="35" />
    <uses-permission android:name="android.permission.INTERNET" />
    <uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />
    <uses-permission android:name="android.permission.ACCESS_FINE_LOCATION" />
    <uses-permission android:name="android.permission.ACCESS_COARSE_LOCATION" />
    <uses-permission android:name="android.permission.POST_NOTIFICATIONS" />
    <uses-permission android:name="android.permission.CAMERA" />
    <uses-feature android:name="android.hardware.camera" android:required="false" />

    <application
        android:allowBackup="true"
        android:label="@string/app_name"
        android:icon="@mipmap/ic_launcher"
        android:roundIcon="@mipmap/ic_launcher"
        android:supportsRtl="true"
        android:usesCleartextTraffic="false"
        android:theme="@style/AppTheme">

        <activity
            android:name=".MainActivity"
            android:exported="true"
            android:launchMode="singleTask"
            android:configChanges="orientation|screenSize|keyboardHidden|keyboard|smallestScreenSize|screenLayout|uiMode"
            android:windowSoftInputMode="adjustResize">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
        </activity>
    </application>
</manifest>
'''
    (app_dir / "AndroidManifest.xml").write_text(manifest, encoding="utf-8")


def write_resources(res_dir: Path, app: dict):
    values = res_dir / "values"
    values.mkdir(parents=True, exist_ok=True)
    (values / "strings.xml").write_text(
        f'''<?xml version="1.0" encoding="utf-8"?>
<resources>
    <string name="app_name">{app["label"]}</string>
    <string name="start_url">{app["url"]}</string>
</resources>
''',
        encoding="utf-8",
    )
    (values / "colors.xml").write_text(
        f'''<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="ck_primary">{app["primary"]}</color>
    <color name="ck_primary_dark">{app["primary_dark"]}</color>
    <color name="ck_bg">{app["bg"]}</color>
</resources>
''',
        encoding="utf-8",
    )
    (values / "styles.xml").write_text(
        '''<?xml version="1.0" encoding="utf-8"?>
<resources>
    <style name="AppTheme" parent="android:Theme.Material.Light.NoActionBar">
        <item name="android:colorPrimary">@color/ck_primary</item>
        <item name="android:colorPrimaryDark">@color/ck_primary_dark</item>
        <item name="android:statusBarColor">@color/ck_primary</item>
        <item name="android:navigationBarColor">#FFFFFF</item>
        <item name="android:windowBackground">@color/ck_bg</item>
        <item name="android:windowLayoutInDisplayCutoutMode">default</item>
    </style>
</resources>
''',
        encoding="utf-8",
    )
    for density, px in DENSITIES.items():
        d = res_dir / density
        d.mkdir(parents=True, exist_ok=True)
        icon = generate_icon(px, app["primary"], app["primary_dark"], app["icon_type"])
        icon.save(d / "ic_launcher.png", "PNG")


def write_java(src_dir: Path, app: dict):
    pkg_path = src_dir / Path(*app["package"].split("."))
    pkg_path.mkdir(parents=True, exist_ok=True)
    java = f'''package {app["package"]};

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Insets;
import android.graphics.Typeface;
import android.net.ConnectivityManager;
import android.net.NetworkInfo;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.webkit.CookieManager;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.widget.Toast;

public class MainActivity extends Activity {{
    private static final String START_URL = "{app["url"]}";
    private static final String APP_HOST = "campuskart-115151936297.asia-southeast1.run.app";
    private static final int FILE_CHOOSER_REQUEST = 1001;

    private WebView webView;
    private ProgressBar progressBar;
    private LinearLayout errorOverlay;
    private ValueCallback<Uri[]> filePathCallback;

    @Override
    protected void onCreate(Bundle savedInstanceState) {{
        super.onCreate(savedInstanceState);

        // Outer frame paints the status bar area in app brand color; inner frame sits cleanly inside safe insets
        FrameLayout outer = new FrameLayout(this);
        outer.setBackgroundColor(Color.parseColor("{app["primary"]}"));

        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.WHITE);
        outer.addView(root, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT));

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {{
            outer.setOnApplyWindowInsetsListener((v, windowInsets) -> {{
                Insets bars = windowInsets.getInsets(
                        WindowInsets.Type.systemBars()
                        | WindowInsets.Type.displayCutout()
                        | WindowInsets.Type.ime());
                v.setPadding(bars.left, bars.top, bars.right, bars.bottom);
                return WindowInsets.CONSUMED;
            }});
        }} else {{
            outer.setFitsSystemWindows(true);
        }}

        webView = new WebView(this);
        webView.setHorizontalScrollBarEnabled(false);
        webView.setOverScrollMode(View.OVER_SCROLL_NEVER);
        root.addView(webView, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT));

        // Lightweight native pull-to-refresh banner (zero extra AndroidX dependency)
        final TextView pullBadge = new TextView(this);
        pullBadge.setText("↓ Release to refresh");
        pullBadge.setTextSize(12);
        pullBadge.setTypeface(null, Typeface.BOLD);
        pullBadge.setTextColor(Color.WHITE);
        pullBadge.setBackgroundColor(Color.parseColor("{app["primary"]}"));
        pullBadge.setPadding(36, 14, 36, 14);
        pullBadge.setVisibility(View.GONE);
        FrameLayout.LayoutParams pullParams = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT,
                ViewGroup.LayoutParams.WRAP_CONTENT);
        pullParams.gravity = Gravity.TOP | Gravity.CENTER_HORIZONTAL;
        pullParams.topMargin = 20;
        root.addView(pullBadge, pullParams);

        final float[] touchStartY = new float[]{{ -1f }};
        final boolean[] readyToRefresh = new boolean[]{{ false }};
        webView.setOnTouchListener((v, event) -> {{
            if (event.getAction() == android.view.MotionEvent.ACTION_DOWN) {{
                if (webView.getScrollY() <= 2) {{
                    touchStartY[0] = event.getRawY();
                }} else {{
                    touchStartY[0] = -1f;
                }}
                readyToRefresh[0] = false;
            }} else if (event.getAction() == android.view.MotionEvent.ACTION_MOVE && touchStartY[0] >= 0f) {{
                float delta = event.getRawY() - touchStartY[0];
                if (delta > 110f && webView.getScrollY() <= 2) {{
                    pullBadge.setVisibility(View.VISIBLE);
                    if (delta > 210f) {{
                        pullBadge.setText("↻ Release to refresh data");
                        readyToRefresh[0] = true;
                    }} else {{
                        pullBadge.setText("↓ Pull down to refresh");
                        readyToRefresh[0] = false;
                    }}
                }}
            }} else if (event.getAction() == android.view.MotionEvent.ACTION_UP || event.getAction() == android.view.MotionEvent.ACTION_CANCEL) {{
                if (readyToRefresh[0]) {{
                    pullBadge.setText("Refreshing...");
                    webView.evaluateJavascript(
                        "(function(){{ if (window.__ckAppReady !== false) {{ window.dispatchEvent(new Event('ck:refresh')); return 'ok'; }} return 'reload'; }})()",
                        result -> {{
                            if (result != null && result.contains("reload")) webView.reload();
                        }}
                    );
                    pullBadge.postDelayed(() -> pullBadge.setVisibility(View.GONE), 900);
                }} else {{
                    pullBadge.setVisibility(View.GONE);
                }}
                touchStartY[0] = -1f;
                readyToRefresh[0] = false;
            }}
            return false;
        }});

        progressBar = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        progressBar.setMax(100);
        progressBar.setProgressTintList(android.content.res.ColorStateList.valueOf(Color.parseColor("{app["primary"]}")));
        FrameLayout.LayoutParams pbParams = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, 6);
        pbParams.gravity = Gravity.TOP;
        root.addView(progressBar, pbParams);

        errorOverlay = buildOfflineView();
        errorOverlay.setVisibility(View.GONE);
        root.addView(errorOverlay, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT));

        setContentView(outer);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {{
            WindowInsetsController ctrl = getWindow().getInsetsController();
            if (ctrl != null) {{
                // Crisp white status bar icons over colored header; dark nav icons over white bar
                ctrl.setSystemBarsAppearance(0, WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS);
                ctrl.setSystemBarsAppearance(
                        WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS,
                        WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS);
            }}
        }}
        configureWebView();

        if (savedInstanceState != null) {{
            webView.restoreState(savedInstanceState);
        }} else {{
            loadStartUrl();
        }}
    }}

    private LinearLayout buildOfflineView() {{
        LinearLayout layout = new LinearLayout(this);
        layout.setOrientation(LinearLayout.VERTICAL);
        layout.setGravity(Gravity.CENTER);
        layout.setPadding(64, 64, 64, 64);
        layout.setBackgroundColor(Color.parseColor("{app["bg"]}"));

        TextView title = new TextView(this);
        title.setText("{app["label"]}");
        title.setTextSize(24);
        title.setTypeface(null, Typeface.BOLD);
        title.setTextColor(Color.parseColor("#0F172A"));
        title.setGravity(Gravity.CENTER);

        TextView msg = new TextView(this);
        msg.setText("Unable to connect right now. Check your internet connection and tap Retry.");
        msg.setTextSize(14);
        msg.setTextColor(Color.parseColor("#475569"));
        msg.setGravity(Gravity.CENTER);
        msg.setPadding(0, 20, 0, 48);

        Button retry = new Button(this);
        retry.setText("Retry Connection");
        retry.setTextColor(Color.WHITE);
        retry.setBackgroundColor(Color.parseColor("{app["primary"]}"));
        retry.setPadding(48, 24, 48, 24);
        retry.setOnClickListener(v -> {{
            errorOverlay.setVisibility(View.GONE);
            webView.setVisibility(View.VISIBLE);
            if (webView.getUrl() == null || webView.getUrl().equals("about:blank")) {{
                loadStartUrl();
            }} else {{
                webView.reload();
            }}
        }});

        Button openBrowser = new Button(this);
        openBrowser.setText("Open in Chrome");
        openBrowser.setTextColor(Color.parseColor("{app["primary"]}"));
        openBrowser.setBackgroundColor(Color.TRANSPARENT);
        openBrowser.setPadding(36, 24, 36, 12);
        openBrowser.setOnClickListener(v -> openExternal(START_URL));

        layout.addView(title);
        layout.addView(msg);
        layout.addView(retry);
        layout.addView(openBrowser);
        return layout;
    }}

    private boolean isOnline() {{
        ConnectivityManager cm = (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
        if (cm == null) return true;
        NetworkInfo info = cm.getActiveNetworkInfo();
        return info != null && info.isConnected();
    }}

    private void loadStartUrl() {{
        if (!isOnline()) {{
            webView.setVisibility(View.GONE);
            errorOverlay.setVisibility(View.VISIBLE);
            return;
        }}
        errorOverlay.setVisibility(View.GONE);
        webView.setVisibility(View.VISIBLE);
        webView.loadUrl(START_URL);
    }}

    private void openExternal(String url) {{
        try {{
            Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
            startActivity(intent);
        }} catch (ActivityNotFoundException e) {{
            Toast.makeText(this, "No app available to handle this link.", Toast.LENGTH_SHORT).show();
        }}
    }}

    private void configureWebView() {{
        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setUseWideViewPort(true);
        settings.setLoadWithOverviewMode(true);
        settings.setTextZoom(100);
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);
        settings.setJavaScriptCanOpenWindowsAutomatically(true);
        settings.setSupportMultipleWindows(false);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setGeolocationEnabled(true);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);

        CookieManager cookies = CookieManager.getInstance();
        cookies.setAcceptCookie(true);
        cookies.setAcceptThirdPartyCookies(webView, true);

        webView.setWebViewClient(new WebViewClient() {{
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {{
                Uri uri = request.getUrl();
                String scheme = uri.getScheme() != null ? uri.getScheme().toLowerCase() : "";
                String host = uri.getHost() != null ? uri.getHost().toLowerCase() : "";

                if ("tel".equals(scheme) || "mailto".equals(scheme) || "sms".equals(scheme)
                        || "upi".equals(scheme) || "geo".equals(scheme) || "intent".equals(scheme)) {{
                    openExternal(uri.toString());
                    return true;
                }}

                // Hand off Google OAuth flows to the system browser for WebView security compliance
                if (host.contains("accounts.google.com") || host.endsWith("firebaseapp.com")) {{
                    openExternal(uri.toString());
                    Toast.makeText(MainActivity.this, "Complete sign-in in your browser.", Toast.LENGTH_LONG).show();
                    return true;
                }}

                if (host.equals(APP_HOST) || host.endsWith(".run.app") || host.endsWith(".cloud.run")) {{
                    String path = uri.getPath() != null ? uri.getPath() : "/";
                    boolean isLockedApp = START_URL.endsWith("/vendor") || START_URL.endsWith("/rider");
                    if (isLockedApp && (path.equals("/") || path.isEmpty() || path.startsWith("/downloads"))) {{
                        view.loadUrl(START_URL);
                        return true;
                    }}
                    return false;
                }}

                openExternal(uri.toString());
                return true;
            }}

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {{
                if (request.isForMainFrame()) {{
                    webView.setVisibility(View.GONE);
                    errorOverlay.setVisibility(View.VISIBLE);
                }}
            }}
        }});

        webView.setWebChromeClient(new WebChromeClient() {{
            @Override
            public void onProgressChanged(WebView view, int newProgress) {{
                if (newProgress < 100) {{
                    progressBar.setVisibility(View.VISIBLE);
                    progressBar.setProgress(newProgress);
                }} else {{
                    progressBar.setVisibility(View.GONE);
                }}
            }}

            @Override
            public void onGeolocationPermissionsShowPrompt(String origin, android.webkit.GeolocationPermissions.Callback callback) {{
                callback.invoke(origin, true, false);
            }}

            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {{
                if (filePathCallback != null) filePathCallback.onReceiveValue(null);
                filePathCallback = callback;
                try {{
                    Intent intent = params.createIntent();
                    startActivityForResult(intent, FILE_CHOOSER_REQUEST);
                    return true;
                }} catch (Exception e) {{
                    filePathCallback = null;
                    return false;
                }}
            }}
        }});
    }}

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {{
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == FILE_CHOOSER_REQUEST && filePathCallback != null) {{
            Uri[] results = WebChromeClient.FileChooserParams.parseResult(resultCode, data);
            filePathCallback.onReceiveValue(results);
            filePathCallback = null;
        }}
    }}

    @Override
    public void onBackPressed() {{
        boolean isLockedApp = START_URL.endsWith("/vendor") || START_URL.endsWith("/rider");
        String current = webView != null && webView.getUrl() != null ? webView.getUrl() : START_URL;
        String currentPath = Uri.parse(current).getPath() != null ? Uri.parse(current).getPath() : "/";
        if (isLockedApp && (currentPath.equals("/vendor") || currentPath.equals("/rider") || currentPath.equals("/"))) {{
            moveTaskToBack(true);
            return;
        }}
        if (webView != null && webView.canGoBack()) {{
            webView.goBack();
        }} else {{
            super.onBackPressed();
        }}
    }}

    @Override
    protected void onSaveInstanceState(Bundle outState) {{
        super.onSaveInstanceState(outState);
        webView.saveState(outState);
    }}

    @Override
    protected void onPause() {{
        super.onPause();
        CookieManager.getInstance().flush();
    }}
}}
'''
    (pkg_path / "MainActivity.java").write_text(java, encoding="utf-8")


def run(cmd: list[str], cwd: Path | None = None):
    print("  $", " ".join(cmd))
    subprocess.run(cmd, check=True, cwd=str(cwd) if cwd else None)


def ensure_keystore():
    if KEYSTORE.exists():
        return
    KEYSTORE.parent.mkdir(parents=True, exist_ok=True)
    run([
        "keytool", "-genkeypair", "-v",
        "-keystore", str(KEYSTORE),
        "-alias", KEY_ALIAS,
        "-keyalg", "RSA",
        "-keysize", "2048",
        "-validity", "10000",
        "-storepass", KEY_PASS,
        "-keypass", KEY_PASS,
        "-dname", "CN=CampusKart, OU=Mobile, O=CampusKart India, L=Vadodara, ST=Gujarat, C=IN",
    ])


def build_app(app: dict):
    print(f"\n=== Building {app['apk_name']} ({app['package']}) ===")
    app_dir = WORK / app["slug"]
    if app_dir.exists():
        shutil.rmtree(app_dir)
    res_dir = app_dir / "res"
    src_dir = app_dir / "src"
    gen_dir = app_dir / "gen"
    obj_dir = app_dir / "obj"
    dex_dir = app_dir / "dex"
    build_dir = app_dir / "build"
    for p in (res_dir, src_dir, gen_dir, obj_dir, dex_dir, build_dir):
        p.mkdir(parents=True, exist_ok=True)

    write_manifest(app_dir, app)
    write_resources(res_dir, app)
    write_java(src_dir, app)

    # 1. Compile resources with aapt2
    compiled_zip = build_dir / "compiled.zip"
    run([AAPT2, "compile", "--dir", str(res_dir), "-o", str(compiled_zip)])

    # 2. Link resources + generate R.java + unsigned base APK
    unsigned_apk = build_dir / "unsigned.apk"
    run([
        AAPT2, "link",
        "-I", str(ANDROID_JAR),
        "--manifest", str(app_dir / "AndroidManifest.xml"),
        "--java", str(gen_dir),
        "-o", str(unsigned_apk),
        str(compiled_zip),
        "--auto-add-overlay",
    ])

    # 3. Compile Java sources (MainActivity + R.java)
    java_files = [str(p) for p in gen_dir.rglob("*.java")] + [str(p) for p in src_dir.rglob("*.java")]
    run([
        "javac", "-source", "11", "-target", "11",
        "-cp", str(ANDROID_JAR),
        "-d", str(obj_dir),
        *java_files,
    ])

    # 4. Dex bytecode with d8
    class_files = [str(p) for p in obj_dir.rglob("*.class")]
    run([
        D8,
        "--lib", str(ANDROID_JAR),
        "--min-api", "24",
        "--output", str(dex_dir),
        *class_files,
    ])

    # 5. Add classes.dex to unsigned APK
    run(["zip", "-j", str(unsigned_apk), str(dex_dir / "classes.dex")])

    # 6. Zipalign APK (4-byte alignment)
    aligned_apk = build_dir / "aligned.apk"
    run([ZIPALIGN, "-f", "-p", "4", str(unsigned_apk), str(aligned_apk)])

    # 7. Sign APK with apksigner (v1 + v2 + v3 schemes)
    final_apk = OUT_APKS / app["apk_name"]
    run([
        APKSIGNER, "sign",
        "--ks", str(KEYSTORE),
        "--ks-key-alias", KEY_ALIAS,
        "--ks-pass", f"pass:{KEY_PASS}",
        "--key-pass", f"pass:{KEY_PASS}",
        "--out", str(final_apk),
        str(aligned_apk),
    ])

    # 8. Verify signature & copy to public/downloads & dist/downloads
    run([APKSIGNER, "verify", "--verbose", str(final_apk)])
    shutil.copy2(final_apk, PUBLIC_DL / app["apk_name"])
    if (ROOT / "dist").exists():
        DIST_DL.mkdir(parents=True, exist_ok=True)
        shutil.copy2(final_apk, DIST_DL / app["apk_name"])

    size_kb = final_apk.stat().st_size / 1024
    print(f"OK: {final_apk} ({size_kb:.1f} KB)")


def main():
    OUT_APKS.mkdir(parents=True, exist_ok=True)
    PUBLIC_DL.mkdir(parents=True, exist_ok=True)
    ensure_keystore()
    for app in APPS:
        build_app(app)
    print("\nALL 3 SIGNED APKs BUILT & VERIFIED!")


if __name__ == "__main__":
    main()
