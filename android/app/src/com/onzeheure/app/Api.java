package com.onzeheure.app;

import android.content.Context;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.os.Handler;
import android.os.Looper;
import android.util.LruCache;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Client HTTP de l'application : session par cookie, bascule automatique sur le
 * serveur du réseau local, bibliothèque et pochettes.
 */
final class Api {

    static final String PRIMARY = "https://music.chorizo.dpdns.org";
    static final String FALLBACK = "http://192.168.1.193:3300";

    private static final String PREFS = "onzeheure.session";
    private static final int TIMEOUT_CONNECT = 12000;
    private static final int TIMEOUT_READ = 20000;
    private static final int UPLOAD_TIMEOUT = 5 * 60 * 1000;

    private static Context context;
    private static String base = PRIMARY;
    private static String cookie;
    private static String userName;
    private static String userId;
    private static String avatarVersion;

    private static final LruCache<String, Bitmap> covers = new LruCache<String, Bitmap>(24 * 1024 * 1024) {
        @Override
        protected int sizeOf(String key, Bitmap value) {
            return value.getByteCount();
        }
    };
    private static final ExecutorService pool = Executors.newFixedThreadPool(3);
    private static final Handler main = new Handler(Looper.getMainLooper());

    interface CoverCallback {
        void onCover(Bitmap bitmap);
    }

    static final class Failure extends Exception {
        final int status;
        final String code;

        Failure(int status, String message, String code) {
            super(message);
            this.status = status;
            this.code = code;
        }

        boolean isAuth() {
            return status == 401;
        }
    }

    private Api() {
    }

    static void init(Context ctx) {
        if (context == null) context = ctx.getApplicationContext();
        SharedPreferences prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        cookie = prefs.getString("cookie", null);
        base = prefs.getString("base", PRIMARY);
        userName = prefs.getString("user", null);
        userId = prefs.getString("userId", null);
        avatarVersion = prefs.getString("avatar", null);
        // Thème du compte gardé sur l'appareil : appliqué avant de construire l'interface.
        Theme.init(context);
        Theme.applyLocal();
    }

    static String base() {
        return base;
    }

    static String userName() {
        return userName;
    }

    static String userId() {
        return userId;
    }

    static boolean hasSession() {
        return cookie != null && !cookie.isEmpty();
    }

    static String cookieHeader() {
        return cookie;
    }

    private static void rememberBase(String value) {
        if (!value.equals(base)) {
            base = value;
            if (context != null) {
                context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                        .edit().putString("base", value).apply();
            }
        }
    }

    private static void rememberCookie(String value) {
        cookie = value;
        if (context != null) {
            context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                    .edit().putString("cookie", value).apply();
        }
    }

    static void rememberUser(String name, String id) {
        userName = name;
        userId = id;
        if (context != null) {
            context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                    .edit().putString("user", name).putString("userId", id).apply();
        }
    }

    /** Retient la version de la photo de profil (sert à contourner le cache). */
    static void rememberAvatar(String version) {
        avatarVersion = version == null || version.isEmpty() || "null".equals(version) ? null : version;
        if (context != null) {
            android.content.SharedPreferences.Editor editor =
                    context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit();
            if (avatarVersion == null) editor.remove("avatar");
            else editor.putString("avatar", avatarVersion);
            editor.apply();
        }
    }

    /** Applique un compte renvoyé par le serveur (nom, identifiant, photo). */
    static void applyUser(JSONObject user) {
        if (user == null) return;
        rememberUser(user.optString("name", userName), user.optString("id", userId));
        rememberAvatar(user.isNull("avatar") ? null : user.optString("avatar", null));
        String[] theme = Theme.parse(user.optJSONObject("theme"));
        if (theme != null) Theme.remember(theme[0], theme[1]);
    }

    static void clearSession() {
        cookie = null;
        userName = null;
        userId = null;
        avatarVersion = null;
        if (context != null) {
            context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                    .edit().remove("cookie").remove("user").remove("userId").remove("avatar").apply();
        }
    }

    /* ------------------------------------------------------------- requêtes -- */

    static JSONObject request(String method, String path, JSONObject body) throws Failure, IOException {
        String first = base;
        String second = PRIMARY.equals(first) ? FALLBACK : PRIMARY;
        IOException last = null;
        for (String candidate : new String[]{first, second}) {
            try {
                JSONObject result = requestOn(candidate, method, path, body);
                rememberBase(candidate);
                return result;
            } catch (IOException error) {
                last = error;
            }
        }
        throw last == null ? new IOException("Serveur injoignable") : last;
    }

    private static JSONObject requestOn(String origin, String method, String path, JSONObject body)
            throws Failure, IOException {
        HttpURLConnection connection = null;
        try {
            connection = (HttpURLConnection) new URL(origin + path).openConnection();
            connection.setConnectTimeout(TIMEOUT_CONNECT);
            connection.setReadTimeout(TIMEOUT_READ);
            connection.setRequestMethod(method);
            connection.setRequestProperty("Accept", "application/json");
            connection.setRequestProperty("User-Agent", "OnzeHeureApp/" + BuildInfo.VERSION_NAME);
            if (cookie != null && !cookie.isEmpty()) {
                connection.setRequestProperty("Cookie", cookie);
            }
            if (body != null) {
                connection.setDoOutput(true);
                connection.setRequestProperty("Content-Type", "application/json; charset=utf-8");
                byte[] payload = body.toString().getBytes(StandardCharsets.UTF_8);
                connection.setFixedLengthStreamingMode(payload.length);
                OutputStream output = connection.getOutputStream();
                output.write(payload);
                output.flush();
                output.close();
            }

            int status = connection.getResponseCode();
            String setCookie = connection.getHeaderField("Set-Cookie");
            if (setCookie != null) {
                String pair = setCookie.split(";", 2)[0].trim();
                if (pair.startsWith("oh_session=")) {
                    if (pair.equals("oh_session=")) clearSession();
                    else rememberCookie(pair);
                }
            }

            String text = read(status >= 400 ? connection.getErrorStream() : connection.getInputStream());
            JSONObject json = null;
            if (text != null && !text.trim().isEmpty()) {
                try {
                    json = new JSONObject(text);
                } catch (JSONException ignored) {
                    json = null;
                }
            }

            if (status >= 400) {
                String message = json == null ? "Erreur " + status
                        : json.optString("error", "Erreur " + status);
                String code = json == null ? null : json.optString("code", null);
                throw new Failure(status, message, code);
            }
            return json == null ? new JSONObject() : json;
        } finally {
            if (connection != null) connection.disconnect();
        }
    }

    private static String read(InputStream input) throws IOException {
        if (input == null) return null;
        try {
            ByteArrayOutputStream buffer = new ByteArrayOutputStream();
            byte[] chunk = new byte[8192];
            int count;
            while ((count = input.read(chunk)) != -1) buffer.write(chunk, 0, count);
            return new String(buffer.toByteArray(), StandardCharsets.UTF_8);
        } finally {
            input.close();
        }
    }

    private static JSONObject body(Object... pairs) {
        JSONObject json = new JSONObject();
        for (int i = 0; i + 1 < pairs.length; i += 2) {
            try {
                json.put(String.valueOf(pairs[i]), pairs[i + 1]);
            } catch (JSONException ignored) {
                // clé invalide : ne peut pas arriver avec des littéraux
            }
        }
        return json;
    }

    /* --------------------------------------------------------------- compte -- */

    /** @return la réponse brute : soit {totpRequired:true}, soit {user:{…}}. */
    static JSONObject login(String username, String password, String code) throws Failure, IOException {
        JSONObject payload = body("username", username, "password", password);
        if (code != null && !code.isEmpty()) {
            try {
                payload.put("code", code);
            } catch (JSONException ignored) {
                // ignoré
            }
        }
        JSONObject response = request("POST", "/api/auth/login", payload);
        applyUser(response.optJSONObject("user"));
        return response;
    }

    static JSONObject me() throws Failure, IOException {
        return request("GET", "/api/auth/me", null);
    }

    static void logout() {
        try {
            request("POST", "/api/auth/logout", null);
        } catch (Exception ignored) {
            // la session est peut-être déjà fermée côté serveur
        }
        clearSession();
    }

    static JSONObject updateName(String name) throws Failure, IOException {
        JSONObject response = request("POST", "/api/auth/name", body("name", name));
        JSONObject user = response.optJSONObject("user");
        if (user != null) rememberUser(user.optString("name", name), user.optString("id"));
        return user;
    }

    /** Thème personnel ; un fond null rétablit le thème d'origine. */
    static JSONObject setTheme(String accent, String background) throws Failure, IOException {
        JSONObject payload = background == null
                ? body("reset", true)
                : body("accent", accent, "background", background);
        return request("POST", "/api/auth/theme", payload);
    }

    static void changePassword(String current, String next) throws Failure, IOException {
        request("POST", "/api/auth/password", body("current", current, "password", next));
    }

    static JSONObject startTotp(String password) throws Failure, IOException {
        return request("POST", "/api/auth/2fa/start", body("password", password));
    }

    static JSONObject enableTotp(String code) throws Failure, IOException {
        return request("POST", "/api/auth/2fa/enable", body("code", code));
    }

    static JSONObject disableTotp(String password) throws Failure, IOException {
        return request("POST", "/api/auth/2fa/disable", body("password", password));
    }

    /* ---------------------------------------------------------- bibliothèque -- */

    static Library library() throws Failure, IOException {
        return Library.parse(request("GET", "/api/library", null));
    }

    /* ------------------------------------------------------- administration -- */

    static JSONArray adminUsers() throws Failure, IOException {
        JSONObject response = request("GET", "/api/admin/users", null);
        JSONArray users = response.optJSONArray("users");
        return users == null ? new JSONArray() : users;
    }

    static JSONObject adminCreate(String name, String username, String password, String role)
            throws Failure, IOException {
        return request("POST", "/api/admin/users",
                body("name", name, "username", username, "password", password, "role", role));
    }

    static JSONObject adminUpdate(String id, JSONObject patch) throws Failure, IOException {
        return request("PATCH", "/api/admin/users/" + id, patch);
    }

    static void adminPassword(String id, String password) throws Failure, IOException {
        request("POST", "/api/admin/users/" + id + "/password", body("password", password));
    }

    static void adminDelete(String id) throws Failure, IOException {
        request("DELETE", "/api/admin/users/" + id, null);
    }

    /* -------------------------------------------------- gestion musicale -- */

    static JSONArray adminTracks() throws Failure, IOException {
        JSONObject response = request("GET", "/api/admin/tracks", null);
        JSONArray tracks = response.optJSONArray("tracks");
        return tracks == null ? new JSONArray() : tracks;
    }

    static JSONObject adminTrackUpdate(String id, JSONObject patch) throws Failure, IOException {
        return request("PATCH", "/api/admin/tracks/" + encode(id), patch);
    }

    static void adminTrackDelete(String id, boolean deleteFile) throws Failure, IOException {
        request("DELETE", "/api/admin/tracks/" + encode(id) + "?file=" + (deleteFile ? "1" : "0"), null);
    }

    static JSONArray adminAlbums() throws Failure, IOException {
        JSONObject response = request("GET", "/api/admin/albums", null);
        JSONArray albums = response.optJSONArray("albums");
        return albums == null ? new JSONArray() : albums;
    }

    static JSONObject adminAlbumUpdate(String id, JSONObject patch) throws Failure, IOException {
        return request("PATCH", "/api/admin/albums/" + encode(id), patch);
    }

    static void adminAlbumDelete(String id, boolean deleteFiles) throws Failure, IOException {
        request("DELETE", "/api/admin/albums/" + encode(id) + "?files=" + (deleteFiles ? "1" : "0"), null);
    }

    /** Ajoute (ou retire) un titre, un album ou un artiste à la bibliothèque du compte. */
    static void librarySet(String key, String id, boolean add) throws Failure, IOException {
        request("POST", add ? "/api/library/add" : "/api/library/remove", body(key, id));
    }

    /** Envoie un fichier audio brut (corps de la requête) vers la bibliothèque. */
    static JSONObject adminUpload(InputStream input, long size, String filename, String album, String artist)
            throws Failure, IOException {
        StringBuilder path = new StringBuilder("/api/admin/upload?name=").append(encode(filename));
        if (album != null && !album.isEmpty()) path.append("&album=").append(encode(album));
        if (artist != null && !artist.isEmpty()) path.append("&artist=").append(encode(artist));

        String first = base;
        String second = PRIMARY.equals(first) ? FALLBACK : PRIMARY;
        IOException last = null;
        for (String candidate : new String[]{first, second}) {
            boolean[] started = new boolean[]{false};
            try {
                JSONObject result = uploadOn(candidate, path.toString(), input, size, started);
                rememberBase(candidate);
                return result;
            } catch (IOException error) {
                last = error;
                // Flux déjà consommé : inutile de réessayer sur l'autre adresse.
                if (started[0]) break;
            }
        }
        throw last == null ? new IOException("Serveur injoignable") : last;
    }

    private static JSONObject uploadOn(String origin, String path, InputStream input, long size, boolean[] started)
            throws Failure, IOException {
        HttpURLConnection connection = null;
        try {
            connection = (HttpURLConnection) new URL(origin + path).openConnection();
            connection.setConnectTimeout(TIMEOUT_CONNECT);
            connection.setReadTimeout(UPLOAD_TIMEOUT);
            connection.setRequestMethod("POST");
            connection.setDoOutput(true);
            connection.setRequestProperty("Accept", "application/json");
            connection.setRequestProperty("Content-Type", "audio/mpeg");
            connection.setRequestProperty("User-Agent", "OnzeHeureApp/" + BuildInfo.VERSION_NAME);
            if (cookie != null && !cookie.isEmpty()) {
                connection.setRequestProperty("Cookie", cookie);
            }
            if (size > 0) {
                connection.setFixedLengthStreamingMode(size);
            } else {
                connection.setChunkedStreamingMode(64 * 1024);
            }

            OutputStream output = connection.getOutputStream();
            byte[] chunk = new byte[64 * 1024];
            int count;
            while ((count = input.read(chunk)) != -1) {
                started[0] = true;
                output.write(chunk, 0, count);
            }
            output.flush();
            output.close();
            input.close();

            int status = connection.getResponseCode();
            String text = read(status >= 400 ? connection.getErrorStream() : connection.getInputStream());
            JSONObject json = null;
            if (text != null && !text.trim().isEmpty()) {
                try {
                    json = new JSONObject(text);
                } catch (JSONException ignored) {
                    json = null;
                }
            }
            if (status >= 400) {
                String message = json == null ? "Import impossible (" + status + ")"
                        : json.optString("error", "Import impossible (" + status + ")");
                String code = json == null ? null : json.optString("code", null);
                throw new Failure(status, message, code);
            }
            return json == null ? new JSONObject() : json;
        } finally {
            if (connection != null) connection.disconnect();
        }
    }

    private static String encode(String value) {
        try {
            return java.net.URLEncoder.encode(value == null ? "" : value, "UTF-8");
        } catch (java.io.UnsupportedEncodingException error) {
            return value == null ? "" : value;
        }
    }

    /* ---------------------------------------------------------------- avatar -- */

    /** Envoie une image de profil (corps binaire) et retient la nouvelle version. */
    static void uploadAvatar(InputStream input, long size, String type) throws Failure, IOException {
        JSONObject response = uploadBinary("/api/auth/avatar", type == null ? "image/jpeg" : type, input, size);
        applyUser(response.optJSONObject("user"));
    }

    static void deleteAvatar() throws Failure, IOException {
        JSONObject response = request("DELETE", "/api/auth/avatar", null);
        applyUser(response.optJSONObject("user"));
        rememberAvatar(null);
    }

    /** Charge la photo de profil (null si le compte n'en a pas). Callback sur le thread UI. */
    static void avatar(final CoverCallback callback) {
        final String id = userId;
        final String version = avatarVersion;
        if (id == null || version == null) {
            callback.onCover(null);
            return;
        }
        final String key = "avatar:" + id + ":" + version;
        Bitmap cached = covers.get(key);
        if (cached != null) {
            callback.onCover(cached);
            return;
        }
        pool.execute(new Runnable() {
            @Override
            public void run() {
                final Bitmap bitmap = loadAvatar(id, version);
                if (bitmap != null) covers.put(key, bitmap);
                main.post(new Runnable() {
                    @Override
                    public void run() {
                        callback.onCover(bitmap);
                    }
                });
            }
        });
    }

    private static Bitmap loadAvatar(String id, String version) {
        String first = base;
        String second = PRIMARY.equals(first) ? FALLBACK : PRIMARY;
        for (String origin : new String[]{first, second}) {
            HttpURLConnection connection = null;
            try {
                connection = (HttpURLConnection) new URL(origin
                        + "/api/avatar/" + encode(id) + "?v=" + encode(version)).openConnection();
                connection.setConnectTimeout(TIMEOUT_CONNECT);
                connection.setReadTimeout(TIMEOUT_READ);
                connection.setRequestProperty("User-Agent", "OnzeHeureApp/" + BuildInfo.VERSION_NAME);
                if (cookie != null && !cookie.isEmpty()) {
                    connection.setRequestProperty("Cookie", cookie);
                }
                if (connection.getResponseCode() != 200) continue;
                InputStream stream = connection.getInputStream();
                ByteArrayOutputStream buffer = new ByteArrayOutputStream();
                byte[] chunk = new byte[16384];
                int count;
                while ((count = stream.read(chunk)) != -1) buffer.write(chunk, 0, count);
                stream.close();
                byte[] bytes = buffer.toByteArray();
                Bitmap bitmap = BitmapFactory.decodeByteArray(bytes, 0, bytes.length);
                if (bitmap != null) {
                    rememberBase(origin);
                    return bitmap;
                }
            } catch (Exception ignored) {
                // essaie l'autre adresse
            } finally {
                if (connection != null) connection.disconnect();
            }
        }
        return null;
    }

    private static JSONObject uploadBinary(String path, String type, InputStream input, long size)
            throws Failure, IOException {
        HttpURLConnection connection = null;
        try {
            connection = (HttpURLConnection) new URL(base + path).openConnection();
            connection.setConnectTimeout(TIMEOUT_CONNECT);
            connection.setReadTimeout(UPLOAD_TIMEOUT);
            connection.setRequestMethod("POST");
            connection.setDoOutput(true);
            connection.setRequestProperty("Accept", "application/json");
            connection.setRequestProperty("Content-Type", type);
            connection.setRequestProperty("User-Agent", "OnzeHeureApp/" + BuildInfo.VERSION_NAME);
            if (cookie != null && !cookie.isEmpty()) {
                connection.setRequestProperty("Cookie", cookie);
            }
            if (size > 0) {
                connection.setFixedLengthStreamingMode(size);
            } else {
                connection.setChunkedStreamingMode(64 * 1024);
            }

            OutputStream output = connection.getOutputStream();
            byte[] chunk = new byte[65536];
            int count;
            while ((count = input.read(chunk)) != -1) output.write(chunk, 0, count);
            output.flush();
            output.close();
            input.close();

            int status = connection.getResponseCode();
            String text = read(status >= 400 ? connection.getErrorStream() : connection.getInputStream());
            JSONObject json = null;
            if (text != null && !text.trim().isEmpty()) {
                try {
                    json = new JSONObject(text);
                } catch (JSONException ignored) {
                    json = null;
                }
            }
            if (status >= 400) {
                String message = json == null ? "Envoi impossible (" + status + ")"
                        : json.optString("error", "Envoi impossible (" + status + ")");
                String code = json == null ? null : json.optString("code", null);
                throw new Failure(status, message, code);
            }
            return json == null ? new JSONObject() : json;
        } finally {
            if (connection != null) connection.disconnect();
        }
    }

    /* --------------------------------------------------------------- paroles -- */

    static JSONObject lyrics(String trackId, boolean refresh) throws Failure, IOException {
        return request("GET", "/api/lyrics/" + encode(trackId) + (refresh ? "?refresh=1" : ""), null);
    }

    /** Enregistre des paroles saisies à la main (administrateurs). */
    static JSONObject adminSetLyrics(String id, String plain) throws Failure, IOException {
        return request("POST", "/api/admin/tracks/" + encode(id) + "/lyrics", body("plain", plain));
    }

    static void adminClearLyrics(String id) throws Failure, IOException {
        request("DELETE", "/api/admin/tracks/" + encode(id) + "/lyrics", null);
    }

    /* ------------------------------------------------------------- pochettes -- */

    static String streamPath(String trackId) {
        return "/stream/" + trackId;
    }

    static Bitmap cachedCover(String id) {
        return id == null ? null : covers.get(id);
    }

    /** Charge une pochette (mémoire → disque → réseau), callback sur le thread UI. */
    static void cover(final String id, final CoverCallback callback) {
        if (id == null || id.isEmpty()) {
            callback.onCover(null);
            return;
        }
        Bitmap cached = covers.get(id);
        if (cached != null) {
            callback.onCover(cached);
            return;
        }
        pool.execute(new Runnable() {
            @Override
            public void run() {
                final Bitmap bitmap = loadCover(id);
                if (bitmap != null) covers.put(id, bitmap);
                // Même en cas d'échec, l'appelant est prévenu : il peut retenter ou garder les initiales.
                main.post(new Runnable() {
                    @Override
                    public void run() {
                        callback.onCover(bitmap);
                    }
                });
            }
        });
    }

    private static Bitmap loadCover(String id) {
        File file = new File(context.getCacheDir(), "covers/" + id + ".jpg");
        if (file.isFile()) {
            Bitmap disk = BitmapFactory.decodeFile(file.getAbsolutePath());
            if (disk != null) return disk;
        }
        String first = base;
        String second = PRIMARY.equals(first) ? FALLBACK : PRIMARY;
        for (String origin : new String[]{first, second}) {
            Bitmap bitmap = downloadCover(origin, id, file);
            if (bitmap != null) {
                rememberBase(origin);
                return bitmap;
            }
        }
        return null;
    }

    private static Bitmap downloadCover(String origin, String id, File file) {
        HttpURLConnection connection = null;
        try {
            connection = (HttpURLConnection) new URL(origin + "/cover/" + id + ".jpg").openConnection();
            connection.setConnectTimeout(TIMEOUT_CONNECT);
            connection.setReadTimeout(TIMEOUT_READ);
            connection.setRequestProperty("User-Agent", "OnzeHeureApp/" + BuildInfo.VERSION_NAME);
            if (cookie != null && !cookie.isEmpty()) {
                connection.setRequestProperty("Cookie", cookie);
            }
            if (connection.getResponseCode() != 200) return null;
            InputStream input = connection.getInputStream();
            ByteArrayOutputStream buffer = new ByteArrayOutputStream();
            byte[] chunk = new byte[16384];
            int count;
            while ((count = input.read(chunk)) != -1) buffer.write(chunk, 0, count);
            input.close();
            byte[] bytes = buffer.toByteArray();
            Bitmap bitmap = BitmapFactory.decodeByteArray(bytes, 0, bytes.length);
            if (bitmap == null) return null;
            File parent = file.getParentFile();
            if (parent != null) parent.mkdirs();
            FileOutputStream output = new FileOutputStream(file);
            output.write(bytes);
            output.close();
            return bitmap;
        } catch (Exception ignored) {
            return null;
        } finally {
            if (connection != null) connection.disconnect();
        }
    }

    static void refreshBase() {
        if (!PRIMARY.equals(base)) rememberBase(PRIMARY);
    }
}
