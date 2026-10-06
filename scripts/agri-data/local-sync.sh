#!/bin/bash
# Daily NABC price sync from this Mac (launchd: com.bob.kaset-price-sync).
# Vercel cron gets 403 from agriapi.nabc.go.th (non-Thai IP), so prices are synced locally.
# Writes a timestamp to last-success on success; ~/.claude/hooks/kaset-price-sync-check.sh warns when it is stale.
set -u
export PATH="/Users/bob/.local/bin:/usr/bin:/bin:/usr/sbin:/sbin"
LOG_DIR="$HOME/Library/Logs/kaset-price-sync"
mkdir -p "$LOG_DIR"
cd /Users/bob/kaset-thai || exit 1
set -a; source .env.vercel >/dev/null 2>&1; set +a
OUT=$(npx tsx scripts/agri-data/sync-nabc-prices.mts 2>&1 | grep -v -i -E "token|libsql://")
{ echo "=== $(date '+%Y-%m-%d %H:%M:%S')"; echo "$OUT"; } >> "$LOG_DIR/sync.log"
if echo "$OUT" | grep -q "sync เสร็จ"; then
  date +%s > "$LOG_DIR/last-success"
  rm -f "$LOG_DIR/last-error"
else
  { date '+%Y-%m-%d %H:%M:%S'; echo "$OUT" | tail -3; } > "$LOG_DIR/last-error"
  exit 1
fi
