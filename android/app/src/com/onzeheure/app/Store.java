package com.onzeheure.app;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.List;

/** Données locales d'un compte : titres aimés, playlists, écoutes récentes. */
final class Store {

    static final class Playlist {
        String id = "";
        String name = "";
        final List<String> trackIds = new ArrayList<>();
    }

    private static SharedPreferences prefs;
    private static String key = "state.anon";

    private static final List<String> likes = new ArrayList<>();
    private static final List<Playlist> playlists = new ArrayList<>();
    private static final List<String> recent = new ArrayList<>();

    private Store() {
    }

    static void init(Context context, String userId) {
        SharedPreferences store = context.getApplicationContext()
                .getSharedPreferences("onzeheure.data", Context.MODE_PRIVATE);
        String nextKey = "state." + (userId == null || userId.isEmpty() ? "anon" : userId);
        // Même compte : ne pas relire le disque, sinon une modification récente
        // (like, playlist) faite en mémoire serait écrasée par l'ancienne valeur.
        if (prefs != null && nextKey.equals(key)) {
            prefs = store;
            return;
        }
        prefs = store;
        key = nextKey;
        load();
    }

    private static void load() {
        likes.clear();
        playlists.clear();
        recent.clear();
        if (prefs == null) return;
        String raw = prefs.getString(key, null);
        if (raw == null) return;
        try {
            JSONObject json = new JSONObject(raw);
            JSONArray likeArray = json.optJSONArray("likes");
            if (likeArray != null) {
                for (int i = 0; i < likeArray.length(); i++) likes.add(likeArray.optString(i));
            }
            JSONArray playlistArray = json.optJSONArray("playlists");
            if (playlistArray != null) {
                for (int i = 0; i < playlistArray.length(); i++) {
                    JSONObject item = playlistArray.optJSONObject(i);
                    if (item == null) continue;
                    Playlist playlist = new Playlist();
                    playlist.id = item.optString("id");
                    playlist.name = item.optString("name");
                    JSONArray ids = item.optJSONArray("trackIds");
                    if (ids != null) {
                        for (int j = 0; j < ids.length(); j++) playlist.trackIds.add(ids.optString(j));
                    }
                    playlists.add(playlist);
                }
            }
            JSONArray recentArray = json.optJSONArray("recent");
            if (recentArray != null) {
                for (int i = 0; i < recentArray.length(); i++) recent.add(recentArray.optString(i));
            }
        } catch (JSONException ignored) {
            // état corrompu : on repart de zéro
        }
    }

    private static void persist() {
        if (prefs == null) return;
        JSONObject json = new JSONObject();
        try {
            JSONArray likeArray = new JSONArray();
            for (String id : likes) likeArray.put(id);
            json.put("likes", likeArray);

            JSONArray playlistArray = new JSONArray();
            for (Playlist playlist : playlists) {
                JSONObject item = new JSONObject();
                item.put("id", playlist.id);
                item.put("name", playlist.name);
                JSONArray ids = new JSONArray();
                for (String id : playlist.trackIds) ids.put(id);
                item.put("trackIds", ids);
                playlistArray.put(item);
            }
            json.put("playlists", playlistArray);

            JSONArray recentArray = new JSONArray();
            for (String id : recent) recentArray.put(id);
            json.put("recent", recentArray);
        } catch (JSONException ignored) {
            return;
        }
        prefs.edit().putString(key, json.toString()).apply();
    }

    /* ---------------------------------------------------------------- likes -- */

    static boolean isLiked(String trackId) {
        return likes.contains(trackId);
    }

    static boolean toggleLike(String trackId) {
        if (trackId == null || trackId.isEmpty()) return false;
        boolean added;
        if (likes.remove(trackId)) {
            added = false;
        } else {
            likes.add(0, trackId);
            added = true;
        }
        persist();
        return added;
    }

    static int likeCount() {
        return likes.size();
    }

    static List<String> likedIds() {
        return new ArrayList<>(likes);
    }

    /* ------------------------------------------------------------ playlists -- */

    static List<Playlist> playlists() {
        return new ArrayList<>(playlists);
    }

    static Playlist playlist(String id) {
        for (Playlist playlist : playlists) {
            if (playlist.id.equals(id)) return playlist;
        }
        return null;
    }

    static Playlist createPlaylist(String name) {
        Playlist playlist = new Playlist();
        playlist.id = "pl-" + Long.toString(System.currentTimeMillis(), 36)
                + Integer.toString((int) (Math.random() * 1296), 36);
        playlist.name = name == null || name.trim().isEmpty() ? "Nouvelle playlist" : name.trim();
        playlists.add(0, playlist);
        persist();
        return playlist;
    }

    static void renamePlaylist(String id, String name) {
        Playlist playlist = playlist(id);
        if (playlist == null || name == null || name.trim().isEmpty()) return;
        playlist.name = name.trim();
        persist();
    }

    static void deletePlaylist(String id) {
        for (int i = 0; i < playlists.size(); i++) {
            if (playlists.get(i).id.equals(id)) {
                playlists.remove(i);
                persist();
                return;
            }
        }
    }

    static boolean addToPlaylist(String playlistId, String trackId) {
        Playlist playlist = playlist(playlistId);
        if (playlist == null) return false;
        if (playlist.trackIds.contains(trackId)) return false;
        playlist.trackIds.add(trackId);
        persist();
        return true;
    }

    static void removeFromPlaylist(String playlistId, String trackId) {
        Playlist playlist = playlist(playlistId);
        if (playlist == null) return;
        playlist.trackIds.remove(trackId);
        persist();
    }

    /* -------------------------------------------------------------- récents -- */

    static void addRecent(String trackId) {
        recent.remove(trackId);
        recent.add(0, trackId);
        while (recent.size() > 30) recent.remove(recent.size() - 1);
        persist();
    }

    static List<String> recentIds() {
        return new ArrayList<>(recent);
    }
}
