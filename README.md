# Onze Heure

> Le diseur de sons. Il est toujours onze heure quelque part.

Un clone de Deezer auto-hébergé : navigateur + application Android, bibliothèque
locale, zéro compte, zéro publicité. Le nom est le jeu de mot : **onze heure**
(11:00) sonne comme *deezer*, et la numérotation des titres reprend l'horloge
(`11:01`, `11:02`, …).

- **Web** : https://music.chorizo.dpdns.org (tunnel Cloudflare → serveur local)
- **Réseau local** : http://192.168.1.193:3300 (et :6767, même application)
- **Android** : APK signé, mise à jour automatique depuis les releases GitHub
- **Serveur** : Debian, `/home/tear/onze-heure`, service systemd utilisateur

## Architecture

```
web/                 application web (HTML/CSS/JS natif, aucune compilation)
  index.html          coquille + sprite d'icônes
  css/app.css         thème sombre, grille de pochettes, lecteur
  js/main.js          routeur, barre latérale, câblage du lecteur
  js/views.js         accueil, recherche, album, artiste, genre, playlists
  js/ui.js            cartes, lignes de titres, menus, toasts
  js/player.js        file d'attente, aléatoire, répétition, MediaSession
  js/store.js         likes, playlists, volume (localStorage)
  js/api.js           chargement de la bibliothèque
server/              serveur HTTP Node 20, zéro dépendance
  src/scan.js         scan ffprobe → catalogue JSON + extraction des pochettes
  src/index.js        API, streaming HTTP Range, fichiers statiques, veille dossier
  scripts/make-demo-tracks.sh  5 titres de démo synthétisés par ffmpeg
android/             application Android (WebView + auto-update)
  app/                manifeste, Java, ressources
  icons/make-icons.js génère les icônes PNG (cadran à 11:00)
  build.sh            aapt2 → javac → d8 → zipalign → apksigner (sans Gradle)
deploy/              services systemd + script Cloudflare
```

## Musique

Le serveur scanne deux dossiers :

- `/DATA/Media/Music` (bibliothèque principale)
- `/home/tear/onze-heure/music` (démo + dépôt rapide)

Formats : MP3, FLAC, M4A/AAC, OGG/OPUS, WAV, WavPack, WMA, AIFF, APE.
Les métadonnées (titre, artiste, album, année, genre, numéro de piste) viennent
des tags ; la pochette est extraite du fichier avec ffmpeg. Un scan est déclenché
au démarrage, toutes les 5 minutes et à chaque modification du dossier.

```bash
# ajouter de la musique puis forcer un scan
cp /chemin/album/*.mp3 ~/onze-heure/music/
curl -X POST http://127.0.0.1:3300/api/rescan
```

## Serveur

```bash
systemctl --user status onze-heure
systemctl --user restart onze-heure
journalctl --user -u onze-heure -f
```

| Méthode | Route | Rôle |
| --- | --- | --- |
| GET | `/api/library` | catalogue complet (titres, albums, artistes, genres) |
| GET | `/api/track?id=…` | un titre |
| GET | `/health` | état + nombre de titres |
| POST | `/api/rescan` | relance un scan |
| GET | `/stream/<id>` | audio, supporte `Range` (seek) |
| GET | `/cover/<id>.jpg` | pochette extraite |

Le serveur écoute sur **6767** (cible du tunnel Cloudflare) et **3300** (secours
sur le réseau local), en IPv4 et IPv6 — cloudflared résout `localhost` en `::1`.

Variables d'environnement : `PORTS` (`6767,3300`), `MUSIC_DIRS` (séparés par `:`),
`SCAN_INTERVAL_MS`, `WEB_DIR`, `DATA_DIR`.

## Tunnel Cloudflare

Le tunnel tourne en service **utilisateur** (aucun droit root nécessaire) :

```bash
sudo cloudflared service install <token>     # variante root, non utilisée ici
systemctl --user status cloudflared-musique  # variante en place
```

Le tunnel `cf98c637-3879-41b9-a889-f1ff516e841d` est configuré côté Cloudflare
avec la route `music.chorizo.dpdns.org → http://localhost:6767` ; le serveur
doit donc écouter sur 6767 (c'est le cas). Vérification :

```bash
curl -s https://music.chorizo.dpdns.org/health
```

Si un jour le DNS ou la route disparaît, il faut un jeton d'API Cloudflare
(droits `Zone:DNS:Edit` + `Account:Cloudflare Tunnel:Edit`) :

```bash
CF_API_TOKEN=xxxxx node deploy/setup-cloudflare.mjs
```

Le script crée le CNAME `music` vers `<tunnel-id>.cfargotunnel.com` et republie
la route d'ingress. À la main : Zero Trust → Networks → Tunnels → tunnel
`cf98c637-…` → *Public hostname* → `music.chorizo.dpdns.org`, service
`http://localhost:6767` (le DNS se crée tout seul).

## Application Android

```bash
cd android
JAVA_HOME=/chemin/vers/jdk-17 bash build.sh   # → dist/onze-heure.apk
```

Le script n'utilise pas Gradle : `aapt2` + `javac` + `d8` + `zipalign` +
`apksigner` depuis le SDK Android. La version se change dans `android/version.json`
(`versionCode` **doit** augmenter pour que les mises à jour soient détectées).

L'application :

- charge https://music.chorizo.dpdns.org, bascule automatiquement sur
  `http://192.168.1.193:3300` si le site est injoignable (réseau local) ;
- affiche un bandeau « vX.Y.Z » dans l'en-tête quand une release GitHub plus
  récente existe, et lance le téléchargement + l'installation de l'APK ;
- expose `window.OnzeHeureApp` (`getVersionName`, `checkUpdate`, `installUpdate`).

### Publier une mise à jour

```bash
# 1. incrémenter android/version.json (versionCode + versionName)
cd android && JAVA_HOME=/chemin/vers/jdk-17 bash build.sh
cd ..
gh release create v1.1.0 android/dist/onze-heure.apk \
  --title "Onze Heure 1.1.0" --notes "Nouveautés…"
```

L'app interroge `https://api.github.com/repos/tear360/onze-heure/releases/latest`
et compare les numéros de version. La clé de signature est dans
`android/keystore/onze-heure.jks` (non versionnée, mot de passe `onzeheure`) :
**il faut la conserver**, sinon les mises à jour seront refusées par Android
(signature différente).

## Notes

- Les 5 titres livrés sont des nappes synthétisées par ffmpeg, uniquement là pour
  que le lecteur soit utilisable avant d'ajouter de vrais fichiers.
- Likes, playlists et volume sont stockés dans le `localStorage` du navigateur
  (pas de compte, donc pas de synchronisation entre appareils).
- Le streaming passe par HTTP `Range` : le seek fonctionne, et un tunnel
  Cloudflare sert l'audio sans configuration particulière.
