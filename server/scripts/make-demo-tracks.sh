#!/usr/bin/env bash
# Génère une petite bibliothèque de démonstration (pads synthétisés par ffmpeg)
# pour que le lecteur et l'interface soient utilisables avant d'ajouter de vrais fichiers.
set -euo pipefail

OUT="${1:-$(dirname "$0")/../music}"
mkdir -p "$OUT"

if ! command -v ffmpeg >/dev/null 2>&1; then
  echo "ffmpeg est requis" >&2
  exit 1
fi

# chord  name                duration  base frequencies (Hz)
make_track() {
  local file="$1" title="$2" artist="$3" album="$4" year="$5" genre="$6" dur="$7" expr="$8"

  ffmpeg -hide_banner -loglevel error -y \
    -f lavfi -i "aevalsrc=${expr}:s=44100:d=${dur}" \
    -af "highpass=f=40,lowpass=f=6500,aecho=0.8:0.7:180|360:0.25|0.18,afade=t=in:st=0:d=3,afade=t=out:st=$(python3 -c "print(max(0,$dur-6))"):d=6,volume=0.9" \
    -c:a libmp3lame -b:a 192k -ar 44100 -ac 2 \
    -metadata title="$title" -metadata artist="$artist" -metadata album="$album" \
    -metadata album_artist="$artist" -metadata date="$year" -metadata genre="$genre" \
    -metadata track="1" \
    "$OUT/$file"
  echo "  ✓ $title"
}

echo "Génération des titres de démo dans $OUT"

# Accord de La mineur (Am7) — nappe douce
make_track "01-onze-heure.mp3" "Onze Heure" "Onze Heure Studio" "Horloge Interne" "2026" "Ambient" 96 \
  "0.14*sin(2*PI*110*t)+0.11*sin(2*PI*164.81*t)+0.09*sin(2*PI*220*t)+0.07*sin(2*PI*261.63*t)*(0.5+0.5*sin(2*PI*0.12*t))+0.05*sin(2*PI*329.63*t)*(0.5+0.5*sin(2*PI*0.31*t))"

# Accord de Fa majeur (Fmaj9)
make_track "02-la-grande-aiguille.mp3" "La Grande Aiguille" "Onze Heure Studio" "Horloge Interne" "2026" "Ambient" 84 \
  "0.13*sin(2*PI*87.31*t)+0.11*sin(2*PI*174.61*t)+0.09*sin(2*PI*261.63*t)*(0.6+0.4*sin(2*PI*0.09*t))+0.06*sin(2*PI*329.63*t)+0.05*sin(2*PI*392*t)*(0.5+0.5*sin(2*PI*0.21*t))"

# Accord de Do majeur (Cmaj7)
make_track "03-cafe-froid.mp3" "Café Froid" "Onze Heure Studio" "Horloge Interne" "2026" "Downtempo" 108 \
  "0.12*sin(2*PI*130.81*t)+0.1*sin(2*PI*196*t)*sin(2*PI*0.16*t)^2+0.09*sin(2*PI*261.63*t)+0.07*sin(2*PI*329.63*t)+0.05*sin(2*PI*493.88*t)*(0.5+0.5*sin(2*PI*0.37*t))"

# Accord de Ré mineur (Dm9)
make_track "04-minuit-moins-le-quart.mp3" "Minuit moins le quart" "Onze Heure Studio" "Horloge Interne" "2026" "Ambient" 92 \
  "0.13*sin(2*PI*73.42*t)+0.1*sin(2*PI*146.83*t)+0.08*sin(2*PI*220*t)*(0.6+0.4*sin(2*PI*0.11*t))+0.06*sin(2*PI*293.66*t)+0.05*sin(2*PI*349.23*t)*(0.5+0.5*sin(2*PI*0.27*t))"

# Accord de Sol majeur (Gmaj7) — plus lumineux
make_track "05-le-diseur-de-sons.mp3" "Le diseur de sons" "Onze Heure Studio" "Horloge Interne" "2026" "Chill" 120 \
  "0.12*sin(2*PI*98*t)+0.1*sin(2*PI*196*t)+0.09*sin(2*PI*246.94*t)*(0.6+0.4*sin(2*PI*0.14*t))+0.07*sin(2*PI*392*t)+0.06*sin(2*PI*587.33*t)*(0.5+0.5*sin(2*PI*0.29*t))"

echo "Terminé : $(ls -1 "$OUT"/*.mp3 | wc -l) titres de démo."
