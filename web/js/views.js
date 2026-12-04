import { el, icon, fmtLong, gradientFor, plural } from './util.js';
import { Lib, searchLibrary } from './api.js';
import { store } from './store.js';
import { player } from './player.js';
import {
  albumCard, artistCard, clockFace, emptyState, pageHead,
  sectionEntry, toast, trackCard, trackList,
} from './ui.js';

function shuffled(ids) {
  const copy = [...ids];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function playMix() {
  const ids = shuffled(Lib.allTracks().map((track) => track.id));
  if (!ids.length) {
    toast('Aucun titre dans la bibliothèque', 'music');
    return;
  }
  player.setQueue(ids, 0, 'Le mix de 11h');
  toast('Mix de 11h lancé');
}

function playButton(tracks, label, options = {}) {
  return el('button', {
    class: `play-fab${options.small ? ' small' : ''}`,
    type: 'button',
    'aria-label': `Lire ${label}`,
    onclick: () => {
      if (!tracks.length) {
        toast('Rien à lire ici', 'music');
        return;
      }
      const ids = options.shuffle ? shuffled(tracks.map((t) => t.id)) : tracks.map((t) => t.id);
      player.setQueue(ids, 0, label);
    },
  }, icon('play'));
}

function ghostButton(label, iconName, onClick) {
  return el('button', { class: 'btn btn-ghost', type: 'button', onclick: onClick },
    iconName ? icon(iconName) : null, el('span', { text: label }));
}

function libraryEmpty() {
  const dirs = (Lib.data?.musicDirs || []).join(', ') || '/DATA/Media/Music';
  return el('div', {},
    pageHead({
      kind: 'Bibliothèque',
      title: 'Onze Heure',
      item: { id: 'empty' },
      meta: ['Aucun titre pour le moment'],
    }),
    emptyState({
      iconName: 'music',
      title: 'Dépose de la musique, elle apparaîtra ici',
      text: `Le serveur lit les fichiers audio de <code>${dirs}</code>. Copie des MP3, FLAC, M4A ou OGG dans ce dossier : la bibliothèque se met à jour toute seule en quelques secondes.`,
    }),
  );
}

/* ---------------------------------------------------------------- accueil -- */

export function homeView() {
  const tracks = Lib.allTracks();
  if (!tracks.length) return libraryEmpty();

  const newest = Lib.newest(12);
  const albums = Lib.data.albums.slice(0, 16);
  const artists = Lib.data.artists.slice(0, 14);
  const hours = new Date().getHours();
  const greeting = hours >= 5 && hours < 12 ? 'Bonjour' : hours >= 12 && hours < 18 ? 'Bel après-midi' : 'Bonne soirée';

  const hero = el('section', { class: 'hero' },
    el('div', { class: 'hero-copy' },
      el('span', { class: 'eyebrow' }, el('span', { class: 'pulse' }), 'Il est onze heure quelque part'),
      el('h1', {}, 'La musique, ', el('em', {}, 'à onze heure'), '.'),
      el('p', { text: `${greeting} — ${plural(tracks.length, 'titre')} sur ton serveur, zéro pub, zéro compte. Juste tes fichiers et un lecteur qui tient la cadence.` }),
      el('div', { class: 'hero-actions' },
        el('button', { class: 'btn btn-primary', type: 'button', onclick: playMix },
          icon('play'), el('span', { text: 'Lancer le mix de 11h' })),
        el('a', { class: 'btn btn-ghost', href: '#/library' }, icon('library'), el('span', { text: 'Ma musique' })),
      ),
    ),
    clockFace(),
  );

  const newestRail = el('div', { class: 'rail' },
    ...newest.map((track) => trackCard(track, newest)),
  );

  const albumRail = el('div', { class: 'rail' }, ...albums.map((album) => albumCard(album)));
  const artistRail = el('div', { class: 'rail' }, ...artists.map((artist) => artistCard(artist)));

  const topList = trackList(tracks.slice(0, 8), { label: 'Accueil', showHead: true });

  return el('div', {},
    hero,
    sectionEntry('Nouveautés', { sub: 'Les derniers fichiers ajoutés au serveur', href: '#/library' }, newestRail),
    albums.length ? sectionEntry('Albums', { sub: plural(albums.length, 'album') }, albumRail) : null,
    artists.length ? sectionEntry('Artistes', { sub: plural(artists.length, 'artiste') }, artistRail) : null,
    sectionEntry('Tous les titres', { sub: plural(tracks.length, 'titre') }, topList),
  );
}

/* -------------------------------------------------------------------- mix -- */

export function mixView() {
  const tracks = Lib.allTracks();
  if (!tracks.length) return libraryEmpty();

  return el('div', {},
    pageHead({
      kind: 'Mix',
      title: 'Le mix de 11h',
      item: { id: 'mix' },
      desc: 'Un tirage aléatoire dans toute la bibliothèque. Ça change à chaque lancement, comme les aiguilles.',
      meta: [plural(tracks.length, 'titre'), fmtLong(tracks.reduce((sum, t) => sum + t.duration, 0))],
      gradient: 'linear-gradient(140deg, rgba(67, 230, 195, 0.34), rgba(177, 75, 255, 0.22) 55%, transparent 80%)',
      actions: [
        el('button', { class: 'btn btn-primary', type: 'button', onclick: playMix }, icon('clock'), el('span', { text: 'Relancer le mix' })),
      ],
    }),
    trackList(tracks, { label: 'Le mix de 11h' }),
  );
}

/* ------------------------------------------------------------- recherche --- */

export function searchView(params) {
  const query = (params.get('q') || '').trim();
  const genres = Lib.data?.genres || [];
  const results = searchLibrary(query);
  const container = el('div', {});

  if (!query) {
    container.append(el('div', { class: 'section-head' },
      el('div', {}, el('h2', { text: 'Explorer' }), el('div', { class: 'sub', text: 'Tape un titre, un artiste ou pioche dans un genre' })),
    ));

    if (store.state.searches.length) {
      container.append(el('div', { class: 'chips' },
        ...store.state.searches.map((term) => el('a', { class: 'chip', href: `#/search?q=${encodeURIComponent(term)}`, text: term })),
      ));
    }

    if (genres.length) {
      container.append(el('div', { class: 'genre-grid' },
        ...genres.slice(0, 12).map((genre) => el('a', {
          class: 'genre-tile',
          href: `#/genre/${encodeURIComponent(genre.name)}`,
          style: { '--tile-bg': gradientFor(genre.name, 40) },
        }, el('span', { text: genre.name }))),
      ));
    } else {
      container.append(emptyState({
        iconName: 'search',
        title: 'Aucun genre détecté',
        text: 'Les genres viennent des métadonnées de tes fichiers. Ajoute des tags (ID3) pour voir apparaître des tuiles ici.',
      }));
    }
    return container;
  }

  container.append(el('div', { class: 'section-head' },
    el('div', {}, el('h2', { text: `Résultats pour « ${query} »` }),
      el('div', { class: 'sub', text: `${results.tracks.length + results.albums.length + results.artists.length} résultat(s)` })),
  ));

  if (results.artists.length) {
    container.append(sectionEntry('Artistes', {}, el('div', { class: 'grid' },
      ...results.artists.map((artist) => artistCard(artist)))));
  }
  if (results.albums.length) {
    container.append(sectionEntry('Albums', {}, el('div', { class: 'grid' },
      ...results.albums.map((album) => albumCard(album)))));
  }
  if (results.tracks.length) {
    container.append(sectionEntry('Titres', {}, trackList(results.tracks, { label: `Recherche : ${query}` })));
  }
  if (!results.tracks.length && !results.albums.length && !results.artists.length) {
    container.append(emptyState({
      iconName: 'search',
      title: 'Rien trouvé',
      text: `Aucun titre ne correspond à « ${query} ».`,
    }));
  }
  return container;
}

/* ------------------------------------------------------------------ album -- */

export function albumView(id) {
  const album = Lib.album(id);
  if (!album) return notFoundView('Album introuvable');
  const tracks = Lib.albumTracks(album);
  const total = tracks.reduce((sum, track) => sum + track.duration, 0);

  return el('div', {},
    pageHead({
      kind: 'Album',
      title: album.title,
      item: album,
      desc: null,
      meta: [
        el('a', { href: `#/artist/${album.artistId}`, text: album.artist }),
        album.year ? String(album.year) : null,
        plural(tracks.length, 'titre'),
        fmtLong(total),
      ],
      gradient: gradientFor(album.id, 30),
      actions: [
        playButton(tracks, album.title),
        ghostButton('Aléatoire', 'shuffle', () => {
          player.setQueue(shuffled(tracks.map((t) => t.id)), 0, album.title);
        }),
        ghostButton('Ajouter à la file', 'queue', () => {
          player.enqueue(tracks.map((t) => t.id));
          toast(plural(tracks.length, 'titre ajouté', 'titres ajoutés'));
        }),
      ],
    }),
    trackList(tracks, { label: album.title }),
  );
}

/* ---------------------------------------------------------------- artiste -- */

export function artistView(id) {
  const artist = Lib.artist(id);
  if (!artist) return notFoundView('Artiste introuvable');
  const tracks = Lib.artistTracks(artist);
  const albums = (artist.albumIds || []).map((albumId) => Lib.album(albumId)).filter(Boolean);
  const top = [...tracks].slice(0, 8);

  return el('div', {},
    pageHead({
      kind: 'Artiste',
      title: artist.name,
      item: artist,
      round: true,
      meta: [plural(albums.length, 'album'), plural(tracks.length, 'titre')],
      gradient: gradientFor(artist.id, 24),
      actions: [
        playButton(tracks, artist.name),
        ghostButton('Aléatoire', 'shuffle', () => player.setQueue(shuffled(tracks.map((t) => t.id)), 0, artist.name)),
      ],
    }),
    sectionEntry('Les plus écoutés', {}, trackList(top, { label: artist.name })),
    albums.length ? sectionEntry('Albums', { sub: plural(albums.length, 'album') },
      el('div', { class: 'grid' }, ...albums.map((album) => albumCard(album)))) : null,
  );
}

/* ------------------------------------------------------------------ genre -- */

export function genreView(name) {
  const genre = (Lib.data?.genres || []).find((g) => g.name.toLowerCase() === String(name).toLowerCase())
    || (Lib.data?.genres || []).find((g) => g.name.toLowerCase().includes(String(name).toLowerCase()));
  if (!genre) return notFoundView('Genre introuvable');

  const tracks = genre.trackIds.map((id) => Lib.track(id)).filter(Boolean);
  return el('div', {},
    pageHead({
      kind: 'Genre',
      title: genre.name,
      item: { id: `genre-${genre.name}` },
      meta: [plural(tracks.length, 'titre')],
      gradient: gradientFor(genre.name, 40),
      actions: [playButton(tracks, genre.name)],
    }),
    trackList(tracks, { label: genre.name }),
  );
}

/* ------------------------------------------------------------ ma musique -- */

export function libraryView() {
  const tracks = Lib.allTracks();
  if (!tracks.length) return libraryEmpty();

  const albums = Lib.data.albums;
  const genres = Lib.data.genres || [];

  return el('div', {},
    pageHead({
      kind: 'Ma musique',
      title: 'Tout ce que le serveur connaît',
      item: { id: 'library' },
      meta: [
        plural(tracks.length, 'titre'),
        plural(albums.length, 'album'),
        fmtLong(tracks.reduce((sum, track) => sum + track.duration, 0)),
      ],
      actions: [
        playButton(tracks, 'Ma musique'),
        ghostButton('Aléatoire', 'shuffle', () => player.setQueue(shuffled(tracks.map((t) => t.id)), 0, 'Ma musique')),
      ],
    }),
    genres.length ? el('div', { class: 'chips' },
      ...genres.slice(0, 14).map((genre) => el('a', {
        class: 'chip',
        href: `#/genre/${encodeURIComponent(genre.name)}`,
        text: `${genre.name} · ${genre.count}`,
      }))) : null,
    sectionEntry('Albums', { sub: plural(albums.length, 'album') },
      el('div', { class: 'grid' }, ...albums.map((album) => albumCard(album)))),
    sectionEntry('Titres', { sub: plural(tracks.length, 'titre') }, trackList(tracks, { label: 'Ma musique' })),
  );
}

/* ------------------------------------------------------------- titres aimés */

export function likedView() {
  const tracks = store.state.likes.map((id) => Lib.track(id)).filter(Boolean);
  if (!tracks.length) {
    return el('div', {},
      pageHead({ kind: 'Playlist', title: 'Titres aimés', item: { id: 'liked' }, meta: ['0 titre'] }),
      emptyState({
        iconName: 'heart',
        title: 'Aucun titre aimé',
        text: 'Clique sur le cœur à côté d’un titre : il atterrit ici, et le compteur suit ton humeur.',
      }),
    );
  }

  return el('div', {},
    pageHead({
      kind: 'Playlist',
      title: 'Titres aimés',
      item: { id: 'liked' },
      meta: [plural(tracks.length, 'titre'), fmtLong(tracks.reduce((sum, t) => sum + t.duration, 0))],
      gradient: 'linear-gradient(140deg, rgba(255, 77, 141, 0.4), rgba(177, 75, 255, 0.2) 60%, transparent)',
      actions: [
        playButton(tracks, 'Titres aimés'),
        ghostButton('Aléatoire', 'shuffle', () => player.setQueue(shuffled(tracks.map((t) => t.id)), 0, 'Titres aimés')),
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

  const listWrap = el('div', {});
  if (!tracks.length) {
    listWrap.append(emptyState({
      iconName: 'plus',
      title: 'Cette playlist est vide',
      text: 'Ouvre le menu « … » d’un titre puis <em>Ajouter à une playlist</em> pour la remplir.',
    }));
  } else {
    listWrap.append(trackList(tracks, { label: playlist.name }));
  }

  return el('div', {},
    pageHead({
      kind: 'Playlist',
      title: playlist.name,
      item: { id: playlist.id, title: playlist.name },
      meta: [plural(tracks.length, 'titre'), total ? fmtLong(total) : null],
      gradient: gradientFor(playlist.id, 34),
      actions: [
        playButton(tracks, playlist.name),
        ghostButton('Renommer', 'pencil', () => {
          const name = window.prompt('Nouveau nom de la playlist', playlist.name);
          if (!name) return;
          store.renamePlaylist(playlist.id, name);
          window.dispatchEvent(new Event('oh:refresh'));
        }),
        ghostButton('Supprimer', 'trash', () => {
          if (!window.confirm(`Supprimer « ${playlist.name} » ?`)) return;
          store.deletePlaylist(playlist.id);
          location.hash = '#/library';
          toast('Playlist supprimée', 'trash');
        }),
      ],
    }),
    listWrap,
  );
}

/* ----------------------------------------------------------------- 404 ---- */

export function notFoundView(message = 'Page introuvable') {
  return el('div', {},
    emptyState({
      iconName: 'search',
      title: message,
      text: 'Cette page n’existe pas (ou plus). Retourne à l’accueil, il y a de la musique qui attend.',
      action: el('a', { class: 'btn btn-primary', href: '#/' }, el('span', { text: 'Retour à l’accueil' })),
    }),
  );
}

