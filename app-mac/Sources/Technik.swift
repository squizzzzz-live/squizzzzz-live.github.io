// Technik: Bildschirme und Tonausgänge des Macs, Leinwand-Fenster auf dem gewählten Bildschirm.
// Die Seite wählt auf ihrer Technikseite; die App setzt das um. Nur Lesen der Geräte und
// Umstellen des Tonausgangs des Macs, sonst nichts an den Systemeinstellungen.

import Cocoa
import WebKit
import CoreAudio
import AVFoundation

enum Technik {
    // MARK: Bildschirme

    static func screenID(_ s: NSScreen) -> UInt32 {
        (s.deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as? NSNumber)?.uint32Value ?? 0
    }

    static func screenName(_ s: NSScreen) -> String {
        if #available(macOS 10.15, *) { return s.localizedName }
        return "Bildschirm \(screenID(s))"
    }

    /// Alle angeschlossenen Bildschirme. „haupt“ = der mit der Menüleiste, „pult“ = auf dem das Pult-Fenster steht.
    static func screens(pult: NSScreen?) -> [[String: Any]] {
        NSScreen.screens.enumerated().map { i, s in
            ["id": screenID(s), "name": screenName(s), "haupt": i == 0, "pult": s == pult,
             "breite": Int(s.frame.width * s.backingScaleFactor), "hoehe": Int(s.frame.height * s.backingScaleFactor)]
        }
    }

    /// Bildschirm zur Auswahl: erst nach Kennung, sonst nach Name (die Kennung kann sich nach dem Umstecken ändern).
    static func findScreen(id: UInt32?, name: String?) -> NSScreen? {
        if let id, let s = NSScreen.screens.first(where: { screenID($0) == id }) { return s }
        if let name, let s = NSScreen.screens.first(where: { screenName($0) == name }) { return s }
        return nil
    }

    // MARK: Tonausgänge (CoreAudio)

    static func prop(_ sel: AudioObjectPropertySelector, _ scope: AudioObjectPropertyScope = kAudioObjectPropertyScopeGlobal) -> AudioObjectPropertyAddress {
        AudioObjectPropertyAddress(mSelector: sel, mScope: scope, mElement: kAudioObjectPropertyElementMain)
    }

    static func deviceIDs() -> [AudioDeviceID] {
        var a = prop(kAudioHardwarePropertyDevices), size: UInt32 = 0
        guard AudioObjectGetPropertyDataSize(AudioObjectID(kAudioObjectSystemObject), &a, 0, nil, &size) == noErr else { return [] }
        var ids = [AudioDeviceID](repeating: 0, count: Int(size) / MemoryLayout<AudioDeviceID>.size)
        guard AudioObjectGetPropertyData(AudioObjectID(kAudioObjectSystemObject), &a, 0, nil, &size, &ids) == noErr else { return [] }
        return ids
    }

    static func string(_ id: AudioDeviceID, _ sel: AudioObjectPropertySelector) -> String? {
        var a = prop(sel), size = UInt32(MemoryLayout<CFString?>.size)
        var v: Unmanaged<CFString>?
        guard AudioObjectGetPropertyData(id, &a, 0, nil, &size, &v) == noErr, let s = v?.takeRetainedValue() else { return nil }
        return s as String
    }

    static func hasOutput(_ id: AudioDeviceID) -> Bool {
        var a = prop(kAudioDevicePropertyStreams, kAudioObjectPropertyScopeOutput), size: UInt32 = 0
        return AudioObjectGetPropertyDataSize(id, &a, 0, nil, &size) == noErr && size > 0
    }

    static func transport(_ id: AudioDeviceID) -> String {
        var a = prop(kAudioDevicePropertyTransportType), size = UInt32(MemoryLayout<UInt32>.size), t: UInt32 = 0
        guard AudioObjectGetPropertyData(id, &a, 0, nil, &size, &t) == noErr else { return "" }
        switch t {
        case kAudioDeviceTransportTypeBuiltIn: return "eingebaut"
        case kAudioDeviceTransportTypeBluetooth, kAudioDeviceTransportTypeBluetoothLE: return "Bluetooth"
        case kAudioDeviceTransportTypeUSB: return "USB"
        case kAudioDeviceTransportTypeHDMI, kAudioDeviceTransportTypeDisplayPort: return "Bildschirm"
        case kAudioDeviceTransportTypeAirPlay: return "AirPlay"
        case kAudioDeviceTransportTypeVirtual, kAudioDeviceTransportTypeAggregate: return "virtuell"
        default: return ""
        }
    }

    static func defaultOutput() -> AudioDeviceID {
        var a = prop(kAudioHardwarePropertyDefaultOutputDevice), size = UInt32(MemoryLayout<AudioDeviceID>.size), id: AudioDeviceID = 0
        AudioObjectGetPropertyData(AudioObjectID(kAudioObjectSystemObject), &a, 0, nil, &size, &id)
        return id
    }

    /// Alle Geräte mit Tonausgang, auch gekoppelte Bluetooth-Boxen, sobald sie verbunden sind.
    static func audioOutputs() -> [[String: Any]] {
        let standard = defaultOutput()
        return deviceIDs().filter(hasOutput).compactMap { id in
            guard let uid = string(id, kAudioDevicePropertyDeviceUID), let name = string(id, kAudioObjectPropertyName) else { return nil }
            return ["uid": uid, "name": name, "art": transport(id), "aktiv": id == standard]
        }
    }

    /// Stellt den Tonausgang des Macs um (wie in Systemeinstellungen › Ton). Gilt für alle Programme.
    static func setOutput(uid: String) throws -> String {
        guard let id = deviceIDs().filter(hasOutput).first(where: { string($0, kAudioDevicePropertyDeviceUID) == uid }) else {
            throw StoreError("Dieser Lautsprecher ist gerade nicht verbunden.")
        }
        var dev = id
        for sel in [kAudioHardwarePropertyDefaultOutputDevice, kAudioHardwarePropertyDefaultSystemOutputDevice] {
            var a = prop(sel)
            let r = AudioObjectSetPropertyData(AudioObjectID(kAudioObjectSystemObject), &a, 0, nil, UInt32(MemoryLayout<AudioDeviceID>.size), &dev)
            if r != noErr && sel == kAudioHardwarePropertyDefaultOutputDevice { throw StoreError("Tonausgang ließ sich nicht umstellen (\(r)).") }
        }
        return string(id, kAudioObjectPropertyName) ?? uid
    }
}

// MARK: - Leinwand-Fenster

/// Zweites Fenster mit der Leinwand-Seite. Auf einem eigenen Bildschirm randlos und bildschirmfüllend,
/// auf dem Bildschirm des Pults als normales Fenster (zum Ausprobieren, sonst verdeckt es das Pult).
/// Eigener, flüchtiger Datenspeicher: Die Leinwand meldet sich anonym an und darf die Anmeldung des Pults nicht ersetzen.
final class Leinwand: NSObject, WKNavigationDelegate, NSWindowDelegate {
    var window: NSWindow?
    var web: WKWebView?
    /// Meldungen der Leinwand an das Pult (z. B. „Film zu Ende“). Setzt die Brücke.
    var melde: (([String: Any]) -> Void)?
    /// Hält die Maus vom Leinwand-Bildschirm fern, solange die Leinwand dort offen ist.
    private let wand = MausWand()

    static func erlaubt(_ u: URL) -> Bool {
        u.scheme == "https" && u.host == ALLOWED_HOST && (u.path == "/app/leinwand" || u.path.hasPrefix("/app/leinwand/"))  // URL.path lässt den Schrägstrich am Ende weg
    }

    func open(url: URL, on screen: NSScreen, pult: NSScreen?) {
        close()
        let cfg = WKWebViewConfiguration()
        cfg.websiteDataStore = .nonPersistent()
        cfg.mediaTypesRequiringUserActionForPlayback = []
        let w = WKWebView(frame: .zero, configuration: cfg)
        w.navigationDelegate = self
        if #available(macOS 13.3, *) { w.isInspectable = true }
        let eigen = screen != pult
        let win = NSWindow(contentRect: eigen ? screen.frame : NSRect(x: 0, y: 0, width: 960, height: 540),
                           styleMask: eigen ? [.borderless] : [.titled, .closable, .resizable, .miniaturizable],
                           backing: .buffered, defer: false, screen: screen)
        win.isReleasedWhenClosed = false
        win.title = "SQUIZZZzZ Leinwand"
        win.delegate = self
        win.backgroundColor = NSColor(red: 6 / 255, green: 9 / 255, blue: 69 / 255, alpha: 1)
        // Unten die Leinwand-Seite, darüber (nur während eines Films) die Filmebene
        let box = NSView(frame: NSRect(origin: .zero, size: win.contentRect(forFrameRect: win.frame).size))
        w.frame = box.bounds; w.autoresizingMask = [.width, .height]; box.addSubview(w)
        win.contentView = box
        if eigen {
            win.setFrame(screen.frame, display: true)
            win.collectionBehavior = [.canJoinAllSpaces, .fullScreenNone]
        } else {
            let f = screen.visibleFrame
            win.setFrameOrigin(NSPoint(x: f.maxX - 980, y: f.minY + 20))
        }
        win.orderFront(nil)
        w.load(URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData))
        window = win; web = w
        if eigen { wand.an(leinwand: win) }
    }

    var offen: Bool { window?.isVisible == true }

    func close() {
        wand.aus()
        filmWeg()
        window?.delegate = nil
        window?.orderOut(nil); window?.close()
        window = nil; web = nil
    }

    /// Fenster zu (nur auf dem Bildschirm des Pults möglich): Film weg, dem Pult melden.
    func windowWillClose(_ n: Notification) {
        guard (n.object as? NSWindow) === window else { return }
        wand.aus(); filmWeg(); window = nil; web = nil
        melde?(["art": "zu"])
    }

    // MARK: Filme
    // Filme spielt macOS selbst (AVPlayer) als Ebene über der Seite. WebKit hält Filme aus dem eigenen
    // Dateiweg (sqz-media) bei 0:00 an; mit AVPlayer laufen auch große Dateien flüssig wie in QuickTime.
    private var filmEbene: NSView?, player: AVPlayer?, filmId: String?
    private var statusBeob: NSKeyValueObservation?, endeBeob: Any?, startZeit: DispatchWorkItem?, zeitBeob: Any?
    /// Lautstärke der Filme (0 bis 1, 1 = wie in der Datei). Gilt für alle weiteren Filme und bleibt gespeichert.
    var lautstaerke: Float = (UserDefaults.standard.object(forKey: "filmLautstaerke") as? NSNumber)?.floatValue ?? 1

    /// Zeit, Länge, Pause und Lautstärke des laufenden Films
    private func stand() -> [String: Any] {
        guard let p = player, let id = filmId else { return ["art": "zeit", "laut": lautstaerke, "tonLaut": tonLautstaerke] }
        let t = p.currentTime().seconds, d = p.currentItem?.duration.seconds ?? 0
        return ["art": "zeit", "id": id, "t": t.isFinite ? t : 0, "d": d.isFinite ? d : 0, "pause": p.rate == 0, "laut": lautstaerke, "tonLaut": tonLautstaerke]
    }

    /// Eingriffe aus dem Pult: pause, spiel, zurueck (10 s), leiser, lauter. Antwortet mit dem neuen Stand.
    func steuer(_ was: String) -> [String: Any] {
        switch was {
        case "pause": player?.pause()
        case "spiel": player?.play()
        case "zurueck":
            if let p = player { p.seek(to: CMTime(seconds: max(0, p.currentTime().seconds - 10), preferredTimescale: 600)) }
        case "leiser", "lauter":
            let neu = (lautstaerke * 10 + (was == "lauter" ? 1 : -1)).rounded() / 10
            lautstaerke = min(1, max(0, neu)); player?.volume = lautstaerke
            UserDefaults.standard.set(lautstaerke, forKey: "filmLautstaerke")
        case "tonLeiser", "tonLauter":
            let neu = (tonLautstaerke * 10 + (was == "tonLauter" ? 1 : -1)).rounded() / 10
            tonLautstaerke = min(1, max(0, neu)); for p in toene { p.volume = tonLautstaerke }
            UserDefaults.standard.set(tonLautstaerke, forKey: "tonLautstaerke")
        case "springe":
            if let p = player, let zu = sprungZiel {
                let d = p.currentItem?.duration.seconds ?? 0
                p.seek(to: CMTime(seconds: max(0, d.isFinite && d > 0 ? min(zu, d - 0.1) : zu), preferredTimescale: 600), toleranceBefore: .zero, toleranceAfter: .zero)
            }
        default: break
        }
        return stand()
    }
    // MARK: Töne (Jingles, Korrekt/Falsch, Buzzernamen): nur Ton, kein Bild, auch ohne offene Leinwand.
    private var toene: [AVPlayer] = []
    /// Eigener Regler für Töne (Jingles, Korrekt/Falsch, Buzzernamen), getrennt von den Filmen: kleines Mischpult im Pult.
    var tonLautstaerke: Float = (UserDefaults.standard.object(forKey: "tonLautstaerke") as? NSNumber)?.floatValue ?? 1
    private let stimme = AVSpeechSynthesizer()

    // Vorbereitet beim Start der Show: Töne liegen fertig geladen im Speicher, fehlende Namen sind schon
    // mit der Computerstimme als Datei erzeugt. Dann erklingt ein Name sofort beim Buzz (vorher spürbar verzögert).
    private var bereit: [String: AVAudioPlayer] = [:], gesprochen: [String: AVAudioPlayer] = [:]
    private let schreiber = AVSpeechSynthesizer()
    private var schreibPuffer: [AVAudioPCMBuffer] = []

    func vorbereiten(dateien: [URL], namen: [String]) {
        for d in dateien where bereit[d.path] == nil {
            if let p = try? AVAudioPlayer(contentsOf: d) { p.prepareToPlay(); bereit[d.path] = p }
        }
        let ordner = FileManager.default.temporaryDirectory.appendingPathComponent("sqz-stimme", isDirectory: true)
        try? FileManager.default.createDirectory(at: ordner, withIntermediateDirectories: true)
        for n in namen where gesprochen[n] == nil { schreibe(n, nach: ordner) }
    }

    private func utterance(_ text: String, laut: Float) -> AVSpeechUtterance {
        let u = AVSpeechUtterance(string: text)
        u.voice = AVSpeechSynthesisVoice(language: "de-DE"); u.volume = laut; u.rate = AVSpeechUtteranceDefaultSpeechRate * 0.95
        return u
    }

    private func schreibe(_ name: String, nach ordner: URL) {
        let ziel = ordner.appendingPathComponent(name.replacingOccurrences(of: "/", with: "-") + ".caf")
        var datei: AVAudioFile?
        schreiber.write(utterance(name, laut: 1)) { [weak self] puffer in
            guard let pcm = puffer as? AVAudioPCMBuffer else { return }
            if pcm.frameLength == 0 {   // fertig
                datei = nil
                DispatchQueue.main.async {
                    if let p = try? AVAudioPlayer(contentsOf: ziel) { p.prepareToPlay(); self?.gesprochen[name] = p }
                }
                return
            }
            if datei == nil { try? FileManager.default.removeItem(at: ziel); datei = try? AVAudioFile(forWriting: ziel, settings: pcm.format.settings, commonFormat: pcm.format.commonFormat, interleaved: pcm.format.isInterleaved) }
            try? datei?.write(from: pcm)
        }
    }

    private func spiele(_ p: AVAudioPlayer) { p.stop(); p.currentTime = 0; p.volume = tonLautstaerke; p.play() }

    /// Tondatei abspielen (Lautstärke „Töne“). Mehrere dürfen sich überlappen.
    func ton(_ datei: URL) {
        if let p = bereit[datei.path] { spiele(p); return }
        let p = AVPlayer(url: datei); p.volume = tonLautstaerke
        toene.append(p)
        var beob: Any?
        beob = NotificationCenter.default.addObserver(forName: .AVPlayerItemDidPlayToEndTime, object: p.currentItem, queue: .main) { [weak self] _ in
            self?.toene.removeAll { $0 === p }; if let b = beob { NotificationCenter.default.removeObserver(b) }
        }
        p.play()
    }

    /// Countdown-Ton (Timer_10): genau einer auf einmal, ab einer Stelle (Sekunden), damit er bei 0 endet; tonStopp beendet ihn.
    private var timerTon: AVAudioPlayer?
    func timer(_ datei: URL, ab: Double) {
        timerTon?.stop(); timerTon = nil
        guard let p = try? AVAudioPlayer(contentsOf: datei) else { ton(datei); return }
        p.volume = tonLautstaerke; p.currentTime = max(0, min(ab, p.duration - 0.05)); p.prepareToPlay(); p.play(); timerTon = p
    }
    func timerStopp() { timerTon?.stop(); timerTon = nil }

    /// Ersatz für fehlende Buzzernamen: die Computerstimme spricht den Namen (deutsche Stimme).
    func sprich(_ text: String) {
        if let p = gesprochen[text] { spiele(p); return }
        stimme.speak(utterance(text, laut: tonLautstaerke))
    }

    /// Ziel für „springe“ in Sekunden (setzt die Brücke vor dem Aufruf).
    var sprungZiel: Double?

    /// Bild (z. B. Auflösung) statt Film: weich einblenden und stehen lassen, bis filmAus kommt.
    func bild(_ datei: URL, id: String) {
        filmWeg()
        guard let box = window?.contentView, let img = NSImage(contentsOf: datei) else {
            melde?(["art": "fehler", "id": id, "text": "Das Bild lässt sich nicht öffnen."]); return
        }
        let v = NSView(frame: box.bounds); v.autoresizingMask = [.width, .height]; v.wantsLayer = true
        v.layer?.backgroundColor = NSColor.black.cgColor
        let iv = NSImageView(frame: v.bounds); iv.image = img; iv.imageScaling = .scaleProportionallyUpOrDown
        iv.autoresizingMask = [.width, .height]; v.addSubview(iv); v.alphaValue = 0
        box.addSubview(v, positioned: .above, relativeTo: nil)
        filmEbene = v; filmId = id
        NSAnimationContext.runAnimationGroup { c in c.duration = 1.2; v.animator().alphaValue = 1 }
        melde?(["art": "laeuft", "id": id, "bild": true])
    }

    /// Weich zum ersten Bild einblenden, nach 1,7 s abspielen. Meldet „laeuft“, „ende“ oder „fehler“ mit der id.
    /// halten: am Ende auf dem letzten Bild stehen bleiben (Clips in Runden), sonst ins Grundbild zurück.
    func film(_ datei: URL, id: String, halten: Bool = false) {
        filmWeg()
        guard let box = window?.contentView else { return }
        let item = AVPlayerItem(url: datei), p = AVPlayer(playerItem: item)
        p.actionAtItemEnd = .pause; p.volume = lautstaerke
        let v = NSView(frame: box.bounds); v.autoresizingMask = [.width, .height]; v.wantsLayer = true
        v.layer?.backgroundColor = NSColor.black.cgColor
        let pl = AVPlayerLayer(player: p); pl.frame = v.bounds; pl.videoGravity = .resizeAspect
        pl.autoresizingMask = [.layerWidthSizable, .layerHeightSizable]; pl.backgroundColor = NSColor.black.cgColor
        v.layer?.addSublayer(pl); v.alphaValue = 0
        box.addSubview(v, positioned: .above, relativeTo: nil)
        filmEbene = v; player = p; filmId = id
        zeitBeob = p.addPeriodicTimeObserver(forInterval: CMTime(seconds: 0.5, preferredTimescale: 600), queue: .main) { [weak self] _ in
            guard let self, self.filmId == id else { return }
            self.melde?(self.stand())
        }
        statusBeob = item.observe(\.status, options: [.new]) { [weak self] it, _ in
            DispatchQueue.main.async { self?.filmStatus(it, id) }
        }
        endeBeob = NotificationCenter.default.addObserver(forName: .AVPlayerItemDidPlayToEndTime, object: item, queue: .main) { [weak self] _ in
            guard let self, self.filmId == id else { return }
            self.melde?(["art": "ende", "id": id]); if !halten { self.filmAus() }
        }
    }

    private func filmStatus(_ item: AVPlayerItem, _ id: String) {
        guard filmId == id, let v = filmEbene else { return }
        switch item.status {
        case .readyToPlay:
            statusBeob = nil
            NSAnimationContext.runAnimationGroup { c in c.duration = 1.6; v.animator().alphaValue = 1 }
            let los = DispatchWorkItem { [weak self] in
                guard let self, self.filmId == id else { return }
                self.player?.play(); self.melde?(["art": "laeuft", "id": id])
                // Steht der Film nach 3 s noch bei 0:00, hängt fast immer der Ton des Macs (Filme laufen im Takt der Tonkarte)
                DispatchQueue.main.asyncAfter(deadline: .now() + 3) { [weak self] in
                    guard let self, self.filmId == id, let p = self.player, p.rate > 0, p.currentTime().seconds < 0.2 else { return }
                    self.melde?(["art": "fehler", "id": id, "text": "Der Film steht bei 0:00. Meist hängt der Ton des Macs: unter Technik einen anderen Tonausgang wählen oder den Mac neu starten."])
                    self.filmAus()
                }
            }
            startZeit = los
            DispatchQueue.main.asyncAfter(deadline: .now() + 1.7, execute: los)
        case .failed:
            melde?(["art": "fehler", "id": id, "text": item.error?.localizedDescription ?? "Der Film lässt sich nicht abspielen."])
            filmAus()
        default: break
        }
    }

    /// Film weich ausblenden, danach ist die Leinwand-Seite wieder zu sehen. Nach dem Filmende 1,6 s;
    /// beim Abbrechen (Stopp, WEITER) 4 s, und der Ton wird in derselben Zeit langsam leiser statt abzureißen.
    func filmAus(dauer: Double = 1.6) {
        guard let v = filmEbene else { return }
        let p = player, start = p?.volume ?? 0
        aufraeumen()
        NSAnimationContext.runAnimationGroup({ c in c.duration = dauer; c.timingFunction = CAMediaTimingFunction(name: .easeInEaseOut); v.animator().alphaValue = 0 }, completionHandler: {
            p?.pause(); v.removeFromSuperview()
        })
        // Ton: 30 Schritte je Sekunde, gehörrichtig (quadratisch) zum Schluss hin leiser
        guard let p, start > 0, p.rate != 0 else { return }
        let beginn = Date()
        Timer.scheduledTimer(withTimeInterval: 1.0 / 30, repeats: true) { tm in
            let x = min(1, Date().timeIntervalSince(beginn) / dauer)
            p.volume = start * Float((1 - x) * (1 - x))
            if x >= 1 { tm.invalidate(); p.pause() }
        }
    }

    /// Sofort weg, ohne Blende (neuer Film, Fenster zu).
    private func filmWeg() {
        player?.pause(); filmEbene?.removeFromSuperview(); aufraeumen()
    }

    private func aufraeumen() {
        startZeit?.cancel(); startZeit = nil; statusBeob = nil
        if let z = zeitBeob { player?.removeTimeObserver(z) }
        zeitBeob = nil
        if let e = endeBeob { NotificationCenter.default.removeObserver(e) }
        endeBeob = nil; filmEbene = nil; player = nil; filmId = nil
    }

    // Nur die Leinwand-Seite und Firebase; alles andere wird nicht geöffnet.
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let u = action.request.url, let h = u.host else { decisionHandler(.allow); return }
        let ok = Leinwand.erlaubt(u) || action.targetFrame?.isMainFrame == false || h.hasSuffix(".googleapis.com")
            || h.hasSuffix(".gstatic.com") || h.hasSuffix(".firebaseio.com") || h.hasSuffix(".firebasedatabase.app") || h.hasSuffix(".firebaseapp.com")
        decisionHandler(ok ? .allow : .cancel)
    }
}

/// Mauswand: Die Leinwand ist nur zum Anschauen da. Läuft die Maus auf ihren Bildschirm, setzt die App sie an die
/// letzte Stelle davor zurück und zeigt oben in der Ecke kurz, wie es doch geht: ⌥ gedrückt halten.
/// Lässt man ⌥ auf der Leinwand los, springt die Maus bei der nächsten Bewegung zurück. Braucht keine Erlaubnis von macOS.
final class MausWand {
    private weak var leinwand: NSWindow?
    private var global: Any?, lokal: Any?
    private var zuletzt: NSPoint?
    private var hinweis: NSPanel?, weg: DispatchWorkItem?

    func an(leinwand w: NSWindow) {
        aus(); leinwand = w; zuletzt = nil
        // Nach dem Zurücksetzen soll die Maus sofort weiter folgen (macOS hält sie sonst kurz fest)
        CGEventSource(stateID: .combinedSessionState)?.localEventsSuppressionInterval = 0
        let maske: NSEvent.EventTypeMask = [.mouseMoved, .leftMouseDragged, .rightMouseDragged, .otherMouseDragged]
        global = NSEvent.addGlobalMonitorForEvents(matching: maske) { [weak self] _ in self?.pruefe() }
        lokal = NSEvent.addLocalMonitorForEvents(matching: maske) { [weak self] e in self?.pruefe(); return e }
    }

    func aus() {
        if let g = global { NSEvent.removeMonitor(g) }
        if let l = lokal { NSEvent.removeMonitor(l) }
        global = nil; lokal = nil; leinwand = nil; zuletzt = nil
        weg?.cancel(); hinweis?.orderOut(nil); hinweis = nil
    }

    private func pruefe() {
        guard let feld = leinwand?.screen?.frame ?? leinwand?.frame else { return }
        let p = NSEvent.mouseLocation
        guard feld.contains(p) else { zuletzt = p; return }
        if NSEvent.modifierFlags.contains(.option) { return }
        // Zurück an die letzte Stelle vor der Leinwand (sonst in die Mitte des Hauptbildschirms)
        guard let haupt = NSScreen.screens.first else { return }
        let ziel = zuletzt ?? NSPoint(x: haupt.frame.midX, y: haupt.frame.midY)
        CGWarpMouseCursorPosition(CGPoint(x: ziel.x, y: haupt.frame.maxY - ziel.y))   // Quartz zählt von oben
        CGAssociateMouseAndMouseCursorPosition(1)
        zeigeHinweis(bei: ziel, leinwand: feld)
    }

    /// Kleines Fenster oben in der Ecke des Bildschirms, auf dem die Maus ist, auf der Seite zur Leinwand.
    private func zeigeHinweis(bei p: NSPoint, leinwand feld: NSRect) {
        guard let scr = NSScreen.screens.first(where: { $0.frame.contains(p) }) ?? NSScreen.main else { return }
        let panel = hinweis ?? baueHinweis()
        hinweis = panel
        let f = scr.visibleFrame, gr = panel.frame.size
        let rechts = feld.midX >= scr.frame.midX
        panel.setFrameOrigin(NSPoint(x: rechts ? f.maxX - gr.width - 16 : f.minX + 16, y: f.maxY - gr.height - 16))
        if !panel.isVisible { panel.alphaValue = 0; panel.orderFrontRegardless(); NSAnimationContext.runAnimationGroup { c in c.duration = 0.25; panel.animator().alphaValue = 1 } }
        weg?.cancel()
        let w = DispatchWorkItem { [weak self] in
            guard let pnl = self?.hinweis else { return }
            NSAnimationContext.runAnimationGroup({ c in c.duration = 0.6; pnl.animator().alphaValue = 0 }, completionHandler: { pnl.orderOut(nil) })
        }
        weg = w
        DispatchQueue.main.asyncAfter(deadline: .now() + 5, execute: w)
    }

    /// Hinweis sofort ausblenden (Kreuz oder Klick irgendwo auf den Hinweis, Martin 14.12.2026)
    private func schliesseHinweis() {
        weg?.cancel(); weg = nil
        guard let pnl = hinweis, pnl.isVisible else { return }
        NSAnimationContext.runAnimationGroup({ c in c.duration = 0.15; pnl.animator().alphaValue = 0 }, completionHandler: { pnl.orderOut(nil) })
    }

    private func baueHinweis() -> NSPanel {
        // Höher als früher, damit beide Sätze umbrechen statt abgeschnitten zu werden (Martin, 14.12.2026)
        let breite: CGFloat = 360, hoehe: CGFloat = 104
        let p = NSPanel(contentRect: NSRect(x: 0, y: 0, width: breite, height: hoehe), styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: false)
        p.level = .statusBar; p.isOpaque = false; p.backgroundColor = .clear; p.hasShadow = true
        p.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary]; p.isReleasedWhenClosed = false
        // Klickbar: das Kreuz oben rechts oder ein Klick irgendwo auf den Hinweis schließt ihn sofort
        let box = KlickWeg(frame: NSRect(x: 0, y: 0, width: breite, height: hoehe)) { [weak self] in self?.schliesseHinweis() }
        box.wantsLayer = true
        box.layer?.backgroundColor = NSColor(red: 6 / 255, green: 9 / 255, blue: 69 / 255, alpha: 0.96).cgColor
        box.layer?.cornerRadius = 14; box.layer?.borderWidth = 1; box.layer?.borderColor = NSColor(white: 1, alpha: 0.18).cgColor
        let taste = NSTextField(labelWithString: "⌥")
        taste.font = .systemFont(ofSize: 30, weight: .semibold); taste.textColor = NSColor(red: 1, green: 140 / 255, blue: 0, alpha: 1)
        taste.frame = NSRect(x: 14, y: (hoehe - 38) / 2, width: 40, height: 38); taste.alignment = .center
        let oben = NSTextField(wrappingLabelWithString: "Die Maus bleibt hier, nicht auf der Leinwand.")
        oben.font = .systemFont(ofSize: 13, weight: .semibold); oben.textColor = .white
        oben.frame = NSRect(x: 62, y: 50, width: breite - 62 - 44, height: 38)
        let unten = NSTextField(wrappingLabelWithString: "Doch hinüber: ⌥ (Option) gedrückt halten.")
        unten.font = .systemFont(ofSize: 13); unten.textColor = NSColor(white: 1, alpha: 0.78)
        unten.frame = NSRect(x: 62, y: 12, width: breite - 62 - 44, height: 36)
        let kreuz = NSTextField(labelWithString: "✕")
        kreuz.font = .systemFont(ofSize: 15, weight: .bold); kreuz.textColor = NSColor(white: 1, alpha: 0.85); kreuz.alignment = .center
        kreuz.frame = NSRect(x: breite - 38, y: hoehe - 34, width: 26, height: 22)
        kreuz.toolTip = "Hinweis schließen"; kreuz.setAccessibilityLabel("Hinweis schließen")
        for v in [taste, oben, unten, kreuz] { box.addSubview(v) }
        p.contentView = box
        return p
    }
}

/// Fläche des Mauswand-Hinweises: nimmt jeden Klick selbst an (auch ohne aktives Fenster) und ruft dann `klick`.
final class KlickWeg: NSView {
    private let klick: () -> Void
    init(frame: NSRect, klick: @escaping () -> Void) { self.klick = klick; super.init(frame: frame) }
    required init?(coder: NSCoder) { fatalError("init(coder:) wird nicht benutzt") }
    override func hitTest(_ point: NSPoint) -> NSView? { frame.contains(point) ? self : nil }
    override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }
    override func mouseDown(with event: NSEvent) { klick() }
    override func resetCursorRects() { addCursorRect(bounds, cursor: .pointingHand) }
}

/// Letztes Bild eines Clips als JPEG (Auflösungsbild aus dem Clip, Martin 14.12.2026). Läuft im Hintergrund.
enum ClipBild {
    static func letztes(_ datei: URL, fertig: @escaping (String?, String?) -> Void) {
        DispatchQueue.global(qos: .userInitiated).async {
            let asset = AVURLAsset(url: datei)
            let gen = AVAssetImageGenerator(asset: asset)
            gen.appliesPreferredTrackTransform = true
            gen.requestedTimeToleranceBefore = CMTime(seconds: 0.5, preferredTimescale: 600)
            gen.requestedTimeToleranceAfter = .zero
            let dauer = CMTimeGetSeconds(asset.duration)
            guard dauer.isFinite, dauer > 0 else { DispatchQueue.main.async { fertig(nil, "Der Clip hat keine Länge.") }; return }
            var bild: CGImage?
            for zurueck in [0.04, 0.2, 0.5, 1.0] where bild == nil {
                bild = try? gen.copyCGImage(at: CMTime(seconds: max(0, dauer - zurueck), preferredTimescale: 600), actualTime: nil)
            }
            melde(bild, fertig)
        }
    }
    /// Bild genau an der Stelle `zeit` (Sekunden). Erst ohne Spielraum, damit es das Bild ist, das Martin im Player gesehen hat.
    static func an(_ datei: URL, zeit: Double, fertig: @escaping (String?, String?) -> Void) {
        DispatchQueue.global(qos: .userInitiated).async {
            let asset = AVURLAsset(url: datei)
            let gen = AVAssetImageGenerator(asset: asset)
            gen.appliesPreferredTrackTransform = true
            var bild: CGImage?
            for spiel in [0.0, 0.05, 0.25] where bild == nil {
                gen.requestedTimeToleranceBefore = CMTime(seconds: spiel, preferredTimescale: 600)
                gen.requestedTimeToleranceAfter = CMTime(seconds: spiel, preferredTimescale: 600)
                bild = try? gen.copyCGImage(at: CMTime(seconds: max(0, zeit), preferredTimescale: 600), actualTime: nil)
            }
            melde(bild, fertig)
        }
    }
    private static func melde(_ bild: CGImage?, _ fertig: @escaping (String?, String?) -> Void) {
        guard let b = bild, let jpg = NSBitmapImageRep(cgImage: b).representation(using: .jpeg, properties: [.compressionFactor: 0.88]) else {
            DispatchQueue.main.async { fertig(nil, "Aus dem Clip lässt sich kein Bild holen.") }; return
        }
        let data = "data:image/jpeg;base64," + jpg.base64EncodedString()
        DispatchQueue.main.async { fertig(data, nil) }
    }
}
