package com.onzeheure.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.media.MediaMetadata;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.os.Build;
import android.os.IBinder;

/** Maintient la lecture en arrière-plan et expose les commandes système. */
public class PlaybackService extends Service implements Player.Listener {

    static final String ACTION_TOGGLE = "com.onzeheure.app.TOGGLE";
    static final String ACTION_NEXT = "com.onzeheure.app.NEXT";
    static final String ACTION_PREVIOUS = "com.onzeheure.app.PREVIOUS";
    static final String ACTION_STOP = "com.onzeheure.app.STOP";

    private static final String CHANNEL_ID = "lecture";
    private static final int NOTIFICATION_ID = 11;

    private static boolean running;

    private Player player;
    private MediaSession session;

    static void ensure(Context context) {
        if (running) return;
        try {
            Intent intent = new Intent(context, PlaybackService.class);
            if (Build.VERSION.SDK_INT >= 26) context.startForegroundService(intent);
            else context.startService(intent);
        } catch (Exception ignored) {
            // service refusé (arrière-plan restreint) : la lecture continue dans l'app
        }
    }

    @Override
    public void onCreate() {
        super.onCreate();
        running = true;
        player = Player.get(this);
        player.addListener(this);
        createChannel();
        createSession();
    }

    private void createChannel() {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager manager = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager == null) return;
        NotificationChannel channel = new NotificationChannel(
                CHANNEL_ID, "Lecture", NotificationManager.IMPORTANCE_LOW);
        channel.setDescription("Commandes du lecteur Onze Heure");
        channel.setShowBadge(false);
        manager.createNotificationChannel(channel);
    }

    private void createSession() {
        session = new MediaSession(this, "Onze Heure");
        session.setFlags(MediaSession.FLAG_HANDLES_MEDIA_BUTTONS | MediaSession.FLAG_HANDLES_TRANSPORT_CONTROLS);
        session.setCallback(new MediaSession.Callback() {
            @Override
            public void onPlay() {
                player.play();
            }

            @Override
            public void onPause() {
                player.pause();
            }

            @Override
            public void onSkipToNext() {
                player.next(false);
            }

            @Override
            public void onSkipToPrevious() {
                player.previous();
            }

            @Override
            public void onSeekTo(long position) {
                player.seekTo((int) position);
            }

            @Override
            public void onStop() {
                player.stop();
                stopSelf();
            }
        });
        session.setActive(true);
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        startForeground(NOTIFICATION_ID, buildNotification());
        if (intent != null && intent.getAction() != null) {
            String action = intent.getAction();
            if (ACTION_TOGGLE.equals(action)) player.toggle();
            else if (ACTION_NEXT.equals(action)) player.next(false);
            else if (ACTION_PREVIOUS.equals(action)) player.previous();
            else if (ACTION_STOP.equals(action)) {
                player.pause();
                stopSelf();
                return START_NOT_STICKY;
            }
        }
        updateNotification();
        return START_STICKY;
    }

    private PendingIntent action(String name) {
        Intent intent = new Intent(this, PlaybackService.class).setAction(name);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= 23) flags |= PendingIntent.FLAG_IMMUTABLE;
        return PendingIntent.getService(this, name.hashCode(), intent, flags);
    }

    private PendingIntent openApp() {
        Intent intent = new Intent(this, MainActivity.class);
        intent.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= 23) flags |= PendingIntent.FLAG_IMMUTABLE;
        return PendingIntent.getActivity(this, 0, intent, flags);
    }

    private Notification buildNotification() {
        Notification.Builder builder = Build.VERSION.SDK_INT >= 26
                ? new Notification.Builder(this, CHANNEL_ID)
                : new Notification.Builder(this);

        Library.Track track = player.current();
        String title = track == null ? "Onze Heure" : track.title;
        String subtitle = track == null ? "Aucune lecture" : track.artist;
        boolean playing = player.isPlaying();

        builder.setSmallIcon(R.drawable.ic_play)
                .setContentTitle(title)
                .setContentText(subtitle)
                .setSubText("Onze Heure")
                .setContentIntent(openApp())
                .setOngoing(playing)
                .setShowWhen(false)
                .setVisibility(Notification.VISIBILITY_PUBLIC)
                .addAction(new Notification.Action.Builder(
                        android.R.drawable.ic_media_previous, "Précédent", action(ACTION_PREVIOUS)).build())
                .addAction(new Notification.Action.Builder(
                        playing ? android.R.drawable.ic_media_pause : android.R.drawable.ic_media_play,
                        playing ? "Pause" : "Lecture", action(ACTION_TOGGLE)).build())
                .addAction(new Notification.Action.Builder(
                        android.R.drawable.ic_media_next, "Suivant", action(ACTION_NEXT)).build())
                .addAction(new Notification.Action.Builder(
                        android.R.drawable.ic_menu_close_clear_cancel, "Arrêter", action(ACTION_STOP)).build());

        if (track != null) {
            String coverId = track.coverKey();
            if (coverId != null) {
                final Bitmap bitmap = Api.cachedCover(coverId);
                if (bitmap != null) builder.setLargeIcon(bitmap);
            }
        }
        return builder.build();
    }

    private void updateNotification() {
        try {
            NotificationManager manager = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (manager != null) manager.notify(NOTIFICATION_ID, buildNotification());
        } catch (Exception ignored) {
            // notification refusée
        }
        updateSession();
    }

    private void updateSession() {
        if (session == null) return;
        Library.Track track = player.current();
        if (track != null) {
            MediaMetadata.Builder metadata = new MediaMetadata.Builder()
                    .putString(MediaMetadata.METADATA_KEY_TITLE, track.title)
                    .putString(MediaMetadata.METADATA_KEY_ARTIST, track.artist)
                    .putString(MediaMetadata.METADATA_KEY_ALBUM, track.album)
                    .putLong(MediaMetadata.METADATA_KEY_DURATION, player.duration());
            session.setMetadata(metadata.build());
        }
        long actions = PlaybackState.ACTION_PLAY | PlaybackState.ACTION_PAUSE
                | PlaybackState.ACTION_PLAY_PAUSE | PlaybackState.ACTION_SKIP_TO_NEXT
                | PlaybackState.ACTION_SKIP_TO_PREVIOUS | PlaybackState.ACTION_SEEK_TO
                | PlaybackState.ACTION_STOP;
        PlaybackState.Builder state = new PlaybackState.Builder()
                .setActions(actions)
                .setState(player.isPlaying() ? PlaybackState.STATE_PLAYING : PlaybackState.STATE_PAUSED,
                        player.position(), player.isPlaying() ? 1f : 0f);
        session.setPlaybackState(state.build());
    }

    @Override
    public void onPlayerState() {
        updateNotification();
    }

    @Override
    public void onPlayerProgress() {
        updateSession();
    }

    @Override
    public void onDestroy() {
        running = false;
        if (player != null) player.removeListener(this);
        if (session != null) {
            session.setActive(false);
            session.release();
            session = null;
        }
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
