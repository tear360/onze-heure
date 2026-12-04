package com.onzeheure.app;

import android.view.View;
import android.widget.LinearLayout;
import android.widget.ScrollView;

import java.util.ArrayList;
import java.util.List;

/** Titres aimés du compte. */
final class LikedScreen implements MainActivity.Screen {

    private final MainActivity host;

    LikedScreen(MainActivity host) {
        this.host = host;
    }

    @Override
    public String title() {
        return "Titres aimés";
    }

    @Override
    public View create() {
        List<Library.Track> tracks = new ArrayList<Library.Track>();
        for (String id : Store.likedIds()) {
            Library.Track track = host.library().track(id);
            if (track != null) tracks.add(track);
        }

        ScrollView scroll = new ScrollView(host);
        scroll.setClipToPadding(false);
        LinearLayout page = Ui.vertical(host);
        page.setPadding(Ui.dp(host, 16), Ui.dp(host, 8), Ui.dp(host, 16), Ui.dp(host, 28));
        scroll.addView(page);

        View art = Ui.art(host, null, "♥", 128, 14);
        page.addView(Detail.header(host, art, "Collection", "Titres aimés",
                Ui.plural(tracks.size(), "titre", "titres"),
                Detail.playButton(host, tracks, "Titres aimés"),
                Detail.shuffleButton(host, tracks, "Titres aimés")));

        page.addView(TrackList.build(host, tracks, "Titres aimés", null, new TrackList.OnChange() {
            @Override
            public void changed() {
                host.refresh();
            }
        }));
        return scroll;
    }
}
