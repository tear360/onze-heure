#!/usr/bin/env bash
# Installation sur le serveur local (Debian, utilisateur "tear").
# Lancé depuis ~/onze-heure : bash deploy/setup-remote.sh
set -euo pipefail

HOME_DIR="$HOME"
APP_DIR="$HOME_DIR/onze-heure"
MUSIC_DIR="$APP_DIR/music"
STATE_DIR="$HOME_DIR/.local/state"
UNIT_DIR="$HOME_DIR/.config/systemd/user"

export XDG_RUNTIME_DIR="/run/user/$(id -u)"

mkdir -p "$MUSIC_DIR" "$STATE_DIR" "$UNIT_DIR"

if ! ls "$MUSIC_DIR"/*.mp3 >/dev/null 2>&1; then
  echo "→ génération des titres de démonstration"
  bash "$APP_DIR/server/scripts/make-demo-tracks.sh" "$MUSIC_DIR"
fi

echo "→ unités systemd utilisateur"
cp "$APP_DIR/deploy/onze-heure.service" "$UNIT_DIR/onze-heure.service"
cp "$APP_DIR/deploy/cloudflared-musique.service" "$UNIT_DIR/cloudflared-musique.service"

systemctl --user daemon-reload
systemctl --user enable onze-heure.service >/dev/null
systemctl --user restart onze-heure.service
sleep 3
systemctl --user --no-pager status onze-heure.service | head -12 || true

echo
echo "→ test HTTP local"
curl -sS -m 10 http://127.0.0.1:3300/health
echo
curl -sS -m 10 -o /dev/null -w "index.html -> %{http_code}\n" http://127.0.0.1:3300/
