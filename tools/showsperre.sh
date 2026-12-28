#!/usr/bin/env bash
# Showsperre: ab der Generalprobe bis Showende geht nichts live.
#   bash tools/showsperre.sh an "Grund"   einschalten
#   bash tools/showsperre.sh aus          aufheben (nur, wenn Martin es sagt)
#   bash tools/showsperre.sh              Stand anzeigen
#   bash tools/showsperre.sh pruefen      Fehler, wenn gesperrt
# Die Sperre ist eine sichtbare Datei neben dem Repository und gilt für alle Arbeitskopien.
set -euo pipefail
S="${SQZ_SPERRE:-$HOME/Desktop/SQUIZZZzZ/05 App/SHOWSPERRE.txt}"
cd "$(dirname "$0")/.."
case "${1:-stand}" in
  an) # Der Git-Hook liegt im gemeinsamen Hook-Ordner und gilt damit in jeder Arbeitskopie
    H="$(git rev-parse --path-format=absolute --git-common-dir)/hooks"; mkdir -p "$H"
    if [ -e "$H/pre-push" ] && ! grep -q SHOWSPERRE "$H/pre-push"; then echo "✗ Es gibt schon einen anderen pre-push-Hook: $H/pre-push"; exit 1; fi
    cp tools/git-hooks/pre-push "$H/pre-push"; chmod +x "$H/pre-push"
    printf 'SHOWSPERRE\nSeit: %s\nGrund: %s\nAufheben: Oskar sagen „Showsperre aus“.\n' "$(date '+%d.%m.%Y %H:%M')" "${2:-Generalprobe und Show}" > "$S"
    echo "Showsperre ist AN."; cat "$S";;
  aus) if [ -e "$S" ]; then rm "${S:?}"; echo "Showsperre ist AUS."; else echo "Es war keine Showsperre an."; fi;;
  stand) if [ -e "$S" ]; then echo "Showsperre ist AN."; cat "$S"; else echo "Showsperre ist AUS."; fi;;
  pruefen) if [ -e "$S" ]; then echo "✗ Showsperre ist an, es wird nichts hochgeladen."; cat "$S"; exit 1; fi;;
  *) echo "Unbekannt: $1 (an, aus, pruefen)"; exit 2;;
esac
