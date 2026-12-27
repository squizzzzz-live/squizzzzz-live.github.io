# Lokaler End-to-End-Test (ohne Firebase)

`tests/fake/` ersetzt die Firebase-Module durch einen kleinen Nachbau im Browser-Speicher (localStorage). So können Host und mehrere Test-Handys lokal spielen. Sicherheitsregeln werden dabei **nicht** geprüft.

## Einmalig einrichten (Mac)
1. Node per Homebrew: `brew install node`
2. Im Ordner `tests/e2e`: `npm install` (holt Playwright laut `package.json`), dann `npx playwright install chromium`
3. Zwei Rundendateien nach `tests/e2e/rounds/` kopieren. **Sie gehören nie ins Repository** (Quizinhalte), der Ordner ist in `.gitignore`.
   - `keypad.sqq`: eine Keypad-Runde, gern mit wenigen Fragen
   - `buzz.sqb`: eine Buzzin-Runde mit mindestens 10 Fragen

   Auf Martins Mac liegen sie im festen Klon unter `05 App/30 App-Repo/tests/e2e/rounds/` (Kraut und Rüben, Zehnerkarte Deck 4). Die Skripte finden sie dort auch, wenn Claude Code in einem Worktree arbeitet.

## Ablauf
1. `bash tests/e2e/prepare.sh` legt die Testkopie unter `tests/e2e/.work` an und startet `http://localhost:8770` (`server.py`, mit größerer Warteschlange als `python3 -m http.server`; damit verschwanden zufällige Verbindungsabbrüche).
2. Mit Arbeitsordner `tests/e2e`:
   - `node run-buzz.cjs` (oder `npm run buzz`): Buzzin mit 4 Spielern, Sperren, Buzzername-Ton, Blitz beim Schnellsten, Springen
   - `node run-plan.cjs` (oder `npm run plan`): Regieplan mit 8 Blöcken, Mac-Brücke und QLab nachgebaut, „QLab befüllen“, komplett mit der Leertaste durchgespielt

   - `node run-fragen.cjs`: Fragenmanager, liest alle echten Rundendateien auf Martins Mac (nur lesend, gibt nur Zahlen aus), dazu Doppelte und Nummern

   - `node run-pruefen.cjs`: Fragenmanager F3, Dalli Deck 4 komplett prüfen und freigeben (Originale nur lesend, „00 Spiele“ in einem Wegwerf-Ordner, der liegen bleibt)

   - `node run-abend.cjs`: neue Plattform, Abend vorbereiten (Steckbriefe nur lesend, „00 Spiele“ in einem Wegwerf-Ordner)

   - `node run-neu.cjs`: Fragenmanager, neues Deck entwickeln (neues und vorhandenes SQUIZZZzZ), nutzt `mac-fake.cjs`

   - `node run-werk.mjs`: Show-Ablauf ohne Browser, Rundenschalter „Zeit getrennt starten“ und „Auflösung in zwei Schritten“ mit Punkten
   - `node run-film.cjs`: Erklärfilm je Spielart (Umstellung, Fragenmanager, Abend) und „Als Anfangsbuchstaben-Deck kopieren“, nur Platzhalter
   - `node run-live.cjs`: neue Plattform, Spieler anlegen und Show mit vier Handys (alle sechs Fragearten, Buzzin mit Sperre, Neuladen des Pults, Siegerwertung gewichtet), nutzt `mac-fake.cjs` und die nachgebaute Datenbank

   - `node run-handy.cjs`: Handy allein ohne Pult (Stand direkt in die nachgebaute Datenbank): Bildfragen mit Titel, Vollbild, Countdown und kein Zurück, Auflösung. Anderer Server: `SQZ_BASIS=http://localhost:8771 node run-handy.cjs`

   Erwartet wird am Ende `ERRORS []`. Bildschirmfotos landen in `tests/e2e/shots/`.

In der Cloud-Umgebung (Cowork) liegt Chromium unter `/opt/pw-browsers/chromium`. Die Skripte nehmen es dort automatisch, sonst das Chromium von Playwright.
