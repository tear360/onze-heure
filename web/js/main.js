import { el, icon, fmtTime, debounce } from './util.js';
import { Lib } from './api.js';
import { store } from './store.js';
import { player } from './player.js';
import { artContent, toast } from './ui.js';
import * as views from './views.js';

const dom = {
  main: document.getElementById('main'),
  view: document.getElementById('view'),
  player: document.getElementById('player'),
  nowCover: document.getElementById('nowCover'),
  nowTitle: document.getElementById('nowTitle'),
  nowArtist: document.getElementById('nowArtist'),
  nowLike: document.getElementById('nowLike'),
  playBtn: document.getElementById('playBtn'),
  prevBtn: document.getElementById('prevBtn'),
  nextBtn: document.getElementById('nextBtn'),
  shuffleBtn: document.getElementById('shuffleBtn'),
  repeatBtn: document.getElementById('repeatBtn'),
  seekTrack: document.getElementById('seekTrack'),
  seekFill: document.getElementById('seekFill'),
  seekBuffer: document.getElementById('seekBuffer'),
  tCur: document.getElementById('tCur'),
  tDur: document.getElementById('tDur'),
  volTrack: document.getElementById('volTrack'),
  volFill: document.getElementById('volFill'),
  muteBtn: document.getElementById('muteBtn'),
  queueBtn: document.getElementById('queueBtn'),
  queueDrawer: document.getElementById('queueDrawer'),
  queueBody: document.getElementById('queueBody'),
  closeQueue: document.getElementById('closeQueue'),
  search: document.getElementById('search'),
  sidebar: document.getElementById('sidebar'),
  scrim: document.getElementById('scrim'),
  menuBtn: document.getElementById('menuBtn'),
  sidebarClose: document.getElementById('sidebarClose'),
  playlists: document.getElementById('playlists'),
  sidebarFoot: document.getElementById('sidebarFoot'),
  topbarRight: document.getElementById('topbarRight'),
  toasts: document.getElementById('toasts'),
};

/* ------------------------------------------------------------------ route -- */

function parseRoute() {
  const raw = (location.hash || '').replace(/^#/, '') || '/';
  const [pathPart, queryPart] = raw.split('?');
  const parts = pathPart.split('/').filter(Boolean);
  const params = new URLSearchParams(queryPart || '');
  return { parts, params, path: `/${parts.join('/')}` };
}

function routeNode(route) {
  const [head, arg] = route.parts;
  switch (head) {
    case undefined: return views.homeView();
    case 'search': return views.searchView(route.params);
    case 'mix': return views.mixView();
    case 'liked': return views.likedView();
    case 'library': return views.libraryView();
    case 'album': return views.albumView(arg);
    case 'artist': return views.artistView(arg);
    case 'genre': return views.genreView(decodeURIComponent(arg || ''));
    case 'playlist': return views.playlistView(arg);
    default: return views.notFoundView();
  }
}

let currentPath = '/';

function setActiveNav(route) {
  for (const link of document.querySelectorAll('.nav-item')) {
    const target = link.dataset.route;
    const active = target === '/' ? route.path === '/' : route.path.startsWith(target);
    link.classList.toggle('active', active);
  }
  for (const link of document.querySelectorAll('.playlist-link')) {
    link.classList.toggle('active', link.getAttribute('href') === `#${route.path}` && route.path !== '/');
  }
}

function render() {
  const route = parseRoute();
  const changedPage = route.path !== currentPath;
  currentPath = route.path;

  try {
    dom.view.replaceChildren(routeNode(route));
  } catch (error) {
    console.error(error);
    dom.view.replaceChildren(views.notFoundView('Une erreur est survenue'));
  }

  setActiveNav(route);
  syncRows();

  if (changedPage) dom.main.scrollTop = 0;

  if (route.path === '/search') {
    const query = route.params.get('q') || '';
    if (document.activeElement !== dom.search) dom.search.value = query;
  }
  closeSidebar();
}

/* -------------------------------------------------------------- bibliothèque */

function skeleton() {
  const grid = el('div', { class: 'grid' },
    ...Array.from({ length: 8 }, () => el('div', { class: 'skeleton skeleton-card' })));
  dom.view.replaceChildren(grid);
}

async function boot() {
  skeleton();
  try {
    await Lib.load();
  } catch (error) {
    console.error(error);
    renderOffline(error);
    return;
  }
  renderPlaylists();
  renderFooter();
  render();
  syncPlayer();
  syncVolume();
  syncShuffleRepeat();
  if (Lib.data.stats?.tracks > 0) {
    document.title = `Onze Heure — ${Lib.data.stats.tracks} titres`;
  }
}

function renderOffline(error) {
  dom.view.replaceChildren(el('div', { class: 'empty' },
    icon('music'),
    el('h3', { text: 'Serveur injoignable' }),
    el('p', { text: `Impossible de charger la bibliothèque (${error.message}). Vérifie que le serveur Onze Heure tourne, puis réessaie.` }),
    el('button', {
      class: 'btn btn-primary',
      type: 'button',
      onclick: () => boot(),
    }, el('span', { text: 'Réessayer' })),
  ));
}

/* ---------------------------------------------------------------- playlists */

function renderPlaylists() {
  dom.playlists.replaceChildren();
  if (!store.state.playlists.length) {
    dom.playlists.append(el('div', { class: 'playlist-empty', text: 'Aucune playlist. Clique sur + pour en créer une.' }));
    return;
  }
  for (const playlist of store.state.playlists) {
    dom.playlists.append(el('a', {
      class: 'playlist-link',
      href: `#/playlist/${playlist.id}`,
    }, el('span', { class: 'dot' }), el('span', { text: playlist.name })));
  }
  setActiveNav(parseRoute());
}

function renderFooter() {
  const stats = Lib.data?.stats || {};
  dom.sidebarFoot.replaceChildren(
    el('div', {}, el('span', { class: 'count', text: String(stats.tracks || 0) }), ' titres · ',
      el('span', { class: 'count', text: String(stats.albums || 0) }), ' albums'),
    el('div', { text: `Serveur local · ${Lib.data?.generatedAt ? new Date(Lib.data.generatedAt).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) : '—'}` }),
  );
}

/* ------------------------------------------------------------------ player -- */

function syncRows() {
  const currentId = player.current?.id;
  for (const row of document.querySelectorAll('.tr')) {
    const isCurrent = row.dataset.trackId === currentId;
    row.classList.toggle('is-current', isCurrent);
    row.classList.toggle('is-playing', isCurrent && player.isPlaying);
    const mini = row.querySelector('.mini-play');
    if (mini) mini.replaceChildren(icon(isCurrent && player.isPlaying ? 'pause' : 'play'));
  }
  for (const item of document.querySelectorAll('.queue-item')) {
    item.classList.toggle('is-current', item.dataset.trackId === currentId);
  }
}

function syncPlayer() {
  const track = player.current;
  const playing = player.isPlaying;
  dom.player.dataset.state = track ? (playing ? 'playing' : 'paused') : 'idle';

  if (track) {
    dom.nowCover.replaceChildren(artContent(track));
    dom.nowTitle.textContent = track.title;
    dom.nowArtist.textContent = track.artist;
    dom.nowTitle.onclick = () => { location.hash = `#/album/${track.albumId}`; };
    dom.nowArtist.onclick = () => { location.hash = `#/artist/${track.artistId}`; };
    dom.nowLike.disabled = false;
    const liked = store.isLiked(track.id);
    dom.nowLike.classList.toggle('is-liked', liked);
    dom.nowLike.replaceChildren(icon(liked ? 'heart-fill' : 'heart'));
    dom.playBtn.replaceChildren(icon(playing ? 'pause' : 'play'));
    dom.playBtn.setAttribute('aria-label', playing ? 'Mettre en pause' : 'Lecture');
    if ('mediaSession' in navigator) navigator.mediaSession.playbackState = playing ? 'playing' : 'paused';
  } else {
    dom.nowCover.replaceChildren(el('div', { class: 'art-fallback', text: '11' }));
    dom.nowTitle.textContent = 'Rien en lecture';
    dom.nowArtist.textContent = 'Choisis un titre';
    dom.nowLike.disabled = true;
    dom.nowLike.classList.remove('is-liked');
    dom.playBtn.replaceChildren(icon('play'));
  }
  syncRows();
  syncTime();
}

function syncTime() {
  const duration = player.duration || 0;
  const time = player.time || 0;
  const ratio = duration ? Math.min(1, time / duration) : 0;
  dom.seekFill.style.width = `${ratio * 100}%`;
  dom.seekTrack.setAttribute('aria-valuenow', String(Math.round(ratio * 100)));
  dom.tCur.textContent = fmtTime(time);
  dom.tDur.textContent = fmtTime(duration);

  try {
    const buffered = player.audioBufferedEnd?.();
    if (buffered && duration) dom.seekBuffer.style.width = `${Math.min(1, buffered / duration) * 100}%`;
  } catch { /* noop */ }
}

function syncVolume() {
  const volume = store.state.muted ? 0 : store.state.volume;
  dom.volFill.style.width = `${volume * 100}%`;
  dom.volTrack.setAttribute('aria-valuenow', String(Math.round(volume * 100)));
  dom.muteBtn.replaceChildren(icon(volume === 0 ? 'volume-mute' : 'volume'));
}

function syncShuffleRepeat() {
  const { shuffle, repeat } = store.state;
  dom.shuffleBtn.classList.toggle('is-on', shuffle);
  dom.shuffleBtn.setAttribute('aria-pressed', String(shuffle));
  dom.repeatBtn.classList.toggle('is-on', repeat !== 'off');
  dom.repeatBtn.setAttribute('aria-pressed', String(repeat !== 'off'));
  dom.repeatBtn.replaceChildren(icon(repeat === 'one' ? 'repeat-one' : 'repeat'));
}

function renderQueue() {
  const queue = player.queue;
  dom.queueBody.replaceChildren();
  if (!queue.length) {
    dom.queueBody.append(el('div', { class: 'playlist-empty', text: 'La file est vide.' }));
    return;
  }
  queue.forEach((trackId, index) => {
    const track = Lib.track(trackId);
    if (!track) return;
    const item = el('div', {
      class: `queue-item${index === player.pos ? ' is-current' : ''}`,
      dataset: { trackId },
      role: 'button',
      tabindex: '0',
      onclick: () => player.jumpTo(index),
    },
    el('div', { class: 'tr-cover' }, artContent(track)),
    el('div', { class: 'q-meta' },
      el('div', { class: 'q-title', text: track.title }),
      el('div', { class: 'q-sub', text: track.artist }),
    ),
    el('button', {
      class: 'icon-btn',
      type: 'button',
      'aria-label': 'Retirer de la file',
      onclick: (event) => { event.stopPropagation(); player.removeFromQueue(index); renderQueue(); },
    }, icon('close')),
    );
    dom.queueBody.append(item);
  });
}

/* ---------------------------------------------------------------- sliders -- */

function sliderRatio(element, event) {
  const rect = element.getBoundingClientRect();
  return Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
}

function bindSlider(element, onChange) {
  let dragging = false;
  element.addEventListener('pointerdown', (event) => {
    dragging = true;
    element.setPointerCapture?.(event.pointerId);
    onChange(sliderRatio(element, event));
  });
  element.addEventListener('pointermove', (event) => {
    if (dragging) onChange(sliderRatio(element, event));
  });
  const stop = () => { dragging = false; };
  element.addEventListener('pointerup', stop);
  element.addEventListener('pointercancel', stop);
  element.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      event.preventDefault();
      const step = event.key === 'ArrowRight' ? 0.05 : -0.05;
      const base = Number(element.getAttribute('aria-valuenow') || 0) / 100;
      onChange(Math.min(1, Math.max(0, base + step)));
    }
  });
}

/* ------------------------------------------------------------------- boot --- */

function closeSidebar() {
  dom.sidebar.classList.remove('open');
  dom.scrim.hidden = true;
}

function openSidebar() {
  dom.sidebar.classList.add('open');
  dom.scrim.hidden = false;
}

function bindEvents() {
  window.addEventListener('hashchange', render);
  window.addEventListener('oh:refresh', render);

  window.addEventListener('storage', (event) => {
    if (event.key === 'onzeheure.v1') {
      renderPlaylists();
      syncPlayer();
    }
  });

  store.subscribe(() => {
    renderPlaylists();
    syncPlayer();
    syncVolume();
    syncShuffleRepeat();
  });

  dom.search.addEventListener('input', debounce(() => {
    const value = dom.search.value.trim();
    if (value) {
      location.hash = `#/search?q=${encodeURIComponent(value)}`;
    } else if (parseRoute().path === '/search') {
      location.hash = '#/search';
    }
  }, 220));

  dom.search.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      store.addSearch(dom.search.value);
      return;
    }
    if (event.key === 'Escape') {
      dom.search.value = '';
      dom.search.blur();
      location.hash = '#/';
    }
  });

  document.getElementById('backBtn').addEventListener('click', () => history.back());
  document.getElementById('forwardBtn').addEventListener('click', () => history.forward());
  dom.menuBtn.addEventListener('click', openSidebar);
  dom.sidebarClose.addEventListener('click', closeSidebar);
  dom.scrim.addEventListener('click', closeSidebar);

  document.getElementById('newPlaylistBtn').addEventListener('click', () => {
    const name = window.prompt('Nom de la playlist', 'Ma playlist');
    if (!name) return;
    const playlist = store.createPlaylist(name);
    renderPlaylists();
    location.hash = `#/playlist/${playlist.id}`;
    toast('Playlist créée');
  });

  dom.playBtn.addEventListener('click', () => player.toggle());
  dom.prevBtn.addEventListener('click', () => player.previous());
  dom.nextBtn.addEventListener('click', () => player.next(false));

  dom.shuffleBtn.addEventListener('click', () => {
    store.setShuffle(!store.state.shuffle);
    toast(store.state.shuffle ? 'Aléatoire activé' : 'Aléatoire désactivé', 'shuffle');
  });

  dom.repeatBtn.addEventListener('click', () => {
    const order = ['off', 'all', 'one'];
    const next = order[(order.indexOf(store.state.repeat) + 1) % order.length];
    store.setRepeat(next);
    toast(next === 'off' ? 'Répétition désactivée' : next === 'all' ? 'Répéter la file' : 'Répéter le titre', 'repeat');
  });

  dom.nowLike.addEventListener('click', () => {
    const track = player.current;
    if (!track) return;
    const liked = store.toggleLike(track.id);
    toast(liked ? 'Ajouté à tes titres aimés' : 'Retiré des titres aimés', 'heart');
    syncPlayer();
  });

  dom.muteBtn.addEventListener('click', () => player.toggleMute());
  dom.queueBtn.addEventListener('click', () => {
    renderQueue();
    dom.queueDrawer.hidden = false;
  });
  dom.closeQueue.addEventListener('click', () => { dom.queueDrawer.hidden = true; });

  bindSlider(dom.seekTrack, (ratio) => player.seekRatio(ratio));
  bindSlider(dom.volTrack, (ratio) => player.setVolume(ratio));

  player.setVolume(store.state.volume, false);
  player.audioEl().muted = store.state.muted;

  player.on('change', syncPlayer);
  player.on('state', syncPlayer);
  player.on('time', syncTime);
  player.on('queue', () => { syncRows(); if (!dom.queueDrawer.hidden) renderQueue(); });
  player.on('volume', syncVolume);
  player.on('error', () => toast('Lecture impossible pour ce fichier', 'close'));

  document.addEventListener('keydown', (event) => {
    const active = document.activeElement;
    const typing = active && (/^(input|textarea|select)$/i.test(active.tagName) || active.isContentEditable);

    if (event.key === '/' && !typing) {
      event.preventDefault();
      dom.search.focus();
      dom.search.select();
      return;
    }
    if (typing) return;

    switch (event.code) {
      case 'Space':
        event.preventDefault();
        player.toggle();
        break;
      case 'ArrowRight':
        if (event.shiftKey) player.next(false);
        else player.seek(player.time + 5);
        break;
      case 'ArrowLeft':
        if (event.shiftKey) player.previous();
        else player.seek(player.time - 5);
        break;
      case 'ArrowUp':
        event.preventDefault();
        player.setVolume(store.state.volume + 0.05);
        break;
      case 'ArrowDown':
        event.preventDefault();
        player.setVolume(store.state.volume - 0.05);
        break;
      case 'KeyM':
        player.toggleMute();
        break;
      case 'Escape':
        dom.queueDrawer.hidden = true;
        break;
      default:
        break;
    }
  });
}

/* ------------------------------------------------------- mise à jour APK --- */

function showUpdateChip(info) {
  const data = typeof info === 'string' ? safeParse(info) : info;
  if (!data || !data.versionName) return;
  const existing = document.getElementById('updateChip');
  if (existing) existing.remove();

  const chip = el('button', {
    class: 'update-chip',
    id: 'updateChip',
    type: 'button',
    title: `Version ${data.versionName} disponible`,
    onclick: () => {
      try {
        if (window.OnzeHeureApp && window.OnzeHeureApp.installUpdate) window.OnzeHeureApp.installUpdate();
        else window.open(data.url, '_blank');
      } catch (error) {
        console.error(error);
      }
    },
  }, icon('download'), el('span', { text: `v${data.versionName}` }));

  dom.topbarRight.append(chip);
}

function safeParse(value) {
  try { return JSON.parse(value); } catch { return null; }
}

window.onzeHeureUpdate = showUpdateChip;
window.onzeHeureToast = (message) => toast(String(message), 'download');

/* --------------------------------------------------------------------- go -- */

bindEvents();
renderPlaylists();
renderFooter();
boot();

if (window.OnzeHeureApp && window.OnzeHeureApp.getPendingUpdate) {
  try {
    const pending = window.OnzeHeureApp.getPendingUpdate();
    if (pending) showUpdateChip(pending);
  } catch { /* pas de mise à jour */ }
}
