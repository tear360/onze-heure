package com.onzeheure.app;

import android.view.View;
import android.view.ViewGroup;
import android.widget.LinearLayout;
import android.widget.ScrollView;

import java.util.List;

/** Page d'un album. */
final class AlbumScreen implements MainActivity.Screen {

    private final MainActivity host;
    private final String albumId;

    AlbumScreen(MainActivity host, String albumId) {
        this.host = host;
        this.albumId = albumId;
    }

    @Override
    public String title() {
        Library.Album album = host.library().album(albumId);
        return album == null ? "Album" : album.title;
    }

    @Override
    public View create() {
        Library.Album album = host.library().album(albumId);
        if (album == null) {
            return Ui.empty(host, R.drawable.ic_album, "Album introuvable", "Il n’existe plus dans la bibliothèque.");
        }
        List<Library.Track> tracks = host.library().albumTracks(album);

        ScrollView scroll = new ScrollView(host);
        scroll.setClipToPadding(false);
        LinearLayout page = Ui.vertical(host);
        page.setPadding(Ui.dp(host, 16), Ui.dp(host, 8), Ui.dp(host, 16), Ui.dp(host, 28));
        scroll.addView(page);

        View art = Ui.artFor(host, album, 148, 14);
        page.addView(Detail.header(host, art, "Album", album.title,
                Detail.meta(album.artist, album.year > 0 ? String.valueOf(album.year) : null,
                        Ui.plural(tracks.size(), "titre", "titres")),
                Detail.playButton(host, tracks, album.title),
                Detail.shuffleButton(host, tracks, album.title)));

        page.addView(TrackList.build(host, tracks, album.title, null, null));
        return scroll;
    }

    static View spacer(MainActivity host) {
        return new View(host);
    }

    static LinearLayout.LayoutParams fullWidth() {
        return new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
    }
}
