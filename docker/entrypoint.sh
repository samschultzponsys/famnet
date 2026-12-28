#!/bin/sh
# Runs FamNet as PUID:PGID. Only folders FamNet makes itself change owner; dropped-in content is left alone.
set -e
PUID="${PUID:-1000}" PGID="${PGID:-1000}"
if [ "$(id -u)" = 0 ]; then
  mkdir -p "$DATA_DIR/content" "$DATA_DIR/zim"
  chown "$PUID:$PGID" "$DATA_DIR" "$DATA_DIR/content" "$DATA_DIR/zim"
  for f in "$DATA_DIR"/famnet.db* "$DATA_DIR/backups" "$DATA_DIR/secrets" "$DATA_DIR/creations"; do
    if [ -e "$f" ]; then chown -R "$PUID:$PGID" "$f"; fi
  done
  exec su-exec "$PUID:$PGID" node /app/server/main.ts
fi
exec node /app/server/main.ts
