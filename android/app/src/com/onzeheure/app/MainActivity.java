package com.onzeheure.app;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.util.Log;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.ConsoleMessage;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.ProgressBar;
import android.widget.Toast;

/**
 * Onze Heure — coquille Android autour du lecteur web auto-hébergé.
 * Charge le site public, bascule sur le serveur local du réseau si besoin,
 * et expose une passerelle JavaScript pour les mises à jour GitHub.
 */
public class MainActivity extends Activity {

    private static final String TAG = "OnzeHeure";
    private static final String PRIMARY_URL = "https://music.chorizo.dpdns.org/";
    private static final String FALLBACK_URL = "http://192.168.1.193:3300/";

    private WebView webView;
    private ProgressBar progressBar;
    private UpdateChecker updates;
    private boolean fallbackTried = false;

    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.parseColor("#07050B"));
        root.setFitsSystemWindows(true);

        webView = new WebView(this);
        webView.setBackgroundColor(Color.parseColor("#07050B"));

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);
        settings.setLoadWithOverviewMode(true);
        settings.setUseWideViewPort(false);
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
        settings.setUserAgentString(settings.getUserAgentString() + " OnzeHeureApp/" + BuildInfo.VERSION_NAME);
        CookieManager.getInstance().setAcceptCookie(true);

        root.addView(webView, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        progressBar = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        progressBar.setMax(100);
        progressBar.setProgress(0);
        progressBar.setProgressTintList(android.content.res.ColorStateList.valueOf(Color.parseColor("#B14BFF")));
        FrameLayout.LayoutParams progressParams = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, dp(2));
        root.addView(progressBar, progressParams);

        setContentView(root);

        updates = new UpdateChecker(this);
        webView.addJavascriptInterface(new Bridge(), "OnzeHeureApp");

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return handleUrl(request.getUrl());
            }

            @SuppressWarnings("deprecation")
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, String url) {
                return handleUrl(Uri.parse(url));
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                progressBar.setVisibility(View.GONE);
                updates.pushPending(view);
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request.isForMainFrame()) {
                    handleMainFrameError();
                }
            }

            @SuppressWarnings("deprecation")
            @Override
            public void onReceivedError(WebView view, int errorCode, String description, String failingUrl) {
                handleMainFrameError();
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onProgressChanged(WebView view, int newProgress) {
                progressBar.setVisibility(newProgress >= 100 ? View.GONE : View.VISIBLE);
                progressBar.setProgress(newProgress);
            }

            @Override
            public boolean onConsoleMessage(ConsoleMessage consoleMessage) {
                Log.d(TAG, consoleMessage.message());
                return true;
            }
        });

        if (savedInstanceState != null) {
            webView.restoreState(savedInstanceState);
        } else {
            webView.loadUrl(PRIMARY_URL);
        }

        updates.check(true);
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }

    private boolean isInternalHost(String host) {
        return "music.chorizo.dpdns.org".equals(host)
                || "192.168.1.193".equals(host)
                || "localhost".equals(host);
    }

    private boolean handleUrl(Uri uri) {
        String scheme = uri.getScheme();
        if (scheme == null) return false;

        if (isInternalHost(uri.getHost())) return false;

        if ("http".equals(scheme) || "https".equals(scheme)) {
            try {
                startActivity(new Intent(Intent.ACTION_VIEW, uri));
            } catch (ActivityNotFoundException ignored) {
                Toast.makeText(this, "Aucune application pour ouvrir ce lien", Toast.LENGTH_SHORT).show();
            }
            return true;
        }

        if ("mailto".equals(scheme) || "tel".equals(scheme)) {
            try {
                startActivity(new Intent(Intent.ACTION_VIEW, uri));
            } catch (ActivityNotFoundException ignored) {
                // rien à faire
            }
            return true;
        }

        return false;
    }

    private void handleMainFrameError() {
        if (!fallbackTried) {
            fallbackTried = true;
            Toast.makeText(this, "Site public injoignable — bascule sur le serveur local", Toast.LENGTH_LONG).show();
            webView.loadUrl(FALLBACK_URL);
            return;
        }

        String html = "<!doctype html><html lang='fr'><head><meta charset='utf-8'>"
                + "<meta name='viewport' content='width=device-width,initial-scale=1'>"
                + "<title>Hors ligne</title></head>"
                + "<body style='margin:0;height:100vh;display:flex;flex-direction:column;align-items:center;"
                + "justify-content:center;gap:16px;background:#07050b;color:#f6f2fb;"
                + "font-family:system-ui,sans-serif;text-align:center;padding:32px'>"
                + "<div style='font-size:56px;line-height:1'>11:00</div>"
                + "<h1 style='font-size:20px;margin:0'>Serveur injoignable</h1>"
                + "<p style='color:#a297b6;font-size:14px;max-width:32ch;margin:0'>"
                + "Onze Heure n'arrive pas à joindre le serveur de musique. Vérifie que le tunnel ou le serveur local tourne.</p>"
                + "<button onclick=\"location.href='" + PRIMARY_URL + "'\" style='margin-top:8px;padding:12px 22px;"
                + "border:0;border-radius:999px;background:#b14bff;color:#fff;font-size:15px;font-weight:600'>"
                + "Réessayer</button></body></html>";

        webView.loadDataWithBaseURL(null, html, "text/html", "utf-8", null);
    }

    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
        } else {
            super.onBackPressed();
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (updates != null) updates.check(false);
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        super.onSaveInstanceState(outState);
        if (webView != null) webView.saveState(outState);
    }

    @Override
    protected void onDestroy() {
        if (webView != null) {
            webView.removeJavascriptInterface("OnzeHeureApp");
        }
        super.onDestroy();
    }

    WebView webView() {
        return webView;
    }

    /** Passerelle exposée à la page web sous le nom window.OnzeHeureApp. */
    private class Bridge {

        @JavascriptInterface
        public String getVersionName() {
            return BuildInfo.VERSION_NAME;
        }

        @JavascriptInterface
        public int getVersionCode() {
            return BuildInfo.VERSION_CODE;
        }

        @JavascriptInterface
        public String getPendingUpdate() {
            return updates.pendingJson();
        }

        @JavascriptInterface
        public void installUpdate() {
            updates.installPending();
        }

        @JavascriptInterface
        public void checkUpdate() {
            updates.check(true);
        }

        @JavascriptInterface
        public void reload() {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    webView.reload();
                }
            });
        }

        @JavascriptInterface
        public void toast(final String message) {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    Toast.makeText(MainActivity.this, message, Toast.LENGTH_SHORT).show();
                }
            });
        }
    }
}
