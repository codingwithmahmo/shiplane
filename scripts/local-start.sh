#!/usr/bin/env bash
# Start everything for a demo session on your laptop:
#   - the local K3s cluster
#   - the GitHub Actions self-hosted runner (so pushes to main deploy here)
#   - two free Cloudflare tunnels that give public https URLs for the app and Grafana
# Keep this terminal open during the demo. Press Ctrl+C to stop the tunnels.
set -euo pipefail

k3d cluster start shiplane >/dev/null 2>&1 || true
kubectl config use-context k3d-shiplane >/dev/null

if [ -x "${HOME}/actions-runner/run.sh" ]; then
  if ! pgrep -f "actions-runner/bin/Runner.Listener" >/dev/null; then
    echo "==> Starting GitHub runner (log: ~/actions-runner/runner.log)"
    (cd "${HOME}/actions-runner" && nohup ./run.sh > runner.log 2>&1 &)
  fi
else
  echo "!! GitHub runner not installed. Run scripts/local-cluster-setup.sh <TOKEN> first."
fi

LOG_DIR="$(mktemp -d)"
cloudflared tunnel --no-autoupdate --url http://localhost:80 > "${LOG_DIR}/app.log" 2>&1 &
APP_PID=$!
cloudflared tunnel --no-autoupdate --url http://localhost:30300 > "${LOG_DIR}/grafana.log" 2>&1 &
GRAF_PID=$!
trap 'kill ${APP_PID} ${GRAF_PID} 2>/dev/null || true' EXIT

url_from() { grep -oE 'https://[a-z0-9-]+\.trycloudflare\.com' "$1" | head -1; }
for _ in $(seq 1 30); do
  APP_URL=$(url_from "${LOG_DIR}/app.log" || true)
  GRAF_URL=$(url_from "${LOG_DIR}/grafana.log" || true)
  [ -n "${APP_URL}" ] && [ -n "${GRAF_URL}" ] && break
  sleep 2
done

cat <<MSG

==================================================================
ShipLane is live (these URLs change every time you run this script):
  App:      ${APP_URL:-<not ready, check ${LOG_DIR}/app.log>}
  Health:   ${APP_URL:-}/health
  Grafana:  ${GRAF_URL:-<not ready, check ${LOG_DIR}/grafana.log>}
Locally:    http://localhost   and   http://localhost:30300

Update the GitHub repository variable APP_URL to the App URL above
if you want the pipeline's smoke test to check the public URL.
Keep this window open. Ctrl+C stops the public URLs.
==================================================================
MSG
wait
