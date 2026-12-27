// Schreiben im Spieleordner „00 SQUIZZZzZe“ (Fragenmanager, Schritt F1).
// Grundsätze:
//   - geschrieben werden nur .json-Dateien und Medien (Film, Ton, Bild) innerhalb von „00 SQUIZZZzZe“, nie daneben, nie über Verknüpfungen
//   - gelöscht wird nichts; die vorherige Fassung wandert vor jedem Überschreiben nach „_App/Versionen“
//   - eine Datei ist immer ganz alt oder ganz neu (erst Zwischendatei, dann in einem Zug umbenennen)
//   - wer schreibt, nennt die Prüfsumme der Fassung, die er gelesen hat; passt sie nicht mehr, wird abgelehnt
// Nur Foundation, damit es sich ohne App-Fenster testen lässt (mac/Tests/run.sh).

import Foundation
import CryptoKit

struct StoreError: LocalizedError {
    let text: String
    init(_ text: String) { self.text = text }
    var errorDescription: String? { text }
}

final class Store {
    static let maxBytes = 5_000_000
    /// Alles Technische liegt unter „_App“; daneben nur, was Martin braucht (Titelbild, Erklärfilm, Medien, Vorlagen).
    static let appDir = "_App", versionsDir = "_App/Versionen"
    /// Austausch mit Arthur: die App legt Aufträge ab, Arthur antwortet mit einer Datei gleichen Namens in „Ergebnisse“.
    static let arthurDir = "_Arthur"
    static let layout = 2
    let root: URL
    /// Nur für Tests: wird an jeder Stelle aufgerufen, an der ein Abbruch besonders weh täte.
    var checkpoint: (String) -> Void = { _ in }
    private let fm = FileManager.default

    init(root: URL) { self.root = root.standardizedFileURL }

    enum WriteResult {
        case written(sha: String)
        case unchanged(sha: String)
        case conflict(sha: String)   // aktueller Stand; "" = Datei gibt es nicht
    }

    /// Benennt den früheren Ordner einmalig um. Gibt es den neuen schon, bleibt alles, wie es ist; nichts wird überschrieben.
    static func adoptOldFolder(_ old: URL, as new: URL) {
        var st = stat()
        guard lstat(old.path, &st) == 0, (st.st_mode & S_IFMT) == S_IFDIR, lstat(new.path, &st) != 0, errno == ENOENT else { return }
        _ = renamex_np(old.path, new.path, UInt32(RENAME_EXCL))
    }

    /// Umzug auf den Aufbau 2. Es wird nur umbenannt, nie überschrieben oder gelöscht (außer dem leeren Ordner „Runde“);
    /// bricht es ab, macht der nächste Start dort weiter.
    static func migrate(_ root: URL) {
        func kind(_ u: URL) -> mode_t? { var st = stat(); return lstat(u.path, &st) == 0 ? st.st_mode & S_IFMT : nil }
        func move(_ a: URL, _ b: URL) { if kind(a) != nil, kind(b) == nil { _ = renamex_np(a.path, b.path, UInt32(RENAME_EXCL)) } }
        func dirs(_ u: URL) -> [String] { ((try? FileManager.default.contentsOfDirectory(atPath: u.path)) ?? []).filter { !$0.hasPrefix("_") && !$0.hasPrefix(".") && kind(u.appendingPathComponent($0)) == S_IFDIR } }
        guard kind(root) == S_IFDIR else { return }
        let app = root.appendingPathComponent(appDir), ver = root.appendingPathComponent(versionsDir)
        mkdir(app.path, 0o755)
        for (alt, neu) in [("_Abende", "Abende"), ("_System", "System"), ("_Versionen", "Versionen")] { move(root.appendingPathComponent(alt), app.appendingPathComponent(neu)) }
        /// Ein SQUIZZZzZ-Ordner bzw. sein Gegenstück unter „Versionen“
        func one(_ d: URL) {
            let names = ["Fragen", "Decks", "Filme", "squizzzzz.json"]
            if names.contains(where: { kind(d.appendingPathComponent($0)) != nil }) {
                mkdir(d.appendingPathComponent(appDir).path, 0o755)
                for n in names { move(d.appendingPathComponent(n), d.appendingPathComponent(appDir).appendingPathComponent(n)) }
            }
            let runde = d.appendingPathComponent("Runde")
            for n in (try? FileManager.default.contentsOfDirectory(atPath: runde.path)) ?? [] where n.precomposedStringWithCanonicalMapping.hasPrefix("Titelbild.") || n.precomposedStringWithCanonicalMapping.hasPrefix("Erklärfilm.") { move(runde.appendingPathComponent(n), d.appendingPathComponent(n)) }
            rmdir(runde.path)   // klappt nur, wenn er leer ist
        }
        for n in dirs(root) where kind(root.appendingPathComponent(n + "/squizzzzz.json")) != nil || kind(root.appendingPathComponent(n + "/Runde")) != nil || kind(root.appendingPathComponent("\(n)/\(appDir)")) != nil {
            one(root.appendingPathComponent(n)); folders(root.appendingPathComponent(n))
        }
        if kind(ver) == S_IFDIR {
            for n in dirs(ver) { one(ver.appendingPathComponent(n)) }
            mkdir(ver.appendingPathComponent(appDir).path, 0o755)
            for (alt, neu) in [("_Abende", "Abende"), ("_System", "System")] { move(ver.appendingPathComponent(alt), ver.appendingPathComponent("\(appDir)/\(neu)")) }
        }
    }

    /// Leere Ordner für Martins Arbeitsdateien; die App schreibt nie hinein.
    static func folders(_ sq: URL) {
        for n in ["Vorlagen", "Vorlagen/Clip", "Vorlagen/Erklärfilm", "Vorlagen/Titelbild"] { mkdir(sq.appendingPathComponent(n).path, 0o755) }
    }
    func makeFolders(_ folder: String) throws {
        let parts = try Store.names(folder + "/x")
        guard parts.count == 2, !parts[0].hasPrefix("_") else { throw StoreError("Ungültiger Ordner.") }
        let u = root.appendingPathComponent(parts[0], isDirectory: true)
        guard type(root) == .typeDirectory, type(u) == .typeDirectory else { throw StoreError("Ordner nicht gefunden.") }
        if type(u.appendingPathComponent("Vorlagen")) == .typeSymbolicLink { throw StoreError("„Vorlagen“ ist eine Verknüpfung.") }
        Store.folders(u)
    }

    static func sha(_ d: Data) -> String { SHA256.hash(data: d).map { String(format: "%02x", $0) }.joined() }

    // MARK: Pfade

    /// Prüft einen Pfad relativ zu „00 SQUIZZZzZe“ und liefert seine Teile.
    /// lesen: zusätzlich Arthurs Ergebnisse, die schreibt nur Arthur.
    static func parts(_ path: String, lesen: Bool = false) throws -> [String] {
        let parts = try names(path)
        guard parts.last!.lowercased().hasSuffix(".json") else { throw StoreError("Geschrieben werden nur .json-Dateien.") }
        // Erlaubt: _App/Abende/…, _App/System/…, <SQUIZZZzZ>/_App/… und _Arthur/Aufträge/… (Ergebnisse nur lesen)
        let ok = parts[0] == arthurDir ? parts.count == 3 && (parts[1] == "Aufträge" || (lesen && parts[1] == "Ergebnisse")) : parts[0] == appDir ? parts.count == 3 && ["Abende", "System"].contains(parts[1]) : !parts[0].hasPrefix("_") && parts.count >= 3 && parts[1] == appDir
        guard ok else { throw StoreError("An dieser Stelle darf die App nicht schreiben. Bitte die Seite neu laden.") }
        return parts
    }

    /// Wie parts, aber für Filme, Töne und Bilder.
    static func mediaParts(_ path: String) throws -> [String] {
        let parts = try names(path)
        guard MediaFile.types[(parts.last! as NSString).pathExtension.lowercased()] != nil else { throw StoreError("Diese Dateiart ist hier nicht erlaubt.") }
        // Erlaubt: <SQUIZZZzZ>/Medien/…, <SQUIZZZzZ>/Titelbild.…, <SQUIZZZzZ>/Erklärfilm.… (auch je Spielart, z. B. „Erklärfilm Keypad.mp4“). Nie: Vorlagen
        let stem = (parts.last! as NSString).deletingPathExtension
        guard !parts[0].hasPrefix("_"), parts.count == 3 ? parts[1] == "Medien" : parts.count == 2 && ["Titelbild", "Erklärfilm", "Erklärfilm Buzzin", "Erklärfilm Keypad", "Erklärfilm Nearest Wins"].contains(stem) else { throw StoreError("An dieser Stelle darf die App nicht schreiben. Bitte die Seite neu laden.") }
        return parts
    }

    static func names(_ path: String) throws -> [String] {
        let p = path.precomposedStringWithCanonicalMapping
        let parts = p.components(separatedBy: "/")
        guard (2...5).contains(parts.count) else { throw StoreError("Pfad braucht einen Ordner und einen Dateinamen.") }
        for c in parts {
            guard !c.isEmpty, !c.hasPrefix("."), c.utf8.count <= 200, c == c.trimmingCharacters(in: .whitespaces) else { throw StoreError("Ungültiger Name im Pfad: „\(c)“.") }
            let bad = c.unicodeScalars.contains { $0 == ":" || $0 == "\\" || CharacterSet.controlCharacters.contains($0) || CharacterSet.newlines.contains($0) }
            if bad { throw StoreError("Ungültiges Zeichen im Pfad: „\(c)“.") }
        }
        return parts
    }

    /// Geht den Pfad Teil für Teil ab; Verknüpfungen (Symlinks) werden abgelehnt.
    private func locate(_ parts: [String], create: Bool) throws -> URL {
        try ensureDir(root, create: create)
        var u = root
        for c in parts.dropLast() {
            u.appendPathComponent(c, isDirectory: true)
            try ensureDir(u, create: create)
        }
        u.appendPathComponent(parts.last!, isDirectory: false)
        if let t = type(u), t != .typeRegular { throw StoreError("„\(parts.last!)“ ist keine normale Datei.") }
        return u
    }

    private func type(_ u: URL) -> FileAttributeType? {
        (try? fm.attributesOfItem(atPath: u.path))?[.type] as? FileAttributeType   // folgt Symlinks nicht
    }

    private func ensureDir(_ u: URL, create: Bool) throws {
        if let t = type(u) {
            guard t == .typeDirectory else { throw StoreError("„\(u.lastPathComponent)“ ist kein normaler Ordner.") }
            return
        }
        guard create else { return }
        guard mkdir(u.path, 0o755) == 0 || errno == EEXIST else { throw posix("Ordner „\(u.lastPathComponent)“ lässt sich nicht anlegen") }
    }

    private func posix(_ what: String) -> StoreError { StoreError("\(what): \(String(cString: strerror(errno)))") }

    // MARK: Sperre (auch zwischen zwei gestarteten Apps)

    private func locked<T>(_ work: () throws -> T) throws -> T {
        try ensureDir(root, create: true)
        let app = root.appendingPathComponent(Store.appDir, isDirectory: true), sys = app.appendingPathComponent("System", isDirectory: true)
        try ensureDir(app, create: true)
        try ensureDir(sys, create: true)
        let fd = open(sys.appendingPathComponent(".sperre").path, O_CREAT | O_RDWR | O_NOFOLLOW | O_CLOEXEC, 0o644)
        guard fd >= 0 else { throw posix("Sperre nicht möglich") }
        defer { close(fd) }   // gibt die Sperre frei, auch wenn die App abstürzt
        guard flock(fd, LOCK_EX) == 0 else { throw posix("Sperre nicht möglich") }
        return try work()
    }

    // MARK: Lesen

    /// nil = Datei gibt es nicht.
    func read(_ path: String) throws -> (text: String, sha: String)? {
        let u = try locate(try Store.parts(path, lesen: true), create: false)
        guard let d = try load(u) else { return nil }
        guard let text = String(data: d, encoding: .utf8) else { throw StoreError("Datei ist kein lesbarer Text.") }
        return (text, Store.sha(d))
    }

    private func load(_ u: URL) throws -> Data? {
        guard let t = type(u) else { return nil }
        guard t == .typeRegular else { throw StoreError("„\(u.lastPathComponent)“ ist keine normale Datei.") }
        let d = try Data(contentsOf: u)
        guard d.count <= Store.maxBytes else { throw StoreError("Datei ist zu groß.") }
        return d
    }

    // MARK: Schreiben

    /// base: Prüfsumme der gelesenen Fassung, "" = die Datei darf es noch nicht geben.
    func write(_ path: String, text: String, base: String) throws -> WriteResult {
        let parts = try Store.parts(path)
        let data = Data(text.utf8)
        guard data.count <= Store.maxBytes else { throw StoreError("Text ist zu groß.") }
        guard (try? JSONSerialization.jsonObject(with: data)) is [String: Any] else { throw StoreError("Inhalt ist kein gültiges JSON.") }
        return try locked { try put(parts, data, base) }
    }

    /// Arthurs Ergebnis ablegen. Nur die App selbst ruft das auf, nie die Seite; es ersetzt ein früheres Ergebnis zum selben Auftrag.
    func writeArthurResult(_ name: String, data: Data) throws -> WriteResult {
        let parts = try Store.names("\(Store.arthurDir)/Ergebnisse/\(name)")
        guard parts.count == 3, name.lowercased().hasSuffix(".json"), (try? JSONSerialization.jsonObject(with: data)) is [String: Any] else { throw StoreError("Arthurs Ergebnis ist ungültig.") }
        return try locked { try put(parts, data, try load(try locate(parts, create: false)).map(Store.sha) ?? "") }
    }

    private func put(_ parts: [String], _ data: Data, _ base: String) throws -> WriteResult {
        let target = try locate(parts, create: true)
        let current = try load(target)
        let have = current.map(Store.sha) ?? ""
        let sha = Store.sha(data)
        if have == sha { return .unchanged(sha: sha) }
        if have != base { return .conflict(sha: have) }
        if let current {
            try keepVersion(parts, current)
            checkpoint("nach Version")
        }
        try atomicWrite(data, to: target)
        return .written(sha: sha)
    }

    /// Zwischendatei im selben Ordner, auf die Platte zwingen, nachlesen, dann in einem Zug umbenennen.
    private func atomicWrite(_ data: Data, to target: URL) throws {
        let dir = target.deletingLastPathComponent()
        let tmp = dir.appendingPathComponent(".sqz-\(UUID().uuidString).tmp")
        let fd = open(tmp.path, O_CREAT | O_EXCL | O_WRONLY | O_NOFOLLOW | O_CLOEXEC, 0o644)
        guard fd >= 0 else { throw posix("Zwischendatei nicht möglich") }
        var done = false
        defer { if !done { unlink(tmp.path) } }   // nur die eigene, unfertige Zwischendatei
        do {
            defer { close(fd) }
            let half = data.count / 2
            try writeAll(fd, data.prefix(half))
            checkpoint("halb geschrieben")
            try writeAll(fd, data.dropFirst(half))
            if fcntl(fd, F_FULLFSYNC) != 0, fsync(fd) != 0 { throw posix("Sichern auf die Platte fehlgeschlagen") }
        }
        guard (try? Data(contentsOf: tmp)) == data else { throw StoreError("Nachlesen ergab einen anderen Inhalt.") }
        checkpoint("vor Umbenennen")
        guard rename(tmp.path, target.path) == 0 else { throw posix("Umbenennen fehlgeschlagen") }
        done = true
        let dfd = open(dir.path, O_RDONLY | O_CLOEXEC)
        if dfd >= 0 { fsync(dfd); close(dfd) }
        checkpoint("nach Umbenennen")
    }

    private func writeAll(_ fd: Int32, _ d: Data) throws {
        try d.withUnsafeBytes { raw in
            var off = 0
            while off < raw.count {
                let n = Darwin.write(fd, raw.baseAddress! + off, raw.count - off)
                if n < 0 { if errno == EINTR { continue }; throw posix("Schreiben fehlgeschlagen") }
                off += n
            }
        }
    }

    // MARK: Versionen

    private func versionParts(_ parts: [String]) -> [String] { Store.versionsDir.components(separatedBy: "/") + parts }

    private static let stamp: DateFormatter = {
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX"); f.timeZone = TimeZone(identifier: "UTC")
        f.dateFormat = "yyyy-MM-dd'T'HH-mm-ss-SSS"
        return f
    }()

    private func keepVersion(_ parts: [String], _ data: Data) throws {
        // _App/Versionen/<Ordner>/<Datei.json>/<Zeit>-<Prüfsumme>.json
        let name = "\(Store.stamp.string(from: Date()))-\(Store.sha(data).prefix(8)).json"
        let u = try locate(versionParts(parts) + [name], create: true)
        if type(u) != nil { return }   // gleiche Millisekunde, gleicher Inhalt
        try atomicWrite(data, to: u)
    }

    /// Frühere Fassungen, neueste zuerst.
    func versions(_ path: String) throws -> [(id: String, size: Int)] {
        let parts = try Store.parts(path, lesen: true)
        let dir = try locate(versionParts(parts) + ["x.json"], create: false).deletingLastPathComponent()
        guard type(dir) == .typeDirectory else { return [] }
        return try fm.contentsOfDirectory(atPath: dir.path).filter(Store.isVersion).sorted(by: >).map { n in
            let size = (try? fm.attributesOfItem(atPath: dir.appendingPathComponent(n).path))?[.size] as? Int
            return (n, size ?? 0)
        }
    }

    static func isVersion(_ n: String) -> Bool {
        n.range(of: #"^\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d-\d{3}-[0-9a-f]{8}\.json$"#, options: .regularExpression) != nil
    }

    func readVersion(_ path: String, _ id: String) throws -> String {
        guard Store.isVersion(id) else { throw StoreError("Unbekannte Fassung.") }
        let u = try locate(versionParts(try Store.parts(path)) + [id], create: false)
        guard let d = try load(u), let s = String(data: d, encoding: .utf8) else { throw StoreError("Diese Fassung gibt es nicht.") }
        // Name enthält den Anfang der Prüfsumme: erkennt eine beschädigte Fassung.
        guard id.hasSuffix("-\(Store.sha(d).prefix(8)).json") else { throw StoreError("Diese Fassung ist beschädigt.") }
        return s
    }

    /// Holt eine frühere Fassung zurück. Die jetzige wird dabei selbst zur Fassung, es geht nichts verloren.
    func restore(_ path: String, _ id: String, base: String) throws -> WriteResult {
        try write(path, text: try readVersion(path, id), base: base)
    }

    // MARK: Papierkorb

    static let trashDir = "_App/Papierkorb"
    /// Nur Fragen, Decks, Clips (je SQUIZZZzZ) und Medien dürfen in den Papierkorb.
    static func trashable(_ path: String) throws -> [String] {
        let p = try names(path), json = p.last!.lowercased().hasSuffix(".json")
        // Abende (_App/Abende/<Name>.json) dürfen seit 13.12.2026 auch hinein: „Abend löschen“ unter Abend vorbereiten
        if p.count == 3, p[0] == appDir, p[1] == "Abende", json { return p }
        guard !p[0].hasPrefix("_"), (p.count == 4 && p[1] == appDir && ["Fragen", "Decks", "Filme"].contains(p[2]) && json) || (p.count == 3 && p[1] == "Medien" && !json) else { throw StoreError("Das darf nicht in den Papierkorb: \(path)") }
        return p
    }
    /// Verschiebt Dateien nach „_App/Papierkorb/<Zeit> <Name>/…“. Es wird nichts gelöscht; fehlende Dateien werden übergangen.
    func trash(_ name: String, _ paths: [String]) throws -> String {
        let n = try Store.names(name + "/x")
        guard n.count == 2, (1...5000).contains(paths.count) else { throw StoreError("Ungültiger Name oder nichts zu verschieben.") }
        let all = try paths.map(Store.trashable)
        return try locked {
            let folder = "\(Store.stamp.string(from: Date())) \(n[0])"
            for p in all {
                let from = try locate(p, create: false)
                guard type(from) != nil else { continue }
                let to = try locate(Store.trashDir.components(separatedBy: "/") + [folder] + p, create: true)
                guard renamex_np(from.path, to.path, UInt32(RENAME_EXCL)) == 0 else { throw posix("Verschieben fehlgeschlagen") }
                checkpoint("verschoben")
            }
            return folder
        }
    }
    /// Holt alles aus einem Papierkorb-Ordner zurück. Ist ein Platz schon belegt, passiert nichts.
    func untrash(_ folder: String) throws -> [String] {
        let n = try Store.names(folder + "/x")
        guard n.count == 2 else { throw StoreError("Ungültiger Ordner.") }
        return try locked {
            let base = root.appendingPathComponent(Store.trashDir).appendingPathComponent(n[0], isDirectory: true)
            for part in [root.appendingPathComponent(Store.appDir), root.appendingPathComponent(Store.trashDir), base] { guard type(part) == .typeDirectory else { throw StoreError("Diesen Papierkorb-Ordner gibt es nicht.") } }
            let files = (fm.enumerator(atPath: base.path)?.compactMap { $0 as? String } ?? []).filter { type(base.appendingPathComponent($0)) == .typeRegular && !$0.hasSuffix(".DS_Store") }
            // Decks zuletzt: erst wenn ihre Fragen wieder da sind
            let all = try files.map { ($0, try Store.trashable($0)) }.sorted { a, b in (a.1.count > 2 && a.1[2] == "Decks" ? 1 : 0) < (b.1.count > 2 && b.1[2] == "Decks" ? 1 : 0) }
            for (_, p) in all where type(try locate(p, create: false)) != nil { throw StoreError("„\(p.last!)“ gibt es schon wieder. Es wurde nichts zurückgeholt.") }
            for (rel, p) in all {
                let to = try locate(p, create: true)
                guard renamex_np(base.appendingPathComponent(rel).path, to.path, UInt32(RENAME_EXCL)) == 0 else { throw posix("Zurückholen fehlgeschlagen") }
            }
            return all.map { $0.0.precomposedStringWithCanonicalMapping }
        }
    }

    // MARK: Filme, Töne, Bilder

    /// Prüfsumme einer Datei, in Stücken gelesen.
    static func fileSha(_ u: URL) throws -> String {
        let fh = try FileHandle(forReadingFrom: u)
        defer { try? fh.close() }
        var h = SHA256()
        while true {
            let more: Bool = try autoreleasepool {
                guard let d = try fh.read(upToCount: 4_000_000), !d.isEmpty else { return false }
                h.update(data: d); return true
            }
            if !more { break }
        }
        return h.finalize().map { String(format: "%02x", $0) }.joined()
    }

    /// Übernimmt eine Datei als Kopie; das Original wird nur gelesen. Auf demselben Laufwerk braucht die Kopie zunächst
    /// keinen zusätzlichen Platz (APFS). Original und Kopie werden verglichen. base wie bei write.
    func adopt(_ source: URL, to path: String, base: String) throws -> WriteResult {
        let parts = try Store.mediaParts(path)
        guard source.pathExtension.lowercased() == (parts.last! as NSString).pathExtension.lowercased() else { throw StoreError("Die Dateiart darf sich beim Übernehmen nicht ändern.") }
        guard type(source) == .typeRegular else { throw StoreError("Original nicht gefunden.") }
        return try locked {
            let sha = try Store.fileSha(source)
            return try place(parts, sha, base) { tmp in
                guard copyfile(source.path, tmp.path, nil, copyfile_flags_t(COPYFILE_CLONE)) == 0 else { throw self.posix("Kopieren fehlgeschlagen") }
            }
        }
    }

    /// Legt ein Bild ab, das bisher in der alten Rundendatei steckte.
    func putImage(_ data: Data, to path: String, base: String) throws -> WriteResult {
        let parts = try Store.mediaParts(path)
        guard MediaFile.types[(parts.last! as NSString).pathExtension.lowercased()]!.hasPrefix("image/") else { throw StoreError("Das ist kein Bild.") }
        guard !data.isEmpty, data.count <= 30_000_000 else { throw StoreError("Bild ist leer oder zu groß.") }
        return try locked {
            try place(parts, Store.sha(data), base) { tmp in
                guard FileManager.default.createFile(atPath: tmp.path, contents: data) else { throw StoreError("Bild lässt sich nicht speichern.") }
            }
        }
    }

    private func place(_ parts: [String], _ sha: String, _ base: String, _ make: (URL) throws -> Void) throws -> WriteResult {
        let target = try locate(parts, create: true)
        let have = type(target) == nil ? "" : try Store.fileSha(target)
        if have == sha { return .unchanged(sha: sha) }
        if have != base { return .conflict(sha: have) }
        let tmp = target.deletingLastPathComponent().appendingPathComponent(".sqz-\(UUID().uuidString).tmp")
        var done = false
        defer { if !done { unlink(tmp.path) } }
        try make(tmp)
        checkpoint("Kopie fertig")
        let fd = open(tmp.path, O_RDONLY | O_NOFOLLOW | O_CLOEXEC)
        guard fd >= 0 else { throw posix("Kopie nicht lesbar") }
        let synced = fcntl(fd, F_FULLFSYNC) == 0 || fsync(fd) == 0
        close(fd)
        guard synced else { throw posix("Sichern auf die Platte fehlgeschlagen") }
        guard try Store.fileSha(tmp) == sha else { throw StoreError("Kopie und Original stimmen nicht überein.") }
        if !have.isEmpty {
            // Bisherige Datei zusätzlich unter „_App/Versionen“ einhängen; danach tritt die neue in einem Zug an ihre Stelle.
            let ext = (parts.last! as NSString).pathExtension
            let keep = try locate(versionParts(parts) + ["\(Store.stamp.string(from: Date()))-\(have.prefix(8)).\(ext)"], create: true)
            guard link(target.path, keep.path) == 0 || errno == EEXIST else { throw posix("Bisherige Datei lässt sich nicht sichern") }
            checkpoint("Film gesichert")
        }
        guard rename(tmp.path, target.path) == 0 else { throw posix("Umbenennen fehlgeschlagen") }
        done = true
        return .written(sha: sha)
    }

    /// SQUIZZZzZ umbenennen (Martin, 14.12.2026): Spielordner „von“ → „nach“ in einem Zug, nie über einen vorhandenen.
    /// Die früheren Fassungen unter „_App/Versionen/<von>“ ziehen mit um. Die Dateien darin passt die Seite danach an.
    func renameGame(_ von: String, _ nach: String) throws {
        let a = try Store.names(von + "/x"), b = try Store.names(nach + "/x")
        guard a.count == 2, b.count == 2, !a[0].hasPrefix("_"), !b[0].hasPrefix("_") else { throw StoreError("Nur Spielordner lassen sich umbenennen.") }
        try locked {
            let alt = root.appendingPathComponent(a[0], isDirectory: true), neu = root.appendingPathComponent(b[0], isDirectory: true)
            guard type(alt) == .typeDirectory else { throw StoreError("Den Ordner „\(a[0])“ gibt es nicht.") }
            // Nur Groß-/Kleinschreibung anders: über einen Zwischennamen, sonst hält das Dateisystem es für denselben Ordner
            if a[0].lowercased() == b[0].lowercased() {
                let zw = root.appendingPathComponent(".umbenennen-\(UUID().uuidString)", isDirectory: true)
                guard renamex_np(alt.path, zw.path, UInt32(RENAME_EXCL)) == 0 else { throw posix("Umbenennen fehlgeschlagen") }
                guard renamex_np(zw.path, neu.path, UInt32(RENAME_EXCL)) == 0 else { _ = renamex_np(zw.path, alt.path, UInt32(RENAME_EXCL)); throw posix("Umbenennen fehlgeschlagen") }
            } else {
                guard type(neu) == nil else { throw StoreError("Einen Ordner „\(b[0])“ gibt es schon.") }
                guard renamex_np(alt.path, neu.path, UInt32(RENAME_EXCL)) == 0 else { throw posix("Umbenennen fehlgeschlagen") }
            }
            let vAlt = root.appendingPathComponent(Store.versionsDir, isDirectory: true).appendingPathComponent(a[0], isDirectory: true)
            let vNeu = root.appendingPathComponent(Store.versionsDir, isDirectory: true).appendingPathComponent(b[0], isDirectory: true)
            if type(vAlt) == .typeDirectory, type(vNeu) == nil { _ = renamex_np(vAlt.path, vNeu.path, UInt32(RENAME_EXCL)) }
        }
    }

    /// Sicherung einer Spiel-Note vor dem Überschreiben: „_App/Versionen/_Notes/<Note>/<Zeit>-<Prüfsumme>.md“.
    func keepNote(_ name: String, _ data: Data) throws {
        let parts = try Store.names("_App/Versionen/_Notes/\(name)/\(Store.stamp.string(from: Date()))-\(Store.sha(data).prefix(8)).md")
        try locked {
            let u = try locate(parts, create: true)
            if type(u) == nil { try atomicWrite(data, to: u) }
        }
    }

    /// Finder-Etikett eines Spielordners: „orange“ = in Arbeit, „gruen“ = geprüft, "" = keins.
    func label(_ folder: String, _ color: String) throws {
        let parts = try Store.names(folder + "/x")
        guard parts.count == 2, !parts[0].hasPrefix("_") else { throw StoreError("Nur Spielordner bekommen ein Etikett.") }
        guard let n = ["": 0, "gruen": 2, "orange": 7][color] else { throw StoreError("Unbekannte Farbe.") }
        var u = root.appendingPathComponent(parts[0], isDirectory: true)
        guard type(root) == .typeDirectory, type(u) == .typeDirectory else { throw StoreError("Spielordner nicht gefunden.") }
        var v = URLResourceValues(); v.labelNumber = n
        try u.setResourceValues(v)
    }
}
