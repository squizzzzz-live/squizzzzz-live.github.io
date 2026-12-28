#!/usr/bin/env bash
# Alle Tests, höchstens drei gleichzeitig (mehr überlastet den Mac und führt zu Fehlalarm).
# Aufruf:  bash tools/tests.sh            alle
#          bash tools/tests.sh live film  nur diese
# Fällt ein Test durch, läuft er einmal allein nach. Das steht dann sichtbar dabei.
set -uo pipefail
cd "$(dirname "$0")/.."
TESTS="${*:-live neu pruefen handy film abend fragen werk}"
bash tests/e2e/prepare.sh || exit 1
export L="$PWD/tests/e2e/.work/logs"; mkdir -p "$L"; : > "$L/rot.txt"
cd tests/e2e
eins() {
  local f; f=$(ls "run-$1".* 2>/dev/null | head -1)
  [ -n "$f" ] || { echo "Test $1 gibt es nicht" > "$L/$1.log"; return 1; }
  node "$f" > "$L/$1.log" 2>&1
}
parallel() {
  if eins "$1"; then echo "✓ $1: $(grep -oE '[0-9]+ Prüfungen, [0-9]+ Fehler' "$L/$1.log" | tail -1)"
  else echo "$1" >> "$L/rot.txt"; cp "$L/$1.log" "$L/$1.erster-lauf.log"; echo "… $1: durchgefallen, läuft gleich allein nach"; fi
}
export -f eins parallel
printf '%s\n' $TESTS | xargs -P 3 -I{} bash -c 'parallel "$@"' _ {}
rot=0
while read -r t; do
  if eins "$t" < /dev/null; then echo "✓ $t: erst beim zweiten Mal, allein (erster Lauf: $L/$t.erster-lauf.log)"
  else rot=1; echo "✗ $t: $L/$t.log"; grep -m5 "FEHLER\|Error\|gibt es nicht" "$L/$t.log" | cut -c1-300; fi
done < "$L/rot.txt"
[ $rot = 0 ] && echo "Alle Tests bestanden." || echo "Es gibt Fehler."
exit $rot
