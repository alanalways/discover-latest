#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
opts=(--python-version 3.11 --generate-hashes --no-header --no-annotate)
uv pip compile "${opts[@]}" requirements.txt -o requirements.lock "$@" >/dev/null
uv pip compile "${opts[@]}" requirements-dev.in -c requirements.lock -o requirements-dev.lock "$@" >/dev/null
