#!/usr/bin/env bash
# Restarts `dev-memory` on PORT (default 3110) in its own process group; the pid is kept in
# $TMPDIR/karobar-dev.pid so it can be stopped with: kill -- -$(cat $TMPDIR/karobar-dev.pid)
set -euo pipefail
cd "$(dirname "$0")/../.."
PORT="${PORT:-3110}"
TMP="${TMPDIR:-/tmp}"
PIDFILE="$TMP/karobar-dev.pid"
if [[ -f "$PIDFILE" ]] && kill -0 "$(cat "$PIDFILE")" 2>/dev/null; then
  kill -- -"$(cat "$PIDFILE")" 2>/dev/null || true
  for _ in $(seq 1 30); do kill -0 "$(cat "$PIDFILE")" 2>/dev/null || break; sleep 0.5; done
fi
# Start next through a symlink so the command line doesn't contain "next dev" (other sessions on
# this machine sometimes stop their servers with `pkill -f "next dev"`).
ln -sf "$PWD/node_modules/next/dist/bin/next" "$TMP/karobar-next"
setsid node scripts/e2e/dev-memory-quiet.mjs "$TMP/karobar-next" -p "$PORT" > "$TMP/karobar-dev.log" 2>&1 < /dev/null &
echo $! > "$PIDFILE"
for _ in $(seq 1 60); do
  curl -sf -o /dev/null "http://localhost:$PORT/api/test" && break
  sleep 1
done
echo "dev-memory pid $(cat "$PIDFILE") on http://localhost:$PORT"
