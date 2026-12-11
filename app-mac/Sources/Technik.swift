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
    }

    var offen: Bool { window?.isVisible == true }

    func close() {
        filmWeg()
        window?.delegate = nil
        window?.orderOut(nil); window?.close()
        window = nil; web = nil
    }

    /// Fenster zu (nur auf dem Bildschirm des Pults möglich): Film weg, dem Pult melden.
    func windowWillClose(_ n: Notification) {
        guard (n.object as? NSWindow) === window else { return }
        filmWeg(); window = nil; web = nil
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
        guard let p = player, let id = filmId else { return ["art": "zeit", "laut": lautstaerke] }
        let t = p.currentTime().seconds, d = p.currentItem?.duration.seconds ?? 0
        return ["art": "zeit", "id": id, "t": t.isFinite ? t : 0, "d": d.isFinite ? d : 0, "pause": p.rate == 0, "laut": lautstaerke]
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
        default: break
        }
        return stand()
    }

    /// Weich zum ersten Bild einblenden, nach 1,7 s abspielen. Meldet „laeuft“, „ende“ oder „fehler“ mit der id.
    func film(_ datei: URL, id: String) {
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
            self.melde?(["art": "ende", "id": id]); self.filmAus()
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

    /// Film weich ausblenden (1,6 s), danach ist die Leinwand-Seite wieder zu sehen.
    func filmAus() {
        guard let v = filmEbene else { return }
        let p = player
        aufraeumen()
        NSAnimationContext.runAnimationGroup({ c in c.duration = 1.6; v.animator().alphaValue = 0 }, completionHandler: {
            p?.pause(); v.removeFromSuperview()
        })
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
