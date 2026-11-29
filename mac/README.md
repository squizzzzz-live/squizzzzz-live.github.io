# SQUIZZZzZ Pult für Mac

Eine dünne Mac-App rund um die Host-Seite. Sie zeigt `https://squizzzzz-live.github.io/host/` in einem eigenen Fenster und kann zusätzlich:

- **Rundendateien per Pfad lesen**, nur lesend und nur innerhalb von `~/Desktop/SQUIZZZzZ`
- **Spiel-Steckbriefe lesen** (Befehl `sqNotes`, seit 0.1.5): nur die Dateien `SQ-0xx-….md` direkt im Obsidian-Vault „SQUIZZZzZ Operating System“ (iCloud), nur lesend; die Seite kann keinen Pfad vorgeben
- **Im Spieleordner schreiben** (`gameRead`, `gameWrite`, `gameVersions`, `gameVersion`, `gameRestore`): nur `.json` innerhalb von `~/Desktop/SQUIZZZzZ/00 Spiele`. Gelöscht wird nie, die vorherige Fassung wandert nach `_Versionen`, ein Abbruch hinterlässt immer eine ganze Datei. Regeln in `Sources/Store.swift`, Test: `bash mac/Tests/run.sh`
- **Medien** (`mediaHash`, `gameAdopt`, `gameImage`, `gameLabel`, Adresse `sqz-media://datei/…`): Filme, Töne und Bilder aus `~/Desktop/SQUIZZZzZ` zeigen (nur der Hauptseite der App) und als geprüfte Kopie nach `00 Spiele` übernehmen; Finder-Etikett der Spielordner
- **QLab per OSC steuern** über UDP 53000 auf diesem Mac. Der Passcode liegt im Mac-Schlüsselbund.
- **Ton ohne „Ton an“-Klick** abspielen und den Bildschirm während der Show wach halten

Die Brücke (`window.webkit.messageHandlers.sqz`) antwortet nur der Hauptseite von `squizzzzz-live.github.io` über https.
Fremde Links öffnen im normalen Browser.

**Bauen:** über GitHub Actions (`.github/workflows/mac-app.yml`) auf macOS. Das Ergebnis erscheint als Release `pult-latest` (ZIP).
Die App ist ad-hoc signiert und nicht notarisiert. macOS fragt deshalb beim ersten Öffnen nach: Systemeinstellungen → Datenschutz & Sicherheit → „Trotzdem öffnen“.

**Testseite:** Menü Darstellung → Mac-Test (⌘2) bzw. `host/mac-test.html`.
