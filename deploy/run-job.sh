#!/usr/bin/env bash
set -uo pipefail

APP="${APP:-$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)}"
STATE_DIR="${ALERT_STATE_DIR:-$APP/var/alerts}"
REMIND_SECONDS=86400

name="$1"
threshold="$2"
shift 2

case "$name" in
  backup) title="Копия базы и фотографий" ;;
  rates) title="Пересчёт цен по курсу" ;;
  holiday) title="Новогоднее оформление" ;;
  images) title="Очистка неиспользуемых фото" ;;
  crm) title="Обмен с CRM" ;;
  telegram) title="Досылка заказов в Telegram" ;;
  health) title="Проверка сайта" ;;
  seo-search) title="SEO: данные поиска" ;;
  seo-competitors) title="SEO: конкуренты" ;;
  seo-ai) title="SEO: ответы нейросетей" ;;
  ai-seo) title="SEO: заходы ИИ-ботов" ;;
  *) title="$name" ;;
esac

mkdir -p "$STATE_DIR"
failures_file="$STATE_DIR/$name.failures"
alerted_file="$STATE_DIR/$name.alerted"
output_file="$(mktemp)"
trap 'rm -f "$output_file"' EXIT

"$@" > "$output_file" 2>&1
code=$?
cat "$output_file"

if [ "$code" -eq 0 ]; then
  rm -f "$failures_file"
  if [ -f "$alerted_file" ]; then
    "$APP/deploy/notify.sh" "✅ vdf.by: $title — снова работает" && rm -f "$alerted_file"
  fi
  exit 0
fi

failures=$(($(cat "$failures_file" 2>/dev/null || echo 0) + 1))
echo "$failures" > "$failures_file"
[ "$failures" -ge "$threshold" ] || exit "$code"

now="$(date +%s)"
alerted_at="$(cat "$alerted_file" 2>/dev/null || echo 0)"
if [ $((now - alerted_at)) -ge "$REMIND_SECONDS" ]; then
  details="$(tail -n 5 "$output_file" | cut -c1-400)"
  "$APP/deploy/notify.sh" "⚠️ vdf.by: $title — сбой (подряд: $failures)
${details:-код $code}" && echo "$now" > "$alerted_file"
fi
exit "$code"
