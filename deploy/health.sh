#!/usr/bin/env bash
set -uo pipefail

APP="${APP:-$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)}"
HOST="${HEALTH_HOST:-vdf.by}"
CERT_DAYS=20
DISK_PERCENT=90
problems=()

code="$(curl -s -o /dev/null -w '%{http_code}' --max-time 20 "https://$HOST/")"
[ "$code" = "200" ] || problems+=("https://$HOST/ отвечает $code вместо 200")

if ! openssl s_client -connect "$HOST:443" -servername "$HOST" < /dev/null 2>/dev/null |
  openssl x509 -noout -checkend $((CERT_DAYS * 86400)) > /dev/null 2>&1; then
  problems+=("сертификат $HOST не читается или истекает раньше чем через $CERT_DAYS дней")
fi

used="$(df -P "$APP" | awk 'NR == 2 { print int($5) }')"
[ "$used" -lt "$DISK_PERCENT" ] || problems+=("диск заполнен на $used%")

if [ "${#problems[@]}" -gt 0 ]; then
  printf '%s\n' "${problems[@]}"
  exit 1
fi
echo "$(date '+%F %T') ok"
