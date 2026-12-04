import { el, icon, fmtTime, clockLabel, gradientFor, initials, plural } from './util.js';
import { Lib } from './api.js';
import { player } from './player.js';
import { store } from './store.js';

let toastTimer = 0;

export function toast(message, iconName = 'check') {
  const host = document.getElementById('toasts');
  const node = el('div', { class: 'toast' }, icon(iconName), el('span', { text: message }));
  host.append(node);
  clearTimeout(toastTimer);
  setTimeout(() => {
    node.classList.add('out');
    setTimeout(() => node.remove(), 300);
  }, 2600);
  while (host.children.length > 3) host.firstElementChild.remove();
}

function fallbackArt(item) {
  const label = initials(item?.title || item?.name || item?.album || '?');
  return el('div', {
    class: 'art-fallback',
    style: { background: gradientFor(item?.id || label) },
    text: label,
  });
}

export function artContent(item) {
  const url = Lib.coverUrl(item);
  if (!url) return fallbackArt(item);
  const img = el('img', { src: url, alt: '', loading: 'lazy', decoding: 'async' });
  img.addEventListener('error', () => img.replaceWith(fallbackArt(item)), { once: true });
  return img;
}

export function coverBox(item, className, { round = false } = {}) {
  return el('div', { class: `${className}${round ? ' round' : ''}` }, artContent(item));
}

/* --------------------------------------------------------------- cartes -- */

export function mediaCard({ item, title, sub, href, round = false, onPlay, kind = 'card' }) {
  const play = el('button', {
    class: 'play-fab small',
    type: 'button',
    'aria-label': `Lire ${title}`,
    onclick: (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (onPlay) onPlay();
    },
  }, icon('play'));

  return el('a', { class: `card${round ? ' round' : ''}`, href: href || '#/' },
    el('div', { class: 'card-art' }, artContent(item), play),
    el('div', { class: 'card-title', text: title, title }),
    sub ? el('div', { class: 'card-sub', text: sub }) : null,
  );
}

export function albumCard(album) {
  const sub = [album.artist, String(album.year || '')].filter(Boolean).join(' · ');
  return mediaCard({
    item: album,
    title: album.title,
    sub,
    href: `#/album/${album.id}`,
    onPlay: () => player.playTracks(Lib.albumTracks(album), 0, album.title),
  });
}

export function artistCard(artist) {
  return mediaCard({
    item: artist,
    title: artist.name,
    sub: plural(artist.albumIds?.length || 0, 'album'),
    href: `#/artist/${artist.id}`,
    round: true,
    onPlay: () => player.playTracks(Lib.artistTracks(artist), 0, artist.name),
  });
}

export function trackCard(track, queue) {
  return mediaCard({
    item: track,
    title: track.title,
    sub: track.artist,
    href: `#/album/${track.albumId}`,
    onPlay: () => player.playTracks(queue, queue.findIndex((t) => t.id === track.id), 'Nouveautés'),
  });
}

export function playlistCard(playlist) {
  const tracks = playlist.trackIds.map((id) => Lib.track(id)).filter(Boolean);
  return mediaCard({
    item: { id: playlist.id, title: playlist.name },
    title: playlist.name,
    sub: plural(tracks.length, 'titre'),
    href: `#/playlist/${playlist.id}`,
    onPlay: () => player.playTracks(tracks, 0, playlist.name),
  });
}

/* --------------------------------------------------------------- titres -- */

export function likeButton(trackId, extraClass = '') {
  const liked = store.isLiked(trackId);
  const button = el('button', {
    class: `icon-btn like-btn${liked ? ' is-liked' : ''}${extraClass ? ` ${extraClass}` : ''}`,
    type: 'button',
    'aria-label': liked ? 'Retirer des titres aimés' : 'Aimer ce titre',
    'aria-pressed': String(liked),
  }, icon(liked ? 'heart-fill' : 'heart'));
  button.addEventListener('click', (event) => {
    event.preventDefault();
    event.stopPropagation();
    const nowLiked = store.toggleLike(trackId);
    button.classList.toggle('is-liked', nowLiked);
    button.setAttribute('aria-pressed', String(nowLiked));
    button.replaceChildren(icon(nowLiked ? 'heart-fill' : 'heart'));
    if (nowLiked) toast('Ajouté à tes titres aimés');
  });
  return button;
}

export function trackMenuButton(track) {
  const button = el('button', {
    class: 'icon-btn',
    type: 'button',
    'aria-label': 'Plus d’options',
  }, icon('dots'));
  button.addEventListener('click', (event) => {
    event.preventDefault();
    event.stopPropagation();
    openTrackMenu(button, track);
  });
  return button;
}

export function openTrackMenu(anchor, track) {
  const playlistItems = store.state.playlists.length
    ? store.state.playlists.map((playlist) => ({
      label: playlist.name,
      icon: 'plus',
      onClick: () => {
        store.addToPlaylist(playlist.id, track.id);
        toast(`Ajouté à « ${playlist.name} »`);
      },
    }))
    : [{ label: 'Aucune playlist pour l’instant', onClick: () => {} }];

  openMenu(anchor, [
    { label: store.isLiked(track.id) ? 'Retirer des titres aimés' : 'Aimer', icon: 'heart', onClick: () => { store.toggleLike(track.id); refreshLikes(); } },
    { label: 'Lire ensuite', icon: 'queue', onClick: () => { player.enqueue([track.id], true); toast('Sera lu juste après'); } },
    { label: 'Ajouter à la file', icon: 'queue', onClick: () => { player.enqueue([track.id]); toast('Ajouté à la file'); } },
    '-',
    { label: 'Ajouter à une playlist', icon: 'plus', onClick: () => {
      openMenu(anchor, [
        { label: 'Nouvelle playlist…', icon: 'plus', onClick: () => {
          const name = window.prompt('Nom de la playlist', `${track.title} & co`);
          if (!name) return;
          const playlist = store.createPlaylist(name, [track.id]);
          location.hash = `#/playlist/${playlist.id}`;
        } },
        '-',
        ...playlistItems,
      ]);
    } },
    { label: 'Voir l’album', icon: 'music', onClick: () => { location.hash = `#/album/${track.albumId}`; } },
    '-',
    { label: 'Copier le lien', icon: 'external', onClick: async () => {
      const url = `${location.origin}/#/album/${track.albumId}`;
      try {
        await navigator.clipboard.writeText(url);
        toast('Lien copié');
      } catch {
        toast('Copie impossible', 'close');
      }
    } },
  ]);
}

function refreshLikes() {
  for (const button of document.querySelectorAll('.like-btn')) {
    const row = button.closest('[data-track-id]');
    if (!row) continue;
    const liked = store.isLiked(row.dataset.trackId);
    button.classList.toggle('is-liked', liked);
    button.replaceChildren(icon(liked ? 'heart-fill' : 'heart'));
  }
}

function artistLink(track) {
  return el('a', {
    class: 'tr-artist',
    href: `#/artist/${track.artistId}`,
    text: track.artist,
    onclick: (event) => event.stopPropagation(),
  });
}

export function trackRow(track, index, context = {}) {
  const ids = context.ids || Lib.allTracks().map((t) => t.id);
  const row = el('div', {
    class: 'tr',
    role: 'button',
    tabindex: '0',
    'aria-label': `Lire ${track.title} de ${track.artist}`,
    dataset: { trackId: track.id, index: String(index) },
  },
  el('div', { class: 'tr-num' },
    el('span', { class: 'num', text: clockLabel(index) }),
    el('span', { class: 'mini-play' }, icon('play')),
  ),
  el('div', { class: 'tr-main' },
    coverBox(track, 'tr-cover'),
    el('div', { class: 'tr-text' },
      el('span', { class: 'tr-title', text: track.title }),
      el('span', { class: 'tr-sub' }, artistLink(track)),
    ),
  ),
  el('a', {
    class: 'tr-album',
    href: `#/album/${track.albumId}`,
    text: track.album,
    onclick: (event) => event.stopPropagation(),
  }),
  el('span', { class: 'tr-time', text: fmtTime(track.duration) }),
  el('div', { class: 'tr-tools' }, likeButton(track.id), trackMenuButton(track)),
  );

  const start = () => player.setQueue(ids, index, context.label || '');
  row.addEventListener('click', start);
  row.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      start();
    }
  });
  return row;
}

export function trackList(tracks, context = {}) {
  const ids = context.ids || tracks.map((t) => t.id);
  const wrap = el('div', { class: 'tracklist' });
  if (context.showHead !== false) {
    wrap.append(el('div', { class: 'tracklist-head' },
      el('span', { text: '#' }),
      el('span', { text: 'Titre' }),
      el('span', { class: 'c-album', text: 'Album' }),
      el('span', { class: 'c-time', text: 'Durée' }),
      el('span', { text: '' }),
    ));
  }
  tracks.forEach((track, index) => {
    wrap.append(trackRow(track, index, { ...context, ids }));
  });
  return wrap;
}

/* -------------------------------------------------------------- en-têtes -- */

export function pageHead({ kind, title, item, round = false, artist, meta = [], desc, actions = [], gradient }) {
  const metaNode = el('div', { class: 'page-stats' });
  meta.filter(Boolean).forEach((part, index) => {
    if (index > 0) metaNode.append(el('span', { class: 'sep', text: '·' }));
    metaNode.append(part instanceof Node ? part : el('span', { text: String(part) }));
  });

  return el('header', {
    class: 'page-head',
    style: gradient ? { '--head-bg': gradient } : undefined,
  },
  coverBox(item, 'page-art', { round }),
  el('div', { class: 'page-meta' },
    el('span', { class: 'page-kind', text: kind }),
    el('h1', { class: 'page-title', text: title }),
    desc ? el('p', { class: 'page-desc', text: desc }) : null,
    meta.length ? metaNode : null,
    actions.length ? el('div', { class: 'page-actions' }, ...actions) : null,
  ),
  );
}

export function sectionEntry(title, { sub, href, linkLabel = 'Tout voir' } = {}, content) {
  return el('section', { class: 'section' },
    el('div', { class: 'section-head' },
      el('div', {},
        el('h2', { text: title }),
        sub ? el('div', { class: 'sub', text: sub }) : null,
      ),
      href ? el('a', { class: 'link', href, text: linkLabel }) : null,
    ),
    content,
  );
}

export function emptyState({ iconName = 'music', title, text, action }) {
  return el('div', { class: 'empty' },
    icon(iconName),
    el('h3', { text: title }),
    text ? el('p', { html: text }) : null,
    action || null,
  );
}

/* --------------------------------------------------------------- menu ---- */

export function openMenu(anchor, items) {
  const layer = document.getElementById('popoverLayer');
  layer.hidden = false;
  layer.replaceChildren();

  const menu = el('div', { class: 'menu', role: 'menu' });
  for (const item of items) {
    if (item === '-') {
      menu.append(el('div', { class: 'menu-sep' }));
      continue;
    }
    if (item.label && !item.onClick) {
      menu.append(el('div', { class: 'menu-label', text: item.label }));
      continue;
    }
    const button = el('button', { type: 'button', role: 'menuitem' },
      item.icon ? icon(item.icon) : null,
      el('span', { text: item.label }),
    );
    button.addEventListener('click', () => {
      close();
      item.onClick?.();
    });
    menu.append(button);
  }

  layer.append(menu);

  const rect = anchor.getBoundingClientRect();
  const menuRect = menu.getBoundingClientRect();
  let left = Math.min(rect.left, window.innerWidth - menuRect.width - 12);
  let top = rect.bottom + 6;
  if (top + menuRect.height > window.innerHeight - 12) {
    top = Math.max(12, rect.top - menuRect.height - 6);
  }
  menu.style.left = `${Math.max(12, left)}px`;
  menu.style.top = `${top}px`;

  const close = () => {
    layer.hidden = true;
    layer.replaceChildren();
    document.removeEventListener('keydown', onKey);
    layer.removeEventListener('click', onLayer);
  };
  const onKey = (event) => { if (event.key === 'Escape') close(); };
  const onLayer = (event) => { if (event.target === layer) close(); };
  document.addEventListener('keydown', onKey);
  layer.addEventListener('click', onLayer);
}

/* ------------------------------------------------------- icône horloge --- */

export function clockFace(size = 200) {
  const ticks = Array.from({ length: 12 }, (_, i) => {
    const angle = i * 30;
    return `<line class="tick" x1="100" y1="14" x2="100" y2="${i % 3 === 0 ? 25 : 20}" transform="rotate(${angle} 100 100)"/>`;
  }).join('');

  return el('div', {
    class: 'hero-clock',
    'aria-hidden': 'true',
    html: `<svg viewBox="0 0 200 200">
      <circle cx="100" cy="100" r="88" fill="none" stroke="currentColor" stroke-width="1.6" opacity=".45"/>
      ${ticks}
      <path class="hand-h" d="M100 100 L69.5 47.2" stroke-linecap="round"/>
      <path class="hand-m" d="M100 100 L100 30" stroke-linecap="round"/>
      <path class="hand-s" d="M100 100 L100 22" stroke-linecap="round"/>
      <circle cx="100" cy="100" r="4" fill="currentColor" stroke="none"/>
    </svg>`,
  });
}
