---
name: veroeffentlichen
description: Änderungen an der SQUIZZZzZ-App prüfen, hochladen und nachsehen, ob sie live sind. Nutzen bei jedem Push auf main, wenn Martin „mach es live“, „hochladen“ oder „veröffentlichen“ sagt oder eine Änderung fertig gebaut ist.
---

# Veröffentlichen

1. **Sperre:** `bash tools/showsperre.sh`. Ist sie an, hier aufhören und es Martin sagen.
2. **Prüfen:** `bash tools/pruefen.sh` (Stempel, Syntax, Mac-App, alle Tests; im Hintergrund, dauert einige Minuten). Neues Verhalten braucht vorher einen Test. Bei Oberflächen das Bildschirmfoto in `tests/e2e/shots/` ansehen, abgeschnittene Texte findet kein Test.
3. **Zweiter Blick, nur bei heiklen Änderungen:** Betrifft die Änderung, was am Abend live läuft (`show-*.js`, `live.js`, `handy.js`, `leinwand.js`, `spieler-*.js`, `technik-*.js`, `database.rules.json`, `app-mac/Sources/`), einen frischen Agenten prüfen lassen (Agent-Werkzeug, `general-purpose`, nur lesen). Martin hat das am 28.12.2026 so gewollt. Auftrag:
   - den Diff gegen `origin/main` lesen, dazu die Aufrufer der geänderten Funktionen
   - Fehler suchen, die am Abend auffallen: Punkte, Sperren, Handy bleibt hängen, Pult neu geladen, falscher Film, Lösung oder Sieger zu früh sichtbar
   - je Fund Datei, Zeile und ein konkreter Ablauf; keine Stilfragen

   Funde selbst nachprüfen, echte beheben, dann zurück zu Schritt 2. Reine Umbenennungen und der Versionsstempel zählen nicht als heikel.
4. **Commit** auf Deutsch, ein Satz, was sich für Martin ändert. Vorher `git status` ansehen: keine Quizinhalte, Lösungen, Spielerdaten, Geheimnisse.
5. **Hochladen:** `bash tools/hochladen.sh` (im Hintergrund). Erst nach „✓ Live“ sagen, dass es live ist.
6. **Nur bei Änderungen an `app-mac/`:** `bash tools/mac-app-installieren.sh`, dann Martin bitten: ⌘Q und neu öffnen.
7. **Festhalten:** Eintrag oben in `APP-002-Entwicklungsprotokoll.md`, erledigte Punkte in `APP-004-Erinnerungsliste.md` abhaken, geänderte Konzepte in den anderen APP-Notes.

## Stolperfallen
- Höchstens drei Tests gleichzeitig. Sieben auf einmal gaben am 28.12.2026 Fehlalarm.
- `prepare.sh` nie starten, während Tests laufen: Es baut deren Testkopie neu.
- Die Tests lesen echte Spiel-Notes und Ordner auf Martins Mac. Nach Umbenennungen dort können sie durchfallen, ohne dass die App kaputt ist.
- `git add -u` nimmt neue Dateien nicht mit.
