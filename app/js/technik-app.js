// Bereich „Technik“: wohin Leinwand und Ton gehen, WLAN für den QR-Code auf der Leinwand. Später kommt mehr Technik dazu.
import { isMac, mac } from "./mac.js?v=202612131411";
import { kopf } from "./kopf.js?v=202612131411";
import { setzeOrdner } from "./ordner.js?v=202612131411";
import * as A from "./abend-werk.js?v=202612131411";
import * as L from "./live.js?v=202612131411";
import * as T from "./technik-werk.js?v=202612131411";
import * as H from "./handybilder.js?v=202612131411";

let app = document.createElement("div");
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const s = { x: null, liste: null, fehler: "", busy: "", meld: "", kann: false, screens: null, toene: null, offen: false };

// ---------- WLAN speichern (Abend-Datei), gesammelt kurz nach der letzten Änderung ----------
let timer = null, laeuft = Promise.resolve(), schmutzig = null;
function aendereWlan(feld, wert) {
  const w = { ...T.wlanVon(s.x.abend), [feld]: wert };
  s.x.abend.technik = { ...(s.x.abend.technik || {}), wlan: w };
  if (s.x.abend.spieler?.foyer?.wlan) delete s.x.abend.spieler.foyer.wlan;   // zieht von „Spieler › Foyer“ hierher um
  schmutzig = s.x; clearTimeout(timer); timer = setTimeout(sichern, 900); stand("…");
}
function sichern() {
  clearTimeout(timer);
  laeuft = laeuft.then(async () => {
    const x = schmutzig; if (!x) return; schmutzig = null;
    try { await A.speichere(x); stand("gespeichert"); } catch (e) {
      if (e.code === "konflikt") { s.fehler = "Dieser Abend wurde inzwischen an anderer Stelle geändert. Ich habe den aktuellen Stand geladen, bitte das WLAN noch einmal eintragen."; try { const n = await A.ladeAbend(x.pfad); if (s.x === x) s.x = n; } catch (f) { s.fehler += " " + (f.message || f); } }
      else { schmutzig = schmutzig || x; s.fehler = "Nicht gespeichert: " + (e.message || e); }
      zeichne();
    }
  });
  return laeuft;
}
function stand(t) { const el = app.querySelector("#stand"); if (el) el.textContent = t; }

async function tue(text, work) { s.busy = text; s.fehler = ""; zeichne(); try { await work(); } catch (e) { s.fehler = e.message || String(e); } s.busy = ""; zeichne(); }
async function lade() {
  const info = await mac("info"); if (!info.games) throw new Error("Diese Mac-App ist zu alt."); setzeOrdner(info);
  s.kann = !!info.technik;
  const r = await A.abende(); s.liste = r.liste; if (r.fehler.length) s.fehler = "Nicht lesbar: " + r.fehler.join(", ");
  s.x = s.x ? r.liste.find((l) => l.pfad === s.x.pfad) || A.waehle(r.liste) : A.waehle(r.liste);
  s.staff = (await H.standardBilder().catch(() => ({ Staff: [] }))).Staff;
  await suche();
}
/** Bildschirme und Lautsprecher neu abfragen; nur neu zeichnen, wenn sich etwas geändert hat. */
async function suche() {
  if (!s.kann) return;
  const [sc, to] = await Promise.all([mac("screens"), mac("audioOutputs")]);
  const neu = JSON.stringify([sc, to]) !== JSON.stringify([s.screens, s.toene]);
  s.screens = sc; s.toene = to; if (neu) geraeteNeu();
}

// ---------- Zeichnen ----------
function zeichne() {
  const y = scrollY;
  const oben = (s.fehler ? `<div class="err" role="alert">${esc(s.fehler)}</div>` : "") + (s.busy ? `<div class="note" role="status" id="busy">${esc(s.busy)}</div>` : "");
  if (!isMac()) app.innerHTML = `<div class="page">${kopf("technik")}<main class="mid"><h1>Nur in der Mac-App</h1><p class="help">Bitte in der Mac-App „SQUIZZZzZ“ öffnen.</p></main></div>`;
  else app.innerHTML = seite(oben);
  scrollTo(0, y);
}
function seite(oben) {
  const wahl = s.liste?.length > 1 ? `<select class="inp" style="width:auto" data-i="abend" aria-label="Abend">${s.liste.map((l) => `<option value="${esc(l.pfad)}" ${l.pfad === s.x?.pfad ? "selected" : ""}>${esc(l.abend.name)}</option>`).join("")}</select>` : "";
  const rechts = `<span class="small muted" id="stand" role="status"></span>${wahl}${s.x ? `<span class="code"><span>Spielcode</span><b>${esc(s.x.abend.code)}</b></span>` : ""}`;
  const alt = s.liste && !s.kann ? `<div class="err" role="alert">Diese Mac-App ist zu alt für die Technik. Bitte die neue Version „SQUIZZZzZ“ (ab 1.0.7) öffnen.</div>` : "";
  return `<div class="page ab tk">${kopf("technik", rechts, s.x ? `<span class="small muted">${esc(s.x.abend.name)}</span>` : "")}${oben}${alt}
    <div id="geraete">${geraete()}</div>
    <section class="box foyer" aria-label="Handy-Bilder"><div class="bhead"><h2>Handy-Bilder</h2><span class="small muted">Staff-Bilder für die Diashow zwischen den Runden: alle Bilder im Ordner „${esc(H.HANDYBILDER)}/Staff“. Die Wappen kommen aus dem Event-Ordner des Abends.</span></div>
      ${s.staff ? `<p class="small muted">${s.staff.length ? `Im Ordner: ${s.staff.map((p) => esc(p.split("/").pop())).join(", ")}` : "Im Ordner liegt noch kein Bild."}</p>` : ""}
      <div class="row"><button type="button" class="quiet rim" data-a="hbordner" ${s.kann ? "" : "disabled"}>Ordner öffnen</button><button type="button" class="prim" data-a="hbpush" ${s.x ? "" : "disabled"}>Neue Bilder an die Handys</button></div>
      <p class="help">Das Pult prüft den Ordner bei jedem Öffnen der Show. „Neue Bilder an die Handys“ wechselt in die Show und prüft sofort; neue oder geänderte Bilder gehen hoch, die Handys zeigen sie in der nächsten Diashow.</p></section>
    <section class="box foyer" aria-label="WLAN"><div class="bhead"><h2>WLAN</h2><span class="small muted">Die Leinwand zeigt beim Einlass einen QR-Code, mit dem die Handys ins WLAN kommen. Gilt für diesen Abend. Leer lassen, wenn es keinen braucht.</span></div>
      ${s.x ? `<div class="row"><label class="lab" style="flex:1">Netzname<input class="inp" data-i="wlanname" value="${esc(T.wlanVon(s.x.abend).name)}" autocomplete="off" spellcheck="false"></label><label class="lab" style="flex:1">Passwort<input class="inp" data-i="wlanpass" value="${esc(T.wlanVon(s.x.abend).pass)}" autocomplete="off" spellcheck="false"></label></div>` : `<p class="help">Es gibt noch keinen Abend. Lege ihn zuerst unter <a href="#abend" style="color:var(--w)">Abend vorbereiten</a> an.</p>`}</section>
    <p class="help">Beim Start der Show stellt das Pult den Lautsprecher ein und öffnet die Leinwand auf dem gewählten Bildschirm. Weitere Technik kommt später dazu.</p></div>`;
}
function geraete() {
  if (!s.kann || !s.screens) return "";
  const g = T.geraete(), lw = T.passend(s.screens, g.leinwand), ton = g.ton && s.toene.find((t) => t.uid === g.ton.uid);
  const karte = (a, v, an, titel, info) => `<button type="button" class="tkwahl" data-a="${a}" data-v="${esc(v)}" aria-pressed="${an}"><b>${esc(titel)}</b><span class="small muted">${esc(info)}</span></button>`;
  const bild = s.screens.map((x) => karte("leinwand", x.id, lw?.id === x.id, x.name, [`${x.breite} × ${x.hoehe}`, x.pult ? "hier steht das Pult" : "", x.haupt ? "mit Menüleiste" : ""].filter(Boolean).join(", "))).join("");
  const laut = s.toene.filter((t) => t.art !== "virtuell" || t.uid === g.ton?.uid).map((t) => karte("ton", t.uid, g.ton?.uid === t.uid, t.name, [t.art, t.aktiv ? "spielt gerade" : ""].filter(Boolean).join(", "))).join("");
  const lwFehlt = g.leinwand && !lw ? `<p class="warn">„${esc(g.leinwand.name)}“ ist gerade nicht angeschlossen.</p>` : "";
  const tonFehlt = g.ton && !ton ? `<p class="warn">„${esc(g.ton.name)}“ ist gerade nicht verbunden. Bluetooth-Box einschalten und in macOS verbinden, sie erscheint dann hier.</p>` : "";
  const pultHinweis = lw?.pult ? `<p class="small muted">Das ist der Bildschirm des Pults: Die Leinwand kommt dort als kleines Fenster, zum Ausprobieren.</p>` : "";
  return `<section class="ab2" aria-label="Ausgänge">
    <div class="box foyer"><div class="bhead"><h2>Leinwand</h2><span class="small muted">Bildschirm oder Beamer für die Leinwand</span></div><div class="tkliste">${bild}</div>${lwFehlt}${pultHinweis}
      <div class="row"><button type="button" class="prim" data-a="lwauf" ${lw ? "" : "disabled"}>Leinwand jetzt öffnen</button><button type="button" class="quiet rim" data-a="lwzu" ${s.offen ? "" : "disabled"}>Leinwand schließen</button></div></div>
    <div class="box foyer"><div class="bhead"><h2>Lautsprecher</h2><span class="small muted">Stellt den Tonausgang des Macs um, gilt für alle Programme</span></div><div class="tkliste">${laut}</div>${tonFehlt}
      <div class="row"><button type="button" class="quiet rim" data-a="probe">Probeton</button></div></div></section>
    ${s.meld ? `<p class="okt" role="status">${esc(s.meld)}</p>` : ""}`;
}
function geraeteNeu() { const el = app.querySelector("#geraete"); if (el) el.innerHTML = geraete(); }
function melde(t) { s.meld = t; geraeteNeu(); clearTimeout(melde.t); melde.t = setTimeout(() => { s.meld = ""; geraeteNeu(); }, 5000); }

// ---------- Bedienen ----------
const TUN = {
  leinwand: (v) => { const x = s.screens.find((y) => String(y.id) === v); if (!x) return; T.merkeGeraete({ ...T.geraete(), leinwand: { id: x.id, name: x.name } }); geraeteNeu(); },
  ton: async (v) => { const t = s.toene.find((y) => y.uid === v); if (!t) return; T.merkeGeraete({ ...T.geraete(), ton: { uid: t.uid, name: t.name } });
    try { await T.setzeTon(t); melde(`Ton kommt jetzt aus „${t.name}“.`); } catch (e) { s.fehler = e.message || String(e); zeichne(); } await suche(); },
  lwauf: async () => { try { const r = await T.oeffneLeinwand(T.geraete().leinwand, L.spielcode(s.x?.abend.code)); s.offen = true; melde(`Leinwand läuft auf „${r.name}“.`); } catch (e) { s.fehler = e.message || String(e); zeichne(); } },
  lwzu: async () => { try { await T.schliesseLeinwand(); } catch { /* schon zu */ } s.offen = false; s.meld = ""; geraeteNeu(); },
  probe: () => T.probeton(),
  hbordner: async () => { try { await mac("ordnerZeigen", { path: H.HANDYBILDER + "/Staff" }); } catch { s.fehler = "Ordner öffnen geht erst mit der neuen Mac-App (ab 1.0.20). Bitte mit ⌘Q beenden und neu öffnen."; zeichne(); } },
  hbpush: () => { try { sessionStorage.setItem("sqz-dia-push", "1"); } catch { /* privat */ } location.hash = "#show"; },
};
function klick(ev) { const b = ev.target.closest("button[data-a]"); if (!b || b.disabled || !app.contains(b)) return; TUN[b.dataset.a]?.(b.dataset.v, b); }
function tippe(ev) { const i = ev.target.dataset?.i; if (!s.x) return; if (i === "wlanname") aendereWlan("name", ev.target.value); if (i === "wlanpass") aendereWlan("pass", ev.target.value); }
function fertig(ev) { if (ev.target.dataset?.i === "abend") tue("Öffne …", async () => { await sichern(); s.x = s.liste.find((l) => l.pfad === ev.target.value); A.merke(s.x.pfad); }); }
const HOERT = [["click", klick], ["input", tippe], ["change", fertig]];

export function start(el) {
  app = el; for (const [n, f] of HOERT) app.addEventListener(n, f);
  const weg = (ev) => { if (schmutzig) { sichern(); ev.preventDefault(); } }; addEventListener("beforeunload", weg);
  // Bluetooth-Box eingeschaltet, Beamer eingesteckt: alle 3 Sekunden neu nachsehen
  const iv = setInterval(() => { if (!document.hidden) suche().catch(() => {}); }, 3000);
  zeichne(); if (isMac()) tue("Lade …", lade);
  return () => { sichern(); clearInterval(iv); removeEventListener("beforeunload", weg); for (const [n, f] of HOERT) el.removeEventListener(n, f); app = document.createElement("div"); };
}
