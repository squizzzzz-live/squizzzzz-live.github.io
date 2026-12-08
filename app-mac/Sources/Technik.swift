// Technik: Bildschirme und Tonausgänge des Macs, Leinwand-Fenster auf dem gewählten Bildschirm.
// Die Seite wählt auf ihrer Technikseite; die App setzt das um. Nur Lesen der Geräte und
// Umstellen des Tonausgangs des Macs, sonst nichts an den Systemeinstellungen.

import Cocoa
import WebKit
import CoreAudio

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
final class Leinwand: NSObject, WKNavigationDelegate, WKScriptMessageHandler {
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
        // Filme vom Mac (nur unter ~/Desktop/SQUIZZZzZ) und eine Rückmeldung an das Pult
        cfg.setURLSchemeHandler(MediaHandler(root: ROOT, host: ALLOWED_HOST), forURLScheme: MediaHandler.scheme)
        cfg.userContentController.add(SchwacherHandler(self), name: "sqzlw")
        let w = WKWebView(frame: .zero, configuration: cfg)
        w.navigationDelegate = self
        if #available(macOS 13.3, *) { w.isInspectable = true }
        let eigen = screen != pult
        let win = NSWindow(contentRect: eigen ? screen.frame : NSRect(x: 0, y: 0, width: 960, height: 540),
                           styleMask: eigen ? [.borderless] : [.titled, .closable, .resizable, .miniaturizable],
                           backing: .buffered, defer: false, screen: screen)
        win.isReleasedWhenClosed = false
        win.title = "SQUIZZZzZ Leinwand"
        win.backgroundColor = NSColor(red: 6 / 255, green: 9 / 255, blue: 69 / 255, alpha: 1)
        win.contentView = w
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
        web?.configuration.userContentController.removeScriptMessageHandler(forName: "sqzlw")
        window?.orderOut(nil); window?.close()
        window = nil; web = nil
    }

    /// Befehl an die Leinwand-Seite, z. B. Film abspielen oder stoppen. Die Seite stellt window.sqzLeinwand bereit.
    func sende(_ befehl: [String: Any]) -> Bool {
        guard let web, let data = try? JSONSerialization.data(withJSONObject: befehl), let json = String(data: data, encoding: .utf8) else { return false }
        web.evaluateJavaScript("window.sqzLeinwand && window.sqzLeinwand(\(json))", completionHandler: nil)
        return true
    }

    /// Nur Meldungen der Leinwand-Seite selbst (Hauptrahmen, erlaubte Adresse) gehen ans Pult.
    func userContentController(_ ucc: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame, let u = message.webView?.url, Leinwand.erlaubt(u), let d = message.body as? [String: Any] else { return }
        melde?(d)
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

/// Hält die Leinwand nur schwach, damit WebKit sie nicht festhält (sonst bliebe das Fenster nach dem Schließen im Speicher).
final class SchwacherHandler: NSObject, WKScriptMessageHandler {
    weak var ziel: WKScriptMessageHandler?
    init(_ ziel: WKScriptMessageHandler) { self.ziel = ziel }
    func userContentController(_ ucc: WKUserContentController, didReceive message: WKScriptMessage) { ziel?.userContentController(ucc, didReceive: message) }
}
