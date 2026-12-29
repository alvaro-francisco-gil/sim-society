#!/bin/sh
# `pnpm mc:with <command>`: runs a command on a free research server, holding that server's lock (AGENTS.md, "Sharing the
# machine"). It tries the first, then the others up to SIM_SERVERS (default 2), and waits while all are taken. One beyond
# the first starts only with enough RAM free (SIM_SERVER_RAM_MB, default 4500), and is taken down afterwards to give it back.
set -eu
HOME_DIR="${SIM_HOME:-$HOME/.cache/sim-society}"
TAKEN=213

if [ "${1:-}" = "--held" ]; then
  export SIM_SERVER="$2"; shift 2
  echo "on research server $SIM_SERVER" >&2
  "$@" & pid=$!
  trap 'kill -TERM "$pid" 2>/dev/null || true' INT TERM
  code=0; wait "$pid" || code=$?
  while kill -0 "$pid" 2>/dev/null; do code=0; wait "$pid" || code=$?; done
  [ "$SIM_SERVER" = 1 ] || (cd "$(dirname "$0")/.." && pnpm -s mc:down) || echo "server $SIM_SERVER was not taken down: SIM_SERVER=$SIM_SERVER pnpm mc:down" >&2
  exit "$code"
fi

[ $# -gt 0 ] || { echo "usage: pnpm mc:with <command>   (SIM_SERVER=<n> for one server only)" >&2; exit 2; }
mkdir -p "$HOME_DIR"
said=
while :; do
  short=
  for n in ${SIM_SERVER:-$(seq "${SIM_SERVERS:-2}")}; do
    if [ "$n" = 1 ]; then lock="$HOME_DIR/server.lock"; else
      lock="$HOME_DIR/server-$n.lock"
      free=$(awk '/^MemAvailable/ { print int($2 / 1024) }' /proc/meminfo)
      if [ "$free" -lt "${SIM_SERVER_RAM_MB:-4500}" ]; then short="; server $n needs ${SIM_SERVER_RAM_MB:-4500} MB of RAM free and there are $free"; continue; fi
    fi
    code=0; flock -n -E "$TAKEN" "$lock" sh "$0" --held "$n" "$@" || code=$?
    [ "$code" = "$TAKEN" ] || exit "$code"
  done
  [ -n "$said" ] || { said=1; echo "waiting for a research server$short (pnpm gpu:status shows who holds them)" >&2; }
  sleep 5
done
