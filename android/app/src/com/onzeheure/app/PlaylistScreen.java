package com.onzeheure.app;

import android.view.View;
import android.widget.LinearLayout;
import android.widget.ScrollView;

import java.util.ArrayList;
import java.util.List;

/** Page d'une playlist locale. */
final class PlaylistScreen implements MainActivity.Screen {

    private final MainActivity host;
    private final String playlistId;

    PlaylistScreen(MainActivity host, String playlistId) {
        this.host = host;
        this.playlistId = playlistId;
    }

    @Override
    public String title() {
        Store.Playlist playlist = Store.playlist(playlistId);
        return playlist == null ? "Playlist" : playlist.name;
    }

    @Override
    public View create() {
        final Store.Playlist playlist = Store.playlist(playlistId);
        if (playlist == null) {
            return Ui.empty(host, R.drawable.ic_queue, "Playlist introuvable",
                    "Elle a peut-être été supprimée.");
        }
        List<Library.Track> tracks = new ArrayList<Library.Track>();
        for (String id : playlist.trackIds) {
            Library.Track track = host.library().track(id);
            if (track != null) tracks.add(track);
        }

        ScrollView scroll = new ScrollView(host);
        scroll.setClipToPadding(false);
        LinearLayout page = Ui.vertical(host);
        page.setPadding(Ui.dp(host, 16), Ui.dp(host, 8), Ui.dp(host, 16), Ui.dp(host, 28));
        scroll.addView(page);

        View art = Ui.art(host, Cards.playlistCoverKey(host, playlist), playlist.name, 148, 14);
        View rename = Ui.secondaryButton(host, "Renommer", new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                Dialogs.prompt(host, "Renommer la playlist", "Nom", playlist.name, false,
                        new Dialogs.OnText() {
                            @Override
                            public void onText(String value) {
                                Store.renamePlaylist(playlist.id, value);
                                host.refresh();
                                Ui.toast(host, "Playlist renommée");
                            }
                        });
            }
        });
        View delete = Ui.ghostButton(host, "Supprimer", new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                Dialogs.confirm(host, "Supprimer « " + playlist.name + " » ?",
                        "La playlist sera retirée de cet appareil. Les fichiers musicaux ne sont pas touchés.",
                        "Supprimer", true, new Runnable() {
                            @Override
                            public void run() {
                                Store.deletePlaylist(playlist.id);
                                host.back();
                                Ui.toast(host, "Playlist supprimée");
                            }
                        });
            }
        });

        page.addView(Detail.header(host, art, "Playlist", playlist.name,
                Detail.meta(Ui.plural(tracks.size(), "titre", "titres"),
                        durationLabel(tracks)),
                Detail.playButton(host, tracks, playlist.name), rename, delete));

        page.addView(TrackList.build(host, tracks, playlist.name, playlist.id, new TrackList.OnChange() {
            @Override
            public void changed() {
                host.refresh();
            }
        }));
        return scroll;
    }

    private String durationLabel(List<Library.Track> tracks) {
        long total = 0;
        for (Library.Track track : tracks) total += track.duration;
        if (total <= 0) return "";
        long minutes = Math.round(total / 60.0);
        return minutes < 60 ? minutes + " min" : (minutes / 60) + " h " + (minutes % 60) + " min";
    }
}
