# Onze Heure

> Le diseur de sons. Il est toujours onze heure quelque part.

Onze Heure est une application d'écoute musicale **privée et auto-hébergée** :
ta musique, sur ton serveur, sans publicité, sans traçage et sans compte chez un
géant du streaming. Elle s'utilise depuis un navigateur ou depuis l'application
Android, avec la même bibliothèque et le même compte.

Le nom est un jeu de mot : **onze heure** (11:00) sonne comme *deezer*, et les
titres sont numérotés comme une horloge (`11:01`, `11:02`, …).

## Accéder au service

| Où | Adresse |
| --- | --- |
| Navigateur (ordinateur, téléphone, tablette) | https://music.chorizo.dpdns.org |
| Application Android | [dernière version](https://github.com/tear360/onze-heure/releases/latest) |

**Un compte est obligatoire.** Les inscriptions libres n'existent pas : c'est
l'administrateur du serveur qui crée les comptes.

## Obtenir un compte

Demande un compte à l'administrateur en lui indiquant :

- le nom que tu veux voir affiché ;
- l'identifiant de connexion souhaité (3 à 32 caractères : lettres, chiffres,
  point, tiret, souligné) ;
- un mot de passe de 8 caractères minimum (ou demande-lui d'en générer un).

L'administrateur peut à tout moment suspendre un compte (temporairement ou
définitivement), le réactiver, réinitialiser son mot de passe ou le supprimer.

## Première connexion

1. Ouvre https://music.chorizo.dpdns.org : tu es redirigé vers la page de
   connexion.
2. Saisis ton identifiant et ton mot de passe.
3. Si la double authentification est active sur ton compte, un second écran
   demande le code à 6 chiffres de ton application d'authentification.
4. Une fois connecté, ouvre **Paramètres → Sécurité** pour choisir ton propre
   mot de passe et, si tu le souhaites, activer la double authentification.

La session reste ouverte sur ton appareil. Pour te déconnecter, clique sur ton
nom en haut à droite puis **Se déconnecter**.

## Se repérer

La barre latérale reste visible en permanence :

- **Accueil** — ta page du jour : reprise d'écoute, derniers ajouts, albums,
  playlists et titres.
- **Recherche** — résultats instantanés par titre, album et artiste.
- **Mix de 11h** — un tirage aléatoire dans toute la bibliothèque, différent à
  chaque lancement.
- **Titres aimés** — tout ce que tu as marqué d'un cœur.
- **Ma musique** — la bibliothèque complète, en albums, titres ou artistes.
- **Playlists** — tes listes personnelles, avec le bouton **+** pour en créer
  une.

## Ma musique

Trois vues : **Albums**, **Titres** et **Artistes**. Un champ de filtre cherche
dans la vue courante sans recharger la page, et le menu de tri classe par ajout
récent, titre, artiste, album ou durée. Chaque titre et chaque album dispose
d'un menu **…** pour lancer la lecture, ajouter à la file, aimer, ajouter à une
playlist ou copier un lien.

## Pochettes et paroles

Le serveur complète automatiquement les pochettes manquantes après chaque
scan de la bibliothèque, à partir de catalogues publics (Deezer, iTunes).
Pour forcer la recherche sur un titre précis : menu **…** → *Chercher une
pochette en ligne*. L'image trouvée est enregistrée sur le serveur et
s'affiche ensuite sur tous les appareils.

Le menu **…** → *Paroles* affiche les paroles du morceau. Elles sont
récupérées au premier affichage puis conservées sur le serveur, ce qui les
rend immédiatement disponibles la fois suivante. Les morceaux instrumentaux
et les titres sans paroles disponibles sont signalés clairement.

La recherche s'appuie sur le titre, l'artiste, l'album et la durée : un
fichier mal étiqueté peut ne rien trouver, et une reprise peut renvoyer la
pochette de l'original.

## Écouter hors ligne

Menu **…** d'un titre → *Télécharger pour hors ligne* : le morceau et sa
pochette sont enregistrés dans le navigateur. La page **Téléchargements**
(barre latérale) liste les titres disponibles avec leur taille et la place
occupée, permet de les lire, de les supprimer un par un ou tous à la fois.

Sans réseau, l'application s'ouvre quand même et reprend la dernière
bibliothèque enregistrée ; une pastille **Hors ligne** apparaît en haut. Seuls
les titres téléchargés sont alors lisibles, et les actions qui ont besoin du
serveur (nouveaux scans, pochettes, paroles non encore consultées) attendent
le retour de la connexion. Dès que le réseau revient, la bibliothèque se
rafraîchit automatiquement.

Les téléchargements sont propres à chaque navigateur et à chaque appareil :
ils ne sont pas enregistrés sur le compte, il faut les refaire ailleurs, et le
navigateur peut les supprimer s'il manque de place. L'application Android ne
partage pas ces fichiers.

## Recherche

La barre de recherche (en haut de l'écran, ou touche `/`) filtre la
bibliothèque à la frappe et regroupe les résultats en artistes, albums et
titres. Quand le champ est vide, la page propose les genres présents dans ta
bibliothèque et tes recherches récentes.

## Playlists

- **Créer** : bouton **+** à côté de « Playlists » dans la barre latérale.
- **Remplir** : menu **…** d'un titre → *Ajouter à une playlist*.
- **Renommer / supprimer** : sur la page de la playlist.
- Chaque playlist affiche une mosaïque des pochettes de ses quatre premiers
  titres.

Les playlists et les titres aimés sont enregistrés **dans le navigateur de
l'appareil utilisé**, pour ton compte : ils ne se synchronisent pas d'un
appareil à l'autre. Sur un autre appareil, tu retrouves la bibliothèque et ton
compte, mais pas tes playlists locales.

## Le lecteur

Fixé en bas de l'écran, il reste accessible sur toutes les pages :

- pochette, titre et artiste du morceau en cours ;
- cœur pour aimer le titre, lecture/pause, précédent et suivant ;
- lecture aléatoire et répétition (file entière ou titre seul) ;
- barre de progression avec temps écoulé et durée, déplaçable pour se
  positionner dans le morceau ;
- volume et bouton muet ;
- file d'attente, modifiable titre par titre.

### Raccourcis clavier

| Touche | Action |
| --- | --- |
| `Espace` | Lecture / pause |
| `→` / `←` | Avancer / reculer de 5 secondes |
| `Maj` + `→` / `←` | Titre suivant / précédent |
| `↑` / `↓` | Monter / baisser le volume |
| `M` | Couper / rétablir le son |
| `/` | Aller à la recherche |
| `Échap` | Fermer un menu, une fenêtre ou la file d'attente |

## Application Android

Télécharge l'APK depuis la [dernière release](https://github.com/tear360/onze-heure/releases/latest),
puis autorise l'installation depuis cette source si Android le demande. Connecte-toi
avec le même compte que sur le web.

L'application est une vraie interface Android native : les écrans, la navigation
basse, le lecteur et les listes sont construits en vues Android, sans WebView.
Elle reprend le thème sombre et le vert de la version web.

L'application vérifie au démarrage si une version plus récente existe et affiche
alors un bouton de mise à jour dans l'en-tête ; la mise à jour s'installe sans
passer par le Play Store. Sur le réseau local, elle se connecte directement au
serveur lorsque l'adresse publique n'est pas joignable.

## Administration

Les comptes administrateurs (rôle `admin`) disposent d'un panneau **Administration**,
accessible depuis la barre latérale du site et depuis **Compte → Administration**
dans l'application Android. Il comporte trois onglets.

- **Titres** : importe un ou plusieurs fichiers audio (glisser un fichier dans le
  sélecteur), avec un album et un artiste facultatifs. Chaque ligne permet de
  corriger le titre, l'artiste, l'album, l'artiste de l'album, l'année, le numéro
  de piste et le genre, ou de supprimer le fichier du serveur.
- **Albums** : renomme un album, change son artiste, son année ou son genre pour
  tous ses titres en une fois, ou supprime l'album et ses fichiers.
- **Comptes** : création, suspension temporaire (1 h, 7 jours, indéfinie),
  désactivation, réactivation, réinitialisation de mot de passe et suppression.

Les corrections sont conservées dans `server/data/overrides.json` et réappliquées
après chaque scan : les tags des fichiers ne sont pas réécrits, mais le serveur
ne perd pas les modifications. Un scan manuel reste possible avec
`POST /api/rescan` (bouton ou requête authentifiée).

## Compte et sécurité

- **Mot de passe** : modifiable dans **Paramètres → Sécurité**. Le changer ferme
  les autres sessions ouvertes.
- **Double authentification (2FA)** : active-la dans **Paramètres → Sécurité**.
  Scanne le QR code avec une application d'authentification (Aegis, FreeOTP,
  Google Authenticator, 1Password…) ou saisis la clé affichée à la main, puis
  valide avec un premier code. Un code à 6 chiffres sera ensuite demandé à
  chaque connexion. La désactivation se fait avec ton mot de passe.
- **Perte du téléphone ou de l'application d'authentification** : contacte
  l'administrateur, qui pourra rétablir ton accès.
- **Nom affiché** : modifiable dans **Paramètres → Profil**.
- Ne partage pas ton compte : chaque identifiant correspond à une personne.

## Confidentialité

- Aucune publicité, aucun traqueur, aucun outil de mesure d'audience.
- Aucune donnée envoyée à un service tiers : la musique est servie directement
  par le serveur, et le catalogue reste chez son propriétaire.
- Le compte ne contient qu'un nom, un identifiant, un mot de passe (stocké
  haché) et, si tu l'actives, une clé de double authentification.
- Les titres aimés, les playlists et le volume restent dans le navigateur de
  ton appareil.

## Questions fréquentes

**J'ai oublié mon mot de passe.**
Demande une réinitialisation à l'administrateur : il peut définir un nouveau mot
de passe pour ton compte.

**Mon compte est suspendu ou désactivé.**
Seul l'administrateur peut réactiver un compte. Contacte-le pour connaître le
motif.

**Un morceau manque dans la bibliothèque.**
La musique est ajoutée par l'administrateur du serveur ; signale-lui l'album ou
le titre absent.

**Je n'entends rien.**
Vérifie le volume du lecteur et du système, puis clique sur lecture : les
navigateurs bloquent parfois la lecture automatique tant que la page n'a pas été
manipulée.

**L'interface semble ne pas avoir changé après une mise à jour.**
Recharge la page (Ctrl + F5, ou Cmd + Shift + R sur Mac).

**Puis-je écouter hors connexion ?**
Non : la musique est diffusée par le serveur, une connexion est nécessaire. Le
lecteur gère le déplacement dans le morceau (seek) pendant l'écoute.

**Puis-je utiliser plusieurs appareils ?**
Oui, avec le même compte. La bibliothèque et les informations du compte sont
retrouvées partout ; les playlists et les titres aimés restent propres au
navigateur de chaque appareil.

## À propos

Onze Heure est un projet personnel : un serveur de musique familial, une
interface sombre et sobre, et un lecteur qui va droit au but. Le code source est
public sur [github.com/tear360/onze-heure](https://github.com/tear360/onze-heure).
