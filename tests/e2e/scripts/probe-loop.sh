#!/usr/bin/env bash
# Read-only probe loop (EOB-306). GET / and a /_next/image URL once per second.
# Usage: PROD_URL=https://host probe-loop.sh [duration_seconds=180] [logfile]
set -u
BASE="${PROD_URL:-https://eobryandev.synit.top}"
DUR="${1:-180}"
LOG="${2:-probe-loop.log}"
IMG='/_next/image?url=%2Fhero-me.png&w=640&q=75'
: > "$LOG"
end=$((SECONDS + DUR))
while [ "$SECONDS" -lt "$end" ]; do
  t0=$SECONDS
  for p in "/" "$IMG"; do
    r=$(curl -s -o /dev/null -m 10 -H 'accept: image/avif,image/webp,*/*' \
      -w '%{http_code} %{time_total}' "$BASE$p" 2>/dev/null) || r="000 10"
    echo "$(date -u +%FT%TZ) $p $r" >> "$LOG"
  done
  s=$((1 - (SECONDS - t0))); [ "$s" -gt 0 ] && sleep 1
done
awk '{n++; if($3!="200"){bad++; print "NON-200:",$0} if($4+0>m){m=$4+0}}
 END{printf "requests=%d non200=%d max_latency_s=%.3f\n", n, bad+0, m}' "$LOG"
