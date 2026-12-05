package com.onzeheure.app;

import android.app.Activity;
import android.app.Dialog;
import android.content.ClipData;
import android.content.ContentResolver;
import android.content.Intent;
import android.database.Cursor;
import android.graphics.Color;
import android.graphics.drawable.ColorDrawable;
import android.net.Uri;
import android.provider.OpenableColumns;
import android.text.Editable;
import android.text.InputType;
import android.text.TextWatcher;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.InputStream;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Locale;

/**
 * Panneau d'administration : import et édition des titres, gestion des albums
 * et des comptes. Réservé aux administrateurs.
 */
final class AdminScreen implements MainActivity.Screen {

    private static final int REQ_PICK_AUDIO = 4711;
    private static final String[] TAB_LABELS = {"Titres", "Albums", "Comptes"};

    /** Onglet retenu entre deux rechargements de la bibliothèque. */
    private static int lastTab = 0;

    private final MainActivity host;
    private final TextView[] tabs = new TextView[TAB_LABELS.length];

    private LinearLayout content;
    private LinearLayout list;
    private TextView countLabel;
    private int tab = 0;

    private JSONArray tracks = new JSONArray();
    private JSONArray albums = new JSONArray();
    private JSONArray users = new JSONArray();
    private boolean tracksLoaded;
    private boolean albumsLoaded;
    private boolean usersLoaded;
    private String filter = "";
    private String error;
    private final List<Uri> pendingUris = new ArrayList<Uri>();
    private TextView progressLabel;

    AdminScreen(MainActivity host) {
        this.host = host;
    }

    @Override
    public String title() {
        return "Administration";
    }

    @Override
    public View create() {
        ScrollView scroll = new ScrollView(host);
        scroll.setClipToPadding(false);
        LinearLayout page = Ui.vertical(host);
        page.setPadding(Ui.dp(host, 16), Ui.dp(host, 12), Ui.dp(host, 16), Ui.dp(host, 28));
        scroll.addView(page);

        page.addView(Ui.title(host, "Administration"));
        page.addView(Ui.spacer(host, 4));
        page.addView(Ui.text(host, "Importe des titres, corrige leurs informations, gère les albums et les comptes.",
                12.5f, Ui.MUTED, false));
        page.addView(Ui.spacer(host, 14));

        LinearLayout bar = Ui.horizontal(host);
        bar.setBackground(Ui.shape(Ui.RAISED, 999, host));
        bar.setPadding(Ui.dp(host, 4), Ui.dp(host, 4), Ui.dp(host, 4), Ui.dp(host, 4));
        for (int i = 0; i < TAB_LABELS.length; i++) {
            final int index = i;
            TextView item = Ui.text(host, TAB_LABELS[i], 12.5f, Ui.MUTED, true);
            item.setGravity(Gravity.CENTER);
            item.setPadding(Ui.dp(host, 6), Ui.dp(host, 8), Ui.dp(host, 6), Ui.dp(host, 8));
            item.setBackground(Ui.ripple(0x00000000, 999, host));
            item.setOnClickListener(new View.OnClickListener() {
                @Override
                public void onClick(View v) {
                    select(index);
                }
            });
            bar.addView(item, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
            tabs[i] = item;
        }
        page.addView(bar);
        page.addView(Ui.spacer(host, 16));

        content = Ui.vertical(host);
        page.addView(content);

        select(lastTab);
        return scroll;
    }

    /* ----------------------------------------------------------------- onglets -- */

    private void select(int index) {
        tab = index;
        lastTab = index;
        for (int i = 0; i < tabs.length; i++) {
            boolean active = i == index;
            tabs[i].setTextColor(active ? Ui.ACCENT : Ui.MUTED);
            tabs[i].setBackground(active ? Ui.shape(Ui.ACCENT_SOFT, 999, host) : Ui.ripple(0x00000000, 999, host));
        }
        if (content == null) return;
        content.removeAllViews();
        if (index == 1) albumsTab();
        else if (index == 2) usersTab();
        else tracksTab();
    }

    /* ------------------------------------------------------------------ titres -- */

    private void tracksTab() {
        content.addView(Ui.primaryButton(host, "Importer des titres", new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                pickAudio();
            }
        }));
        content.addView(Ui.spacer(host, 12));

        final EditText search = Ui.edit(host, "Filtrer par titre, artiste ou album");
        search.setText(filter);
        search.setSingleLine(true);
        search.addTextChangedListener(new TextWatcher() {
            @Override
            public void beforeTextChanged(CharSequence s, int start, int count, int after) {
            }

            @Override
            public void onTextChanged(CharSequence s, int start, int before, int count) {
            }

            @Override
            public void afterTextChanged(Editable s) {
                filter = s == null ? "" : s.toString().trim();
                renderTracks();
            }
        });
        content.addView(search);
        content.addView(Ui.spacer(host, 12));

        countLabel = Ui.text(host, "", 11, Ui.FAINT, true);
        countLabel.setAllCaps(true);
        countLabel.setLetterSpacing(0.12f);
        content.addView(countLabel);
        content.addView(Ui.spacer(host, 8));

        list = Ui.vertical(host);
        content.addView(list);

        if (!tracksLoaded) {
            list.addView(Ui.loading(host, "Chargement des titres…"));
            loadTracks();
        } else {
            renderTracks();
        }
    }

    private void loadTracks() {
        tracksLoaded = false;
        inBackground(new Runnable() {
            @Override
            public void run() {
                JSONArray result = null;
                String message = null;
                try {
                    result = Api.adminTracks();
                } catch (Exception failure) {
                    message = failure.getMessage();
                }
                final JSONArray data = result;
                final String failureMessage = message;
                host.runOnUiThread(new Runnable() {
                    @Override
                    public void run() {
                        error = failureMessage;
                        if (data != null) {
                            tracks = data;
                            tracksLoaded = true;
                        }
                        if (tab == 0) renderTracks();
                    }
                });
            }
        });
    }

    private void renderTracks() {
        if (list == null) return;
        list.removeAllViews();
        if (!tracksLoaded) {
            if (countLabel != null) countLabel.setText("");
            if (error != null) {
                list.addView(Ui.empty(host, R.drawable.ic_alert, "Titres indisponibles", error));
            }
            return;
        }

        String needle = filter.toLowerCase(Locale.FRANCE);
        List<JSONObject> visible = new ArrayList<JSONObject>();
        for (int i = 0; i < tracks.length(); i++) {
            JSONObject track = tracks.optJSONObject(i);
            if (track == null) continue;
            if (needle.isEmpty()
                    || track.optString("title").toLowerCase(Locale.FRANCE).contains(needle)
                    || track.optString("artist").toLowerCase(Locale.FRANCE).contains(needle)
                    || track.optString("album").toLowerCase(Locale.FRANCE).contains(needle)) {
                visible.add(track);
            }
        }

        if (countLabel != null) {
            countLabel.setText(needle.isEmpty()
                    ? Ui.plural(tracks.length(), "titre", "titres")
                    : visible.size() + " sur " + tracks.length() + " titres");
        }

        if (visible.isEmpty()) {
            list.addView(Ui.empty(host, R.drawable.ic_music,
                    needle.isEmpty() ? "Aucun titre" : "Aucun résultat",
                    needle.isEmpty()
                            ? "Importe un fichier audio pour commencer."
                            : "Essaie un autre mot-clé."));
            return;
        }

        for (JSONObject track : visible) {
            list.addView(trackRow(track));
        }
    }

    private View trackRow(final JSONObject track) {
        LinearLayout row = Ui.horizontal(host);
        row.setBackground(Ui.shape(Ui.SURFACE, 12, host));
        row.setPadding(Ui.dp(host, 8), Ui.dp(host, 8), Ui.dp(host, 4), Ui.dp(host, 8));

        String coverId = track.optBoolean("hasCover") ? track.optString("id") : null;
        row.addView(Ui.art(host, coverId, track.optString("title"), 46, 8));

        LinearLayout texts = Ui.vertical(host);
        texts.setPadding(Ui.dp(host, 12), 0, Ui.dp(host, 8), 0);
        TextView title = Ui.text(host, track.optString("title", "Sans titre"), 14, Ui.TEXT, true);
        title.setSingleLine(true);
        title.setEllipsize(android.text.TextUtils.TruncateAt.END);
        texts.addView(title);

        String album = track.optString("album");
        String subtitle = track.optString("artist", "Artiste inconnu") + (album.isEmpty() ? "" : " · " + album);
        TextView meta = Ui.text(host, subtitle, 11.5f, Ui.MUTED, false);
        meta.setSingleLine(true);
        meta.setEllipsize(android.text.TextUtils.TruncateAt.END);
        texts.addView(meta);
        row.addView(texts, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));

        row.addView(Ui.text(host, Ui.time(Math.round(track.optDouble("duration", 0))), 11.5f, Ui.FAINT, false));

        row.addView(Ui.iconButton(host, R.drawable.ic_more, Ui.FAINT, 18, new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                trackMenu(track);
            }
        }));

        LinearLayout wrapper = Ui.vertical(host);
        wrapper.addView(row);
        wrapper.addView(Ui.spacer(host, 6));
        return wrapper;
    }

    private void trackMenu(final JSONObject track) {
        List<Dialogs.Item> items = new ArrayList<Dialogs.Item>();
        items.add(new Dialogs.Item(R.drawable.ic_edit, "Modifier", false, new Runnable() {
            @Override
            public void run() {
                editTrack(track);
            }
        }));
        items.add(new Dialogs.Item(R.drawable.ic_lyrics, "Paroles", false, new Runnable() {
            @Override
            public void run() {
                editLyrics(track);
            }
        }));
        items.add(new Dialogs.Item(R.drawable.ic_trash, "Supprimer le titre", true, new Runnable() {
            @Override
            public void run() {
                deleteTrack(track);
            }
        }));
        Dialogs.menu(host, track.optString("title"), items);
    }

    private void deleteTrack(final JSONObject track) {
        Dialogs.confirm(host, "Supprimer « " + track.optString("title") + " » ?",
                "Le fichier audio sera aussi supprimé du serveur. Cette action est définitive.",
                "Supprimer", true, new Runnable() {
                    @Override
                    public void run() {
                        inBackground(new Runnable() {
                            @Override
                            public void run() {
                                try {
                                    Api.adminTrackDelete(track.optString("id"), true);
                                    host.runOnUiThread(new Runnable() {
                                        @Override
                                        public void run() {
                                            Ui.toast(host, "Titre supprimé");
                                            loadTracks();
                                            host.reloadLibrary();
                                        }
                                    });
                                } catch (Exception failure) {
                                    toastError(failure);
                                }
                            }
                        });
                    }
                });
    }

    /** Saisie manuelle des paroles, prioritaires sur la recherche automatique. */
    private void editLyrics(final JSONObject track) {
        LinearLayout card = Dialogs.card(host);
        card.addView(Ui.text(host, "Paroles", 16, Ui.TEXT, true));
        card.addView(Ui.spacer(host, 4));
        card.addView(Ui.text(host, track.optString("title"), 12.5f, Ui.MUTED, false));
        card.addView(Ui.spacer(host, 10));

        final EditText input = new EditText(host);
        input.setHint("Colle les paroles ici");
        input.setTextColor(Ui.TEXT);
        input.setHintTextColor(Ui.FAINT);
        input.setBackground(Ui.shape(Ui.RAISED, 10, host));
        input.setPadding(Ui.dp(host, 12), Ui.dp(host, 10), Ui.dp(host, 12), Ui.dp(host, 10));
        input.setMinLines(8);
        input.setGravity(Gravity.TOP | Gravity.START);
        input.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_MULTI_LINE);
        card.addView(input);
        card.addView(Ui.spacer(host, 8));

        final TextView hint = Ui.text(host, "Chargement des paroles actuelles…", 11.5f, Ui.MUTED, false);
        card.addView(hint);

        final Dialog dialog = Dialogs.base(host, card);
        LinearLayout row = Ui.horizontal(host);
        row.setGravity(Gravity.END);
        row.setPadding(0, Ui.dp(host, 12), 0, 0);
        row.addView(Ui.ghostButton(host, "Annuler", new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                dialog.dismiss();
            }
        }));
        row.addView(Ui.primaryButton(host, "Enregistrer", new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                final String plain = input.getText() == null ? "" : input.getText().toString().trim();
                if (plain.isEmpty()) {
                    Ui.toast(host, "Les paroles ne peuvent pas être vides");
                    return;
                }
                dialog.dismiss();
                inBackground(new Runnable() {
                    @Override
                    public void run() {
                        try {
                            Api.adminSetLyrics(track.optString("id"), plain);
                            host.runOnUiThread(new Runnable() {
                                @Override
                                public void run() {
                                    Ui.toast(host, "Paroles enregistrées");
                                }
                            });
                        } catch (Exception failure) {
                            toastError(failure);
                        }
                    }
                });
            }
        }));
        card.addView(row);
        dialog.show();

        inBackground(new Runnable() {
            @Override
            public void run() {
                String plain = null;
                String note = "Aucune parole trouvée automatiquement. Colle-les ici puis enregistre.";
                try {
                    JSONObject data = Api.lyrics(track.optString("id"), false);
                    if (data.optBoolean("available")) {
                        plain = data.optString("plain", "").trim();
                        if (!plain.isEmpty()) {
                            note = "manuel".equals(data.optString("source"))
                                    ? "Paroles personnalisées : elles sont toujours affichées."
                                    : "Paroles récupérées automatiquement. Enregistrer les rend définitives.";
                        } else {
                            plain = null;
                        }
                    }
                } catch (Exception failure) {
                    note = failure.getMessage() == null ? "Paroles indisponibles." : failure.getMessage();
                }
                final String text = plain;
                final String message = note;
                host.runOnUiThread(new Runnable() {
                    @Override
                    public void run() {
                        if (text != null) input.setText(text);
                        hint.setText(message);
                    }
                });
            }
        });
    }

    private void editTrack(final JSONObject track) {
        LinearLayout card = Dialogs.card(host);
        card.addView(Ui.text(host, "Modifier le titre", 16, Ui.TEXT, true));
        card.addView(Ui.spacer(host, 10));

        LinearLayout fields = Ui.vertical(host);
        final EditText title = field(fields, "Titre", track.optString("title"), 0);
        final EditText artist = field(fields, "Artiste", track.optString("artist"), 0);
        final EditText album = field(fields, "Album", track.optString("album"), 0);
        final EditText albumArtist = field(fields, "Artiste de l'album", track.optString("albumArtist"), 0);
        final EditText year = field(fields, "Année", track.optInt("year") > 0 ? String.valueOf(track.optInt("year")) : "",
                InputType.TYPE_CLASS_NUMBER);
        final EditText trackNo = field(fields, "N° de piste",
                track.optInt("trackNo") > 0 ? String.valueOf(track.optInt("trackNo")) : "", InputType.TYPE_CLASS_NUMBER);
        final EditText genre = field(fields, "Genre", track.optString("genre"), 0);

        ScrollView scroller = new ScrollView(host);
        scroller.addView(fields);
        card.addView(scroller, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, dialogScrollHeight()));

        final Dialog dialog = Dialogs.base(host, card);
        LinearLayout row = dialogActions();
        row.addView(Ui.ghostButton(host, "Annuler", new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                dialog.dismiss();
            }
        }));
        row.addView(Ui.primaryButton(host, "Enregistrer", new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                final String titleValue = Ui.textOf(title);
                if (titleValue.isEmpty()) {
                    Ui.toast(host, "Le titre ne peut pas être vide");
                    return;
                }
                JSONObject patch = new JSONObject();
                try {
                    patch.put("title", titleValue);
                    patch.put("artist", Ui.textOf(artist));
                    patch.put("album", Ui.textOf(album));
                    patch.put("albumArtist", Ui.textOf(albumArtist));
                    patch.put("year", Ui.textOf(year));
                    patch.put("trackNo", Ui.textOf(trackNo));
                    patch.put("genre", Ui.textOf(genre));
                } catch (Exception ignored) {
                    // clés littérales : ne peut pas échouer
                }
                dialog.dismiss();
                saveTrack(track.optString("id"), patch);
            }
        }), leftMargin());
        card.addView(row);
        dialog.show();
    }

    private void saveTrack(final String id, final JSONObject patch) {
        inBackground(new Runnable() {
            @Override
            public void run() {
                try {
                    Api.adminTrackUpdate(id, patch);
                    host.runOnUiThread(new Runnable() {
                        @Override
                        public void run() {
                            Ui.toast(host, "Titre mis à jour");
                            loadTracks();
                            host.reloadLibrary();
                        }
                    });
                } catch (Exception failure) {
                    toastError(failure);
                }
            }
        });
    }

    /* ------------------------------------------------------------------ albums -- */

    private void albumsTab() {
        countLabel = Ui.text(host, "", 11, Ui.FAINT, true);
        countLabel.setAllCaps(true);
        countLabel.setLetterSpacing(0.12f);
        content.addView(countLabel);
        content.addView(Ui.spacer(host, 8));

        list = Ui.vertical(host);
        content.addView(list);

        if (!albumsLoaded) {
            list.addView(Ui.loading(host, "Chargement des albums…"));
            loadAlbums();
        } else {
            renderAlbums();
        }
    }

    private void loadAlbums() {
        albumsLoaded = false;
        inBackground(new Runnable() {
            @Override
            public void run() {
                JSONArray result = null;
                String message = null;
                try {
                    result = Api.adminAlbums();
                } catch (Exception failure) {
                    message = failure.getMessage();
                }
                final JSONArray data = result;
                final String failureMessage = message;
                host.runOnUiThread(new Runnable() {
                    @Override
                    public void run() {
                        error = failureMessage;
                        if (data != null) {
                            albums = data;
                            albumsLoaded = true;
                        }
                        if (tab == 1) renderAlbums();
                    }
                });
            }
        });
    }

    private void renderAlbums() {
        if (list == null) return;
        list.removeAllViews();
        if (!albumsLoaded) {
            if (countLabel != null) countLabel.setText("");
            if (error != null) list.addView(Ui.empty(host, R.drawable.ic_alert, "Albums indisponibles", error));
            return;
        }
        if (countLabel != null) countLabel.setText(Ui.plural(albums.length(), "album", "albums"));
        if (albums.length() == 0) {
            list.addView(Ui.empty(host, R.drawable.ic_album, "Aucun album", "Les albums apparaissent avec les titres importés."));
            return;
        }
        for (int i = 0; i < albums.length(); i++) {
            JSONObject album = albums.optJSONObject(i);
            if (album != null) list.addView(albumRow(album));
        }
    }

    private View albumRow(final JSONObject album) {
        LinearLayout row = Ui.horizontal(host);
        row.setBackground(Ui.shape(Ui.SURFACE, 12, host));
        row.setPadding(Ui.dp(host, 8), Ui.dp(host, 8), Ui.dp(host, 4), Ui.dp(host, 8));

        String coverId = album.optBoolean("hasCover") ? album.optString("coverTrackId") : null;
        row.addView(Ui.art(host, coverId, album.optString("title"), 54, 9));

        LinearLayout texts = Ui.vertical(host);
        texts.setPadding(Ui.dp(host, 12), 0, Ui.dp(host, 8), 0);
        TextView title = Ui.text(host, album.optString("title", "Sans titre"), 14, Ui.TEXT, true);
        title.setSingleLine(true);
        title.setEllipsize(android.text.TextUtils.TruncateAt.END);
        texts.addView(title);

        int count = album.optInt("trackCount");
        long duration = Math.round(album.optDouble("duration", 0));
        String subtitle = album.optString("artist", "Artiste inconnu") + " · "
                + Ui.plural(count, "titre", "titres")
                + (duration > 0 ? " · " + Ui.time(duration) : "");
        TextView meta = Ui.text(host, subtitle, 11.5f, Ui.MUTED, false);
        meta.setSingleLine(true);
        meta.setEllipsize(android.text.TextUtils.TruncateAt.END);
        texts.addView(meta);
        row.addView(texts, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));

        row.addView(Ui.iconButton(host, R.drawable.ic_more, Ui.FAINT, 18, new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                albumMenu(album);
            }
        }));

        LinearLayout wrapper = Ui.vertical(host);
        wrapper.addView(row);
        wrapper.addView(Ui.spacer(host, 6));
        return wrapper;
    }

    private void albumMenu(final JSONObject album) {
        List<Dialogs.Item> items = new ArrayList<Dialogs.Item>();
        items.add(new Dialogs.Item(R.drawable.ic_edit, "Modifier l'album", false, new Runnable() {
            @Override
            public void run() {
                editAlbum(album);
            }
        }));
        items.add(new Dialogs.Item(R.drawable.ic_trash, "Supprimer l'album", true, new Runnable() {
            @Override
            public void run() {
                deleteAlbum(album);
            }
        }));
        Dialogs.menu(host, album.optString("title"), items);
    }

    private void editAlbum(final JSONObject album) {
        LinearLayout card = Dialogs.card(host);
        card.addView(Ui.text(host, "Modifier l'album", 16, Ui.TEXT, true));
        card.addView(Ui.spacer(host, 10));

        LinearLayout fields = Ui.vertical(host);
        final EditText title = field(fields, "Nom de l'album", album.optString("title"), 0);
        final EditText artist = field(fields, "Artiste", album.optString("artist"), 0);
        final EditText year = field(fields, "Année", album.optInt("year") > 0 ? String.valueOf(album.optInt("year")) : "",
                InputType.TYPE_CLASS_NUMBER);
        final EditText genre = field(fields, "Genre", album.optString("genre"), 0);

        ScrollView scroller = new ScrollView(host);
        scroller.addView(fields);
        card.addView(scroller, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, dialogScrollHeight()));

        final Dialog dialog = Dialogs.base(host, card);
        LinearLayout row = dialogActions();
        row.addView(Ui.ghostButton(host, "Annuler", new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                dialog.dismiss();
            }
        }));
        row.addView(Ui.primaryButton(host, "Enregistrer", new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                final String titleValue = Ui.textOf(title);
                if (titleValue.isEmpty()) {
                    Ui.toast(host, "Le nom de l'album ne peut pas être vide");
                    return;
                }
                JSONObject patch = new JSONObject();
                try {
                    patch.put("title", titleValue);
                    patch.put("artist", Ui.textOf(artist));
                    patch.put("year", Ui.textOf(year));
                    patch.put("genre", Ui.textOf(genre));
                } catch (Exception ignored) {
                    // clés littérales
                }
                dialog.dismiss();
                saveAlbum(album.optString("id"), patch);
            }
        }), leftMargin());
        card.addView(row);
        dialog.show();
    }

    private void saveAlbum(final String id, final JSONObject patch) {
        inBackground(new Runnable() {
            @Override
            public void run() {
                try {
                    Api.adminAlbumUpdate(id, patch);
                    host.runOnUiThread(new Runnable() {
                        @Override
                        public void run() {
                            Ui.toast(host, "Album mis à jour");
                            loadAlbums();
                            host.reloadLibrary();
                        }
                    });
                } catch (Exception failure) {
                    toastError(failure);
                }
            }
        });
    }

    private void deleteAlbum(final JSONObject album) {
        int count = album.optInt("trackCount");
        Dialogs.confirm(host, "Supprimer « " + album.optString("title") + " » ?",
                Ui.plural(count, "fichier audio sera supprimé", "fichiers audio seront supprimés")
                        + " définitivement du serveur, avec l'album.",
                "Supprimer", true, new Runnable() {
                    @Override
                    public void run() {
                        inBackground(new Runnable() {
                            @Override
                            public void run() {
                                try {
                                    Api.adminAlbumDelete(album.optString("id"), true);
                                    host.runOnUiThread(new Runnable() {
                                        @Override
                                        public void run() {
                                            Ui.toast(host, "Album supprimé");
                                            loadAlbums();
                                            host.reloadLibrary();
                                        }
                                    });
                                } catch (Exception failure) {
                                    toastError(failure);
                                }
                            }
                        });
                    }
                });
    }

    /* ------------------------------------------------------------------ import -- */

    private void pickAudio() {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType("audio/*");
        intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
        try {
            host.startActivityForResult(intent, REQ_PICK_AUDIO);
        } catch (Exception failure) {
            Ui.toast(host, "Aucune application de fichiers disponible");
        }
    }

    boolean onResult(int requestCode, int resultCode, Intent data) {
        if (requestCode != REQ_PICK_AUDIO) return false;
        if (resultCode != Activity.RESULT_OK || data == null) return true;
        List<Uri> picked = new ArrayList<Uri>();
        ClipData clip = data.getClipData();
        if (clip != null) {
            for (int i = 0; i < clip.getItemCount(); i++) {
                Uri uri = clip.getItemAt(i).getUri();
                if (uri != null) picked.add(uri);
            }
        }
        if (picked.isEmpty() && data.getData() != null) picked.add(data.getData());
        if (picked.isEmpty()) return true;
        pendingUris.clear();
        pendingUris.addAll(picked);
        askImportDetails(picked);
        return true;
    }

    private void askImportDetails(final List<Uri> uris) {
        LinearLayout card = Dialogs.card(host);
        int count = uris.size();
        card.addView(Ui.text(host, count > 1 ? "Importer " + count + " titres" : "Importer un titre",
                16, Ui.TEXT, true));
        card.addView(Ui.spacer(host, 6));
        card.addView(Ui.text(host, count > 1
                        ? count + " fichiers sélectionnés"
                        : displayName(uris.get(0)),
                12, Ui.FAINT, false));
        card.addView(Ui.spacer(host, 12));

        final EditText album = Ui.edit(host, "Album (optionnel)");
        final EditText artist = Ui.edit(host, "Artiste (optionnel)");
        card.addView(album);
        card.addView(Ui.spacer(host, 8));
        card.addView(artist);
        card.addView(Ui.spacer(host, 6));
        card.addView(Ui.text(host, "Ces informations s'appliquent à tous les fichiers sélectionnés. Sans elles, chaque fichier est rangé sans album et ses métadonnées sont lues dans le fichier.",
                11.5f, Ui.FAINT, false));

        final Dialog dialog = Dialogs.base(host, card);
        LinearLayout row = dialogActions();
        row.addView(Ui.ghostButton(host, "Annuler", new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                dialog.dismiss();
            }
        }));
        row.addView(Ui.primaryButton(host, "Importer", new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                String albumValue = Ui.textOf(album);
                String artistValue = Ui.textOf(artist);
                dialog.dismiss();
                upload(uris, albumValue, artistValue);
            }
        }), leftMargin());
        card.addView(row);
        dialog.show();
    }

    private void upload(final List<Uri> uris, final String album, final String artist) {
        final Dialog progress = progressDialog(uris.size() > 1
                ? "Import de " + uris.size() + " titres…"
                : "Import en cours…");
        progress.show();
        inBackground(new Runnable() {
            @Override
            public void run() {
                ContentResolver resolver = host.getContentResolver();
                int done = 0;
                String firstFailure = null;
                for (int i = 0; i < uris.size(); i++) {
                    final Uri uri = uris.get(i);
                    final String name = displayName(uri);
                    final int step = i;
                    showProgressStep(step + 1, uris.size(), name);
                    InputStream input = null;
                    try {
                        input = resolver.openInputStream(uri);
                        if (input == null) throw new Exception("Fichier illisible");
                        Api.adminUpload(input, sizeOf(uri), name, album, artist);
                        done += 1;
                    } catch (Exception failure) {
                        String message = failure.getMessage();
                        if (firstFailure == null) {
                            firstFailure = name + (message == null ? "" : " : " + message);
                        }
                    } finally {
                        if (input != null) {
                            try {
                                input.close();
                            } catch (Exception ignored) {
                                // déjà fermé
                            }
                        }
                    }
                }
                final int imported = done;
                final String failure = firstFailure;
                host.runOnUiThread(new Runnable() {
                    @Override
                    public void run() {
                        progress.dismiss();
                        progressLabel = null;
                        pendingUris.clear();
                        if (imported > 0) {
                            Ui.toast(host, imported > 1 ? imported + " titres importés" : "Titre importé");
                        }
                        if (failure != null) Ui.toast(host, failure);
                        loadTracks();
                        host.reloadLibrary();
                    }
                });
            }
        });
    }

    private void showProgressStep(final int index, final int total, final String name) {
        host.runOnUiThread(new Runnable() {
            @Override
            public void run() {
                if (progressLabel != null) {
                    progressLabel.setText(total > 1 ? index + "/" + total + " · " + name : name);
                }
            }
        });
    }

    private String displayName(Uri uri) {
        ContentResolver resolver = host.getContentResolver();
        Cursor cursor = null;
        try {
            cursor = resolver.query(uri, new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null);
            if (cursor != null && cursor.moveToFirst()) {
                String name = cursor.getString(0);
                if (name != null && !name.isEmpty()) return name;
            }
        } catch (Exception ignored) {
            // fournisseur sans métadonnées
        } finally {
            if (cursor != null) cursor.close();
        }
        String fallback = uri.getLastPathSegment();
        return fallback == null ? "titre.mp3" : fallback;
    }

    private long sizeOf(Uri uri) {
        ContentResolver resolver = host.getContentResolver();
        Cursor cursor = null;
        try {
            cursor = resolver.query(uri, new String[]{OpenableColumns.SIZE}, null, null, null);
            if (cursor != null && cursor.moveToFirst() && !cursor.isNull(0)) return cursor.getLong(0);
        } catch (Exception ignored) {
            // taille inconnue : envoi au fil de l'eau
        } finally {
            if (cursor != null) cursor.close();
        }
        return 0;
    }

    private Dialog progressDialog(String message) {
        LinearLayout card = Dialogs.card(host);
        card.setGravity(Gravity.CENTER_HORIZONTAL);
        card.addView(Ui.progress(host));
        TextView label = Ui.text(host, message, 13, Ui.MUTED, false);
        label.setGravity(Gravity.CENTER);
        label.setPadding(0, Ui.dp(host, 12), 0, Ui.dp(host, 6));
        card.addView(label);
        progressLabel = label;
        Dialog dialog = Dialogs.base(host, card);
        dialog.setCancelable(false);
        return dialog;
    }

    /* ------------------------------------------------------------------ comptes -- */

    private void usersTab() {
        content.addView(Ui.text(host, "Crée des accès, suspends-les temporairement ou définitivement.",
                12.5f, Ui.MUTED, false));
        content.addView(Ui.spacer(host, 12));
        content.addView(Ui.primaryButton(host, "Nouveau compte", new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                createAccount();
            }
        }));
        content.addView(Ui.spacer(host, 14));

        list = Ui.vertical(host);
        content.addView(list);

        if (!usersLoaded) {
            list.addView(Ui.loading(host, "Chargement des comptes…"));
            loadUsers();
        } else {
            renderUsers();
        }
    }

    private void loadUsers() {
        usersLoaded = false;
        inBackground(new Runnable() {
            @Override
            public void run() {
                JSONArray result = null;
                String message = null;
                try {
                    result = Api.adminUsers();
                } catch (Exception failure) {
                    message = failure.getMessage();
                }
                final JSONArray data = result;
                final String failureMessage = message;
                host.runOnUiThread(new Runnable() {
                    @Override
                    public void run() {
                        error = failureMessage;
                        if (data != null) {
                            users = data;
                            usersLoaded = true;
                        }
                        if (tab == 2) renderUsers();
                    }
                });
            }
        });
    }

    private void renderUsers() {
        if (list == null) return;
        list.removeAllViews();
        if (!usersLoaded) {
            if (error != null) list.addView(Ui.empty(host, R.drawable.ic_alert, "Comptes indisponibles", error));
            return;
        }
        for (int i = 0; i < users.length(); i++) {
            JSONObject user = users.optJSONObject(i);
            if (user != null) list.addView(userRow(user));
        }
    }

    private View userRow(final JSONObject user) {
        LinearLayout row = Ui.horizontal(host);
        row.setBackground(Ui.shape(Ui.SURFACE, 12, host));
        row.setPadding(Ui.dp(host, 12), Ui.dp(host, 10), Ui.dp(host, 8), Ui.dp(host, 10));

        View avatar = Ui.art(host, null, user.optString("name", user.optString("username")), 40, 20);
        row.addView(avatar, new LinearLayout.LayoutParams(Ui.dp(host, 40), Ui.dp(host, 40)));

        LinearLayout texts = Ui.vertical(host);
        texts.setPadding(Ui.dp(host, 12), 0, Ui.dp(host, 8), 0);
        TextView name = Ui.text(host, user.optString("name"), 14, Ui.TEXT, true);
        name.setSingleLine(true);
        texts.addView(name);
        texts.addView(Ui.text(host, "@" + user.optString("username"), 11.5f, Ui.MUTED, false));

        LinearLayout badges = Ui.horizontal(host);
        badges.setPadding(0, Ui.dp(host, 4), 0, 0);
        if ("admin".equals(user.optString("role"))) {
            badges.addView(Ui.badge(host, "Admin", Ui.ACCENT, Ui.ACCENT_SOFT));
            badges.addView(Ui.spacer(host, 0));
        }
        badges.addView(statusBadge(user));
        texts.addView(badges);
        row.addView(texts, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));

        row.addView(Ui.iconButton(host, R.drawable.ic_more, Ui.FAINT, 18, new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                userMenu(user);
            }
        }));
        return row;
    }

    private View statusBadge(JSONObject user) {
        String status = user.optString("status", "active");
        if ("banned".equals(status)) return Ui.badge(host, "Désactivé", Ui.DANGER, 0x1FE5484D);
        if ("suspended".equals(status)) {
            long until = user.optLong("suspendedUntil");
            String label = until > 0 ? "Suspendu · " + shortDate(until) : "Suspendu";
            return Ui.badge(host, label, Ui.WARN, 0x1FF5A524);
        }
        return Ui.badge(host, "Actif", Ui.OK, 0x1F3DD68C);
    }

    private String shortDate(long timestamp) {
        return new SimpleDateFormat("d MMM", Locale.FRANCE).format(new Date(timestamp));
    }

    private void userMenu(final JSONObject user) {
        List<Dialogs.Item> items = new ArrayList<Dialogs.Item>();
        final String id = user.optString("id");
        final String name = user.optString("name");
        String status = user.optString("status", "active");

        if ("active".equals(status)) {
            items.add(new Dialogs.Item(R.drawable.ic_lock, "Suspendre 1 heure", false, new Runnable() {
                @Override
                public void run() {
                    suspend(id, name, 3600000L);
                }
            }));
            items.add(new Dialogs.Item(R.drawable.ic_lock, "Suspendre 7 jours", false, new Runnable() {
                @Override
                public void run() {
                    suspend(id, name, 7 * 86400000L);
                }
            }));
            items.add(new Dialogs.Item(R.drawable.ic_lock, "Suspendre jusqu’à réactivation", false, new Runnable() {
                @Override
                public void run() {
                    suspend(id, name, 0L);
                }
            }));
            items.add(new Dialogs.Item(R.drawable.ic_close, "Désactiver définitivement", true, new Runnable() {
                @Override
                public void run() {
                    patch(id, "banned", null, "Compte désactivé");
                }
            }));
        } else {
            items.add(new Dialogs.Item(R.drawable.ic_check, "Réactiver le compte", false, new Runnable() {
                @Override
                public void run() {
                    patch(id, "active", null, "Compte réactivé");
                }
            }));
        }

        items.add(new Dialogs.Item(R.drawable.ic_key, "Réinitialiser le mot de passe", false, new Runnable() {
            @Override
            public void run() {
                Dialogs.prompt(host, "Nouveau mot de passe pour " + name, "8 caractères minimum",
                        null, false, new Dialogs.OnText() {
                            @Override
                            public void onText(String password) {
                                resetPassword(id, password);
                            }
                        });
            }
        }));
        items.add(new Dialogs.Item(R.drawable.ic_trash, "Supprimer le compte", true, new Runnable() {
            @Override
            public void run() {
                removeUser(id, name);
            }
        }));

        Dialogs.menu(host, name, items);
    }

    private void resetPassword(final String id, final String password) {
        inBackground(new Runnable() {
            @Override
            public void run() {
                try {
                    Api.adminPassword(id, password);
                    host.runOnUiThread(new Runnable() {
                        @Override
                        public void run() {
                            Ui.toast(host, "Mot de passe réinitialisé");
                        }
                    });
                } catch (Exception failure) {
                    toastError(failure);
                }
            }
        });
    }

    private void removeUser(final String id, String name) {
        Dialogs.confirm(host, "Supprimer « " + name + " » ?",
                "Cette action est définitive : le compte et ses sessions seront supprimés.",
                "Supprimer", true, new Runnable() {
                    @Override
                    public void run() {
                        inBackground(new Runnable() {
                            @Override
                            public void run() {
                                try {
                                    Api.adminDelete(id);
                                    host.runOnUiThread(new Runnable() {
                                        @Override
                                        public void run() {
                                            Ui.toast(host, "Compte supprimé");
                                            loadUsers();
                                        }
                                    });
                                } catch (Exception failure) {
                                    toastError(failure);
                                }
                            }
                        });
                    }
                });
    }

    private void suspend(String id, String name, final long durationMs) {
        patch(id, "suspended", durationMs > 0 ? Long.valueOf(System.currentTimeMillis() + durationMs) : null,
                "Compte suspendu");
    }

    private void patch(final String id, final String status, final Long until, final String successMessage) {
        inBackground(new Runnable() {
            @Override
            public void run() {
                try {
                    JSONObject body = new JSONObject();
                    body.put("status", status);
                    if ("suspended".equals(status)) {
                        body.put("suspendedUntil", until == null ? JSONObject.NULL : until);
                    }
                    Api.adminUpdate(id, body);
                    host.runOnUiThread(new Runnable() {
                        @Override
                        public void run() {
                            Ui.toast(host, successMessage);
                            loadUsers();
                        }
                    });
                } catch (Exception failure) {
                    toastError(failure);
                }
            }
        });
    }

    private void createAccount() {
        LinearLayout card = Dialogs.card(host);
        card.addView(Ui.text(host, "Nouveau compte", 16, Ui.TEXT, true));
        card.addView(Ui.spacer(host, 12));

        final EditText name = Ui.edit(host, "Nom affiché");
        final EditText username = Ui.edit(host, "Identifiant");
        username.setInputType(InputType.TYPE_CLASS_TEXT);
        final EditText password = Ui.edit(host, "Mot de passe (8 caractères minimum)");
        final android.widget.CheckBox admin = new android.widget.CheckBox(host);
        admin.setText("Administrateur");
        admin.setTextColor(Ui.MUTED);
        admin.setButtonTintList(android.content.res.ColorStateList.valueOf(Ui.ACCENT));

        card.addView(name);
        card.addView(Ui.spacer(host, 8));
        card.addView(username);
        card.addView(Ui.spacer(host, 8));
        card.addView(password);
        card.addView(Ui.spacer(host, 8));
        card.addView(admin);

        final Dialog dialog = Dialogs.base(host, card);
        LinearLayout row = dialogActions();
        row.addView(Ui.ghostButton(host, "Annuler", new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                dialog.dismiss();
            }
        }));
        row.addView(Ui.primaryButton(host, "Créer", new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                final String nameValue = Ui.textOf(name);
                final String userValue = Ui.textOf(username);
                final String passwordValue = Ui.textOf(password);
                final String role = admin.isChecked() ? "admin" : "user";
                if (nameValue.isEmpty() || userValue.isEmpty() || passwordValue.length() < 8) {
                    Ui.toast(host, "Nom, identifiant et mot de passe (8 caractères) requis");
                    return;
                }
                dialog.dismiss();
                inBackground(new Runnable() {
                    @Override
                    public void run() {
                        try {
                            Api.adminCreate(nameValue, userValue, passwordValue, role);
                            host.runOnUiThread(new Runnable() {
                                @Override
                                public void run() {
                                    Ui.toast(host, "Compte créé");
                                    loadUsers();
                                }
                            });
                        } catch (Exception failure) {
                            toastError(failure);
                        }
                    }
                });
            }
        }), leftMargin());
        card.addView(row);
        dialog.show();
    }

    /* ------------------------------------------------------------------ outils -- */

    private EditText field(LinearLayout parent, String label, String value, int inputType) {
        TextView caption = Ui.label(host, label);
        parent.addView(caption);
        EditText input = inputType == 0 ? Ui.edit(host, label) : Ui.edit(host, label);
        if (inputType != 0) input.setInputType(inputType);
        input.setText(value == null ? "" : value);
        parent.addView(input);
        parent.addView(Ui.spacer(host, 10));
        return input;
    }

    private LinearLayout dialogActions() {
        LinearLayout row = Ui.horizontal(host);
        row.setGravity(Gravity.END);
        row.setPadding(0, Ui.dp(host, 12), 0, 0);
        return row;
    }

    private LinearLayout.LayoutParams leftMargin() {
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        params.leftMargin = Ui.dp(host, 8);
        return params;
    }

    private int dialogScrollHeight() {
        int height = host.getResources().getDisplayMetrics().heightPixels;
        return Math.round(height * 0.5f);
    }

    private void inBackground(Runnable task) {
        new Thread(task, "admin-action").start();
    }

    private void toastError(Exception failure) {
        final String message = failure == null || failure.getMessage() == null
                ? "Action impossible" : failure.getMessage();
        host.runOnUiThread(new Runnable() {
            @Override
            public void run() {
                Ui.toast(host, message);
            }
        });
    }
}
