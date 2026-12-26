#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
export DEMO_ORIGIN=http://127.0.0.1:3012
python -m uvicorn tests.preview_analysis:app --lifespan off --host 127.0.0.1 --port 3012 &
pid=$!
trap 'kill "$pid" 2>/dev/null || true' EXIT
curl --retry 12 --retry-delay 1 --retry-connrefused -fsS "$DEMO_ORIGIN/" -o /dev/null
kill -0 "$pid"
python tests/check_analysis_browser.py
