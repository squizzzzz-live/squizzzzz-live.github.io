# Lokaler End-to-End-Test (ohne Firebase)

`tests/fake/` ersetzt die Firebase-Module durch einen kleinen Nachbau im Browser-Speicher (localStorage). So können Host und mehrere Test-Handys lokal spielen. Sicherheitsregeln werden dabei **nicht** geprüft.

## Einmalig einrichten (Mac)
1. Node per Homebrew: `brew install node`
2. Im Ordner `tests/e2e`: `npm install` (holt Playwright laut `package.json`), dann `npx playwright install chromium`

## Ablauf
- `bash tools/tests.sh` lässt alle Tests laufen, höchstens drei gleichzeitig. `bash tools/tests.sh live film` nur diese beiden. Fällt einer durch, läuft er einmal allein nach. Die Protokolle liegen in `tests/e2e/.work/logs/`.
- Einzeln: `bash tests/e2e/prepare.sh` legt die Testkopie unter `tests/e2e/.work` an und startet `http://localhost:8770` (`server.py`). Danach aus `tests/e2e`:

   - `node run-fragen.cjs`: Fragenmanager, liest alle echten Rundendateien auf Martins Mac (nur lesend, gibt nur Zahlen aus), dazu Doppelte und Nummern

   - `node run-pruefen.cjs`: Fragenmanager F3, Dalli Deck 4 komplett prüfen und freigeben (Originale nur lesend, „00 Spiele“ in einem Wegwerf-Ordner, der liegen bleibt)

   - `node run-abend.cjs`: neue Plattform, Abend vorbereiten (Steckbriefe nur lesend, „00 Spiele“ in einem Wegwerf-Ordner)

   - `node run-neu.cjs`: Fragenmanager, neues Deck entwickeln (neues und vorhandenes SQUIZZZzZ), nutzt `mac-fake.cjs`

   - `node run-werk.mjs`: Show-Ablauf ohne Browser, Rundenschalter „Zeit getrennt starten“ und „Auflösung in zwei Schritten“ mit Punkten
   - `node run-film.cjs`: Erklärfilm je Spielart (Umstellung, Fragenmanager, Abend) und „Als Anfangsbuchstaben-Deck kopieren“, nur Platzhalter
   - `node run-live.cjs`: neue Plattform, Spieler anlegen und Show mit vier Handys (alle sechs Fragearten, Buzzin mit Sperre, Neuladen des Pults, Siegerwertung gewichtet), nutzt `mac-fake.cjs` und die nachgebaute Datenbank

   - `node run-handy.cjs`: Handy allein ohne Pult (Stand direkt in die nachgebaute Datenbank): Bildfragen mit Titel, Vollbild, Countdown und kein Zurück, Auflösung. Anderer Server: `SQZ_BASIS=http://localhost:8771 node run-handy.cjs`

Bildschirmfotos landen in `tests/e2e/shots/`. Eigene Testrunden gehören nach `tests/e2e/rounds/` und nie ins Repository.
