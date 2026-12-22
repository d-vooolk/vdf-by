#!/usr/bin/env bash
set -euo pipefail

APP="${APP:-$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)}"
API="${TELEGRAM_API:-https://api.telegram.org}"

settings="$(sqlite3 -readonly -cmd '.timeout 5000' "$APP/var/shop.db" "SELECT value FROM settings WHERE key = 'telegram:settings'")"
[ "$(jq -r '.enabled // false' <<< "$settings")" = "true" ] || { echo "Telegram выключен в настройках" >&2; exit 1; }
token="$(jq -r '.token // ""' <<< "$settings")"
chat="$(jq -r '.chatId // ""' <<< "$settings")"
[ -n "$token" ] && [ -n "$chat" ] || { echo "Telegram не настроен" >&2; exit 1; }

jq -n --arg chat "$chat" --arg text "$1" '{chat_id: $chat, text: $text, disable_web_page_preview: true}' |
  curl -sS --fail --max-time 15 -o /dev/null -H "Content-Type: application/json" --data-binary @- \
    --config <(printf 'url = "%s/bot%s/sendMessage"' "$API" "$token")
