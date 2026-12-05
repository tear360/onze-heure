package com.onzeheure.app;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.DialogInterface;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Typeface;
import android.os.Build;
import android.os.Bundle;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowManager;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;

import java.util.ArrayList;
import java.util.List;

/**
 * Onze Heure — application Android native.
 * Une seule activité, des écrans construits en vues Android, une barre de
 * navigation basse et un lecteur réduit, comme l'application Wavio.
 */
public class MainActivity extends Activity implements Player.Listener {

    interface Screen {
        String title();

        View create();
    }

    static final int TAB_HOME = 0;
    static final int TAB_SEARCH = 1;
    static final int TAB_LIBRARY = 2;
    static final int TAB_PLAYLISTS = 3;
    static final int TAB_ACCOUNT = 4;

    private static final int[] TAB_ICONS = {
            R.drawable.ic_home, R.drawable.ic_search, R.drawable.ic_library,
            R.drawable.ic_queue, R.drawable.ic_user,
    };
    private static final String[] TAB_LABELS = {"Accueil", "Recherche", "Ma musique", "Playlists", "Compte"};

    private final List<Screen> stack = new ArrayList<Screen>();

    private Library library;
    private Player player;
    private FrameLayout content;
    private TextView headerTitle;
    private Avatar headerAvatar;
    private LinearLayout miniPlayer;
    private View miniArtHolder;
    private TextView miniTitle;
    private TextView miniArtist;
    private TextView miniPlay;
    private LinearLayout navRow;
    private int tab = TAB_HOME;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        Api.init(this);
        // Chargé tout de suite : les titres aimés restent disponibles même si la
        // bibliothèque met du temps à revenir (ou échoue).
        Store.init(this, Api.userId());

        Window window = getWindow();
        window.addFlags(WindowManager.LayoutParams.FLAG_DRAWS_SYSTEM_BAR_BACKGROUNDS);
        window.setStatusBarColor(Ui.BG);
        window.setNavigationBarColor(Ui.BG);
        if (Build.VERSION.SDK_INT >= 23) {
            window.getDecorView().setSystemUiVisibility(0);
        }

        if (!Api.hasSession()) {
            openLogin();
            return;
        }

        player = Player.get(this);
        player.addListener(this);

        setContentView(buildShell());
        refreshAccount();
        loadLibrary();
    }

    private void openLogin() {
        Intent intent = new Intent(this, LoginActivity.class);
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TASK);
        startActivity(intent);
        finish();
    }

    /* ------------------------------------------------------------ structure -- */

    private View buildShell() {
        LinearLayout root = Ui.vertical(this);
        root.setBackgroundColor(Ui.BG);
        root.setFitsSystemWindows(true);

        root.addView(buildHeader());

        content = new FrameLayout(this);
        LinearLayout.LayoutParams contentParams = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f);
        root.addView(content, contentParams);

        root.addView(buildMiniPlayer());
        root.addView(buildNav());
        return root;
    }

    private View buildHeader() {
        LinearLayout wrapper = Ui.vertical(this);
        wrapper.setPadding(Ui.dp(this, 18), Ui.dp(this, 10), Ui.dp(this, 18), Ui.dp(this, 2));

        LinearLayout row = Ui.horizontal(this);

        headerAvatar = Avatar.create(this, Api.userName(), 34);
        headerAvatar.view().setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                selectTab(TAB_ACCOUNT);
            }
        });
        headerAvatar.view().setContentDescription("Compte");
        row.addView(headerAvatar.view(), new LinearLayout.LayoutParams(Ui.dp(this, 34), Ui.dp(this, 34)));

        headerTitle = Ui.text(this, "Onze Heure", 26, Ui.TEXT, true);
        headerTitle.setTypeface(Typeface.create("sans-serif", Typeface.BOLD));
        headerTitle.setLetterSpacing(-0.04f);
        LinearLayout.LayoutParams titleParams = new LinearLayout.LayoutParams(
                0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f);
        titleParams.leftMargin = Ui.dp(this, 12);
        row.addView(headerTitle, titleParams);

        row.addView(Ui.iconButton(this, R.drawable.ic_search, Ui.MUTED, 20,
                new View.OnClickListener() {
                    @Override
                    public void onClick(View v) {
                        selectTab(TAB_SEARCH);
                    }
                }));

        wrapper.addView(row);
        return wrapper;
    }

    private View buildMiniPlayer() {
        miniPlayer = Ui.horizontal(this);
        miniPlayer.setBackground(Ui.ripple(0xFF1B2420, 14, this));
        miniPlayer.setPadding(Ui.dp(this, 8), Ui.dp(this, 8), Ui.dp(this, 8), Ui.dp(this, 8));
        LinearLayout.LayoutParams barParams = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        barParams.setMargins(Ui.dp(this, 10), Ui.dp(this, 4), Ui.dp(this, 10), Ui.dp(this, 4));
        miniPlayer.setLayoutParams(barParams);
        miniPlayer.setVisibility(View.GONE);

        miniArtHolder = new FrameLayout(this);
        LinearLayout.LayoutParams artParams = new LinearLayout.LayoutParams(Ui.dp(this, 42), Ui.dp(this, 42));
        miniPlayer.addView(miniArtHolder, artParams);

        LinearLayout meta = Ui.vertical(this);
        meta.setPadding(Ui.dp(this, 10), 0, Ui.dp(this, 6), 0);
        miniTitle = Ui.text(this, "", 13.5f, Ui.TEXT, true);
        miniTitle.setSingleLine(true);
        miniArtist = Ui.text(this, "", 11.5f, Ui.MUTED, false);
        miniArtist.setSingleLine(true);
        meta.addView(miniTitle);
        meta.addView(miniArtist);
        miniPlayer.addView(meta, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));

        miniPlay = Ui.text(this, "▶", 16, Ui.TEXT, true);
        miniPlay.setGravity(Gravity.CENTER);
        miniPlay.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                if (player != null) player.toggle();
                refreshPlayerBar();
            }
        });
        miniPlayer.addView(miniPlay, new LinearLayout.LayoutParams(Ui.dp(this, 40), Ui.dp(this, 40)));

        miniPlayer.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                openNowPlaying();
            }
        });

        return miniPlayer;
    }

    private View buildNav() {
        navRow = Ui.horizontal(this);
        navRow.setBackgroundColor(Ui.BG);
        navRow.setPadding(0, Ui.dp(this, 6), 0, Ui.dp(this, 8));
        for (int i = 0; i < TAB_LABELS.length; i++) {
            final int index = i;
            LinearLayout item = Ui.vertical(this);
            item.setGravity(Gravity.CENTER);
            item.setPadding(0, Ui.dp(this, 4), 0, Ui.dp(this, 4));

            final android.widget.ImageView icon = Ui.icon(this, TAB_ICONS[i], 21, Ui.MUTED);
            item.addView(icon, new LinearLayout.LayoutParams(Ui.dp(this, 21), Ui.dp(this, 21)));

            final TextView label = Ui.text(this, TAB_LABELS[i], 10.5f, Ui.MUTED, true);
            label.setGravity(Gravity.CENTER);
            label.setPadding(0, Ui.dp(this, 3), 0, 0);
            item.addView(label);

            item.setOnClickListener(new View.OnClickListener() {
                @Override
                public void onClick(View v) {
                    selectTab(index);
                }
            });
            navRow.addView(item, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
            item.setContentDescription(TAB_LABELS[i]);
            navItems[i] = item;
            navIcons[i] = icon;
            navLabels[i] = label;
        }
        return navRow;
    }

    private final View[] navItems = new View[TAB_LABELS.length];
    private final android.widget.ImageView[] navIcons = new android.widget.ImageView[TAB_LABELS.length];
    private final TextView[] navLabels = new TextView[TAB_LABELS.length];

    /* ------------------------------------------------------------- navigation -- */

    private void updateNav() {
        for (int i = 0; i < TAB_LABELS.length; i++) {
            boolean active = stack.isEmpty() ? false : (i == tab && stack.size() == 1);
            if (navLabels[i] != null) navLabels[i].setTextColor(active ? Ui.ACCENT : Ui.MUTED);
            if (navIcons[i] != null) {
                navIcons[i].setImageTintList(android.content.res.ColorStateList.valueOf(active ? Ui.ACCENT : Ui.MUTED));
            }
        }
    }

    void selectTab(int index) {
        tab = Math.max(0, Math.min(index, TAB_LABELS.length - 1));
        stack.clear();
        stack.add(tabScreen(tab));
        render();
    }

    private Screen tabScreen(int index) {
        switch (index) {
            case TAB_SEARCH:
                return new SearchScreen(this);
            case TAB_LIBRARY:
                return new LibraryScreen(this);
            case TAB_PLAYLISTS:
                return new PlaylistsScreen(this);
            case TAB_ACCOUNT:
                settingsScreen = new SettingsScreen(this);
                return settingsScreen;
            default:
                return new HomeScreen(this);
        }
    }

    void push(Screen screen) {
        if (screen == null) return;
        stack.add(screen);
        render();
    }

    void back() {
        if (stack.size() > 1) {
            stack.remove(stack.size() - 1);
            render();
            return;
        }
        if (tab != TAB_HOME) {
            selectTab(TAB_HOME);
            return;
        }
        super.onBackPressed();
    }

    @Override
    public void onBackPressed() {
        back();
    }

    private void render() {
        if (content == null) return;
        if (stack.isEmpty()) stack.add(tabScreen(tab));
        Screen screen = stack.get(stack.size() - 1);
        headerTitle.setText(screen.title());
        content.removeAllViews();
        View view;
        try {
            view = screen.create();
        } catch (RuntimeException error) {
            view = Ui.empty(this, R.drawable.ic_alert, "Écran indisponible", error.getMessage());
        }
        content.addView(view, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        updateNav();
        refreshPlayerBar();
    }

    void refresh() {
        render();
    }

    void refreshAccount() {
        if (headerAvatar != null) headerAvatar.setName(Api.userName());
        loadAvatar();
    }

    /** Affiche la photo de profil dans l'en-tête, ou les initiales à défaut. */
    private void loadAvatar() {
        if (headerAvatar == null) return;
        Api.avatar(new Api.CoverCallback() {
            @Override
            public void onCover(android.graphics.Bitmap bitmap) {
                if (headerAvatar != null) headerAvatar.set(bitmap);
            }
        });
    }

    /* ---------------------------------------------------------------- données -- */

    private void loadLibrary() {
        content.removeAllViews();
        content.addView(Ui.loading(this, "Chargement de la bibliothèque…"));
        new Thread(new Runnable() {
            @Override
            public void run() {
                try {
                    final Library loaded = Api.library();
                    runOnUiThread(new Runnable() {
                        @Override
                        public void run() {
                            library = loaded;
                            player.setLibrary(loaded);
                            Store.init(MainActivity.this, Api.userId());
                            render();
                        }
                    });
                } catch (final Api.Failure failure) {
                    runOnUiThread(new Runnable() {
                        @Override
                        public void run() {
                            if (failure.isAuth()) {
                                Api.clearSession();
                                openLogin();
                                return;
                            }
                            content.removeAllViews();
                            content.addView(Ui.empty(MainActivity.this, R.drawable.ic_alert,
                                    "Bibliothèque indisponible", failure.getMessage()),
                                    new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT,
                                            ViewGroup.LayoutParams.MATCH_PARENT));
                            refresh();
                        }
                    });
                } catch (final Exception error) {
                    runOnUiThread(new Runnable() {
                        @Override
                        public void run() {
                            content.removeAllViews();
                            content.addView(Ui.empty(MainActivity.this, R.drawable.ic_alert,
                                    "Serveur injoignable", "Vérifie que le serveur ou le tunnel tourne."));
                        }
                    });
                }
            }
        }).start();
    }

    Library library() {
        return library;
    }

    Player player() {
        return player;
    }

    void playTracks(List<String> ids, int index, String label) {
        if (player == null) return;
        player.playQueue(ids, index, label);
        refreshPlayerBar();
    }

    /* ------------------------------------------------------------ destinations -- */

    void openNowPlaying() {
        PlayerSheet.show(this);
    }

    void openAlbum(String id) {
        push(new AlbumScreen(this, id));
    }

    void openArtist(String id) {
        push(new ArtistScreen(this, id));
    }

    void openPlaylist(String id) {
        push(new PlaylistScreen(this, id));
    }

    void openLiked() {
        push(new LikedScreen(this));
    }

    void openLibraryAlbums() {
        selectTab(TAB_LIBRARY);
    }

    private SettingsScreen settingsScreen;

    private AdminScreen adminScreen;

    void openAdmin() {
        adminScreen = new AdminScreen(this);
        push(adminScreen);
    }

    /** Recharge le catalogue après une modification faite depuis l'admin. */
    void reloadLibrary() {
        if (Api.hasSession()) loadLibrary();
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (adminScreen != null && adminScreen.onResult(requestCode, resultCode, data)) return;
        if (settingsScreen != null && settingsScreen.onResult(requestCode, resultCode, data)) return;
    }

    void createPlaylist() {
        final EditText input = Ui.edit(this, "Nom de la playlist");
        new AlertDialog.Builder(this, R.style.DialogTheme)
                .setTitle("Nouvelle playlist")
                .setView(input)
                .setNegativeButton("Annuler", null)
                .setPositiveButton("Créer", new DialogInterface.OnClickListener() {
                    @Override
                    public void onClick(DialogInterface dialog, int which) {
                        String name = Ui.textOf(input);
                        if (name.isEmpty()) return;
                        Store.createPlaylist(name);
                        Ui.toast(MainActivity.this, "Playlist créée");
                        if (tab == TAB_PLAYLISTS) render();
                        else selectTab(TAB_PLAYLISTS);
                    }
                })
                .show();
    }

    void checkForUpdates() {
        new UpdateChecker(this).check(true);
        Ui.toast(this, "Recherche de mise à jour…");
    }

    void confirmLogout() {
        new AlertDialog.Builder(this, R.style.DialogTheme)
                .setTitle("Se déconnecter")
                .setMessage("Tu devras ressaisir ton identifiant et ton mot de passe.")
                .setNegativeButton("Annuler", null)
                .setPositiveButton("Se déconnecter", new DialogInterface.OnClickListener() {
                    @Override
                    public void onClick(DialogInterface dialog, int which) {
                        if (player != null) player.stop();
                        Api.logout();
                        openLogin();
                    }
                })
                .show();
    }

    /* --------------------------------------------------------------- lecteur -- */

    void refreshPlayerBar() {
        if (miniPlayer == null || player == null) return;
        Library.Track track = player.current();
        if (track == null) {
            miniPlayer.setVisibility(View.GONE);
            return;
        }
        miniPlayer.setVisibility(View.VISIBLE);
        miniTitle.setText(track.title);
        miniArtist.setText(track.artist);
        miniPlay.setText(player.isPlaying() ? "❚❚" : "▶");

        miniArtHolder.setBackground(null);
        ((ViewGroup) miniArtHolder).removeAllViews();
        View art = Ui.artFor(this, track, 42, 7);
        ((ViewGroup) miniArtHolder).addView(art, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
    }

    @Override
    public void onPlayerState() {
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                refreshPlayerBar();
            }
        });
    }

    @Override
    public void onPlayerProgress() {
        // la barre réduite n'affiche pas la progression
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (player == null) return;
        player.addListener(this);
        refreshPlayerBar();
    }

    @Override
    protected void onDestroy() {
        if (player != null) player.removeListener(this);
        super.onDestroy();
    }
}
