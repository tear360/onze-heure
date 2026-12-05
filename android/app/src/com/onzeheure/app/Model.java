package com.onzeheure.app;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/** Catalogue musical renvoyé par /api/library. */
final class Library {

    static final class Track {
        String id = "";
        String title = "";
        String artist = "";
        String artistId = "";
        String album = "";
        String albumId = "";
        String genre = "";
        int year;
        long duration;
        long addedAt;
        boolean hasCover;
        String coverId = "";

        String coverKey() {
            if (!hasCover) return null;
            if (coverId != null && !coverId.isEmpty()) return coverId;
            return id;
        }
    }

    static final class Album {
        String id = "";
        String title = "";
        String artist = "";
        String artistId = "";
        int year;
        long addedAt;
        boolean hasCover;
        String coverId = "";
        final List<String> trackIds = new ArrayList<>();

        String coverKey() {
            if (!hasCover) return null;
            if (coverId != null && !coverId.isEmpty()) return coverId;
            return trackIds.isEmpty() ? null : trackIds.get(0);
        }
    }

    static final class Artist {
        String id = "";
        String name = "";
        boolean hasCover;
        String coverId = "";
        final List<String> albumIds = new ArrayList<>();
        final List<String> trackIds = new ArrayList<>();

        String coverKey() {
            if (!hasCover) return null;
            if (coverId != null && !coverId.isEmpty()) return coverId;
            return trackIds.isEmpty() ? null : trackIds.get(0);
        }
    }

    static final class Genre {
        String name = "";
        int count;
        final List<String> trackIds = new ArrayList<>();
    }

    final List<Track> tracks = new ArrayList<>();
    final List<Album> albums = new ArrayList<>();
    final List<Artist> artists = new ArrayList<>();
    final List<Genre> genres = new ArrayList<>();
    final Map<String, Track> tracksById = new HashMap<>();
    final Map<String, Album> albumsById = new HashMap<>();
    final Map<String, Artist> artistsById = new HashMap<>();
    /** Titres que le compte a ajoutés à sa bibliothèque (vide par défaut). */
    final Set<String> libraryIds = new HashSet<>();

    static Library parse(JSONObject data) {
        Library library = new Library();
        JSONArray tracks = data.optJSONArray("tracks");
        if (tracks != null) {
            for (int i = 0; i < tracks.length(); i++) {
                JSONObject json = tracks.optJSONObject(i);
                if (json == null) continue;
                Track track = new Track();
                track.id = json.optString("id");
                track.title = json.optString("title", "Sans titre");
                track.artist = json.optString("artist", "Artiste inconnu");
                track.artistId = json.optString("artistId");
                track.album = json.optString("album", "Album inconnu");
                track.albumId = json.optString("albumId");
                track.genre = json.optString("genre");
                track.year = json.optInt("year");
                track.duration = json.optLong("duration");
                track.addedAt = json.optLong("addedAt");
                track.hasCover = json.optBoolean("hasCover");
                track.coverId = json.optString("coverTrackId");
                library.tracks.add(track);
                library.tracksById.put(track.id, track);
            }
        }
        JSONArray albums = data.optJSONArray("albums");
        if (albums != null) {
            for (int i = 0; i < albums.length(); i++) {
                JSONObject json = albums.optJSONObject(i);
                if (json == null) continue;
                Album album = new Album();
                album.id = json.optString("id");
                album.title = json.optString("title", "Sans titre");
                album.artist = json.optString("artist", "Artiste inconnu");
                album.artistId = json.optString("artistId");
                album.year = json.optInt("year");
                album.addedAt = json.optLong("addedAt");
                album.hasCover = json.optBoolean("hasCover");
                album.coverId = json.optString("coverTrackId");
                JSONArray ids = json.optJSONArray("trackIds");
                if (ids != null) {
                    for (int j = 0; j < ids.length(); j++) album.trackIds.add(ids.optString(j));
                }
                library.albums.add(album);
                library.albumsById.put(album.id, album);
            }
        }
        JSONArray artists = data.optJSONArray("artists");
        if (artists != null) {
            for (int i = 0; i < artists.length(); i++) {
                JSONObject json = artists.optJSONObject(i);
                if (json == null) continue;
                Artist artist = new Artist();
                artist.id = json.optString("id");
                artist.name = json.optString("name", "Artiste inconnu");
                artist.hasCover = json.optBoolean("hasCover");
                artist.coverId = json.optString("coverTrackId");
                JSONArray albumIds = json.optJSONArray("albumIds");
                if (albumIds != null) {
                    for (int j = 0; j < albumIds.length(); j++) artist.albumIds.add(albumIds.optString(j));
                }
                JSONArray trackIds = json.optJSONArray("trackIds");
                if (trackIds != null) {
                    for (int j = 0; j < trackIds.length(); j++) artist.trackIds.add(trackIds.optString(j));
                }
                library.artists.add(artist);
                library.artistsById.put(artist.id, artist);
            }
        }
        JSONArray genres = data.optJSONArray("genres");
        if (genres != null) {
            for (int i = 0; i < genres.length(); i++) {
                JSONObject json = genres.optJSONObject(i);
                if (json == null) continue;
                Genre genre = new Genre();
                genre.name = json.optString("name");
                genre.count = json.optInt("count");
                JSONArray ids = json.optJSONArray("trackIds");
                if (ids != null) {
                    for (int j = 0; j < ids.length(); j++) genre.trackIds.add(ids.optString(j));
                }
                if (!genre.name.isEmpty()) library.genres.add(genre);
            }
        }
        JSONArray myLibrary = data.optJSONArray("libraryIds");
        if (myLibrary != null) {
            for (int i = 0; i < myLibrary.length(); i++) {
                String id = myLibrary.optString(i);
                if (id != null && !id.isEmpty()) library.libraryIds.add(id);
            }
        }
        return library;
    }

    Track track(String id) {
        return id == null ? null : tracksById.get(id);
    }

    Album album(String id) {
        return id == null ? null : albumsById.get(id);
    }

    Artist artist(String id) {
        return id == null ? null : artistsById.get(id);
    }

    boolean inLibrary(String trackId) {
        return trackId != null && libraryIds.contains(trackId);
    }

    boolean albumInLibrary(Album album) {
        if (album == null) return false;
        for (String id : album.trackIds) {
            if (libraryIds.contains(id)) return true;
        }
        return false;
    }

    boolean artistInLibrary(Artist artist) {
        if (artist == null) return false;
        for (String id : artist.trackIds) {
            if (libraryIds.contains(id)) return true;
        }
        return false;
    }

    List<Track> libraryTracks() {
        List<Track> result = new ArrayList<>();
        for (Track track : tracks) {
            if (libraryIds.contains(track.id)) result.add(track);
        }
        return result;
    }

    List<Album> libraryAlbums() {
        List<Album> result = new ArrayList<>();
        for (Album album : albums) {
            if (albumInLibrary(album)) result.add(album);
        }
        return result;
    }

    List<String> libraryTrackIds() {
        List<String> ids = new ArrayList<>();
        for (Track track : tracks) {
            if (libraryIds.contains(track.id)) ids.add(track.id);
        }
        return ids;
    }

    List<Track> albumTracks(Album album) {
        return tracks(album == null ? null : album.trackIds);
    }

    List<Track> artistTracks(Artist artist) {
        return tracks(artist == null ? null : artist.trackIds);
    }

    List<Track> tracks(List<String> ids) {
        List<Track> result = new ArrayList<>();
        if (ids == null) return result;
        for (String id : ids) {
            Track track = track(id);
            if (track != null) result.add(track);
        }
        return result;
    }

    List<String> allTrackIds() {
        List<String> ids = new ArrayList<>();
        for (Track track : tracks) ids.add(track.id);
        return ids;
    }

    List<Track> sortedTracks(String sort) {
        List<Track> copy = new ArrayList<>(tracks);
        if ("title".equals(sort)) {
            Collections.sort(copy, by(track -> track.title, 0));
        } else if ("artist".equals(sort)) {
            Collections.sort(copy, by(track -> track.artist, 0));
        } else if ("album".equals(sort)) {
            Collections.sort(copy, by(track -> track.album, 0));
        } else if ("duration".equals(sort)) {
            Collections.sort(copy, new Comparator<Track>() {
                @Override
                public int compare(Track a, Track b) {
                    return Long.compare(b.duration, a.duration);
                }
            });
        } else {
            Collections.sort(copy, new Comparator<Track>() {
                @Override
                public int compare(Track a, Track b) {
                    return Long.compare(b.addedAt, a.addedAt);
                }
            });
        }
        return copy;
    }

    List<Album> sortedAlbums(String sort) {
        List<Album> copy = new ArrayList<>(albums);
        if ("title".equals(sort)) {
            Collections.sort(copy, by(album -> album.title, 0));
        } else if ("artist".equals(sort)) {
            Collections.sort(copy, by(album -> album.artist, 0));
        } else {
            Collections.sort(copy, new Comparator<Album>() {
                @Override
                public int compare(Album a, Album b) {
                    return Long.compare(b.addedAt, a.addedAt);
                }
            });
        }
        return copy;
    }

    List<Artist> sortedArtists(String sort) {
        List<Artist> copy = new ArrayList<>(artists);
        if ("albums".equals(sort)) {
            Collections.sort(copy, new Comparator<Artist>() {
                @Override
                public int compare(Artist a, Artist b) {
                    return Integer.compare(b.albumIds.size(), a.albumIds.size());
                }
            });
        } else {
            Collections.sort(copy, by(artist -> artist.name, 0));
        }
        return copy;
    }

    private interface Key<T> {
        String of(T item);
    }

    private static <T> Comparator<T> by(final Key<T> key, final int unused) {
        return new Comparator<T>() {
            @Override
            public int compare(T a, T b) {
                return key.of(a).compareToIgnoreCase(key.of(b));
            }
        };
    }
}
