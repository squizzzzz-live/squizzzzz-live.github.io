#!/usr/bin/env bash
# Baut tests/e2e/.work: Kopie der Seite mit nachgebauten Firebase-Modulen (tests/fake) und startet den Testserver auf :8770.
# Aufruf (aus dem Repo-Hauptordner):  bash tests/e2e/prepare.sh
set -euo pipefail
cd "$(dirname "$0")/../.."
W=tests/e2e/.work
mkdir -p "$W"
cp -R index.html version.json manifest.webmanifest favicon.svg css js host app icons sounds "$W"/
mkdir -p "$W"/fake && cp -R tests/fake/. "$W"/fake/
python3 - "$W" <<'PY'
import sys, pathlib
w = pathlib.Path(sys.argv[1])
for f in [*(w / "js").glob("*.js"), *(w / "app" / "js").glob("*.js"), w / "index.html", w / "host" / "index.html", w / "app" / "index.html", w / "app" / "handy" / "index.html"]:
    s = f.read_text()
    n = s.replace("https://www.gstatic.com/firebasejs/10.12.2/", "/fake/").replace("https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.js", "/fake/qrcode.js")
    if n != s: f.write_text(n)
PY
# Testserver (läuft im Hintergrund weiter)
if ! (lsof -i :8770 >/dev/null 2>&1 || fuser 8770/tcp >/dev/null 2>&1); then
  (cd "$W" && nohup python3 ../server.py >/dev/null 2>&1 </dev/null &)
  sleep 1
fi
echo "Testseite bereit: http://localhost:8770  (Rundendateien nach tests/e2e/rounds/ legen – siehe tests/README.md)"
