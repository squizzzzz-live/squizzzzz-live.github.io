#!/usr/bin/env bash
# Hochladen auf main und warten, bis die Seite wirklich live ist.
# Aufruf:  bash tools/hochladen.sh     (vorher: tools/pruefen.sh, dann committen)
set -euo pipefail
cd "$(dirname "$0")/.."
bash tools/showsperre.sh pruefen
[ -z "$(git status --porcelain)" ] || { echo "Es gibt noch Änderungen ohne Commit."; git status --short; exit 1; }
git pull -q --rebase origin main
git push -q origin HEAD:main
h=$(git rev-parse HEAD); soll=$(tr -dc 0-9 < version.json); R=repos/squizzzzz-live/squizzzzz-live.github.io; laeufe=""
echo "Hochgeladen: ${h:0:7}, Version $soll. Warte auf GitHub …"
for _ in $(seq 1 90); do
  laeufe=$(gh api "$R/actions/runs?head_sha=$h&per_page=20" --jq '.workflow_runs[] | "\(.name): \(.status) \(.conclusion)"' || true)
  if echo "$laeufe" | grep -q "^pages build" && ! echo "$laeufe" | grep -qv ": completed "; then
    echo "$laeufe"
    if echo "$laeufe" | grep -qv ": completed success"; then echo "✗ Mindestens ein Lauf ist fehlgeschlagen."; exit 1; fi
    for _ in $(seq 1 12); do
      ist=$(curl -fsS "https://squizzzzz-live.github.io/version.json?t=$(date +%s)" | tr -dc 0-9 || true)
      [ "$ist" = "$soll" ] && { echo "✓ Live: Version $ist"; exit 0; }; sleep 5
    done
    echo "✗ Gebaut, aber die Seite zeigt noch Version $ist."; exit 1
  fi
  sleep 8
done
echo "✗ Nach 12 Minuten nicht fertig."; echo "$laeufe"; exit 1
