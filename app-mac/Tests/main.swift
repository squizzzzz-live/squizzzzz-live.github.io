// Test für Store.swift in einem Wegwerf-Ordner. Start: bash mac/Tests/run.sh
import Foundation

let args = CommandLine.arguments
func json(_ n: Int, _ pad: Int = 0) -> String { "{\"n\":\(n),\"pad\":\"\(String(repeating: "x", count: pad))\"}" }

// Kindprozess: schreibt und tötet sich an der genannten Stelle selbst (harter Abbruch).
if args.count >= 5, args[1] == "abbruch" {
    let s = Store(root: URL(fileURLWithPath: args[2]))
    var left = Int(args[4])!   // 1 = beim Sichern der alten Fassung, 2 = bei der neuen Datei
    s.checkpoint = { if $0 == args[3] { left -= 1; if left == 0 { kill(getpid(), SIGKILL) } } }
    let cur = try s.read("Spiel/Fragen/F0001.json")!
    _ = try s.write("Spiel/Fragen/F0001.json", text: json(2, 200_000), base: cur.sha)
    exit(0)
}
// Kindprozess: zählt 40-mal hoch, alle gleichzeitig.
if args.count >= 3, args[1] == "zaehlen" {
    let s = Store(root: URL(fileURLWithPath: args[2]))
    var ok = 0
    while ok < 40 {
        let c = try s.read("Spiel/Zähler.json")!
        let n = (try JSONSerialization.jsonObject(with: Data(c.text.utf8)) as! [String: Any])["n"] as! Int
        if case .written = try s.write("Spiel/Zähler.json", text: json(n + 1), base: c.sha) { ok += 1 }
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
let P = "Spiel/Fragen/F0001.json"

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
    let f = root.appendingPathComponent("_Versionen/\(P)/\(try s.versions(P)[0].id)")
    try Data("{\"n\":666}".utf8).write(to: f)
    fails("beschädigte Fassung erkannt") { _ = try s.readVersion(P, try s.versions(P)[0].id) }
    check("Umlaute", isWritten(try s.write("Dalli-SQUIZZZzZ/Blöcke/Größe & Co.json", text: json(1), base: "")))
    let zerlegt = "Dalli-SQUIZZZzZ/Blöcke/Größe & Co.json".decomposedStringWithCanonicalMapping
    check("Umlaute anders geschrieben, gleiche Datei", try s.read(zerlegt)?.text == json(1))
}

// 2 Was nicht gehen darf
do {
    let root = fresh(), s = Store(root: root)
    for p in ["", "F.json", "/a/b.json", "../a/b.json", "a/../../b.json", "a/./b.json", "a//b.json", ".a/b.json", "a/.b.json", "a/b.txt", "a/b.mp4", "a/b",
              "_Versionen/a/b.json", "_versionen/a/b.json", "a:b/c.json", "a/b\n.json", "a/b\0.json", "a\\b/c.json", " a/b.json", "a/b/c/d/e/f.json", "a/\(String(repeating: "x", count: 250)).json"] {
        fails("Pfad „\(p.debugDescription)“") { _ = try s.write(p, text: json(1), base: "") }
        fails("Lesen „\(p.debugDescription)“") { _ = try s.read(p) }
    }
    for t in ["", "kein json", "[1]", "{\"a\":", "3"] { fails("Inhalt \(t)") { _ = try s.write(P, text: t, base: "") } }
    fails("zu groß") { _ = try s.write(P, text: json(1, Store.maxBytes), base: "") }
    for id in ["../../x.json", "x", "2026-11-29T10-00-00-000-abcdef01.json/../y.json"] { fails("Fassung \(id)") { _ = try s.readVersion(P, id) } }
    // Verknüpfungen nach draußen
    let fm = FileManager.default, out = root.deletingLastPathComponent().appendingPathComponent("draußen")
    try fm.createDirectory(at: out, withIntermediateDirectories: true); try fm.createDirectory(at: root, withIntermediateDirectories: true)
    try Data(json(7).utf8).write(to: out.appendingPathComponent("z.json"))
    try fm.createSymbolicLink(at: root.appendingPathComponent("Link"), withDestinationURL: out)
    try fm.createDirectory(at: root.appendingPathComponent("Echt"), withIntermediateDirectories: true)
    try fm.createSymbolicLink(at: root.appendingPathComponent("Echt/z.json"), withDestinationURL: out.appendingPathComponent("z.json"))
    fails("Ordner-Verknüpfung") { _ = try s.write("Link/neu.json", text: json(1), base: "") }
    fails("Datei-Verknüpfung schreiben") { _ = try s.write("Echt/z.json", text: json(1), base: "") }
    fails("Datei-Verknüpfung lesen") { _ = try s.read("Echt/z.json") }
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
    _ = try s.write("Spiel/Zähler.json", text: json(0), base: "")
    let ps = (0..<4).map { _ in run(["zaehlen", root.path]) }; ps.forEach { $0.waitUntilExit() }
    check("4 × 40 gleichzeitig", try s.read("Spiel/Zähler.json")!.text == json(160))
    check("jede Fassung da", try s.versions("Spiel/Zähler.json").count == 160)
}

// 5 Platte nicht beschreibbar: Fehler, alter Stand bleibt
do {
    let root = fresh(), s = Store(root: root)
    _ = try s.write(P, text: json(1), base: "")
    let dir = root.appendingPathComponent("Spiel/Fragen").path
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
    let alte = try fm.contentsOfDirectory(atPath: root.appendingPathComponent("_Versionen/" + M).path)
    check("alte Datei gesichert", try alte.count == 1 && Store.fileSha(root.appendingPathComponent("_Versionen/\(M)/\(alte[0])")) == Store.fileSha(a))
    try Data(repeating: 9, count: 10).write(to: ziel)
    check("Original bleibt bei Änderung der Kopie", try Data(contentsOf: b).count == 9_000_000)
    check("keine Zwischendateien", try fm.contentsOfDirectory(atPath: ziel.deletingLastPathComponent().path) == ["F0001 Clip.mp4"])
    for p in ["Spiel/Medien/F.mov", "Spiel/Medien/F.json", "Spiel/Medien/F.sh", "../x.mp4", "_Versionen/a/x.mp4", "x.mp4"] { fails("Ziel \(p)") { _ = try s.adopt(a, to: p, base: "") } }
    fails("Original fehlt") { _ = try s.adopt(alt.appendingPathComponent("weg.mp4"), to: "S/a.mp4", base: "") }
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
    for p in ["", "/etc/hosts", "../x.mp4", "alt/../../../x.mp4", "alt", "alt/raus.mp4", "alt/nix.mp4", "00 Spiele/_System/.sperre"] { check("Quelle gesperrt \(p)", MediaFile.resolve(p, root: basis) == nil) }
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
print("\(n) Prüfungen, \(bad) Fehler")
exit(bad == 0 ? 0 : 1)
