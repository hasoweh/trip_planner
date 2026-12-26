package com.hasoweh.tripplanner;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.graphics.Color;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.WindowInsets;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

/** Hosts the bundled web UI and gives it what a web page can't do: files, sharing and reminders. */
public class MainActivity extends Activity {
    private static final String HOME = "file:///android_asset/index.html";
    private static final int EXPORT = 1, IMPORT = 2;
    private static final int MAX_IMPORT = 20 * 1024 * 1024;

    private FrameLayout root;
    private WebView web;
    private boolean loaded;
    private volatile String shared;
    private String exportText;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        web = new WebView(this);
        root = new FrameLayout(this);
        root.addView(web);
        setContentView(root);
        keepClearOfSystemBars();
        applyTheme();

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setAllowContentAccess(false);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        web.addJavascriptInterface(new Phone(), "Phone");
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                if (r.getUrl().toString().startsWith(HOME)) return false; // moving between our own screens
                openOutside(r.getUrl());
                return true;
            }

            @Override
            public void onPageFinished(WebView v, String url) {
                loaded = true;
                deliverShare(); // anything that arrived while the page was loading
            }
        });

        if (saved == null) takeShare(getIntent());
        String hash = saved == null ? null : saved.getString("hash");
        web.loadUrl(hash == null ? HOME : HOME + "#" + hash);
    }

    /** Android 15 draws apps behind the status bar, navigation bar and keyboard; this pads around them. */
    private void keepClearOfSystemBars() {
        if (Build.VERSION.SDK_INT < 30) return;
        getWindow().setDecorFitsSystemWindows(false);
        root.setOnApplyWindowInsetsListener((v, all) -> {
            Insets i = all.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
            v.setPadding(i.left, i.top, i.right, i.bottom);
            return WindowInsets.CONSUMED;
        });
    }

    private boolean isDark() {
        return (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;
    }

    private void applyTheme() {
        int bg = Color.parseColor(isDark() ? "#0D1411" : "#F0F4F2"); // --bg in style.css
        root.setBackgroundColor(bg);
        web.setBackgroundColor(bg);
        int light = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
        View decor = getWindow().getDecorView();
        int flags = decor.getSystemUiVisibility();
        decor.setSystemUiVisibility(isDark() ? flags & ~light : flags | light);
    }

    @Override
    public void onConfigurationChanged(Configuration c) {
        super.onConfigurationChanged(c);
        applyTheme();
        js("window.setDark && setDark(" + isDark() + ")");
    }

    @Override
    protected void onResume() {
        super.onResume();
        js("window.onResume && onResume()");
    }

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        String url = web.getUrl();
        if (url != null && url.contains("#")) out.putString("hash", url.substring(url.indexOf('#') + 1));
    }

    @Override
    protected void onDestroy() {
        root.removeView(web);
        web.destroy();
        super.onDestroy();
    }

    @Override
    public void onBackPressed() {
        web.evaluateJavascript("window.goBack ? goBack() : false", handled -> {
            if (!"true".equals(handled)) moveTaskToBack(true);
        });
    }

    private void js(String code) {
        if (loaded) web.evaluateJavascript(code, null);
    }

    /* ---- text shared from other apps ---- */

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        takeShare(intent);
        if (loaded) deliverShare();
    }

    private void takeShare(Intent i) {
        // Reopening from Recents replays the old intent; that must not add the same place twice
        if (i == null || !Intent.ACTION_SEND.equals(i.getAction())
                || (i.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) return;
        CharSequence text = i.getCharSequenceExtra(Intent.EXTRA_TEXT);
        String subject = i.getStringExtra(Intent.EXTRA_SUBJECT);
        if (text == null) return;
        // Browsers send the page title as the subject and only the link as text
        boolean onlyLink = text.toString().trim().matches("https?://\\S+");
        shared = onlyLink && subject != null ? subject + "\n" + text : text.toString();
    }

    private void deliverShare() {
        String text = shared;
        shared = null;
        if (text != null) js("receiveShare(" + JSONObject.quote(text) + ")");
    }

    /* ---- leaving the app ---- */

    private void openOutside(Uri uri) {
        String scheme = uri.getScheme();
        if (!"https".equals(scheme) && !"http".equals(scheme)) return;
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, uri).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        } catch (ActivityNotFoundException e) {
            js("toast('No app on this phone can open that link')");
        }
    }

    private void pickFile(Intent i, int code) {
        i.addCategory(Intent.CATEGORY_OPENABLE);
        try {
            startActivityForResult(i, code);
        } catch (ActivityNotFoundException e) {
            js("toast('No file app found on this phone')");
        }
    }

    @Override
    protected void onActivityResult(int code, int result, Intent data) {
        super.onActivityResult(code, result, data);
        if (result != RESULT_OK || data == null || data.getData() == null) return;
        try {
            if (code == EXPORT && exportText != null) {
                try (OutputStream out = getContentResolver().openOutputStream(data.getData(), "wt")) {
                    if (out == null) throw new IOException();
                    out.write(exportText.getBytes(StandardCharsets.UTF_8));
                }
                js("toast('Backup saved')");
            } else if (code == EXPORT) {
                throw new IOException(); // the app was closed while the file picker was open
            } else if (code == IMPORT) {
                try (InputStream in = getContentResolver().openInputStream(data.getData())) {
                    if (in == null) throw new IOException();
                    js("receiveBackup(" + JSONObject.quote(readAll(in)) + ")");
                }
            }
        } catch (IOException | SecurityException e) {
            js(code == EXPORT ? "toast('Could not save the backup. Please try again.')" : "toast('Could not read that file')");
        }
    }

    private static String readAll(InputStream in) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buf = new byte[16384];
        for (int n; (n = in.read(buf)) > 0; ) {
            out.write(buf, 0, n);
            if (out.size() > MAX_IMPORT) throw new IOException("too large");
        }
        return new String(out.toByteArray(), StandardCharsets.UTF_8);
    }

    /** Called from app.js as window.Phone. Only the bundled page is ever loaded, so nothing else can reach it. */
    private final class Phone {
        @JavascriptInterface
        public String load() {
            return Store.read(MainActivity.this, Store.TRIPS);
        }

        @JavascriptInterface
        public boolean save(String trips, String reminders) {
            boolean ok = Store.write(MainActivity.this, Store.TRIPS, trips);
            Store.write(MainActivity.this, Store.REMINDERS, reminders);
            Reminders.schedule(MainActivity.this);
            return ok;
        }

        /** Sets an unreadable save aside instead of letting the next save overwrite it. */
        @JavascriptInterface
        public void keepBroken() {
            Store.write(MainActivity.this, "trips-broken.json", load());
        }

        @JavascriptInterface
        public boolean isDark() {
            return MainActivity.this.isDark();
        }

        @JavascriptInterface
        public void askNotifications() {
            runOnUiThread(() -> {
                if (Build.VERSION.SDK_INT >= 33
                        && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                    requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, 0);
                }
            });
        }

        @JavascriptInterface
        public void share(String title, String text) {
            Intent send = new Intent(Intent.ACTION_SEND).setType("text/plain")
                    .putExtra(Intent.EXTRA_SUBJECT, title).putExtra(Intent.EXTRA_TEXT, text);
            runOnUiThread(() -> startActivity(Intent.createChooser(send, null)));
        }

        @JavascriptInterface
        public void exportFile(String name, String text) {
            runOnUiThread(() -> {
                exportText = text;
                pickFile(new Intent(Intent.ACTION_CREATE_DOCUMENT).setType("application/json").putExtra(Intent.EXTRA_TITLE, name), EXPORT);
            });
        }

        @JavascriptInterface
        public void importFile() {
            // Any type: file apps often don't recognise .json
            runOnUiThread(() -> pickFile(new Intent(Intent.ACTION_OPEN_DOCUMENT).setType("*/*"), IMPORT));
        }
    }
}
