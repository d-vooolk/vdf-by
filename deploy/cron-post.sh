#!/usr/bin/env bash
set -euo pipefail

APP="${APP:-$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)}"
PORT="${PORT:-3011}"

curl -sS --fail-with-body -X POST --max-time "$2" \
  -H @<(printf 'x-cron-key: %s' "$(cat "$APP/var/cron-key")") \
  "http://localhost:$PORT$1"
