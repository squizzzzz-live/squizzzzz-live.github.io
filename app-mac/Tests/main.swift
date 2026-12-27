// Test für Store.swift in einem Wegwerf-Ordner. Start: bash mac/Tests/run.sh
import Foundation

let args = CommandLine.arguments
func json(_ n: Int, _ pad: Int = 0) -> String { "{\"n\":\(n),\"pad\":\"\(String(repeating: "x", count: pad))\"}" }

// Kindprozess: schreibt und tötet sich an der genannten Stelle selbst (harter Abbruch).
if args.count >= 5, args[1] == "abbruch" {
    let s = Store(root: URL(fileURLWithPath: args[2]))
    var left = Int(args[4])!   // 1 = beim Sichern der alten Fassung, 2 = bei der neuen Datei
    s.checkpoint = { if $0 == args[3] { left -= 1; if left == 0 { kill(getpid(), SIGKILL) } } }
    let cur = try s.read("Spiel/_App/Fragen/F0001.json")!
    _ = try s.write("Spiel/_App/Fragen/F0001.json", text: json(2, 200_000), base: cur.sha)
    exit(0)
}
// Kindprozess: zählt 40-mal hoch, alle gleichzeitig.
if args.count >= 3, args[1] == "zaehlen" {
    let s = Store(root: URL(fileURLWithPath: args[2]))
    var ok = 0
    while ok < 40 {
        let c = try s.read("Spiel/_App/Zähler.json")!
        let n = (try JSONSerialization.jsonObject(with: Data(c.text.utf8)) as! [String: Any])["n"] as! Int
        if case .written = try s.write("Spiel/_App/Zähler.json", text: json(n + 1), base: c.sha) { ok += 1 }
    }
    exit(0)
}

var bad = 0, n = 0
func check(_ name: String, _ c: Bool) { n += 1; if !c { bad += 1; print("FEHLER  \(name)") } }
func fails(_ name: String, _ f: () throws -> Void) { do { try f(); check(name, false) } catch { check(name, true) } }
func fresh() -> URL {
    let u = URL(fileURLWithPath: NSTemporaryDirectory()).resolvingSymlinksInPath().appendingPathComponent("sqz-test-\(UUID().uuidString)/00 Spiele")
    try! FileManager.default.createDirectory(at: u.deletingLastPathComponent(), withIntermediateDirectories: true)
    return u
}
func run(_ a: [String]) -> Process { let p = Process(); p.executableURL = URL(fileURLWithPath: args[0]); p.arguments = a; try! p.run(); return p }
func isWritten(_ r: Store.WriteResult) -> Bool { if case .written = r { return true }; return false }
func isConflict(_ r: Store.WriteResult) -> Bool { if case .conflict = r { return true }; return false }
let P = "Spiel/_App/Fragen/F0001.json"

// 1 Schreiben, Lesen, Versionen, Zurückholen
do {
    let root = fresh(), s = Store(root: root)
    check("leer", try s.read(P) == nil && s.versions(P).isEmpty)
    check("Lesen legt nichts an", !FileManager.default.fileExists(atPath: root.path))
    check("neu", isWritten(try s.write(P, text: json(1), base: "")))
    let a = try s.read(P)!
    check("gelesen", a.text == json(1))
    check("neu, aber schon da", isConflict(try s.write(P, text: json(9), base: "")))
    check("ändern", isWritten(try s.write(P, text: json(2), base: a.sha)))
    check("alter Stand abgelehnt", isConflict(try s.write(P, text: json(3), base: a.sha)))
    if case .unchanged = try s.write(P, text: json(2), base: "egal") { check("unverändert", true) } else { check("unverändert", false) }
    check("nach Konflikt unverändert", try s.read(P)!.text == json(2))
    var v = try s.versions(P)
    check("eine Fassung", v.count == 1)
    check("Fassung stimmt", try s.readVersion(P, v[0].id) == json(1))
    check("zurückholen", isWritten(try s.restore(P, v[0].id, base: try s.read(P)!.sha)))
    check("zurückgeholt", try s.read(P)!.text == json(1))
    v = try s.versions(P)
    check("jetzige wurde Fassung", try v.count == 2 && s.readVersion(P, v[0].id) == json(2))
    check("neueste zuerst", v[0].id > v[1].id)
    for i in 10..<30 { _ = try s.write(P, text: json(i), base: try s.read(P)!.sha) }
    check("alle Fassungen da", try s.versions(P).count == 22)
    let f = root.appendingPathComponent("_App/Versionen/\(P)/\(try s.versions(P)[0].id)")
    try Data("{\"n\":666}".utf8).write(to: f)
    fails("beschädigte Fassung erkannt") { _ = try s.readVersion(P, try s.versions(P)[0].id) }
    check("Umlaute", isWritten(try s.write("Dalli-SQUIZZZzZ/_App/Decks/Größe & Co.json", text: json(1), base: "")))
    let zerlegt = "Dalli-SQUIZZZzZ/_App/Decks/Größe & Co.json".decomposedStringWithCanonicalMapping
    check("Umlaute anders geschrieben, gleiche Datei", try s.read(zerlegt)?.text == json(1))
    // Arthur: Auftrag schreiben, Ergebnis nur lesen
    check("Arthur-Auftrag", isWritten(try s.write("_Arthur/Aufträge/Dalli – Deck 2026-12-05.json", text: json(1), base: "")) && FileManager.default.fileExists(atPath: root.appendingPathComponent("_Arthur/Aufträge/Dalli – Deck 2026-12-05.json").path))
    check("Arthur-Ergebnis fehlt", try s.read("_Arthur/Ergebnisse/Dalli – Deck 2026-12-05.json") == nil)
    try FileManager.default.createDirectory(at: root.appendingPathComponent("_Arthur/Ergebnisse"), withIntermediateDirectories: true)
    try Data(json(5).utf8).write(to: root.appendingPathComponent("_Arthur/Ergebnisse/Dalli – Deck 2026-12-05.json".decomposedStringWithCanonicalMapping))
    check("Arthur-Ergebnis lesen", try s.read("_Arthur/Ergebnisse/Dalli – Deck 2026-12-05.json")?.text == json(5))
}

// 2 Was nicht gehen darf
do {
    let root = fresh(), s = Store(root: root)
    for p in ["", "F.json", "/a/b.json", "../a/b.json", "a/../../b.json", "a/./b.json", "a//b.json", ".a/b.json", "a/.b.json", "a/b.txt", "a/b.mp4", "a/b",
              "_App/Versionen/a/b.json", "_app/versionen/b.json", "_App/versionen/b.json", "_App/x.json", "Spiel/x.json", "Spiel/Fragen/F0001.json", "_Abende/x.json", "_System/x.json", "_Arthur/x.json", "_Arthur/Ergebnisse/a/b.json", "_Arthur/Sonst/x.json", "_arthur/Aufträge/x.json", "Spiel/Vorlagen/x.json", "Spiel/Vorlagen/_App/x.json", "a:b/c.json", "a/b\n.json", "a/b\0.json", "a\\b/c.json", " a/b.json", "a/b/c/d/e/f.json", "a/\(String(repeating: "x", count: 250)).json"] {
        fails("Pfad „\(p.debugDescription)“") { _ = try s.write(p, text: json(1), base: "") }
        fails("Lesen „\(p.debugDescription)“") { _ = try s.read(p) }
    }
    fails("Arthurs Ergebnis schreiben") { _ = try s.write("_Arthur/Ergebnisse/A.json", text: json(1), base: "") }
    fails("Arthurs Ergebnis in Papierkorb") { _ = try s.trash("x", ["_Arthur/Ergebnisse/A.json"]) }
    for t in ["", "kein json", "[1]", "{\"a\":", "3"] { fails("Inhalt \(t)") { _ = try s.write(P, text: t, base: "") } }
    fails("zu groß") { _ = try s.write(P, text: json(1, Store.maxBytes), base: "") }
    for id in ["../../x.json", "x", "2026-11-29T10-00-00-000-abcdef01.json/../y.json"] { fails("Fassung \(id)") { _ = try s.readVersion(P, id) } }
    // Verknüpfungen nach draußen
    let fm = FileManager.default, out = root.deletingLastPathComponent().appendingPathComponent("draußen")
    try fm.createDirectory(at: out, withIntermediateDirectories: true); try fm.createDirectory(at: root, withIntermediateDirectories: true)
    try Data(json(7).utf8).write(to: out.appendingPathComponent("z.json"))
    try fm.createSymbolicLink(at: root.appendingPathComponent("Link"), withDestinationURL: out)
    try fm.createDirectory(at: root.appendingPathComponent("Echt2"), withIntermediateDirectories: true); try fm.createSymbolicLink(at: root.appendingPathComponent("Echt2/_App"), withDestinationURL: out)
    fails("_App ist Verknüpfung") { _ = try s.write("Echt2/_App/neu.json", text: json(1), base: "") }
    try fm.createDirectory(at: root.appendingPathComponent("Echt/_App"), withIntermediateDirectories: true)
    try fm.createSymbolicLink(at: root.appendingPathComponent("Echt/_App/z.json"), withDestinationURL: out.appendingPathComponent("z.json"))
    fails("Ordner-Verknüpfung") { _ = try s.write("Link/_App/neu.json", text: json(1), base: "") }
    fails("Datei-Verknüpfung schreiben") { _ = try s.write("Echt/_App/z.json", text: json(1), base: "") }
    fails("Datei-Verknüpfung lesen") { _ = try s.read("Echt/_App/z.json") }
    check("draußen unberührt", try fm.contentsOfDirectory(atPath: out.path) == ["z.json"] && String(contentsOf: out.appendingPathComponent("z.json"), encoding: .utf8) == json(7))
    let l = fresh(); try fm.createSymbolicLink(at: l, withDestinationURL: out)
    fails("00 Spiele selbst ist Verknüpfung") { _ = try Store(root: l).write(P, text: json(1), base: "") }
}

// 3 Harter Abbruch mitten im Schreiben
for stelle in ["nach Version", "halb geschrieben", "vor Umbenennen", "nach Umbenennen"] {
    for nth in stelle == "nach Version" ? [1] : [1, 2] {
        let root = fresh(), s = Store(root: root)
        _ = try s.write(P, text: json(1, 150_000), base: "")
        let p = run(["abbruch", root.path, stelle, "\(nth)"]); p.waitUntilExit()
        check("\(stelle) \(nth): wirklich abgebrochen", p.terminationReason == .uncaughtSignal)
        let now = try s.read(P)!.text
        let neu = stelle == "nach Umbenennen" && nth == 2
        check("\(stelle) \(nth): alt oder neu, nie halb", now == (neu ? json(2, 200_000) : json(1, 150_000)))
        for v in try s.versions(P) { check("\(stelle) \(nth): Fassung heil", try s.readVersion(P, v.id) == json(1, 150_000)) }
        if now == json(2, 200_000) { check("\(stelle) \(nth): alte Fassung gesichert", try s.versions(P).count >= 1) }
        check("\(stelle) \(nth): danach normal schreibbar", isWritten(try s.write(P, text: json(5), base: try s.read(P)!.sha)))
    }
}

// 4 Zwei Programme gleichzeitig: kein Schritt geht verloren
do {
    let root = fresh(), s = Store(root: root)
    _ = try s.write("Spiel/_App/Zähler.json", text: json(0), base: "")
    let ps = (0..<4).map { _ in run(["zaehlen", root.path]) }; ps.forEach { $0.waitUntilExit() }
    check("4 × 40 gleichzeitig", try s.read("Spiel/_App/Zähler.json")!.text == json(160))
    check("jede Fassung da", try s.versions("Spiel/_App/Zähler.json").count == 160)
}

// 5 Platte nicht beschreibbar: Fehler, alter Stand bleibt
do {
    let root = fresh(), s = Store(root: root)
    _ = try s.write(P, text: json(1), base: "")
    let dir = root.appendingPathComponent("Spiel/_App/Fragen").path
    chmod(dir, 0o555)
    fails("schreibgeschützt") { _ = try s.write(P, text: json(2), base: try s.read(P)!.sha) }
    chmod(dir, 0o755)
    check("alter Stand bleibt", try s.read(P)!.text == json(1))
}
// 6 Filme und Bilder
do {
    let root = fresh(), s = Store(root: root), fm = FileManager.default
    let alt = root.deletingLastPathComponent().appendingPathComponent("alt"); try fm.createDirectory(at: alt, withIntermediateDirectories: true)
    func film(_ name: String, _ byte: UInt8) -> URL { let u = alt.appendingPathComponent(name); try! Data(repeating: byte, count: 9_000_000).write(to: u); return u }
    let a = film("01 A.mp4", 1), b = film("02 B.mp4", 2), M = "Spiel/Medien/F0001 Clip.mp4", ziel = root.appendingPathComponent(M)
    check("übernommen", isWritten(try s.adopt(a, to: M, base: "")))
    check("Kopie gleich", try Store.fileSha(ziel) == Store.fileSha(a))
    check("Prüfsumme wie am Stück", try Store.fileSha(a) == Store.sha(Data(contentsOf: a)))
    if case .unchanged = try s.adopt(a, to: M, base: "") { check("nochmal", true) } else { check("nochmal", false) }
    check("andere Datei ohne Stand abgelehnt", isConflict(try s.adopt(b, to: M, base: "")))
    check("getauscht", isWritten(try s.adopt(b, to: M, base: try Store.fileSha(a))))
    check("neue Datei da", try Store.fileSha(ziel) == Store.fileSha(b))
    let alte = try fm.contentsOfDirectory(atPath: root.appendingPathComponent("_App/Versionen/" + M).path)
    check("alte Datei gesichert", try alte.count == 1 && Store.fileSha(root.appendingPathComponent("_App/Versionen/\(M)/\(alte[0])")) == Store.fileSha(a))
    try Data(repeating: 9, count: 10).write(to: ziel)
    check("Original bleibt bei Änderung der Kopie", try Data(contentsOf: b).count == 9_000_000)
    check("keine Zwischendateien", try fm.contentsOfDirectory(atPath: ziel.deletingLastPathComponent().path) == ["F0001 Clip.mp4"])
    for p in ["Spiel/Medien/F.mov", "Spiel/Medien/F.json", "Spiel/Medien/F.sh", "../x.mp4", "_App/Versionen/x.mp4", "x.mp4", "Spiel/Vorlagen/x.mp4", "Spiel/Runde/Titelbild.mp4", "Spiel/Clip.mp4", "Spiel/_App/x.mp4", "Spiel/Vorlagen/Clip/Titelbild.mp4", "Spiel/Erklärfilm Alt.mp4"] { fails("Ziel \(p)") { _ = try s.adopt(a, to: p, base: "") } }
    for p in ["Spiel/Erklärfilm Buzzin.mp4", "Spiel/Erklärfilm Keypad.mp4", "Spiel/Erklärfilm Nearest Wins.mp4"] { check("Ziel \(p)", isWritten(try s.adopt(a, to: p, base: ""))) }
    fails("Original fehlt") { _ = try s.adopt(alt.appendingPathComponent("weg.mp4"), to: "S/Medien/a.mp4", base: "") }
    check("Bild", isWritten(try s.putImage(Data([1, 2, 3]), to: "Spiel/Medien/F0001 Bild.jpg", base: "")))
    fails("Bild als Film") { _ = try s.putImage(Data([1]), to: "Spiel/Medien/F0001 Clip2.mp4", base: "") }
    fails("leeres Bild") { _ = try s.putImage(Data(), to: "Spiel/Medien/x.jpg", base: "") }
    try s.label("Spiel", "gruen")
    check("Etikett grün", try URL(fileURLWithPath: root.appendingPathComponent("Spiel").path).resourceValues(forKeys: [.labelNumberKey]).labelNumber == 2)
    try s.label("Spiel", "orange")
    check("Etikett orange", try URL(fileURLWithPath: root.appendingPathComponent("Spiel").path).resourceValues(forKeys: [.labelNumberKey]).labelNumber == 7)
    for (f, c) in [("_System", "gruen"), ("Nichtda", "gruen"), ("Spiel", "blau"), ("..", "gruen"), ("Spiel/Medien", "gruen")] { fails("Etikett \(f) \(c)") { try s.label(f, c) } }
    // Auswahl der Quelldateien
    let basis = root.deletingLastPathComponent()
    check("Quelle erlaubt", MediaFile.resolve("alt/01 A.mp4", root: basis) != nil)
    try fm.createSymbolicLink(at: alt.appendingPathComponent("raus.mp4"), withDestinationURL: URL(fileURLWithPath: "/etc/hosts"))
    for p in ["", "/etc/hosts", "../x.mp4", "alt/../../../x.mp4", "alt", "alt/raus.mp4", "alt/nix.mp4", "00 Spiele/_App/System/.sperre"] { check("Quelle gesperrt \(p)", MediaFile.resolve(p, root: basis) == nil) }
    for (h, r) in [("bytes=0-1", 0..<2), ("bytes=5-", 5..<10), ("bytes=-3", 7..<10), ("bytes=8-99", 8..<10), ("bytes=10-", 10..<10)] as [(String, Range<Int>)] { check(h, MediaFile.range(h, size: 10) == r) }
    for h in [nil, "", "bytes=a-b", "bytes=5-2", "bytes=0-1,3-4", "bytes=-0"] as [String?] { check("kein Bereich \(h ?? "nil")", MediaFile.range(h, size: 10) == nil) }
}
// 7 Früherer Ordner wird einmal umbenannt, nie überschrieben
do {
    let fm = FileManager.default, alt = fresh(), neu = alt.deletingLastPathComponent().appendingPathComponent("00 SQUIZZZzZe")
    _ = try Store(root: alt).write(P, text: json(1), base: "")
    Store.adoptOldFolder(alt, as: neu)
    check("umbenannt", try Store(root: neu).read(P)?.text == json(1) && !fm.fileExists(atPath: alt.path))
    Store.adoptOldFolder(alt, as: neu); check("ohne alten Ordner nichts", try Store(root: neu).read(P)?.text == json(1))
    _ = try Store(root: alt).write(P, text: json(2), base: "")
    Store.adoptOldFolder(alt, as: neu); check("beide da: nichts angefasst", try Store(root: neu).read(P)?.text == json(1) && Store(root: alt).read(P)?.text == json(2))
}
// 8 Umzug auf Aufbau 2
do {
    let fm = FileManager.default
    for abbruch in 0...1 {
        let r = fresh()
        func put(_ p: String, _ s: String) { let u = r.appendingPathComponent(p); try! fm.createDirectory(at: u.deletingLastPathComponent(), withIntermediateDirectories: true); try! Data(s.utf8).write(to: u) }
        func get(_ p: String) -> String? { try? String(contentsOf: r.appendingPathComponent(p), encoding: .utf8) }
        let alt = "2026-11-29T10-00-00-000-"
        let v1 = json(1), vid = alt + Store.sha(Data(v1.utf8)).prefix(8) + ".json"
        put("Dalli/squizzzzz.json", "s"); put("Dalli/Fragen/F0001.json", json(2)); put("Dalli/Decks/A.json", "d"); put("Dalli/Filme/M0001.json", "m"); put("Dalli/Medien/F0001 Clip.mp4", "film"); put("Dalli/Runde/Titelbild.jpg", "t"); put("Dalli/Runde/Erklärfilm.mp4", "e")
        put("_Abende/T.json", json(7)); put("_System/Nummern.json", "n"); put("_Versionen/Dalli/Fragen/F0001.json/\(vid)", v1); put("_Versionen/_System/Nummern.json/x.json", "nv"); put("_Versionen/Dalli/Runde/Titelbild.jpg/x.jpg", "tv")
        if abbruch == 1 { put("Dalli/_App/Decks/B.json", "b") }   // halber Umzug: Ziel gibt es schon
        Store.migrate(r); Store.migrate(r)
        let s = Store(root: r)
        check("Umzug Frage", get("Dalli/_App/Fragen/F0001.json") == json(2) && get("Dalli/Fragen/F0001.json") == nil)
        check("Umzug Rest", get("Dalli/_App/squizzzzz.json") == "s" && get("Dalli/_App/Filme/M0001.json") == "m" && get("Dalli/Medien/F0001 Clip.mp4") == "film" && get("Dalli/Titelbild.jpg") == "t" && get("Dalli/Erklärfilm.mp4") == "e")
        check("Runde weg", !fm.fileExists(atPath: r.appendingPathComponent("Dalli/Runde").path))
        check("Abend und System", try s.read("_App/Abende/T.json")?.text == json(7) && get("_App/System/Nummern.json") == "n" && get("_App/Versionen/_App/System/Nummern.json/x.json") == "nv")
        check("Fassungen ziehen mit", try s.versions("Dalli/_App/Fragen/F0001.json").map { $0.id } == [vid] && s.readVersion("Dalli/_App/Fragen/F0001.json", vid) == v1)
        check("Titelbild-Fassung", get("_App/Versionen/Dalli/Titelbild.jpg/x.jpg") == "tv")
        check("Vorlagen angelegt", fm.fileExists(atPath: r.appendingPathComponent("Dalli/Vorlagen/Clip").path) && fm.fileExists(atPath: r.appendingPathComponent("Dalli/Vorlagen/Erklärfilm").path))
        check("nichts verloren", abbruch == 0 ? get("Dalli/_App/Decks/A.json") == "d" : get("Dalli/Decks/A.json") == "d" && get("Dalli/_App/Decks/B.json") == "b")
        put("Dalli/Vorlagen/Clip/wand.psd", "p"); Store.migrate(r); check("Vorlagen bleiben", get("Dalli/Vorlagen/Clip/wand.psd") == "p")
        try s.makeFolders("Dalli"); fails("kein Ordner in _App") { try s.makeFolders("_App") }; fails("fehlender Ordner") { try s.makeFolders("Neu") }
    }
}
// 9 Papierkorb
do {
    let r = fresh(), s = Store(root: r), fm = FileManager.default
    func put(_ p: String, _ x: String) { let u = r.appendingPathComponent(p); try! fm.createDirectory(at: u.deletingLastPathComponent(), withIntermediateDirectories: true); try! Data(x.utf8).write(to: u) }
    func get(_ p: String) -> String? { try? String(contentsOf: r.appendingPathComponent(p), encoding: .utf8) }
    let ps = ["D/_App/Decks/Promis.json", "D/_App/Fragen/F0049.json", "D/Medien/F0049 Clip.mp4", "D/_App/Filme/M0001.json"]
    ps.forEach { put($0, $0) }; put("D/_App/Fragen/F0001.json", "bleibt")
    let f = try s.trash("D, Promis", ps + ["D/Medien/fehlt.mp4"])
    check("verschoben", ps.allSatisfy { get($0) == nil && get("_App/Papierkorb/\(f)/\($0)") == $0 } && get("D/_App/Fragen/F0001.json") == "bleibt")
    put(ps[1], "neu"); fails("belegt") { _ = try s.untrash(f) }; check("nichts halb zurück", get(ps[0]) == nil && get(ps[1]) == "neu"); try fm.removeItem(at: r.appendingPathComponent(ps[1]))
    check("zurück", try s.untrash(f).count == 4 && ps.allSatisfy { get($0) == $0 })
    for p in ["D/_App/squizzzzz.json", "D/Titelbild.jpg", "D/Vorlagen/x.psd", "_App/System/Nummern.json", "_App/Abende/T.txt", "_App/Abende/x/T.json", "../x.json", "D/_App/Fragen", "D/_App/Fragen/../../x.json", "D/Medien/x.json"] { fails("nicht in Papierkorb \(p)") { _ = try s.trash("x", [p]) } }
    // Abende dürfen seit 13.12.2026 in den Papierkorb und wieder zurück
    put("_App/Abende/T.json", "abend"); let fa = try s.trash("Abend T", ["_App/Abende/T.json"])
    check("Abend im Papierkorb", get("_App/Abende/T.json") == nil && get("_App/Papierkorb/\(fa)/_App/Abende/T.json") == "abend")
    check("Abend zurück", try s.untrash(fa) == ["_App/Abende/T.json"] && get("_App/Abende/T.json") == "abend")
    for x in ["", "..", "a/b", "_App/../.."] { fails("Ordner \(x)") { _ = try s.untrash(x) }; fails("Name \(x)") { _ = try s.trash(x, ps) } }
    check("nach Ablehnung alles da", ps.allSatisfy { get($0) == $0 })
    let out = r.deletingLastPathComponent().appendingPathComponent("raus"); try fm.createDirectory(at: out, withIntermediateDirectories: true); try fm.createSymbolicLink(at: r.appendingPathComponent("_App/Papierkorb/link"), withDestinationURL: out); fails("Verknüpfung") { _ = try s.untrash("link") }
}

// Arthur: Systemprompt aus CH-008, Antwort von Claude Code, Ablage des Ergebnisses
do {
    let prompt = String(repeating: "Du bist Arthur. ", count: 20)
    let note = "# Teil 1\n```\nfalsch\n```\n# **Anhang: Systemprompt (aktuelle Version)**\n\nText davor\n\n```\n\(prompt)\n```\n\n## Verknüpfungen\n"
    check("Systemprompt gefunden", try Arthur.systemprompt(ausNote: note).hasPrefix(prompt.trimmingCharacters(in: .whitespaces)) && Arthur.systemprompt(ausNote: note).contains("<AppAuftrag>"))
    fails("ohne Anhang") { _ = try Arthur.systemprompt(ausNote: "# Teil 1\n```\n\(prompt)\n```") }
    fails("leerer Systemprompt") { _ = try Arthur.systemprompt(ausNote: "# **Anhang: Systemprompt**\n```\nkurz\n```") }
    func aus(_ o: [String: Any]) -> Data { try! JSONSerialization.data(withJSONObject: o) }
    let gut = aus(["type": "result", "subtype": "success", "is_error": false, "result": "x", "structured_output": ["fragen": [["nummer": "F0001", "ergebnis": "ok"]]]])
    let e = try JSONSerialization.jsonObject(with: Arthur.ergebnis(ausAusgabe: gut, auftrag: "A1")) as! [String: Any]
    check("Ergebnis gebaut", e["auftrag"] as? String == "A1" && e["von"] as? String == "Arthur" && (e["fragen"] as? [Any])?.count == 1 && (e["neu"] as? [Any])?.count == 0 && e["format"] as? Int == 1)
    let alsText = aus(["subtype": "success", "is_error": false, "result": #"{"fragen":[],"neu":[{"text":"t"}]}"#])
    check("Ergebnis aus Text", ((try JSONSerialization.jsonObject(with: Arthur.ergebnis(ausAusgabe: alsText, auftrag: "A")) as! [String: Any])["neu"] as? [Any])?.count == 1)
    fails("Fehler von Claude") { _ = try Arthur.ergebnis(ausAusgabe: aus(["subtype": "success", "is_error": true, "result": "Not logged in"]), auftrag: "A") }
    fails("Abbruch") { _ = try Arthur.ergebnis(ausAusgabe: aus(["subtype": "error_max_turns", "is_error": false]), auftrag: "A") }
    fails("ohne Fragen") { _ = try Arthur.ergebnis(ausAusgabe: aus(["subtype": "success", "is_error": false, "result": "Alles gut!"]), auftrag: "A") }
    fails("kein JSON") { _ = try Arthur.ergebnis(ausAusgabe: Data("hallo".utf8), auftrag: "A") }
    let mitBild = Arthur.argumente(prompt: "P", bilder: true).joined(separator: " ")
    check("mit Bildern nur Lesen im Arbeitsordner", mitBild.contains("Read(./**)") && !mitBild.contains("Bash") && !mitBild.contains("Write") && !mitBild.contains("Edit"))
    let args = Arthur.argumente(prompt: "P")
    check("nur Websuche, kein Dateizugriff", args.contains("WebSearch,WebFetch") && !args.joined(separator: " ").contains("Bash") && !args.contains("--dangerously-skip-permissions") && args.contains("--strict-mcp-config"))
    let root = fresh(), s = Store(root: root)
    check("Ergebnis ablegen", isWritten(try s.writeArthurResult("D, X (05.12.2026 10.00).json", data: Data(json(1).utf8))))
    check("Ergebnis lesen", try s.read("_Arthur/Ergebnisse/D, X (05.12.2026 10.00).json")?.text == json(1))
    let ersetzt = try s.writeArthurResult("D, X (05.12.2026 10.00).json", data: Data(json(2).utf8)), fassungen = try s.versions("_Arthur/Ergebnisse/D, X (05.12.2026 10.00).json").count
    check("Ergebnis ersetzen", isWritten(ersetzt) && fassungen == 1)
    for x in ["../x.json", "a/b.json", ".x.json", "x.txt", ""] { fails("Ergebnisname \(x)") { _ = try s.writeArthurResult(x, data: Data(json(1).utf8)) } }
    fails("Ergebnis kein JSON") { _ = try s.writeArthurResult("y.json", data: Data("[1]".utf8)) }
}
// SQUIZZZzZ umbenennen und Spiel-Notes schreiben (14.12.2026)
do {
    let fm = FileManager.default, root = fresh(), s = Store(root: root)
    _ = try s.write("Alt/_App/squizzzzz.json", text: json(1), base: "")
    _ = try s.write("Alt/_App/squizzzzz.json", text: json(2), base: try s.read("Alt/_App/squizzzzz.json")!.sha)
    try s.renameGame("Alt", "Neu Name")
    check("Ordner umbenannt", try s.read("Neu Name/_App/squizzzzz.json")?.text == json(2) && !fm.fileExists(atPath: root.appendingPathComponent("Alt").path))
    check("Fassungen ziehen mit", try s.versions("Neu Name/_App/squizzzzz.json").count == 1)
    _ = try s.write("Zwei/_App/x.json", text: json(1), base: "")
    fails("nie über vorhandenen") { try s.renameGame("Zwei", "Neu Name") }
    try s.renameGame("Zwei", "zwei"); check("nur Schreibweise", fm.fileExists(atPath: root.appendingPathComponent("zwei/_App/x.json").path))
    for (a, b) in [("_App", "X"), ("Zwei", "_X"), ("Fehlt", "Y"), ("../a", "b"), ("Neu Name", "a/b"), ("Neu Name", "")] { fails("Umbenennen \(a) → \(b)") { try s.renameGame(a, b) } }
    let vault = fresh(); try fm.createDirectory(at: vault, withIntermediateDirectories: true)
    check("Note neu", try Notes.write(vault: vault, store: s, name: "SQ-046-Test.md", text: "eins", base: "") == Store.sha(Data("eins".utf8)))
    fails("Note gibt es schon") { _ = try Notes.write(vault: vault, store: s, name: "SQ-046-Test.md", text: "x", base: "") }
    fails("Note veraltet") { _ = try Notes.write(vault: vault, store: s, name: "SQ-046-Test.md", text: "x", base: "falsch") }
    _ = try Notes.write(vault: vault, store: s, name: "SQ-046-Test.md", text: "zwei", base: Store.sha(Data("eins".utf8)))
    let sich = (try? fm.contentsOfDirectory(atPath: root.appendingPathComponent("_App/Versionen/_Notes/SQ-046-Test.md").path)) ?? []
    check("Note geändert, alte gesichert", (try? String(contentsOf: vault.appendingPathComponent("SQ-046-Test.md"), encoding: .utf8)) == "zwei" && sich.count == 1)
    for x in ["CH-008 Arthur.md", "SQ-46-x.md", "SQ-046-x.txt", "../SQ-046-x.md", "a/SQ-046-x.md", ".SQ-046-x.md"] { fails("Note \(x)") { _ = try Notes.write(vault: vault, store: s, name: x, text: "x", base: "") } }
    try Notes.rename(vault: vault, von: "SQ-046-Test.md", nach: "SQ-046-Neu.md")
    check("Note umbenannt", fm.fileExists(atPath: vault.appendingPathComponent("SQ-046-Neu.md").path) && !fm.fileExists(atPath: vault.appendingPathComponent("SQ-046-Test.md").path))
    _ = try Notes.write(vault: vault, store: s, name: "SQ-047-B.md", text: "b", base: "")
    fails("Note nie über vorhandene") { try Notes.rename(vault: vault, von: "SQ-046-Neu.md", nach: "SQ-047-B.md") }
    fails("Note umbenennen nach außen") { try Notes.rename(vault: vault, von: "SQ-046-Neu.md", nach: "CH-1.md") }
}
// Finder (14.12.2026): Datei unter SQUIZZZzZ bleibt, Datei von außen wird nach _Eingang kopiert, nie überschrieben
do {
    let r = fresh(), aussen = fresh(), fm = FileManager.default
    try! fm.createDirectory(at: aussen, withIntermediateDirectories: true)
    try! fm.createDirectory(at: r.appendingPathComponent("00 SQUIZZZzZe/Dalli"), withIntermediateDirectories: true)
    try! Data("a".utf8).write(to: r.appendingPathComponent("00 SQUIZZZzZe/Dalli/Bild.jpg"))
    try! Data("b".utf8).write(to: aussen.appendingPathComponent("Foto.jpg"))
    check("Finder: innen bleibt", (try? MediaFile.insRoot(r.appendingPathComponent("00 SQUIZZZzZe/Dalli/Bild.jpg"), root: r, eingang: "00 SQUIZZZzZe/_Eingang")) == "00 SQUIZZZzZe/Dalli/Bild.jpg")
    let k1 = try? MediaFile.insRoot(aussen.appendingPathComponent("Foto.jpg"), root: r, eingang: "00 SQUIZZZzZe/_Eingang")
    let k2 = try? MediaFile.insRoot(aussen.appendingPathComponent("Foto.jpg"), root: r, eingang: "00 SQUIZZZzZe/_Eingang")
    check("Finder: außen kopiert", k1 == "00 SQUIZZZzZe/_Eingang/Foto.jpg" && (try? String(contentsOf: r.appendingPathComponent(k1 ?? "x"), encoding: .utf8)) == "b")
    check("Finder: nie überschreiben", k2 == "00 SQUIZZZzZe/_Eingang/Foto 2.jpg" && fm.fileExists(atPath: aussen.appendingPathComponent("Foto.jpg").path))
    try! Data("c".utf8).write(to: aussen.appendingPathComponent("Liste.txt"))
    fails("Finder: andere Dateiart") { _ = try MediaFile.insRoot(aussen.appendingPathComponent("Liste.txt"), root: r, eingang: "00 SQUIZZZzZe/_Eingang") }
}
print("\(n) Prüfungen, \(bad) Fehler")
exit(bad == 0 ? 0 : 1)
