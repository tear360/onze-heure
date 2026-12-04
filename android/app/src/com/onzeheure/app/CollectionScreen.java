package com.onzeheure.app;

import android.view.View;
import android.widget.LinearLayout;
import android.widget.ScrollView;

import java.util.List;

/** Liste de titres sous un titre libre (mix, genre…). */
final class CollectionScreen implements MainActivity.Screen {

    private final MainActivity host;
    private final String heading;
    private final String kind;
    private final String coverKey;
    private final List<Library.Track> tracks;

    CollectionScreen(MainActivity host, String heading, String kind, String coverKey,
                     List<Library.Track> tracks) {
        this.host = host;
        this.heading = heading;
        this.kind = kind;
        this.coverKey = coverKey;
        this.tracks = tracks;
    }

    @Override
    public String title() {
        return heading;
    }

    @Override
    public View create() {
        ScrollView scroll = new ScrollView(host);
        scroll.setClipToPadding(false);
        LinearLayout page = Ui.vertical(host);
        page.setPadding(Ui.dp(host, 16), Ui.dp(host, 8), Ui.dp(host, 16), Ui.dp(host, 28));
        scroll.addView(page);

        View art = Ui.art(host, coverKey, heading, 128, 14);
        page.addView(Detail.header(host, art, kind, heading,
                Ui.plural(tracks.size(), "titre", "titres"),
                Detail.playButton(host, tracks, heading),
                Detail.shuffleButton(host, tracks, heading)));

        page.addView(TrackList.build(host, tracks, heading, null, null));
        return scroll;
    }
}
