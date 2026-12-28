#!/usr/bin/env bash
# Vor dem Hochladen: Versionsstempel, Syntax, bei Änderungen an der Mac-App deren Tests, dann alle Tests.
# Aufruf:  bash tools/pruefen.sh     Verändert nur den Stempel, lädt nichts hoch.
set -euo pipefail
cd "$(dirname "$0")/.."
git fetch -q origin main
[ -z "$(git log --oneline HEAD..origin/main)" ] || { echo "Auf main gibt es Neueres. Erst committen, dann: git pull --rebase origin main"; exit 1; }
bash tools/bump.sh
for f in app/js/*.js; do node --check "$f"; done; echo "✓ Syntax"
if ! git diff --quiet origin/main -- app-mac || [ -n "$(git ls-files -o --exclude-standard app-mac)" ]; then
  swiftc -typecheck app-mac/Sources/*.swift 2>/dev/null || { swiftc -typecheck app-mac/Sources/*.swift 2>&1 | grep "error:"; exit 1; }
  bash app-mac/Tests/run.sh | tail -1
fi
bash tools/tests.sh
