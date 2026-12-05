import { el, icon, fmtTime, debounce, initials } from './util.js';
import { Lib } from './api.js';
import { session, authApi } from './auth.js';
import { store } from './store.js';
import { player } from './player.js';
import { artwork, openMenu, promptModal, toast } from './ui.js';
import { offline } from './offline.js';
import { applyTheme, cachedTheme } from './theme.js';
import * as views from './views.js';

const dom = {
  main: document.getElementById('view'),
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
  sideFoot: document.getElementById('sideFoot'),
  topbarActions: document.getElementById('topbarActions'),
  accountBtn: document.getElementById('accountBtn'),
  avatar: document.getElementById('avatar'),
  accountName: document.getElementById('accountName'),
};

/* Dernier thème connu : peint avant même la réponse du serveur. */
applyTheme(cachedTheme());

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
    case 'library': return views.libraryView(route.params);
    case 'downloads': return views.downloadsView();
    case 'album': return views.albumView(arg);
    case 'artist': return views.artistView(arg);
    case 'genre': return views.genreView(decodeURIComponent(arg || ''));
    case 'playlist': return views.playlistView(arg);
    case 'settings': return views.settingsView(route.params);
    case 'admin': return views.adminView(route.params);
    default: return views.notFoundView();
  }
}

let currentPath = '/';

function setActiveNav(route) {
  for (const link of document.querySelectorAll('.nav-item, .mtab')) {
    const target = link.dataset.route;
    const active = target === '/' ? route.path === '/' : route.path.startsWith(target);
    link.classList.toggle('active', active);
  }
  for (const link of document.querySelectorAll('.playlist-item')) {
    link.classList.toggle('active', link.getAttribute('href') === `#${route.path}`);
  }
}

function render() {
  const route = parseRoute();
  const changedPage = route.path !== currentPath;
  currentPath = route.path;

  try {
    dom.main.replaceChildren(routeNode(route));
  } catch (error) {
    console.error(error);
    dom.main.replaceChildren(views.notFoundView('Une erreur est survenue'));
  }

  setActiveNav(route);
  syncRows();

  // La barre de recherche reflète la requête affichée par la page Recherche.
  if (route.path === '/search') dom.search.value = route.params.get('q') || '';

  if (changedPage) dom.main.scrollTop = 0;

  closeSidebar();
}

/* --------------------------------------------------------------- compte ---- */

function renderAccount() {
  const user = session.user;
  if (!user) return;
  dom.avatar.textContent = initials(user.name || user.username).toUpperCase().slice(0, 2);
  dom.avatar.classList.toggle('has-photo', Boolean(user.avatar));
  dom.avatar.style.backgroundImage = user.avatar
    ? `url("/api/avatar/${user.id}?v=${user.avatar}")`
    : '';
  dom.accountName.textContent = user.name;

  const adminNav = document.getElementById('adminNav');
  if (adminNav) adminNav.hidden = user.role !== 'admin';
}

async function logout() {
  try {
    await authApi.logout();
  } catch {
    /* la session est peut-être déjà expirée */
  }
  location.href = '/login';
}

function openAccountMenu() {
  const user = session.user;
  const items = [
    { label: user ? `${user.name} · @${user.username}` : 'Compte' },
    '-',
    { label: 'Paramètres du compte', icon: 'settings', onClick: () => { location.hash = '#/settings'; } },
  ];

  if (user?.role === 'admin') {
    items.push({ label: 'Administration', icon: 'shield', onClick: () => { location.hash = '#/admin'; } });
  }

  items.push('-', { label: 'Se déconnecter', icon: 'logout', danger: true, onClick: logout });
  openMenu(dom.accountBtn, items);
}

/* ------------------------------------------------------------ bibliothèque -- */

async function boot() {
  dom.main.replaceChildren(el('div', { class: 'grid' },
    ...Array.from({ length: 8 }, () => el('div', { class: 'skeleton skeleton-art' }))));

  offline.register();

  try {
    const me = await authApi.me();
    if (!me.authenticated) {
      location.replace('/login');
      return;
    }
    session.set(me.user);
    applyTheme(me.user.theme, { persist: true });
  } catch {
    // Serveur injoignable : on reprend le dernier compte et le catalogue local.
    if (!session.restore() || !Lib.loadFromCache()) {
      location.replace('/login');
      return;
    }
    setOffline(true);
  }

  store.init(session.user.id);
  player.setVolume(store.state.volume, false);
  player.applyMuted();

  try {
    await Lib.load();
  } catch (error) {
    if (!Lib.loadFromCache()) {
      document.getElementById('view').replaceChildren(views.notFoundView('Bibliothèque indisponible'));
      toast(error.message, 'error');
      return;
    }
    setOffline(true);
    toast('Mode hors ligne : bibliothèque enregistrée');
  }

  renderAccount();
  renderPlaylists();
  renderFooter();
  render();
  syncPlayer();
  syncVolume();
  syncShuffleRepeat();
}

/* ---------------------------------------------------------------- playlists */

function renderPlaylists() {
  dom.playlists.replaceChildren();
  if (!store.state.playlists.length) {
    dom.playlists.append(el('div', { class: 'side-hint', text: 'Aucune playlist pour l’instant.' }));
    return;
  }
  for (const playlist of store.state.playlists) {
    dom.playlists.append(el('a', { class: 'playlist-item', href: `#/playlist/${playlist.id}` },
      icon('music'),
      el('span', { text: playlist.name }),
    ));
  }
  setActiveNav(parseRoute());
}

function renderFooter() {
  const stats = Lib.data?.stats || {};
  dom.sideFoot.replaceChildren(
    el('div', {}, el('span', { class: 'count', text: String(stats.tracks || 0) }), ' titres',
      ' · ', el('span', { class: 'count', text: String(stats.albums || 0) }), ' albums'),
    el('div', { text: stats.duration ? `${Math.round(stats.duration / 60)} min de musique` : 'Bibliothèque vide' }),
  );
}

/* ------------------------------------------------------------------ lecteur -- */

function syncRows() {
  const currentId = player.current?.id;
  for (const row of document.querySelectorAll('.track')) {
    const isCurrent = row.dataset.trackId === currentId;
    row.classList.toggle('is-current', isCurrent);
    row.classList.toggle('is-playing', isCurrent && player.isPlaying);
    const mini = row.querySelector('.num-play');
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
    dom.nowCover.replaceChildren(artwork(track));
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
    dom.nowCover.replaceChildren(el('span', { class: 'art-letter', text: '11' }));
    dom.nowTitle.textContent = 'Aucune lecture';
    dom.nowArtist.textContent = 'Sélectionne un titre';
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
  const buffered = player.audioBufferedEnd();
  if (buffered && duration) dom.seekBuffer.style.width = `${Math.min(1, buffered / duration) * 100}%`;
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
  dom.queueBody.replaceChildren();
  if (!player.queue.length) {
    dom.queueBody.append(el('p', { class: 'side-hint', text: 'La file est vide.' }));
    return;
  }
  player.playOrder.forEach((index) => {
    const trackId = player.queue[index];
    const track = Lib.track(trackId);
    if (!track) return;
    dom.queueBody.append(el('div', {
      class: `queue-item${index === player.pos ? ' is-current' : ''}`,
      dataset: { trackId },
      role: 'button',
      tabindex: '0',
      onclick: () => player.jumpTo(index),
    },
    el('div', { class: 'track-cover' }, artwork(track)),
    el('div', { class: 'q-meta' },
      el('div', { class: 'q-title', text: track.title }),
      el('div', { class: 'q-sub', text: track.artist }),
    ),
    el('button', {
      class: 'icon-btn icon-btn-sm',
      type: 'button',
      'aria-label': 'Retirer de la file',
      onclick: (event) => { event.stopPropagation(); player.removeFromQueue(index); renderQueue(); },
    }, icon('close')),
    ));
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

/* ------------------------------------------------------------------- shell -- */

function closeSidebar() {
  dom.sidebar.classList.remove('open');
  dom.scrim.hidden = true;
}

function openSidebar() {
  dom.sidebar.classList.add('open');
  dom.scrim.hidden = false;
}

let offlineChip = null;

function setOffline(value) {
  if (!offlineChip) return;
  offlineChip.hidden = !value;
}

function bindEvents() {
  offlineChip = el('span', { class: 'offline-chip', hidden: true },
    icon('offline'), el('span', { text: 'Hors ligne' }));
  dom.topbarActions.prepend(offlineChip);

  window.addEventListener('offline', () => setOffline(true));
  window.addEventListener('online', async () => {
    setOffline(false);
    try {
      await Lib.load();
      render();
      toast('Connexion rétablie');
    } catch {
      /* le serveur reste injoignable */
    }
  });

  window.addEventListener('hashchange', render);
  window.addEventListener('oh:refresh', render);
  window.addEventListener('oh:account', renderAccount);

  store.subscribe(() => {
    renderPlaylists();
    syncPlayer();
    syncVolume();
    syncShuffleRepeat();
  });

  dom.search.addEventListener('input', debounce(() => {
    const value = dom.search.value.trim();
    if (value) location.hash = `#/search?q=${encodeURIComponent(value)}`;
    else if (parseRoute().path === '/search') location.hash = '#/search';
  }, 240));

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
  dom.accountBtn.addEventListener('click', openAccountMenu);

  document.getElementById('newPlaylistBtn').addEventListener('click', async () => {
    const name = await promptModal({
      title: 'Nouvelle playlist',
      label: 'Nom de la playlist',
      placeholder: 'Ma playlist',
      confirmLabel: 'Créer',
    });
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
    player.resetShuffle();
    toast(store.state.shuffle ? 'Lecture aléatoire activée' : 'Lecture aléatoire désactivée');
  });

  dom.repeatBtn.addEventListener('click', () => {
    const order = ['off', 'all', 'one'];
    const next = order[(order.indexOf(store.state.repeat) + 1) % order.length];
    store.setRepeat(next);
    toast(next === 'off' ? 'Répétition désactivée' : next === 'all' ? 'Répéter la file' : 'Répéter le titre');
  });

  dom.nowLike.addEventListener('click', () => {
    const track = player.current;
    if (!track) return;
    const liked = store.toggleLike(track.id);
    toast(liked ? 'Ajouté aux titres aimés' : 'Retiré des titres aimés');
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

  player.on('change', syncPlayer);
  player.on('state', syncPlayer);
  player.on('time', syncTime);
  player.on('queue', () => { syncRows(); if (!dom.queueDrawer.hidden) renderQueue(); });
  player.on('volume', syncVolume);
  player.on('error', () => toast('Lecture impossible pour ce fichier', 'error'));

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

/* -------------------------------------------------------- mise à jour APK -- */

function showUpdateChip(info) {
  let data = info;
  if (typeof info === 'string') {
    try { data = JSON.parse(info); } catch { return; }
  }
  if (!data?.versionName) return;
  document.getElementById('updateChip')?.remove();

  const chip = el('button', {
    class: 'update-chip',
    id: 'updateChip',
    type: 'button',
    title: `Version ${data.versionName} disponible`,
    onclick: () => {
      try {
        if (window.OnzeHeureApp?.installUpdate) window.OnzeHeureApp.installUpdate();
        else window.open(data.url, '_blank');
      } catch (error) {
        console.error(error);
      }
    },
  }, icon('download'), el('span', { text: `v${data.versionName}` }));

  dom.topbarActions.prepend(chip);
}

window.onzeHeureUpdate = showUpdateChip;
window.onzeHeureToast = (message) => toast(String(message));

/* --------------------------------------------------------------------- go -- */

bindEvents();
boot();

if (window.OnzeHeureApp?.getPendingUpdate) {
  try {
    const pending = window.OnzeHeureApp.getPendingUpdate();
    if (pending) showUpdateChip(pending);
  } catch { /* pas de mise à jour */ }
}
