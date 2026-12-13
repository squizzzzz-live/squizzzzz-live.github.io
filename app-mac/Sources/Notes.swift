// Spiel-Notes im Vault schreiben (Martin, 14.12.2026): Der Fragenmanager legt Notes für neue SQUIZZZzZe an,
// hakt geprüfte Decks und SQUIZZZzZe ab und benennt Notes beim Umbenennen mit um.
// Erlaubt sind nur die Spiel-Notes „SQ-0xx-….md“ direkt im Vault (dazu gehört das Verzeichnis SQ-000), sonst nichts.
// Wer schreibt, nennt die Prüfsumme der gelesenen Fassung; passt sie nicht mehr (Martin hat inzwischen in Obsidian
// geändert), wird abgelehnt. Vor jedem Überschreiben landet die alte Fassung unter „_App/Versionen/_Notes“.

import Foundation

/// Spiel-Note im Vault: „SQ-0xx-….md“ (auch das Verzeichnis SQ-000).
func isSteckbrief(_ name: String) -> Bool { name.range(of: #"^SQ-0\d\d-[^/]*\.md$"#, options: .regularExpression) != nil }

enum Notes {
    static func pruefeName(_ n: String) throws {
        guard isSteckbrief(n), !n.hasPrefix("."), !n.contains(".."), n.utf8.count <= 200,
              !n.unicodeScalars.contains(where: { $0 == ":" || $0 == "\\" || CharacterSet.controlCharacters.contains($0) || CharacterSet.newlines.contains($0) })
        else { throw StoreError("Nur Spiel-Notes (SQ-0xx-….md) darf die App schreiben.") }
    }

    /// base: Prüfsumme der gelesenen Fassung, "" = die Note darf es noch nicht geben. Liefert die neue Prüfsumme.
    static func write(vault: URL, store: Store, name: String, text: String, base: String) throws -> String {
        try pruefeName(name)
        let n = name.precomposedStringWithCanonicalMapping, ziel = vault.appendingPathComponent(n, isDirectory: false), fm = FileManager.default
        let alt = try? Data(contentsOf: ziel)
        if let alt {
            guard (try? fm.destinationOfSymbolicLink(atPath: ziel.path)) == nil else { throw StoreError("Die Note ist eine Verknüpfung.") }
            guard Store.sha(alt) == base else { throw StoreError("Die Note „\(n)“ wurde inzwischen geändert. Bitte neu einlesen.") }
        } else if !base.isEmpty { throw StoreError("Die Note „\(n)“ gibt es nicht mehr.") }
        let data = Data(text.utf8)
        if let alt { if alt == data { return base }; try store.keepNote(n, alt) }
        let tmp = vault.appendingPathComponent(".\(n).\(UUID().uuidString).tmp")
        try data.write(to: tmp, options: .atomic)
        if alt == nil {
            guard renamex_np(tmp.path, ziel.path, UInt32(RENAME_EXCL)) == 0 else { try? fm.removeItem(at: tmp); throw StoreError("Die Note „\(n)“ gibt es schon.") }
        } else {
            guard Darwin.rename(tmp.path, ziel.path) == 0 else { try? fm.removeItem(at: tmp); throw StoreError("Note nicht geschrieben: \(String(cString: strerror(errno)))") }
        }
        return Store.sha(data)
    }

    /// Note umbenennen, nie über eine vorhandene.
    static func rename(vault: URL, von: String, nach: String) throws {
        try pruefeName(von); try pruefeName(nach)
        let a = vault.appendingPathComponent(von.precomposedStringWithCanonicalMapping), b = vault.appendingPathComponent(nach.precomposedStringWithCanonicalMapping)
        guard FileManager.default.fileExists(atPath: a.path) else { throw StoreError("Die Note „\(von)“ gibt es nicht.") }
        guard renamex_np(a.path, b.path, UInt32(RENAME_EXCL)) == 0 else { throw StoreError("Note nicht umbenannt: \(String(cString: strerror(errno)))") }
    }
}
