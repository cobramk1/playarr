#!/bin/sh
set -e

PUID="${PUID:-1000}"
PGID="${PGID:-1000}"
CONFIG_DIR="${PLAYARR_CONFIG_DIR:-/config}"
DATA_DIR="${PLAYARR_DATA_DIR:-/data}"

# Ensure required directory layout exists
mkdir -p \
  "$CONFIG_DIR" \
  "$CONFIG_DIR/dats" \
  "$CONFIG_DIR/cache" \
  "$DATA_DIR/downloads/watch" \
  "$DATA_DIR/downloads/incomplete" \
  "$DATA_DIR/downloads/complete" \
  "$DATA_DIR/library"

# Adjust ownership on config and top-level data dirs (avoid recursive stall on huge libraries)
if [ "$(id -u)" = "0" ]; then
  chown -R "${PUID}:${PGID}" "$CONFIG_DIR" 2>/dev/null || true
  chown "${PUID}:${PGID}" \
    "$DATA_DIR" \
    "$DATA_DIR/downloads" \
    "$DATA_DIR/downloads/watch" \
    "$DATA_DIR/downloads/incomplete" \
    "$DATA_DIR/downloads/complete" \
    "$DATA_DIR/library" 2>/dev/null || true
  exec su-exec "${PUID}:${PGID}" node /app/server/dist/index.js
fi

exec node /app/server/dist/index.js
