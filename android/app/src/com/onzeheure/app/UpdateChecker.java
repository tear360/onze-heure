package com.onzeheure.app;

import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.util.Log;
import android.webkit.WebView;
import android.widget.Toast;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/**
 * Vérifie les releases GitHub, propose le téléchargement de l'APK
 * et déclenche l'installation via le provider interne.
 */
class UpdateChecker {

    private static final String TAG = "OnzeHeureUpdate";
    private static final long CHECK_INTERVAL_MS = 6L * 60L * 60L * 1000L;
    private static final String API_URL =
            "https://api.github.com/repos/" + BuildInfo.UPDATE_REPO + "/releases/latest";

    private final MainActivity activity;
    private final Handler main = new Handler(Looper.getMainLooper());

    private volatile String pendingVersionName;
    private volatile String pendingDownloadUrl;
    private volatile long lastCheckAt = 0L;
    private volatile boolean checking = false;

    UpdateChecker(MainActivity activity) {
        this.activity = activity;
    }

    void check(boolean force) {
        if (checking) return;
        if (!force && System.currentTimeMillis() - lastCheckAt < CHECK_INTERVAL_MS) return;
        checking = true;
        lastCheckAt = System.currentTimeMillis();

        new Thread(new Runnable() {
            @Override
            public void run() {
                try {
                    JSONObject release = fetchJson(API_URL);
                    if (release == null) return;

                    String tag = release.optString("tag_name", "").trim();
                    if (tag.isEmpty()) return;

                    String version = tag.startsWith("v") || tag.startsWith("V") ? tag.substring(1) : tag;
                    if (!isNewer(version, BuildInfo.VERSION_NAME)) return;

                    JSONArray assets = release.optJSONArray("assets");
                    String url = null;
                    if (assets != null) {
                        for (int i = 0; i < assets.length(); i++) {
                            JSONObject asset = assets.getJSONObject(i);
                            String name = asset.optString("name", "");
                            if (name.toLowerCase().endsWith(".apk")) {
                                url = asset.optString("browser_download_url", null);
                                break;
                            }
                        }
                    }
                    if (url == null) url = release.optString("html_url", null);
                    if (url == null) return;

                    pendingVersionName = version;
                    pendingDownloadUrl = url;
                    Log.i(TAG, "Mise à jour disponible : " + version);

                    promptInstall();
                } catch (Exception error) {
                    Log.w(TAG, "Vérification impossible : " + error.getMessage());
                } finally {
                    checking = false;
                }
            }
        }, "onze-heure-update").start();
    }

    private JSONObject fetchJson(String endpoint) throws Exception {
        HttpURLConnection connection = (HttpURLConnection) new URL(endpoint).openConnection();
        connection.setConnectTimeout(12000);
        connection.setReadTimeout(12000);
        connection.setRequestProperty("Accept", "application/vnd.github+json");
        connection.setRequestProperty("User-Agent", "OnzeHeureApp/" + BuildInfo.VERSION_NAME);
        try {
            int code = connection.getResponseCode();
            if (code < 200 || code >= 300) {
                Log.w(TAG, "GitHub a répondu " + code);
                return null;
            }
            InputStream input = connection.getInputStream();
            StringBuilder builder = new StringBuilder();
            byte[] buffer = new byte[8192];
            int read;
            while ((read = input.read(buffer)) != -1) {
                builder.append(new String(buffer, 0, read, "UTF-8"));
            }
            input.close();
            return new JSONObject(builder.toString());
        } finally {
            connection.disconnect();
        }
    }

    /** Compare deux versions "1.2.3" composante par composante. */
    private boolean isNewer(String candidate, String installed) {
        int[] a = parseVersion(candidate);
        int[] b = parseVersion(installed);
        int size = Math.max(a.length, b.length);
        for (int i = 0; i < size; i++) {
            int left = i < a.length ? a[i] : 0;
            int right = i < b.length ? b[i] : 0;
            if (left != right) return left > right;
        }
        return false;
    }

    private int[] parseVersion(String value) {
        String[] parts = String.valueOf(value).replaceAll("[^0-9.]", "").split("\\.");
        int[] result = new int[parts.length];
        for (int i = 0; i < parts.length; i++) {
            try {
                result[i] = Integer.parseInt(parts[i]);
            } catch (NumberFormatException ignored) {
                result[i] = 0;
            }
        }
        return result;
    }

    /** Propose la mise à jour dans l'interface native. */
    private void promptInstall() {
        activity.runOnUiThread(new Runnable() {
            @Override
            public void run() {
                if (activity.isFinishing()) return;
                new android.app.AlertDialog.Builder(activity, R.style.DialogTheme)
                        .setTitle("Mise à jour " + pendingVersionName)
                        .setMessage("Une nouvelle version d’Onze Heure est disponible.")
                        .setNegativeButton("Plus tard", null)
                        .setPositiveButton("Installer", new android.content.DialogInterface.OnClickListener() {
                            @Override
                            public void onClick(android.content.DialogInterface dialog, int which) {
                                installPending();
                            }
                        })
                        .show();
            }
        });
    }

    String pendingJson() {
        String version = pendingVersionName;
        String url = pendingDownloadUrl;
        if (version == null || url == null) return null;
        JSONObject json = new JSONObject();
        try {
            json.put("versionName", version);
            json.put("url", url);
        } catch (Exception ignored) {
            return null;
        }
        return json.toString();
    }

    void pushPending(final WebView webView) {
        final String payload = pendingJson();
        if (payload == null || webView == null) return;
        main.post(new Runnable() {
            @Override
            public void run() {
                String script = "window.onzeHeureUpdate && window.onzeHeureUpdate(" + payload + ");";
                if (Build.VERSION.SDK_INT >= 19) {
                    webView.evaluateJavascript(script, null);
                }
            }
        });
    }

    void installPending() {
        final String url = pendingDownloadUrl;
        if (url == null) {
            toast("Aucune mise à jour disponible");
            return;
        }
        if (url.endsWith(".apk") == false) {
            try {
                activity.startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)));
            } catch (Exception ignored) {
                toast("Impossible d'ouvrir la page de téléchargement");
            }
            return;
        }

        if (Build.VERSION.SDK_INT >= 26 && !activity.getPackageManager().canRequestPackageInstalls()) {
            toast("Autorise Onze Heure à installer des applications, puis réessaie");
            try {
                activity.startActivity(new Intent(
                        Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                        Uri.parse("package:" + activity.getPackageName())));
            } catch (Exception ignored) {
                // certains appareils n'exposent pas cet écran
            }
            return;
        }

        toast("Téléchargement de la mise à jour…");
        new Thread(new Runnable() {
            @Override
            public void run() {
                File target = new File(activity.getCacheDir(), ApkProvider.FILE_NAME);
                try {
                    download(url, target);
                    launchInstaller();
                } catch (final Exception error) {
                    Log.e(TAG, "Téléchargement échoué", error);
                    main.post(new Runnable() {
                        @Override
                        public void run() {
                            toast("Échec du téléchargement : " + error.getMessage());
                        }
                    });
                }
            }
        }, "onze-heure-download").start();
    }

    private void download(String url, File target) throws Exception {
        HttpURLConnection connection = (HttpURLConnection) new URL(url).openConnection();
        connection.setInstanceFollowRedirects(true);
        connection.setConnectTimeout(20000);
        connection.setReadTimeout(30000);
        connection.setRequestProperty("User-Agent", "OnzeHeureApp/" + BuildInfo.VERSION_NAME);
        try {
            int code = connection.getResponseCode();
            if (code < 200 || code >= 300) throw new IllegalStateException("HTTP " + code);
            InputStream input = connection.getInputStream();
            FileOutputStream output = new FileOutputStream(target);
            byte[] buffer = new byte[16384];
            int read;
            while ((read = input.read(buffer)) != -1) {
                output.write(buffer, 0, read);
            }
            output.flush();
            output.close();
            input.close();
        } finally {
            connection.disconnect();
        }
        if (target.length() < 100 * 1024) {
            throw new IllegalStateException("APK incomplet");
        }
    }

    private void launchInstaller() {
        main.post(new Runnable() {
            @Override
            public void run() {
                try {
                    Intent intent = new Intent(Intent.ACTION_VIEW);
                    intent.setDataAndType(
                            Uri.parse("content://" + ApkProvider.AUTHORITY + "/" + ApkProvider.FILE_NAME),
                            "application/vnd.android.package-archive");
                    intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    activity.startActivity(intent);
                } catch (Exception error) {
                    toast("Impossible de lancer l'installation");
                }
            }
        });
    }

    private void toast(String message) {
        final String text = message;
        main.post(new Runnable() {
            @Override
            public void run() {
                Toast.makeText(activity, text, Toast.LENGTH_LONG).show();
            }
        });
    }
}
