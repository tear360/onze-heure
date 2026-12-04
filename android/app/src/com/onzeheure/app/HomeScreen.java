package com.onzeheure.app;

import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

import java.util.ArrayList;
import java.util.Calendar;
import java.util.List;

/** Page d'accueil musicale. */
final class HomeScreen implements MainActivity.Screen {

    private final MainActivity host;

    HomeScreen(MainActivity host) {
        this.host = host;
    }

    @Override
    public String title() {
        return "Accueil";
    }

    private String greeting() {
        int hour = Calendar.getInstance().get(Calendar.HOUR_OF_DAY);
        if (hour >= 5 && hour < 12) return "Bonjour";
        if (hour >= 12 && hour < 18) return "Bon après-midi";
        return "Bonsoir";
    }

    @Override
    public View create() {
        Library library = host.library();
        ScrollView scroll = new ScrollView(host);
        scroll.setFillViewport(true);
        scroll.setClipToPadding(false);

        LinearLayout page = Ui.vertical(host);
        page.setPadding(Ui.dp(host, 16), Ui.dp(host, 14), Ui.dp(host, 16), Ui.dp(host, 28));
        scroll.addView(page);

        page.addView(Ui.label(host, greeting()));
        TextView name = Ui.title(host, shortName());
        name.setPadding(0, Ui.dp(host, 2), 0, 0);
        page.addView(name);
        page.addView(Ui.text(host, Ui.plural(library.tracks.size(), "titre", "titres")
                + " · " + Ui.plural(library.albums.size(), "album", "albums")
                + " dans la bibliothèque", 12.5f, Ui.MUTED, false));
        page.addView(Ui.spacer(host, 18));

        page.addView(mixCard());
        page.addView(Ui.spacer(host, 24));

        List<Library.Track> recent = new ArrayList<Library.Track>();
        for (String id : Store.recentIds()) {
            Library.Track track = library.track(id);
            if (track != null && recent.size() < 5) recent.add(track);
        }
        if (!recent.isEmpty()) {
            page.addView(Ui.sectionHeader(host, "Reprendre l’écoute", null, null));
            page.addView(Ui.spacer(host, 6));
            page.addView(TrackList.build(host, recent, "Reprendre l’écoute", null, null));
            page.addView(Ui.spacer(host, 22));
        }

        List<Library.Album> newest = library.sortedAlbums("recent");
        if (!newest.isEmpty()) {
            page.addView(Ui.sectionHeader(host, "Ajoutés récemment", "Tout voir", new View.OnClickListener() {
                @Override
                public void onClick(View v) {
                    host.openLibraryAlbums();
                }
            }));
            page.addView(Ui.spacer(host, 10));
            LinearLayout grid = Ui.vertical(host);
            Cards.albumGrid(host, grid, newest.subList(0, Math.min(6, newest.size())));
            page.addView(grid);
            page.addView(Ui.spacer(host, 14));
        }

        page.addView(likedCard());
        page.addView(Ui.spacer(host, 24));

        List<Store.Playlist> playlists = Store.playlists();
        page.addView(Ui.sectionHeader(host, "Playlists", playlists.isEmpty() ? null : "Tout voir",
                new View.OnClickListener() {
                    @Override
                    public void onClick(View v) {
                        host.selectTab(3);
                    }
                }));
        page.addView(Ui.spacer(host, 6));
        if (playlists.isEmpty()) {
            LinearLayout hint = Ui.vertical(host);
            hint.setPadding(0, Ui.dp(host, 6), 0, Ui.dp(host, 6));
            hint.addView(Ui.text(host, "Aucune playlist pour le moment.", 13, Ui.MUTED, false));
            hint.addView(Ui.spacer(host, 10));
            TextView create = Ui.secondaryButton(host, "Créer une playlist", new View.OnClickListener() {
                @Override
                public void onClick(View v) {
                    host.createPlaylist();
                }
            });
            LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            hint.addView(create, params);
            page.addView(hint);
        } else {
            for (Store.Playlist playlist : playlists.subList(0, Math.min(4, playlists.size()))) {
                page.addView(Cards.playlistRow(host, playlist));
            }
        }

        return scroll;
    }

    private String shortName() {
        String name = Api.userName();
        if (name == null || name.trim().isEmpty()) return "Bienvenue";
        String trimmed = name.trim();
        int space = trimmed.indexOf(' ');
        return space > 0 ? trimmed.substring(0, space) : trimmed;
    }

    private View mixCard() {
        LinearLayout card = Ui.horizontal(host);
        card.setBackground(Ui.shape(Ui.SURFACE, 14, host));
        card.setPadding(Ui.dp(host, 14), Ui.dp(host, 14), Ui.dp(host, 12), Ui.dp(host, 14));

        android.widget.FrameLayout iconBox = new android.widget.FrameLayout(host);
        iconBox.setBackground(Ui.shape(Ui.ACCENT_SOFT, 10, host));
        iconBox.addView(Ui.icon(host, R.drawable.ic_clock, 20, Ui.ACCENT),
                new android.widget.FrameLayout.LayoutParams(Ui.dp(host, 20), Ui.dp(host, 20), Gravity.CENTER));
        LinearLayout.LayoutParams iconParams = new LinearLayout.LayoutParams(Ui.dp(host, 42), Ui.dp(host, 42));
        card.addView(iconBox, iconParams);

        LinearLayout texts = new LinearLayout(host);
        texts.setOrientation(LinearLayout.VERTICAL);
        texts.setPadding(Ui.dp(host, 12), 0, Ui.dp(host, 8), 0);
        texts.addView(Ui.text(host, "Le mix de 11h", 15, Ui.TEXT, true));
        TextView sub = Ui.text(host, "Un tirage aléatoire dans toute la bibliothèque.", 11.5f, Ui.MUTED, false);
        sub.setMaxLines(2);
        texts.addView(sub);
        card.addView(texts, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));

        TextView play = Ui.primaryButton(host, "Lancer", new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                host.player().playMix();
                host.openNowPlaying();
            }
        });
        play.setTextSize(android.util.TypedValue.COMPLEX_UNIT_SP, 12.5f);
        play.setPadding(Ui.dp(host, 14), Ui.dp(host, 9), Ui.dp(host, 14), Ui.dp(host, 9));
        card.addView(play);

        return card;
    }

    private View likedCard() {
        LinearLayout card = Ui.horizontal(host);
        card.setBackground(Ui.ripple(Ui.SURFACE, 14, host));
        card.setPadding(Ui.dp(host, 14), Ui.dp(host, 14), Ui.dp(host, 14), Ui.dp(host, 14));

        android.widget.FrameLayout iconBox = new android.widget.FrameLayout(host);
        iconBox.setBackground(Ui.shape(Ui.RAISED, 10, host));
        iconBox.addView(Ui.icon(host, R.drawable.ic_heart_fill, 18, Ui.ACCENT),
                new android.widget.FrameLayout.LayoutParams(Ui.dp(host, 18), Ui.dp(host, 18), Gravity.CENTER));
        card.addView(iconBox, new LinearLayout.LayoutParams(Ui.dp(host, 42), Ui.dp(host, 42)));

        LinearLayout texts = new LinearLayout(host);
        texts.setOrientation(LinearLayout.VERTICAL);
        texts.setPadding(Ui.dp(host, 12), 0, 0, 0);
        texts.addView(Ui.text(host, "Titres aimés", 15, Ui.TEXT, true));
        texts.addView(Ui.text(host, Ui.plural(Store.likeCount(), "titre", "titres"), 11.5f, Ui.MUTED, false));
        card.addView(texts, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));

        card.addView(Ui.icon(host, R.drawable.ic_chevron, 16, Ui.FAINT));
        card.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                host.openLiked();
            }
        });
        return card;
    }
}
