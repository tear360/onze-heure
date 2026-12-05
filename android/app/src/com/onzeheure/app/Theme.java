package com.onzeheure.app;

import android.content.Context;
import android.content.SharedPreferences;
import android.graphics.Color;

import org.json.JSONObject;

/** Thème personnel : deux couleurs, propres au compte et gardées sur l'appareil. */
final class Theme {

    static final String DEFAULT_ACCENT = "#1ed760";
    static final String DEFAULT_BACKGROUND = "#000000";

    private static SharedPreferences prefs;

    private Theme() {
    }

    static void init(Context context) {
        prefs = context.getApplicationContext()
                .getSharedPreferences("onzeheure.theme", Context.MODE_PRIVATE);
    }

    private static String key() {
        String userId = Api.userId();
        return "theme." + (userId == null || userId.isEmpty() ? "anon" : userId);
    }

    static String accentHex() {
        return normalize(prefs == null ? null : prefs.getString(key() + ".accent", DEFAULT_ACCENT),
                DEFAULT_ACCENT);
    }

    static String backgroundHex() {
        return normalize(prefs == null ? null : prefs.getString(key() + ".background", DEFAULT_BACKGROUND),
                DEFAULT_BACKGROUND);
    }

    /** Enregistre les deux couleurs et les applique tout de suite. */
    static void save(String accent, String background) {
        remember(accent, background);
        applyLocal();
    }

    /** Garde les couleurs sans toucher à l'interface (thème reçu du serveur). */
    static void remember(String accent, String background) {
        if (prefs == null) return;
        prefs.edit()
                .putString(key() + ".accent", normalize(accent, DEFAULT_ACCENT))
                .putString(key() + ".background", normalize(background, DEFAULT_BACKGROUND))
                .apply();
    }

    /** Applique les couleurs enregistrées à l'interface. */
    static void applyLocal() {
        Ui.theme(Color.parseColor(accentHex()), Color.parseColor(backgroundHex()));
    }

    /** Thème venu du serveur ({accent, background}) ; null si absent ou invalide. */
    static String[] parse(JSONObject json) {
        if (json == null) return null;
        String accent = normalize(json.optString("accent", null), null);
        String background = normalize(json.optString("background", null), null);
        if (accent == null || background == null) return null;
        return new String[]{accent, background};
    }

    static String normalize(String value, String fallback) {
        String clean = value == null ? "" : value.trim().toLowerCase();
        return clean.matches("#[0-9a-f]{6}") ? clean : fallback;
    }
}
