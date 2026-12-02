#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

compose=(docker compose -f compose.yml -p "ase-smoke-$$")
cleanup() {
  result=$?
  if [ "$result" -ne 0 ]; then
    "${compose[@]}" logs --tail 60 >&2 || true
  fi
  "${compose[@]}" down --volumes --remove-orphans --rmi local
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

"${compose[@]}" up --build --wait --wait-timeout 120
export API_PROXY_TARGET="http://$("${compose[@]}" port api 8000)"
export API_URL="$API_PROXY_TARGET/api"
export SMOKE_START_FRONTEND=1

result=0
case "${1:-all}" in
  api) npm run test:api ;;
  e2e) npm run test:e2e ;;
  all)
    npm run test:api || result=1
    npm run test:e2e || result=1
    exit "$result"
    ;;
esac
