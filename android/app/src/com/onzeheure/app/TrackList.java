package com.onzeheure.app;

import android.app.Dialog;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

import org.json.JSONObject;

import java.util.ArrayList;
import java.util.List;

/** Lignes de titres réutilisées par l'accueil, la bibliothèque, la recherche… */
final class TrackList {

    interface OnChange {
        void changed();
    }

    private TrackList() {
    }

    static View build(final MainActivity host, List<Library.Track> tracks, final String label,
                      final String playlistId, final OnChange onChange) {
        LinearLayout list = new LinearLayout(host);
        list.setOrientation(LinearLayout.VERTICAL);

        if (tracks.isEmpty()) {
            list.addView(Ui.empty(host, R.drawable.ic_music, "Aucun titre",
                    "Cette liste est vide pour le moment."));
            return list;
        }

        final List<String> queueIds = new ArrayList<String>();
        for (Library.Track track : tracks) queueIds.add(track.id);

        for (int i = 0; i < tracks.size(); i++) {
            final int index = i;
            final Library.Track track = tracks.get(i);
            list.addView(row(host, track, i, queueIds, label, playlistId, onChange));
            if (i < tracks.size() - 1) {
                View divider = Ui.divider(host);
                LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT, Math.max(1, Ui.dp(host, 0.6f)));
                params.leftMargin = Ui.dp(host, 72);
                divider.setLayoutParams(params);
                list.addView(divider);
            }
        }
        return list;
    }

    private static View row(final MainActivity host, final Library.Track track, int index,
                            final List<String> queueIds, final String label,
                            final String playlistId, final OnChange onChange) {
        LinearLayout row = Ui.horizontal(host);
        row.setBackground(Ui.ripple(0x00000000, 8, host));
        row.setPadding(Ui.dp(host, 6), Ui.dp(host, 8), Ui.dp(host, 4), Ui.dp(host, 8));
        row.setMinimumHeight(Ui.dp(host, 58));

        TextView number = Ui.text(host, String.valueOf(index + 1), 12, Ui.FAINT, false);
        number.setGravity(Gravity.CENTER);
        row.addView(number, new LinearLayout.LayoutParams(Ui.dp(host, 22), ViewGroup.LayoutParams.WRAP_CONTENT));

        View art = Ui.artFor(host, track, 44, 7);
        LinearLayout.LayoutParams artParams = new LinearLayout.LayoutParams(Ui.dp(host, 44), Ui.dp(host, 44));
        artParams.leftMargin = Ui.dp(host, 4);
        row.addView(art, artParams);

        LinearLayout texts = new LinearLayout(host);
        texts.setOrientation(LinearLayout.VERTICAL);
        texts.setPadding(Ui.dp(host, 12), 0, Ui.dp(host, 8), 0);
        TextView title = Ui.text(host, track.title, 14.5f, Ui.TEXT, false);
        title.setSingleLine(true);
        title.setEllipsize(android.text.TextUtils.TruncateAt.END);
        TextView sub = Ui.text(host, track.artist + (track.album.isEmpty() ? "" : " · " + track.album),
                12, Ui.MUTED, false);
        sub.setSingleLine(true);
        sub.setEllipsize(android.text.TextUtils.TruncateAt.END);
        texts.addView(title);
        texts.addView(sub);
        row.addView(texts, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));

        final View like = Ui.iconButton(host, Store.isLiked(track.id) ? R.drawable.ic_heart_fill : R.drawable.ic_heart,
                Store.isLiked(track.id) ? Ui.ACCENT : Ui.FAINT, 19, new View.OnClickListener() {
                    @Override
                    public void onClick(View v) {
                        boolean liked = Store.toggleLike(track.id);
                        ((android.widget.ImageView) ((ViewGroup) v).getChildAt(0))
                                .setImageResource(liked ? R.drawable.ic_heart_fill : R.drawable.ic_heart);
                        ((android.widget.ImageView) ((ViewGroup) v).getChildAt(0))
                                .setImageTintList(android.content.res.ColorStateList.valueOf(
                                        liked ? Ui.ACCENT : Ui.FAINT));
                        Ui.toast(host, liked ? "Ajouté aux titres aimés" : "Retiré des titres aimés");
                        if (onChange != null) onChange.changed();
                    }
                });
        row.addView(like);

        row.addView(Ui.iconButton(host, R.drawable.ic_more, Ui.FAINT, 18, new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                menu(host, track, queueIds, label, playlistId, onChange);
            }
        }));

        row.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                host.playTracks(queueIds, queueIds.indexOf(track.id), label);
            }
        });
        return row;
    }

    private static void menu(final MainActivity host, final Library.Track track,
                             final List<String> queueIds, final String label,
                             final String playlistId, final OnChange onChange) {
        List<Dialogs.Item> items = new ArrayList<Dialogs.Item>();
        if (playlistId != null) {
            items.add(new Dialogs.Item(R.drawable.ic_trash, "Retirer de la playlist", true, new Runnable() {
                @Override
                public void run() {
                    Store.removeFromPlaylist(playlistId, track.id);
                    if (onChange != null) onChange.changed();
                    else host.refresh();
                }
            }));
        }
        items.add(new Dialogs.Item(R.drawable.ic_play, "Lire", false, new Runnable() {
            @Override
            public void run() {
                host.playTracks(queueIds, queueIds.indexOf(track.id), label);
            }
        }));
        items.add(new Dialogs.Item(R.drawable.ic_queue, "Lire ensuite", false, new Runnable() {
            @Override
            public void run() {
                List<String> ids = new ArrayList<String>();
                ids.add(track.id);
                host.player().enqueue(ids, true);
                Ui.toast(host, "Sera lu juste après");
            }
        }));
        items.add(new Dialogs.Item(R.drawable.ic_queue, "Ajouter à la file", false, new Runnable() {
            @Override
            public void run() {
                List<String> ids = new ArrayList<String>();
                ids.add(track.id);
                host.player().enqueue(ids, false);
                Ui.toast(host, "Ajouté à la file");
            }
        }));
        items.add(new Dialogs.Item(Store.isLiked(track.id) ? R.drawable.ic_heart_fill : R.drawable.ic_heart,
                Store.isLiked(track.id) ? "Retirer des titres aimés" : "Aimer ce titre", false, new Runnable() {
            @Override
            public void run() {
                Store.toggleLike(track.id);
                if (onChange != null) onChange.changed();
                else host.refresh();
            }
        }));
        final boolean inLibrary = host.library().inLibrary(track.id);
        items.add(new Dialogs.Item(inLibrary ? R.drawable.ic_check : R.drawable.ic_plus,
                inLibrary ? "Retirer de ma bibliothèque" : "Ajouter à ma bibliothèque", false, new Runnable() {
            @Override
            public void run() {
                Detail.toggleLibrary(host, "trackId", track.id, !host.library().inLibrary(track.id));
            }
        }));
        items.add(new Dialogs.Item(R.drawable.ic_plus, "Ajouter à une playlist", false, new Runnable() {
            @Override
            public void run() {
                addToPlaylist(host, track);
            }
        }));
        items.add(new Dialogs.Item(R.drawable.ic_album, "Voir l’album", false, new Runnable() {
            @Override
            public void run() {
                host.openAlbum(track.albumId);
            }
        }));
        items.add(new Dialogs.Item(R.drawable.ic_artist, "Voir l’artiste", false, new Runnable() {
            @Override
            public void run() {
                host.openArtist(track.artistId);
            }
        }));
        items.add(new Dialogs.Item(R.drawable.ic_lyrics, "Paroles", false, new Runnable() {
            @Override
            public void run() {
                showLyrics(host, track);
            }
        }));
        Dialogs.menu(host, track.title, items);
    }

    /** Affiche les paroles d'un titre, récupérées et mises en cache par le serveur. */
    private static void showLyrics(final MainActivity host, final Library.Track track) {
        LinearLayout card = Dialogs.card(host);
        card.addView(Ui.text(host, "Paroles", 16, Ui.TEXT, true));
        card.addView(Ui.spacer(host, 4));
        card.addView(Ui.text(host, track.title + " · " + track.artist, 12.5f, Ui.MUTED, false));
        card.addView(Ui.spacer(host, 12));

        final TextView body = Ui.text(host, "Recherche des paroles…", 13.5f, Ui.MUTED, false);
        body.setLineSpacing(Ui.dp(host, 3), 1f);
        body.setTextIsSelectable(true);

        ScrollView scroll = new ScrollView(host);
        scroll.setPadding(0, 0, Ui.dp(host, 6), 0);
        scroll.addView(body);
        card.addView(scroll, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, Ui.dp(host, 320)));

        final TextView retry = Ui.ghostButton(host, "Réessayer", new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                // remplacé juste après (la boîte de dialogue n'existe pas encore)
            }
        });
        retry.setVisibility(View.GONE);

        final Dialog dialog = Dialogs.base(host, card);
        LinearLayout row = Ui.horizontal(host);
        row.setGravity(Gravity.END);
        row.setPadding(0, Ui.dp(host, 12), 0, 0);
        row.addView(retry);
        row.addView(Ui.ghostButton(host, "Fermer", new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                dialog.dismiss();
            }
        }));
        card.addView(row);
        dialog.show();

        retry.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                loadLyrics(host, track, body, retry, true);
            }
        });
        loadLyrics(host, track, body, retry, false);
    }

    /** Récupère les paroles côté serveur et remplit la boîte de dialogue. */
    private static void loadLyrics(final MainActivity host, final Library.Track track,
                                   final TextView body, final TextView retry, final boolean refresh) {
        retry.setVisibility(View.GONE);
        body.setText("Recherche des paroles…");
        body.setTextColor(Ui.MUTED);

        new Thread(new Runnable() {
            @Override
            public void run() {
                String lyrics = null;
                String fallback = "Aucune parole trouvée pour ce titre.";
                try {
                    JSONObject data = Api.lyrics(track.id, refresh);
                    if (data.optBoolean("instrumental")) {
                        fallback = "Morceau instrumental : pas de paroles.";
                    } else {
                        lyrics = data.optString("plain", "").trim();
                        if (lyrics.isEmpty()) {
                            // Paroles synchronisées : on retire les horodatages LRC.
                            StringBuilder plain = new StringBuilder();
                            for (String line : data.optString("synced", "").split("\n")) {
                                String clean = line.replaceAll("^\\[\\d{1,2}:\\d{2}(?:[.:]\\d{1,3})?\\]", "").trim();
                                if (!clean.isEmpty()) plain.append(clean).append('\n');
                            }
                            lyrics = plain.toString().trim();
                        }
                        if (lyrics.isEmpty()) lyrics = null;
                    }
                } catch (Exception failure) {
                    fallback = failure.getMessage() == null
                            ? "Paroles indisponibles pour le moment." : failure.getMessage();
                }
                final String text = lyrics;
                final String empty = fallback;
                host.runOnUiThread(new Runnable() {
                    @Override
                    public void run() {
                        if (text == null) {
                            body.setText(empty);
                            body.setTextColor(Ui.MUTED);
                            retry.setVisibility(View.VISIBLE);
                        } else {
                            body.setText(text);
                            body.setTextColor(Ui.TEXT);
                            retry.setVisibility(View.GONE);
                        }
                    }
                });
            }
        }, "lyrics").start();
    }

    private static void addToPlaylist(final MainActivity host, final Library.Track track) {
        List<Dialogs.Item> items = new ArrayList<Dialogs.Item>();
        for (final Store.Playlist playlist : Store.playlists()) {
            items.add(new Dialogs.Item(R.drawable.ic_plus, playlist.name, false, new Runnable() {
                @Override
                public void run() {
                    boolean added = Store.addToPlaylist(playlist.id, track.id);
                    Ui.toast(host, added ? "Ajouté à « " + playlist.name + " »" : "Déjà dans cette playlist");
                }
            }));
        }
        items.add(new Dialogs.Item(R.drawable.ic_plus, "Nouvelle playlist…", false, new Runnable() {
            @Override
            public void run() {
                Dialogs.prompt(host, "Nouvelle playlist", "Nom de la playlist", track.title, false,
                        new Dialogs.OnText() {
                            @Override
                            public void onText(String value) {
                                Store.Playlist playlist = Store.createPlaylist(value);
                                Store.addToPlaylist(playlist.id, track.id);
                                Ui.toast(host, "Playlist créée");
                                host.refresh();
                            }
                        });
            }
        }));
        Dialogs.menu(host, "Ajouter à une playlist", items);
    }
}
