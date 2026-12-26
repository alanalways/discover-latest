#!/usr/bin/env bash
set -euo pipefail
image=${1:-discover-latest:ci}
# No credentials or external services. Use the actual production entrypoint.
cid=$(docker run --rm -d --network none "$image")
trap 'docker logs --tail 30 "$cid" || true; docker stop -t 3 "$cid" >/dev/null || true' EXIT
docker exec -i "$cid" python - <<'PY'
import json, os, re, time
from urllib.request import urlopen
from urllib.error import URLError

assert os.getuid() != 0
def read(path):
    with urlopen("http://127.0.0.1:7860" + path, timeout=3) as res:
        return res.read().decode()

for _ in range(30):
    try:
        health = json.loads(read("/health"))
        break
    except URLError:
        time.sleep(0.5)
else:
    raise RuntimeError("API did not start")
assert health["status"] == "degraded" and health["db"] == "unavailable"
assert json.loads(read("/api/market/product-config"))["current_mode"] == "free_beta"
html = read("/")
assert "demo-preview" not in html and html == read("/scanner")
assert len(read(re.search('src="(/assets/[^"]+js)"', html)[1])) > 1000
print("Production entrypoint, offline health, API, SPA and JS passed")
PY
