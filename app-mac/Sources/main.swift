// SQUIZZZzZ – Mac-App der neuen Plattform (https://squizzzzz-live.github.io/app/).
// Ein Fenster um die Seite. Die Seite aktualisiert sich selbst; diese App hier nur, wenn sich am Mac-Teil etwas ändert.
// Sie gibt der Seite, was ein Browser nicht kann:
//   1. Dateien aus ~/Desktop/SQUIZZZzZ lesen und Filme, Töne, Bilder daraus zeigen (nur lesen)
//   2. die Spiel-Steckbriefe SQ-0xx-….md aus dem Obsidian-Vault lesen (nur lesen, kein Pfad von außen)
//   3. in ~/Desktop/SQUIZZZzZ/00 SQUIZZZzZe schreiben, mit früheren Fassungen (Store.swift)
// Die Brücke antwortet nur der Hauptseite von squizzzzz-live.github.io unter /app/ über https.

import Cocoa
import WebKit
import UniformTypeIdentifiers

let ALLOWED_HOST = "squizzzzz-live.github.io"
let START = URL(string: "https://squizzzzz-live.github.io/app/")!
// Bereiche der Seite, wie im Menü der Seite selbst
let PAGES = [("Fragenmanager", "fragen"), ("Abend vorbereiten", "abend"), ("Spieler", "spieler"), ("Show", "show"), ("Technik", "technik")]
let ROOT = FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent("Desktop/SQUIZZZzZ", isDirectory: true)
// Obsidian-Vault in iCloud. Gelesen werden daraus nur die Steckbriefe SQ-0xx-….md direkt in diesem Ordner.
let VAULT = FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent("Library/Mobile Documents/iCloud~md~obsidian/Documents/SQUIZZZzZ Operating System", isDirectory: true)
let MAX_NOTE = 1_000_000
let APP_VERSION = (Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String) ?? "dev"
// Ordner, in den die App schreibt. Hieß bis Version 1.0.1 „00 Spiele“ und wird beim ersten Start umbenannt.
let GAMES_NAME = "00 SQUIZZZzZe"
let GAMES = ROOT.appendingPathComponent(GAMES_NAME, isDirectory: true)
let MAX_READ = 80_000_000

// MARK: - Brücke Seite ⇄ Mac

final class Bridge: NSObject, WKScriptMessageHandlerWithReply {
    let store = Store(root: GAMES)
    let storeQueue = DispatchQueue(label: "pult.store", qos: .userInitiated)
    lazy var arthur = Arthur(vault: VAULT, store: store, storeQueue: storeQueue)
    let leinwand = Leinwand()

    /// Führt einen Befehl im Spieleordner aus, immer einen nach dem anderen.
    func onStore(_ replyHandler: @escaping (Any?, String?) -> Void, _ work: @escaping (Store) throws -> Any?) {
        storeQueue.async {
            do {
                // Der Ordner wird nur in einem vorhandenen, echten Ordner SQUIZZZzZ angelegt.
                var isDir: ObjCBool = false
                guard FileManager.default.fileExists(atPath: ROOT.path, isDirectory: &isDir), isDir.boolValue else { throw StoreError("Ordner SQUIZZZzZ nicht gefunden.") }
                let out = try work(self.store)
                DispatchQueue.main.async { replyHandler(out ?? NSNull(), nil) }
            } catch {
                DispatchQueue.main.async { replyHandler(nil, error.localizedDescription) }
            }
        }
    }

    static func reply(_ r: Store.WriteResult) -> [String: Any] {
        switch r {
        case .written(let sha): return ["status": "geschrieben", "sha": sha]
        case .unchanged(let sha): return ["status": "unverändert", "sha": sha]
        case .conflict(let sha): return ["status": "konflikt", "sha": sha]
        }
    }

    func resolve(_ relative: String) -> URL? {
        let root = ROOT.standardizedFileURL.resolvingSymlinksInPath().path
        let u = ROOT.appendingPathComponent(relative).standardizedFileURL.resolvingSymlinksInPath()
        return (u.path == root || u.path.hasPrefix(root + "/")) ? u : nil
    }

    func userContentController(_ ucc: WKUserContentController, didReceive message: WKScriptMessage,
                               replyHandler: @escaping (Any?, String?) -> Void) {
        let origin = message.frameInfo.securityOrigin
        guard message.frameInfo.isMainFrame, origin.protocol == "https", origin.host == ALLOWED_HOST,
              message.frameInfo.request.url?.path.hasPrefix(START.path) == true || message.webView?.url?.path.hasPrefix("/app") == true else {
            replyHandler(nil, "Diese Seite darf die Mac-Brücke nicht benutzen.")
            return
        }
        guard let body = message.body as? [String: Any], let cmd = body["cmd"] as? String else {
            replyHandler(nil, "Ungültige Anfrage.")
            return
        }
        let args = (body["args"] as? [String: Any]) ?? [:]

        switch cmd {
        case "info":
            var isDir: ObjCBool = false
            let found = FileManager.default.fileExists(atPath: ROOT.path, isDirectory: &isDir) && isDir.boolValue
            var vIsDir: ObjCBool = false
            let vaultFound = FileManager.default.fileExists(atPath: VAULT.path, isDirectory: &vIsDir) && vIsDir.boolValue
            replyHandler(["version": APP_VERSION, "games": true, "media": true, "avif": true, "gamesDir": GAMES_NAME, "layout": Store.layout, "trash": true, "arthur": true, "arthurDirekt": true, "notes": true, "umbenennen": true, "clipBild": true, "clipStelle": true, "filmJe": true, "arthurBilder": true, "finder": true, "arthurAuto": Arthur.claudePfad() != nil, "root": ROOT.path, "rootFound": found, "vaultFound": vaultFound, "technik": true], nil)

        case "sqNotes":
            // Keine Argumente: Die Seite kann hier keinen Pfad vorgeben, nur die Steckbriefe abholen.
            DispatchQueue.global(qos: .userInitiated).async {
                do {
                    let fm = FileManager.default
                    let items = try fm.contentsOfDirectory(at: VAULT, includingPropertiesForKeys: [.fileSizeKey, .isRegularFileKey], options: [])
                    var notes: [[String: Any]] = [], pending: [String] = []
                    for f in items {
                        let n = f.lastPathComponent
                        // Von iCloud ausgelagerte Datei („.SQ-001-….md.icloud“): Download anstoßen, beim nächsten Mal ist sie da.
                        if n.hasPrefix("."), n.hasSuffix(".icloud") {
                            let real = String(n.dropFirst().dropLast(".icloud".count))
                            if isSteckbrief(real) { pending.append(real); try? fm.startDownloadingUbiquitousItem(at: f) }
                            continue
                        }
                        guard isSteckbrief(n) else { continue }
                        let v = try? f.resourceValues(forKeys: [.fileSizeKey, .isRegularFileKey])
                        guard v?.isRegularFile == true, (v?.fileSize ?? 0) <= MAX_NOTE else { continue }
                        guard let d = try? Data(contentsOf: f) else { pending.append(n); continue }
                        notes.append(["name": n, "text": String(decoding: d, as: UTF8.self), "sha": Store.sha(d)])
                    }
                    notes.sort { ($0["name"] as! String).localizedStandardCompare($1["name"] as! String) == .orderedAscending }
                    DispatchQueue.main.async { replyHandler(["notes": notes, "pending": pending.sorted()], nil) }
                } catch {
                    DispatchQueue.main.async { replyHandler(nil, "Steckbriefe nicht lesbar: \(error.localizedDescription)") }
                }
            }

        case "list":
            guard let u = resolve((args["path"] as? String) ?? "") else { replyHandler(nil, "Pfad liegt außerhalb von SQUIZZZzZ."); return }
            DispatchQueue.global(qos: .userInitiated).async {
                do {
                    let keys: [URLResourceKey] = [.isDirectoryKey, .fileSizeKey, .contentModificationDateKey]
                    let items = try FileManager.default.contentsOfDirectory(at: u, includingPropertiesForKeys: keys, options: [.skipsHiddenFiles])
                    let out: [[String: Any]] = items.map { f in
                        let v = try? f.resourceValues(forKeys: Set(keys))
                        return ["name": f.lastPathComponent, "dir": v?.isDirectory ?? false, "size": v?.fileSize ?? 0, "mtime": Int((v?.contentModificationDate?.timeIntervalSince1970 ?? 0) * 1000)]
                    }.sorted { ($0["name"] as! String).localizedStandardCompare($1["name"] as! String) == .orderedAscending }
                    DispatchQueue.main.async { replyHandler(out, nil) }
                } catch {
                    DispatchQueue.main.async { replyHandler(nil, "Ordner nicht lesbar: \(error.localizedDescription)") }
                }
            }

        case "read":
            guard let u = resolve((args["path"] as? String) ?? "") else { replyHandler(nil, "Pfad liegt außerhalb von SQUIZZZzZ."); return }
            let asBase64 = (args["base64"] as? Bool) ?? false
            DispatchQueue.global(qos: .userInitiated).async {
                do {
                    let size = (try u.resourceValues(forKeys: [.fileSizeKey]).fileSize) ?? 0
                    if size > MAX_READ { throw NSError(domain: "pult", code: 1, userInfo: [NSLocalizedDescriptionKey: "Datei ist zu groß (\(size / 1_000_000) MB)."]) }
                    let d = try Data(contentsOf: u)
                    let out = asBase64 ? d.base64EncodedString() : String(decoding: d, as: UTF8.self)
                    DispatchQueue.main.async { replyHandler(out, nil) }
                } catch {
                    DispatchQueue.main.async { replyHandler(nil, "Datei nicht lesbar: \(error.localizedDescription)") }
                }
            }

        // Spieleordner: Pfade sind relativ zu diesem Ordner. Regeln und Prüfungen stehen in Store.swift.
        case "gameRead":
            guard let path = args["path"] as? String else { replyHandler(nil, "Pfad fehlt."); return }
            onStore(replyHandler) { s in try s.read(path).map { ["text": $0.text, "sha": $0.sha] } }

        case "gameWrite":
            guard let path = args["path"] as? String, let text = args["text"] as? String, let base = args["base"] as? String else {
                replyHandler(nil, "Pfad, Text oder Prüfsumme fehlt."); return
            }
            onStore(replyHandler) { s in Bridge.reply(try s.write(path, text: text, base: base)) }

        case "gameVersions":
            guard let path = args["path"] as? String else { replyHandler(nil, "Pfad fehlt."); return }
            onStore(replyHandler) { s in try s.versions(path).map { ["id": $0.id, "size": $0.size] as [String: Any] } }

        case "gameVersion":
            guard let path = args["path"] as? String, let id = args["id"] as? String else { replyHandler(nil, "Pfad oder Fassung fehlt."); return }
            onStore(replyHandler) { s in try s.readVersion(path, id) }

        case "gameRestore":
            guard let path = args["path"] as? String, let id = args["id"] as? String, let base = args["base"] as? String else {
                replyHandler(nil, "Pfad, Fassung oder Prüfsumme fehlt."); return
            }
            onStore(replyHandler) { s in Bridge.reply(try s.restore(path, id, base: base)) }

        // Medien: Original nur lesen, Kopie nach „00 SQUIZZZzZe“.
        case "mediaHash":
            guard let path = args["path"] as? String, let u = MediaFile.resolve(path, root: ROOT) else { replyHandler(nil, "Datei nicht gefunden oder nicht erlaubt."); return }
            onStore(replyHandler) { _ in
                ["sha": try Store.fileSha(u), "size": (try u.resourceValues(forKeys: [.fileSizeKey]).fileSize) ?? 0] as [String: Any]
            }

        case "gameAdopt":
            guard let from = args["from"] as? String, let path = args["path"] as? String, let base = args["base"] as? String else { replyHandler(nil, "Pfad oder Prüfsumme fehlt."); return }
            guard let u = MediaFile.resolve(from, root: ROOT) else { replyHandler(nil, "Original nicht gefunden oder nicht erlaubt."); return }
            onStore(replyHandler) { s in Bridge.reply(try s.adopt(u, to: path, base: base)) }

        case "gameImage":
            guard let path = args["path"] as? String, let b64 = args["base64"] as? String, let base = args["base"] as? String, let d = Data(base64Encoded: b64) else { replyHandler(nil, "Bild, Pfad oder Prüfsumme fehlt."); return }
            onStore(replyHandler) { s in Bridge.reply(try s.putImage(d, to: path, base: base)) }

        case "gameFolders":
            guard let folder = args["folder"] as? String else { replyHandler(nil, "Ordner fehlt."); return }
            onStore(replyHandler) { s in try s.makeFolders(folder); return true }

        case "gameTrash":
            guard let name = args["name"] as? String, let paths = args["paths"] as? [String] else { replyHandler(nil, "Name oder Dateien fehlen."); return }
            onStore(replyHandler) { s in try s.trash(name, paths) }

        case "gameUntrash":
            guard let folder = args["folder"] as? String else { replyHandler(nil, "Ordner fehlt."); return }
            onStore(replyHandler) { s in try s.untrash(folder) }

        case "gameRename":
            guard let von = args["von"] as? String, let nach = args["nach"] as? String else { replyHandler(nil, "Name fehlt."); return }
            onStore(replyHandler) { s in try s.renameGame(von, nach); return true }

        // Spiel-Notes im Vault (Notes.swift); die Sicherung liegt im Spieleordner
        case "noteWrite":
            guard let name = args["name"] as? String, let text = args["text"] as? String, let base = args["base"] as? String else { replyHandler(nil, "Note fehlt."); return }
            onStore(replyHandler) { s in ["sha": try Notes.write(vault: VAULT, store: s, name: name, text: text, base: base)] }

        case "noteRename":
            guard let von = args["von"] as? String, let nach = args["nach"] as? String else { replyHandler(nil, "Name fehlt."); return }
            onStore(replyHandler) { _ in try Notes.rename(vault: VAULT, von: von, nach: nach); return true }

        case "gameLabel":
            guard let folder = args["folder"] as? String, let color = args["color"] as? String else { replyHandler(nil, "Ordner oder Farbe fehlt."); return }
            onStore(replyHandler) { s in try s.label(folder, color); return true }

        // Arthur prüft vor: Claude Code im Hintergrund, Ergebnis legt die App ab (Arthur.swift)
        case "arthurStart":
            guard let name = args["datei"] as? String else { replyHandler(nil, "Auftrag fehlt."); return }
            // „bilder“: Pfade unter SQUIZZZzZ (Bilder oder Clips einer Frage); was nicht dort liegt, fällt still weg
            let bilder = ((args["bilder"] as? [String]) ?? []).compactMap { MediaFile.resolve($0, root: ROOT) }
            arthur.start(name, auftrag: args["auftrag"] as? String, bilder: bilder) { f in if let f { replyHandler(nil, f) } else { replyHandler(self.arthur.status(name), nil) } }

        case "arthurStatus":
            guard let name = args["datei"] as? String else { replyHandler(nil, "Auftrag fehlt."); return }
            replyHandler(arthur.status(name), nil)

        // Technik (Technik.swift): Bildschirme, Tonausgänge, Leinwand-Fenster
        case "screens":
            replyHandler(Technik.screens(pult: message.webView?.window?.screen), nil)

        case "audioOutputs":
            replyHandler(Technik.audioOutputs(), nil)

        case "audioSet":
            guard let uid = args["uid"] as? String else { replyHandler(nil, "Lautsprecher fehlt."); return }
            do { replyHandler(["name": try Technik.setOutput(uid: uid)], nil) } catch { replyHandler(nil, error.localizedDescription) }

        case "leinwand":
            if (args["open"] as? Bool) != true { leinwand.close(); replyHandler(["offen": false], nil); return }
            guard let us = args["url"] as? String, let u = URL(string: us), Leinwand.erlaubt(u) else { replyHandler(nil, "Diese Adresse darf die Leinwand nicht öffnen."); return }
            let id = (args["id"] as? NSNumber)?.uint32Value
            guard let scr = Technik.findScreen(id: id, name: args["name"] as? String) else { replyHandler(nil, "Dieser Bildschirm ist gerade nicht angeschlossen."); return }
            let pult = message.webView?.window?.screen
            leinwand.open(url: u, on: scr, pult: pult)
            // Meldungen der Leinwand (Film zu Ende, Film läuft nicht) kommen im Pult als Ereignis „sqz-leinwand“ an
            weak var pultWeb = message.webView
            leinwand.melde = { d in
                guard let data = try? JSONSerialization.data(withJSONObject: d), let json = String(data: data, encoding: .utf8) else { return }
                pultWeb?.evaluateJavaScript("window.dispatchEvent(new CustomEvent('sqz-leinwand', { detail: \(json) }))", completionHandler: nil)
            }
            replyHandler(["offen": true, "name": Technik.screenName(scr), "eigen": scr != pult], nil)

        case "finder":
            // { titel, start, endungen, mehrere } → [Pfade relativ zu SQUIZZZzZ] oder null, wenn abgebrochen.
            // Der echte Finder-Dialog des Mac (Martin, 14.12.2026): überall hin navigieren; Dateien von außerhalb kommen nach 00 SQUIZZZzZe/_Eingang.
            let p = NSOpenPanel()
            p.message = (args["titel"] as? String) ?? ""
            p.prompt = "Auswählen"
            p.canChooseFiles = true; p.canChooseDirectories = false
            p.allowsMultipleSelection = (args["mehrere"] as? Bool) ?? false
            let endungen = ((args["endungen"] as? [String]) ?? []).filter { MediaFile.types[$0.lowercased()] != nil }
            p.allowedContentTypes = (endungen.isEmpty ? Array(MediaFile.types.keys) : endungen).compactMap { UTType(filenameExtension: $0) }
            var start = resolve((args["start"] as? String) ?? "") ?? ROOT
            var isDir: ObjCBool = false
            while !(FileManager.default.fileExists(atPath: start.path, isDirectory: &isDir) && isDir.boolValue), start.path.count > ROOT.path.count { start = start.deletingLastPathComponent() }
            p.directoryURL = start
            let fertig: (NSApplication.ModalResponse) -> Void = { r in
                guard r == .OK else { replyHandler(NSNull(), nil); return }
                do { replyHandler(try p.urls.map { try MediaFile.insRoot($0, root: ROOT, eingang: GAMES_NAME + "/_Eingang") }, nil) }
                catch { replyHandler(nil, error.localizedDescription) }
            }
            if let w = message.webView?.window { p.beginSheetModal(for: w, completionHandler: fertig) } else { p.begin(completionHandler: fertig) }

        case "clipBild":
            // { path } → { data: "data:image/jpeg;base64,…" }: letztes Bild eines Clips unter SQUIZZZzZ
            guard let p = args["path"] as? String, let datei = MediaFile.resolve(p, root: ROOT) else { replyHandler(nil, "Clip nicht gefunden oder nicht erlaubt."); return }
            // { path, zeit } → Bild genau an dieser Stelle (Sekunden), vom Fragenmanager zum Wählen des Auflösungsbilds
            let antwort: (String?, String?) -> Void = { data, fehler in data != nil ? replyHandler(["data": data!], nil) : replyHandler(nil, fehler ?? "Kein Bild") }
            if let z = (args["zeit"] as? NSNumber)?.doubleValue { ClipBild.an(datei, zeit: z, fertig: antwort) } else { ClipBild.letztes(datei, fertig: antwort) }

        case "leinwandFilm":
            // Film auf der Leinwand abspielen ({ pfad }) oder beenden ({ aus: true }). Der Pfad muss unter SQUIZZZzZ liegen.
            guard leinwand.offen else { replyHandler(nil, "Die Leinwand ist nicht offen."); return }
            if (args["aus"] as? Bool) == true { leinwand.filmAus(dauer: 4); replyHandler(["ok": true], nil); return }
            guard let p = args["pfad"] as? String, let datei = resolve(p), MediaFile.resolve(p, root: ROOT) != nil else { replyHandler(nil, "Film nicht gefunden."); return }
            let fid = (args["id"] as? String) ?? String(Int(Date().timeIntervalSince1970 * 1000))
            if ["jpg", "jpeg", "png", "gif", "webp", "heic", "heif", "avif", "tif", "tiff", "bmp"].contains(datei.pathExtension.lowercased()) { leinwand.bild(datei, id: fid) }
            else { leinwand.film(datei, id: fid, halten: (args["halten"] as? Bool) == true) }
            replyHandler(["ok": true], nil)

        case "ton":
            // Ton ohne Bild: { pfad } (Datei unter SQUIZZZzZ) oder { sprich: "Name" } (Computerstimme)
            if let s = args["sprich"] as? String, !s.isEmpty { leinwand.sprich(String(s.prefix(60))); replyHandler(["ok": true], nil); return }
            guard let p = args["pfad"] as? String, let datei = resolve(p), MediaFile.resolve(p, root: ROOT) != nil else { replyHandler(nil, "Ton nicht gefunden."); return }
            if args["timer"] as? Bool == true { leinwand.timer(datei, ab: (args["ab"] as? NSNumber)?.doubleValue ?? 0) } else { leinwand.ton(datei) }
            replyHandler(["ok": true], nil)

        case "tonStopp":
            leinwand.timerStopp(); replyHandler(["ok": true], nil)

        case "ordnerZeigen":
            // { path: Ordner unter SQUIZZZzZ } – öffnet ihn im Finder (z. B. Handy-Bilder unter Technik)
            guard let u = resolve((args["path"] as? String) ?? "") else { replyHandler(nil, "Pfad liegt außerhalb von SQUIZZZzZ."); return }
            var isDir: ObjCBool = false
            guard FileManager.default.fileExists(atPath: u.path, isDirectory: &isDir), isDir.boolValue else { replyHandler(nil, "Ordner fehlt."); return }
            NSWorkspace.shared.open(u); replyHandler(["ok": true], nil)

        case "avif":
            // { data: "data:image/png;base64,…", q: 0.7 } → { data: "data:image/avif;base64,…" }
            // Bilder für die Handys: Safari kann kein AVIF erzeugen, macOS schon (ImageIO). Transparenz bleibt erhalten.
            guard let s = args["data"] as? String, let komma = s.firstIndex(of: ","), s.count < 60_000_000,
                  let roh = Data(base64Encoded: String(s[s.index(after: komma)...])),
                  let quelle = CGImageSourceCreateWithData(roh as CFData, nil), let bild = CGImageSourceCreateImageAtIndex(quelle, 0, nil)
            else { replyHandler(nil, "Bild nicht lesbar"); return }
            let q = min(max((args["q"] as? Double) ?? 0.7, 0.3), 0.95)
            DispatchQueue.global(qos: .userInitiated).async {
                let ziel = NSMutableData()
                guard let d = CGImageDestinationCreateWithData(ziel, "public.avif" as CFString, 1, nil) else { DispatchQueue.main.async { replyHandler(nil, "AVIF geht hier nicht") }; return }
                CGImageDestinationAddImage(d, bild, [kCGImageDestinationLossyCompressionQuality: q] as CFDictionary)
                let ok = CGImageDestinationFinalize(d)
                let antwort = "data:image/avif;base64," + (ziel as Data).base64EncodedString()
                DispatchQueue.main.async { ok ? replyHandler(["data": antwort], nil) : replyHandler(nil, "AVIF fehlgeschlagen") }
            }

        case "toeneVorbereiten":
            // { pfade: [Dateien unter SQUIZZZzZ], sprich: [Namen ohne eigene Datei] } – einmal beim Start der Show
            let pfade = ((args["pfade"] as? [String]) ?? []).compactMap { p in MediaFile.resolve(p, root: ROOT) != nil ? resolve(p) : nil }
            leinwand.vorbereiten(dateien: pfade, namen: ((args["sprich"] as? [String]) ?? []).map { String($0.prefix(60)) })
            replyHandler(["ok": true], nil)

        case "leinwandSteuer":
            // Eingriff in den laufenden Film: { was: pause | spiel | zurueck | leiser | lauter | springe, zu: Sekunden }
            leinwand.sprungZiel = (args["zu"] as? NSNumber)?.doubleValue
            replyHandler(leinwand.steuer((args["was"] as? String) ?? ""), nil)

        default:
            replyHandler(nil, "Unbekannter Befehl: \(cmd)")
        }
    }
}

// MARK: - App

final class AppDelegate: NSObject, NSApplicationDelegate, WKNavigationDelegate, WKUIDelegate, WKDownloadDelegate {
    var window: NSWindow!
    var web: WKWebView!
    let bridge = Bridge()
    var popups: [NSWindow] = []
    var activity: NSObjectProtocol?

    func applicationDidFinishLaunching(_ notification: Notification) {
        Store.adoptOldFolder(ROOT.appendingPathComponent("00 Spiele", isDirectory: true), as: GAMES)
        Store.migrate(GAMES)
        buildMenu()

        let cfg = WKWebViewConfiguration()
        cfg.websiteDataStore = .default()                       // Anmeldung bleibt erhalten
        cfg.mediaTypesRequiringUserActionForPlayback = []      // Buzzernamen ohne „Ton an“-Klick
        cfg.userContentController.addScriptMessageHandler(bridge, contentWorld: .page, name: "sqz")
        cfg.setURLSchemeHandler(MediaHandler(root: ROOT, host: ALLOWED_HOST), forURLScheme: MediaHandler.scheme)
        let marker = "window.__sqzMac = { version: \"\(APP_VERSION)\" };"
        cfg.userContentController.addUserScript(WKUserScript(source: marker, injectionTime: .atDocumentStart, forMainFrameOnly: true))

        web = WKWebView(frame: .zero, configuration: cfg)
        web.navigationDelegate = self
        web.uiDelegate = self
        if #available(macOS 13.3, *) { web.isInspectable = true }

        window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1440, height: 900),
                          styleMask: [.titled, .closable, .miniaturizable, .resizable],
                          backing: .buffered, defer: false)
        window.title = "SQUIZZZzZ"
        window.contentView = web
        window.collectionBehavior = [.fullScreenPrimary]
        window.center()
        window.setFrameAutosaveName("Fenster")
        window.makeKeyAndOrderFront(nil)

        // Während der Show soll der Bildschirm nicht schlafen gehen
        activity = ProcessInfo.processInfo.beginActivity(options: [.idleDisplaySleepDisabled, .userInitiated], reason: "SQUIZZZzZ Live-Show")

        web.load(URLRequest(url: START, cachePolicy: .reloadIgnoringLocalCacheData))
        NSApp.activate(ignoringOtherApps: true)
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }
    func applicationWillTerminate(_ notification: Notification) { bridge.arthur.alleBeenden() }

    // MARK: Menü

    func item(_ title: String, _ action: Selector, _ key: String, _ mods: NSEvent.ModifierFlags = [.command], target: AnyObject? = nil) -> NSMenuItem {
        let i = NSMenuItem(title: title, action: action, keyEquivalent: key)
        i.keyEquivalentModifierMask = mods
        i.target = target
        return i
    }

    func buildMenu() {
        let main = NSMenu()

        let appMenu = NSMenu(title: "SQUIZZZzZ")
        appMenu.addItem(item("Über SQUIZZZzZ", #selector(NSApplication.orderFrontStandardAboutPanel(_:)), ""))
        appMenu.addItem(.separator())
        appMenu.addItem(item("SQUIZZZzZ ausblenden", #selector(NSApplication.hide(_:)), "h"))
        appMenu.addItem(item("SQUIZZZzZ beenden", #selector(NSApplication.terminate(_:)), "q"))
        let appItem = NSMenuItem(); appItem.submenu = appMenu; main.addItem(appItem)

        let edit = NSMenu(title: "Bearbeiten")
        edit.addItem(item("Widerrufen", Selector(("undo:")), "z"))
        edit.addItem(item("Wiederholen", Selector(("redo:")), "z", [.command, .shift]))
        edit.addItem(.separator())
        edit.addItem(item("Ausschneiden", #selector(NSText.cut(_:)), "x"))
        edit.addItem(item("Kopieren", #selector(NSText.copy(_:)), "c"))
        edit.addItem(item("Einsetzen", #selector(NSText.paste(_:)), "v"))
        edit.addItem(item("Alles auswählen", #selector(NSText.selectAll(_:)), "a"))
        let editItem = NSMenuItem(); editItem.submenu = edit; main.addItem(editItem)

        let view = NSMenu(title: "Darstellung")
        view.addItem(item("Neu laden", #selector(reload), "r", target: self))
        view.addItem(item("Vollbild", #selector(NSWindow.toggleFullScreen(_:)), "f", [.command, .control]))
        view.addItem(.separator())
        for (i, s) in PAGES.enumerated() {
            let m = item(s.0, #selector(openPage(_:)), String(i + 1), target: self)
            m.representedObject = s.1
            view.addItem(m)
        }
        let viewItem = NSMenuItem(); viewItem.submenu = view; main.addItem(viewItem)

        let win = NSMenu(title: "Fenster")
        win.addItem(item("Im Dock ablegen", #selector(NSWindow.performMiniaturize(_:)), "m"))
        let winItem = NSMenuItem(); winItem.submenu = win; main.addItem(winItem)
        NSApp.windowsMenu = win

        NSApp.mainMenu = main
    }

    @objc func reload() { web.reloadFromOrigin() }
    @objc func openPage(_ sender: NSMenuItem) {
        guard let id = sender.representedObject as? String, let u = URL(string: "#" + id, relativeTo: START) else { return }
        web.load(URLRequest(url: u.absoluteURL))
    }

    // MARK: Navigation – fremde Seiten öffnen im normalen Browser

    func allowedHost(_ host: String) -> Bool {
        host == ALLOWED_HOST || host.hasSuffix(".firebaseapp.com") || host.hasSuffix(".web.app")
            || host.hasSuffix("google.com") || host.hasSuffix(".googleapis.com") || host.hasSuffix(".gstatic.com")
            || host.hasSuffix(".firebaseio.com") || host.hasSuffix(".firebasedatabase.app")
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        if action.shouldPerformDownload { decisionHandler(.download); return }
        guard let url = action.request.url, let host = url.host else { decisionHandler(.allow); return }
        if allowedHost(host) || action.targetFrame?.isMainFrame == false {
            decisionHandler(.allow)
        } else {
            NSWorkspace.shared.open(url)
            decisionHandler(.cancel)
        }
    }

    func webView(_ webView: WKWebView, decidePolicyFor response: WKNavigationResponse,
                 decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void) {
        decisionHandler(response.canShowMIMEType ? .allow : .download)
    }

    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) { download.delegate = self }
    func webView(_ webView: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) { download.delegate = self }

    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse, suggestedFilename: String,
                  completionHandler: @escaping (URL?) -> Void) {
        let dir = FileManager.default.urls(for: .downloadsDirectory, in: .userDomainMask)[0]
        var target = dir.appendingPathComponent(suggestedFilename)
        var n = 2
        while FileManager.default.fileExists(atPath: target.path) {
            target = dir.appendingPathComponent("\(n) \(suggestedFilename)")
            n += 1
        }
        completionHandler(target)
    }

    func downloadDidFinish(_ download: WKDownload) {
        NSWorkspace.shared.activateFileViewerSelecting([FileManager.default.urls(for: .downloadsDirectory, in: .userDomainMask)[0]])
    }

    // MARK: Fenster, Dialoge, Dateiauswahl

    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
                 for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        let pv = WKWebView(frame: NSRect(x: 0, y: 0, width: 520, height: 700), configuration: configuration)
        pv.navigationDelegate = self
        pv.uiDelegate = self
        let w = NSWindow(contentRect: pv.frame, styleMask: [.titled, .closable, .resizable], backing: .buffered, defer: false)
        w.isReleasedWhenClosed = false
        w.title = "Anmelden"
        w.contentView = pv
        w.center()
        w.makeKeyAndOrderFront(nil)
        popups.append(w)
        return pv
    }

    func webViewDidClose(_ webView: WKWebView) {
        if let w = webView.window, w !== window {
            w.close()
            popups.removeAll { $0 === w }
        }
    }

    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
        let a = NSAlert(); a.messageText = message; a.addButton(withTitle: "OK"); a.runModal()
        completionHandler()
    }

    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        let a = NSAlert(); a.messageText = message
        a.addButton(withTitle: "OK"); a.addButton(withTitle: "Abbrechen")
        completionHandler(a.runModal() == .alertFirstButtonReturn)
    }

    func webView(_ webView: WKWebView, runJavaScriptTextInputPanelWithPrompt prompt: String, defaultText: String?,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (String?) -> Void) {
        let a = NSAlert(); a.messageText = prompt
        let f = NSTextField(frame: NSRect(x: 0, y: 0, width: 260, height: 24)); f.stringValue = defaultText ?? ""
        a.accessoryView = f
        a.addButton(withTitle: "OK"); a.addButton(withTitle: "Abbrechen")
        a.window.initialFirstResponder = f
        completionHandler(a.runModal() == .alertFirstButtonReturn ? f.stringValue : nil)
    }

    func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping ([URL]?) -> Void) {
        let p = NSOpenPanel()
        p.allowsMultipleSelection = parameters.allowsMultipleSelection
        p.canChooseDirectories = false
        p.canChooseFiles = true
        p.begin { r in completionHandler(r == .OK ? p.urls : nil) }
    }
}

let app = NSApplication.shared
let delegate = AppDelegate()
app.delegate = delegate
app.setActivationPolicy(.regular)
app.run()
