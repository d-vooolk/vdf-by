#!/usr/bin/env bash
set -euo pipefail

APP="${APP:-$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)}"
REMOTE="${BACKUP_REMOTE:-gdrive:vdf-backups}/photos"
STATE="$APP/var/photo-backup"
MONTH="$(date +%Y-%m)"
RCLONE_FLAGS=(--quiet --drive-use-trash=false)

mkdir -p "$STATE"
archive="$(mktemp "$STATE/archive.XXXXXX")"
list="$(mktemp "$STATE/list.XXXXXX")"
trap 'rm -f "$archive" "$list" "$STATE/started"' EXIT

pack() {
  local code=0
  tar -C "$APP" --null --no-recursion --ignore-failed-read --files-from "$list" -cf "$archive" || code=$?
  [ "$code" -le 1 ] || return "$code"
  tar -tf "$archive" > /dev/null
}

touch "$STATE/started"
base="$(cat "$STATE/base-name" 2>/dev/null || true)"

if [ "$base" != "photos-$MONTH.tar" ] || [ ! -f "$STATE/base-marker" ] ||
  [ -z "$(rclone lsf "$REMOTE" --include "$base" 2>/dev/null)" ]; then
  base="photos-$MONTH.tar"
  (cd "$APP" && find public/img -type f -print0) > "$list"
  [ -s "$list" ] || { echo "В public/img нет файлов — копия фото не сделана"; exit 1; }
  pack
  rclone copyto "$archive" "$REMOTE/$base" "${RCLONE_FLAGS[@]}"
  mv "$STATE/started" "$STATE/base-marker"
  echo "$base" > "$STATE/base-name"
  rclone delete "$REMOTE" --include "photos-*.tar" --min-age 40d "${RCLONE_FLAGS[@]}"
  rclone delete "$REMOTE" --include "photos-new.tar" "${RCLONE_FLAGS[@]}"
  echo "Фото: полный архив $base, файлов $(tr -cd '\0' < "$list" | wc -c)"
  exit 0
fi

(cd "$APP" && find public/img -type f -cnewer "$STATE/base-marker" -print0) > "$list"
if [ -s "$list" ]; then
  pack
  rclone copyto "$archive" "$REMOTE/photos-new.tar" "${RCLONE_FLAGS[@]}"
fi
echo "Фото: новых после $base — $(tr -cd '\0' < "$list" | wc -c)"
