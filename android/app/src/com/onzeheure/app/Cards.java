package com.onzeheure.app;

import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.LinearLayout;
import android.widget.TextView;

import java.util.List;

/** Cartes et lignes de navigation (albums, artistes, playlists). */
final class Cards {

    private Cards() {
    }

    static int cellSize(MainActivity host) {
        int width = host.getResources().getDisplayMetrics().widthPixels;
        return (width - Ui.dp(host, 40)) / 2;
    }

    static View albumCell(final MainActivity host, final Library.Album album) {
        LinearLayout cell = new LinearLayout(host);
        cell.setOrientation(LinearLayout.VERTICAL);
        cell.setBackground(Ui.ripple(0x00000000, 10, host));
        cell.setPadding(Ui.dp(host, 2), Ui.dp(host, 2), Ui.dp(host, 2), Ui.dp(host, 6));

        View art = Ui.artFor(host, album, cellSize(host) - Ui.dp(host, 4), 10);
        LinearLayout.LayoutParams artParams = new LinearLayout.LayoutParams(
                cellSize(host) - Ui.dp(host, 4), cellSize(host) - Ui.dp(host, 4));
        cell.addView(art, artParams);

        TextView title = Ui.text(host, album.title, 13.5f, Ui.TEXT, true);
        title.setSingleLine(true);
        title.setEllipsize(android.text.TextUtils.TruncateAt.END);
        title.setPadding(0, Ui.dp(host, 8), 0, 0);
        cell.addView(title);

        TextView sub = Ui.text(host, album.artist, 11.5f, Ui.MUTED, false);
        sub.setSingleLine(true);
        sub.setEllipsize(android.text.TextUtils.TruncateAt.END);
        cell.addView(sub);

        cell.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                host.openAlbum(album.id);
            }
        });
        return cell;
    }

    static void albumGrid(MainActivity host, LinearLayout parent, List<Library.Album> albums) {
        LinearLayout row = null;
        for (int i = 0; i < albums.size(); i++) {
            if (i % 2 == 0) {
                row = Ui.horizontal(host);
                row.setGravity(Gravity.TOP);
                row.setPadding(0, 0, 0, Ui.dp(host, 10));
                parent.addView(row, Ui.full());
            }
            View cell = albumCell(host, albums.get(i));
            LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f);
            params.rightMargin = i % 2 == 0 ? Ui.dp(host, 8) : 0;
            row.addView(cell, params);
        }
    }

    static View artistRow(final MainActivity host, final Library.Artist artist) {
        LinearLayout row = Ui.horizontal(host);
        row.setBackground(Ui.ripple(0x00000000, 10, host));
        row.setPadding(Ui.dp(host, 4), Ui.dp(host, 8), Ui.dp(host, 4), Ui.dp(host, 8));
        row.setMinimumHeight(Ui.dp(host, 62));

        View art = Ui.artFor(host, artist, 48, 24);
        LinearLayout.LayoutParams artParams = new LinearLayout.LayoutParams(Ui.dp(host, 48), Ui.dp(host, 48));
        row.addView(art, artParams);

        LinearLayout texts = new LinearLayout(host);
        texts.setOrientation(LinearLayout.VERTICAL);
        texts.setPadding(Ui.dp(host, 12), 0, 0, 0);
        texts.addView(Ui.text(host, artist.name, 14.5f, Ui.TEXT, true));
        texts.addView(Ui.text(host, Ui.plural(artist.albumIds.size(), "album", "albums"),
                11.5f, Ui.MUTED, false));
        row.addView(texts, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));

        row.addView(Ui.icon(host, R.drawable.ic_chevron, 16, Ui.FAINT));
        row.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                host.openArtist(artist.id);
            }
        });
        return row;
    }

    static String playlistCoverKey(MainActivity host, Store.Playlist playlist) {
        for (String id : playlist.trackIds) {
            Library.Track track = host.library().track(id);
            if (track != null && track.coverKey() != null) return track.coverKey();
        }
        return null;
    }

    static View playlistRow(final MainActivity host, final Store.Playlist playlist) {
        LinearLayout row = Ui.horizontal(host);
        row.setBackground(Ui.ripple(0x00000000, 10, host));
        row.setPadding(Ui.dp(host, 4), Ui.dp(host, 8), Ui.dp(host, 4), Ui.dp(host, 8));
        row.setMinimumHeight(Ui.dp(host, 66));

        View art = Ui.art(host, playlistCoverKey(host, playlist), playlist.name, 52, 8);
        LinearLayout.LayoutParams artParams = new LinearLayout.LayoutParams(Ui.dp(host, 52), Ui.dp(host, 52));
        row.addView(art, artParams);

        LinearLayout texts = new LinearLayout(host);
        texts.setOrientation(LinearLayout.VERTICAL);
        texts.setPadding(Ui.dp(host, 12), 0, 0, 0);
        TextView name = Ui.text(host, playlist.name, 14.5f, Ui.TEXT, true);
        name.setSingleLine(true);
        name.setEllipsize(android.text.TextUtils.TruncateAt.END);
        texts.addView(name);
        texts.addView(Ui.text(host, Ui.plural(playlist.trackIds.size(), "titre", "titres"),
                11.5f, Ui.MUTED, false));
        row.addView(texts, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));

        row.addView(Ui.icon(host, R.drawable.ic_chevron, 16, Ui.FAINT));
        row.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                host.openPlaylist(playlist.id);
            }
        });
        return row;
    }
}
