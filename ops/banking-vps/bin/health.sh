#!/usr/bin/env bash
set -euo pipefail
python3 - "${BANK_HEARTBEAT:-/run/rikaz-bank/worker.json}" <<'PY'
import json,sys,datetime
try:
 d=json.load(open(sys.argv[1]));age=(datetime.datetime.now(datetime.timezone.utc)-datetime.datetime.fromisoformat(d['at'].replace('Z','+00:00'))).total_seconds()
 ok=0<=age<120 and d['state'] in ('processed','paused')
 print('healthy' if ok else 'unhealthy');sys.exit(0 if ok else 1)
except Exception:
 print('unhealthy');sys.exit(1)
PY
