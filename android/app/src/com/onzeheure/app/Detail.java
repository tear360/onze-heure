package com.onzeheure.app;

import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.LinearLayout;
import android.widget.TextView;

/** En-tête commun aux pages de détail (album, artiste, playlist). */
final class Detail {

    private Detail() {
    }

    static View header(MainActivity host, View art, String kind, String title,
                       String subtitle, View... actions) {
        LinearLayout header = new LinearLayout(host);
        header.setOrientation(LinearLayout.VERTICAL);
        header.setGravity(Gravity.CENTER_HORIZONTAL);
        header.setPadding(0, Ui.dp(host, 6), 0, Ui.dp(host, 14));

        View artView = art;
        LinearLayout.LayoutParams artParams = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        header.addView(artView, artParams);
        header.addView(Ui.spacer(host, 14));

        TextView kindLabel = Ui.label(host, kind);
        kindLabel.setGravity(Gravity.CENTER);
        header.addView(kindLabel);

        TextView heading = Ui.text(host, title, 21, Ui.TEXT, true);
        heading.setGravity(Gravity.CENTER);
        heading.setPadding(0, Ui.dp(host, 4), 0, 0);
        header.addView(heading);

        if (subtitle != null && !subtitle.isEmpty()) {
            TextView sub = Ui.text(host, subtitle, 12, Ui.MUTED, false);
            sub.setGravity(Gravity.CENTER);
            sub.setPadding(Ui.dp(host, 12), Ui.dp(host, 4), Ui.dp(host, 12), 0);
            header.addView(sub);
        }

        if (actions.length > 0) {
            LinearLayout row = Ui.horizontal(host);
            row.setGravity(Gravity.CENTER);
            row.setPadding(0, Ui.dp(host, 14), 0, 0);
            for (int i = 0; i < actions.length; i++) {
                LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(
                        ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
                if (i > 0) params.leftMargin = Ui.dp(host, 8);
                row.addView(actions[i], params);
            }
            header.addView(row);
        }
        return header;
    }

    static String meta(String... parts) {
        StringBuilder builder = new StringBuilder();
        for (String part : parts) {
            if (part == null || part.isEmpty()) continue;
            if (builder.length() > 0) builder.append(" · ");
            builder.append(part);
        }
        return builder.toString();
    }

    static TextView playButton(final MainActivity host, final java.util.List<Library.Track> tracks,
                               final String label) {
        return Ui.primaryButton(host, "Lire", new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                if (tracks.isEmpty()) {
                    Ui.toast(host, "Rien à lire ici");
                    return;
                }
                java.util.List<String> ids = new java.util.ArrayList<String>();
                for (Library.Track track : tracks) ids.add(track.id);
                host.playTracks(ids, 0, label);
                host.openNowPlaying();
            }
        });
    }

    static TextView shuffleButton(final MainActivity host, final java.util.List<Library.Track> tracks,
                                  final String label) {
        return Ui.secondaryButton(host, "Aléatoire", new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                if (tracks.isEmpty()) return;
                java.util.List<String> ids = new java.util.ArrayList<String>();
                for (Library.Track track : tracks) ids.add(track.id);
                java.util.Collections.shuffle(ids);
                host.playTracks(ids, 0, label);
                host.openNowPlaying();
            }
        });
    }

    /** Ajoute ou retire un élément de la bibliothèque du compte, puis la recharge. */
    static void toggleLibrary(final MainActivity host, final String key, final String id, final boolean add) {
        new Thread(new Runnable() {
            @Override
            public void run() {
                try {
                    Api.librarySet(key, id, add);
                    host.runOnUiThread(new Runnable() {
                        @Override
                        public void run() {
                            Ui.toast(host, add ? "Ajouté à ta bibliothèque" : "Retiré de ta bibliothèque");
                            host.reloadLibrary();
                        }
                    });
                } catch (final Exception failure) {
                    host.runOnUiThread(new Runnable() {
                        @Override
                        public void run() {
                            Ui.toast(host, failure.getMessage() == null ? "Action impossible" : failure.getMessage());
                        }
                    });
                }
            }
        }, "library-toggle").start();
    }
}
