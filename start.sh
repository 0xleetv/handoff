#!/usr/bin/env bash
# Starts the PowerContext Server (basic-memory mode, no model keys needed)
# and the Handoff frontend, then makes sure a demo Scope exists.
# Local: ./start.sh then open http://127.0.0.1:8000
# Hosted (Docker/Spaces): PORT sets the public port (default 7860).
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
# demo scope: created once per fresh install and handed to the app via scope.json
if [ ! -f scope.json ]; then
  OUT=$(POWERCONTEXT_CLIENT_SERVER_URL=http://127.0.0.1:18080 powercontext scope create \
        --title handoff-demo --summary "Handoff app demo scope" 2>/dev/null | head -1 || true)
  ID=$(echo "$OUT" | grep -oE 'scp_[A-Za-z0-9]+' | head -1 || true)
  if [ -n "$ID" ]; then printf '{"scope_id": "%s"}\n' "$ID" > scope.json; fi
fi
python3 serve.py
