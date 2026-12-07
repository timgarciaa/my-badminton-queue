#!/usr/bin/env bash
# Exports a club's data from the cloud into data/ (git-ignored: real names),
# as a backup file the app can load (Settings → Backup → Restore).
# Usage: AWS_PROFILE=personal scripts/export-club.sh [club id] [out file]
set -euo pipefail
cd "$(dirname "$0")/.."
CLUB=${1:-serve-n-shout-y8b1}
OUT=${2:-data/serve-n-shout-backup.json}
TABLE=mbq-checkin-ClubTable-A7NSWY1XJJG7
export AWS_REGION=${AWS_REGION:-ap-southeast-1}
mkdir -p data
RAW=$(mktemp)
trap 'rm -f "$RAW"' EXIT
aws dynamodb query --table-name "$TABLE" --consistent-read \
  --key-condition-expression 'pk = :pk AND begins_with(sk, :d)' \
  --expression-attribute-values "{\":pk\":{\"S\":\"club#$CLUB\"},\":d\":{\"S\":\"doc#\"}}" \
  --output json > "$RAW"
python3 - "$RAW" "$OUT" <<'PY'
import json, sys
items = json.load(open(sys.argv[1]))['Items']
docs = {i['sk']['S'][4:]: json.loads(i['data']['S']) for i in items}
hist = sorted([v for k, v in docs.items() if k.startswith('h#')], key=lambda s: s['date'], reverse=True)
out = {'app': 'mbq', 'version': 1, 'players': docs.get('players', []), 'session': docs.get('session'),
       'history': hist, 'schedule': docs.get('schedule', []), 'seasons': docs.get('seasons', [])}
json.dump(out, open(sys.argv[2], 'w'), indent=2)
s = out['session'] or {}
print(f"{len(out['players'])} players, {len(hist)} past sessions, {len(out['seasons'])} seasons; current session {s.get('date')}: {len(s.get('games', []))} games")
for h in hist: print(f"  {h['date']}  {len(h['games']):3} games  {len(h['attendees']):2} players  {h.get('courtCount')} courts")
PY
echo "Saved $OUT"
