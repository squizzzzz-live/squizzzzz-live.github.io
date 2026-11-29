// Filme, Töne und Bilder aus ~/Desktop/SQUIZZZzZ im Pult zeigen (nur lesen).
// Adresse: sqz-media://datei/<Pfad relativ zu SQUIZZZzZ>. Antwortet nur der Hauptseite der App, nie einer fremden Seite.
// Gelesen wird in Stücken (HTTP-Bereiche), damit auch große Filme sofort starten und man darin springen kann.

import Foundation
import WebKit

final class MediaHandler: NSObject, WKURLSchemeHandler {
    static let scheme = "sqz-media"
    let root: URL, host: String
    private var active = Set<ObjectIdentifier>()      // nur im Hauptthread
    private let queue = DispatchQueue(label: "pult.media", qos: .userInitiated, attributes: .concurrent)

    init(root: URL, host: String) { self.root = root; self.host = host }

    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        let req = task.request, id = ObjectIdentifier(task)
        guard let url = req.url, let main = req.mainDocumentURL, main.scheme == "https", main.host == host,
              webView.url?.host == host, webView.url?.path.hasPrefix("/app") == true, url.host == "datei",
              let file = MediaFile.resolve(String(url.path.dropFirst()), root: root) else {
            task.didFailWithError(URLError(.noPermissionsToReadFile)); return
        }
        active.insert(id)
        queue.async { [weak self] in self?.serve(task, id, url, file, req.value(forHTTPHeaderField: "Range")) }
    }

    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) { active.remove(ObjectIdentifier(task)) }

    /// Führt aus, wenn die Seite die Datei noch haben will. Nach „stop“ darf die Aufgabe nicht mehr angefasst werden.
    private func onMain(_ id: ObjectIdentifier, _ work: () -> Void) -> Bool {
        DispatchQueue.main.sync { guard active.contains(id) else { return false }; work(); return true }
    }

    private func serve(_ task: WKURLSchemeTask, _ id: ObjectIdentifier, _ url: URL, _ file: URL, _ header: String?) {
        do {
            let fh = try FileHandle(forReadingFrom: file)
            defer { try? fh.close() }
            let size = Int(try fh.seekToEnd())
            let r = MediaFile.range(header, size: size), part = r ?? 0..<size
            var h = ["Content-Type": MediaFile.types[file.pathExtension.lowercased()]!, "Accept-Ranges": "bytes", "Content-Length": String(part.count), "Cache-Control": "no-store"]
            if r != nil { h["Content-Range"] = part.isEmpty ? "bytes */\(size)" : "bytes \(part.lowerBound)-\(part.upperBound - 1)/\(size)" }
            let status = r == nil ? 200 : part.isEmpty ? 416 : 206
            guard onMain(id, { task.didReceive(HTTPURLResponse(url: url, statusCode: status, httpVersion: "HTTP/1.1", headerFields: h)!) }) else { return }
            try fh.seek(toOffset: UInt64(part.lowerBound))
            var left = part.count
            while left > 0 {
                let d = try fh.read(upToCount: min(left, 512 * 1024)) ?? Data()
                if d.isEmpty { throw URLError(.cannotDecodeRawData) }
                left -= d.count
                guard onMain(id, { task.didReceive(d) }) else { return }
            }
            _ = onMain(id) { active.remove(id); task.didFinish() }
        } catch {
            _ = onMain(id) { active.remove(id); task.didFailWithError(error) }
        }
    }
}
