package com.onzeheure.app;

import android.text.Editable;
import android.text.TextWatcher;
import android.view.View;
import android.view.ViewGroup;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

import java.util.ArrayList;
import java.util.List;

/** Ma musique : albums, titres et artistes avec filtre et tri. */
final class LibraryScreen implements MainActivity.Screen {

    private static final String[] TAB_LABELS = {"Albums", "Titres", "Artistes"};

    private final MainActivity host;
    private int tab;
    private String sort = "recent";
    private String filter = "";

    private LinearLayout content;
    private TextView sortButton;
    private final TextView[] tabButtons = new TextView[3];

    LibraryScreen(MainActivity host) {
        this.host = host;
    }

    LibraryScreen(MainActivity host, int tab) {
        this.host = host;
        this.tab = tab;
    }

    @Override
    public String title() {
        return "Ma musique";
    }

    @Override
    public View create() {
        LinearLayout page = Ui.vertical(host);
        page.setPadding(Ui.dp(host, 16), Ui.dp(host, 14), Ui.dp(host, 16), 0);

        page.addView(Ui.title(host, "Ma musique"));
        Library library = host.library();
        page.addView(Ui.text(host, Ui.plural(library.tracks.size(), "titre", "titres")
                + " · " + Ui.plural(library.albums.size(), "album", "albums"), 12.5f, Ui.MUTED, false));
        page.addView(Ui.spacer(host, 14));

        LinearLayout tabs = Ui.horizontal(host);
        tabs.setBackground(Ui.shape(Ui.SURFACE, 999, host));
        tabs.setPadding(Ui.dp(host, 3), Ui.dp(host, 3), Ui.dp(host, 3), Ui.dp(host, 3));
        for (int i = 0; i < TAB_LABELS.length; i++) {
            final int index = i;
            TextView button = Ui.text(host, TAB_LABELS[i], 13, Ui.MUTED, true);
            button.setGravity(android.view.Gravity.CENTER);
            button.setPadding(0, Ui.dp(host, 8), 0, Ui.dp(host, 8));
            button.setOnClickListener(new View.OnClickListener() {
                @Override
                public void onClick(View v) {
                    if (tab == index) return;
                    tab = index;
                    sort = defaultSort();
                    updateTabs();
                    updateSortButton();
                    rebuild();
                }
            });
            tabs.addView(button, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
            tabButtons[i] = button;
        }
        page.addView(tabs);
        page.addView(Ui.spacer(host, 12));

        LinearLayout toolbar = Ui.horizontal(host);
        final android.widget.EditText input = Ui.edit(host, "Filtrer la bibliothèque");
        input.setText(filter);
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
                filter = s.toString().trim();
                rebuild();
            }
        });
        toolbar.addView(input, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));

        sortButton = Ui.secondaryButton(host, "", new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                openSortMenu();
            }
        });
        LinearLayout.LayoutParams sortParams = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        sortParams.leftMargin = Ui.dp(host, 8);
        toolbar.addView(sortButton, sortParams);
        page.addView(toolbar);

        ScrollView scroll = new ScrollView(host);
        scroll.setClipToPadding(false);
        content = Ui.vertical(host);
        content.setPadding(0, Ui.dp(host, 12), 0, Ui.dp(host, 28));
        scroll.addView(content);
        page.addView(scroll, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));

        updateTabs();
        updateSortButton();
        rebuild();
        return page;
    }

    private String defaultSort() {
        return tab == 2 ? "name" : "recent";
    }

    private String[][] sortOptions() {
        if (tab == 0) {
            return new String[][]{{"recent", "Ajout récent"}, {"title", "Titre"}, {"artist", "Artiste"}};
        }
        if (tab == 1) {
            return new String[][]{{"recent", "Ajout récent"}, {"title", "Titre"}, {"artist", "Artiste"},
                    {"album", "Album"}, {"duration", "Durée"}};
        }
        return new String[][]{{"name", "Nom"}, {"albums", "Nombre d’albums"}};
    }

    private String sortLabel() {
        for (String[] option : sortOptions()) {
            if (option[0].equals(sort)) return option[1];
        }
        return "Trier";
    }

    private void updateSortButton() {
        if (sortButton != null) sortButton.setText(sortLabel());
    }

    private void openSortMenu() {
        List<Dialogs.Item> items = new ArrayList<Dialogs.Item>();
        for (final String[] option : sortOptions()) {
            items.add(new Dialogs.Item(option[0].equals(sort) ? R.drawable.ic_check : 0, option[1], false,
                    new Runnable() {
                        @Override
                        public void run() {
                            sort = option[0];
                            updateSortButton();
                            rebuild();
                        }
                    }));
        }
        Dialogs.menu(host, "Trier par", items);
    }

    private void updateTabs() {
        for (int i = 0; i < tabButtons.length; i++) {
            TextView button = tabButtons[i];
            if (button == null) continue;
            boolean active = i == tab;
            button.setTextColor(active ? Ui.TEXT : Ui.MUTED);
            button.setBackground(active ? Ui.shape(Ui.RAISED, 999, host) : null);
        }
    }

    private boolean matches(String value) {
        return value == null || value.toLowerCase().contains(filter.toLowerCase());
    }

    private void rebuild() {
        if (content == null) return;
        content.removeAllViews();
        Library library = host.library();

        if (library.libraryIds.isEmpty()) {
            content.addView(Ui.empty(host, R.drawable.ic_library, "Bibliothèque vide",
                    "Ajoute des albums, des titres ou des artistes depuis la recherche pour les retrouver ici."));
            return;
        }

        if (tab == 0) {
            List<Library.Album> albums = new ArrayList<Library.Album>();
            for (Library.Album album : library.sortedAlbums(sort)) {
                if (!library.albumInLibrary(album)) continue;
                if (filter.isEmpty() || matches(album.title) || matches(album.artist)) albums.add(album);
            }
            if (albums.isEmpty()) {
                content.addView(Ui.empty(host, R.drawable.ic_album, "Aucun album",
                        "Aucun album ne correspond à ce filtre."));
                return;
            }
            Cards.albumGrid(host, content, albums);
            return;
        }

        if (tab == 1) {
            List<Library.Track> tracks = new ArrayList<Library.Track>();
            for (Library.Track track : library.sortedTracks(sort)) {
                if (!library.inLibrary(track.id)) continue;
                if (filter.isEmpty() || matches(track.title) || matches(track.artist) || matches(track.album)) {
                    tracks.add(track);
                }
            }
            if (tracks.isEmpty()) {
                content.addView(Ui.empty(host, R.drawable.ic_music, "Aucun titre",
                        "Aucun titre ne correspond à ce filtre."));
                return;
            }
            content.addView(TrackList.build(host, tracks, "Ma musique", null, null));
            return;
        }

        List<Library.Artist> artists = new ArrayList<Library.Artist>();
        for (Library.Artist artist : library.sortedArtists(sort)) {
            if (!library.artistInLibrary(artist)) continue;
            if (filter.isEmpty() || matches(artist.name)) artists.add(artist);
        }
        if (artists.isEmpty()) {
            content.addView(Ui.empty(host, R.drawable.ic_artist, "Aucun artiste",
                    "Aucun artiste ne correspond à ce filtre."));
            return;
        }
        for (Library.Artist artist : artists) {
            content.addView(Cards.artistRow(host, artist));
        }
    }
}
