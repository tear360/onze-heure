package com.onzeheure.app;

import android.view.View;
import android.view.ViewGroup;
import android.widget.LinearLayout;
import android.widget.ScrollView;

import java.util.List;

/** Onglet Playlists. */
final class PlaylistsScreen implements MainActivity.Screen {

    private final MainActivity host;

    PlaylistsScreen(MainActivity host) {
        this.host = host;
    }

    @Override
    public String title() {
        return "Playlists";
    }

    @Override
    public View create() {
        LinearLayout page = Ui.vertical(host);
        page.setPadding(Ui.dp(host, 16), Ui.dp(host, 14), Ui.dp(host, 16), 0);

        page.addView(Ui.title(host, "Playlists"));
        page.addView(Ui.spacer(host, 4));
        page.addView(Ui.text(host, "Tes sélections, enregistrées sur cet appareil.", 12.5f, Ui.MUTED, false));
        page.addView(Ui.spacer(host, 14));

        android.widget.TextView create = Ui.primaryButton(host, "Nouvelle playlist", new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                host.createPlaylist();
            }
        });
        LinearLayout.LayoutParams createParams = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        page.addView(create, createParams);

        ScrollView scroll = new ScrollView(host);
        scroll.setClipToPadding(false);
        LinearLayout list = Ui.vertical(host);
        list.setPadding(0, Ui.dp(host, 14), 0, Ui.dp(host, 28));
        scroll.addView(list);
        page.addView(scroll, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));

        List<Store.Playlist> playlists = Store.playlists();
        if (playlists.isEmpty()) {
            list.addView(Ui.empty(host, R.drawable.ic_queue, "Aucune playlist",
                    "Crée une playlist puis ajoute des titres depuis leur menu « … »."));
            return page;
        }
        for (Store.Playlist playlist : playlists) {
            list.addView(Cards.playlistRow(host, playlist));
        }
        return page;
    }
}
