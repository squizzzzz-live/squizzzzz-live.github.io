#!/usr/bin/env bash
# Baut tests/e2e/.work: Kopie der Seite mit nachgebauten Firebase-Modulen (tests/fake) und startet den Testserver auf :8770.
# Aufruf (aus dem Repo-Hauptordner):  bash tests/e2e/prepare.sh
set -euo pipefail
cd "$(dirname "$0")/../.."
W=tests/e2e/.work
mkdir -p "$W"
# Nur die Testkopie leeren (der Server läuft in diesem Ordner weiter), sonst verdecken alte Dateien fehlende Verweise
find tests/e2e/.work -mindepth 1 -delete
cp -R index.html version.json favicon.svg app icons "$W"/
mkdir -p "$W"/fake && cp -R tests/fake/. "$W"/fake/
python3 - "$W" <<'PY'
import sys, pathlib
w = pathlib.Path(sys.argv[1])
for f in [*(w / "app" / "js").glob("*.js"), w / "app" / "index.html", w / "app" / "handy" / "index.html"]:
    s = f.read_text()
    n = s.replace("https://www.gstatic.com/firebasejs/10.12.2/", "/fake/").replace("https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.js", "/fake/qrcode.js")
    # Medien liefert im Test der Browser-Nachbau statt der Mac-App
    if f.name == "mac.js": n = n.replace('"sqz-media://datei/"', '"/__media/"')
    if n != s: f.write_text(n)
PY
# Testserver (läuft im Hintergrund weiter)
if ! (lsof -i :8770 >/dev/null 2>&1 || fuser 8770/tcp >/dev/null 2>&1); then
  (cd "$W" && nohup python3 ../server.py >/dev/null 2>&1 </dev/null &)
  sleep 1
fi
# Läuft auf dem Port der Server einer anderen Arbeitskopie, würden die Tests deren Code prüfen
[ "$(curl -fsS http://localhost:8770/version.json)" = "$(cat version.json)" ] && [ "$(lsof -a -p "$(lsof -t -i :8770 -sTCP:LISTEN | head -1)" -d cwd -Fn | sed -n 's/^n//p')" = "$PWD/$W" ] \
  || { echo "✗ Auf Port 8770 läuft ein fremder Testserver. Erst den beenden."; exit 1; }
echo "Testseite bereit: http://localhost:8770"
