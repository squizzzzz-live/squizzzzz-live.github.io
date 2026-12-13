// Welche Mediendateien das Pult lesen darf, und HTTP-Bereiche. Nur Foundation, damit es sich ohne Fenster testen lässt.

import Foundation

enum MediaFile {
    static let types: [String: String] = [
        "mp4": "video/mp4", "m4v": "video/x-m4v", "mov": "video/quicktime",
        "mp3": "audio/mpeg", "m4a": "audio/mp4", "aac": "audio/aac", "wav": "audio/wav", "aif": "audio/aiff", "aiff": "audio/aiff",
        "jpg": "image/jpeg", "jpeg": "image/jpeg", "png": "image/png", "gif": "image/gif", "webp": "image/webp", "heic": "image/heic", "heif": "image/heif", "avif": "image/avif", "tif": "image/tiff", "tiff": "image/tiff", "bmp": "image/bmp",
    ]

    /// Pfad → Datei innerhalb von root; Verknüpfungen nach draußen, Ordner und andere Dateiarten werden abgelehnt.
    static func resolve(_ relative: String, root: URL) -> URL? {
        guard !relative.isEmpty, !relative.hasPrefix("/"), !relative.contains("\0"),
              types[(relative as NSString).pathExtension.lowercased()] != nil else { return nil }
        let base = root.standardizedFileURL.resolvingSymlinksInPath().path
        let u = root.appendingPathComponent(relative).standardizedFileURL.resolvingSymlinksInPath()
        guard u.path.hasPrefix(base + "/"), types[u.pathExtension.lowercased()] != nil,
              (try? FileManager.default.attributesOfItem(atPath: u.path))?[.type] as? FileAttributeType == .typeRegular else { return nil }
        return u
    }

    /// „bytes=a-b“ → Bereich; nil = kein (gültiger) Bereich verlangt, leer = außerhalb der Datei.
    static func range(_ header: String?, size: Int) -> Range<Int>? {
        guard let h = header?.trimmingCharacters(in: .whitespaces), h.hasPrefix("bytes="), !h.contains(",") else { return nil }
        let p = h.dropFirst(6).split(separator: "-", maxSplits: 1, omittingEmptySubsequences: false)
        guard p.count == 2 else { return nil }
        if p[0].isEmpty {
            guard let n = Int(p[1]), n > 0 else { return nil }
            return max(0, size - n)..<size
        }
        guard let a = Int(p[0]), a >= 0 else { return nil }
        if a >= size { return size..<size }
        if p[1].isEmpty { return a..<size }
        guard let b = Int(p[1]), b >= a else { return nil }
        return a..<min(size, b + 1)
    }
}
