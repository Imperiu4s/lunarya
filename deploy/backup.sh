#!/usr/bin/env bash
# A Központ adatainak mentése (adatbázis + feltöltött skinek, köpenyek).
# Naponta, cronból (sudo crontab -u lunarya -e):
#   30 4 * * * /opt/lunarya/deploy/backup.sh >/dev/null 2>&1
# A mentéseket érdemes egy másik gépre is átmásolni (pl. rclone, scp).
set -euo pipefail
DATA="$(cd "$(dirname "$0")/../kozpont/server/data" && pwd)"
DEST="${BACKUP_DIR:-/var/backups/lunarya}"
KEEP_DAYS="${KEEP_DAYS:-14}"
STAMP="$(date +%Y-%m-%d_%H%M)"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

mkdir -p "$DEST"
# Konzisztens pillanatkép a futó adatbázisról (a WAL-lal együtt)
node --disable-warning=ExperimentalWarning -e '
  const { DatabaseSync, backup } = require("node:sqlite");
  const db = new DatabaseSync(process.argv[1]);
  backup(db, process.argv[2]).then(() => db.close());
' "$DATA/kozpont.db" "$TMP/kozpont.db"
cp -r "$DATA/textures" "$TMP/" 2>/dev/null || true
tar -czf "$DEST/lunarya-$STAMP.tar.gz" -C "$TMP" .
find "$DEST" -name 'lunarya-*.tar.gz' -mtime +"$KEEP_DAYS" -delete
echo "Mentés: $DEST/lunarya-$STAMP.tar.gz"
