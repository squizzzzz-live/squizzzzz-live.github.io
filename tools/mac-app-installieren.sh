#!/usr/bin/env bash
# Neueste Mac-App aus dem Release holen, Signatur prüfen, alte Fassung archivieren, nach /Programme legen.
# Danach muss Martin die App mit ⌘Q beenden und neu öffnen.
set -euo pipefail
bash "$(dirname "$0")/showsperre.sh" pruefen
Z="${SQZ_ZIEL:-/Applications}/SQUIZZZzZ.app"; ARCHIV="${SQZ_ARCHIV:-$HOME/Desktop/SQUIZZZzZ/05 App/90 Archiv}"   # andere Ordner nur zum Testen
T=$(mktemp -d); version() { plutil -extract CFBundleShortVersionString raw "$1/Contents/Info.plist"; }
gh release download app-latest -R squizzzzz-live/squizzzzz-live.github.io -D "$T/zip"
ditto -x -k "$T"/zip/*.zip "$T/neu"
N=$(find "$T/neu" -maxdepth 2 -name SQUIZZZzZ.app | head -1); [ -n "$N" ]
codesign --verify --deep "$N"
S=$(codesign -dr - "$N" 2>&1); [[ "$S" == *"certificate root"* ]] || { echo "✗ Nicht mit dem eigenen Zertifikat signiert."; exit 1; }
if [ -d "$Z" ]; then
  alt=$(version "$Z"); [ "$alt" != "$(version "$N")" ] || { echo "✓ $alt ist schon installiert."; exit 0; }
  # erst unter Zwischennamen: ein abgebrochener Lauf hinterlässt kein halbes Archiv
  A="$ARCHIV/Mac-App $alt"; [ -e "$A" ] || { mkdir -p "$T/archiv"; ditto "$Z" "$T/archiv/SQUIZZZzZ.app"; mv "$T/archiv" "$A"; }
  codesign --verify --deep "$A/SQUIZZZzZ.app" || { echo "✗ Die Kopie im Archiv ist beschädigt: $A. Nichts geändert."; exit 1; }
fi
# Neue App vollständig danebenlegen und prüfen, dann tauschen; geht der Tausch schief, kommt die alte zurück
B="$(dirname "$Z")/.SQUIZZZzZ-neu-$$.app"
ditto "$N" "$B"; codesign --verify --deep "$B"
[ ! -d "$Z" ] || mv "$Z" "$T/alt.app"
mv "$B" "$Z" || { [ ! -d "$T/alt.app" ] || mv "$T/alt.app" "$Z"; echo "✗ Tausch fehlgeschlagen, die alte App liegt wieder am Platz."; exit 1; }
echo "✓ Mac-App $(version "$Z") installiert${alt:+, $alt archiviert}. Jetzt ⌘Q und neu öffnen."
