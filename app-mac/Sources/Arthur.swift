// Arthur prüft vor (APP-007, Abschnitt 10): die App startet Claude Code im Hintergrund über Martins Claude-Abo.
// Arthur bekommt seinen Systemprompt aus „CH-008 Arthur“ im Vault, dazu nur Websuche und Webseiten.
// Er hat in diesem Lauf keinen Dateizugriff; seine Antwort prüft die App und legt sie selbst nach „_Arthur/Ergebnisse“.
// Seit 1.0.25 geht es auch ohne Dateien („direkt“): Der Auftrag kommt mit dem Start, das Ergebnis bleibt im Speicher und kommt über status().

import Foundation
import AVFoundation
import AppKit

final class Arthur {
    let vault: URL, store: Store, storeQueue: DispatchQueue
    /// Stand je Auftrag (Dateiname). Nur auf dem Hauptthread anfassen.
    private var stand: [String: [String: Any]] = [:]
    private var prozesse: [String: Process] = [:]
    static let timeout: TimeInterval = 30 * 60
    static let note = "CH-008 Arthur.md"

    init(vault: URL, store: Store, storeQueue: DispatchQueue) { self.vault = vault; self.store = store; self.storeQueue = storeQueue }

    /// Claude Code auf diesem Mac (Installation von claude.ai, Homebrew oder npm).
    static func claudePfad() -> URL? {
        let home = FileManager.default.homeDirectoryForCurrentUser.path
        return ["\(home)/.local/bin/claude", "/opt/homebrew/bin/claude", "/usr/local/bin/claude"]
            .map { URL(fileURLWithPath: $0) }.first { FileManager.default.isExecutableFile(atPath: $0.path) }
    }

    /// Der erste Codeblock nach „# **Anhang: Systemprompt“ in Arthurs Character Book.
    static func systemprompt(ausNote text: String) throws -> String {
        guard let anhang = text.range(of: "# **Anhang: Systemprompt") else { throw StoreError("In CH-008 fehlt der Anhang mit Arthurs Systemprompt.") }
        let rest = text[anhang.upperBound...]
        guard let auf = rest.range(of: "\n```"), let zeile = rest[auf.upperBound...].firstIndex(of: "\n"),
              let zu = rest[zeile...].range(of: "\n```") else { throw StoreError("Arthurs Systemprompt in CH-008 ist nicht lesbar.") }
        let p = rest[rest.index(after: zeile)..<zu.lowerBound].trimmingCharacters(in: .whitespacesAndNewlines)
        guard p.count > 200 else { throw StoreError("Arthurs Systemprompt in CH-008 ist leer.") }
        return p + "\n\n" + appHinweis
    }

    static let appHinweis = """
    <AppAuftrag>
    Du wirst gerade direkt von der SQUIZZZzZ-App (Fragenmanager) gestartet, nicht im Chat mit Martin. In diesem Lauf hast Du nur Websuche und Webseiten; Dateien liest Du nur, wenn der Auftrag unter "bilder" Bilder nennt: Sie liegen in Deinem Arbeitsordner, sieh sie Dir mit Read an. Die Nachricht enthält einen Prüfauftrag als JSON. Befolge dessen "anleitung", prüfe jede Frage und antworte ausschließlich mit dem Ergebnis nach dem vorgegebenen Schema; die App legt es für Dich ab. Hinweise schreibst Du auf Deutsch, kurz und ohne Gedankenstriche.
    </AppAuftrag>
    """

    static let schema = #"{"type":"object","properties":{"fragen":{"type":"array","items":{"type":"object","properties":{"nummer":{"type":"string"},"ergebnis":{"type":"string","enum":["ok","hinweis"]},"hinweis":{"type":"string"},"quelle":{"type":"string"},"vorschlag":{"type":"object","properties":{"loesung":{"type":"string"},"text":{"type":"string"},"zusatz":{"type":"string"}}}},"required":["nummer","ergebnis"]}},"neu":{"type":"array","items":{"type":"object","properties":{"art":{"type":"string"},"text":{"type":"string"},"loesung":{"type":"string"},"quelle":{"type":"string"}}}}},"required":["fragen"]}"#

    /// bilder: Arthur darf zusätzlich lesen, aber nur im eigenen, leeren Arbeitsordner (dort liegen die Bilder zur Frage).
    static func argumente(prompt: String, bilder: Bool = false) -> [String] {
        ["-p", "--output-format", "json", "--json-schema", schema, "--system-prompt", prompt,
         "--tools", bilder ? "WebSearch,WebFetch,Read" : "WebSearch,WebFetch", "--allowedTools", bilder ? "WebSearch,WebFetch,Read(./**)" : "WebSearch,WebFetch", "--permission-mode", "dontAsk",
         "--strict-mcp-config", "--setting-sources", "project", "--no-session-persistence"]
    }

    /// Aus der Ausgabe von Claude Code das Ergebnis für „_Arthur/Ergebnisse“ bauen.
    static func ergebnis(ausAusgabe out: Data, auftrag: String, am: Date = Date()) throws -> Data {
        guard let o = (try? JSONSerialization.jsonObject(with: out)) as? [String: Any] else { throw StoreError("Arthurs Antwort war nicht lesbar.") }
        let text = (o["result"] as? String) ?? ""
        if (o["is_error"] as? Bool) == true || (o["subtype"] as? String).map({ $0 != "success" }) == true {
            throw StoreError("Arthur konnte nicht arbeiten: \(text.isEmpty ? (o["subtype"] as? String ?? "unbekannter Fehler") : String(text.prefix(300)))")
        }
        var e = o["structured_output"] as? [String: Any]
        if e == nil, let d = text.data(using: .utf8) { e = (try? JSONSerialization.jsonObject(with: d)) as? [String: Any] }
        guard let e, let fragen = e["fragen"] as? [Any] else { throw StoreError("Arthurs Antwort enthält keine Liste der Fragen.") }
        let f = ISO8601DateFormatter(); f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        let r: [String: Any] = ["format": 1, "auftrag": auftrag, "von": "Arthur", "am": f.string(from: am), "fragen": fragen, "neu": (e["neu"] as? [Any]) ?? []]
        return try JSONSerialization.data(withJSONObject: r, options: [.prettyPrinted, .sortedKeys])
    }

    // MARK: Lauf

    func status(_ name: String) -> [String: Any] { stand[name] ?? ["stand": "unbekannt"] }

    /// Startet Arthur für einen Auftrag in „_Arthur/Aufträge“, oder direkt mit dem mitgegebenen Auftrag (ohne Dateien).
    /// Antwortet sofort; der Stand kommt über status().
    /// bilder: Bilder und Clips zur Frage (Fragenmanager, „Arthur fragen“); von Clips nimmt die App einige Standbilder.
    func start(_ name: String, auftrag direkt: String? = nil, bilder: [URL] = [], fertig: @escaping (String?) -> Void) {
        if (stand[name]?["stand"] as? String) == "laeuft" { fertig(nil); return }
        guard let claude = Arthur.claudePfad() else { fertig("Claude Code ist auf diesem Mac nicht installiert. Bitte Arthur den Auftrag von Hand geben."); return }
        storeQueue.async {
            do {
                let text: String
                if let direkt { text = direkt } else {
                    _ = try Store.parts("\(Store.arthurDir)/Aufträge/\(name)")
                    guard let a = try self.store.read("\(Store.arthurDir)/Aufträge/\(name)") else { throw StoreError("Den Auftrag gibt es nicht.") }
                    text = a.text
                }
                guard let ad = text.data(using: .utf8), let auf = (try? JSONSerialization.jsonObject(with: ad)) as? [String: Any], let id = auf["auftrag"] as? String else { throw StoreError("Der Auftrag ist nicht lesbar.") }
                let noteText = try String(contentsOf: self.vault.appendingPathComponent(Arthur.note), encoding: .utf8)
                let prompt = try Arthur.systemprompt(ausNote: noteText)
                let dateien = Arthur.bilderFuer(bilder)
                DispatchQueue.main.async {
                    do { try self.lauf(name, id: id, auftrag: text, direkt: direkt != nil, prompt: prompt, claude: claude, bilder: dateien); fertig(nil) }
                    catch { fertig(error.localizedDescription) }
                }
            } catch {
                let m = (error as? CocoaError)?.code == .fileReadNoSuchFile ? "Arthurs Character Book (CH-008) ist im Vault nicht zu finden." : error.localizedDescription
                DispatchQueue.main.async { fertig(m) }
            }
        }
    }

    /// Bilder für Arthur: Bilddateien wie sie sind, von Clips vier Standbilder. Name → Daten, Namen „bild-1.jpg“ usw.
    static func bilderFuer(_ urls: [URL]) -> [(String, Data)] {
        var r: [(String, Data)] = []
        for u in urls.prefix(6) {
            let ext = u.pathExtension.lowercased()
            if ["jpg", "jpeg", "png", "gif", "webp", "heic", "avif"].contains(ext) {
                if let d = try? Data(contentsOf: u), d.count < 30_000_000 {
                    // Arthur liest JPEG und PNG sicher; alles andere als JPEG
                    if ["jpg", "jpeg", "png"].contains(ext) { r.append(("bild-\(r.count + 1).\(ext == "png" ? "png" : "jpg")", d)) }
                    else if let b = NSImage(data: d), let t = b.tiffRepresentation, let j = NSBitmapImageRep(data: t)?.representation(using: .jpeg, properties: [.compressionFactor: 0.85]) { r.append(("bild-\(r.count + 1).jpg", j)) }
                }
                continue
            }
            let asset = AVURLAsset(url: u), gen = AVAssetImageGenerator(asset: asset)
            gen.appliesPreferredTrackTransform = true
            gen.maximumSize = CGSize(width: 1600, height: 1600)
            gen.requestedTimeToleranceBefore = CMTime(seconds: 0.3, preferredTimescale: 600); gen.requestedTimeToleranceAfter = CMTime(seconds: 0.3, preferredTimescale: 600)
            let dauer = CMTimeGetSeconds(asset.duration)
            guard dauer.isFinite, dauer > 0 else { continue }
            for anteil in [0.2, 0.45, 0.7, 0.97] {
                if let b = try? gen.copyCGImage(at: CMTime(seconds: dauer * anteil, preferredTimescale: 600), actualTime: nil),
                   let j = NSBitmapImageRep(cgImage: b).representation(using: .jpeg, properties: [.compressionFactor: 0.85]) { r.append(("bild-\(r.count + 1).jpg", j)) }
            }
        }
        return r
    }

    private func lauf(_ name: String, id: String, auftrag: String, direkt: Bool, prompt: String, claude: URL, bilder: [(String, Data)] = []) throws {
        let fm = FileManager.default, leer = fm.temporaryDirectory.appendingPathComponent("sqz-arthur-\(UUID().uuidString)", isDirectory: true)
        try fm.createDirectory(at: leer, withIntermediateDirectories: true)
        for (n, d) in bilder { try d.write(to: leer.appendingPathComponent(n)) }
        // Die Bildnamen gehören in den Auftrag, damit Arthur weiß, was er ansehen soll
        var auftrag = auftrag
        if !bilder.isEmpty, let ad = auftrag.data(using: .utf8), var o = (try? JSONSerialization.jsonObject(with: ad)) as? [String: Any] {
            o["bilder"] = bilder.map { $0.0 }
            if let neu = try? JSONSerialization.data(withJSONObject: o), let s = String(data: neu, encoding: .utf8) { auftrag = s }
        }
        let p = Process(), rein = Pipe(), raus = Pipe(), fehler = Pipe()
        p.executableURL = claude
        p.arguments = Arthur.argumente(prompt: prompt, bilder: !bilder.isEmpty)
        p.currentDirectoryURL = leer            // leerer Ordner: kein Projekt, keine CLAUDE.md
        var env = ProcessInfo.processInfo.environment
        env["PATH"] = [env["PATH"] ?? "/usr/bin:/bin:/usr/sbin:/sbin", claude.deletingLastPathComponent().path, "/opt/homebrew/bin", "/usr/local/bin"].joined(separator: ":")
        p.environment = env
        p.standardInput = rein; p.standardOutput = raus; p.standardError = fehler
        var out = Data(), err = Data(); let g = DispatchGroup()
        g.enter(); DispatchQueue.global().async { out = raus.fileHandleForReading.readDataToEndOfFile(); g.leave() }
        g.enter(); DispatchQueue.global().async { err = fehler.fileHandleForReading.readDataToEndOfFile(); g.leave() }
        let seit = Date()
        p.terminationHandler = { proc in
            g.notify(queue: self.storeQueue) {
                try? fm.removeItem(at: leer)
                var neu: [String: Any]
                do {
                    if proc.terminationReason == .uncaughtSignal { throw StoreError("Arthur wurde abgebrochen (nach \(Int(Date().timeIntervalSince(seit) / 60)) Minuten).") }
                    let data: Data
                    do { data = try Arthur.ergebnis(ausAusgabe: out, auftrag: id) }
                    catch where out.isEmpty { throw StoreError("Arthur konnte nicht arbeiten: \(String(decoding: err.suffix(400), as: UTF8.self).trimmingCharacters(in: .whitespacesAndNewlines))") }
                    neu = ["stand": "fertig", "seit": seit.timeIntervalSince1970 * 1000, "ende": Date().timeIntervalSince1970 * 1000]
                    // Direkt: Auftrag und Ergebnis als Text zurück an den Fragenmanager, keine Datei
                    if direkt { neu["ergebnisText"] = String(decoding: data, as: UTF8.self); neu["auftragText"] = auftrag }
                    else { _ = try self.store.writeArthurResult(name, data: data) }
                } catch {
                    neu = ["stand": "fehler", "fehler": error.localizedDescription, "seit": seit.timeIntervalSince1970 * 1000]
                }
                DispatchQueue.main.async { self.stand[name] = neu; self.prozesse[name] = nil }
            }
        }
        try p.run()
        prozesse[name] = p
        stand[name] = ["stand": "laeuft", "seit": seit.timeIntervalSince1970 * 1000]
        DispatchQueue.global().async {
            rein.fileHandleForWriting.write(Data(auftrag.utf8))
            try? rein.fileHandleForWriting.close()
        }
        DispatchQueue.main.asyncAfter(deadline: .now() + Arthur.timeout) { [weak p] in if p?.isRunning == true { p?.terminate() } }
    }

    /// Beim Beenden der App laufende Prüfungen abbrechen.
    func alleBeenden() { for p in prozesse.values where p.isRunning { p.terminate() } }
}
