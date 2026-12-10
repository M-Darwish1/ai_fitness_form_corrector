package com.aiformcorrector.android;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.app.DownloadManager;
import android.content.ActivityNotFoundException;
import android.content.ComponentName;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.content.res.ColorStateList;
import android.net.Uri;
import android.os.Bundle;
import android.os.Environment;
import android.view.View;
import android.view.Gravity;
import android.view.WindowInsets;
import android.webkit.CookieManager;
import android.webkit.PermissionRequest;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.URLUtil;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;

import java.util.ArrayList;
import java.util.List;

public final class MainActivity extends Activity {
    private static final String HOST = "ai-form-corrector-eui.azurewebsites.net";
    private static final int MEDIA_PERMISSIONS = 21;
    private static final int PICK_FILE = 22;
    private WebView web;
    private LinearLayout root;
    private LinearLayout navigation;
    private final TextView[] tabs = new TextView[4];
    private static final String[] PRIMARY = {"/dashboard", "/coach", "/chat"};
    private static final String[] SECONDARY = {"/programs", "/library", "/learn", "/model",
            "/devices", "/calendar", "/settings"};
    private TextView error;
    private Button retry;
    private Uri target;
    private PermissionRequest pendingMedia;
    private ValueCallback<Uri[]> pendingFiles;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        target = launchUrl();
        root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(Color.rgb(11, 16, 32));
        root.setOnApplyWindowInsetsListener((view, insets) -> {
            if (android.os.Build.VERSION.SDK_INT >= 30) {
                android.graphics.Insets bars = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
                view.setPadding(bars.left, bars.top, bars.right, Math.max(bars.bottom, insets.getInsets(WindowInsets.Type.ime()).bottom));
                navigation.setVisibility(insets.isVisible(WindowInsets.Type.ime()) ? View.GONE : View.VISIBLE);
            }
            return insets;
        });
        error = new TextView(this);
        error.setTextColor(Color.WHITE);
        error.setPadding(24, 24, 24, 24);
        error.setVisibility(View.GONE);
        root.addView(error);
        retry = new Button(this);
        retry.setText(R.string.retry);
        retry.setVisibility(View.GONE);
        retry.setOnClickListener(v -> {
            if (web == null) createWebView();
            else web.loadUrl(target.toString());
        });
        root.addView(retry);
        navigation = createNavigation();
        root.addView(navigation);
        setContentView(root);
        createWebView();
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }

    private LinearLayout createNavigation() {
        LinearLayout bar = new LinearLayout(this);
        bar.setGravity(Gravity.CENTER_VERTICAL);
        bar.setBackgroundColor(Color.rgb(17, 25, 44));
        bar.setPadding(dp(6), dp(4), dp(6), dp(4));
        String[] labels = getResources().getStringArray(R.array.mobile_tabs);
        int[] icons = {R.drawable.nav_home, R.drawable.nav_camera, R.drawable.nav_chat, R.drawable.nav_more};
        for (int index = 0; index < tabs.length; index++) {
            int position = index;
            TextView tab = new TextView(this);
            tab.setText(labels[position]);
            tab.setTextSize(12);
            tab.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
            tab.setGravity(Gravity.CENTER);
            tab.setMinHeight(dp(56));
            tab.setCompoundDrawablesWithIntrinsicBounds(0, icons[position], 0, 0);
            tab.setPadding(dp(2), dp(5), dp(2), dp(3));
            tab.setFocusable(true);
            tab.setOnClickListener(view -> {
                if (position == PRIMARY.length) showMore();
                else navigate(PRIMARY[position]);
            });
            LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(0, -1, 1);
            params.setMargins(dp(2), 0, dp(2), 0);
            bar.addView(tab, params);
            tabs[position] = tab;
        }
        bar.setLayoutParams(new LinearLayout.LayoutParams(-1, dp(64)));
        updateNavigation(target);
        return bar;
    }

    private void updateNavigation(Uri url) {
        String path = url.getPath();
        int active = 3;
        for (int index = 0; index < PRIMARY.length; index++) {
            if (PRIMARY[index].equals(path)) active = index;
        }
        for (int index = 0; index < tabs.length; index++) {
            TextView tab = tabs[index];
            boolean selected = index == active;
            int tint = selected ? 0xffa7f3d0 : 0xffcbd5e1;
            GradientDrawable background = new GradientDrawable();
            background.setCornerRadius(dp(14));
            background.setColor(selected ? 0xff193a39 : Color.TRANSPARENT);
            tab.setBackground(background);
            tab.setSelected(selected);
            tab.setTextColor(tint);
            tab.setCompoundDrawableTintList(ColorStateList.valueOf(tint));
        }
    }

    private void navigate(String path) {
        Uri next = currentUrl().buildUpon().path(path).clearQuery().fragment(null).build();
        if (web != null && next.equals(currentUrl()) && error.getVisibility() != View.VISIBLE) return;
        target = next;
        if (web == null) createWebView();
        else web.loadUrl(next.toString());
    }

    private void showMore() {
        new AlertDialog.Builder(this)
                .setTitle(getResources().getStringArray(R.array.mobile_tabs)[3])
                .setItems(R.array.mobile_more, (dialog, position) -> {
                    if (position < SECONDARY.length) navigate(SECONDARY[position]);
                    else openExternally(currentUrl());
                }).show();
    }

    private void applyMobileLayout(WebView view) {
        view.evaluateJavascript("(() => { if (location.host !== '" + HOST + "' || document.getElementById('afc-mobile')) return;"
                + "const style = document.createElement('style'); style.id = 'afc-mobile';"
                + "style.textContent = '@media (max-width: 767px) {"
                + "header.sticky { position: relative; }"
                + "main textarea { min-height: 48px; font-size: 16px; }"
                + "main textarea + button { min-height: 48px; min-width: 48px; }"
                + "main button.glass-btn { min-height: 44px; min-width: 44px; }"
                + "}'; document.head.append(style); })()", null);
    }

    private static boolean trusted(Uri uri) {
        return uri != null && "https".equalsIgnoreCase(uri.getScheme())
                && HOST.equalsIgnoreCase(uri.getHost()) && uri.getUserInfo() == null
                && (uri.getPort() == -1 || uri.getPort() == 443);
    }

    private Uri launchUrl() {
        Uri uri = getIntent().getData();
        return trusted(uri) ? uri : Uri.parse(getString(R.string.start_url));
    }

    private Uri currentUrl() {
        Uri url = web == null || web.getUrl() == null ? null : Uri.parse(web.getUrl());
        return trusted(url) ? url : target;
    }

    private void openExternally(Uri url) {
        if (!"https".equalsIgnoreCase(url.getScheme())) return;
        Intent view = new Intent(Intent.ACTION_VIEW, url).addCategory(Intent.CATEGORY_BROWSABLE);
        try {
            startActivity(new Intent(view).setPackage("com.android.chrome"));
        } catch (ActivityNotFoundException ignored) {
            try {
                Intent chooser = Intent.createChooser(view, getString(R.string.open_browser));
                chooser.putExtra(Intent.EXTRA_EXCLUDE_COMPONENTS, new ComponentName[]{getComponentName()});
                startActivity(chooser);
            } catch (ActivityNotFoundException unavailable) {
                Toast.makeText(this, R.string.browser_unavailable, Toast.LENGTH_LONG).show();
            }
        }
    }

    private void showError(int message) {
        error.setText(message);
        error.setVisibility(View.VISIBLE);
        retry.setVisibility(View.VISIBLE);
    }

    private void createWebView() {
        try {
            web = new WebView(this);
        } catch (RuntimeException unavailable) {
            showError(R.string.webview_unavailable);
            return;
        }
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri url = request.getUrl();
                if (trusted(url)) return false;
                if (request.isForMainFrame()) openExternally(url);
                return true;
            }
            @Override public void onPageStarted(WebView view, String url, android.graphics.Bitmap icon) {
                Uri next = Uri.parse(url);
                if (trusted(next)) {
                    target = next;
                    updateNavigation(next);
                }
                error.setVisibility(View.GONE);
                retry.setVisibility(View.GONE);
            }
            @Override public void doUpdateVisitedHistory(WebView view, String url, boolean reload) {
                Uri next = Uri.parse(url);
                if (trusted(next)) {
                    target = next;
                    updateNavigation(next);
                }
            }
            @Override public void onPageFinished(WebView view, String url) {
                if (trusted(Uri.parse(url))) applyMobileLayout(view);
            }
            @Override public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError issue) {
                if (request.isForMainFrame()) showError(R.string.load_failed);
            }
            @Override public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse response) {
                if (request.isForMainFrame()) showError(R.string.load_failed);
            }
            @Override public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                root.removeView(view);
                view.destroy();
                web = null;
                showError(R.string.load_failed);
                return true;
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public void onPermissionRequest(PermissionRequest request) {
                runOnUiThread(() -> requestMedia(request));
            }
            @Override public void onPermissionRequestCanceled(PermissionRequest request) {
                if (pendingMedia == request) pendingMedia = null;
            }
            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (!trusted(currentUrl())) return false;
                if (pendingFiles != null) pendingFiles.onReceiveValue(null);
                pendingFiles = callback;
                try {
                    startActivityForResult(params.createIntent(), PICK_FILE);
                } catch (ActivityNotFoundException unavailable) {
                    pendingFiles = null;
                    callback.onReceiveValue(null);
                }
                return true;
            }
        });
        web.setDownloadListener((url, userAgent, disposition, mimeType, length) -> {
            Uri uri = Uri.parse(url);
            if (!trusted(uri)) return;
            DownloadManager.Request request = new DownloadManager.Request(uri);
            String cookies = CookieManager.getInstance().getCookie(url);
            if (cookies != null) request.addRequestHeader("Cookie", cookies);
            if (userAgent != null) request.addRequestHeader("User-Agent", userAgent);
            request.setMimeType(mimeType);
            request.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
            if (android.os.Build.VERSION.SDK_INT >= 29) {
                request.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS,
                        URLUtil.guessFileName(url, disposition, mimeType));
            }
            DownloadManager manager = (DownloadManager) getSystemService(DOWNLOAD_SERVICE);
            try { manager.enqueue(request); } catch (RuntimeException unavailable) { openExternally(uri); }
        });
        root.addView(web, root.indexOfChild(navigation), new LinearLayout.LayoutParams(-1, 0, 1));
        web.loadUrl(target.toString());
    }

    private static String androidPermission(String resource) {
        if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(resource)) return Manifest.permission.CAMERA;
        if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(resource)) return Manifest.permission.RECORD_AUDIO;
        return null;
    }

    private void requestMedia(PermissionRequest request) {
        if (!trusted(request.getOrigin()) || pendingMedia != null) {
            request.deny();
            return;
        }
        List<String> missing = new ArrayList<>();
        for (String resource : request.getResources()) {
            String permission = androidPermission(resource);
            if (permission != null && checkSelfPermission(permission) != PackageManager.PERMISSION_GRANTED
                    && !missing.contains(permission)) missing.add(permission);
        }
        if (missing.isEmpty()) grantMedia(request);
        else {
            pendingMedia = request;
            requestPermissions(missing.toArray(new String[0]), MEDIA_PERMISSIONS);
        }
    }

    private void grantMedia(PermissionRequest request) {
        List<String> allowed = new ArrayList<>();
        for (String resource : request.getResources()) {
            String permission = androidPermission(resource);
            if (permission != null && checkSelfPermission(permission) == PackageManager.PERMISSION_GRANTED) {
                allowed.add(resource);
            }
        }
        if (allowed.isEmpty()) request.deny();
        else request.grant(allowed.toArray(new String[0]));
    }

    @Override public void onRequestPermissionsResult(int code, String[] permissions, int[] grants) {
        super.onRequestPermissionsResult(code, permissions, grants);
        if (code == MEDIA_PERMISSIONS && pendingMedia != null) {
            PermissionRequest request = pendingMedia;
            pendingMedia = null;
            if (trusted(request.getOrigin())) grantMedia(request);
            else request.deny();
        }
    }

    @Override protected void onActivityResult(int code, int result, Intent data) {
        super.onActivityResult(code, result, data);
        if (code == PICK_FILE && pendingFiles != null) {
            ValueCallback<Uri[]> callback = pendingFiles;
            pendingFiles = null;
            callback.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(result, data));
        }
    }

    @Override public void onBackPressed() {
        if (web != null && web.canGoBack()) web.goBack();
        else super.onBackPressed();
    }

    @Override protected void onDestroy() {
        if (pendingMedia != null) {
            pendingMedia.deny();
            pendingMedia = null;
        }
        if (pendingFiles != null) {
            pendingFiles.onReceiveValue(null);
            pendingFiles = null;
        }
        if (web != null) {
            root.removeView(web);
            web.destroy();
        }
        super.onDestroy();
    }
}
