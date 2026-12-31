#!/usr/bin/env bash
# Starts the PowerContext Server (basic-memory mode, no model keys needed)
# and the Handoff frontend. Open http://127.0.0.1:8000
set -e
cd "$(dirname "$0")"
mkdir -p .pc
cat > .pc/manual.env <<'ENV'
POWERCONTEXT_SERVER_HTTP_HOST=127.0.0.1
POWERCONTEXT_SERVER_HTTP_PORT=18080
POWERCONTEXT_SERVER_DASHBOARD_ENABLED=true
POWERCONTEXT_SERVER_ACCESS_MODE=disabled
ENV
if ! curl -s http://127.0.0.1:18080/health/live >/dev/null 2>&1; then
  nohup env -i HOME="$HOME" PATH="$PATH" LANG=C.UTF-8 powercontext server run --env-file .pc/manual.env > .pc/server.log 2>&1 &
  for i in $(seq 1 30); do curl -s http://127.0.0.1:18080/health/live >/dev/null 2>&1 && break; sleep 1; done
fi
echo "PowerContext: up (dashboard http://127.0.0.1:18080/dashboard/home)"
python3 serve.py
