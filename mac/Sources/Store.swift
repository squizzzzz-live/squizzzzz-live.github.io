// Schreiben im Spieleordner „00 Spiele“ (Fragenmanager, Schritt F1).
// Grundsätze:
//   - geschrieben werden nur .json-Dateien innerhalb von „00 Spiele“, nie daneben, nie über Verknüpfungen
//   - gelöscht wird nichts; die vorherige Fassung wandert vor jedem Überschreiben nach „_Versionen“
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
    static let versionsDir = "_Versionen"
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

    static func sha(_ d: Data) -> String { SHA256.hash(data: d).map { String(format: "%02x", $0) }.joined() }

    // MARK: Pfade

    /// Prüft einen Pfad relativ zu „00 Spiele“ und liefert seine Teile.
    static func parts(_ path: String) throws -> [String] {
        let p = path.precomposedStringWithCanonicalMapping
        let parts = p.components(separatedBy: "/")
        guard (2...5).contains(parts.count) else { throw StoreError("Pfad braucht einen Ordner und einen Dateinamen.") }
        for c in parts {
            guard !c.isEmpty, !c.hasPrefix("."), c.utf8.count <= 200, c == c.trimmingCharacters(in: .whitespaces) else { throw StoreError("Ungültiger Name im Pfad: „\(c)“.") }
            let bad = c.unicodeScalars.contains { $0 == ":" || $0 == "\\" || CharacterSet.controlCharacters.contains($0) || CharacterSet.newlines.contains($0) }
            if bad { throw StoreError("Ungültiges Zeichen im Pfad: „\(c)“.") }
        }
        guard parts.last!.lowercased().hasSuffix(".json") else { throw StoreError("Geschrieben werden nur .json-Dateien.") }
        // Das Dateisystem des Macs unterscheidet Groß und klein nicht, deshalb hier auch nicht.
        guard parts[0].compare(versionsDir, options: [.caseInsensitive, .diacriticInsensitive, .widthInsensitive]) != .orderedSame else { throw StoreError("„\(versionsDir)“ ist nur lesbar.") }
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
        let sys = root.appendingPathComponent("_System", isDirectory: true)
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
        let u = try locate(try Store.parts(path), create: false)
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

    private func versionParts(_ parts: [String]) -> [String] { [Store.versionsDir] + parts }

    private static let stamp: DateFormatter = {
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX"); f.timeZone = TimeZone(identifier: "UTC")
        f.dateFormat = "yyyy-MM-dd'T'HH-mm-ss-SSS"
        return f
    }()

    private func keepVersion(_ parts: [String], _ data: Data) throws {
        // _Versionen/<Ordner>/<Datei.json>/<Zeit>-<Prüfsumme>.json
        let name = "\(Store.stamp.string(from: Date()))-\(Store.sha(data).prefix(8)).json"
        let u = try locate(versionParts(parts) + [name], create: true)
        if type(u) != nil { return }   // gleiche Millisekunde, gleicher Inhalt
        try atomicWrite(data, to: u)
    }

    /// Frühere Fassungen, neueste zuerst.
    func versions(_ path: String) throws -> [(id: String, size: Int)] {
        let parts = try Store.parts(path)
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
}
