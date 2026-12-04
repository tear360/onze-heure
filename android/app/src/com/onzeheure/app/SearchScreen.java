package com.onzeheure.app;

import android.os.Handler;
import android.os.Looper;
import android.text.Editable;
import android.text.TextWatcher;
import android.view.View;
import android.view.ViewGroup;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

import java.util.ArrayList;
import java.util.List;

/** Recherche instantanée par titre, album et artiste. */
final class SearchScreen implements MainActivity.Screen {

    private final MainActivity host;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private String query = "";
    private LinearLayout results;

    SearchScreen(MainActivity host) {
        this.host = host;
    }

    @Override
    public String title() {
        return "Recherche";
    }

    @Override
    public View create() {
        LinearLayout page = Ui.vertical(host);
        page.setPadding(Ui.dp(host, 16), Ui.dp(host, 14), Ui.dp(host, 16), 0);

        page.addView(Ui.title(host, "Recherche"));
        page.addView(Ui.spacer(host, 12));

        final android.widget.EditText input = Ui.edit(host, "Titres, albums, artistes");
        input.setText(query);
        input.setSingleLine(true);
        input.addTextChangedListener(new TextWatcher() {
            @Override
            public void beforeTextChanged(CharSequence s, int start, int count, int after) {
            }

            @Override
            public void onTextChanged(CharSequence s, int start, int before, int count) {
            }

            @Override
            public void afterTextChanged(Editable s) {
                final String value = s.toString().trim();
                handler.removeCallbacksAndMessages(null);
                handler.postDelayed(new Runnable() {
                    @Override
                    public void run() {
                        query = value;
                        rebuild();
                    }
                }, 140);
            }
        });
        page.addView(input);

        ScrollView scroll = new ScrollView(host);
        scroll.setClipToPadding(false);
        results = Ui.vertical(host);
        results.setPadding(0, Ui.dp(host, 14), 0, Ui.dp(host, 28));
        scroll.addView(results);
        page.addView(scroll, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));

        rebuild();
        if (!query.isEmpty()) input.setSelection(query.length());
        return page;
    }

    private void rebuild() {
        if (results == null) return;
        results.removeAllViews();
        Library library = host.library();
        String needle = query.toLowerCase();

        if (needle.isEmpty()) {
            results.addView(Ui.sectionHeader(host, "Parcourir par genre", null, null));
            results.addView(Ui.spacer(host, 10));
            if (library.genres.isEmpty()) {
                results.addView(Ui.text(host,
                        "Les genres apparaîtront ici dès que les fichiers auront des tags.",
                        13, Ui.MUTED, false));
            } else {
                LinearLayout chips = Ui.vertical(host);
                LinearLayout row = null;
                for (int i = 0; i < Math.min(14, library.genres.size()); i++) {
                    final Library.Genre genre = library.genres.get(i);
                    if (i % 2 == 0) {
                        row = Ui.horizontal(host);
                        row.setPadding(0, 0, 0, Ui.dp(host, 8));
                        chips.addView(row, Ui.full());
                    }
                    TextView chip = Ui.secondaryButton(host, genre.name + " · " + genre.count,
                            new View.OnClickListener() {
                                @Override
                                public void onClick(View v) {
                                    openGenre(genre);
                                }
                            });
                    chip.setTextSize(android.util.TypedValue.COMPLEX_UNIT_SP, 12.5f);
                    LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(
                            0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f);
                    params.rightMargin = i % 2 == 0 ? Ui.dp(host, 8) : 0;
                    row.addView(chip, params);
                }
                results.addView(chips);
            }
            return;
        }

        List<Library.Artist> artists = new ArrayList<Library.Artist>();
        for (Library.Artist artist : library.artists) {
            if (artist.name.toLowerCase().contains(needle)) artists.add(artist);
        }
        List<Library.Album> albums = new ArrayList<Library.Album>();
        for (Library.Album album : library.albums) {
            if (album.title.toLowerCase().contains(needle) || album.artist.toLowerCase().contains(needle)) {
                albums.add(album);
            }
        }
        List<Library.Track> tracks = new ArrayList<Library.Track>();
        for (Library.Track track : library.tracks) {
            if (track.title.toLowerCase().contains(needle)
                    || track.artist.toLowerCase().contains(needle)
                    || track.album.toLowerCase().contains(needle)) {
                tracks.add(track);
            }
        }

        if (artists.isEmpty() && albums.isEmpty() && tracks.isEmpty()) {
            results.addView(Ui.empty(host, R.drawable.ic_search, "Aucun résultat",
                    "Rien ne correspond à « " + query + " »."));
            return;
        }

        if (!artists.isEmpty()) {
            results.addView(Ui.sectionHeader(host, "Artistes", null, null));
            results.addView(Ui.spacer(host, 4));
            for (Library.Artist artist : artists) results.addView(Cards.artistRow(host, artist));
            results.addView(Ui.spacer(host, 16));
        }

        if (!albums.isEmpty()) {
            results.addView(Ui.sectionHeader(host, "Albums", null, null));
            results.addView(Ui.spacer(host, 10));
            LinearLayout grid = Ui.vertical(host);
            Cards.albumGrid(host, grid, albums.subList(0, Math.min(6, albums.size())));
            results.addView(grid);
            results.addView(Ui.spacer(host, 12));
        }

        if (!tracks.isEmpty()) {
            results.addView(Ui.sectionHeader(host, "Titres",
                    Ui.plural(tracks.size(), "titre", "titres"), null));
            results.addView(Ui.spacer(host, 4));
            results.addView(TrackList.build(host, tracks.subList(0, Math.min(40, tracks.size())),
                    "Recherche : " + query, null, null));
        }
    }

    private void openGenre(Library.Genre genre) {
        List<Library.Track> tracks = new ArrayList<Library.Track>();
        for (String id : genre.trackIds) {
            Library.Track track = host.library().track(id);
            if (track != null) tracks.add(track);
        }
        host.push(new CollectionScreen(host, genre.name, "Genre", null, tracks));
    }
}
