// Anleitung „Im Vollbild spielen“: SQUIZZZzZ als App auf den Home-Bildschirm legen. Für Leinwand und Handy.
// Bezeichnungen geprüft am 08.12.2026 in den offiziellen deutschen Hilfeseiten:
//   Apple, iPhone-Handbuch iOS 26/27 „Website in Safari auf dem iPhone in eine App verwandeln“ (Seitenmenü → „Teilen“ →
//   „Zu Home-Bildschirm hinzufügen“ → „Als Web-App öffnen“ → „Hinzufügen“; bei Tablayout „Unten“/„Oben“ direkt „Teilen“),
//   Apple, iPhone-Handbuch iOS 18 (Teilen in der Menüleiste → „Zu Home-Bildschirm hinzufügen“),
//   Google Chrome-Hilfe Android „Web-Apps verwenden“ (Dreipunkt-Menü → „Installieren und Verknüpfung erstellen“ → „Installieren“).

const svg = (inner, fill = false) => `<svg viewBox="0 0 24 24" aria-hidden="true" ${fill ? 'fill="currentColor"' : 'fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"'}>${inner}</svg>`;
export const ICON = {
  seitenmenue: svg(`<path d="M4 7h16M4 12h16M4 17h10"/>`),                                       // Safari ab iOS 26
  teilen: svg(`<path d="M12 3v12M7.5 7.5 12 3l4.5 4.5"/><path d="M8 10.5H6.5A1.5 1.5 0 0 0 5 12v7.5A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5V12a1.5 1.5 0 0 0-1.5-1.5H16"/>`),
  plus: svg(`<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M12 8.5v7M8.5 12h7"/>`),   // „Zu Home-Bildschirm hinzufügen“
  schalter: svg(`<rect x="2.5" y="7" width="19" height="10" rx="5" fill="#3DDC8F" stroke="none"/><circle cx="16.5" cy="12" r="3.6" fill="#fff"/>`, true),
  punkte: svg(`<circle cx="12" cy="5" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="12" cy="19" r="2"/>`, true), // Chrome ⋮
  install: svg(`<rect x="6" y="2.5" width="12" height="19" rx="2.5"/><path d="M12 7.5v7M9 11.5l3 3 3-3M10.5 18.5h3"/>`),
  haken: svg(`<path d="M5 12.5 10 17.5 19 7"/>`),
  iphone: svg(`<rect x="6.5" y="2.5" width="11" height="19" rx="3"/><path d="M10.5 5h3"/>`),
  android: svg(`<path d="M7 10.5a5 5 0 0 1 10 0V17a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1z"/><path d="M8.5 5.5 7.5 4M15.5 5.5l1-1.5"/><circle cx="10" cy="8.6" r=".6" fill="currentColor"/><circle cx="14" cy="8.6" r=".6" fill="currentColor"/>`),
};

export const SCHRITTE = {
  ios26: [
    { icon: "seitenmenue", text: "Unten auf <b>Seitenmenü</b> tippen, dann auf <b>„Teilen“</b>", klein: "Siehst Du unten gleich das Teilen-Symbol, tipp direkt darauf." },
    { icon: "plus", text: "Nach unten scrollen und <b>„Zu Home-Bildschirm hinzufügen“</b> tippen" },
    { icon: "schalter", text: "<b>„Als Web-App öffnen“</b> einschalten, dann <b>„Hinzufügen“</b>" },
  ],
  ios18: [
    { icon: "teilen", text: "Unten auf das <b>Teilen-Symbol</b> tippen" },
    { icon: "plus", text: "Nach unten scrollen und <b>„Zu Home-Bildschirm hinzufügen“</b> tippen" },
    { icon: "haken", text: "<b>„Hinzufügen“</b> tippen" },
  ],
  android: [
    { icon: "punkte", text: "Oben rechts auf das <b>Dreipunkt-Menü</b> tippen" },
    { icon: "install", text: "<b>„Installieren und Verknüpfung erstellen“</b> tippen", klein: "In älterem Chrome heißt es „App installieren“ oder „Zum Startbildschirm hinzufügen“." },
    { icon: "haken", text: "<b>„Installieren“</b> tippen" },
  ],
};

/** Läuft die Seite schon als App vom Home-Bildschirm (ohne Browserleiste)? */
export function istApp() {
  return navigator.standalone === true || ["standalone", "fullscreen", "minimal-ui"].some((m) => matchMedia(`(display-mode: ${m})`).matches);
}

/** Welches Gerät, welcher Browser? Ergebnis: { geraet: "iphone"|"android"|null, weg: "ios26"|"ios18"|"android", fremd: Browsername oder "" } */
export function erkenne(ua = navigator.userAgent) {
  const ipad = /Macintosh/.test(ua) && navigator.maxTouchPoints > 1;
  if (/iPhone|iPod|iPad/.test(ua) || ipad) {
    const fremd = /CriOS/.test(ua) ? "Chrome" : /FxiOS/.test(ua) ? "Firefox" : /EdgiOS/.test(ua) ? "Edge" : /OPiOS|OPT\//.test(ua) ? "Opera" : /GSA\//.test(ua) ? "Google-App" : "";
    // Safari meldet seine eigene Version („Version/26.1“); die iOS-Angabe im Kennwort bleibt ab iOS 26 bei 18 stehen.
    const v = +(ua.match(/Version\/(\d+)/)?.[1] || 0);
    return { geraet: "iphone", weg: fremd || v >= 26 || !v ? "ios26" : "ios18", fremd };
  }
  if (/Android/.test(ua)) {
    const fremd = /SamsungBrowser/.test(ua) ? "Samsung Internet" : /Firefox/.test(ua) ? "Firefox" : /EdgA/.test(ua) ? "Edge" : /OPR\//.test(ua) ? "Opera" : "";
    return { geraet: "android", weg: "android", fremd };
  }
  return { geraet: null, weg: "ios26", fremd: "" };
}

/** Liste der Schritte als HTML (<ol class="vb-schritte">). */
export function schritte(weg) {
  return `<ol class="vb-schritte">${SCHRITTE[weg].map((s, i) => `<li><span class="vb-nr">${i + 1}</span><span class="vb-icon">${ICON[s.icon]}</span><span class="vb-text">${s.text}${s.klein ? `<small>${s.klein}</small>` : ""}</span></li>`).join("")}</ol>`;
}
