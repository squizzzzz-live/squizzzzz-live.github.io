// Handy der Spieler (neue Plattform): Spielcode, Namen wählen, Foyer, Fragen aller sechs Arten, Buzzer.
// Punkte zeigt das Handy nie, nur ob die eigene Antwort richtig war und wer am schnellsten war.
import { auth, db } from "./fb.js?v=202612290105";
import * as L from "./live.js?v=202612290105";
import { startRibbons } from "./ribbons.js?v=202612290105";
import { startLinien } from "./linien.js?v=202612290105";
import { startBeruehrung } from "./beruehrung.js?v=202612290105";
import { startFunkeln } from "./funkeln.js?v=202612290105";
import * as VB from "./vollbild.js?v=202612290105";
import { signInAnonymously, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { ref, get, onValue, set, onDisconnect, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const MARKE = `<span class="marke"><img class="logo" src="../img/logo.png" alt="SQUIZZZzZ"></span>`;
// Kopfzeile: dasselbe Handy-Logo wie in der Begrüßung (schon geladen, kostet nichts extra), nur klein
const KOPFLOGO = `<span class="word marke klein"><img class="klogo" src="../img/logo.png" alt="SQUIZZZzZ"></span>`;
// Neu laden: holt Seite und Version frisch vom Server (die App auf dem Home-Bildschirm hat keinen Neu-laden-Knopf)
/**
 * Neue Version laden. Ein bloßes reload() liefert in der Home-Bildschirm-App auf dem iPhone oft die alte Seite aus dem
 * Zwischenspeicher; eine neue Adresse mit der Versionsnummer zwingt es, die Seite frisch zu holen. Spielcode und Anmeldung bleiben.
 */
function neuLaden(build = String(Date.now())) { const u = new URL(location.href); u.searchParams.set("v", build); location.replace(u.href); }
const params = new URLSearchParams(location.search);
let code = L.spielcode(params.get("g")); if (!code) { try { code = L.spielcode(localStorage.getItem("sqz-live")); } catch { /* privat */ } }
/**
 * Begrüßung beim Öffnen der App: die Lichtlinien entstehen (5 s), dann „Willkommen bei“ mit dem Logo (5 s),
 * danach die App. Das Logo erscheint erst, wenn es ganz geladen ist (sonst baut es sich bei langsamem Netz zeilenweise
 * auf und die Begrüßung ist vorbei, bevor man es sieht); nach 15 s geht es auf jeden Fall weiter. Antippen überspringt; läuft gerade eine Frage, endet sie sofort.
 */
const intro = (() => {
  if (new URLSearchParams(location.search).get("intro") === "0") return { ende() {} };   // Tests ohne Begrüßung
  const el = document.createElement("div"); el.id = "intro"; el.setAttribute("aria-label", "Willkommen bei SQUIZZZzZ");
  el.innerHTML = `<div class="iw"><span class="kick">Willkommen bei</span>${MARKE}</div>`;
  document.body.append(el);
  const r = startRibbons({ height: "100%", aufbau: 4600, ziel: el });
  const img = el.querySelector("img"), geladen = new Promise((ok) => { if (img.complete && img.naturalWidth) ok(); else { img.onload = () => ok(); img.onerror = () => ok(); } }).then(() => img.decode?.().catch(() => {}));
  let t2 = setTimeout(() => ende(), 15000), los = false;
  const t1 = setTimeout(() => geladen.then(zeige), 5000);
  function zeige() { if (los || el.classList.contains("weg")) return; los = true; el.classList.add("text"); clearTimeout(t2); t2 = setTimeout(() => ende(), 5000); }
  function ende() { if (el.classList.contains("weg")) return; clearTimeout(t1); clearTimeout(t2); el.classList.add("weg"); setTimeout(schwebeNamen, 900); setTimeout(() => { r.weg(); el.remove(); }, 4000); }
  el.addEventListener("click", ende);
  return { ende };
})();
const z = { uid: null, geladen: false, gibtEs: false, pub: {}, roster: {}, teams: {}, claims: {}, fehler: "", meld: "", warte: 0 };
let hoerer = [];
// je Frage: eigene Antwort, wann sie erschien, Eingabe in Arbeit, Bild
// Spruch unter „Du bist dran!“: je Buzz einer aus dem Pool, nie zweimal hintereinander derselbe (Ausbau: im Pult pflegen, APP-004)
const SPRUECHE = ["Zeig, was Du weißt.", "Feuer frei!", "Hau rein!", "Raus damit!", "Spuck's aus!", "Die Bühne gehört Dir.", "Jetzt zählt's.", "Volltreffer oder Daneben?", "Lass hören!", "Mut zur Antwort.",
  "Dein großer Moment.", "Jetzt oder nie.", "Wir sind ganz Ohr.", "Kopf an, Mund auf.", "Ab dafür!", "Erster! Jetzt noch richtig.", "Butter bei die Fische.", "Show us what you got.", "Schnell gedrückt, jetzt schlau gesagt.", "Ran an den Speck!"];
// Wer bei Buzzin richtig geantwortet hat: zufällig einer davon, nie zweimal hintereinander derselbe (Martin, 12.12.2026)
const RICHTIG = ["Richtig stark!", "Richtig cool!", "Richtig gut!", "Richtig klasse!", "Richtig stark gemacht!", "Richtig genial!", "Richtig spitze!", "Richtig schlau!", "Richtig fix!", "Richtig souverän!",
  "Richtig lässig!", "Richtig großartig!", "Richtig brillant!", "Richtig flott!", "Richtig glänzend!", "Richtig sauber!", "Richtig on fire!", "Richtig scharf erkannt!", "Richtig, Volltreffer!", "Richtig, Hammer!"];
const spruchFuer = {};
/** Zufälliger Spruch aus einem Pool, je Buzz fest, nie zweimal hintereinander derselbe. */
function zieh(pool, merk, bid) {
  const k = merk + "|" + bid; if (spruchFuer[k]) return spruchFuer[k];
  let alt = -1; try { alt = +(localStorage.getItem(merk) ?? -1); } catch {}
  if (!(alt < pool.length)) alt = -1;
  let i = Math.floor(Math.random() * (alt >= 0 ? pool.length - 1 : pool.length)); if (alt >= 0 && i >= alt) i++;
  try { localStorage.setItem(merk, String(i)); } catch {}
  return (spruchFuer[k] = pool[i]);
}
function spruch(bid) {
  return zieh(SPRUECHE, "sqz-spruch", bid);
}
const meine = {}, seit = {}, bild = {}; let eingabe = { qid: null, zahl: "", folge: [] }, gebuzzt = {}, geblitzt = null, zeitRaf = 0, praesenz = false;

onAuthStateChanged(auth, (u) => {
  if (!u) { signInAnonymously(auth).catch((e) => { z.fehler = "Anmeldung fehlgeschlagen (" + (e.code || e.message) + "). Bitte neu laden."; male(); }); return; }
  z.uid = u.uid; code ? verbinde(code) : male();
});
// Hängt die Anmeldung (am iPhone schon gesehen), nach 8 s sagen und „Neu laden“ anbieten (APP-008 Nr. 1)
setTimeout(() => { if (!z.uid) { z.meld = "Die Verbindung hakt gerade."; z.hakt = true; male(); } }, 8000);

function verbinde(c) {
  code = c; try { localStorage.setItem("sqz-live", c); } catch { /* privat */ }
  if (params.get("g") !== c) history.replaceState(null, "", "?g=" + c);
  hoerer.forEach((u) => u()); hoerer = []; z.geladen = false; z.fehler = ""; z.meld = "Verbinde …"; male();
  clearTimeout(z.warte); z.warte = setTimeout(() => { if (!z.geladen) { z.meld = "Die Verbindung hakt gerade."; z.hakt = true; male(); } }, 7000);
  const p = (x) => ref(db, `live/${c}/${x}`);
  hoerer.push(onValue(p("public"), (s) => { z.geladen = true; z.hakt = false; z.gibtEs = s.exists(); z.pub = s.val() || {}; z.meld = ""; male(); }, (e) => { z.fehler = "Keine Verbindung zum Spiel (" + (e.code || e.message) + ")."; code = ""; male(); }));
  hoerer.push(onValue(p("roster"), (s) => { z.roster = s.val() || {}; male(); }, () => {}));
  hoerer.push(onValue(p("teams"), (s) => { z.teams = s.val() || {}; male(); }, () => {}));
  hoerer.push(onValue(p("claims"), (s) => { z.claims = s.val() || {}; male(); }, () => {}));
  hoerer.push(onValue(p("lauftext"), (s) => { z.lauftext = String(s.val() || ""); male(); }, () => {}));
}
const ich = () => Object.keys(z.claims).find((pid) => z.claims[pid] === z.uid);

// ---------- Zeichnen ----------
function seite(inhalt, klasse = "") { return `<div class="sc ${klasse}">${inhalt}</div>`; }
let wechsel = 0, weichJetzt = false;
/**
 * Bildschirm wach halten, solange eine Runde läuft (Titel und Fragen; Martin 13.12.2026): sonst dunkelt das Handy ab
 * und der erste Tipp weckt es nur auf, statt zu buzzern. In Foyer und Lounge darf es wieder schlafen.
 * Screen Wake Lock: iOS ab 16.4, Android Chrome; nach dem Zurückkehren in die App neu anfordern.
 */
let sperre = null, holt = false;
async function wachHalten() {
  if (!("wakeLock" in navigator)) return;
  const soll = ["titel", "frage"].includes(z.pub?.phase) && document.visibilityState === "visible";
  if (soll && !sperre && !holt) {
    holt = true;
    try { sperre = await navigator.wakeLock.request("screen"); sperre.addEventListener("release", () => { sperre = null; }); } catch { /* abgelehnt, z. B. Stromsparmodus */ }
    finally { holt = false; }
    if (!["titel", "frage"].includes(z.pub?.phase)) wachHalten();
  } else if (!soll && sperre) { const s = sperre; sperre = null; s.release().catch(() => {}); }
}
document.addEventListener("visibilitychange", () => wachHalten());
function male() {
  cancelAnimationFrame(zeitRaf);
  const el = $("#screen"), alt = el.dataset.key;
  const { key: k, html, nach } = ansicht();
  // Teams und eigener Name stecken in Kopfzeile und Namensliste; kommen sie später an als die Namen, muss neu gemalt werden
  const key = k + "|" + JSON.stringify([z.teams, z.roster[ich()]?.name ?? null]);
  // Nur neu aufbauen, wenn sich die Ansicht ändert: sonst gehen Eingaben verloren und die Ansicht springt
  if (key !== alt) {
    const art = k.match(/^[a-z]+/)?.[0] || "", altArt = (alt || "").match(/^[a-z]+/)?.[0] || "";
    // Start the Show: „Hallo …“ blendet samt Linien langsam aus, dann kommen Linien, „Willkommen bei“ und Logo nacheinander.
    // Nach dem Film genauso weich zurück ins Foyer. Kommt währenddessen etwas Neues, gilt am Ende einfach der neueste Stand.
    // Diashow: jedes Bild blendet über das Funkeln weich ins nächste.
    const ruhig = ["willk", "foyer", "dia"];
    const weich = alt && ruhig.includes(art) && ruhig.includes(altArt) && (art !== altArt || art === "dia") && !(art === "foyer" && altArt === "foyer");
    if (weich && !weichJetzt) {
      if (!wechsel) {
        el.firstElementChild?.classList.add("raus"); if (art === "willk") linien.zeige(false, 1800);
        wechsel = setTimeout(() => { wechsel = 0; weichJetzt = true; try { male(); } finally { weichJetzt = false; } }, altArt === "dia" ? 1700 : 2000);
      }
      return;
    }
    clearTimeout(wechsel); wechsel = 0;
    el.innerHTML = html; el.dataset.key = key; linien.zeige(/^(namen|foyer|willk)/.test(k), art === "willk" ? 5000 : 2400); if (!$("#intro:not(.weg)")) schwebeNamen();
    { const karte = k.startsWith("frage-bild-"); funkeln.zeige(art === "dia" || karte, karte); } faeden.zeige(FAEDEN && art === "dia");
    if (weich) el.firstElementChild?.classList.add(art === "willk" ? "stufen" : "sanft");
  }
  nach?.();
  wachHalten();
  beruehrung.an(z.pub?.phase === "foyer" && !!z.pub.lounge);
  if (z.pub.phase === "frage") { $("#neuversion")?.remove(); intro.ende(); }
}
function ansicht() {
  const fehler = z.fehler ? `<p class="err" role="alert">${esc(z.fehler)}</p>` : "";
  if (!code || (z.geladen && !z.gibtEs)) return { key: "code" + z.fehler + (z.geladen && !z.gibtEs ? "x" : ""), html: seite(`${MARKE}<h1>Mitspielen</h1>${fehler}${z.geladen && !z.gibtEs ? `<p class="err">Zum Code ${esc(code)} gibt es gerade kein Spiel.</p>` : ""}<form id="codeform"><label for="code">Spielcode</label><input id="code" autocomplete="off" autocapitalize="characters" maxlength="8" value="${esc(code)}" placeholder="z. B. SMAK"><button class="prim">Los</button></form>`, "mitte") };
  if (!z.geladen || !z.uid) return { key: "lade" + z.meld + z.fehler + !!z.hakt, html: seite(`${MARKE}${fehler}<p class="muted">${esc(z.meld || "Verbinde …")}</p>${z.hakt ? `<p class="small muted">Hilft es nicht, die App ganz schließen und neu öffnen.</p><button type="button" class="prim" data-a="neuladen">Neu laden</button>` : ""}`, "mitte") };
  const pid = ich();
  if (!pid || !z.roster[pid]) { praesenz = false; return namen(fehler); }
  if (!praesenz) { praesenz = true; const r = ref(db, `live/${code}/presence/${z.uid}`); onDisconnect(r).remove(); set(r, true).catch(() => { praesenz = false; }); }
  const p = z.pub, me = z.roster[pid], tm = z.teams[me.team];
  const kopfz = `<header class="hk">${KOPFLOGO}<span class="ichbin"><i style="background:${esc(tm?.farbe || "#888")}"></i>${esc(me.name)}</span></header>`;
  if (p.phase === "frage" && p.q) return frage(kopfz, pid);
  // Während „Start the Show“ auf der Leinwand läuft: dieselbe Begrüßung wie beim Öffnen der App
  if (p.willkommen && p.phase === "foyer") return { key: "willk", html: seite(`<div class="willk"><span class="kick">Willkommen bei</span>${MARKE}</div>`, "willkseite") };
  if (p.phase === "titel") { const tb = titelbild(p); return { key: "titel" + p.runde?.titel + (tb ? "-bild" : ""), html: tb ? seite(`<img class="tvoll" src="${tb}" alt="${esc(p.runde?.titel)}">`, "titelvoll") : seite(`${kopfz}<div class="mitte"><span class="kick">Gleich kommt</span><h1 class="gross">${esc(p.runde?.titel)}</h1><p class="muted">Macht Euch bereit.</p></div>`) }; }
  if (p.phase === "ende") return { key: "ende", html: seite(`${kopfz}<div class="mitte"><h1 class="gross">Danke fürs Mitspielen!</h1><p class="muted">Bis zum nächsten SQUIZZZzZ.</p></div>`) };
  // Lounge (zwischen den Runden): Lauftext aus Technik ersetzt die Bilder, sonst die Diashow
  if ((p.lounge || p.dia?.length) && z.lauftext) return lauftext(z.lauftext);
  if (p.dia?.length) { const d = diashow(p); if (d) return d; }
  return foyer(kopfz, me, tm);
}
/**
 * Kann dieses Handy AVIF anzeigen? Geprüft wird nicht das Modell, sondern ein winziges echtes AVIF-Bild (2 × 2 Pixel,
 * mit macOS erzeugt wie die Bilder des Pults). iPhones ab iOS 16 und Android-Browser seit 2020 können es.
 */
const avif = new Promise((ok) => { const im = new Image(); im.onload = () => ok(im.width === 2); im.onerror = () => ok(false); im.src = "data:image/avif;base64,AAAAIGZ0eXBhdmlmAAAAAE1pUHJhdmlmbWlhZm1pZjEAAAEhbWV0YQAAAAAAAAAhaGRscgAAAAAAAAAAcGljdAAAAAAAAAAAAAAAAAAAAAAkZGluZgAAABxkcmVmAAAAAAAAAAEAAAAMdXJsIAAAAAEAAAAOcGl0bQAAAAAAAQAAACNpaW5mAAAAAAABAAAAFWluZmUCAAAAAAEAAGF2MDEAAAAAgWlwcnAAAABgaXBjbwAAABNjb2xybmNseAACAAIABoAAAAAMY2xsaQDLAEAAAAAUaXNwZQAAAAAAAAACAAAAAgAAAAlpcm90AAAAABBwaXhpAAAAAAMICAgAAAAMYXYxQ4EADAAAAAAZaXBtYQAAAAAAAAABAAEGgQIDBYaEAAAAHmlsb2MAAAAARAAAAQABAAAAAQAAAVEAAAAmAAAAAW1kYXQAAAAAAAAANhIACgwAAAAABn/8CBAQNCAyFBABkgAIIIIgAGjSH5I140XtbUeA"; setTimeout(() => ok(false), 3000); });
/** Bild aus der Datenbank übernehmen; AVIF auf einem Handy, das es nicht kann, wird zu "kein" (Hinweis statt Bild). */
const nimm = async (v) => (v && v.startsWith("data:image/avif") && !(await avif) ? "kein" : v || false);
/** bilder/<k> einmal holen und in bild[k] ablegen. */
function lade(k) { bild[k] = null; get(ref(db, `live/${code}/bilder/${k}`)).then(async (s) => { bild[k] = await nimm(s.val()); male(); }).catch(() => { bild[k] = false; male(); }); }
/** Bild aus bilder/<k> einmal holen; null, solange es lädt (und wenn das Handy es nicht anzeigen kann). */
function holeBild(k) {
  if (bild[k] === undefined) lade(k);
  return bild[k] && bild[k] !== "kein" ? bild[k] : null;
}
/**
 * Diashow zwischen den Runden: alle Handys zeigen im Gleichtakt dasselbe Bild (Takt aus der Uhrzeit), alle 7 Sekunden ein neues.
 * Staff und SQUIZZZzZ füllen den Bildschirm, Wappen stehen ganz da mit dem Teamnamen. null, solange noch kein Bild geladen ist.
 */
const DIA_TAKT = 8000;
/**
 * Lauftext (Martin, 13.12.2026): eine Zeile in Orange, läuft endlos von rechts nach links über das Funkeln.
 * Schrift doppelt so hoch wie das Logo. Tempo fest (130 Pixel je Sekunde), Start aus der Uhrzeit: alle Handys etwa im Gleichtakt.
 */
function lauftext(t) {
  const px = Math.min(innerWidth * 0.8, 420) * 0.42, breite = t.length * px * 0.56 + innerWidth, dauer = Math.max(6, breite / 130);
  const versatz = (Date.now() / 1000) % dauer;
  return { key: "dia-lauf-" + t, html: seite(`<div class="lauf" role="marquee" aria-label="${esc(t)}"><span style="font-size:${px.toFixed(0)}px;animation-duration:${dauer.toFixed(2)}s;animation-delay:-${versatz.toFixed(2)}s">${esc(t)}</span></div>`, "dia frei laufseite") };
}
function diashow(p) {
  const da = p.dia.filter((b) => b.logo || holeBild(b.k)); if (!da.some((b) => !b.logo)) return null;
  const b = da[Math.floor(Date.now() / DIA_TAKT) % da.length];
  if (b.logo) return { key: "dia-" + b.k, html: seite(`<span class="marke dialogo"><img class="logo" src="../img/logo.png" alt="SQUIZZZzZ"></span>`, "dia frei") };
  // Staff mit durchsichtigem Hintergrund (Bühne mit Figur, PNG): steht unten auf dem Funkeln, oben scheinen die Sterne durch
  const buehne = !b.team && (b.frei || bild[b.k].startsWith("data:image/png"));
  return { key: "dia-" + b.k, html: seite(b.team ? `<img class="dwappen" src="${bild[b.k]}" alt="Wappen ${esc(b.team)}">` : `<img class="tvoll${buehne ? " buehne" : ""}" src="${bild[b.k]}" alt="">`, `dia ${b.team ? "wappen frei" : buehne ? "frei buehne" : ""}`) };
}
setInterval(() => { if (z.pub?.dia?.length && z.pub.phase === "foyer") male(); }, 1000);
// Goldene Linien als Bündel hinter dem Einlass (Namenswahl), wie auf der Leinwand
const linien = startLinien({ anzahl: 6 }); linien.zeige(false);
// Diashow: dasselbe Funkeln wie auf der Leinwand, darüber das Goldbündel, das sich Faden für Faden bildet und wieder auflöst (Funkeln liegt unten)
// Testweise aus (Martin, 13.12.2026): ohne die Fäden über dem Funkeln. Wieder an: FAEDEN = true.
const FAEDEN = false;
const beruehrung = startBeruehrung();   // Lounge: Fäden, wo man den Bildschirm berührt
const faeden = startLinien({ anzahl: 6, zyklus: { aufbau: 20000, voll: 40000, abbau: 20000, pause: 12000 } }); faeden.zeige(false);
const funkeln = startFunkeln({ punkte: 220, flecken: 6 });
// Vollbild-Anleitung: erkennt iPhone oder Android und zeigt nur den passenden Weg. Nicht, wenn die Seite schon als App läuft.
// iPhone nur vor der Namenswahl: die App vom Home-Bildschirm hat dort eigenen Speicher, der gewählte Name bliebe in Safari.
const VBG = VB.erkenne();
let vbZu = false; try { vbZu = sessionStorage.getItem("sqz-vb-zu") === "1"; } catch { /* privat */ }
function vollbildKarte(ort) {
  if (!VBG.geraet || VB.istApp() || (ort === "foyer" && VBG.geraet !== "android")) return "";
  const ios = VBG.geraet === "iphone", wer = ios ? "iPhone" : "Android";
  if (vbZu) return `<button type="button" class="vbauf" data-a="vbauf"><span class="vbwer">${VB.ICON[VBG.geraet]}</span>Im Vollbild spielen? So geht's</button>`;
  const fremd = VBG.fremd ? `<p class="small">Du nutzt gerade ${esc(VBG.fremd)}. Am einfachsten geht es in <b>${ios ? "Safari" : "Chrome"}</b>, dort so:</p>` : "";
  return `<section class="vb" aria-label="Anleitung für ${wer}"><div class="vbkopf"><span class="vbwer">${VB.ICON[VBG.geraet]}</span><b>Für ${wer}</b><button type="button" class="vbx" data-a="vbzu" aria-label="Anleitung ausblenden">✕</button></div>`
    + `<p>Ich habe erkannt, dass Du ${ios ? "ein iPhone" : "ein Android-Handy"} hast. So spielst Du im Vollbild, ohne Browserleiste:</p>${fremd}${VB.schritte(VBG.weg)}`
    + `<p class="small muted">${ios ? "Danach SQUIZZZzZ über das neue Symbol auf dem Home-Bildschirm öffnen und dort Deinen Namen wählen." : "Danach SQUIZZZzZ über das neue Symbol auf dem Startbildschirm öffnen."}</p></section>`;
}
/**
 * Namensliste schwebt einmal sanft herein (von links, gestaffelt, weich abgebremst), sobald sie zum ersten Mal zu sehen ist:
 * gleich beim Aufbau oder, solange die Begrüßung läuft, wenn sie ausblendet. Nur transform und opacity, das schafft jedes Handy
 * ohne Ruckeln. Spätere Änderungen (jemand wählt seinen Namen) malen ohne Bewegung neu.
 */
let namenAb = 0;
function schwebeNamen() {
  const n = $("#screen .namen"); if (!n) return;
  // Wird die Liste während der Bewegung neu gemalt (etwa weil die Teams nachkommen), läuft sie an derselben Stelle weiter
  if (!namenAb) namenAb = performance.now();
  const t = performance.now() - namenAb; if (t > 2200) return;
  n.style.setProperty("--t", Math.round(t) + "ms"); [...n.children].forEach((b, i) => b.style.setProperty("--i", Math.min(i, 14))); n.classList.add("rein");
}
function namen(fehler) {
  const knopf = ([id, r]) => { const weg = !!z.claims[id]; return `<button type="button" class="name" data-pid="${id}" ${weg ? "disabled" : ""}><span>${esc(r.name)}</span>${weg ? `<small>schon da</small>` : ""}</button>`; };
  // Nur alphabetisch, ohne Teams: so findet man den eigenen Namen am schnellsten
  const alle = Object.entries(z.roster).sort((a, b) => a[1].name.localeCompare(b[1].name, "de"));
  const html = alle.length ? `<div class="namen">${alle.map(knopf).join("")}</div>` : "";
  return { key: "namen" + JSON.stringify([z.roster, z.claims, z.fehler, vbZu]), html: seite(`${MARKE}<h1 class="gross">Willkommen!</h1>${fehler}${vollbildKarte("namen")}<p class="muted">Wähl Deinen Namen aus.</p>${html || `<p class="muted">Noch keine Namen eingetragen.</p>`}<p class="small muted">Fehlt Dein Name oder ist er schon vergeben? Sag es misterQ.</p>`, "namenseite") };
}
function foyer(kopfz, me, tm) {
  const f = z.pub.foyer || {}, zeigen = f.teams !== false;
  // Falsch getippt? Während des Einlasses (vor der ersten Runde) kann jeder seinen Namen selbst wieder freigeben; danach nur misterQ im Pult
  const einlass = z.pub.leinwand?.vorfilm === true;
  const liste = Object.entries(z.teams).sort((a, b) => (b[0] === me.team) - (a[0] === me.team) || a[1].name.localeCompare(b[1].name, "de"));
  const karte = ([tid, t]) => { const mit = Object.values(z.roster).filter((r) => r.team === tid).map((r) => r.name).sort((a, b) => a.localeCompare(b, "de"));
    return `<li class="tk ${tid === me.team ? "meins" : ""}" style="--tf:${esc(t.farbe)}">${z.pub.wappen?.[tid] && holeBild(z.pub.wappen[tid]) ? `<img class="tlogo twappen" src="${bild[z.pub.wappen[tid]]}" alt="">` : `<span class="tlogo" style="background:${esc(t.farbe)};color:${dunkel(t.farbe) ? "#F4F5FF" : "#060945"}" aria-hidden="true">${esc(kuerzel(t.name))}</span>`}<span class="tinfo"><b>${esc(t.name)}</b><span>${mit.map((n) => n === me.name && tid === me.team ? `<em>${esc(n)}</em>` : esc(n)).join(" · ")}</span></span></li>`; };
  const teams = zeigen && liste.length ? `<ul class="teams" aria-label="Teams">${liste.map(karte).join("")}</ul>` : "";
  return { key: "foyer" + JSON.stringify([f, me, tm, einlass, z.roster, Object.values(z.pub.wappen || {}).map((k) => !!bild[k]), vbZu]), html: seite(`${kopfz}<div class="foyer"><span class="kick">Willkommen</span><h1 class="gross">Hallo ${esc(me.name)}!</h1>${tm ? `<p class="team" style="--tf:${esc(tm.farbe)}">Du spielst im ${esc(/^team\b/i.test(tm.name) ? tm.name : "Team " + tm.name)}</p>` : ""}${einlass ? `<button type="button" class="nichtich" data-a="nichtich">Nicht ${esc(me.name)}? Namen wieder freigeben</button>` : ""}${teams}${vollbildKarte("foyer")}</div>`, "foyerseite") };
}
/** Teamlogo als Platzhalter wie im Pult: zwei Buchstaben ohne „Team“. */
const kuerzel = (n) => String(n || "").replace(/^team\s+/i, "").trim().slice(0, 2).toUpperCase() || "?";
/** Dunkle Teamfarbe (Rot, Blau, Lila, Pink, Braun, Schwarz): helle Schrift. */
const dunkel = (c) => { const m = /^#?([0-9a-f]{6})$/i.exec(String(c || "")); if (!m) return true; const n = parseInt(m[1], 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255; return 0.299 * r + 0.587 * g + 0.114 * b < 140; };

/** Titelbild der Runde: das Pult legt es unter bilder/<Schlüssel> ab, das Handy holt es einmal. null, solange es fehlt. */
function titelbild(p) {
  const k = p.runde?.titelbild; if (!k) return null;
  if (bild[k] === undefined) lade(k);
  return bild[k] && bild[k] !== "kein" ? bild[k] : null;
}
// ---------- Frage ----------
function frage(kopfz, pid) {
  const p = z.pub, q = p.q, st = p.state, id = q.id, a = meine[id];
  if (a === undefined) { meine[id] = null; get(ref(db, `live/${code}/answers/${id}/${z.uid}`)).then((s) => { if (s.exists()) meine[id] = s.val(); male(); }).catch(() => {}); }
  if (q.bild === true && bild[id] === undefined) lade(id);
  if (eingabe.qid !== id) eingabe = { qid: id, zahl: "", folge: [] };
  const pos = `<p class="pos">${esc(p.runde?.titel)} · Frage ${q.idx + 1} von ${q.count}</p>`;
  const txt = (q.text ? `<h1 class="qt">${esc(q.text)}</h1>` : "") + (bild[id] === "kein" ? `<p class="qbkein">Bild nur auf neueren Handys</p>` : bild[id] ? `<img class="qb" src="${bild[id]}" alt="Bild zur Frage">` : "");
  // Buzzin mit Bild (Martin, 28.12.2026): Das Bild liegt auf dem Buzzer, Tippen darauf buzzert; der Fragetext entfällt dann am Handy.
  // Solange das Bild lädt oder das Handy es nicht zeigen kann, bleiben Text und normaler Buzzer: buzzern können immer alle.
  const karte = q.art === "buzzin" && bild[id] && bild[id] !== "kein" ? bild[id] : null;
  if (q.art === "buzzin") return buzzer(kopfz, pos, karte ? `<img class="qb karte" src="${karte}" alt="Bild zur Frage">` : txt, karte);
  const bildfrage = !!q.bild && bild[id] !== false && bild[id] !== "kein";   // "kein": Handy kann AVIF nicht, Hinweis im Text
  const ant = a && a.value !== undefined ? a : null;
  if (st === "reveal" || st === "fast") {
    const r = p.reveal || {}, nah = q.art === "nearest", ok = nah ? (r.treffer || []).includes(pid) : ant && L.richtig(q.art, r.key, ant.value);
    const icon = !ant ? ["–", "nix"] : ok ? ["✓", "gut"] : ["✗", "schlecht"], gleichNah = nah && ant && !ok && r.abstand != null && L.abstand(ant.value, r.key) === r.abstand, titel = !ant ? "Keine Antwort" : nah ? (ok ? "Du warst am nächsten dran!" : gleichNah ? "Gleich nah dran, aber langsamer" : "Leider nicht am nächsten") : ok ? "Richtig!" : "Leider falsch";
    // Schnellste Kuh (Martin, 13.12.2026): „Die schnellste Kuh war“, Name, Team; ohne „war am schnellsten“.
    // Auflösung in zwei Schritten: im zweiten Schritt nur die Kuh. In einem Schritt: Ergebnis, Lösung und Kuh zusammen.
    const schnell = st === "fast" ? (p.schnellster ? `<div class="schnell ${p.schnellster.name === z.roster[pid]?.name ? "ich" : ""}"><span class="kick">${nah ? "Am nächsten dran war" : "Die schnellste Kuh war"}</span><b>${esc(p.schnellster.name)}</b>${p.schnellster.team ? `<span class="muted">${esc(p.schnellster.team)}</span>` : ""}</div>` : `<div class="schnell"><span class="kick">Diesmal</span><b>lag niemand richtig</b></div>`) : "";
    const nurKuh = st === "fast" && p.zwei;
    const ergebnis = `<div class="ergebnis"><span class="bigi ${icon[1]}">${icon[0]}</span><h1>${titel}</h1>${ant ? `<p class="muted">Deine Antwort: <b>${esc(L.zeigeAntwort(q, ant.value))}</b></p>` : ""}</div><p class="loes"><span>Lösung</span><b>${esc(r.loesung)}</b>${r.zusatz ? `<small>${esc(r.zusatz)}</small>` : ""}</p>`;
    return { key: `frage-${st}-${id}-${JSON.stringify([ant, r, p.schnellster, nurKuh])}`, html: seite(`${kopfz}${pos}<div class="mitte aufl ${nurKuh ? "nurkuh" : ""}">${nurKuh ? "" : ergebnis}${schnell}</div>`) };
  }
  // Kein grüner Haken (wirkt wie „richtig“, Martin 13.12.2026): neutraler Papierflieger
  if (ant) return { key: `frage-sent-${id}`, html: seite(`${kopfz}${pos}<div class="mitte"><span class="bigi weg" aria-hidden="true"><svg viewBox="0 0 24 24" width="50" height="50" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 2 11 13"/><path d="M22 2 15 22l-4-9-9-4z"/></svg></span><h1>Antwort ist abgeschickt</h1><p class="muted">${esc(L.zeigeAntwort(q, ant.value))}</p></div>`) };
  if (st === "closed") return { key: `frage-zu-${id}`, html: seite(`${kopfz}${pos}<div class="mitte"><span class="bigi uhr" aria-hidden="true">⏱</span><h1>Zeit ist um</h1></div>`) };
  const offen = st === "open";
  if (offen && !seit[id]) seit[id] = performance.now();
  // Bildfrage: gesperrt das Titelbild mit Fragenummer, freigegeben das Bild als Karte; Tippen führt zu den Antworten, zurück geht es nicht
  if (bildfrage && !offen) return { key: `frage-bt-${id}-${titelbild(p) ? 1 : 0}`, html: titelbild(p) ? seite(`<img class="tvoll" src="${titelbild(p)}" alt="${esc(p.runde?.titel)}"><span class="fnr">Frage ${q.idx + 1} <small>von ${q.count}</small></span>`, "titelvoll") : seite(`${kopfz}<div class="mitte titelb"><h1 class="gross">${esc(p.runde?.titel)}</h1><span class="fnr">Frage ${q.idx + 1} <small>von ${q.count}</small></span><p class="muted">Gleich kommt das Bild.</p></div>`) };
  // Bildkarte (Elsas Vorlage, 29.12.2026): Kopfzeile, Spielname, Fragenummer und Zeit bleiben stehen, dahinter das Funkeln, unten der Knopf
  if (bildfrage && offen && !bildWeg(id)) {
    const knopf = q.art === "nearest" ? "Antippen und schätzen" : "Antippen für die Antworten";
    const karte = bild[id] ? `<button type="button" class="vbild" data-bildweg aria-label="${knopf}"><img src="${bild[id]}" alt="" draggable="false"></button><button type="button" class="prim breit" data-bildweg>${knopf}</button>` : `<div class="mitte"><p class="muted">Bild lädt …</p></div>`;
    return { key: `frage-bild-${id}-${!!bild[id]}`, html: seite(`${kopfz}<div class="bkopf"><h1>${esc(p.runde?.titel)}</h1><div class="bzeile"><p class="pos">Frage ${q.idx + 1} von ${q.count}</p><div class="zeit"><i id="balken"></i><span id="sek"></span></div></div></div>${karte}`, "bildkarte"), nach: () => laufeZeit(id) };
  }
  const ohneBild = bildfrage ? (q.text ? `<h1 class="qt">${esc(q.text)}</h1>` : "") : txt;
  return { key: `frage-${offen ? "open" : "show"}-${id}-${!!bild[id]}`, html: seite(`${kopfz}${pos}${offen ? `<p class="los">${q.art === "nearest" || q.art === "zahl" ? "Zahl eingeben" : "Antworten!"}</p><div class="zeit"><i id="balken"></i><span id="sek"></span></div>` : `<p class="warte">Gleich geht's los, noch gesperrt</p>`}${ohneBild}<div class="eingabe ${offen ? "" : "zu"}">${felder(q, offen)}</div>`),
    nach: offen ? () => { zeichneEingabe(q); laufeZeit(id); } : null };
}
const bildWeg = (id) => { if (weg[id]) return true; try { return sessionStorage.getItem("sqz-bw-" + code + "-" + id) === "1"; } catch { return false; } };
const weg = {}; let wegUm = -1e9;
function bildVerlassen(id) { weg[id] = true; wegUm = performance.now(); try { sessionStorage.setItem("sqz-bw-" + code + "-" + id, "1"); } catch { /* privat */ } male(); }
function felder(q, offen) {
  const d = offen ? "" : "disabled";
  if (q.art === "multiplechoice") return `<div class="wahl">${q.antworten.map((x, i) => `<button type="button" class="opt" data-wert="${String.fromCharCode(65 + i)}" ${d}><b>${String.fromCharCode(65 + i)}</b><span>${esc(x)}</span></button>`).join("")}</div>`;
  if (q.art === "buchstabe") return `<div class="abc">${L.BUCHSTABEN.map((b) => `<button type="button" data-wert="${b}" ${d}>${b}</button>`).join("")}</div>`;
  if (q.art === "zahl" || q.art === "nearest") return `<div class="anzeige" id="zahl" aria-live="polite"></div><div class="tasten">${["1", "2", "3", "4", "5", "6", "7", "8", "9", ",", "0", "⌫"].map((k) => `<button type="button" data-taste="${k}" ${d} ${k === "⌫" ? 'aria-label="Löschen"' : ""}>${k}</button>`).join("")}</div><button type="button" class="prim breit" data-senden="zahl" ${d}>Antwort absenden</button>`;
  if (q.art === "reihenfolge") return `<p class="muted small">Tippe in der richtigen Reihenfolge. Nochmal tippen nimmt es zurück.</p><div class="wahl">${q.antworten.map((x, i) => `<button type="button" class="opt" data-folge="${i}" ${d}><b></b><span>${esc(x)}</span></button>`).join("")}</div><button type="button" class="prim breit" data-senden="folge" disabled>Reihenfolge absenden</button>`;
  return "";
}
function zeichneEingabe(q) {
  const zf = $("#zahl"); if (zf) zf.textContent = (eingabe.zahl || " ") + (eingabe.zahl && q.einheit ? " " + q.einheit : "");
  const zs = $("[data-senden=zahl]"); if (zs) zs.disabled = !L.zahl(eingabe.zahl) && L.zahl(eingabe.zahl) !== 0;
  document.querySelectorAll("[data-folge]").forEach((b) => { const k = eingabe.folge.indexOf(+b.dataset.folge); b.querySelector("b").textContent = k >= 0 ? k + 1 : ""; b.classList.toggle("an", k >= 0); });
  const fs = $("[data-senden=folge]"); if (fs) fs.disabled = eingabe.folge.length !== q.antworten.length;
}
function laufeZeit(id) {
  const gesamt = (z.pub.dauer || L.STANDARD.dauer) * 1000;
  const schritt = () => {
    const rest = Math.max(0, gesamt - (performance.now() - seit[id])), b = $("#balken"), t = $("#sek");
    if (b) b.style.transform = `scaleX(${rest / gesamt})`; if (t) t.textContent = Math.ceil(rest / 1000) + " s";
    if (rest > 0 && z.pub.state === "open" && z.pub.q?.id === id) zeitRaf = requestAnimationFrame(schritt);
  };
  schritt();
}
async function sende(wert) {
  const q = z.pub.q, id = q?.id; if (!id || meine[id] || z.pub.state !== "open") return;
  const ms = Math.round(Math.min(performance.now() - (seit[id] || performance.now()), (z.pub.dauer || 20) * 1000));
  document.querySelectorAll(".eingabe button").forEach((b) => { b.disabled = true; });
  try { await set(ref(db, `live/${code}/answers/${id}/${z.uid}`), { value: wert, ms }); meine[id] = { value: wert, ms }; }
  catch { z.fehler = "Die Antwort kam nicht mehr an, die Zeit war wohl schon um."; meine[id] = null; setTimeout(() => { z.fehler = ""; }, 4000); }
  male();
}

// ---------- Buzzer ----------
function buzzer(kopfz, pos, txt, karte) {
  const p = z.pub, st = p.state, sperre = p.locks?.[z.uid], bid = p.buzzId;
  if (st === "solved") { const r = p.reveal || {}, w = p.buzz; return { key: `bz-solved-${bid}-${JSON.stringify([r, w])}`, html: seite(`${kopfz}${pos}<div class="mitte aufl"><div class="ergebnis"><span class="bigi ${w ? "gut" : "nix"}">${w ? (w.uid === z.uid ? "✓" : "★") : "–"}</span><h1>${w ? (w.uid === z.uid ? esc(zieh(RICHTIG, "sqz-richtig", bid)) : `${esc(w.name)} hat es gewusst`) : "Keiner wusste es"}</h1></div><p class="loes"><span>Lösung</span><b>${esc(r.loesung)}</b>${r.zusatz ? `<small>${esc(r.zusatz)}</small>` : ""}</p></div>`) };
  }
  if (st === "buzzed" && p.buzz) {
    if (p.buzz.uid === z.uid) { if (geblitzt !== bid) { geblitzt = bid; const b = $("#blitz"); b.classList.remove("an"); void b.offsetWidth; b.classList.add("an"); navigator.vibrate?.([150, 80, 150]); } return { key: `bz-ich-${bid}`, html: seite(`${kopfz}${pos}<div class="mitte"><h1 class="riesig">Du bist dran!</h1><p>${esc(spruch(bid))}</p></div>`, "dran") }; }
    return { key: `bz-er-${bid}-${!!karte}`, html: seite(`${kopfz}${pos}${txt}<div class="mitte"><h1 class="gross">${esc(p.buzz.name)}</h1><p class="muted">ist dran</p></div>`) };
  }
  if (sperre) return { key: `bz-sperre-${bid}-${!!karte}`, html: seite(`${kopfz}${pos}${txt}<div class="mitte"><span class="bigi schlecht">✗</span><h1>Gesperrt</h1><p class="muted">${sperre.bis > (p.q?.idx ?? 0) ? `Falsche Antwort. Du setzt bis einschließlich Frage ${sperre.bis + 1} aus.` : "Diese Frage setzt Du aus, danach bist Du wieder dabei."}</p></div>`) };
  if (gebuzzt[bid]) return { key: `bz-warte-${bid}-${!!karte}`, html: seite(`${kopfz}${pos}${txt}<div class="mitte"><h1>Gebuzzert!</h1><p class="muted">Mal sehen, wer schneller war …</p></div>`) };
  return { key: `bz-frei-${bid}-${!!bild[p.q.id]}`, html: seite(karte ? `${kopfz}${pos}<button type="button" class="buzz mitbild" data-buzz aria-label="Buzzern"><img src="${karte}" alt="" draggable="false"></button>` : `${kopfz}${pos}${txt}<button type="button" class="buzz" data-buzz>BUZZ</button>`) };
}
async function buzz() {
  const bid = z.pub.buzzId; if (!bid || gebuzzt[bid] || !["buzz", "buzzed"].includes(z.pub.state)) return;
  gebuzzt[bid] = true; male();
  try { await set(ref(db, `live/${code}/buzzes/${bid}/${z.uid}`), serverTimestamp()); } catch { gebuzzt[bid] = false; male(); }
}

// ---------- Bedienen ----------
document.addEventListener("submit", (e) => { if (e.target.id !== "codeform") return; e.preventDefault(); const c = L.spielcode($("#code").value); if (c.length < 4) { z.fehler = "Bitte den vollständigen Code eingeben."; return male(); } z.fehler = ""; verbinde(c); });
// Buzzern zählt schon beim Aufsetzen des Fingers: schneller, und der Tipp geht nicht verloren, wenn genau dann das Bild ankommt.
// Der Klick unten bleibt für Tastatur und Bedienhilfen; doppelt buzzern verhindert „gebuzzt“.
document.addEventListener("pointerdown", (e) => { if (e.button === 0 && e.target.closest("[data-buzz]")) buzz(); });
document.addEventListener("click", async (e) => {
  const b = e.target.closest("button"); if (!b || b.disabled) return;
  if (b.dataset.pid) {
    b.disabled = true; z.fehler = "";
    try { await set(ref(db, `live/${code}/claims/${b.dataset.pid}`), z.uid); } catch { z.fehler = "Dieser Name ist leider schon vergeben. Sag es misterQ."; male(); }
    return;
  }
  if (b.dataset.a === "vbzu" || b.dataset.a === "vbauf") { vbZu = b.dataset.a === "vbzu"; try { sessionStorage.setItem("sqz-vb-zu", vbZu ? "1" : "0"); } catch { /* privat */ } return male(); }
  if (b.dataset.a === "nichtich") return nichtIch();
  if (b.dataset.a === "neuladen") { b.disabled = true; b.textContent = "Lädt …"; return neuLaden(); }
  // Doppeltipp auf den Knopf der Bildkarte: der zweite Tipp träfe sonst schon eine Antwort, die jetzt dort liegt
  if (performance.now() - wegUm < 400 && b.closest(".eingabe")) return;
  if (b.dataset.wert) return sende(b.dataset.wert);
  if (b.dataset.buzz !== undefined) return buzz();
  if (b.dataset.bildweg !== undefined) return z.pub.q && bildVerlassen(z.pub.q.id);
  const q = z.pub.q; if (!q) return;
  if (b.dataset.taste) { const k = b.dataset.taste; if (k === "⌫") eingabe.zahl = eingabe.zahl.slice(0, -1); else if (eingabe.zahl.length < 12 && !(k === "," && eingabe.zahl.includes(","))) eingabe.zahl += k; return zeichneEingabe(q); }
  if (b.dataset.folge !== undefined) { const i = +b.dataset.folge; eingabe.folge = eingabe.folge.includes(i) ? eingabe.folge.filter((x) => x !== i) : [...eingabe.folge, i]; return zeichneEingabe(q); }
  if (b.dataset.senden === "zahl" && eingabe.zahl) return sende(eingabe.zahl);
  if (b.dataset.senden === "folge") return sende(eingabe.folge.join(","));
});
/** „Nicht Du?“: nachfragen, dann den eigenen Namen freigeben (die Regeln erlauben nur das Löschen des eigenen Eintrags). Danach wieder die Namensliste. */
function nichtIch() {
  const pid = ich(), name = z.roster[pid]?.name; if (!pid || $("#nichtich")) return;
  const d = document.createElement("div"); d.id = "nichtich"; d.className = "pop"; d.setAttribute("role", "dialog"); d.setAttribute("aria-modal", "true"); d.setAttribute("aria-labelledby", "nichtich-t");
  d.innerHTML = `<div class="popk"><h2 id="nichtich-t">Du bist nicht ${esc(name)}?</h2><p class="muted">Dann gib den Namen wieder frei und wähl Deinen eigenen. ${esc(name)} kann sich danach selbst einwählen.</p><button type="button" class="prim breit" data-ni="ja">Namen freigeben</button><button type="button" class="leise" data-ni="nein">Doch, ich bin ${esc(name)}</button></div>`;
  document.body.append(d);
  d.addEventListener("click", async (e) => {
    const k = e.target.closest("[data-ni]")?.dataset.ni; if (!k && e.target !== d) return;
    d.remove(); if (k !== "ja") return;
    try { await set(ref(db, `live/${code}/claims/${pid}`), null); set(ref(db, `live/${code}/presence/${z.uid}`), null).catch(() => {}); praesenz = false; namenAb = 0; }
    catch { z.fehler = "Das hat nicht geklappt. Sag es misterQ."; male(); }
  });
}
// Neue Version: als Fenster melden, nie während einer Frage. „Später“ fragt erst wieder, wenn die App neu nach vorn kommt.
const meins = document.querySelector('meta[name="sqz-build"]').content;
let spaeter = false;
async function pruefe() {
  if (spaeter || $("#neuversion") || z.pub.phase === "frage") return;
  try { const { build } = await (await fetch(new URL("../../version.json", import.meta.url), { cache: "no-store" })).json(); if (!(build > meins) || z.pub.phase === "frage") return;
    const d = document.createElement("div"); d.id = "neuversion"; d.className = "pop"; d.setAttribute("role", "dialog"); d.setAttribute("aria-modal", "true"); d.setAttribute("aria-labelledby", "neuv-t");
    d.innerHTML = `<div class="popk"><h2 id="neuv-t">Neue Version ist da</h2><p class="muted">Kurz neu laden, dann bist Du auf dem neuesten Stand. Du bleibst eingewählt.</p><button type="button" class="prim breit" data-neuv="ja">Jetzt neu laden</button><button type="button" class="leise" data-neuv="nein">Später</button></div>`;
    d.querySelector("[data-neuv=ja]").onclick = (e) => { e.currentTarget.disabled = true; e.currentTarget.textContent = "Lädt …"; neuLaden(build); };
    d.querySelector("[data-neuv=nein]").onclick = () => { spaeter = true; d.remove(); };
    document.body.append(d); d.querySelector("[data-neuv=ja]").focus();
  } catch { /* offline */ }
}
setInterval(pruefe, 120000);
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") { spaeter = false; pruefe(); } });
// Die Home-Bildschirm-App kommt manchmal aus dem Ruhezustand zurück, ohne „visibilitychange“ zu melden
addEventListener("pageshow", (e) => { if (e.persisted) { spaeter = false; pruefe(); } });
addEventListener("focus", () => pruefe());
pruefe();
male();
