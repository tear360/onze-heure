package com.onzeheure.app;

import android.view.View;
import android.widget.LinearLayout;
import android.widget.ScrollView;

import java.util.ArrayList;
import java.util.List;

/** Page d'un artiste. */
final class ArtistScreen implements MainActivity.Screen {

    private final MainActivity host;
    private final String artistId;

    ArtistScreen(MainActivity host, String artistId) {
        this.host = host;
        this.artistId = artistId;
    }

    @Override
    public String title() {
        Library.Artist artist = host.library().artist(artistId);
        return artist == null ? "Artiste" : artist.name;
    }

    @Override
    public View create() {
        Library.Artist artist = host.library().artist(artistId);
        if (artist == null) {
            return Ui.empty(host, R.drawable.ic_artist, "Artiste introuvable",
                    "Il n’existe plus dans la bibliothèque.");
        }
        List<Library.Track> tracks = host.library().artistTracks(artist);
        List<Library.Album> albums = new ArrayList<Library.Album>();
        for (String id : artist.albumIds) {
            Library.Album album = host.library().album(id);
            if (album != null) albums.add(album);
        }

        ScrollView scroll = new ScrollView(host);
        scroll.setClipToPadding(false);
        LinearLayout page = Ui.vertical(host);
        page.setPadding(Ui.dp(host, 16), Ui.dp(host, 8), Ui.dp(host, 16), Ui.dp(host, 28));
        scroll.addView(page);

        View art = Ui.artFor(host, artist, 128, 64);
        page.addView(Detail.header(host, art, "Artiste", artist.name,
                Detail.meta(Ui.plural(albums.size(), "album", "albums"),
                        Ui.plural(tracks.size(), "titre", "titres")),
                Detail.playButton(host, tracks, artist.name),
                Detail.shuffleButton(host, tracks, artist.name),
                libraryButton(host, artist)));

        if (!tracks.isEmpty()) {
            page.addView(Ui.sectionHeader(host, "Titres", null, null));
            page.addView(Ui.spacer(host, 4));
            page.addView(TrackList.build(host, tracks, artist.name, null, null));
        }

        if (!albums.isEmpty()) {
            page.addView(Ui.spacer(host, 16));
            page.addView(Ui.sectionHeader(host, "Albums", null, null));
            page.addView(Ui.spacer(host, 10));
            LinearLayout grid = Ui.vertical(host);
            Cards.albumGrid(host, grid, albums);
            page.addView(grid);
        }
        return scroll;
    }

    private View libraryButton(final MainActivity host, final Library.Artist artist) {
        boolean inside = host.library().artistInLibrary(artist);
        return Ui.secondaryButton(host, inside ? "Retirer de ma bibliothèque" : "Ajouter à ma bibliothèque",
                new View.OnClickListener() {
                    @Override
                    public void onClick(View v) {
                        Detail.toggleLibrary(host, "artistId", artist.id, !host.library().artistInLibrary(artist));
                    }
                });
    }
}
