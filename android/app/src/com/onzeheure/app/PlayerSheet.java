package com.onzeheure.app;

import android.app.Dialog;
import android.content.res.ColorStateList;
import android.graphics.Color;
import android.graphics.drawable.ColorDrawable;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowManager;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.SeekBar;
import android.widget.TextView;

import java.util.List;

/** Écran « en lecture » : pochette, progression et commandes. */
final class PlayerSheet {

    private PlayerSheet() {
    }

    static void show(final MainActivity host) {
        final Player player = host.player();
        final Dialog dialog = new Dialog(host, R.style.PlayerDialogTheme);
        dialog.requestWindowFeature(Window.FEATURE_NO_TITLE);

        final LinearLayout root = Ui.vertical(host);
        root.setBackgroundColor(Ui.BG);
        root.setFitsSystemWindows(true);
        root.setPadding(Ui.dp(host, 18), Ui.dp(host, 10), Ui.dp(host, 18), Ui.dp(host, 18));

        LinearLayout top = Ui.horizontal(host);
        top.addView(Ui.iconButton(host, R.drawable.ic_close, Ui.MUTED, 18, new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                dialog.dismiss();
            }
        }));
        TextView header = Ui.label(host, "En lecture");
        header.setGravity(Gravity.CENTER);
        top.addView(header, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        top.addView(Ui.iconButton(host, R.drawable.ic_queue, Ui.MUTED, 19, new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                showQueue(host);
            }
        }));
        root.addView(top);

        int width = host.getResources().getDisplayMetrics().widthPixels;
        final int artSize = Math.min(width - Ui.dp(host, 76), Ui.dp(host, 300));
        final FrameLayout artBox = new FrameLayout(host);
        LinearLayout.LayoutParams artParams = new LinearLayout.LayoutParams(artSize, artSize);
        artParams.gravity = Gravity.CENTER_HORIZONTAL;
        artParams.topMargin = Ui.dp(host, 14);
        root.addView(artBox, artParams);

        root.addView(Ui.spacer(host, 18));

        final TextView title = Ui.text(host, "Aucune lecture", 19, Ui.TEXT, true);
        title.setSingleLine(true);
        title.setEllipsize(android.text.TextUtils.TruncateAt.END);
        root.addView(title);

        final TextView artist = Ui.text(host, "Sélectionne un titre", 13, Ui.MUTED, false);
        artist.setPadding(0, Ui.dp(host, 3), 0, 0);
        root.addView(artist);
        root.addView(Ui.spacer(host, 16));

        final SeekBar seek = new SeekBar(host);
        seek.setMax(1000);
        seek.setProgressTintList(ColorStateList.valueOf(Ui.ACCENT));
        seek.setProgressBackgroundTintList(ColorStateList.valueOf(Ui.LINE));
        seek.setThumbTintList(ColorStateList.valueOf(Ui.TEXT));
        seek.setPadding(0, 0, 0, 0);
        root.addView(seek);

        LinearLayout times = Ui.horizontal(host);
        final TextView current = Ui.text(host, "0:00", 11, Ui.FAINT, false);
        final TextView total = Ui.text(host, "0:00", 11, Ui.FAINT, false);
        total.setGravity(Gravity.END);
        times.addView(current, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        times.addView(total, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        times.setPadding(0, Ui.dp(host, 4), 0, 0);
        root.addView(times);

        root.addView(Ui.spacer(host, 14));

        LinearLayout controls = Ui.horizontal(host);
        controls.setGravity(Gravity.CENTER);

        final ImageView shuffle = Ui.icon(host, R.drawable.ic_shuffle, 20,
                player.shuffle() ? Ui.ACCENT : Ui.FAINT);
        View shuffleButton = wrap(host, shuffle, new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                player.setShuffle(!player.shuffle());
                shuffle.setImageTintList(ColorStateList.valueOf(player.shuffle() ? Ui.ACCENT : Ui.FAINT));
            }
        });
        controls.addView(shuffleButton);

        controls.addView(Ui.iconButton(host, R.drawable.ic_prev, Ui.TEXT, 26, new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                player.previous();
            }
        }));

        final FrameLayout playButton = new FrameLayout(host);
        playButton.setBackground(Ui.ripple(Ui.TEXT, 999, host));
        final ImageView playIcon = Ui.icon(host, player.isPlaying() ? R.drawable.ic_pause : R.drawable.ic_play,
                26, Color.BLACK);
        playButton.addView(playIcon, new FrameLayout.LayoutParams(
                Ui.dp(host, 26), Ui.dp(host, 26), Gravity.CENTER));
        playIcon.setPadding(Ui.dp(host, 2), Ui.dp(host, 2), Ui.dp(host, 2), Ui.dp(host, 2));
        playButton.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                player.toggle();
            }
        });
        LinearLayout.LayoutParams playParams = new LinearLayout.LayoutParams(Ui.dp(host, 62), Ui.dp(host, 62));
        playParams.leftMargin = Ui.dp(host, 14);
        playParams.rightMargin = Ui.dp(host, 14);
        controls.addView(playButton, playParams);

        controls.addView(Ui.iconButton(host, R.drawable.ic_next, Ui.TEXT, 26, new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                player.next(false);
            }
        }));

        final ImageView repeat = Ui.icon(host,
                player.repeat() == Player.REPEAT_ONE ? R.drawable.ic_repeat_one : R.drawable.ic_repeat,
                20, player.repeat() == Player.REPEAT_OFF ? Ui.FAINT : Ui.ACCENT);
        View repeatButton = wrap(host, repeat, new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                player.cycleRepeat();
                repeat.setImageResource(player.repeat() == Player.REPEAT_ONE
                        ? R.drawable.ic_repeat_one : R.drawable.ic_repeat);
                repeat.setImageTintList(ColorStateList.valueOf(
                        player.repeat() == Player.REPEAT_OFF ? Ui.FAINT : Ui.ACCENT));
            }
        });
        controls.addView(repeatButton);
        root.addView(controls);

        root.addView(Ui.spacer(host, 12));

        LinearLayout bottom = Ui.horizontal(host);
        bottom.setGravity(Gravity.CENTER);
        final ImageView like = Ui.icon(host, R.drawable.ic_heart, 21, Ui.FAINT);
        View likeButton = wrap(host, like, new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                Library.Track track = player.current();
                if (track == null) return;
                boolean liked = Store.toggleLike(track.id);
                Ui.toast(host, liked ? "Ajouté aux titres aimés" : "Retiré des titres aimés");
                host.refreshPlayerBar();
                render(host, player, title, artist, artBox, artSize, playIcon, like, seek, current, total, false);
            }
        });
        bottom.addView(likeButton);
        root.addView(bottom);

        final Player.Listener listener = new Player.Listener() {
            @Override
            public void onPlayerState() {
                render(host, player, title, artist, artBox, artSize, playIcon, like, seek, current, total, false);
            }

            @Override
            public void onPlayerProgress() {
                render(host, player, title, artist, artBox, artSize, playIcon, like, seek, current, total, true);
            }
        };
        player.addListener(listener);

        seek.setOnSeekBarChangeListener(new SeekBar.OnSeekBarChangeListener() {
            @Override
            public void onProgressChanged(SeekBar bar, int progress, boolean fromUser) {
                if (fromUser) current.setText(Ui.timeMs(progress));
            }

            @Override
            public void onStartTrackingTouch(SeekBar bar) {
            }

            @Override
            public void onStopTrackingTouch(SeekBar bar) {
                player.seekTo(bar.getProgress());
            }
        });

        dialog.setOnDismissListener(new android.content.DialogInterface.OnDismissListener() {
            @Override
            public void onDismiss(android.content.DialogInterface d) {
                player.removeListener(listener);
            }
        });

        dialog.setContentView(root);
        Window window = dialog.getWindow();
        if (window != null) {
            window.setBackgroundDrawable(new ColorDrawable(Ui.BG));
            window.setLayout(WindowManager.LayoutParams.MATCH_PARENT, WindowManager.LayoutParams.MATCH_PARENT);
        }
        dialog.show();
        render(host, player, title, artist, artBox, artSize, playIcon, like, seek, current, total, false);
    }

    private static View wrap(android.content.Context context, View child, View.OnClickListener listener) {
        FrameLayout frame = new FrameLayout(context);
        frame.setLayoutParams(new LinearLayout.LayoutParams(Ui.dp(context, 44), Ui.dp(context, 44)));
        frame.setBackground(Ui.ripple(0x00000000, 999, context));
        frame.addView(child, new FrameLayout.LayoutParams(
                Ui.dp(context, 21), Ui.dp(context, 21), Gravity.CENTER));
        frame.setOnClickListener(listener);
        frame.setClickable(true);
        return frame;
    }

    private static String artKey;

    private static void render(MainActivity host, Player player, TextView title, TextView artist,
                               FrameLayout artBox, int artSize, ImageView playIcon, ImageView like,
                               SeekBar seek, TextView current, TextView total, boolean progressOnly) {
        Library.Track track = player.current();
        int duration = Math.max(1, player.duration());
        if (seek.getMax() != duration) seek.setMax(duration);
        if (!progressOnly) {
            title.setText(track == null ? "Aucune lecture" : track.title);
            artist.setText(track == null ? "Sélectionne un titre" : track.artist);
            playIcon.setImageResource(player.isPlaying() ? R.drawable.ic_pause : R.drawable.ic_play);
            boolean liked = track != null && Store.isLiked(track.id);
            like.setImageResource(liked ? R.drawable.ic_heart_fill : R.drawable.ic_heart);
            like.setImageTintList(ColorStateList.valueOf(liked ? Ui.ACCENT : Ui.FAINT));

            String key = track == null ? "none" : track.id;
            if (!key.equals(artKey)) {
                artKey = key;
                artBox.removeAllViews();
                View art = track == null
                        ? Ui.art(host, null, "11", artSize / 4, 16)
                        : Ui.art(host, track.coverKey(), track.title, artSize, 16);
                LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(artSize, artSize);
                artBox.addView(art, params);
            }
        }
        seek.setProgress(player.position());
        current.setText(Ui.timeMs(player.position()));
        total.setText(Ui.timeMs(duration));
    }

    static void showQueue(final MainActivity host) {
        final Player player = host.player();
        final Dialog dialog = new Dialog(host, R.style.DialogTheme);
        dialog.requestWindowFeature(Window.FEATURE_NO_TITLE);

        LinearLayout card = Dialogs.card(host);
        card.addView(Ui.text(host, "File d’attente", 16, Ui.TEXT, true));
        card.addView(Ui.spacer(host, 10));

        ScrollView scroll = new ScrollView(host);
        LinearLayout list = Ui.vertical(host);
        scroll.addView(list);
        card.addView(scroll, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, Ui.dp(host, 380)));

        List<String> queue = player.queue();
        List<Integer> order = player.playOrder();
        if (queue.isEmpty()) {
            list.addView(Ui.text(host, "La file est vide.", 13, Ui.MUTED, false));
        }
        for (int i = 0; i < order.size(); i++) {
            final int index = order.get(i);
            Library.Track track = host.library().track(queue.get(index));
            if (track == null) continue;

            LinearLayout row = Ui.horizontal(host);
            row.setBackground(Ui.ripple(0x00000000, 8, host));
            row.setPadding(Ui.dp(host, 4), Ui.dp(host, 8), Ui.dp(host, 4), Ui.dp(host, 8));

            LinearLayout texts = Ui.vertical(host);
            TextView name = Ui.text(host, track.title, 13.5f,
                    index == player.queueIndex() ? Ui.ACCENT : Ui.TEXT, index == player.queueIndex());
            name.setSingleLine(true);
            texts.addView(name);
            texts.addView(Ui.text(host, track.artist, 11.5f, Ui.MUTED, false));
            row.addView(texts, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));

            row.addView(Ui.iconButton(host, R.drawable.ic_close, Ui.FAINT, 16, new View.OnClickListener() {
                @Override
                public void onClick(View v) {
                    player.removeFromQueue(index);
                    dialog.dismiss();
                    showQueue(host);
                }
            }));
            row.setOnClickListener(new View.OnClickListener() {
                @Override
                public void onClick(View v) {
                    player.jumpTo(index);
                    dialog.dismiss();
                }
            });
            list.addView(row);
        }

        LinearLayout actions = Ui.horizontal(host);
        actions.setGravity(Gravity.END);
        actions.setPadding(0, Ui.dp(host, 10), 0, 0);
        final Dialog dialogRef = dialog;
        actions.addView(Ui.ghostButton(host, "Fermer", new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                dialogRef.dismiss();
            }
        }));
        card.addView(actions);

        LinearLayout wrap = new LinearLayout(host);
        wrap.setPadding(Ui.dp(host, 14), Ui.dp(host, 14), Ui.dp(host, 14), Ui.dp(host, 14));
        wrap.addView(card);
        dialog.setContentView(wrap);
        Window window = dialog.getWindow();
        if (window != null) {
            window.setBackgroundDrawable(new ColorDrawable(Color.TRANSPARENT));
            window.setLayout(WindowManager.LayoutParams.MATCH_PARENT, WindowManager.LayoutParams.WRAP_CONTENT);
        }
        dialog.show();
    }
}
