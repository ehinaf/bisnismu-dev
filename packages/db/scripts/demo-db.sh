#!/bin/sh
# Database stack DEMO BisnisMu (deploy/portainer/docker-compose.demo.yml) — dijalankan
# dari image `migrate`. JANGAN dipakai di produksi: `reset` menghapus SEMUA data.
#   init      migrate deploy + seed (toko yang sudah ada dilewati)
#   reset     kosongkan database & folder foto, lalu init
#   schedule  reset setiap hari pukul $DEMO_RESET_TIME (zona waktu $TZ)
# Reset manual: docker exec <container-demo-reset> sh scripts/demo-db.sh reset
set -eu
cd "$(dirname "$0")/.."

if [ "${DEMO_MODE:-}" != "1" ]; then
  echo "[demo] DEMO_MODE=1 wajib diset — skrip ini hanya untuk stack demo." >&2
  exit 1
fi

UPLOADS="${DEMO_UPLOADS_DIR:-/uploads}"
RESET_TIME="${DEMO_RESET_TIME:-03:00}"

log() { echo "[demo] $(date '+%F %T') $*"; }

init() {
  pnpm exec prisma migrate deploy
  # Seed gagal (mis. pengunjung mengganti nama toko demo sehingga email bentrok)
  # tidak boleh menahan api: cukup dicatat, reset berikutnya membereskannya.
  pnpm exec prisma db seed || log "PERINGATAN: seed dasar gagal"
  pnpm run seed:demo || log "PERINGATAN: seed demo gagal"
  log "data demo siap"
}

reset() {
  log "reset: mengosongkan database"
  echo 'DROP SCHEMA public CASCADE; CREATE SCHEMA public;' | pnpm exec prisma db execute --stdin
  if [ -d "$UPLOADS" ]; then
    find "$UPLOADS" -mindepth 1 -delete
    log "reset: folder foto dikosongkan"
  fi
  init
}

# Detik sampai HH:MM berikutnya di zona $TZ. Pakai Intl milik Node karena image
# node:22-slim tidak membawa tzdata (date/TZ di shell akan diam-diam memakai UTC).
seconds_until() {
  node -e '
    const [h, m] = process.argv[1].split(":").map(Number);
    const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", {
      timeZone: process.env.TZ || "UTC", hourCycle: "h23",
      hour: "2-digit", minute: "2-digit", second: "2-digit",
    }).formatToParts(new Date()).map((x) => [x.type, Number(x.value)]));
    let d = h * 3600 + m * 60 - (p.hour * 3600 + p.minute * 60 + p.second);
    if (d <= 0) d += 86400;
    console.log(d);
  ' "$1"
}

case "${1:-}" in
  init) init ;;
  reset) reset ;;
  schedule)
    log "reset terjadwal setiap hari pukul $RESET_TIME (${TZ:-UTC})"
    while true; do
      sleep "$(seconds_until "$RESET_TIME")"
      reset || log "reset GAGAL — dicoba lagi besok" >&2
    done
    ;;
  *)
    echo "Pemakaian: sh scripts/demo-db.sh init|reset|schedule" >&2
    exit 2
    ;;
esac
