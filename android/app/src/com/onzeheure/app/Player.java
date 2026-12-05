package com.onzeheure.app;

import android.content.Context;
import android.media.AudioAttributes;
import android.media.AudioManager;
import android.media.MediaPlayer;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;

import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;

/**
 * Lecteur audio natif : diffusion en continu depuis le serveur, file d'attente,
 * aléatoire, répétition et reprise de la lecture par le service de premier plan.
 */
final class Player {

    static final int REPEAT_OFF = 0;
    static final int REPEAT_ALL = 1;
    static final int REPEAT_ONE = 2;

    interface Listener {
        void onPlayerState();

        void onPlayerProgress();
    }

    private static Player instance;

    private final Context context;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final List<Listener> listeners = new ArrayList<Listener>();
    private final List<String> queue = new ArrayList<String>();
    private final List<String> history = new ArrayList<String>();

    private MediaPlayer mediaPlayer;
    private Library library;
    private String queueLabel = "";
    private int position = -1;
    private boolean prepared;
    private boolean loading;
    private boolean playWhenReady = true;
    private boolean shuffle;
    private List<Integer> shuffleOrder;
    private int repeat = REPEAT_OFF;
    private int durationMs;
    private boolean error;

    private final Runnable ticker = new Runnable() {
        @Override
        public void run() {
            notifyProgress();
            if (isPlaying()) handler.postDelayed(this, 500);
        }
    };

    private Player(Context context) {
        this.context = context.getApplicationContext();
    }

    static Player get(Context context) {
        if (instance == null) instance = new Player(context);
        return instance;
    }

    static Player peek() {
        return instance;
    }

    void setLibrary(Library value) {
        library = value;
    }

    Library library() {
        return library;
    }

    void addListener(Listener listener) {
        if (!listeners.contains(listener)) listeners.add(listener);
    }

    void removeListener(Listener listener) {
        listeners.remove(listener);
    }

    private void notifyState() {
        for (Listener listener : new ArrayList<Listener>(listeners)) listener.onPlayerState();
    }

    private void notifyProgress() {
        for (Listener listener : new ArrayList<Listener>(listeners)) listener.onPlayerProgress();
    }

    /* --------------------------------------------------------------- lecture -- */

    Library.Track current() {
        if (library == null || position < 0 || position >= queue.size()) return null;
        return library.track(queue.get(position));
    }

    boolean isPlaying() {
        return mediaPlayer != null && prepared && mediaPlayer.isPlaying();
    }

    boolean isLoading() {
        return loading;
    }

    boolean hasError() {
        return error;
    }

    int position() {
        if (mediaPlayer == null || !prepared) return 0;
        try {
            return mediaPlayer.getCurrentPosition();
        } catch (IllegalStateException ignored) {
            return 0;
        }
    }

    int duration() {
        if (durationMs > 0) return durationMs;
        Library.Track track = current();
        return track == null ? 0 : (int) track.duration * 1000;
    }

    List<String> queue() {
        return new ArrayList<String>(queue);
    }

    String queueLabel() {
        return queueLabel;
    }

    int queueIndex() {
        return position;
    }

    boolean shuffle() {
        return shuffle;
    }

    int repeat() {
        return repeat;
    }

    void setShuffle(boolean value) {
        shuffle = value;
        shuffleOrder = null;
        notifyState();
    }

    /** Indices des titres dans l'ordre de lecture (file d'attente). */
    List<Integer> playOrder() {
        List<Integer> plain = new ArrayList<Integer>();
        for (int i = 0; i < queue.size(); i++) plain.add(i);
        if (!(shuffle && queue.size() > 1)) return plain;
        return new ArrayList<Integer>(playOrderIndices());
    }

    private List<Integer> playOrderIndices() {
        if (shuffleOrder == null || shuffleOrder.size() != queue.size()) return buildShuffleOrder(true);
        return shuffleOrder;
    }

    /**
     * Tire un ordre de lecture : chaque titre une fois par tour, le titre en cours
     * en premier (sauf nouveau tour, pour ne pas le rejouer tout de suite).
     */
    private List<Integer> buildShuffleOrder(boolean currentFirst) {
        List<Integer> order = new ArrayList<Integer>();
        for (int i = 0; i < queue.size(); i++) order.add(i);
        Collections.shuffle(order);
        if (position >= 0 && position < order.size()) {
            int at = order.indexOf(position);
            if (at > 0) {
                order.remove(at);
                order.add(0, position);
            }
            if (!currentFirst && order.size() > 1) {
                int swap = 1 + (int) (Math.random() * (order.size() - 1));
                order.set(0, order.get(swap));
                order.set(swap, position);
            }
        }
        shuffleOrder = order;
        return order;
    }

    void cycleRepeat() {
        repeat = (repeat + 1) % 3;
        notifyState();
    }

    void playQueue(List<String> ids, int startIndex, String label) {
        List<String> clean = new ArrayList<String>();
        if (ids != null) {
            for (String id : ids) {
                if (id != null && !id.isEmpty()) clean.add(id);
            }
        }
        if (clean.isEmpty()) return;

        queue.clear();
        queue.addAll(clean);
        shuffleOrder = null;
        queueLabel = label == null ? "" : label;
        position = Math.max(0, Math.min(startIndex, queue.size() - 1));
        playWhenReady = true;
        loadCurrent(true);
    }

    void playTracks(List<Library.Track> tracks, int startIndex, String label) {
        List<String> ids = new ArrayList<String>();
        if (tracks != null) {
            for (Library.Track track : tracks) ids.add(track.id);
        }
        playQueue(ids, startIndex, label);
    }

    void playMix() {
        if (library == null) return;
        List<String> ids = library.libraryTrackIds();
        if (ids.isEmpty()) return;
        Collections.shuffle(ids);
        playQueue(ids, 0, "Mix de 11h");
    }

    void enqueue(List<String> ids, boolean playNext) {
        if (ids == null || ids.isEmpty()) return;
        if (position < 0) {
            playQueue(ids, 0, queueLabel);
            return;
        }
        List<String> clean = new ArrayList<String>();
        for (String id : ids) {
            if (id != null && !id.isEmpty()) clean.add(id);
        }
        if (playNext) queue.addAll(position + 1, clean);
        else queue.addAll(clean);
        shuffleOrder = null;
        notifyState();
    }

    void removeFromQueue(int index) {
        if (index < 0 || index >= queue.size()) return;
        boolean wasCurrent = index == position;
        queue.remove(index);
        shuffleOrder = null;
        if (index < position) {
            position -= 1;
        } else if (wasCurrent) {
            if (queue.isEmpty()) {
                stop();
                return;
            }
            position = Math.min(position, queue.size() - 1);
            loadCurrent(isPlaying());
        }
        notifyState();
    }

    private void loadCurrent(boolean autoplay) {
        Library.Track track = current();
        release();
        error = false;
        prepared = false;
        durationMs = track == null ? 0 : (int) track.duration * 1000;
        if (track == null) {
            notifyState();
            return;
        }

        Store.addRecent(track.id);
        loading = true;
        playWhenReady = autoplay;
        notifyState();

        try {
            mediaPlayer = new MediaPlayer();
            mediaPlayer.setAudioAttributes(new AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_MEDIA)
                    .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
                    .build());
            HashMap<String, String> headers = new HashMap<String, String>();
            String cookie = Api.cookieHeader();
            if (cookie != null && !cookie.isEmpty()) headers.put("Cookie", cookie);
            mediaPlayer.setDataSource(context, Uri.parse(Api.base() + Api.streamPath(track.id)), headers);
            mediaPlayer.setOnPreparedListener(new MediaPlayer.OnPreparedListener() {
                @Override
                public void onPrepared(MediaPlayer mp) {
                    prepared = true;
                    loading = false;
                    if (mp.getDuration() > 0) durationMs = mp.getDuration();
                    if (playWhenReady) startPlayback();
                    notifyState();
                    notifyProgress();
                }
            });
            mediaPlayer.setOnCompletionListener(new MediaPlayer.OnCompletionListener() {
                @Override
                public void onCompletion(MediaPlayer mp) {
                    next(true);
                }
            });
            mediaPlayer.setOnErrorListener(new MediaPlayer.OnErrorListener() {
                @Override
                public boolean onError(MediaPlayer mp, int what, int extra) {
                    prepared = false;
                    loading = false;
                    error = true;
                    notifyState();
                    return true;
                }
            });
            mediaPlayer.prepareAsync();
            PlaybackService.ensure(context);
        } catch (Exception failure) {
            loading = false;
            error = true;
            notifyState();
        }
    }

    private void startPlayback() {
        if (mediaPlayer == null || !prepared) return;
        try {
            mediaPlayer.start();
            playWhenReady = true;
            requestFocus();
            handler.removeCallbacks(ticker);
            handler.post(ticker);
            notifyState();
        } catch (IllegalStateException ignored) {
            error = true;
        }
    }

    void toggle() {
        if (current() == null) return;
        if (mediaPlayer == null || !prepared) {
            playWhenReady = true;
            if (mediaPlayer == null) loadCurrent(true);
            return;
        }
        if (mediaPlayer.isPlaying()) pause();
        else startPlayback();
    }

    void play() {
        if (current() == null) return;
        if (mediaPlayer == null || !prepared) {
            playWhenReady = true;
            if (mediaPlayer == null) loadCurrent(true);
            return;
        }
        startPlayback();
    }

    void pause() {
        playWhenReady = false;
        if (mediaPlayer != null && prepared) {
            try {
                mediaPlayer.pause();
            } catch (IllegalStateException ignored) {
                // déjà arrêté
            }
        }
        handler.removeCallbacks(ticker);
        notifyState();
    }

    void next(boolean automatic) {
        if (queue.isEmpty()) return;
        if (automatic && repeat == REPEAT_ONE) {
            if (mediaPlayer != null) mediaPlayer.seekTo(0);
            startPlayback();
            return;
        }
        int nextIndex;
        if (shuffle && queue.size() > 1) {
            List<Integer> order = playOrderIndices();
            int at = order.indexOf(position);
            if (at < 0) {
                order = buildShuffleOrder(true);
                at = order.indexOf(position);
            }
            if (at >= order.size() - 1) {
                if (repeat == REPEAT_ALL) {
                    nextIndex = buildShuffleOrder(false).get(0);
                } else {
                    pause();
                    if (mediaPlayer != null) mediaPlayer.seekTo(0);
                    return;
                }
            } else {
                nextIndex = order.get(at + 1);
            }
        } else {
            nextIndex = position + 1;
            if (nextIndex >= queue.size()) {
                if (repeat == REPEAT_ALL) nextIndex = 0;
                else {
                    pause();
                    if (mediaPlayer != null) mediaPlayer.seekTo(0);
                    return;
                }
            }
        }
        position = nextIndex;
        loadCurrent(true);
    }

    void previous() {
        if (queue.isEmpty()) return;
        if (position() > 4000 && mediaPlayer != null) {
            mediaPlayer.seekTo(0);
            notifyProgress();
            return;
        }
        int previousIndex;
        if (shuffle && queue.size() > 1) {
            List<Integer> order = playOrderIndices();
            int at = order.indexOf(position);
            if (at <= 0) previousIndex = repeat == REPEAT_ALL ? order.get(order.size() - 1) : position;
            else previousIndex = order.get(at - 1);
        } else {
            previousIndex = position - 1;
            if (previousIndex < 0) previousIndex = repeat == REPEAT_ALL ? queue.size() - 1 : 0;
        }
        position = previousIndex;
        loadCurrent(true);
    }

    void jumpTo(int index) {
        if (index < 0 || index >= queue.size()) return;
        position = index;
        loadCurrent(true);
    }

    void seekTo(int ms) {
        if (mediaPlayer == null || !prepared) return;
        try {
            mediaPlayer.seekTo(Math.max(0, Math.min(ms, duration())));
            notifyProgress();
        } catch (IllegalStateException ignored) {
            // rien à faire
        }
    }

    void stop() {
        handler.removeCallbacks(ticker);
        if (mediaPlayer != null && prepared) {
            try {
                mediaPlayer.stop();
            } catch (IllegalStateException ignored) {
                // déjà arrêté
            }
        }
        release();
        prepared = false;
        loading = false;
        queue.clear();
        position = -1;
        durationMs = 0;
        notifyState();
    }

    private void release() {
        if (mediaPlayer != null) {
            try {
                mediaPlayer.reset();
                mediaPlayer.release();
            } catch (Exception ignored) {
                // libération au mieux
            }
            mediaPlayer = null;
        }
    }

    private void requestFocus() {
        try {
            AudioManager manager = (AudioManager) context.getSystemService(Context.AUDIO_SERVICE);
            if (manager != null) {
                manager.requestAudioFocus(null, AudioManager.STREAM_MUSIC, AudioManager.AUDIOFOCUS_GAIN);
            }
        } catch (Exception ignored) {
            // certains appareils refusent la demande
        }
    }
}
