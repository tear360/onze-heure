import { el, icon, fmtTime, initials, plural } from './util.js';
import { Lib } from './api.js';
import { player } from './player.js';
import { store } from './store.js';
import { offline, formatBytes } from './offline.js';

/* ------------------------------------------------------------ couvertures -- */

function letterArt(item) {
  const label = initials(item?.title || item?.name || item?.album || '?');
  return el('span', { class: 'art-letter', text: label });
}

export function artwork(item) {
  const url = Lib.coverUrl(item);
  if (!url) return letterArt(item);
  const img = el('img', { src: url, alt: '', loading: 'lazy', decoding: 'async' });
  // Le serveur peut télécharger la pochette juste après la première demande :
  // quelques tentatives espacées évitent un trou définitif dans la grille.
  const delays = [800, 2000, 4000];
  let attempt = 0;
  img.addEventListener('error', () => {
    if (attempt < delays.length) {
      const wait = delays[attempt];
      attempt += 1;
      window.setTimeout(() => {
        if (!img.isConnected) return;
        img.src = `${url}${url.includes('?') ? '&' : '?'}retry=${attempt}`;
      }, wait);
      return;
    }
    img.replaceWith(letterArt(item));
  });
  return img;
}

export function cover(item, className, { round = false } = {}) {
  return el('div', { class: `${className}${round ? ' round' : ''}` }, artwork(item));
}

export function mosaicCover(playlist, className = 'page-cover') {
  const tracks = (playlist.trackIds || []).slice(0, 4).map((id) => Lib.track(id)).filter(Boolean);
  if (!tracks.length) {
    return el('div', { class: className }, el('span', { class: 'art-letter lg', text: initials(playlist.name) }));
  }
  const cells = tracks.map((track, index) => el('div', { class: 'mosaic-cell' }, artwork(track)));
  while (cells.length < 4) cells.push(el('div', { class: 'mosaic-cell' }, el('span', { class: 'art-letter', text: '·' })));
  return el('div', { class: className }, el('div', { class: 'mosaic' }, ...cells));
}

/* ----------------------------------------------------------------- cartes -- */

export function mediaCard({ item, title, sub, href, round = false, onPlay }) {
  const play = el('button', {
    class: 'play-fab play-fab-sm card-play',
    type: 'button',
    'aria-label': `Lire ${title}`,
    onclick: (event) => {
      event.preventDefault();
      event.stopPropagation();
      onPlay?.();
    },
  }, icon('play'));

  return el('a', { class: `card${round ? ' round' : ''}`, href: href || '#/' },
    el('div', { class: 'card-art' }, artwork(item), play),
    el('div', { class: 'card-title', text: title, title }),
    sub ? el('div', { class: 'card-sub', text: sub, title: sub }) : null,
  );
}

export function albumCard(album) {
  return mediaCard({
    item: album,
    title: album.title,
    sub: [album.artist, album.year || null].filter(Boolean).join(' · '),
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
    onPlay: () => player.playTracks(queue, queue.findIndex((t) => t.id === track.id), 'Reprendre l’écoute'),
  });
}

export function playlistCard(playlist) {
  const tracks = (playlist.trackIds || []).map((id) => Lib.track(id)).filter(Boolean);
  const coverItem = tracks.find((track) => track.hasCover) || tracks[0] || { id: playlist.id, title: playlist.name };
  return mediaCard({
    item: coverItem,
    title: playlist.name,
    sub: plural(tracks.length, 'titre'),
    href: `#/playlist/${playlist.id}`,
    onPlay: () => player.playTracks(tracks, 0, playlist.name),
  });
}

/* ------------------------------------------------------------------ titres -- */

export function likeButton(trackId, className = '') {
  const liked = store.isLiked(trackId);
  const button = el('button', {
    class: `icon-btn like-btn${liked ? ' is-liked' : ''}${className ? ` ${className}` : ''}`,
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
    if (nowLiked) toast('Ajouté aux titres aimés');
  });
  return button;
}

export function trackMenuButton(track, options = {}) {
  const button = el('button', {
    class: 'icon-btn',
    type: 'button',
    'aria-label': 'Options du titre',
  }, icon('dots'));
  button.addEventListener('click', (event) => {
    event.preventDefault();
    event.stopPropagation();
    openTrackMenu(button, track, options);
  });
  return button;
}

export function openTrackMenu(anchor, track, options = {}) {
  const playlistItems = store.state.playlists.length
    ? store.state.playlists.map((playlist) => ({
      label: playlist.name,
      icon: 'plus',
      onClick: () => {
        store.addToPlaylist(playlist.id, track.id);
        toast(`Ajouté à « ${playlist.name} »`);
      },
    }))
    : [{ label: 'Aucune playlist', onClick: () => {} }];

  const items = [
    {
      label: store.isLiked(track.id) ? 'Retirer des titres aimés' : 'Aimer',
      icon: 'heart',
      onClick: () => {
        store.toggleLike(track.id);
        refresh();
      },
    },
    {
      label: Lib.inLibrary(track.id) ? 'Retirer de ma bibliothèque' : 'Ajouter à ma bibliothèque',
      icon: Lib.inLibrary(track.id) ? 'check' : 'plus',
      onClick: async () => {
        const inside = Lib.inLibrary(track.id);
        await Lib.setLibrary({ trackId: track.id }, !inside);
        toast(!inside ? 'Ajouté à ta bibliothèque' : 'Retiré de ta bibliothèque');
        window.dispatchEvent(new Event('oh:refresh'));
      },
    },
    { label: 'Lire ensuite', icon: 'queue', onClick: () => { player.enqueue([track.id], true); toast('Sera lu juste après'); } },
    { label: 'Ajouter à la file', icon: 'queue', onClick: () => { player.enqueue([track.id]); toast('Ajouté à la file'); } },
    { label: 'Paroles', icon: 'lyrics', onClick: () => openLyrics(track) },
    offline.has(track.id)
      ? { label: 'Supprimer le téléchargement', icon: 'trash', onClick: () => removeDownload(track) }
      : { label: 'Télécharger pour hors ligne', icon: 'download', onClick: () => downloadTrack(track) },
    !track.hasCover
      ? { label: 'Chercher une pochette en ligne', icon: 'image', onClick: () => searchCover(track) }
      : null,
    '-',
    {
      label: 'Ajouter à une playlist',
      icon: 'plus',
      onClick: () => {
        openMenu(anchor, [
          {
            label: 'Nouvelle playlist…',
            icon: 'plus',
            onClick: async () => {
              const name = await promptModal({
                title: 'Nouvelle playlist',
                label: 'Nom de la playlist',
                value: track.title,
                confirmLabel: 'Créer',
              });
              if (!name) return;
              const playlist = store.createPlaylist(name, [track.id]);
              location.hash = `#/playlist/${playlist.id}`;
            },
          },
          '-',
          ...playlistItems,
        ]);
      },
    },
    { label: 'Voir l’album', icon: 'album', onClick: () => { location.hash = `#/album/${track.albumId}`; } },
    '-',
    {
      label: 'Copier le lien',
      icon: 'external',
      onClick: async () => {
        try {
          await navigator.clipboard.writeText(`${location.origin}/#/album/${track.albumId}`);
          toast('Lien copié');
        } catch {
          toast('Copie impossible', 'error');
        }
      },
    },
  ];

  if (options.removeFromPlaylist) {
    items.unshift({
      label: 'Retirer de la playlist',
      icon: 'trash',
      danger: true,
      onClick: () => {
        store.removeFromPlaylist(options.removeFromPlaylist, track.id);
        refresh();
      },
    });
    items.splice(1, 0, '-');
  }

  openMenu(anchor, items.filter(Boolean));
}

function stripLrc(text) {
  return String(text || '')
    .split('\n')
    .map((line) => line.replace(/^\s*\[\d{1,2}:\d{2}(?:[.:]\d{1,3})?\]\s*/, ''))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Affiche les paroles d'un titre, récupérées et mises en cache par le serveur. */
const LYRICS_SOURCES = {
  manuel: 'toi (paroles personnalisées)',
  fichier: 'le fichier du morceau',
  'lyrics.ovh': 'lyrics.ovh',
  lrclib: 'LRCLIB',
};

export function openLyrics(track) {
  const body = el('div', { class: 'lyrics' },
    el('p', { class: 'lyrics-state', text: 'Recherche des paroles…' }));

  const load = (refresh) => {
    body.replaceChildren(el('p', { class: 'lyrics-state', text: 'Recherche des paroles…' }));
    Lib.lyrics(track.id, refresh)
      .then((data) => {
        if (!data || !data.available) {
          body.replaceChildren(el('p', {
            class: 'lyrics-state',
            text: data?.instrumental
              ? 'Morceau instrumental : pas de paroles.'
              : 'Aucune parole trouvée pour ce titre. Réessaie plus tard ou ajoute-les depuis l’administration.',
          }));
          return;
        }
        if (data.instrumental) {
          body.replaceChildren(el('p', { class: 'lyrics-state', text: 'Morceau instrumental : pas de paroles.' }));
          return;
        }
        const text = data.plain && data.plain.trim().length
          ? data.plain.trim()
          : stripLrc(data.synced);
        if (!text) {
          body.replaceChildren(el('p', { class: 'lyrics-state', text: 'Aucune parole trouvée pour ce titre.' }));
          return;
        }
        body.replaceChildren(
          el('pre', { class: 'lyrics-text', text }),
          el('p', {
            class: 'lyrics-credit',
            text: `Paroles fournies par ${LYRICS_SOURCES[data.source] || 'LRCLIB'}.`,
          }),
        );
      })
      .catch((error) => {
        body.replaceChildren(el('p', {
          class: 'form-error',
          text: error?.message || 'Paroles indisponibles pour le moment.',
        }));
      });
  };

  openModal({
    title: track.title,
    description: `${track.artist}${track.album ? ` · ${track.album}` : ''}`,
    wide: true,
    content: body,
    actions: [
      { label: 'Réessayer', onClick: () => load(true) },
      { label: 'Fermer', variant: 'btn-primary', onClick: (done) => done() },
    ],
  });

  load(false);
}

async function downloadTrack(track) {
  if (!offline.supported()) {
    toast('Le stockage hors ligne n’est pas disponible dans ce navigateur.', 'error');
    return;
  }
  toast(`Téléchargement de « ${track.title} »…`);
  try {
    const entry = await offline.download(track);
    toast(`Disponible hors ligne · ${formatBytes(entry.size)}`);
    refresh();
  } catch (error) {
    toast(error.message, 'error');
  }
}

async function removeDownload(track) {
  try {
    await offline.remove(track.id);
    toast('Téléchargement supprimé');
    refresh();
  } catch (error) {
    toast(error.message, 'error');
  }
}

async function searchCover(track) {
  toast('Recherche d’une pochette en ligne…');
  try {
    await Lib.findCover(track.id);
    await Lib.load();
    toast('Pochette ajoutée');
    refresh();
  } catch (error) {
    toast(error.message, 'error');
  }
}

function artistLink(track) {
  return el('a', {
    href: `#/artist/${track.artistId}`,
    text: track.artist,
    onclick: (event) => event.stopPropagation(),
  });
}

export function trackRow(track, index, context = {}) {
  const ids = context.ids || Lib.allTracks().map((t) => t.id);
  const row = el('div', {
    class: 'track',
    role: 'button',
    tabindex: '0',
    'aria-label': `Lire ${track.title} de ${track.artist}`,
    dataset: { trackId: track.id, index: String(index) },
  },
  el('div', { class: 'track-num' },
    el('span', { class: 'num', text: String(index + 1).padStart(2, '0') }),
    el('span', { class: 'num-play' }, icon('play')),
  ),
  el('div', { class: 'track-main' },
    cover(track, 'track-cover'),
    el('div', { class: 'track-text' },
      el('span', { class: 'track-title', text: track.title }),
      el('span', { class: 'track-sub' }, artistLink(track)),
    ),
  ),
  el('a', {
    class: 'track-album',
    href: `#/album/${track.albumId}`,
    text: track.album,
    onclick: (event) => event.stopPropagation(),
  }),
  el('span', { class: 'track-time', text: fmtTime(track.duration) }),
  el('div', { class: 'track-actions' },
    likeButton(track.id),
    trackMenuButton(track, context.menuOptions || {}),
  ),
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
  const wrap = el('div', { class: 'list' });
  if (context.showHead !== false) {
    wrap.append(el('div', { class: 'list-head' },
      el('span', { text: '#' }),
      el('span', { text: 'Titre' }),
      el('span', { class: 'col-album', text: 'Album' }),
      el('span', { class: 'col-time', text: 'Durée' }),
      el('span', { text: '' }),
    ));
  }
  tracks.forEach((track, index) => {
    wrap.append(trackRow(track, index, { ...context, ids }));
  });
  return wrap;
}

/* ---------------------------------------------------------------- en-tête -- */

export function pageHead({ kind, title, item, round = false, coverNode, meta = [], desc, actions = [] }) {
  const metaNode = el('div', { class: 'page-meta' });
  meta.filter(Boolean).forEach((part, index) => {
    if (index > 0) metaNode.append(el('span', { class: 'dot', text: '•' }));
    metaNode.append(part instanceof Node ? part : el('span', { text: String(part) }));
  });

  return el('header', { class: 'page-head' },
    coverNode || cover(item, 'page-cover', { round }),
    el('div', { class: 'page-info' },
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
        el('h2', { class: 'section-title', text: title }),
        sub ? el('div', { class: 'section-sub', text: sub }) : null,
      ),
      href ? el('a', { class: 'section-link', href, text: linkLabel }) : null,
    ),
    content,
  );
}

export function tabs(items, activeId, onSelect) {
  const node = el('div', { class: 'tabs', role: 'tablist' });
  for (const item of items) {
    const button = el('button', {
      class: `tab${item.id === activeId ? ' active' : ''}`,
      type: 'button',
      role: 'tab',
      'aria-selected': String(item.id === activeId),
      text: item.label,
    });
    button.addEventListener('click', () => onSelect(item.id));
    node.append(button);
  }
  return node;
}

export function emptyState({ iconName = 'music', title, text, action }) {
  return el('div', { class: 'empty' },
    icon(iconName),
    el('h3', { text: title }),
    text ? el('p', { html: text }) : null,
    action || null,
  );
}

export function skeletonGrid(count = 8) {
  return el('div', { class: 'grid' },
    ...Array.from({ length: count }, () => el('div', { class: 'skeleton skeleton-art' })));
}

export function skeletonList(count = 6) {
  return el('div', { class: 'list' },
    ...Array.from({ length: count }, () => el('div', { class: 'skeleton skeleton-row' })));
}

/* ------------------------------------------------------------------- menu -- */

export function openMenu(anchor, items) {
  const layer = document.getElementById('popoverLayer');
  layer.hidden = false;
  layer.replaceChildren();

  const menu = el('div', { class: 'menu', role: 'menu' });
  let close;

  for (const item of items) {
    if (item === '-') {
      menu.append(el('div', { class: 'menu-sep' }));
      continue;
    }
    if (item.label && !item.onClick) {
      menu.append(el('div', { class: 'menu-label', text: item.label }));
      continue;
    }
    const button = el('button', {
      class: `menu-item${item.danger ? ' is-danger' : ''}`,
      type: 'button',
      role: 'menuitem',
    },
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
  const left = Math.min(Math.max(12, rect.left), window.innerWidth - menuRect.width - 12);
  let top = rect.bottom + 6;
  if (top + menuRect.height > window.innerHeight - 12) {
    top = Math.max(12, rect.top - menuRect.height - 6);
  }
  menu.style.left = `${left}px`;
  menu.style.top = `${top}px`;

  close = () => {
    layer.hidden = true;
    layer.replaceChildren();
    document.removeEventListener('keydown', onKey);
    layer.removeEventListener('click', onLayer);
    window.removeEventListener('resize', close);
  };
  const onKey = (event) => { if (event.key === 'Escape') close(); };
  const onLayer = (event) => { if (event.target === layer) close(); };
  document.addEventListener('keydown', onKey);
  layer.addEventListener('click', onLayer);
  window.addEventListener('resize', close);
  menu.querySelector('button')?.focus({ preventScroll: true });
}

/* ----------------------------------------------------------------- modale -- */

export function openModal({ title, description, content, actions = [], wide = false, onClose }) {
  const layer = document.getElementById('modalLayer');
  layer.hidden = false;

  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    layer.hidden = true;
    layer.replaceChildren();
    document.removeEventListener('keydown', onKey);
    layer.removeEventListener('click', onLayer);
    onClose?.();
  };

  const footer = el('div', { class: 'modal-foot' },
    ...actions.map((action) => el('button', {
      class: `btn ${action.variant || 'btn-secondary'}`,
      type: 'button',
      onclick: () => action.onClick?.(close),
    }, action.label)));

  const modal = el('div', { class: `modal${wide ? ' wide' : ''}`, role: 'dialog', 'aria-modal': 'true' },
    el('div', { class: 'modal-head' },
      el('div', {},
        el('h2', { text: title }),
        description ? el('p', { text: description }) : null,
      ),
      el('button', { class: 'icon-btn icon-btn-sm', type: 'button', 'aria-label': 'Fermer', onclick: close }, icon('close')),
    ),
    el('div', { class: 'modal-body' }, content),
    footer,
  );

  layer.replaceChildren(modal);

  const onKey = (event) => { if (event.key === 'Escape') close(); };
  const onLayer = (event) => { if (event.target === layer) close(); };
  document.addEventListener('keydown', onKey);
  layer.addEventListener('click', onLayer);

  const focusable = modal.querySelector('input, textarea, select, button:not([aria-label="Fermer"])');
  focusable?.focus({ preventScroll: true });

  return { close, modal };
}

export function promptModal({ title, description, label = 'Valeur', value = '', placeholder = '', confirmLabel = 'Valider', type = 'text', required = true, hint }) {
  return new Promise((resolve) => {
    let settled = false;
    const input = el('input', { class: 'input', type, value, placeholder });

    const form = el('div', { class: 'modal-form' },
      el('label', { class: 'field' },
        el('span', { class: 'field-label', text: label }),
        input,
        hint ? el('span', { class: 'field-hint', text: hint }) : null,
      ),
    );

    const { close } = openModal({
      title,
      description,
      content: form,
      actions: [
        { label: 'Annuler', onClick: (done) => { settled = true; resolve(null); done(); } },
        {
          label: confirmLabel,
          variant: 'btn-primary',
          onClick: (done) => {
            const result = input.value.trim();
            if (required && !result) {
              input.focus();
              return;
            }
            settled = true;
            resolve(result);
            done();
          },
        },
      ],
      onClose: () => {
        if (!settled) { settled = true; resolve(null); }
      },
    });

    input.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' || settled) return;
      const result = input.value.trim();
      if (required && !result) return;
      settled = true;
      resolve(result);
      close();
    });
  });
}

export function confirmModal({ title, description, confirmLabel = 'Confirmer', danger = false, content }) {
  return new Promise((resolve) => {
    let settled = false;
    openModal({
      title,
      description,
      content: content || el('div'),
      actions: [
        { label: 'Annuler', onClick: (done) => { settled = true; resolve(false); done(); } },
        {
          label: confirmLabel,
          variant: danger ? 'btn-danger' : 'btn-primary',
          onClick: (done) => { settled = true; resolve(true); done(); },
        },
      ],
      onClose: () => { if (!settled) { settled = true; resolve(false); } },
    });
  });
}

/* ----------------------------------------------------------------- toasts -- */

export function toast(message, type = 'ok') {
  const host = document.getElementById('toasts');
  const node = el('div', { class: `toast${type === 'error' ? ' is-error' : ''}` },
    icon(type === 'error' ? 'alert' : 'check'),
    el('span', { text: message }),
  );
  host.append(node);
  while (host.children.length > 3) host.firstElementChild.remove();
  setTimeout(() => {
    node.classList.add('out');
    setTimeout(() => node.remove(), 220);
  }, 2600);
}

export function refresh() {
  window.dispatchEvent(new Event('oh:refresh'));
}
