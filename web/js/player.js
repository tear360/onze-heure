import { Lib } from './api.js';
import { store } from './store.js';

const audio = document.getElementById('audio');

class Player {
  constructor() {
    this.queue = [];
    this.pos = -1;
    this.context = '';
    this.handlers = new Map();
    this.failed = new Set();
    this.shuffleOrder = null;

    audio.preload = 'metadata';
    audio.volume = store.state.muted ? 0 : store.state.volume;

    audio.addEventListener('timeupdate', () => this.emit('time'));
    audio.addEventListener('progress', () => this.emit('time'));
    audio.addEventListener('durationchange', () => this.emit('time'));
    audio.addEventListener('play', () => this.emit('state'));
    audio.addEventListener('pause', () => this.emit('state'));
    audio.addEventListener('ended', () => this.onEnded());
    audio.addEventListener('error', () => {
      if (!audio.src) return;
      const track = this.current;
      if (track) this.failed.add(track.id);
      this.emit('error', track);
      this.emit('state');
    });

    this.syncMediaSession();
  }

  on(event, handler) {
    if (!this.handlers.has(event)) this.handlers.set(event, new Set());
    this.handlers.get(event).add(handler);
    return () => this.handlers.get(event)?.delete(handler);
  }

  emit(event, payload) {
    for (const handler of this.handlers.get(event) || []) {
      try { handler(payload); } catch (error) { console.error(error); }
    }
  }

  get current() {
    if (this.pos < 0) return null;
    return Lib.track(this.queue[this.pos]) || null;
  }

  get isPlaying() {
    return !audio.paused && !audio.ended && Boolean(audio.src);
  }

  get time() { return audio.currentTime || 0; }
  get duration() { return Number.isFinite(audio.duration) ? audio.duration : (this.current?.duration || 0); }

  audioEl() { return audio; }

  audioBufferedEnd() {
    try {
      return audio.buffered.length ? audio.buffered.end(audio.buffered.length - 1) : 0;
    } catch {
      return 0;
    }
  }

  setQueue(trackIds, startIndex = 0, context = '', autoplay = true) {
    const ids = (trackIds || []).filter((id) => Lib.track(id));
    if (!ids.length) return;

    const sameQueue = ids.length === this.queue.length && ids.every((id, i) => id === this.queue[i]);
    this.queue = ids;
    this.context = context;
    this.shuffleOrder = null;

    if (!sameQueue || this.pos < 0) {
      this.pos = Math.min(Math.max(0, startIndex), ids.length - 1);
      this.load(true, autoplay);
    } else if (startIndex !== this.pos) {
      this.pos = Math.min(Math.max(0, startIndex), ids.length - 1);
      this.load(true, autoplay);
    } else if (autoplay && audio.paused) {
      this.resume();
    }

    this.emit('queue');
    this.emit('change');
  }

  playTracks(tracks, startIndex = 0, context = '') {
    this.setQueue(tracks.map((t) => (typeof t === 'string' ? t : t.id)), startIndex, context, true);
  }

  load(reset = false, autoplay = true) {
    const track = this.current;
    if (!track) return;

    if (reset) {
      audio.src = Lib.streamUrl(track);
      audio.currentTime = 0;
    }
    this.emit('change');
    this.syncMediaSession();
    store.addRecent(track.id);

    if (autoplay) this.resume();
    this.emit('time');
  }

  async resume() {
    try {
      await audio.play();
    } catch {
      this.emit('state');
    }
  }

  pause() { audio.pause(); }

  toggle() {
    if (!this.current) return;
    if (audio.paused) this.resume();
    else this.pause();
  }

  /* -------------------------------------------------------------- aléatoire -- */

  /** L'aléatoire est actif et il y a de quoi choisir. */
  shuffleActive() {
    return Boolean(store.state.shuffle) && this.queue.length > 1;
  }

  /** Oublie l'ordre tiré (file modifiée ou aléatoire activé/désactivé). */
  resetShuffle() {
    this.shuffleOrder = null;
  }

  /**
   * Tire un ordre de lecture : chaque titre une fois par tour, le titre en cours
   * en premier (sauf nouveau tour, pour ne pas le rejouer tout de suite).
   */
  buildShuffle(currentFirst = true) {
    const order = this.queue.map((_, index) => index);
    for (let i = order.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    if (this.pos >= 0) {
      const at = order.indexOf(this.pos);
      if (at > 0) {
        order.splice(at, 1);
        order.unshift(this.pos);
      }
      if (!currentFirst && order.length > 1) {
        const swap = 1 + Math.floor(Math.random() * (order.length - 1));
        order[0] = order[swap];
        order[swap] = this.pos;
      }
    }
    this.shuffleOrder = order;
    return order;
  }

  currentShuffle() {
    if (this.shuffleOrder && this.shuffleOrder.length === this.queue.length) return this.shuffleOrder;
    return this.buildShuffle();
  }

  /** Indices des titres dans l'ordre où ils seront lus (file d'attente). */
  get playOrder() {
    if (!this.shuffleActive()) return this.queue.map((_, index) => index);
    return this.currentShuffle().slice();
  }

  next(auto = false) {
    if (!this.queue.length) return;

    if (auto && store.state.repeat === 'one') {
      audio.currentTime = 0;
      this.resume();
      return;
    }

    const stopAtEnd = () => {
      audio.pause();
      audio.currentTime = 0;
      this.emit('change');
      this.emit('state');
    };

    let nextPos;
    if (this.shuffleActive()) {
      const order = this.currentShuffle();
      const at = order.indexOf(this.pos);
      if (at >= order.length - 1) {
        if (store.state.repeat === 'all') {
          nextPos = this.buildShuffle(false)[0];
        } else {
          stopAtEnd();
          return;
        }
      } else {
        nextPos = order[at + 1];
      }
    } else {
      nextPos = this.pos + 1;
      if (nextPos >= this.queue.length) {
        if (store.state.repeat === 'all') {
          nextPos = 0;
        } else {
          this.pos = this.queue.length - 1;
          stopAtEnd();
          return;
        }
      }
    }

    this.pos = nextPos;
    this.load(true, true);
    this.emit('queue');
  }

  previous() {
    if (!this.queue.length) return;
    if (audio.currentTime > 4) {
      audio.currentTime = 0;
      return;
    }
    let prevPos;
    if (this.shuffleActive()) {
      const order = this.currentShuffle();
      const at = order.indexOf(this.pos);
      if (at <= 0) prevPos = store.state.repeat === 'all' ? order[order.length - 1] : this.pos;
      else prevPos = order[at - 1];
    } else {
      prevPos = this.pos - 1;
      if (prevPos < 0) prevPos = store.state.repeat === 'all' ? this.queue.length - 1 : 0;
    }
    this.pos = prevPos;
    this.load(true, true);
    this.emit('queue');
  }

  jumpTo(index) {
    if (index < 0 || index >= this.queue.length) return;
    this.pos = index;
    this.load(true, true);
    this.emit('queue');
  }

  seek(seconds) {
    if (!this.current) return;
    const max = this.duration || 0;
    audio.currentTime = Math.min(Math.max(0, seconds), max || 0);
    this.emit('time');
  }

  seekRatio(ratio) {
    if (!this.current) return;
    const duration = this.duration;
    if (!duration) return;
    this.seek(duration * Math.min(1, Math.max(0, ratio)));
  }

  setVolume(value, persist = true) {
    const volume = Math.min(1, Math.max(0, value));
    audio.volume = volume;
    if (volume > 0 && audio.muted) audio.muted = false;
    if (persist) store.setVolume(volume);
    this.emit('volume');
  }

  toggleMute() {
    audio.muted = !audio.muted;
    store.setMuted(audio.muted);
    this.emit('volume');
  }

  applyMuted() {
    audio.muted = Boolean(store.state.muted);
    this.emit('volume');
  }

  onEnded() {
    this.next(true);
    this.emit('state');
  }

  removeFromQueue(index) {
    if (index < 0 || index >= this.queue.length) return;
    const wasCurrent = index === this.pos;
    this.queue.splice(index, 1);
    this.shuffleOrder = null;
    if (index < this.pos) this.pos -= 1;
    else if (wasCurrent) {
      this.pos = Math.min(this.pos, this.queue.length - 1);
      if (this.queue.length) this.load(true, this.isPlaying);
      else {
        this.pos = -1;
        audio.removeAttribute('src');
        audio.load();
      }
    }
    this.emit('queue');
    this.emit('change');
  }

  enqueue(trackIds, playNext = false) {
    const ids = [].concat(trackIds).filter((id) => Lib.track(id));
    if (!ids.length) return 0;
    this.shuffleOrder = null;
    if (playNext && this.pos >= 0) {
      this.queue.splice(this.pos + 1, 0, ...ids);
    } else {
      this.queue.push(...ids);
      if (this.pos < 0) {
        this.pos = 0;
        this.load(true, false);
      }
    }
    this.emit('queue');
    return ids.length;
  }

  syncMediaSession() {
    if (!('mediaSession' in navigator)) return;
    const track = this.current;
    if (!track) {
      navigator.mediaSession.metadata = null;
      return;
    }
    const cover = Lib.coverUrl(track);
    navigator.mediaSession.metadata = new MediaMetadata({
      title: track.title,
      artist: track.artist,
      album: track.album,
      artwork: cover ? [{ src: cover, sizes: '640x640', type: 'image/jpeg' }] : [],
    });
    navigator.mediaSession.setActionHandler('play', () => this.resume());
    navigator.mediaSession.setActionHandler('pause', () => this.pause());
    navigator.mediaSession.setActionHandler('previoustrack', () => this.previous());
    navigator.mediaSession.setActionHandler('nexttrack', () => this.next(false));
    try {
      navigator.mediaSession.setActionHandler('seekto', (details) => {
        if (typeof details.seekTime === 'number') this.seek(details.seekTime);
      });
    } catch { /* non supporté */ }
  }
}

export const player = new Player();
