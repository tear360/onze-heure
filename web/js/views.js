import {
  el, icon, fmtTime, fmtLong, plural, timeOfDayGreeting, formatDate, formatDateTime, debounce, initials,
} from './util.js';
import { Lib, searchLibrary } from './api.js';
import { offline, formatBytes } from './offline.js';
import { session, authApi, adminApi } from './auth.js';
import { store } from './store.js';
import { player } from './player.js';
import { DEFAULT_THEME, applyTheme, normalizeTheme } from './theme.js';
import {
  albumCard, artistCard, confirmModal, emptyState, mosaicCover, openMenu, openModal, pageHead,
  playlistCard, promptModal, sectionEntry, skeletonGrid, skeletonList, tabs, toast, trackCard,
  trackList, refresh,
} from './ui.js';

/* ---------------------------------------------------------------- helpers -- */

function shuffled(ids) {
  const copy = [...ids];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function playAll(tracks, label, { shuffle = false } = {}) {
  if (!tracks.length) {
    toast('Rien à lire ici', 'error');
    return;
  }
  const ids = tracks.map((track) => track.id);
  player.setQueue(shuffle ? shuffled(ids) : ids, 0, label);
}

function playButton(tracks, label, { small = false } = {}) {
  return el('button', {
    class: `play-fab${small ? ' play-fab-sm' : ''}`,
    type: 'button',
    'aria-label': `Lire ${label}`,
    onclick: () => playAll(tracks, label),
  }, icon('play'));
}

function secondaryButton(label, iconName, onClick, variant = 'btn-secondary') {
  return el('button', { class: `btn ${variant}`, type: 'button', onclick: onClick },
    iconName ? icon(iconName) : null, el('span', { text: label }));
}

export function playMix() {
  const tracks = Lib.allTracks();
  if (!tracks.length) {
    toast('Aucun titre dans la bibliothèque', 'error');
    return;
  }
  player.setQueue(shuffled(tracks.map((track) => track.id)), 0, 'Mix de 11h');
  toast('Mix de 11h lancé');
}

function mixBanner() {
  return el('div', { class: 'mix-banner' },
    el('div', { class: 'mix-icon' }, icon('clock')),
    el('div', { class: 'mix-text' },
      el('h2', { text: 'Le mix de 11h' }),
      el('p', { text: 'Un tirage aléatoire dans toute la bibliothèque, à chaque lancement.' }),
    ),
    el('button', { class: 'btn btn-primary', type: 'button', onclick: playMix },
      icon('play'), el('span', { text: 'Lancer' })),
  );
}

function libraryEmpty() {
  const dirs = (Lib.data?.musicDirs || []).join(', ') || '/DATA/Media/Music';
  return el('div', { class: 'page' },
    el('header', { class: 'page-intro' },
      el('span', { class: 'eyebrow', text: 'Bibliothèque' }),
      el('h1', { text: 'Ma musique' }),
    ),
    emptyState({
      iconName: 'music',
      title: 'Aucun titre pour le moment',
      text: `Dépose des fichiers audio dans <code>${dirs}</code>. La bibliothèque se met à jour toute seule.`,
    }),
  );
}

/* ----------------------------------------------------------------- accueil -- */

export function homeView() {
  const tracks = Lib.allTracks();
  if (!tracks.length) return libraryEmpty();

  const albums = Lib.allAlbums();
  const recent = store.state.recent.map((id) => Lib.track(id)).filter(Boolean).slice(0, 6);
  const playlists = store.state.playlists.slice(0, 6);
  const firstName = (session.user?.name || '').split(' ')[0];

  return el('div', { class: 'page' },
    el('header', { class: 'page-intro' },
      el('span', { class: 'eyebrow', text: timeOfDayGreeting() }),
      el('h1', { text: firstName || 'Bienvenue' }),
      el('span', { class: 'section-sub', text: `${plural(tracks.length, 'titre')} · ${plural(albums.length, 'album')} dans ta bibliothèque` }),
    ),

    mixBanner(),

    recent.length
      ? sectionEntry('Reprendre l’écoute', {}, el('div', { class: 'rail' },
        ...recent.map((track) => trackCard(track, recent))))
      : null,

    albums.length > 6
      ? sectionEntry('Albums', { sub: plural(albums.length, 'album'), href: '#/library', linkLabel: 'Ma musique' },
        el('div', { class: 'grid' }, ...albums.slice(0, 12).map((album) => albumCard(album))))
      : null,

    playlists.length
      ? sectionEntry('Playlists', {}, el('div', { class: 'grid' },
        ...playlists.map((playlist) => playlistCard(playlist))))
      : null,

    sectionEntry('Titres', { sub: plural(tracks.length, 'titre'), href: '#/library?tab=tracks', linkLabel: 'Ma musique' },
      trackList(tracks.slice(0, 6), { label: 'Accueil' })),
  );
}

/* -------------------------------------------------------------- ma musique -- */

const SORTS = {
  albums: [
    { value: 'recent', label: 'Ajout récent', compare: (a, b) => b.addedAt - a.addedAt },
    { value: 'title', label: 'Titre', compare: (a, b) => a.title.localeCompare(b.title, 'fr') },
    { value: 'artist', label: 'Artiste', compare: (a, b) => a.artist.localeCompare(b.artist, 'fr') },
  ],
  tracks: [
    { value: 'recent', label: 'Ajout récent', compare: (a, b) => b.addedAt - a.addedAt },
    { value: 'title', label: 'Titre', compare: (a, b) => a.title.localeCompare(b.title, 'fr') },
    { value: 'artist', label: 'Artiste', compare: (a, b) => a.artist.localeCompare(b.artist, 'fr') },
    { value: 'album', label: 'Album', compare: (a, b) => a.album.localeCompare(b.album, 'fr') },
    { value: 'duration', label: 'Durée', compare: (a, b) => b.duration - a.duration },
  ],
  artists: [
    { value: 'name', label: 'Nom', compare: (a, b) => a.name.localeCompare(b.name, 'fr') },
    { value: 'albums', label: 'Nombre d’albums', compare: (a, b) => (b.albumIds?.length || 0) - (a.albumIds?.length || 0) },
  ],
};

export function libraryView(params) {
  const state = {
    tab: ['albums', 'tracks', 'artists'].includes(params.get('tab')) ? params.get('tab') : 'albums',
    sort: params.get('sort') || null,
    q: params.get('q') || '',
  };
  if (!SORTS[state.tab].some((option) => option.value === state.sort)) {
    state.sort = SORTS[state.tab][0].value;
  }

  const tabsHost = el('div');
  const results = el('div', { class: 'section' });
  const sortSelect = el('select', { class: 'select', 'aria-label': 'Trier' });
  const searchInput = el('input', {
    class: 'input',
    type: 'search',
    placeholder: 'Filtrer la bibliothèque',
    value: state.q,
    'aria-label': 'Filtrer',
  });

  const syncUrl = () => {
    const query = new URLSearchParams({ tab: state.tab, sort: state.sort });
    if (state.q) query.set('q', state.q);
    history.replaceState(null, '', `#/library?${query.toString()}`);
  };

  const fillSort = () => {
    const options = SORTS[state.tab];
    if (!options.some((option) => option.value === state.sort)) state.sort = options[0].value;
    sortSelect.replaceChildren(...options.map((option) => el('option', { value: option.value, text: option.label })));
    sortSelect.value = state.sort;
  };

  const renderTabs = () => {
    tabsHost.replaceChildren(tabs([
      { id: 'albums', label: `Albums` },
      { id: 'tracks', label: 'Titres' },
      { id: 'artists', label: 'Artistes' },
    ], state.tab, (id) => {
      if (state.tab === id) return;
      state.tab = id;
      state.sort = SORTS[id][0].value;
      fillSort();
      renderTabs();
      renderResults();
      syncUrl();
    }));
  };

  const match = (value) => String(value || '').toLowerCase().includes(state.q.toLowerCase());

  const renderResults = () => {
    const sorter = SORTS[state.tab].find((option) => option.value === state.sort) || SORTS[state.tab][0];

    if (state.tab === 'albums') {
      const albums = Lib.libraryAlbums()
        .filter((album) => !state.q || match(album.title) || match(album.artist))
        .sort(sorter.compare);
      results.replaceChildren(albums.length
        ? el('div', { class: 'grid' }, ...albums.map((album) => albumCard(album)))
        : Lib.libraryAlbums().length
          ? emptyState({ iconName: 'album', title: 'Aucun album', text: 'Aucun album ne correspond à ce filtre.' })
          : emptyState({ iconName: 'album', title: 'Bibliothèque vide', text: 'Ajoute des albums, des titres ou des artistes depuis la recherche pour les retrouver ici.' }));
      return;
    }

    if (state.tab === 'tracks') {
      const tracks = Lib.libraryTracks()
        .filter((track) => !state.q || match(track.title) || match(track.artist) || match(track.album))
        .sort(sorter.compare);
      results.replaceChildren(tracks.length
        ? trackList(tracks, { label: 'Ma musique' })
        : Lib.libraryTracks().length
          ? emptyState({ iconName: 'music', title: 'Aucun titre', text: 'Aucun titre ne correspond à ce filtre.' })
          : emptyState({ iconName: 'music', title: 'Bibliothèque vide', text: 'Ajoute des albums, des titres ou des artistes depuis la recherche pour les retrouver ici.' }));
      return;
    }

    const artists = Lib.libraryArtists()
      .filter((artist) => !state.q || match(artist.name))
      .sort(sorter.compare);
    results.replaceChildren(artists.length
      ? el('div', { class: 'grid' }, ...artists.map((artist) => artistCard(artist)))
      : Lib.libraryArtists().length
        ? emptyState({ iconName: 'artist', title: 'Aucun artiste', text: 'Aucun artiste ne correspond à ce filtre.' })
        : emptyState({ iconName: 'artist', title: 'Bibliothèque vide', text: 'Ajoute des albums, des titres ou des artistes depuis la recherche pour les retrouver ici.' }));
  };

  searchInput.addEventListener('input', debounce(() => {
    state.q = searchInput.value.trim();
    renderResults();
    syncUrl();
  }, 160));

  sortSelect.addEventListener('change', () => {
    state.sort = sortSelect.value;
    renderResults();
    syncUrl();
  });

  renderTabs();
  fillSort();
  renderResults();

  const total = plural(Lib.libraryTracks().length, 'titre');
  const albumCount = plural(Lib.libraryAlbums().length, 'album');

  return el('div', { class: 'page' },
    el('header', { class: 'page-intro' },
      el('span', { class: 'eyebrow', text: 'Bibliothèque' }),
      el('h1', { text: 'Ma musique' }),
      el('span', { class: 'section-sub', text: `${total} · ${albumCount}` }),
    ),
    el('div', { class: 'section' },
      tabsHost,
      el('div', { class: 'toolbar' },
        el('div', { class: 'toolbar-search' }, icon('search'), searchInput),
        el('div', { class: 'toolbar-spacer' }),
        icon('sort'),
        sortSelect,
      ),
      results,
    ),
  );
}

/* --------------------------------------------------------------- recherche -- */

export function searchView(params) {
  const initial = (params.get('q') || '').trim();
  const results = el('div', { class: 'section' });

  const input = el('input', {
    class: 'input',
    type: 'search',
    placeholder: 'Rechercher un titre, un album, un artiste',
    value: initial,
    'aria-label': 'Rechercher',
    autofocus: true,
  });

  const genreChips = () => {
    const genres = Lib.data?.genres || [];
    if (!genres.length) {
      return el('p', { class: 'section-sub', text: 'Les genres apparaîtront ici dès que tes fichiers auront des tags.' });
    }
    return el('div', { class: 'chips' },
      ...genres.slice(0, 14).map((genre) => {
        const chip = el('button', { class: 'chip', type: 'button', text: `${genre.name} · ${genre.count}` });
        chip.addEventListener('click', () => {
          input.value = genre.name;
          update(genre.name);
        });
        return chip;
      }));
  };

  const renderResults = (query) => {
    if (!query) {
      results.replaceChildren(
        el('div', { class: 'section' },
          el('div', { class: 'section-head' }, el('h2', { class: 'section-title', text: 'Parcourir par genre' })),
          genreChips(),
        ),
        store.state.searches.length
          ? el('div', { class: 'section' },
            el('div', { class: 'section-head' }, el('h2', { class: 'section-title', text: 'Recherches récentes' })),
            el('div', { class: 'chips' }, ...store.state.searches.map((term) => {
              const chip = el('button', { class: 'chip', type: 'button', text: term });
              chip.addEventListener('click', () => { input.value = term; update(term); });
              return chip;
            })))
          : null,
      );
      return;
    }

    const found = searchLibrary(query);
    const total = found.tracks.length + found.albums.length + found.artists.length;
    if (!total) {
      results.replaceChildren(emptyState({
        iconName: 'search',
        title: 'Aucun résultat',
        text: `Rien ne correspond à « ${query} ». Essaie un autre mot-clé.`,
      }));
      return;
    }

    const blocks = [];
    if (found.artists.length) {
      blocks.push(sectionEntry('Artistes', {}, el('div', { class: 'grid grid-sm' },
        ...found.artists.map((artist) => artistCard(artist)))));
    }
    if (found.albums.length) {
      blocks.push(sectionEntry('Albums', {}, el('div', { class: 'grid' },
        ...found.albums.map((album) => albumCard(album)))));
    }
    if (found.tracks.length) {
      blocks.push(sectionEntry('Titres', { sub: plural(found.tracks.length, 'titre') },
        trackList(found.tracks.slice(0, 40), { label: `Recherche : ${query}` })));
    }
    results.replaceChildren(...blocks);
  };

  const update = (query) => {
    history.replaceState(null, '', `#/search${query ? `?q=${encodeURIComponent(query)}` : ''}`);
    if (query) store.addSearch(query);
    renderResults(query);
  };

  input.addEventListener('input', debounce(() => update(input.value.trim()), 170));
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      update(input.value.trim());
    }
  });

  renderResults(initial);

  return el('div', { class: 'page' },
    el('div', { class: 'section' },
      el('div', { class: 'global-search', style: { flexBasis: '100%', maxWidth: '520px' } },
        icon('search', 'gs-icon'),
        input,
      ),
    ),
    results,
  );
}

/* ------------------------------------------------------------------- album -- */

export function albumView(id) {
  const album = Lib.album(id);
  if (!album) return notFoundView('Album introuvable');
  const tracks = Lib.albumTracks(album);
  const total = tracks.reduce((sum, track) => sum + track.duration, 0);

  return el('div', { class: 'page' },
    pageHead({
      kind: 'Album',
      title: album.title,
      item: album,
      meta: [
        el('a', { href: `#/artist/${album.artistId}`, text: album.artist }),
        album.year ? String(album.year) : null,
        plural(tracks.length, 'titre'),
        fmtLong(total),
      ],
      actions: [
        playButton(tracks, album.title),
        secondaryButton('Aléatoire', 'shuffle', () => playAll(tracks, album.title, { shuffle: true })),
        secondaryButton(Lib.libraryAlbums().some((item) => item.id === album.id)
          ? 'Retirer de ma bibliothèque' : 'Ajouter à ma bibliothèque', 'plus', async () => {
          const inside = Lib.libraryAlbums().some((item) => item.id === album.id);
          await Lib.setLibrary({ albumId: album.id }, !inside);
          toast(!inside ? 'Album ajouté à ta bibliothèque' : 'Album retiré de ta bibliothèque');
          window.dispatchEvent(new Event('oh:refresh'));
        }),
        secondaryButton('Ajouter à la file', 'queue', () => {
          player.enqueue(tracks.map((track) => track.id));
          toast(plural(tracks.length, 'titre ajouté', 'titres ajoutés'));
        }),
      ],
    }),
    trackList(tracks, { label: album.title }),
  );
}

/* ----------------------------------------------------------------- artiste -- */

export function artistView(id) {
  const artist = Lib.artist(id);
  if (!artist) return notFoundView('Artiste introuvable');
  const tracks = Lib.artistTracks(artist);
  const albums = (artist.albumIds || []).map((albumId) => Lib.album(albumId)).filter(Boolean);

  return el('div', { class: 'page' },
    pageHead({
      kind: 'Artiste',
      title: artist.name,
      item: artist,
      round: true,
      meta: [plural(albums.length, 'album'), plural(tracks.length, 'titre')],
      actions: [
        playButton(tracks, artist.name),
        secondaryButton('Aléatoire', 'shuffle', () => playAll(tracks, artist.name, { shuffle: true })),
        secondaryButton(Lib.libraryArtists().some((item) => item.id === artist.id)
          ? 'Retirer de ma bibliothèque' : 'Ajouter à ma bibliothèque', 'plus', async () => {
          const inside = Lib.libraryArtists().some((item) => item.id === artist.id);
          await Lib.setLibrary({ artistId: artist.id }, !inside);
          toast(!inside ? 'Artiste ajouté à ta bibliothèque' : 'Artiste retiré de ta bibliothèque');
          window.dispatchEvent(new Event('oh:refresh'));
        }),
      ],
    }),
    tracks.length
      ? sectionEntry('Titres', {}, trackList(tracks.slice(0, 8), { label: artist.name }))
      : null,
    albums.length
      ? sectionEntry('Albums', { sub: plural(albums.length, 'album') },
        el('div', { class: 'grid' }, ...albums.map((album) => albumCard(album))))
      : null,
  );
}

/* ------------------------------------------------------------------- genre -- */

export function genreView(name) {
  const genres = Lib.data?.genres || [];
  const genre = genres.find((entry) => entry.name.toLowerCase() === String(name).toLowerCase())
    || genres.find((entry) => entry.name.toLowerCase().includes(String(name).toLowerCase()));
  if (!genre) return notFoundView('Genre introuvable');

  const tracks = genre.trackIds.map((id) => Lib.track(id)).filter(Boolean);
  return el('div', { class: 'page' },
    pageHead({
      kind: 'Genre',
      title: genre.name,
      coverNode: el('div', { class: 'page-cover cover-icon' }, icon('music')),
      meta: [plural(tracks.length, 'titre')],
      actions: [playButton(tracks, genre.name)],
    }),
    trackList(tracks, { label: genre.name }),
  );
}

/* --------------------------------------------------------------------- mix -- */

export function mixView() {
  const tracks = Lib.allTracks();
  if (!tracks.length) return libraryEmpty();

  return el('div', { class: 'page' },
    pageHead({
      kind: 'Mix',
      title: 'Le mix de 11h',
      coverNode: el('div', { class: 'page-cover cover-icon' }, icon('clock')),
      desc: 'Un tirage aléatoire dans toute la bibliothèque. Le contenu change à chaque lancement.',
      meta: [plural(tracks.length, 'titre'), fmtLong(tracks.reduce((sum, track) => sum + track.duration, 0))],
      actions: [secondaryButton('Relancer un tirage', 'refresh', playMix, 'btn-primary')],
    }),
    trackList(tracks, { label: 'Mix de 11h' }),
  );
}

/* ------------------------------------------------------------------ aimés -- */

export function likedView() {
  const tracks = store.state.likes.map((id) => Lib.track(id)).filter(Boolean);

  if (!tracks.length) {
    return el('div', { class: 'page' },
      pageHead({
        kind: 'Collection',
        title: 'Titres aimés',
        coverNode: el('div', { class: 'page-cover cover-icon' }, icon('heart')),
        meta: ['0 titre'],
      }),
      emptyState({
        iconName: 'heart',
        title: 'Aucun titre aimé',
        text: 'Clique sur le cœur d’un titre pour le retrouver ici.',
      }),
    );
  }

  return el('div', { class: 'page' },
    pageHead({
      kind: 'Collection',
      title: 'Titres aimés',
      coverNode: el('div', { class: 'page-cover cover-icon' }, icon('heart')),
      meta: [plural(tracks.length, 'titre'), fmtLong(tracks.reduce((sum, track) => sum + track.duration, 0))],
      actions: [
        playButton(tracks, 'Titres aimés'),
        secondaryButton('Aléatoire', 'shuffle', () => playAll(tracks, 'Titres aimés', { shuffle: true })),
      ],
    }),
    trackList(tracks, { label: 'Titres aimés' }),
  );
}

/* --------------------------------------------------------------- playlist -- */

export function playlistView(id) {
  const playlist = store.playlist(id);
  if (!playlist) return notFoundView('Playlist introuvable');
  const tracks = playlist.trackIds.map((trackId) => Lib.track(trackId)).filter(Boolean);
  const total = tracks.reduce((sum, track) => sum + track.duration, 0);

  const openRename = async () => {
    const name = await promptModal({
      title: 'Renommer la playlist',
      label: 'Nom',
      value: playlist.name,
      confirmLabel: 'Enregistrer',
    });
    if (!name) return;
    store.renamePlaylist(playlist.id, name);
    toast('Playlist renommée');
    refresh();
  };

  const openDelete = async () => {
    const confirmed = await confirmModal({
      title: `Supprimer « ${playlist.name} » ?`,
      description: 'La playlist sera retirée de ce navigateur. Les fichiers musicaux ne sont pas touchés.',
      confirmLabel: 'Supprimer',
      danger: true,
    });
    if (!confirmed) return;
    store.deletePlaylist(playlist.id);
    location.hash = '#/library';
    toast('Playlist supprimée');
  };

  return el('div', { class: 'page' },
    pageHead({
      kind: 'Playlist',
      title: playlist.name,
      coverNode: mosaicCover(playlist),
      meta: [plural(tracks.length, 'titre'), total ? fmtLong(total) : null],
      actions: [
        playButton(tracks, playlist.name),
        secondaryButton('Renommer', 'pencil', openRename),
        secondaryButton('Supprimer', 'trash', openDelete, 'btn-ghost'),
      ],
    }),
    tracks.length
      ? trackList(tracks, { label: playlist.name, menuOptions: { removeFromPlaylist: playlist.id } })
      : emptyState({
        iconName: 'plus',
        title: 'Cette playlist est vide',
        text: 'Ouvre le menu « … » d’un titre puis <em>Ajouter à une playlist</em> pour la remplir.',
      }),
  );
}

/* --------------------------------------------------------------- réglages -- */

export function settingsView(params) {
  const user = session.user;
  const requested = params.get('tab') || 'profile';
  const available = ['profile', 'appearance', 'security', ...(user.role === 'admin' ? ['accounts'] : [])];
  const active = available.includes(requested) ? requested : 'profile';

  const items = [
    { id: 'profile', label: 'Profil' },
    { id: 'appearance', label: 'Apparence' },
    { id: 'security', label: 'Sécurité' },
    ...(user.role === 'admin' ? [{ id: 'accounts', label: 'Comptes' }] : []),
  ];

  const body = active === 'security'
    ? securityPanel(user)
    : active === 'appearance'
      ? appearancePanel(user)
      : active === 'accounts' && user.role === 'admin'
        ? accountsPanel(user)
        : profilePanel(user);

  return el('div', { class: 'page' },
    el('header', { class: 'page-intro' },
      el('span', { class: 'eyebrow', text: 'Paramètres' }),
      el('h1', { text: 'Compte' }),
    ),
    el('div', { class: 'settings' },
      el('div', { class: 'settings-tabs', role: 'tablist' },
        ...items.map((item) => el('button', {
          class: `settings-tab${item.id === active ? ' active' : ''}`,
          type: 'button',
          role: 'tab',
          'aria-selected': String(item.id === active),
          text: item.label,
          onclick: () => { location.hash = `#/settings?tab=${item.id}`; },
        })),
      ),
      body,
    ),
  );
}

function panel(title, description, content, action) {
  return el('section', { class: 'panel' },
    el('div', { class: 'panel-head' },
      el('div', {}, el('h2', { text: title }), description ? el('p', { text: description }) : null),
      action || null,
    ),
    el('div', { class: 'panel-body' }, content),
  );
}

function profilePanel(user) {
  const nameInput = el('input', { class: 'input', value: user.name, maxlength: '60', 'aria-label': 'Nom affiché' });

  const photoInput = el('input', {
    type: 'file',
    accept: 'image/png,image/jpeg,image/webp',
    hidden: true,
    onchange: async () => {
      const file = photoInput.files && photoInput.files[0];
      photoInput.value = '';
      if (!file) return;
      if (file.size > 3 * 1024 * 1024) {
        toast('Image trop lourde (3 Mo maximum)', 'error');
        return;
      }
      try {
        await authApi.uploadAvatar(file);
        window.dispatchEvent(new Event('oh:account'));
        toast('Photo de profil mise à jour');
        refresh();
      } catch (error) {
        toast(error.message, 'error');
      }
    },
  });

  const photoPreview = user.avatar
    ? el('img', {
      class: 'avatar-photo',
      src: `/api/avatar/${user.id}?v=${user.avatar}`,
      alt: 'Photo de profil',
    })
    : el('span', {
      class: 'avatar-photo avatar-photo-empty',
      text: initials(user.name || user.username).toUpperCase(),
      'aria-hidden': 'true',
    });

  const photoActions = el('div', { class: 'photo-actions' },
    el('button', {
      class: 'btn btn-secondary',
      type: 'button',
      text: user.avatar ? 'Changer la photo' : 'Ajouter une photo',
      onclick: () => photoInput.click(),
    }),
    user.avatar ? el('button', {
      class: 'btn',
      type: 'button',
      text: 'Supprimer la photo',
      onclick: async () => {
        try {
          await authApi.removeAvatar();
          window.dispatchEvent(new Event('oh:account'));
          toast('Photo supprimée');
          refresh();
        } catch (error) {
          toast(error.message, 'error');
        }
      },
    }) : null,
    photoInput,
  );

  const form = el('form', {
    onsubmit: async (event) => {
      event.preventDefault();
      const value = nameInput.value.trim();
      if (!value) {
        toast('Le nom ne peut pas être vide', 'error');
        return;
      }
      try {
        await authApi.updateName(value);
        window.dispatchEvent(new Event('oh:account'));
        toast('Nom mis à jour');
      } catch (error) {
        toast(error.message, 'error');
      }
    },
  },
  el('label', { class: 'field' },
    el('span', { class: 'field-label', text: 'Nom affiché' }),
    nameInput,
  ),
  el('button', { class: 'btn btn-primary', type: 'submit', text: 'Enregistrer' }),
  );

  const info = el('div', { class: 'info-grid' },
    el('div', { class: 'info-item' },
      el('div', { class: 'info-label', text: 'Identifiant' }),
      el('div', { class: 'info-value', text: user.username }),
    ),
    el('div', { class: 'info-item' },
      el('div', { class: 'info-label', text: 'Rôle' }),
      el('div', { class: 'info-value' }, el('span', {
        class: `badge ${user.role === 'admin' ? 'badge-accent' : ''}`,
        text: user.role === 'admin' ? 'Administrateur' : 'Utilisateur',
      })),
    ),
    el('div', { class: 'info-item' },
      el('div', { class: 'info-label', text: 'Compte créé le' }),
      el('div', { class: 'info-value', text: formatDate(user.createdAt) }),
    ),
    el('div', { class: 'info-item' },
      el('div', { class: 'info-label', text: 'Dernière connexion' }),
      el('div', { class: 'info-value', text: formatDateTime(user.lastLoginAt) }),
    ),
  );

  return el('div', { class: 'section' },
    panel('Photo de profil', 'Une image PNG, JPEG ou WebP de 3 Mo maximum.',
      el('div', { class: 'photo-row' }, photoPreview, photoActions)),
    panel('Profil', 'Ton nom s’affiche dans l’application et dans la barre latérale.', form),
    panel('Informations du compte', null, info),
  );
}

function appearancePanel(user) {
  const current = normalizeTheme(user.theme) || DEFAULT_THEME;

  const accentInput = el('input', {
    class: 'color-input',
    type: 'color',
    value: current.accent,
    'aria-label': 'Couleur principale',
  });
  const backgroundInput = el('input', {
    class: 'color-input',
    type: 'color',
    value: current.background,
    'aria-label': 'Couleur de fond',
  });
  const accentValue = el('span', { class: 'color-value', text: current.accent });
  const backgroundValue = el('span', { class: 'color-value', text: current.background });

  function draft() {
    return { accent: accentInput.value, background: backgroundInput.value };
  }

  /** Aperçu immédiat : le thème s'applique à toute l'application pendant le réglage. */
  function preview() {
    const theme = normalizeTheme(draft()) || DEFAULT_THEME;
    applyTheme(theme);
    accentValue.textContent = theme.accent;
    backgroundValue.textContent = theme.background;
  }

  accentInput.addEventListener('input', preview);
  backgroundInput.addEventListener('input', preview);

  const form = el('form', {
    onsubmit: async (event) => {
      event.preventDefault();
      const theme = draft();
      try {
        await authApi.setTheme(theme);
        applyTheme(theme, { persist: true });
        toast('Thème enregistré');
      } catch (error) {
        toast(error.message, 'error');
      }
    },
  },
  el('div', { class: 'theme-fields' },
    el('label', { class: 'field' },
      el('span', { class: 'field-label', text: 'Couleur principale' }),
      el('div', { class: 'color-row' }, accentInput, accentValue),
      el('span', { class: 'field-hint', text: 'Boutons, icônes actives et accents.' })),
    el('label', { class: 'field' },
      el('span', { class: 'field-label', text: 'Couleur de fond' }),
      el('div', { class: 'color-row' }, backgroundInput, backgroundValue),
      el('span', { class: 'field-hint', text: 'Fond de l’application et des surfaces.' })),
  ),
  el('div', { class: 'theme-actions' },
    el('button', { class: 'btn btn-primary', type: 'submit', text: 'Enregistrer le thème' }),
    el('button', {
      class: 'btn btn-ghost',
      type: 'button',
      text: 'Revenir au thème d’origine',
      onclick: async () => {
        try {
          await authApi.setTheme(null);
          applyTheme(DEFAULT_THEME, { persist: true });
          toast('Thème d’origine rétabli');
          refresh();
        } catch (error) {
          toast(error.message, 'error');
        }
      },
    }),
  ),
  );

  return el('div', { class: 'section' },
    panel('Thème personnel', 'Deux couleurs : la couleur principale et la couleur de fond. L’aperçu s’applique tout de suite, l’enregistrement le garde pour ce compte.', form),
  );
}

function securityPanel(user) {
  /* --- mot de passe --- */
  const current = el('input', { class: 'input', type: 'password', autocomplete: 'current-password', 'aria-label': 'Mot de passe actuel' });
  const next = el('input', { class: 'input', type: 'password', autocomplete: 'new-password', 'aria-label': 'Nouveau mot de passe' });
  const confirm = el('input', { class: 'input', type: 'password', autocomplete: 'new-password', 'aria-label': 'Confirmation' });
  const error = el('p', { class: 'form-error', hidden: true });

  const passwordForm = el('form', {
    onsubmit: async (event) => {
      event.preventDefault();
      error.hidden = true;
      if (next.value.length < 8) {
        error.textContent = 'Le nouveau mot de passe doit contenir au moins 8 caractères.';
        error.hidden = false;
        return;
      }
      if (next.value !== confirm.value) {
        error.textContent = 'Les deux mots de passe ne correspondent pas.';
        error.hidden = false;
        return;
      }
      try {
        await authApi.changePassword(current.value, next.value);
        current.value = '';
        next.value = '';
        confirm.value = '';
        toast('Mot de passe mis à jour');
      } catch (err) {
        error.textContent = err.message;
        error.hidden = false;
      }
    },
  },
  el('label', { class: 'field' },
    el('span', { class: 'field-label', text: 'Mot de passe actuel' }), current),
  el('label', { class: 'field' },
    el('span', { class: 'field-label', text: 'Nouveau mot de passe' }), next,
    el('span', { class: 'field-hint', text: '8 caractères minimum.' })),
  el('label', { class: 'field' },
    el('span', { class: 'field-label', text: 'Confirmer le nouveau mot de passe' }), confirm),
  error,
  el('button', { class: 'btn btn-primary', type: 'submit', text: 'Modifier le mot de passe' }),
  );

  /* --- 2FA --- */
  const totpAction = el('button', {
    class: `btn ${user.totpEnabled ? 'btn-secondary' : 'btn-primary'}`,
    type: 'button',
    text: user.totpEnabled ? 'Désactiver' : 'Configurer',
    onclick: user.totpEnabled ? disableTotp : enableTotp,
  });

  const totpPanel = panel(
    'Double authentification',
    user.totpEnabled
      ? 'Un code à 6 chiffres est demandé à chaque connexion, en plus du mot de passe.'
      : 'Ajoute une seconde vérification avec une application d’authentification (TOTP).',
    el('div', { class: 'info-grid' },
      el('div', { class: 'info-item' },
        el('div', { class: 'info-label', text: 'Statut' }),
        el('div', { class: 'info-value' },
          el('span', { class: `badge ${user.totpEnabled ? 'badge-ok' : ''}`, text: user.totpEnabled ? 'Activée' : 'Désactivée' })),
      ),
    ),
    totpAction,
  );

  async function enableTotp() {
    const password = await promptModal({
      title: 'Activer la double authentification',
      description: 'Confirme ton mot de passe pour continuer.',
      label: 'Mot de passe',
      type: 'password',
      confirmLabel: 'Continuer',
    });
    if (!password) return;

    let data;
    try {
      data = await authApi.startTotp(password);
    } catch (err) {
      toast(err.message, 'error');
      return;
    }

    const code = el('input', { class: 'input code-input', inputmode: 'numeric', maxlength: '7', placeholder: '000 000', 'aria-label': 'Code' });
    const modalError = el('p', { class: 'form-error', hidden: true });

    const content = el('div', {},
      el('div', { class: 'twofa-box' },
        data.qr ? el('div', { class: 'qr-box' }, el('img', { src: data.qr, alt: 'QR code de configuration' })) : null,
        el('div', { class: 'steps' },
          el('p', { text: 'Scanne ce QR code avec ton application d’authentification.' }),
          el('p', { text: 'Ou saisis cette clé manuellement :' }),
          el('code', { class: 'secret', text: data.secret }),
          el('label', { class: 'field', style: { marginTop: '12px' } },
            el('span', { class: 'field-label', text: 'Code à 6 chiffres' }), code),
        ),
      ),
      modalError,
    );

    openModal({
      title: 'Scanner le QR code',
      wide: true,
      content,
      actions: [
        { label: 'Annuler', onClick: (close) => close() },
        {
          label: 'Activer',
          variant: 'btn-primary',
          onClick: async (close) => {
            try {
              await authApi.enableTotp(code.value);
              toast('Double authentification activée');
              close();
              refresh();
            } catch (err) {
              modalError.textContent = err.message;
              modalError.hidden = false;
            }
          },
        },
      ],
    });
  }

  async function disableTotp() {
    const password = await promptModal({
      title: 'Désactiver la double authentification',
      description: 'Confirme ton mot de passe pour retirer la vérification en deux étapes.',
      label: 'Mot de passe',
      type: 'password',
      confirmLabel: 'Désactiver',
    });
    if (!password) return;
    try {
      await authApi.disableTotp(password);
      toast('Double authentification désactivée');
      refresh();
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  return el('div', { class: 'section' },
    panel('Mot de passe', 'Modifie le mot de passe de ton compte. Les autres sessions sont fermées.', passwordForm),
    totpPanel,
  );
}

/* ------------------------------------------------------------- les comptes -- */

function statusBadge(user) {
  if (user.status === 'banned') return el('span', { class: 'badge badge-danger', text: 'Désactivé' });
  if (user.status === 'suspended') {
    return el('span', {
      class: 'badge badge-warn',
      text: user.suspendedUntil ? `Suspendu · ${formatDate(user.suspendedUntil)}` : 'Suspendu',
    });
  }
  return el('span', { class: 'badge badge-ok', text: 'Actif' });
}

function accountsPanel(viewer) {
  const host = el('div', {}, skeletonList(3));

  const load = async () => {
    try {
      const { users } = await adminApi.list();
      host.replaceChildren(usersTable(users, viewer, load));
    } catch (error) {
      host.replaceChildren(el('p', { class: 'form-error', text: error.message }));
    }
  };

  load();

  return el('div', { class: 'section' },
    el('section', { class: 'panel panel-wide' },
      el('div', { class: 'panel-head' },
        el('div', {},
          el('h2', { text: 'Comptes' }),
          el('p', { text: 'Crée des accès, suspends-les temporairement ou définitivement. Seul toi peux gérer les comptes.' }),
        ),
        el('button', { class: 'btn btn-primary btn-sm', type: 'button', onclick: () => createUserDialog(load) },
          icon('plus'), el('span', { text: 'Nouveau compte' })),
      ),
      el('div', { class: 'panel-body' }, host),
    ),
  );
}

function usersTable(users, viewer, reload) {
  const table = el('table', { class: 'users-table' },
    el('thead', {}, el('tr', {},
      el('th', { text: 'Compte' }),
      el('th', { class: 'col-hide-sm', text: 'Rôle' }),
      el('th', { text: 'Statut' }),
      el('th', { class: 'col-hide-sm', text: 'Dernière connexion' }),
      el('th', { text: '' }),
    )),
  );

  const body = el('tbody');
  for (const user of users) {
    const isSelf = user.id === viewer.id;
    const menuButton = el('button', {
      class: 'icon-btn icon-btn-sm',
      type: 'button',
      'aria-label': `Gérer ${user.name}`,
    }, icon('dots'));
    menuButton.addEventListener('click', () => userMenu(menuButton, user, isSelf, reload));

    body.append(el('tr', {},
      el('td', {},
        el('div', { class: 'user-cell' },
          el('span', { class: 'avatar', text: (user.name || user.username).slice(0, 2).toUpperCase() }),
          el('div', {},
            el('div', { class: 'user-name', text: user.name }),
            el('div', { class: 'user-login', text: `@${user.username}` }),
          ),
        ),
      ),
      el('td', { class: 'col-hide-sm' },
        el('span', { class: `badge ${user.role === 'admin' ? 'badge-accent' : ''}`, text: user.role === 'admin' ? 'Admin' : 'Utilisateur' })),
      el('td', {}, statusBadge(user)),
      el('td', { class: 'col-hide-sm', text: user.lastLoginAt ? formatDateTime(user.lastLoginAt) : 'Jamais' }),
      el('td', {}, el('div', { class: 'table-actions' }, menuButton)),
    ));
  }

  table.append(body);
  return table;
}

function userMenu(anchor, user, isSelf, reload) {
  const items = [
    {
      label: 'Réinitialiser le mot de passe',
      icon: 'key',
      onClick: () => resetPasswordDialog(user, reload),
    },
  ];

  if (!isSelf) {
    items.push('-');
    if (user.status === 'active') {
      items.push(
        { label: 'Suspendre temporairement', icon: 'lock', onClick: () => suspendDialog(user, reload) },
        {
          label: 'Suspendre définitivement',
          icon: 'shield',
          danger: true,
          onClick: async () => {
            const confirmed = await confirmModal({
              title: `Désactiver « ${user.name} » ?`,
              description: 'Le compte ne pourra plus se connecter. Tu pourras le réactiver plus tard.',
              confirmLabel: 'Désactiver',
              danger: true,
            });
            if (!confirmed) return;
            try {
              await adminApi.update(user.id, { status: 'banned' });
              toast('Compte désactivé');
              reload();
            } catch (error) {
              toast(error.message, 'error');
            }
          },
        },
      );
    } else {
      items.push({
        label: 'Réactiver le compte',
        icon: 'check',
        onClick: async () => {
          try {
            await adminApi.update(user.id, { status: 'active' });
            toast('Compte réactivé');
            reload();
          } catch (error) {
            toast(error.message, 'error');
          }
        },
      });
    }
    items.push('-');
    items.push({
      label: 'Supprimer le compte',
      icon: 'trash',
      danger: true,
      onClick: async () => {
        const confirmed = await confirmModal({
          title: `Supprimer « ${user.name} » ?`,
          description: 'Cette action est définitive : le compte et ses sessions seront supprimés.',
          confirmLabel: 'Supprimer',
          danger: true,
        });
        if (!confirmed) return;
        try {
          await adminApi.remove(user.id);
          toast('Compte supprimé');
          reload();
        } catch (error) {
          toast(error.message, 'error');
        }
      },
    });
  }

  if (isSelf) {
    items.push('-');
    items.push({ label: 'Ton propre compte', onClick: () => {} });
  }

  openMenu(anchor, items);
}

function suspendDialog(user, reload) {
  const select = el('select', { class: 'select', style: { width: '100%', height: '36px' } },
    el('option', { value: String(60 * 60 * 1000), text: '1 heure' }),
    el('option', { value: String(24 * 60 * 60 * 1000), text: '24 heures' }),
    el('option', { value: String(7 * 24 * 60 * 60 * 1000), text: '7 jours' }),
    el('option', { value: String(30 * 24 * 60 * 60 * 1000), text: '30 jours' }),
    el('option', { value: 'forever', text: 'Jusqu’à réactivation manuelle' }),
  );

  openModal({
    title: `Suspendre « ${user.name} »`,
    description: 'Le compte sera bloqué immédiatement et ses sessions fermées.',
    content: el('label', { class: 'field' },
      el('span', { class: 'field-label', text: 'Durée de la suspension' }),
      select,
    ),
    actions: [
      { label: 'Annuler', onClick: (close) => close() },
      {
        label: 'Suspendre',
        variant: 'btn-danger',
        onClick: async (close) => {
          const value = select.value;
          const suspendedUntil = value === 'forever' ? null : Date.now() + Number(value);
          try {
            await adminApi.update(user.id, { status: 'suspended', suspendedUntil });
            toast('Compte suspendu');
            close();
            reload();
          } catch (error) {
            toast(error.message, 'error');
          }
        },
      },
    ],
  });
}

function resetPasswordDialog(user, reload) {
  const input = el('input', { class: 'input', type: 'text', autocomplete: 'off', placeholder: 'Nouveau mot de passe' });
  const error = el('p', { class: 'form-error', hidden: true });

  openModal({
    title: `Mot de passe de « ${user.name} »`,
    description: 'Communique le nouveau mot de passe à la personne concernée. Toutes ses sessions seront fermées.',
    content: el('div', {},
      el('label', { class: 'field' },
        el('span', { class: 'field-label', text: 'Nouveau mot de passe' }),
        input,
        el('span', { class: 'field-hint', text: '8 caractères minimum.' }),
      ),
      error,
    ),
    actions: [
      { label: 'Annuler', onClick: (close) => close() },
      {
        label: 'Enregistrer',
        variant: 'btn-primary',
        onClick: async (close) => {
          try {
            await adminApi.setPassword(user.id, input.value);
            toast('Mot de passe réinitialisé');
            close();
            reload();
          } catch (err) {
            error.textContent = err.message;
            error.hidden = false;
          }
        },
      },
    ],
  });
}

function createUserDialog(reload) {
  const name = el('input', { class: 'input', placeholder: 'Nom affiché', maxlength: '60' });
  const username = el('input', { class: 'input', placeholder: 'identifiant', autocapitalize: 'none', spellcheck: 'false' });
  const password = el('input', { class: 'input', type: 'text', placeholder: 'mot de passe' });
  const role = el('select', { class: 'select', style: { width: '100%', height: '36px' } },
    el('option', { value: 'user', text: 'Utilisateur' }),
    el('option', { value: 'admin', text: 'Administrateur' }),
  );
  const error = el('p', { class: 'form-error', hidden: true });

  openModal({
    title: 'Nouveau compte',
    description: 'Le compte pourra se connecter immédiatement avec ces identifiants.',
    content: el('div', {},
      el('label', { class: 'field' }, el('span', { class: 'field-label', text: 'Nom affiché' }), name),
      el('label', { class: 'field' },
        el('span', { class: 'field-label', text: 'Identifiant' }), username,
        el('span', { class: 'field-hint', text: '3 à 32 caractères : lettres, chiffres, point, tiret, souligné.' })),
      el('label', { class: 'field' },
        el('span', { class: 'field-label', text: 'Mot de passe' }), password,
        el('span', { class: 'field-hint', text: '8 caractères minimum.' })),
      el('label', { class: 'field' }, el('span', { class: 'field-label', text: 'Rôle' }), role),
      error,
    ),
    actions: [
      { label: 'Annuler', onClick: (close) => close() },
      {
        label: 'Créer le compte',
        variant: 'btn-primary',
        onClick: async (close) => {
          try {
            await adminApi.create({
              name: name.value.trim(),
              username: username.value.trim(),
              password: password.value,
              role: role.value,
            });
            toast('Compte créé');
            close();
            reload();
          } catch (err) {
            error.textContent = err.message;
            error.hidden = false;
          }
        },
      },
    ],
  });
}

/* --------------------------------------------------------- administration -- */

export function adminView(params) {
  const user = session.user;
  if (!user || user.role !== 'admin') return notFoundView();

  const items = [
    { id: 'tracks', label: 'Titres' },
    { id: 'albums', label: 'Albums' },
    { id: 'accounts', label: 'Comptes' },
  ];
  const requested = params.get('tab') || 'tracks';
  const active = items.some((item) => item.id === requested) ? requested : 'tracks';

  const body = active === 'albums'
    ? adminAlbumsPanel()
    : active === 'accounts'
      ? accountsPanel(user)
      : adminTracksPanel();

  return el('div', { class: 'page' },
    el('header', { class: 'page-intro' },
      el('span', { class: 'eyebrow', text: 'Administration' }),
      el('h1', { text: 'Gestion de la musique' }),
      el('p', { text: 'Importe des titres, corrige leurs informations, réorganise les albums et gère les comptes.' }),
    ),
    el('div', { class: 'settings' },
      el('div', { class: 'settings-tabs', role: 'tablist' },
        ...items.map((item) => el('button', {
          class: `settings-tab${item.id === active ? ' active' : ''}`,
          type: 'button',
          role: 'tab',
          'aria-selected': String(item.id === active),
          text: item.label,
          onclick: () => { location.hash = `#/admin?tab=${item.id}`; },
        })),
      ),
      body,
    ),
  );
}

function adminField(label, input, hint) {
  return el('label', { class: 'field' },
    el('span', { class: 'field-label', text: label }),
    input,
    hint ? el('span', { class: 'field-hint', text: hint }) : null,
  );
}

function adminThumb(item, fallback) {
  if (item.hasCover) {
    const id = item.coverTrackId || item.id;
    return el('img', { class: 'admin-thumb', src: `/cover/${id}.jpg`, alt: '', loading: 'lazy' });
  }
  return el('span', { class: 'admin-thumb admin-thumb-empty', text: initials(fallback || item.title || '?') });
}

function adminReloadLibrary() {
  Lib.load()
    .then(() => refresh())
    .catch(() => refresh());
}

function adminTracksPanel() {
  const filter = el('input', {
    class: 'input',
    type: 'search',
    placeholder: 'Filtrer par titre, artiste ou album',
    'aria-label': 'Filtrer les titres',
  });
  const fileInput = el('input', { type: 'file', accept: 'audio/*,.flac,.m4a,.opus,.wav', multiple: true, hidden: true });
  const progress = el('div', { class: 'admin-progress', hidden: true },
    el('div', { class: 'admin-progress-bar' }, el('div', { class: 'admin-progress-fill' })),
    el('span', { class: 'admin-progress-label' }),
  );
  const tableHost = el('div', {}, skeletonList(3));
  let tracks = [];

  const uploadButton = el('button', {
    class: 'btn btn-primary btn-sm',
    type: 'button',
    'aria-label': 'Importer un titre',
    title: 'Importer un titre',
  }, icon('plus'), el('span', { text: 'Importer un titre' }));
  uploadButton.addEventListener('click', () => fileInput.click());

  const draw = () => {
    const needle = filter.value.trim().toLowerCase();
    const rows = needle
      ? tracks.filter((track) => `${track.title} ${track.artist} ${track.album}`.toLowerCase().includes(needle))
      : tracks;

    if (!tracks.length) {
      tableHost.replaceChildren(emptyState({
        iconName: 'music',
        title: 'Bibliothèque vide',
        text: 'Importe un premier fichier audio pour commencer.',
      }));
      return;
    }

    const table = el('table', { class: 'users-table' },
      el('thead', {}, el('tr', {},
        el('th', { text: 'Titre' }),
        el('th', { class: 'col-hide-sm', text: 'Album' }),
        el('th', { class: 'col-hide-sm', text: 'Année' }),
        el('th', { text: 'Durée' }),
        el('th', { text: '' }),
      )),
    );
    const body = el('tbody');
    for (const track of rows) {
      const button = el('button', {
        class: 'icon-btn icon-btn-sm',
        type: 'button',
        'aria-label': `Gérer ${track.title}`,
      }, icon('dots'));
      button.addEventListener('click', () => adminTrackMenu(button, track, reload));

      body.append(el('tr', {},
        el('td', {},
          el('div', { class: 'admin-track' },
            adminThumb(track, track.title),
            el('div', {},
              el('div', { class: 'user-name', text: track.title }),
              el('div', { class: 'user-login', text: track.artist }),
            ),
          ),
        ),
        el('td', { class: 'col-hide-sm', text: track.album || '—' }),
        el('td', { class: 'col-hide-sm', text: track.year ? String(track.year) : '—' }),
        el('td', { text: fmtTime(track.duration || 0) }),
        el('td', {}, el('div', { class: 'table-actions' }, button)),
      ));
    }
    table.append(body);
    tableHost.replaceChildren(rows.length ? table : el('p', { class: 'admin-hint', text: 'Aucun titre ne correspond à ce filtre.' }));
  };

  const reload = async () => {
    try {
      const data = await adminApi.tracks();
      tracks = data.tracks || [];
      draw();
    } catch (error) {
      tableHost.replaceChildren(el('p', { class: 'form-error', text: error.message }));
    }
  };

  const startUpload = (files) => {
    if (!files.length) return;
    const album = el('input', { class: 'input', placeholder: 'Nom de l’album', maxlength: '200' });
    const artist = el('input', { class: 'input', placeholder: 'Artiste', maxlength: '200' });
    openModal({
      title: `Importer ${files.length} titre${files.length > 1 ? 's' : ''}`,
      description: 'Les fichiers sont copiés dans la bibliothèque du serveur.',
      content: el('div', {},
        adminField('Album', album, 'Facultatif : laisse vide pour ranger dans « Imports ».'),
        adminField('Artiste', artist, 'Facultatif : sinon les tags du fichier sont utilisés.'),
      ),
      actions: [
        { label: 'Annuler', onClick: (close) => close() },
        {
          label: 'Importer',
          variant: 'btn-primary',
          onClick: async (close) => {
            close();
            const meta = { album: album.value.trim(), artist: artist.value.trim() };
            progress.hidden = false;
            const fill = progress.querySelector('.admin-progress-fill');
            const label = progress.querySelector('.admin-progress-label');
            let done = 0;
            const failures = [];
            for (const file of files) {
              label.textContent = `${file.name} · ${done + 1}/${files.length}`;
              fill.style.width = '0%';
              try {
                await adminApi.uploadTrack(file, meta, (ratio) => {
                  fill.style.width = `${Math.round(ratio * 100)}%`;
                });
                done += 1;
              } catch (error) {
                failures.push(`${file.name} : ${error.message}`);
              }
            }
            progress.hidden = true;
            if (done) toast(`${done} titre${done > 1 ? 's' : ''} importé${done > 1 ? 's' : ''}`);
            if (failures.length) toast(failures[0], 'error');
            await Lib.load().catch(() => {});
            refresh();
            reload();
          },
        },
      ],
    });
  };

  fileInput.addEventListener('change', () => {
    startUpload([...fileInput.files]);
    fileInput.value = '';
  });
  filter.addEventListener('input', debounce(draw, 120));

  reload();

  return el('div', { class: 'section' },
    el('section', { class: 'panel panel-wide' },
      el('div', { class: 'panel-head' },
        el('div', {},
          el('h2', { text: 'Titres' }),
          el('p', { text: 'Importe des fichiers audio, corrige le titre, l’artiste ou l’album de chaque piste.' }),
        ),
        el('div', { class: 'admin-actions' }, uploadButton, fileInput),
      ),
      el('div', { class: 'panel-body' }, filter, progress, tableHost),
    ),
  );
}

/** Saisie manuelle des paroles d'un titre (prioritaires sur la recherche automatique). */
function adminLyricsDialog(track, reload) {
  const textarea = el('textarea', {
    class: 'input',
    rows: '12',
    placeholder: 'Colle ici les paroles du morceau…',
    'aria-label': `Paroles de ${track.title}`,
  });
  const hint = el('p', { class: 'admin-hint', text: 'Chargement des paroles actuelles…' });

  openModal({
    title: `Paroles — ${track.title}`,
    description: track.artist,
    wide: true,
    content: el('div', { class: 'modal-form' },
      el('label', { class: 'field' },
        el('span', { class: 'field-label', text: 'Paroles' }),
        textarea,
      ),
      hint,
    ),
    actions: [
      { label: 'Fermer', onClick: (done) => done() },
      {
        label: 'Enregistrer',
        variant: 'btn-primary',
        onClick: async (done) => {
          if (!textarea.value.trim()) {
            toast('Les paroles ne peuvent pas être vides', 'error');
            return;
          }
          try {
            await adminApi.setLyrics(track.id, textarea.value);
            toast('Paroles enregistrées');
            done();
            reload?.();
          } catch (error) {
            toast(error.message, 'error');
          }
        },
      },
    ],
  });

  Lib.lyrics(track.id)
    .then((data) => {
      if (data?.available && data.plain) {
        textarea.value = data.plain;
        hint.textContent = data.source === 'manuel'
          ? 'Paroles personnalisées : elles sont toujours affichées pour ce titre.'
          : `Paroles récupérées automatiquement (${LYRICS_LABELS[data.source] || 'en ligne'}). Enregistrer les rend définitives.`;
      } else {
        hint.textContent = 'Aucune parole trouvée automatiquement. Colle-les ici puis enregistre.';
      }
    })
    .catch(() => {
      hint.textContent = 'Impossible de charger les paroles actuelles.';
    });
}

const LYRICS_LABELS = {
  fichier: 'fichier .lrc/.txt',
  lrclib: 'LRCLIB',
  'lyrics.ovh': 'lyrics.ovh',
  manuel: 'saisie manuelle',
};

function adminTrackMenu(anchor, track, reload) {
  openMenu(anchor, [
    { label: 'Modifier le titre', icon: 'pencil', onClick: () => adminTrackDialog(track, reload) },
    { label: 'Modifier les paroles', icon: 'lyrics', onClick: () => adminLyricsDialog(track, reload) },
    '-',
    {
      label: 'Supprimer le titre',
      icon: 'trash',
      danger: true,
      onClick: async () => {
        const confirmed = await confirmModal({
          title: `Supprimer « ${track.title} » ?`,
          description: 'Le fichier audio est supprimé du serveur. Cette action est définitive.',
          confirmLabel: 'Supprimer',
          danger: true,
        });
        if (!confirmed) return;
        try {
          await adminApi.removeTrack(track.id, true);
          toast('Titre supprimé');
          adminReloadLibrary();
          reload();
        } catch (error) {
          toast(error.message, 'error');
        }
      },
    },
  ]);
}

function adminTrackDialog(track, reload) {
  const title = el('input', { class: 'input', value: track.title, maxlength: '200' });
  const artist = el('input', { class: 'input', value: track.artist, maxlength: '200' });
  const album = el('input', { class: 'input', value: track.album, maxlength: '200' });
  const albumArtist = el('input', { class: 'input', value: track.albumArtist || track.artist, maxlength: '200' });
  const year = el('input', { class: 'input', type: 'number', min: '0', max: '2999', value: track.year ? String(track.year) : '' });
  const trackNo = el('input', { class: 'input', type: 'number', min: '0', value: track.trackNo ? String(track.trackNo) : '' });
  const genre = el('input', { class: 'input', value: track.genre || '', maxlength: '120' });
  const error = el('p', { class: 'form-error', hidden: true });

  openModal({
    title: 'Modifier le titre',
    description: 'Les changements sont enregistrés dans la bibliothèque du serveur.',
    wide: true,
    content: el('div', { class: 'admin-form' },
      adminField('Titre', title),
      adminField('Artiste', artist),
      adminField('Album', album),
      adminField('Artiste de l’album', albumArtist),
      adminField('Année', year),
      adminField('N° de piste', trackNo),
      adminField('Genre', genre),
      error,
    ),
    actions: [
      { label: 'Annuler', onClick: (close) => close() },
      {
        label: 'Enregistrer',
        variant: 'btn-primary',
        onClick: async (close) => {
          try {
            await adminApi.updateTrack(track.id, {
              title: title.value.trim(),
              artist: artist.value.trim(),
              album: album.value.trim(),
              albumArtist: albumArtist.value.trim(),
              year: year.value ? Number(year.value) : 0,
              trackNo: trackNo.value ? Number(trackNo.value) : 0,
              genre: genre.value.trim(),
            });
            toast('Titre mis à jour');
            close();
            adminReloadLibrary();
            reload();
          } catch (err) {
            error.textContent = err.message;
            error.hidden = false;
          }
        },
      },
    ],
  });
}

function adminAlbumsPanel() {
  const host = el('div', {}, skeletonList(3));
  let albums = [];

  const reload = async () => {
    try {
      const data = await adminApi.albums();
      albums = data.albums || [];
      draw();
    } catch (error) {
      host.replaceChildren(el('p', { class: 'form-error', text: error.message }));
    }
  };

  const draw = () => {
    if (!albums.length) {
      host.replaceChildren(emptyState({ iconName: 'album', title: 'Aucun album', text: 'Importe des titres pour créer des albums.' }));
      return;
    }
    const table = el('table', { class: 'users-table' },
      el('thead', {}, el('tr', {},
        el('th', { text: 'Album' }),
        el('th', { class: 'col-hide-sm', text: 'Artiste' }),
        el('th', { text: 'Titres' }),
        el('th', { class: 'col-hide-sm', text: 'Année' }),
        el('th', { text: '' }),
      )),
    );
    const body = el('tbody');
    for (const album of albums) {
      const button = el('button', {
        class: 'icon-btn icon-btn-sm',
        type: 'button',
        'aria-label': `Gérer ${album.title}`,
      }, icon('dots'));
      button.addEventListener('click', () => adminAlbumMenu(button, album, reload));

      body.append(el('tr', {},
        el('td', {},
          el('div', { class: 'admin-track' },
            adminThumb(album, album.title),
            el('div', { class: 'user-name', text: album.title }),
          ),
        ),
        el('td', { class: 'col-hide-sm', text: album.artist || '—' }),
        el('td', { text: `${album.trackCount || 0}` }),
        el('td', { class: 'col-hide-sm', text: album.year ? String(album.year) : '—' }),
        el('td', {}, el('div', { class: 'table-actions' }, button)),
      ));
    }
    table.append(body);
    host.replaceChildren(table);
  };

  reload();

  return el('div', { class: 'section' },
    el('section', { class: 'panel panel-wide' },
      el('div', { class: 'panel-head' },
        el('div', {},
          el('h2', { text: 'Albums' }),
          el('p', { text: 'Renomme un album, change son artiste ou son année pour tous ses titres d’un coup.' }),
        ),
      ),
      el('div', { class: 'panel-body' }, host),
    ),
  );
}

function adminAlbumMenu(anchor, album, reload) {
  openMenu(anchor, [
    { label: 'Modifier l’album', icon: 'pencil', onClick: () => adminAlbumDialog(album, reload) },
    '-',
    {
      label: 'Supprimer l’album',
      icon: 'trash',
      danger: true,
      onClick: async () => {
        const confirmed = await confirmModal({
          title: `Supprimer « ${album.title} » ?`,
          description: `Les ${album.trackCount || 0} titres de cet album et leurs fichiers seront supprimés du serveur.`,
          confirmLabel: 'Supprimer',
          danger: true,
        });
        if (!confirmed) return;
        try {
          await adminApi.removeAlbum(album.id, true);
          toast('Album supprimé');
          adminReloadLibrary();
          reload();
        } catch (error) {
          toast(error.message, 'error');
        }
      },
    },
  ]);
}

function adminAlbumDialog(album, reload) {
  const title = el('input', { class: 'input', value: album.title, maxlength: '200' });
  const artist = el('input', { class: 'input', value: album.artist || '', maxlength: '200' });
  const year = el('input', { class: 'input', type: 'number', min: '0', max: '2999', value: album.year ? String(album.year) : '' });
  const genre = el('input', { class: 'input', value: album.genre || '', maxlength: '120' });
  const error = el('p', { class: 'form-error', hidden: true });

  openModal({
    title: 'Modifier l’album',
    description: 'Ces informations s’appliquent à tous les titres de l’album.',
    content: el('div', {},
      adminField('Nom de l’album', title),
      adminField('Artiste', artist),
      adminField('Année', year),
      adminField('Genre', genre),
      error,
    ),
    actions: [
      { label: 'Annuler', onClick: (close) => close() },
      {
        label: 'Enregistrer',
        variant: 'btn-primary',
        onClick: async (close) => {
          try {
            await adminApi.updateAlbum(album.id, {
              title: title.value.trim(),
              artist: artist.value.trim(),
              year: year.value ? Number(year.value) : 0,
              genre: genre.value.trim(),
            });
            toast('Album mis à jour');
            close();
            adminReloadLibrary();
            reload();
          } catch (err) {
            error.textContent = err.message;
            error.hidden = false;
          }
        },
      },
    ],
  });
}

/* -------------------------------------------------------- téléchargements -- */

export function downloadsView() {
  const entries = offline.list();
  const total = offline.totalBytes();
  const supported = offline.supported();

  const list = el('div', { class: 'list dl-list' });
  if (!entries.length) {
    list.append(emptyState({
      iconName: 'download',
      title: 'Aucun téléchargement',
      text: 'Ouvre le menu « … » d’un titre puis <em>Télécharger pour hors ligne</em> pour l’écouter sans réseau.',
    }));
  } else {
    for (const entry of entries) list.append(downloadRow(entry));
  }

  return el('div', { class: 'page' },
    pageHead({
      kind: 'Hors ligne',
      title: 'Téléchargements',
      coverNode: el('div', { class: 'page-cover cover-icon' }, icon('download')),
      desc: 'Les titres téléchargés restent dans ce navigateur et se lisent sans connexion.',
      meta: [plural(entries.length, 'titre'), formatBytes(total)],
      actions: entries.length
        ? [el('button', { class: 'btn btn-ghost', type: 'button', onclick: clearAllDownloads },
          icon('trash'), el('span', { text: 'Tout supprimer' }))]
        : [],
    }),
    supported
      ? el('p', { class: 'dl-note', text: 'Astuce : ces fichiers ne sont pas synchronisés. Sur un autre appareil, télécharge à nouveau les titres voulus.' })
      : el('p', { class: 'form-error', text: 'Ce navigateur ne permet pas le stockage hors ligne (HTTPS requis).' }),
    list,
  );
}

function downloadRow(entry) {
  const track = Lib.track(entry.id);
  const coverId = track?.coverTrackId || (track?.hasCover ? track.id : entry.coverId);
  const art = el('div', { class: 'dl-art' },
    coverId
      ? el('img', { src: `/cover/${coverId}.jpg`, alt: '', loading: 'lazy' })
      : el('span', { class: 'art-letter', text: initials(entry.title) }));

  return el('div', { class: 'dl-row' },
    art,
    el('div', { class: 'dl-text' },
      el('span', { class: 'dl-title', text: entry.title }),
      el('span', { class: 'dl-sub', text: `${entry.artist} · ${formatBytes(entry.size)}` }),
    ),
    el('button', {
      class: 'icon-btn',
      type: 'button',
      'aria-label': `Lire ${entry.title}`,
      onclick: () => playDownloaded(entry),
    }, icon('play')),
    el('button', {
      class: 'icon-btn',
      type: 'button',
      'aria-label': `Supprimer ${entry.title} des téléchargements`,
      onclick: async () => {
        await offline.remove(entry.id);
        toast('Téléchargement supprimé');
        refresh();
      },
    }, icon('trash')),
  );
}

function playDownloaded(entry) {
  const track = Lib.track(entry.id);
  if (!track) {
    toast('Ce titre n’est plus dans la bibliothèque', 'error');
    return;
  }
  player.playTracks([track], 0, 'Hors ligne');
}

async function clearAllDownloads() {
  const confirmed = await confirmModal({
    title: 'Supprimer tous les téléchargements ?',
    description: 'Les fichiers seront retirés de ce navigateur. La bibliothèque du serveur n’est pas modifiée.',
    confirmLabel: 'Tout supprimer',
    danger: true,
  });
  if (!confirmed) return;
  await offline.clear();
  toast('Téléchargements supprimés');
  refresh();
}

/* -------------------------------------------------------------------- 404 -- */

export function notFoundView(message = 'Page introuvable') {
  return el('div', { class: 'page' },
    emptyState({
      iconName: 'search',
      title: message,
      text: 'Cette page n’existe pas ou plus.',
      action: el('a', { class: 'btn btn-primary', href: '#/' }, el('span', { text: 'Retour à l’accueil' })),
    }),
  );
}
