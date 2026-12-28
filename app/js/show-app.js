// Bereich „Show“ nach dem Entwurf (Durchstich): Ablaufleiste, WEITER mit Leertaste, R und F, Lösung nur im Pult, Wertung, Einlass.
// Filme laufen auf der Leinwand (Mac-App); danach zeigt sie das Grundbild und Martin entscheidet mit WEITER, wann es weitergeht. Noch ohne Töne, Pausen-Countdown und Siegerfilm. Spielzustand in der Datenbank unter live/<Spielcode>.
import { isMac, mac, readBlob } from "./mac.js?v=202612282005";
import { kopf } from "./kopf.js?v=202612282005";
import { setzeOrdner } from "./ordner.js?v=202612282005";
import * as A from "./abend-werk.js?v=202612282005";
import * as S from "./spieler-werk.js?v=202612282005";
import * as H from "./handybilder.js?v=202612282005";
import { SPIELARTEN, spielart, filmKey, oeffne, datei, altesBild, rundenDatei } from "./fragen-werk.js?v=202612282005";
import * as L from "./live.js?v=202612282005";
import * as W from "./show-werk.js?v=202612282005";
import * as T from "./technik-werk.js?v=202612282005";
import { auth, db, HOST_UID, HANDY_URL } from "./fb.js?v=202612282005";
import { GoogleAuthProvider, signInWithPopup, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { ref, set, update, onValue, get } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";

let app = document.createElement("div");
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const s = { user: undefined, x: null, sp: null, plan: null, code: "", st: null, hist: [], claims: {}, presence: {}, answers: {}, buzzes: {}, fehler: "", busy: "", ansicht: "team", punkteAus: false, uhr: 0 };
const ab = [];             // Abmelden der Datenbank-Hörer
let laufHoerer = [];       // Hörer der laufenden Frage
const pfad = (p = "") => `live/${s.code}${p ? "/" + p : ""}`;

// ---------- Laden ----------
async function tue(text, work) { s.busy = text; s.fehler = ""; zeichne(); try { await work(); } catch (e) { s.fehler = e.message || String(e); } s.busy = ""; zeichne(); }
async function lade() {
  const info = await mac("info"); if (!info.games) throw new Error("Diese Mac-App ist zu alt."); setzeOrdner(info);
  const r = await A.abende(); s.x = A.waehle(r.liste); if (!s.x) return;
  s.sp = S.spielerVon(s.x.abend); s.code = L.spielcode(s.x.abend.code);
  const kat = await A.katalog().catch(() => null), z = A.zeitplan(s.x.abend), plan = [];
  for (const { id } of z.folge) {
    const b = s.x.abend.blocks.find((x) => x.id === id); if (!b || b.reserve) continue;
    const e = { block: b, fragen: null, w: null, fehlt: "" };
    if (b.type === "runde") {
      const d = kat ? A.deckVon(kat, b).d : null;
      if (!d?.block) e.fehlt = b.besonders || "kein Deck aus dem Fragenmanager";
      else { try { e.w = await oeffne(d.block); e.fragen = e.w.block.fragen.map((nr) => ({ ...e.w.fragen.get(nr).f, nummer: nr })); } catch (err) { e.fehlt = "Deck nicht lesbar: " + (err.message || err); } }
    }
    plan.push(e);
  }
  if (!plan.length) throw new Error("Der Abend hat noch keine Blöcke.");
  s.plan = plan;
}

/** Spieler und Teams in die Datenbank, Stand holen oder neu beginnen. */
async function verbinde() {
  const pl = s.sp.players.filter((p) => !p.fehlt && p.name), roster = {}, teams = {};
  for (const p of pl) roster[p.id] = { name: p.name, team: p.team };
  for (const t of s.sp.teams) teams[t.id] = { name: t.name, farbe: t.farbe };
  const alt = (await get(ref(db, pfad("claims")))).val() || {};
  const weg = {}; for (const pid of Object.keys(alt)) if (!roster[pid]) weg["claims/" + pid] = null;
  await update(ref(db, pfad()), { roster, teams, ...weg });
  const st = (await get(ref(db, pfad("private/stand")))).val();
  s.st = st && st.abend === s.x.pfad && s.plan[st.bi] ? { ...W.neuerStand(), ...st, pp: st.pp || {}, locks: st.locks || {}, buzz: st.buzz || null, wertung: st.wertung ? { treffer: [], je: {}, schnellster: null, ...st.wertung } : null } : neuerLauf();
  s.hist = [];
  ab.push(onValue(ref(db, pfad("claims")), (x) => { s.claims = x.val() || {}; zeichne(); }));
  ab.push(onValue(ref(db, pfad("presence")), (x) => { s.presence = x.val() || {}; zeichne(); }));
  ab.push(onValue(ref(db, pfad("lauftext")), (x) => { s.lauftext = String(x.val() || ""); zeichne(); }, () => {}));
  await veroeffentliche();
  diaHoch();
}

// ---------- Hilfen ----------
const eintrag = () => s.plan?.[s.st?.bi];
const frage = () => eintrag()?.fragen?.[s.st.qi] || null;
/** Neuer Stand mit eigener Kennung. Sie steckt in den Schlüsseln von Fragen, Buzzes und Bildern: Die Handys merken sich, was sie
 *  schon gebuzzert, beantwortet und geladen haben. Ohne Kennung blockierte „Von vorn“ den Buzzer oder zeigte ein altes Bild. */
const neueKennung = () => "_" + Date.now().toString(36);
const neuerLauf = () => ({ ...W.neuerStand(), ...L.standard(s.plan[0].fragen?.[0]), lauf: neueKennung(), abend: s.x.pfad, phase: W.erster(s.plan[0].block) });
const qid = (st = s.st) => `q${st.bi}_${st.qi}${st.lauf || ""}`;
const buzzId = (st = s.st) => `b${st.bi}_${st.qi}_${st.buzzN || 0}${st.lauf || ""}`;
const pidByUid = () => Object.fromEntries(Object.entries(s.claims).map(([pid, uid]) => [uid, pid]));
const spieler = (pid) => s.sp.players.find((p) => p.id === pid);
const team = (id) => s.sp.teams.find((t) => t.id === id);
/** Fester Zufall je Frage, damit eine Sequence nach Neuladen des Pults gleich gemischt bleibt. */
function zufall(seed) { let h = 2166136261; for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); return ((h ^= h >>> 16) >>> 0) / 4294967296; }; }
function handyFrage(st = s.st) {
  const e = s.plan[st.bi], f = e.fragen[st.qi], r = L.fuerHandy(f, { id: qid(st), idx: st.qi, count: e.fragen.length, zufall: zufall(s.code + qid(st)) });
  // Buzzin: Rundeneinstellung „Frage aufs Handy“ (Abend vorbereiten); Standard wie dort: an, außer bei Film-Runden
  if (f.art === "buzzin" && !(e.block.settings?.frage ?? e.block.medien !== "Film")) r.q.text = "";
  return r;
}
const loesung = (f) => [f.loesung, f.einheit].filter(Boolean).join(" ");

// ---------- Datenbank ----------
const bilder = new Set(), bereit = new Set();   // bilder: Hochladen begonnen, bereit: liegt in der Datenbank
const bildUrl = new Map();   // hochgeladene Titel- und Fragebilder, für die Miniatur unter „Auf den Handys“
async function bildHoch(st) {
  const e = s.plan[st.bi], f = e.fragen?.[st.qi], id = qid(st); if (!f || bilder.has(id)) return false;
  const d = datei(e.w, f.nummer, "bild"); if (!d) return false;
  bilder.add(id);
  try {
    const url = d.path ? await klein(URL.createObjectURL(await readBlob(d.path))) : await klein(await altesBild(e.w, f.nummer));
    if (!url) { bilder.delete(id); return false; }
    await set(ref(db, pfad("bilder/" + id)), url); bereit.add(id); bildUrl.set(id, url);
    return true;
  } catch { bilder.delete(id); return false; }
}
/** Titelbild einer Runde (im Fragenmanager beim SQUIZZZzZ bestätigt) einmal hochladen; die Handys holen es unter bilder/t<Block>. */
const titelId = (bi) => "t" + bi + (s.st?.lauf || "");
async function titelHoch(bi) {
  const e = s.plan?.[bi], id = titelId(bi); if (e?.block.type !== "runde" || !e.w || bilder.has(id)) return false;
  const d = rundenDatei(e.w, "titelbild"); if (!d?.path) return false;
  bilder.add(id);
  try { const url = await klein(URL.createObjectURL(await readBlob(d.path)), 1600); if (!url) { bilder.delete(id); return false; } await set(ref(db, pfad("bilder/" + id)), url); bereit.add(id); bildUrl.set(id, url); return true; }
  catch { bilder.delete(id); return false; }
}
/** Titelbild der laufenden Runde, zwischen den Blöcken schon das der nächsten. */
function titelVorbereiten(st) {
  for (const bi of ["block", "end", "check"].includes(st.phase) ? [st.bi + 1] : [st.bi]) titelHoch(bi).then((neu) => { if (neu && s.st?.bi === bi) veroeffentliche(); });
}
/**
 * Diashow zwischen den Runden: Bilder einmal beim Start der Show hochladen (bilder/d0, d1, …).
 * dia.liste: [{ k, team? }] der fertigen Bilder, dia.wappen: { teamId: k } für die Teamliste im Foyer.
 */
const dia = { liste: [], wappen: {}, lauf: 0 };
/** Schon umgewandelte Diashow-Bilder dieser Sitzung: Schlüssel → { frei }. Bleibt beim Wechsel zwischen den Bereichen erhalten,
 *  so wandelt das Pult beim erneuten Prüfen nur neue oder geänderte Dateien um. */
const diaFertig = new Map();
async function diaHoch() {
  // Die bisherigen Wappen bleiben stehen, bis die neuen da sind: Vorher war dia.wappen hier kurz leer, und Leinwand und Handys
  // zeigten beim Laden der Show einige Sekunden Kürzel statt Wappen (Martin, 13.12.2026).
  // Ebenso die Diashow-Liste: beim erneuten Prüfen läuft die alte weiter, bis die neue fertig ist (sonst fielen die Handys kurz ins Foyer).
  const n = ++dia.lauf, wappenNeu = {}, liste = [], erstes = !dia.liste.length; if (erstes) dia.liste = liste;
  const [ordner, std] = await Promise.all([H.ordnerFuer(s.x.abend.name, s.sp.foyer.ordner), H.standardBilder()]);
  const wap = await H.wappen(ordner, s.sp.teams), folge = H.folge(std, wap, s.sp.teams);
  for (const [i, b] of folge.entries()) {
    if (n !== dia.lauf) return;
    if (b.logo) { liste.push({ k: "logo" + i, logo: true }); continue; }
    try {
      // Fester Schlüssel je Datei (Inhalt), nicht je Platz in der Reihenfolge: Die Reihenfolge wird bei jedem Laden
      // neu gemischt, die Handys merken sich Bilder aber unter ihrem Schlüssel. Mit „d0, d1, …“ zeigte ein Handy nach dem
      // Neuladen des Pults Lissi im Rahmen eines Wappens (Martin, 13.12.2026). Eine ersetzte Datei bekommt einen neuen Schlüssel.
      const blob = await readBlob(b.path), k = "d" + inhaltHash(new Uint8Array(await blob.arrayBuffer()));
      let frei = diaFertig.get(k)?.frei;
      if (frei === undefined) {
        // Staff-Bilder (Bühne mit Figur, Hintergrund durchsichtig) füllen den Handy-Bildschirm: 1600 px und durchsichtig lassen
        const url = await klein(URL.createObjectURL(blob), b.team ? 1200 : 1600, !b.team); if (!url) continue;
        await set(ref(db, pfad("bilder/" + k)), url);
        frei = !b.team && await durchsichtigUrl(url); diaFertig.set(k, { frei });
      }
      liste.push(b.team ? { k, team: b.team } : frei ? { k, frei: true } : { k });
      const t = s.sp.teams.find((x) => wap[x.id] === b.path); if (t) { wappenNeu[t.id] = k; dia.wappen = { ...dia.wappen, [t.id]: k }; }
      if (erstes) veroeffentliche();
    } catch { /* Bild nicht lesbar: auslassen */ }
  }
  if (n !== dia.lauf) return;
  dia.liste = liste; dia.wappen = wappenNeu; veroeffentliche();   // Teams ohne Wappen (Datei entfernt) fallen jetzt heraus
  // Alte Diashow-Bilder (frühere Schlüssel) aus der Datenbank räumen
  try {
    const da = new Set(dia.liste.map((x) => x.k)), alt = Object.keys((await get(ref(db, pfad("bilder")))).val() || {});
    const weg = Object.fromEntries(alt.filter((k) => /^d/.test(k) && !da.has(k)).map((k) => ["bilder/" + k, null]));
    if (Object.keys(weg).length) await update(ref(db, pfad()), weg);
  } catch { /* nicht schlimm */ }
}
/** Kurzer, fester Schlüssel aus dem Inhalt einer Datei (FNV-1a, 32 Bit, Basis 36, dazu die Länge). */
function inhaltHash(b) { let h = 2166136261; for (let i = 0; i < b.length; i++) h = Math.imul(h ^ b[i], 16777619); return (h >>> 0).toString(36) + b.length.toString(36); }
/**
 * Bilder für die Handys als AVIF (Martin, 13.12.2026): rund 60 % kleiner als JPEG, durchsichtige Bilder über 90 % kleiner als PNG.
 * Safari kann AVIF nicht erzeugen, deshalb wandelt die Mac-App um (macOS ImageIO). Kann sie es nicht (ältere Mac-App,
 * Pult im Browser), bleibt es bei JPEG/PNG. Handys ohne AVIF (iOS 15 und älter) zeigen „Bild nur auf neueren Handys“.
 */
let avifGeht = true;
async function alsAvif(png) {
  if (!avifGeht || !isMac()) return null;
  try { const r = await mac("avif", { data: png, q: 0.7 }); if (r?.data?.startsWith("data:image/avif")) return r.data; }
  catch (e) { if (/Unbekannter Befehl/.test(String(e?.message || e))) avifGeht = false; }   // nur eine alte Mac-App schaltet AVIF ab; ein einzelnes Problembild nicht
  return null;
}
/**
 * Bild für die Handys verkleinern: höchstens 900 px (Titelbild 1600 px, weil es den ganzen Bildschirm füllt), JPEG.
 * Hat das Bild durchsichtige Stellen (Wappen, Logos als PNG), bleibt es PNG und damit durchsichtig; JPEG kennt keine
 * Durchsichtigkeit und füllt sie schwarz. Damit die Datei klein bleibt, dann höchstens 600 px; außer bei bildschirmfüllenden
 * Bildern (voll, z. B. Staff auf der Bühne): die bleiben groß. WebP wäre kleiner, aber Safari (und damit die Mac-App) kann es
 * nicht erzeugen und liefert still PNG (geprüft 13.12.2026).
 */
function klein(src, max = 900, voll = false) {
  return new Promise((ok) => {
    if (!src) return ok(null);
    const im = new Image();
    im.onload = async () => {
      const c = document.createElement("canvas"), g = c.getContext("2d", { willReadFrequently: true });
      const masse = (m) => { const k = Math.min(1, m / Math.max(im.width, im.height)); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k); g.clearRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height); };
      masse(max);
      const avif = await alsAvif(c.toDataURL("image/png"));
      if (avif) return ok(avif);
      if (durchsichtig(g, c.width, c.height)) { if (max > 600 && !voll) masse(600); return ok(c.toDataURL("image/png")); }
      ok(c.toDataURL("image/jpeg", 0.8));
    };
    im.onerror = () => ok(null); im.src = src;
  });
}
/** Hat ein fertiges Bild (Data-URL) durchsichtige Stellen? Für Staff auf der Bühne. */
function durchsichtigUrl(url) {
  return new Promise((ok) => { const im = new Image(); im.onload = () => { const c = document.createElement("canvas"), g = c.getContext("2d", { willReadFrequently: true }); c.width = Math.min(im.width, 200); c.height = Math.round(im.height * c.width / im.width); g.drawImage(im, 0, 0, c.width, c.height); ok(durchsichtig(g, c.width, c.height)); }; im.onerror = () => ok(false); im.src = url; });
}
/** Gibt es im Bild Pixel, die nicht ganz deckend sind? */
function durchsichtig(g, w, h) {
  try { const d = g.getImageData(0, 0, w, h).data; for (let i = 3; i < d.length; i += 4) if (d[i] < 250) return true; } catch { /* nicht lesbar */ }
  return false;
}

function oeffentlich() {
  const st = s.st, e = eintrag(), b = e?.block, f = frage();
  const { ordner, wlan: _alt, ...foyer } = s.sp.foyer, wlan = T.wlanVon(s.x.abend);
  const pub = { v: 1, abend: s.x.abend.name, foyer, phase: "foyer", state: null };
  if (dia.wappen && Object.keys(dia.wappen).length) pub.wappen = dia.wappen;
  if (st.phase === "aus") pub.phase = "ende";
  else if (b?.type === "runde" && (st.phase === "intro" || st.phase === "start")) { pub.phase = "titel"; pub.runde = { titel: b.title, deck: b.deck || "", ...(bereit.has(titelId(st.bi)) ? { titelbild: titelId(st.bi) } : {}) }; }
  else if (f && ["show", "time", "sol", "fast", "open", "buzzed", "solved"].includes(st.phase)) {
    const { q, key } = handyFrage();
    pub.phase = "frage"; pub.runde = { titel: b.title, ...(bereit.has(titelId(st.bi)) ? { titelbild: titelId(st.bi) } : {}) }; pub.q = { ...q, bild: bereit.has(qid()) ? true : datei(e.w, f.nummer, "bild") ? "kommt" : false }; pub.dauer = st.dauer;
    pub.state = { show: "show", time: st.zu ? "closed" : "open", sol: "reveal", fast: "fast", open: "buzz", buzzed: "buzzed", solved: "solved" }[st.phase];
    if (st.phase === "sol" || st.phase === "fast") pub.reveal = { key, loesung: loesung(f), zusatz: f.zusatz || "", ...(f.art === "nearest" ? { treffer: st.wertung?.treffer || [], naechste: (st.wertung?.treffer || []).map((pid) => spieler(pid)?.name || ""), abstand: st.wertung?.je[st.wertung.treffer[0]]?.abstand ?? null } : {}) };
    if (st.phase === "fast") { const sn = st.wertung?.schnellster, p = sn && spieler(sn.pid); pub.schnellster = p ? { name: p.name, team: team(p.team)?.name || "", ms: sn.ms } : null; pub.zwei = W.zweiJetzt(s.plan, st); }
    if (f.art === "buzzin") {
      pub.buzzId = buzzId(); pub.locks = Object.fromEntries(Object.entries(st.locks).map(([uid, l]) => [uid, { bis: l.bis }]));
      if (st.buzz) pub.buzz = { uid: st.buzz.uid, name: spieler(st.buzz.pid)?.name || "" };
      if (st.phase === "solved") pub.reveal = { loesung: loesung(f), zusatz: f.zusatz || "" };
    }
  }
  // Leinwand: vor der ersten Runde läuft die Einlass-Schleife (Feld heißt weiter „vorfilm“, damit Leinwand und Datenbank passen)
  // Mit Einlass-Block: die Schleife läuft genau, solange er dran ist; danach (ab „Start the Show“) das Grundbild.
  // Ältere Abende ohne Einlass-Block: bis zur ersten Runde.
  const gespielt = s.plan.some((x, k) => x.block.type === "runde" && (k < st.bi || (k === st.bi && !["intro", "start", "block"].includes(st.phase))));
  const mitEinlass = s.plan.some((x) => x.block.vorfilm);
  pub.leinwand = { vorfilm: pub.phase === "foyer" && (mitEinlass ? !!b?.vorfilm && st.phase === "block" : !gespielt), ...(wlan?.name ? { wlan: { name: wlan.name, pass: wlan.pass || "" } } : {}) };
  // Rundenstart: das Logo blendet aus, „Jetzt kommt …“ ein und bleibt stehen, bis WEITER Frage 1 startet
  if (b?.type === "runde" && st.phase === "start") pub.leinwand.jetzt = b.title;
  if (s.qrLeinwand) pub.leinwand.qr = true;
  // Pause: Countdown auf der Leinwand, Ende aus dem Pausenblock des Abends (Martin, 14.12.2026)
  if (b?.type === "pause" && st.phase === "block" && st.pauseBi === st.bi && st.pauseBis) pub.leinwand.pause = { bis: st.pauseBis };
  // Während „Start the Show“ läuft, zeigen die Handys „Willkommen bei SQUIZZZzZ“ (wie beim Öffnen der App)
  // „Willkommen“ nur, solange der Anfangsfilm läuft; ist er vorbei, steht das Pult noch beim Block (Martin entscheidet mit WEITER)
  if (st.phase === "block" && istStartFilm(b) && mitEinlass && !/^(ende|gestoppt)$/.test(film.stand)) pub.willkommen = true;
  // Diashow auf den Handys (Logo, Wappen, Staff auf dem Funkeln): mit Einlass-Block ab dem Ende von „Start the Show“,
  // vorher kennt jeder sein Team aus dem Foyer. Ältere Abende ohne Einlass: erst nach der ersten gespielten Runde.
  const nachEinlass = mitEinlass && s.plan.findIndex((x) => x.block.vorfilm) < st.bi && !pub.willkommen;
  const nachRunde = s.plan.some((x, k) => x.block.type === "runde" && (k < st.bi || (k === st.bi && st.phase === "end")));
  // Lounge: auch ohne Bilder, damit ein Lauftext aus Technik trotzdem läuft
  if (pub.phase === "foyer" && (mitEinlass ? nachEinlass : nachRunde)) { pub.lounge = true; if (dia.liste.some((x) => !x.logo)) pub.dia = dia.liste; }
  return pub;
}
/**
 * Kasten „Auf den Handys“: was die Handys gerade wirklich zeigen, abgeleitet aus dem, was das Pult veröffentlicht.
 * Begriffe (Martin, 13.12.2026): Foyer = Name, Team und Teamliste beim Ankommen; Lounge = zwischen den Runden (Bilder oder Lauftext).
 * Rechts eine Miniatur: Titel- bzw. Fragebild, sonst Sternenhimmel mit Logo. Ein gesetzter Lauftext blinkt, Klick führt zur Technik.
 */
function handyKasten(i) {
  const pub = oeffentlich(), lt = s.lauftext;
  let [titel, text] = i.handy, bild = null;
  if (pub.phase === "foyer") {
    if (pub.willkommen) [titel, text] = ["Willkommen", "„Willkommen bei SQUIZZZzZ“, solange Start the Show läuft."];
    else if (pub.lounge) [titel, text] = lt ? ["Lounge · Lauftext", "Statt der Bilder läuft der Text."] : ["Lounge", "Staff, Wappen und Logo im Wechsel."];
    else [titel, text] = ["Foyer", "Name, Team und Teamliste."];
  } else if (pub.phase === "titel" || pub.phase === "frage") bild = (pub.phase === "frage" && pub.q?.bild === true && bildUrl.get(pub.q.id)) || bildUrl.get(pub.runde?.titelbild) || null;
  const mini = bild ? `<img src="${bild}" alt="">` : pub.phase === "foyer" && pub.lounge && lt ? `<span class="mlauf">${esc(lt)}</span>` : `<img class="mlogo" src="img/logo.png" alt="">`;
  const lauf = lt ? `<a class="hlauf" href="#technik" title="Zur Technik, dort lässt sich der Lauftext löschen">Lauftext: „${esc(lt)}“</a>` : "";
  return `<section class="box handy"><div class="htext"><span class="kind">AUF DEN HANDYS</span><b>${esc(titel)}</b><span class="muted">${esc(text)}</span>${lauf}</div><div class="hmini" aria-hidden="true">${mini}</div></section>`;
}
let schreibt = Promise.resolve();
/** Der Anfangsfilm: Block „Start the Show“ aus dem Rahmen (f1) oder ein Film mit diesem Titel. */
const istStartFilm = (b) => b?.type === "film" && !b.vorfilm && (b.id === "f1" || /start the show/i.test(b.title || ""));

// ---------- Filme auf der Leinwand ----------
// Die Leinwand spielt Filme über die Mac-App (Befehl direkt, nicht über die Datenbank):
// Film-Blöcke, beim Rundentitel Lissis Erklärfilm, in Runden der Clip je Frage und danach die Auflösung (Film oder Bild).
// Nach einem Film zeigt die Leinwand das Grundbild und das Pult wartet auf WEITER (nie von selbst weiter, Martin 12.12.2026).
const film = { key: "", id: "", stand: "", text: "", vor: false, t: 0, d: 0, pause: false, laut: null, tonLaut: null, nochmal: null, art: "", titel: "", bild: false, buzzPause: false, zieh: false };
/**
 * Erklärfilm einer Runde, sonst "": der für diesen Abend gewählte, sonst der vom Fragenmanager. Gibt es je Spielart einen
 * (Buzzin, Keypad), dann nur der bestätigte für die Spielart des Decks, nie still der andere (Martin, 27.12.2026).
 */
const erklaerDatei = (bi) => {
  const e = s.plan?.[bi]; if (e?.block.type !== "runde") return ""; if (e.block.erklaerfilm) return e.block.erklaerfilm; if (!e.w) return "";
  const d = rundenDatei(e.w, filmKey(e.w)); return d && (!e.w.spielInfo.filmJe || d.bestaetigt) ? d.path : "";
};
const erklaerName = (bi) => { const w = s.plan?.[bi]?.w; return w?.spielInfo.filmJe ? "Erklärfilm " + (SPIELARTEN[spielart(w)] || "") : "Erklärfilm"; };
const naechsterTitel = () => { const nb = s.plan[s.st.bi + 1]?.block; return nb ? `WEITER geht zu „${nb.title}“, wenn Du so weit bist.` : "WEITER beendet die Show."; };
/**
 * Was die Leinwand im jetzigen Schritt zeigen soll: { pfad, art, titel, halten } oder null (Grundbild).
 * Clip je Frage (Verhalten wie in APP-005): Buzzin: läuft bei „Buzzer frei“, pausiert beim Buzz, läuft bei Falsch weiter;
 * Richtig oder Auflösen: Auflösung, sonst Grundbild. Keypad: Clip ab „Frage zeigen“, bei der Lösung die Auflösung, sonst bleibt der Clip.
 * Clips bleiben am Ende auf dem letzten Bild stehen (halten), damit man es noch erraten kann.
 */
function leinwandSoll(st) {
  const e = st && s.plan?.[st.bi], b = e?.block; if (!e) return null;
  if (st.phase === "block" && b.type === "film" && !b.vorfilm && b.datei) return { pfad: b.datei, art: "block", titel: b.title };
  if (st.phase === "intro") { const p = erklaerDatei(st.bi); return p ? { pfad: p, art: "erkl", titel: "Erklärfilm: " + b.title } : null; }
  const f = e.fragen?.[st.qi]; if (!f || !e.w || !["show", "time", "sol", "fast", "open", "buzzed", "solved"].includes(st.phase)) return null;
  const clip = datei(e.w, f.nummer, "clip")?.path, aufl = datei(e.w, f.nummer, "aufloesung")?.path, nr = st.qi + 1;
  const C = clip ? { pfad: clip, art: "clip", titel: `Frage ${nr}: Clip`, halten: true } : null, A = aufl ? { pfad: aufl, art: "aufl", titel: `Frage ${nr}: Auflösung`, halten: true } : null;
  if (f.art === "buzzin") return st.phase === "solved" ? A : C;
  return ["sol", "fast"].includes(st.phase) ? A || C : C;
}
function filmSteuern() {
  const st = s.st;
  // Nur vorwärts (WEITER, R/F, Sprung nach vorn): Öffnen, Neuladen, Zurück und Runde abbrechen starten keinen Film
  const vor = film.vor; film.vor = false;
  const soll = leinwandSoll(st), key = soll ? `${st.bi}|${st.qi}|${soll.art}|${soll.pfad}` : "";
  if (key === film.key) return buzzPause(st);
  // Was gerade zu sehen ist (auch ein stehendes letztes Bild), weich ausblenden
  const weg = () => { if (film.id && !/^(gestoppt|fehler)$/.test(film.stand)) mac("leinwandFilm", { aus: true }).catch(() => {}); };
  if (key && !vor) { weg(); Object.assign(film, { key, id: "", stand: "still", text: "", art: soll.art, titel: soll.titel, bild: false, buzzPause: false }); film.nochmal = { st, nach: st, wie: "Nicht gestartet" }; return; }
  weg();
  Object.assign(film, { key, id: "", stand: "", text: "", t: 0, d: 0, pause: false, art: soll?.art || "", titel: soll?.titel || "", bild: false, buzzPause: false });
  if (!key) return;
  if (!isMac()) { Object.assign(film, { stand: "fehler", text: "Filme spielt nur die Mac-App ab." }); return; }
  film.id = `${st.bi}-${Date.now()}`; film.stand = "startet";
  mac("leinwandFilm", { pfad: soll.pfad, id: film.id, ...(soll.halten ? { halten: true } : {}) }).catch((e) => { if (film.key === key) { Object.assign(film, { stand: "fehler", text: e.message || String(e) }); zeichne(); } });
}
/** Buzz: genau dieser Clip pausiert; bei Falsch (wieder „Buzzer frei“) läuft er an derselben Stelle weiter. */
function buzzPause(st) {
  if (film.art !== "clip" || film.stand !== "laeuft") return;
  const soll = st?.phase === "buzzed"; if (soll === film.buzzPause) return;
  film.buzzPause = soll; mac("leinwandSteuer", { was: soll ? "pause" : "spiel" }).then(filmZeit).catch(() => {});
}
addEventListener("sqz-leinwand", (ev) => {
  const d = ev.detail || {};
  if (d.art === "zu") { s.leinwandZu = true; if (/^(startet|laeuft)$/.test(film.stand)) film.stand = "still"; return zeichne(); }
  if (d.art === "zeit") return filmZeit(d);
  if (!d.id || d.id !== film.id) return;
  if (d.art === "laeuft") { film.stand = "laeuft"; film.bild = !!d.bild; buzzPause(s.st); return zeichne(); }
  if (d.art === "fehler") { Object.assign(film, { stand: "fehler", text: d.text || "Der Film lässt sich nicht abspielen." }); return zeichne(); }
  if (d.art === "ende") {
    film.stand = "ende"; film.nochmal = { st: s.st, nach: s.st, wie: "Zu Ende" };
    // Nach „Start the Show“ springt das Pult von selbst zur Begrüßung (nur hier, Martin 13.12.2026)
    if (!s.st) return zeichne();   // Show schon geschlossen
    if (s.st.phase === "block" && istStartFilm(eintrag()?.block) && W.naechster(s.plan, s.st)) { film.nochmal = null; return weiter(); }
    // Ist der Film vor der Pause vorbei (Jovis tanzt), steht gleich das Pausenbild mit Countdown (Martin, 14.12.2026)
    if (s.st.phase === "block" && eintrag()?.block.type === "film" && s.plan[s.st.bi + 1]?.block.type === "pause") { film.nochmal = null; return weiter(); }
    zeichne(); veroeffentliche();   // Handys: aus „Willkommen“ zurück
  }
});
/** Zeitmeldung der Mac-App (zweimal je Sekunde): Balken und Zeit direkt setzen, ganz neu zeichnen nur bei Pause oder Lautstärke. */
function filmZeit(d) {
  const neu = (d.laut !== undefined && d.laut !== film.laut) || (d.tonLaut !== undefined && d.tonLaut !== film.tonLaut);
  if (d.laut !== undefined) film.laut = d.laut;
  if (d.tonLaut !== undefined) film.tonLaut = d.tonLaut;
  if (d.id && d.id === film.id) {
    const umschalt = !!d.pause !== film.pause || (!film.d && !!d.d); film.t = d.t || 0; film.d = d.d || 0; film.pause = !!d.pause;
    if (film.zieh) return;   // Martin zieht gerade am Balken
    if (!umschalt && !neu) { const z = document.getElementById("fzeit"), b = document.getElementById("fbar"); if (z) z.textContent = filmZeitText(); if (b) b.style.width = filmAnteil(); return; }
  }
  zeichne();
}
const mmss = (x) => { x = Math.max(0, Math.round(x || 0)); return `${Math.floor(x / 60)}:${String(x % 60).padStart(2, "0")}`; };
const filmZeitText = () => film.d ? `noch ${mmss(film.d - film.t)}` : "";
const filmAnteil = () => film.d ? `${Math.min(100, (film.t / film.d) * 100).toFixed(1)}%` : "0%";
/** Eingriff in den laufenden Film (Pause, Zurück, Lautstärke) über die Mac-App. */
function filmSteuer(was) {
  mac("leinwandSteuer", { was }).then(filmZeit).catch((e) => { s.fehler = "Film: " + (e.message || e) + (/Unbekannter Befehl/.test(String(e.message || e)) ? " Bitte die neue Mac-App installieren." : ""); zeichne(); });
}
/** Kasten „Film auf der Leinwand“ rechts unter „Auf den Handys“: immer da und so hoch wie dieser, damit nichts springt. */
function filmKasten() {
  const l = film.stand === "laeuft", gestoppt = film.nochmal && s.st === film.nochmal.nach;
  const titel = l || film.stand === "startet" || film.stand === "ende" && film.id && /^(clip|aufl)$/.test(film.art) ? film.titel : gestoppt ? film.nochmal.wie + ": " + film.titel : "";
  const rest = film.stand === "startet" ? "startet …" : l && film.bild ? "Bild" : l ? filmZeitText() : film.stand === "ende" && titel ? "steht" : "";
  const zieh = l && !film.bild && film.d > 0;
  const k = (a, text, an, titelText) => `<button type="button" class="fk-k" data-a="${a}" ${an ? "" : "disabled"} title="${esc(titelText)}" aria-label="${esc(titelText)}">${text}</button>`;
  // Kleines Mischpult: Filme und Töne (Buzzernamen, Jingles) getrennt, damit die Namen über der Musik zu hören sind
  const regler = (name, a, wert, wofuer) => { const da = isMac() && wert !== null && wert !== undefined;
    return `<span class="flaut" title="${esc(wofuer)}"><em>${name}</em>${k(a + "leiser", "−", da && wert > 0, name + " leiser")}<span>${da ? Math.round(wert * 100) + " %" : "– %"}</span>${k(a + "lauter", "+", da && wert < 1, name + " lauter (höchstens wie in der Datei)")}</span>`; };
  return `<section class="box fkasten" aria-label="Film auf der Leinwand"><span class="kind">FILM AUF DER LEINWAND</span>
    <div class="fzeile"><b class="${titel ? "" : "muted"}">${esc(titel || "Kein Film")}</b><span id="fzeit">${esc(rest)}</span></div>
    <div class="fbalken${zieh ? " zieh" : ""}" ${zieh ? `title="Klicken oder ziehen: an diese Stelle springen"` : ""}><i id="fbar" style="width:${l ? filmAnteil() : "0%"}"></i></div>
    <div class="fknoepfe">${k("fpause", l && film.pause ? "▶" : "❚❚", l && !film.bild, l && film.pause ? "Film weiter abspielen" : "Film anhalten, das Bild bleibt stehen")}${k("fzurueck", "↺ 10 s", l && !film.bild, "10 Sekunden zurück")}
      ${gestoppt && !l ? k("fnochmal", "↻ Nochmal", true, "Den Film noch einmal von vorn") : k("fstopp", "■ Stopp", l || film.stand === "startet", "Weich ausblenden, die Leinwand zeigt das Grundbild")}</div>
    <div class="fmisch" aria-label="Mischpult">${regler("Film", "f", film.laut, "Filme und Clips")}${regler("Töne", "t", film.tonLaut, "Namen beim Buzzern, Jingles, Korrekt und Falsch")}</div></section>`;
}
// Balken im Filmkasten: klicken oder ziehen springt an diese Stelle (beim Loslassen)
{
  const anteil = (ev, el) => { const r = el.getBoundingClientRect(); return Math.min(1, Math.max(0, (ev.clientX - r.left) / r.width)); };
  const zeige = (a) => { const b = document.getElementById("fbar"), z = document.getElementById("fzeit"); if (b) b.style.width = (a * 100).toFixed(1) + "%"; if (z) z.textContent = "→ " + mmss(a * film.d); };
  addEventListener("pointerdown", (ev) => { const el = ev.target.closest?.(".fbalken.zieh"); if (!el) return; ev.preventDefault(); film.zieh = true; el.setPointerCapture?.(ev.pointerId); zeige(anteil(ev, el)); });
  addEventListener("pointermove", (ev) => { if (!film.zieh) return; const el = document.querySelector(".fbalken.zieh"); if (el) zeige(anteil(ev, el)); });
  addEventListener("pointerup", (ev) => {
    if (!film.zieh) return; film.zieh = false; const el = document.querySelector(".fbalken.zieh"); if (!el || !film.d) return;
    const zu = anteil(ev, el) * film.d; film.t = zu;
    mac("leinwandSteuer", { was: "springe", zu }).then(filmZeit).catch((e) => { s.fehler = "Film: " + (e.message || e); zeichne(); });
  });
}
function veroeffentliche() {
  if (!s.st) return schreibt;   // späte Rückrufe (z. B. Titelbild fertig) nach geschlossener Show
  const vorher = film.key + "|" + film.stand;
  filmSteuern();   // zuerst: der Filmstand bestimmt mit, was die Handys zeigen („Willkommen“)
  // Hat sich der Film geändert (z. B. Zurück zum Pausenfilm: er steht wieder mit „Nochmal“ im Kasten), neu zeichnen (Martin, 14.12.2026)
  if (film.key + "|" + film.stand !== vorher) zeichne();
  const st = s.st, pub = oeffentlich();
  hoereFrage(); titelVorbereiten(st); vorbereiten(st);
  schreibt = schreibt.then(async () => {
    try { await update(ref(db, pfad()), { public: pub, "private/stand": st }); }
    catch (e) { s.fehler = "Die Handys sind gerade nicht erreichbar: " + (e.code || e.message || e); zeichne(); }
  });
  zeitUm(); timerTon();
  return schreibt;
}
let hoertAuf = "";
function hoereFrage() {
  const f = frage(), k = f && (f.art === "buzzin" ? buzzId() : qid());
  if (k === hoertAuf) return; hoertAuf = k;
  laufHoerer.forEach((u) => u()); laufHoerer = []; s.answers = {}; s.buzzes = {};
  if (!f) return;
  if (f.art === "buzzin") laufHoerer.push(onValue(ref(db, pfad("buzzes/" + k)), (x) => { s.buzzes = x.val() || {}; buzzKam(); }));
  else laufHoerer.push(onValue(ref(db, pfad("answers/" + k)), (x) => { s.answers = x.val() || {}; ticke(); const li = app.querySelector("section.box.liste"); if (li) li.innerHTML = rechteListe(); }));
}
function buzzKam() {
  if (!s.st) return;   // Show schon geschlossen, ein später Datenbank-Rückruf
  if (s.st.phase !== "open") return zeichne();
  const b = W.ersterBuzz(s.buzzes, s.st.locks, pidByUid()); if (!b) return zeichne();
  s.hist.push(s.st); s.st = { ...s.st, phase: "buzzed", buzz: { uid: b.uid, pid: b.pid, t: b.t } }; buzzName(b.pid);
  zeichne(); veroeffentliche();
}
// Antwortzeit: nach Ablauf sind die Antworten zu. Läuft auch nach Neuladen des Pults weiter.
let zeitTimer = 0;
function zeitUm() {
  clearTimeout(zeitTimer);
  if (!s.st || s.st.phase !== "time" || s.st.zu) return;
  if (!s.st.seit) { s.st.seit = Date.now(); }
  const rest = s.st.seit + s.st.dauer * 1000 + 600 - Date.now();
  zeitTimer = setTimeout(() => { if (s.st?.phase === "time" && !s.st.zu) { s.st = { ...s.st, zu: true }; zeichne(); veroeffentliche(); } }, Math.max(0, rest));
}
/**
 * Countdown-Ton (Timer_10.mp3 aus dem Soundscheme, Martin 13.12.2026): startet so, dass er genau bei 0 endet.
 * Bei 20 s also erst in den letzten 10 s, bei 5 s ab seiner Mitte. Ändert sich die Zeit, wird neu geplant;
 * schließt WEITER die Antworten vorher, verstummt er.
 */
const timer = { key: "", t: 0, bis: 0 };
function timerTon() {
  const st = s.st, laeuft = st?.phase === "time" && !st.zu && st.seit;
  const key = laeuft ? `${qid(st)}|${st.seit}|${st.dauer}` : "";
  if (key === timer.key) return;
  const war = timer.key; clearTimeout(timer.t); timer.key = key;
  if (war && Date.now() < timer.bis) mac("tonStopp", {}).catch(() => {});
  if (!key || !isMac()) { timer.bis = 0; return; }
  const ende = st.seit + st.dauer * 1000, rest = ende - Date.now(); timer.bis = ende;
  if (rest <= 300) return;
  const los = (ab) => { if (timer.key === key) mac("ton", { pfad: TON.timer, timer: true, ab }).catch(() => {}); };
  if (rest > 10000) timer.t = setTimeout(() => los(0), rest - 10000); else los((10000 - rest) / 1000);
}

// ---------- Töne (Soundscheme, Buzzernamen) ----------
// Über die Mac-App auf den Lautsprecher aus Technik, gleiche Lautstärke wie die Filme. Nur bei Schritten nach vorn.
const SOUND = "05 App/20 Sound/22 Soundscheme/Conformed Files/", BUZZNAMEN = "05 App/20 Sound/21 Buzzernamen";
const TON = { start: SOUND + "Runde_Start.mp3", ende: SOUND + "Runde_Ende.mp3", korrekt: SOUND + "Korrekt.mp3", falsch: SOUND + "Nicht_Korrekt.mp3", timer: SOUND + "Timer_10.mp3" };
function ton(pfad) { if (isMac()) mac("ton", { pfad }).catch(() => {}); }
// „Günter“ ↔ „Guenter“, „Rüdi“ ↔ „Ruedi“; ganzer Name, sonst Vorname
const normName = (x) => String(x || "").toLowerCase().trim().replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss").replace(/[^a-z0-9-]/g, "");
let namenListe = null;
const ladeNamen = async () => (namenListe ??= await mac("list", { path: BUZZNAMEN }).then((l) => l.filter((x) => !x.dir && /\.(mp3|m4a|wav|aiff?)$/i.test(x.name)).map((x) => x.name)).catch(() => []));
/** Eingesprochener Name ({ pfad }), sonst ersatzweise die Computerstimme ({ sprich: Vorname }). */
function nameTon(name) {
  const voll = normName(name), vor = normName(name.split(/\s+/)[0]), basis = (f) => normName(f.replace(/\.[^.]+$/, ""));
  const f = (namenListe || []).find((x) => basis(x) === voll) || (namenListe || []).find((x) => basis(x) === vor);
  return f ? { pfad: `${BUZZNAMEN}/${f}` } : { sprich: name.split(/\s+/)[0] };
}
async function buzzName(pid) {
  const name = spieler(pid)?.name; if (!name || !isMac()) return;
  if (!namenListe) await ladeNamen();
  mac("ton", nameTon(name)).catch(() => {});
}
/** Beim Laden der Show: alle Töne und die Namen der Spieler von heute in der Mac-App vorbereiten, damit sie beim Buzz sofort kommen. */
async function toeneVorbereiten() {
  if (!isMac()) return; await ladeNamen();
  const n = s.sp.players.filter((p) => !p.fehlt && p.name).map((p) => nameTon(p.name));
  mac("toeneVorbereiten", { pfade: [...Object.values(TON), ...n.filter((x) => x.pfad).map((x) => x.pfad)], sprich: [...new Set(n.filter((x) => x.sprich).map((x) => x.sprich))] }).catch(() => {});
}

// ---------- Schritte ----------
function weiter() {
  const nx = W.naechster(s.plan, s.st); if (!nx) return;
  const extra = {};
  if (nx.phase === "time") extra.seit = Date.now();
  let n = W.gehe(s.plan, s.st, { ...nx, ...extra }, { antworten: s.answers, pidByUid: pidByUid(), key: nx.phase === "sol" || (nx.phase === "fast" && s.st.phase === "time") ? handyFrage().key : null });
  if (n.phase !== "time") delete n.seit;
  s.hist.push(s.st); s.hist = s.hist.slice(-200); s.st = pauseStart(n); film.vor = true;
  if (n.phase === "start") ton(TON.start); else if (n.phase === "end") ton(TON.ende);
  // Die schnellste Kuh wird angesagt (Namens-Audio, sonst Computerstimme)
  if (n.phase === "fast" && n.wertung?.schnellster) buzzName(n.wertung.schnellster.pid);
  vorbereiten(n); zeichne(); veroeffentliche();
}
/** Bild einer Frage schon hochladen, wenn sie gleich kommt. */
/**
 * Bilder der laufenden und der nächsten Frage hochladen. Die Handys erfahren erst davon („bild: true“),
 * wenn das Bild wirklich in der Datenbank liegt; bis dahin heißt es „kommt“.
 */
function vorbereiten(st) {
  const e = s.plan?.[st.bi]; if (!e?.fragen) return;
  for (const qi of [st.qi, st.qi + 1]) if (e.fragen[qi]) bildHoch({ ...st, qi }).then((neu) => { if (neu && s.st?.bi === st.bi && s.st.lauf === st.lauf && s.st.qi === qi) veroeffentliche(); });
}
function rf(gut) { const n = gut ? W.richtigGebuzzert(s.st) : W.falschGebuzzert(s.st, [...pidOnline()].map((pid) => s.claims[pid])); if (!n) return; s.hist.push(s.st); s.st = n; film.vor = true; ton(gut ? TON.korrekt : TON.falsch); zeichne(); veroeffentliche(); }
/** Pausenblock betreten: der Countdown läuft ab jetzt (Minuten aus dem Abend); zurück und wieder hin startet ihn nicht neu. */
function pauseStart(n) {
  const b = s.plan[n.bi]?.block;
  if (b?.type !== "pause" || n.phase !== "block" || n.pauseBi === n.bi) return n;
  return { ...n, pauseBi: n.bi, pauseBis: Date.now() + Math.max(0, +b.dur || 0) * 60000 };
}
function springe(patch) { s.hist.push(s.st); s.st = pauseStart(W.gehe(s.plan, s.st, { ...patch, zu: false, ...(patch.phase === "time" ? { seit: Date.now() } : {}) })); if (s.st.phase !== "time") delete s.st.seit; vorbereiten(s.st); zeichne(); veroeffentliche(); }
const TUN = {
  // Wird die Leinwand geöffnet, während ein Film dran ist, startet er dann (die Seite braucht kurz zum Laden)
  leinwand: () => tue("Öffne die Leinwand …", async () => { await T.oeffneLeinwand(T.geraete().leinwand, s.code); s.leinwandZu = false; if (film.key && film.stand !== "laeuft") setTimeout(() => { film.key = ""; film.vor = true; filmSteuern(); zeichne(); }, 2500); }),
  fpause: () => filmSteuer(film.pause ? "spiel" : "pause"), fzurueck: () => filmSteuer("zurueck"),
  fleiser: () => filmSteuer("leiser"), flauter: () => filmSteuer("lauter"), tleiser: () => filmSteuer("tonLeiser"), tlauter: () => filmSteuer("tonLauter"),
  // Stopp: weich ausblenden und weiter, als wäre der Film zu Ende; „Nochmal“ geht zurück und spielt ihn von vorn
  fstopp: () => {
    if (!/^(startet|laeuft)$/.test(film.stand)) return; const vorher = s.st; mac("leinwandFilm", { aus: true }).catch(() => {}); film.stand = "gestoppt";
    // wie nach dem Filmende: Grundbild, Pult bleibt stehen, „Nochmal“ spielt ihn von vorn
    film.nochmal = { st: vorher, nach: s.st, wie: "Gestoppt" }; zeichne(); veroeffentliche();
  },
  fnochmal: () => { const n = film.nochmal; if (!n || s.st !== n.nach) return; if (s.st !== n.st) { const jetzt = s.st; s.hist.push(jetzt); s.st = W.zurueckZu(jetzt, n.st); } film.nochmal = null; film.key = ""; film.vor = true; zeichne(); veroeffentliche(); },
  entsperren: (v) => {
    const uids = Object.entries(s.st.locks).filter(([, l]) => l.pid === v).map(([uid]) => uid); if (!uids.length) return;
    if (!confirm(`${spieler(v)?.name || "Spieler"} entsperren? Er oder sie darf dann wieder buzzern.`)) return;
    const locks = { ...s.st.locks }; for (const uid of uids) delete locks[uid];
    s.hist.push(s.st); s.st = { ...s.st, locks }; zeichne(); veroeffentliche();
  },
  login: () => signInWithPopup(auth, new GoogleAuthProvider()).catch((e) => { s.fehler = "Anmeldung fehlgeschlagen: " + (e.code || e.message); zeichne(); }),
  weiter, richtig: () => rf(true), falsch: () => rf(false),
  // Knopf „Auflösung“ bei Buzzin: keiner weiß es, wie WEITER bei freiem Buzzer
  aufl: () => { if (s.st?.phase === "open") weiter(); },
  zurueck: () => { if (!s.hist.length) return; s.st = W.zurueckZu(s.st, s.hist.pop()); zeichne(); veroeffentliche(); },
  sprung: (v) => { const i = +v; if (i === s.st.bi) return; if (confirm(`Zu „${s.plan[i].block.title}“ wechseln? Der laufende Block wird verlassen.`)) { film.vor = i > s.st.bi; springe({ bi: i, phase: W.erster(s.plan[i].block), qi: 0, locks: {} }); } },
  vor: () => { const e = eintrag(); if (s.st.qi + 1 < (e.fragen?.length || 0)) springe({ qi: s.st.qi + 1, phase: W.frageStart(e.fragen[s.st.qi + 1], e.block) }); },
  rueck: () => { const e = eintrag(); if (s.st.qi > 0) springe({ qi: s.st.qi - 1, phase: W.frageStart(e.fragen[s.st.qi - 1], e.block) }); },
  abbrechen: () => { const v = vorDerRunde(); if (!v || !confirm(`Runde „${eintrag().block.title}“ abbrechen und zurück zu „${s.plan[v.bi].block.title}“? Die Runde lässt sich später ganz normal starten.`)) return; s.hist.push(s.st); s.st = { ...v, lauf: neueKennung() }; zeichne(); veroeffentliche(); },
  beenden: () => { if (confirm("Runde wirklich vorzeitig beenden? Die restlichen Fragen werden übersprungen.")) { springe({ phase: "end" }); ton(TON.ende); } },
  plus: (v, b) => stelle(v, +1, b.dataset.z), minus: (v, b) => stelle(v, -1, b.dataset.z),
  // QR-Code zum Mitspielen auf der Leinwand ein- und ausblenden (Martin, 12.12.2026: nicht auf dem Pult-Bildschirm)
  qr: () => { s.qrLeinwand = !s.qrLeinwand; zeichne(); veroeffentliche(); },
  zwei: () => { s.st = { ...s.st, zwei: !W.zweiJetzt(s.plan, s.st) }; zeichne(); veroeffentliche(); },
  zeitN: () => { s.st = { ...s.st, zeitN: !W.zeitNaechste(s.plan, s.st) }; zeichne(); veroeffentliche(); },
  ansicht: () => { s.ansicht = s.ansicht === "team" ? "spieler" : "team"; zeichne(); },
  punkte: () => { s.punkteAus = !s.punkteAus; zeichne(); },
  vonvorn: () => tue("Beginne von vorn …", async () => {
    if (!confirm("Show wirklich von vorn beginnen? Alle Punkte und Antworten dieses Abends werden gelöscht. Die Handys bleiben angemeldet.")) return;
    await update(ref(db, pfad()), { answers: null, buzzes: null, bilder: null, "private/stand": null }); bilder.clear(); bereit.clear(); diaFertig.clear(); bildUrl.clear(); dia.liste = []; dia.wappen = {};
    s.st = neuerLauf(); s.hist = []; await veroeffentliche(); diaHoch();
  }),
};
/** Stand, bevor die laufende Runde versehentlich gestartet wurde: der letzte Schritt im Block davor. */
function vorDerRunde() {
  const st = s.st; if (st.bi < 1) return null;
  const h = s.hist.findLast((x) => x.bi < st.bi);
  return h || { ...st, ...L.standard(s.plan[st.bi - 1].fragen?.[0]), bi: st.bi - 1, phase: W.erster(s.plan[st.bi - 1].block), qi: 0, locks: {} };
}
const GRENZE = { pts: [0, 50, 1], speed: [0, 50, 1], dauer: [5, 180, 5] };
/**
 * Die Frage, die WEITER als Nächstes startet (Martin, 13.12.2026): Lösung und Werte schon vorher sehen und einstellen.
 * ziel "n": eine neue Frage, die Werte liegen bis dahin in st.vorgabe; ziel "j": Frage 1 nach dem Rundenstart, dann gilt der Stand selbst.
 */
function naechsteFrage() {
  const st = s.st, nx = W.naechster(s.plan, st);
  if (!nx || nx.qi === undefined || !["show", "time", "open"].includes(nx.phase)) return null;
  const f = s.plan[nx.bi ?? st.bi]?.fragen?.[nx.qi]; if (!f) return null;
  const ziel = nx.bi === undefined && nx.qi !== st.qi ? "n" : "j";
  const STD = L.standard(f), w = ziel === "n" ? { pts: st.vorgabe?.pts ?? STD.pts, speed: st.vorgabe?.speed ?? STD.speed, dauer: st.vorgabe?.dauer ?? STD.dauer } : { pts: st.pts, speed: st.speed, dauer: st.dauer };
  return { f, nr: nx.qi + 1, ziel, w };
}
function setze(k, v, z) {
  const [a, b] = GRENZE[k]; v = Math.round(Math.min(b, Math.max(a, Number(v))));
  if (!Number.isFinite(v)) return zeichne();
  if (z === "n") { const nf = naechsteFrage(); if (!nf || nf.w[k] === v) return zeichne(); s.st = { ...s.st, vorgabe: { ...nf.w, [k]: v } }; }
  else { if (s.st[k] === v) return zeichne(); s.st = { ...s.st, [k]: v }; }
  zeichne(); veroeffentliche();
}
function stelle(k, r, z) { const alt = z === "n" ? naechsteFrage()?.w[k] : s.st[k]; if (alt === undefined) return; setze(k, alt + r * GRENZE[k][2], z); }

// ---------- Was gerade passiert ----------
/** Moderationstext für Blöcke ohne Frage: Rahmenblock aus dem Abendplan, Runde aus dem Fragenmanager (An- und Abmoderation). */
function modText(e, phase) {
  if (!e) return "";
  const m = e.w?.block?.moderation || {};
  if (phase === "intro" || phase === "start") return [m.anmoderation, m.regeln && "Regeln: " + m.regeln].filter(Boolean).join("\n\n");
  if (phase === "end") return m.abmoderation || "";
  return e.block?.moderation || "";
}
function info() {
  const st = s.st, e = eintrag(), b = e?.block, f = frage(), p = st.phase, n = e?.fragen?.length || 0, nr = st.qi + 1;
  const wer = (pid) => spieler(pid)?.name || "?";
  if (p === "aus") return { nr: "✓", titel: "Ende der Show", hilfe: "Alle Blöcke sind gespielt.", handy: ["Ende", "Danke fürs Mitspielen."] };
  if (p === "block" && b.type === "film" && !b.vorfilm) {
    const lauf = !b.datei ? "Kein Film zugeordnet (Abendplan, „Film zuordnen“). WEITER geht zum nächsten Block."
      : film.stand === "fehler" ? `Der Film läuft nicht: ${film.text} WEITER geht zum nächsten Block.`
      : film.stand === "laeuft" ? "Der Film läuft auf der Leinwand. Danach zeigt sie das Grundbild und das Pult wartet auf WEITER. WEITER jetzt bricht ihn ab."
      : /^(ende|gestoppt)$/.test(film.stand) ? `Film ${film.stand === "ende" ? "vorbei" : "gestoppt"}, die Leinwand zeigt das Grundbild. ${naechsterTitel()}`
      : film.stand === "still" ? "Der Film läuft nicht (zurückgesprungen oder Pult neu geladen). „Nochmal“ im Filmkasten startet ihn, WEITER geht zum nächsten Block."
      : "Der Film startet auf der Leinwand …";
    return { nr: "▶", titel: b.title, hilfe: (b.sub ? b.sub + ". " : "") + lauf, handy: istStartFilm(b) ? ["Willkommen", "„Willkommen bei SQUIZZZzZ“, solange der Film läuft."] : ["Foyer", "Name, Team und Teamliste."] };
  }
  if (p === "block") return { nr: { film: "▶", mod: "🎤", pause: "☕" }[b.type] || "•", titel: b.title, hilfe: (b.sub ? b.sub + ". " : "") + (b.type === "pause" && st.pauseBi === st.bi && st.pauseBis ? `Countdown auf der Leinwand bis ${new Date(st.pauseBis).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })} Uhr. ` : "") + "WEITER geht zum nächsten Block.", handy: ["Foyer", "Name, Team und Teamliste."] };
  if (p === "check") { const l = W.sieger(s.sp.teams, s.sp.players, st.pp), gleich = l.length > 1 && Math.abs(l[0].schnitt - l[1].schnitt) < 1e-9; return { nr: "🏆", titel: !l.length ? "Siegerverkündung" : gleich ? "Gleichstand an der Spitze" : "Siegerteam: " + l[0].name, hilfe: "Das sieht nur das Pult. Der Siegerfilm kommt später dazu.", handy: ["Foyer", "Verrät noch nichts."] }; }
  if (e?.fehlt) return { nr: "!", titel: b.title, hilfe: `Diese Runde kann die Show noch nicht spielen (${e.fehlt}). WEITER überspringt sie.`, handy: ["Foyer", ""] };
  if (p === "intro") {
    const ef = !erklaerDatei(st.bi) ? `Kein ${erklaerName(st.bi)} hinterlegt (Fragenmanager). Anmoderieren.`
      : film.stand === "fehler" ? `Der Erklärfilm läuft nicht: ${film.text} Anmoderieren.`
      : film.stand === "laeuft" ? "Der Erklärfilm läuft auf der Leinwand. Danach bleibt das Grundbild stehen: Nachfragen klären."
      : film.stand === "startet" ? "Der Erklärfilm startet auf der Leinwand …"
      : film.stand === "still" ? "Der Erklärfilm läuft nicht (zurückgesprungen oder Pult neu geladen). „Nochmal“ im Filmkasten startet ihn."
      : "Erklärfilm vorbei. Nachfragen klären.";
    return { nr: "1", titel: "Runde: " + b.title, hilfe: `${n} Fragen. ${ef} WEITER startet die Runde mit dem Jingle.`, handy: ["Titel", "Titel der Runde."] };
  }
  if (p === "start") return { nr: "2", titel: "Runde startet: " + b.title, hilfe: "Auf der Leinwand „Jetzt kommt " + b.title + "“, der Jingle läuft. Es bleibt stehen, bis WEITER Frage 1 startet.", handy: ["Titel", "Titel der Runde."] };
  if (p === "end") return { nr: "✓", titel: "Runde beendet", hilfe: "WEITER geht zum nächsten Block.", handy: ["Lounge", "Zwischen den Runden."] };
  if (p === "show") return { nr: "3a", titel: `Frage ${nr} zeigen`, hilfe: "Frage steht auf den Handys, Antworten noch gesperrt. misterQ liest vor.", handy: [`Frage ${nr}`, "Frage sichtbar, Antwortfelder noch gesperrt."] };
  if (p === "time") return { nr: "3b", titel: st.zu ? "Zeit ist um" : "Zeit läuft", hilfe: st.zu ? "Die Antworten sind zu. WEITER zeigt die Lösung." : `Countdown ${st.dauer} s auf den Handys. WEITER schließt vorzeitig und zeigt die Lösung.`, handy: [st.zu ? "Zeit ist um" : "Antworten!", st.zu ? "" : `Countdown ${st.dauer} s läuft.`] };
  if (p === "sol") { const w = st.wertung, t = w?.treffer.length || 0; return { nr: "5a", titel: `Lösung Frage ${nr}`, hilfe: f.art === "nearest" ? (t ? `Am nächsten dran: ${w.treffer.map(wer).join(", ")}. ${st.pts} Punkte.` : "Keine gültige Zahl abgegeben.") : `${t} von ${w?.zahl || 0} richtig, je ${st.pts} Punkte verbucht.`, handy: ["Lösung", "Jeder sieht, ob er richtig lag."] }; }
  if (p === "fast") {
    const sn = st.wertung?.schnellster, t = st.wertung?.treffer.length || 0;
    // Auflösung in einem Schritt: hier steht auch, wie viele richtig lagen
    const vorab = W.zweiJetzt(s.plan, st) ? "" : f.art === "nearest" ? (t ? `Am nächsten dran: ${st.wertung.treffer.map(wer).join(", ")}, ${st.pts} Punkte. ` : "Keine gültige Zahl abgegeben. ") : `${t} von ${st.wertung?.zahl || 0} richtig, je ${st.pts} Punkte. `;
    return { nr: "5b", titel: sn ? (f.art === "nearest" ? `Am nächsten dran: ${wer(sn.pid)}` : `Die schnellste Kuh: ${wer(sn.pid)}`) : "Niemand lag richtig", hilfe: vorab + (sn ? `${L.sek(sn.ms)}. ${st.speed} Punkte ${f.art === "nearest" ? "dazu" : "für die schnellste Antwort"}.` : "Keine Punkte für die schnellste Antwort."), handy: [sn ? (f.art === "nearest" ? "Am nächsten: " : "Kuh: ") + wer(sn.pid) : "Niemand lag richtig", W.zweiJetzt(s.plan, st) ? `${f.art === "nearest" ? "Nur wer am nächsten dran war" : "Nur die schnellste Kuh"} mit Team, Name wird angesagt.` : `Ergebnis, Lösung und ${f.art === "nearest" ? "wer am nächsten dran war" : "die schnellste Kuh"}.`] }; }
  if (p === "open") return { nr: "3", titel: `Frage ${nr} läuft, Buzzer frei`, hilfe: "Warte auf den ersten Buzz. WEITER, wenn es keiner weiß: dann kommt die Auflösung ohne Punkte.", handy: ["BUZZ", "Alle sehen den großen Buzzer."] };
  if (p === "buzzed") return { nr: "4", titel: `Buzz: ${wer(st.buzz.pid)} ist dran`, hilfe: "Antwort anhören, dann R oder F.", handy: [`${wer(st.buzz.pid)} ist dran`, "Bei ihm blitzt der Bildschirm orange, die anderen sehen den Namen."] };
  if (p === "solved") return { nr: "5", titel: st.buzz ? `Richtig: ${wer(st.buzz.pid)}` : "Keiner wusste es", hilfe: st.buzz ? `${st.pts} Punkte für ${wer(st.buzz.pid)}.` : "Auflösung ohne Punkte.", handy: [st.buzz ? `${wer(st.buzz.pid)} hat es gewusst` : "Auflösung", "Auf allen Handys."] };
  return { nr: "", titel: "", hilfe: "", handy: ["", ""] };
}
/** Platzhalter aus dem Fragensatz wie „DalliSQUIZZZzZ 8“ (ein Wort und eine Zahl) zeigt das Pult nicht als Frage. */
const platzhalter = (t) => !t || /^[^\s?]+\s+\d+$/.test(t.trim());
/** Farbiger Zustand rechts im Fragenkasten: kurzer Text, darunter eine kleine Zeile. */
function zustand() {
  const st = s.st, f = frage(), p = st.phase, wer = (pid) => spieler(pid)?.name || "?";
  const gz = () => `<span id="geantwortet">${Object.keys(s.answers).filter((uid) => pidByUid()[uid]).length} von ${pidOnline().size} geantwortet</span>`;
  const rest = st.seit ? Math.max(0, Math.ceil((st.seit + st.dauer * 1000 - Date.now()) / 1000)) : st.dauer;
  const gesperrt = Object.keys(st.locks).length;
  const t = st.wertung?.treffer.length || 0, sn = st.wertung?.schnellster;
  // Auflösung in einem Schritt: dann steht hier auch, wie viele richtig lagen
  const vorab = p !== "fast" || W.zweiJetzt(s.plan, st) || f?.art === "nearest" ? "" : `${t} von ${st.wertung?.zahl || 0} richtig · `;
  const z = {
    aus: ["m", "Show beendet"], block: ["m", "Foyer"], check: ["o", "Sieger steht fest", "nur im Pult"], intro: ["m", "Rundentitel"], end: ["m", "Runde beendet"],
    show: ["m", "Wartet auf Freigabe", "Antworten noch gesperrt"],
    time: st.zu ? ["m", "Zeit ist um", gz()] : ["g", "Antworten offen", `<span id="rest">${rest} s</span> · ${gz()}`],
    sol: ["b", f?.art === "nearest" ? (t ? "Am nächsten: " + st.wertung.treffer.map(wer).join(", ") : "Keine gültige Zahl") : `${t} von ${st.wertung?.zahl || 0} richtig`, `${f?.art === "nearest" ? "" : "je "}${st.pts} Punkte`],
    fast: sn ? ["o", wer(sn.pid), `${vorab}${f?.art === "nearest" ? "am nächsten dran" : "Schnellste Kuh"} · ${L.sek(sn.ms)} · ${st.speed} Punkte`] : ["m", "Niemand lag richtig", vorab + "keine Punkte für die Schnellste"],
    open: ["g frei", "Alle Buzzer frei", gesperrt ? `${gesperrt} gesperrt` : ""],
    buzzed: ["o", st.buzz ? wer(st.buzz.pid) : "", st.buzz ? esc(team(spieler(st.buzz.pid)?.team)?.name || "") : ""],
    solved: st.buzz ? ["g", "Richtig: " + wer(st.buzz.pid), `${st.pts} Punkte`] : ["m", st.alleGesperrt ? "Alle falsch" : "Keiner wusste es", "Auflösung ohne Punkte"],
  }[p] || ["m", ""];
  if (eintrag()?.fehlt && !["aus", "check"].includes(p)) return { farbe: "w", text: "Nicht spielbar", unter: "" };
  return { farbe: z[0], text: z[1], unter: z[2] || "" };
}
function kurz(st, vorher = null) {
  if (!st) return "Ende der Show";
  const e = s.plan[st.bi], f = e?.fragen?.[st.qi], nr = st.qi + 1;
  return { aus: "Show beenden", block: e?.block.title, check: "Zur Siegerverkündung", intro: "Runde " + (e?.block.title || ""), start: "Runde starten", end: "Runde beenden", show: `Frage ${nr} zeigen`, time: vorher === "show" ? "Zeit starten" : `Frage ${nr} mit Zeit starten`, sol: "Lösung zeigen", fast: vorher === "time" ? (f?.art === "nearest" ? "Lösung und Nächsten zeigen" : "Lösung und Schnellste Kuh zeigen") : f?.art === "nearest" ? "Nächsten zeigen" : "Schnellste Kuh zeigen", open: `Frage ${nr} starten`, solved: "Auflösung" }[st.phase] || "";
}

// ---------- Zeichnen ----------
function zeichne() {
  const oben = (s.leinwandZu && T.geraete().leinwand ? `<div class="err" role="alert">Die Leinwand ist zu. <button type="button" class="quiet o" data-a="leinwand">Leinwand wieder öffnen</button></div>` : "") + (s.fehler ? `<div class="err" role="alert">${esc(s.fehler)}</div>` : "") + (s.busy ? `<div class="note" role="status" id="busy">${esc(s.busy)}</div>` : "");
  const leer = (t, h) => `<div class="page">${kopf("show")}<main class="mid"><h1>${t}</h1>${oben}${h}</main></div>`;
  if (!isMac()) app.innerHTML = leer("Nur in der Mac-App", `<p class="help">Bitte in der Mac-App „SQUIZZZzZ“ öffnen.</p>`);
  else if (s.user === undefined) app.innerHTML = leer("Show", "");
  else if (!s.user || s.user.uid !== HOST_UID) app.innerHTML = leer("Show", `<p class="help">Die Show steuert nur der Host. Bitte mit dem SQUIZZZzZ-Google-Konto anmelden.</p><div class="row"><button type="button" class="prim" data-a="login">Mit Google anmelden</button></div>`);
  else if (!s.st) app.innerHTML = leer("Show", s.busy || !s.plan ? "" : `<p class="help">Es gibt noch keinen Abend. Lege ihn zuerst unter <a href="#abend" style="color:var(--w)">Abend vorbereiten</a> an.</p>`);
  else {
    // Tippt Martin gerade eine Zahl ins Feld, übersteht sie das Neuzeichnen (Antworten, Anwesenheit kommen laufend)
    const a = document.activeElement, fokus = a?.classList?.contains("zf") && app.contains(a) ? { k: a.dataset.k, z: a.dataset.z, v: a.value } : null;
    app.innerHTML = seite(oben); einpassen();
    const n = fokus && app.querySelector(`input.zf[data-k="${fokus.k}"][data-z="${fokus.z}"]`); if (n) { n.value = fokus.v; n.focus(); }
  }
}
function seite(oben) {
  const st = s.st, e = eintrag(), b = e?.block, f = frage(), i = info(), nx = W.naechster(s.plan, st);
  const runde = b?.type === "runde", inFrage = !!f && !["intro", "start", "end", "aus"].includes(st.phase) && !e.fehlt;
  const nrRunde = s.plan.slice(0, st.bi + 1).filter((x) => x.block.type === "runde").length, alleRunden = s.plan.filter((x) => x.block.type === "runde").length;
  const art = inFrage ? L.ART_KURZ[f.art] : "", da = s.sp.players.filter((p) => !p.fehlt && p.name), on = pidOnline();
  const uhr = new Date().toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
  const rechts = () => `<div class="kopfz"><h1>${esc(b?.title || "Ende")}</h1><span class="kind">${esc(art2)}</span></div><span class="small muted">${esc(s.x.abend.name)}</span><button type="button" class="qrknopf ${s.qrLeinwand ? "an" : ""}" data-a="qr" aria-pressed="${!!s.qrLeinwand}" title="${s.qrLeinwand ? "QR-Code auf der Leinwand ausblenden (Taste Q)" : "QR-Code zum Mitspielen auf der Leinwand einblenden (Taste Q)"}">${s.qrLeinwand ? "QR auf Leinwand" : "QR"}</button><span class="code wer" tabindex="0" aria-label="${on.size} von ${da.length} Handys eingewählt"><span><i class="pt ${on.size === da.length ? "g" : "w"}"></i>${on.size}/${da.length} Handys · <span id="uhr">${uhr}</span></span><b>${esc(s.code)}</b>${werListe(da, on)}</span>`;
  // Ablauf als Fortschritt (Entwurf vom 14.12.2026): Gespieltes schmal und grün, der laufende Block breit und orange,
  // Kommendes wird mit dem Abstand kleiner; nach jeder Pause eine Lücke. Ein Klick springt wie bisher zum Block.
  const leiste = `<nav class="leiste" aria-label="Ablauf">${s.plan.map((x, k) => {
    const war = k < st.bi || st.phase === "aus", jetzt = k === st.bi && st.phase !== "aus", flex = war ? 1 : jetzt ? 6 : Math.max(1.4, 4.2 - (k - st.bi - 1) * 0.7);
    return `<button type="button" data-a="sprung" data-v="${k}" class="${jetzt ? "jetzt" : war ? "war" : ""}${k && s.plan[k - 1].block.type === "pause" ? " luecke" : ""}" style="flex:${flex} 1 0" ${jetzt ? 'aria-current="step"' : ""} title="${esc(x.block.title)}"><span>${esc(x.block.title)}</span><i></i></button>`; }).join("")}</nav>`;
  const art2 = runde ? `RUNDE ${nrRunde} VON ${alleRunden}${art ? " · " + art.toUpperCase() : ""}${inFrage ? ` · FRAGE ${st.qi + 1} VON ${e.fragen.length}` : ""}` : st.phase === "aus" ? "ENDE" : "RAHMEN · " + (b.vorfilm ? "EINLASS" : { film: "FILM", mod: "MODERATION", pause: "PAUSE", sieger: "SIEGERVERKÜNDUNG" }[b.type] || "");
  // Felder mit − und +, die Zahl lässt sich auch anklicken und eintippen; Abweichung vom Standard in Orange
  const stepper = (k, label, wert = st[k], z = "j") => `<span class="stp ${wert !== L.standard(z === "n" ? nf?.f : frage())[k] ? "anders" : ""}"><span>${label}</span><button type="button" data-a="minus" data-v="${k}" data-z="${z}" aria-label="${label} weniger">−</button><input class="zf" type="number" inputmode="numeric" min="${GRENZE[k][0]}" max="${GRENZE[k][1]}" data-k="${k}" data-z="${z}" value="${wert}" aria-label="${label}">${k === "dauer" ? "<em>s</em>" : ""}<button type="button" data-a="plus" data-v="${k}" data-z="${z}" aria-label="${label} mehr">+</button></span>`;
  const chip = (label, wert) => `<span class="wchip"><span>${label}</span><b>${esc(wert)}</b></span>`;
  const nf = naechsteFrage();
  // Werte der laufenden Frage: einstellbar, solange sie läuft; danach nur noch zum Ablesen
  const zeitStellbar = st.phase === "show" || (st.phase === "time" && !st.zu);
  const laeuft = ["show", "time", "open", "buzzed"].includes(st.phase);
  const werte = !inFrage ? "" : laeuft ? stepper("pts", "Punkte") + (f.art !== "buzzin" ? stepper("speed", "Schnellste Kuh") + (zeitStellbar ? stepper("dauer", "Zeit") : chip("Zeit", st.dauer + " s")) : "")
    : chip("Punkte", st.pts) + (f.art !== "buzzin" ? chip("Schnellste Kuh", st.speed) + chip("Zeit", st.dauer + " s") : "");
  // Rundenschalter je Frage: Auflösung für die laufende Frage, Zeitstart für die Frage, die WEITER als Nächstes startet
  const schalt = (a, an, text) => `<button type="button" class="schalt" data-a="${a}" aria-pressed="${an}"><i></i>${text}</button>`;
  const zweiTog = inFrage && f.art !== "buzzin" && ["show", "time"].includes(st.phase) ? schalt("zwei", W.zweiJetzt(s.plan, st), "Auflösung in zwei Schritten") : "";
  const kommt = nx?.qi !== undefined && ["show", "time"].includes(nx.phase) ? s.plan[nx.bi ?? st.bi]?.fragen?.[nx.qi] : null;
  const zeitTog = kommt ? schalt("zeitN", W.zeitNaechste(s.plan, st), "Zeit getrennt starten") : "";
  // Fragenkasten (Entwurf vom 14.12.2026): Nummer, Frage und Zustand; Werte; Lösung mit R, F und Auflösung; Hinweis und Erklärung.
  // Er füllt die Höhe bis „Als Nächstes“; lange Texte werden kleiner (einpassen), damit nichts gescrollt werden muss.
  const zst = zustand();
  const ftext = inFrage ? (platzhalter(f.text) ? "" : f.text) : i.titel;
  const feld = (kl, label, inhalt) => inhalt ? `<div class="ff passt ${kl}"><span>${label}</span><p>${esc(inhalt)}</p></div>` : "";
  const buzzRunde = f?.art === "buzzin" && inFrage;
  const wertung = buzzRunde ? `<div class="wtg" role="group" aria-label="Wertung Frage ${st.qi + 1}"><button type="button" class="rf r" data-a="richtig" ${st.phase === "buzzed" ? "" : "disabled"} title="Taste R"><b>R</b> Richtig</button><button type="button" class="rf f" data-a="falsch" ${st.phase === "buzzed" ? "" : "disabled"} title="Taste F"><b>F</b> Falsch</button><button type="button" class="rf a" data-a="aufl" ${st.phase === "open" ? "" : "disabled"} title="Keiner weiß es: Auflösung ohne Punkte">Auflösung</button></div>` : "";
  const karte = `<section class="fk" aria-label="${inFrage ? "Laufende Frage" : "Jetzt"}"><div class="fz"><span class="snr">${esc(inFrage ? String(st.qi + 1) : i.nr)}</span><div class="fmitte"><h2 class="ftext">${esc(ftext)}</h2>${inFrage && (werte || zweiTog) ? `<div class="werte">${werte}${zweiTog}</div>` : ""}</div><div class="status"><b class="pill ${zst.farbe}" aria-live="polite">${esc(zst.text)}</b><span class="small muted">${zst.unter || ""}</span></div></div>
    ${inFrage ? `<div class="lzeile"><div class="ff loes"><span>Lösung, nur im Pult</span><b>${esc(loesung(f) || "fehlt")}</b></div>${wertung}</div>
    ${feld("hin", "Hinweis zur Frage, zum Vorlesen", f.moderation?.stichworte)}
    ${feld("erkl", "Erklärung zur Auflösung", [f.zusatz, f.moderation?.wissen].filter(Boolean).join("\n"))}`
    : `${feld("hin", "Ablauf", i.hilfe)}
    ${feld("mod", "Moderation", modText(e, st.phase)) || `<p class="small muted">Noch kein Moderationstext. Eintragen im Abendplan beim Block.</p>`}
    ${st.phase === "check" ? `<div class="ff rangf"><span>Stand, nur im Pult</span>${rangliste(true)}</div>` : ""}`}</section>`;
  // Als Nächstes: die kommende Frage der Runde mit Lösung und ihren Werten, rechts WEITER; steht immer an derselben Stelle
  const kq = nf ? { f: nf.f, nr: nf.nr } : runde && !e.fehlt && ["intro", "start"].includes(st.phase) && e.fragen?.[0] ? { f: e.fragen[0], nr: 1 } : inFrage && e.fragen[st.qi + 1] ? { f: e.fragen[st.qi + 1], nr: st.qi + 2 } : null;
  const vorab = nf && !(nf.ziel === "j" && laeuft) ? stepper("pts", "Punkte", nf.w.pts, nf.ziel) + (nf.f.art !== "buzzin" ? stepper("speed", "Schnellste Kuh", nf.w.speed, nf.ziel) + stepper("dauer", "Zeit", nf.w.dauer, nf.ziel) : "") : "";
  const folgt = s.plan[nx?.bi !== undefined && nx.bi !== st.bi ? nx.bi : st.bi + 1]?.block.title;
  const nxText = kq ? (platzhalter(kq.f.text) ? `Frage ${kq.nr}` : kq.f.text) : runde && !["end", "aus"].includes(st.phase) ? (folgt ? `Rundenende, dann „${folgt}“` : "Rundenende") : folgt ? `„${folgt}“` : "Ende der Show";
  const naechst = `<section class="nxt" aria-label="Als Nächstes"><div class="nxl"><span class="kind">${kq ? `ALS NÄCHSTES · FRAGE ${kq.nr} · ${esc((L.ART_KURZ[kq.f.art] || "").toUpperCase())}` : "DANACH"}</span>
      <div class="nxt1"><b>${esc(nxText)}</b>${kq ? `<span class="nxloes">Lösung: <b>${esc(loesung(kq.f) || "fehlt")}</b></span>` : ""}</div>
      ${vorab || zeitTog ? `<div class="werte">${vorab}${zeitTog}</div>` : ""}</div>
    <button type="button" class="weiter" data-a="weiter" ${nx ? "" : "disabled"}><span>Weiter, Leertaste</span><b>${esc(nx ? kurz({ ...st, ...nx }, st.phase) : st.phase === "buzzed" ? "Erst R oder F" : "Ende der Show")}</b></button></section>`;
  const sprung = `<nav class="nav2" aria-label="Springen">${runde && (st.phase === "intro" || st.phase === "start") && st.bi > 0 ? `<button type="button" class="quiet" data-a="abbrechen">✕ Runde abbrechen, zurück zu „${esc(s.plan[st.bi - 1].block.title)}“</button>` : ""}${runde && e.fragen?.length && !["intro", "end"].includes(st.phase) ? `<button type="button" class="quiet" data-a="rueck" ${st.qi ? "" : "disabled"}>◀ Vorherige Frage${st.qi ? " " + st.qi : ""}</button><button type="button" class="quiet" data-a="vor" ${st.qi + 1 < e.fragen.length ? "" : "disabled"}>Nächste Frage${st.qi + 1 < e.fragen.length ? " " + (st.qi + 2) : ""} ▶</button><button type="button" class="quiet" data-a="beenden">Runde vorzeitig beenden</button>` : ""}<span style="flex:1"></span>
      <button type="button" class="quiet" data-a="zurueck" ${s.hist.length ? "" : "disabled"}>Zurück</button></nav>`;
  const einlass = !runde && st.phase !== "aus" ? `<section class="box einlass"><div><h2>Einlass <span class="muted">${on.size} von ${da.length} da</span> <a class="small evw" href="#spieler">Spieler verwalten</a></h2><div class="eteams">${s.sp.teams.map((t) => `<div><b style="border-color:${t.farbe}">${esc(t.name)}</b>${da.filter((p) => p.team === t.id).map((p) => `<span class="ep"><i class="pt ${on.has(p.id) ? "g" : ""}" style="${on.has(p.id) ? `background:${t.farbe}` : ""}"></i>${esc(p.name)}${s.claims[p.id] ? `<span class="spstat"><span class="ein">● eingewählt</span></span>` : `<span class="muted small">nicht eingewählt</span>`}</span>`).join("")}</div>`).join("")}</div></div></section>` : "";   // ohne QR-Code: den zeigt Martin bei Bedarf per Knopf „QR“ auf der Leinwand (14.12.2026)
  return `<div class="page show">${kopf("show", rechts(), "", `<button type="button" class="quiet o" data-a="vonvorn">Show von vorn<small>nur für den Testmodus</small></button>`)}${oben}${leiste}
    <div class="sh"><main>${einlass}${karte}${naechst}${sprung}</main>
    <aside class="rsp">${handyKasten(i)}${filmKasten()}<section class="box liste">${rechteListe()}</section></aside></div></div>`;
}
/**
 * Alles zur laufenden Frage passt auf den Mac-Bildschirm, ohne Scrollen (Martin, 14.12.2026): Reicht der Platz nicht,
 * werden Frage, Hinweis und Erklärung stufenweise kleiner, bis alles ganz zu sehen ist (höchstens bis 13 px).
 */
function einpassen() {
  const k = app.querySelector(".page.show .fk"); if (!k) return;
  const zuViel = () => [...k.querySelectorAll(".passt > p, .ftext, .rangf")].some((el) => el.scrollHeight > el.clientHeight + 1) || k.scrollHeight > k.clientHeight + 1;
  for (let fs = 21; fs >= 13; fs--) { k.style.setProperty("--fs", fs + "px"); if (!zuViel()) break; }
}
/** Aufklappliste am Handy-Zähler (Maus drüber): erst wer fehlt, dann wer eingewählt ist, je nach Name. */
function werListe(da, on) {
  const nach = (l) => l.sort((a, b) => a.name.localeCompare(b.name, "de")).map((p) => `<li>${esc(p.name)}<small>${esc(s.sp.teams.find((t) => t.id === p.team)?.name || "")}</small></li>`).join("");
  const fehlt = da.filter((p) => !on.has(p.id)), drin = da.filter((p) => on.has(p.id));
  return `<div class="werpop" role="tooltip">${fehlt.length ? `<span class="kind w">Nicht eingewählt · ${fehlt.length}</span><ul class="fehlt">${nach(fehlt)}</ul>` : ""}${drin.length ? `<span class="kind g">${fehlt.length ? "Eingewählt" : "Alle eingewählt"} · ${drin.length}</span><ul>${nach(drin)}</ul>` : ""}</div>`;
}
function pidOnline() { const on = new Set(); for (const [pid, uid] of Object.entries(s.claims)) if (s.presence[uid]) on.add(pid); return on; }
/**
 * Rechte Spalte: während gebuzzert ist die Reihenfolge des Buzzerns mit Zeit und Status,
 * sonst die Rangfolge nach Punkten (Teams oder Spieler; bei freiem Buzzer mit Status je Spieler).
 */
function rechteListe() {
  const st = s.st, f = frage();
  if (f?.art === "buzzin" && st.phase === "buzzed") return buzzListe();
  if (f && L.KEYPAD.has(f.art) && ["time", "sol", "fast"].includes(st.phase)) return antwortListe();
  return rangliste(false);
}
/**
 * Keypad, solange die Zeit läuft und bei der Auflösung (Martin, 13.12.2026): wer schon gedrückt hat, in der Reihenfolge
 * des Drückens, mit Antwort, Zeit und Punkt richtig (grün) oder falsch (rot); darunter grau, wer noch nicht geantwortet hat.
 * Nearest: richtig ist, wer am nächsten dran ist; das steht erst mit der Lösung fest, bis dahin grauer Punkt.
 */
function antwortListe() {
  const st = s.st, f = frage(), { q, key } = handyFrage(), byU = pidByUid(), on = pidOnline(), nah = f.art === "nearest";
  const l = Object.entries(s.answers || {}).filter(([uid, a]) => byU[uid] && a && a.value !== undefined).sort((a, b) => (Number(a[1].ms) || 0) - (Number(b[1].ms) || 0));
  const treffer = new Set(st.wertung?.treffer || []);
  const ok = (pid, a) => (nah ? (st.wertung ? (treffer.has(pid) ? "g" : "r") : "") : L.richtig(f.art, key, a.value) ? "g" : "r");
  const zeile = (k, pid, inhalt, zeit, punkt) => { const p = spieler(pid); return `<li><span class="muted">${k}</span><i class="pt" style="background:${team(p?.team)?.farbe || "#888"}"></i><span>${esc(p?.name || "?")}${inhalt}</span><b>${zeit}${punkt !== null ? `<i class="okp ${punkt}" title="${punkt === "g" ? "richtig" : punkt === "r" ? "falsch" : "steht mit der Lösung fest"}"></i>` : ""}</b></li>`; };
  const gedrueckt = l.map(([uid, a], k) => zeile(k + 1, byU[uid], `<small class="antw">${esc(L.zeigeAntwort(q, a.value))}</small>`, L.sek(Number(a.ms) || 0), ok(byU[uid], a)));
  const drin = new Set(l.map(([uid]) => byU[uid]));
  const rest = s.sp.players.filter((p) => !p.fehlt && p.name && !drin.has(p.id)).sort((a, b) => a.name.localeCompare(b.name, "de")).map((p) => zeile("–", p.id, ` <em class="stt m">${on.has(p.id) ? "noch keine Antwort" : "nicht da"}</em>`, "", null));
  const richtigN = l.filter(([uid, a]) => ok(byU[uid], a) === "g").length;
  return `<div class="row lkopf"><b>Antworten · ${l.length} von ${on.size}</b>${!nah || st.wertung ? `<span class="small muted">${richtigN} richtig</span>` : ""}</div><ol class="rang antworten">${gedrueckt.join("")}${rest.join("")}</ol>`;
}
function buzzListe() {
  const st = s.st, byU = pidByUid(), on = pidOnline();
  const l = Object.entries(s.buzzes || {}).filter(([uid, t]) => byU[uid] && typeof t === "number").sort((a, b) => a[1] - b[1]);
  const t0 = l.find(([uid]) => !st.locks[uid])?.[1] ?? l[0]?.[1];
  const zeile = (k, pid, status, kl, zeit) => { const p = spieler(pid); return `<li><span class="muted">${k}</span><i class="pt" style="background:${team(p?.team)?.farbe || "#888"}"></i><span>${esc(p?.name || "?")} ${status === "gesperrt" ? sperrKnopf(pid) : `<em class="stt ${kl}">${status}</em>`}</span><b>${zeit}</b></li>`; };
  const gedrueckt = l.map(([uid, t], k) => zeile(k + 1, byU[uid], uid === st.buzz?.uid ? "dran" : st.locks[uid] ? "gesperrt" : "danach", uid === st.buzz?.uid ? "o" : st.locks[uid] ? "m" : "", t === t0 ? L.sek(0) : "+" + L.sek(t - t0)));
  const drin = new Set(l.map(([uid]) => byU[uid]));
  const rest = s.sp.players.filter((p) => !p.fehlt && p.name && !drin.has(p.id)).map((p) => zeile("–", p.id, Object.values(st.locks).some((x) => x.pid === p.id) ? "gesperrt" : on.has(p.id) ? "offen" : "nicht da", Object.values(st.locks).some((x) => x.pid === p.id) ? "m" : on.has(p.id) ? "g" : "m", ""));
  return `<div class="row lkopf"><b>Reihenfolge des Buzzerns</b></div><ol class="rang">${gedrueckt.join("")}${rest.join("")}</ol>`;
}
/** „gesperrt“ als Knopf: Martin entscheidet, ob ein Spieler nach einer falschen Antwort doch wieder buzzern darf. */
const sperrKnopf = (pid) => `<button type="button" class="stt m sperr" data-a="entsperren" data-v="${esc(pid)}" title="Klicken: ${esc(spieler(pid)?.name || "")} wieder buzzern lassen">gesperrt ✕</button>`;
function rangliste(gross) {
  const l = W.sieger(s.sp.teams, s.sp.players, s.st.pp), aus = s.punkteAus && !gross;
  const kopfz = gross ? "" : `<div class="row"><button type="button" class="quiet c" data-a="ansicht">${s.ansicht === "team" ? "Teams" : "Spieler"} ⇄</button><button type="button" class="quiet" data-a="punkte">${s.punkteAus ? "Punkte zeigen" : "Punkte ausblenden"}</button></div>`;
  if (s.ansicht === "spieler" && !gross) {
    const ps = s.sp.players.filter((p) => !p.fehlt && p.name).map((p) => ({ ...p, pkt: s.st.pp[p.id] || 0 })).sort((a, b) => b.pkt - a.pkt || a.name.localeCompare(b.name, "de"));
    const buzzFrage = frage()?.art === "buzzin" && ["open", "buzzed", "solved"].includes(s.st.phase), frei = buzzFrage && s.st.phase === "open", on = pidOnline(), zu = new Set(Object.values(s.st.locks).map((x) => x.pid));
    // Gesperrt steht während der ganzen Buzzer-Frage da (auch vor der nächsten), ein Klick entsperrt
    const stt = (p) => zu.has(p.id) && (buzzFrage || frage()?.art === "buzzin") ? " " + sperrKnopf(p.id) : !frei ? "" : on.has(p.id) ? ` <em class="stt g">offen</em>` : ` <em class="stt m">nicht da</em>`;
    return `${kopfz}<ol class="rang">${ps.map((p, k) => `<li><span class="muted">${k + 1}</span><i class="pt" style="background:${team(p.team)?.farbe || "#888"}"></i><span>${esc(p.name)}${stt(p)}</span><b>${aus ? "·" : p.pkt}</b></li>`).join("")}</ol>`;
  }
  return `${kopfz}<ol class="rang ${gross ? "gross" : ""}">${l.map((t) => `<li><i class="pt" style="background:${t.farbe}"></i><span>${esc(t.name)} <small class="muted">${t.n} Spieler</small></span><b>${aus ? "·" : L.runde1(t.schnitt)}</b></li>`).join("")}</ol>${gross ? "" : `<span class="small muted">Schnitt je Spieler, der heute da ist.</span>`}`;
}
function qrMalen() {
  if (!globalThis.qrcode) return;
  for (const el of app.querySelectorAll("[data-qr]:not([data-fertig])")) {
    const q = globalThis.qrcode(0, "M"); q.addData(`${HANDY_URL}?g=${s.code}`); q.make(); el.innerHTML = q.createSvgTag({ cellSize: 4, margin: 2, scalable: true }); el.dataset.fertig = "1";
  }
}

// ---------- Bedienen ----------
/** Zahl ins Feld getippt: übernehmen mit Enter oder beim Verlassen des Felds. */
function zahlFeld(ev) { const i = ev.target; if (!i.matches?.("input.zf")) return; if (ev.type === "keydown") { if (ev.key === "Enter") i.blur(); else if (ev.key === "Escape") { i.value = i.defaultValue; i.blur(); } return; } setze(i.dataset.k, i.value, i.dataset.z); }
function klick(ev) { const b = ev.target.closest("button[data-a]"); if (!b || b.disabled || !app.contains(b)) return; TUN[b.dataset.a]?.(b.dataset.v, b); }
function taste(ev) {
  if (!s.st || ev.metaKey || ev.ctrlKey || ev.altKey || ev.target.closest?.("input,textarea,select,[contenteditable]")) return;
  if (ev.key === " ") { ev.preventDefault(); document.activeElement?.blur?.(); weiter(); }
  else if (ev.key === "r" || ev.key === "R") rf(true);
  else if (ev.key === "f" || ev.key === "F") rf(false);
  else if (ev.key === "q" || ev.key === "Q") TUN.qr();
  else if (ev.key === "Escape" && s.qrLeinwand) TUN.qr();
}
/** Uhr, Countdown und Zahl der Antworten an Ort und Stelle, damit kein Klick verloren geht. */
function ticke() {
  if (!s.st) return;
  const u = app.querySelector("#uhr"); if (u) u.textContent = new Date().toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
  const r = app.querySelector("#rest"); if (r && s.st.seit) r.textContent = Math.max(0, Math.ceil((s.st.seit + s.st.dauer * 1000 - Date.now()) / 1000)) + " s";
  const g = app.querySelector("#geantwortet"); if (g) g.textContent = `${Object.keys(s.answers).filter((uid) => pidByUid()[uid]).length} von ${pidOnline().size} geantwortet`;
}

export function start(el) {
  app = el; app.addEventListener("click", klick); app.addEventListener("change", zahlFeld); app.addEventListener("keydown", zahlFeld); document.addEventListener("keydown", taste);
  const mo = new MutationObserver(qrMalen); mo.observe(app, { childList: true, subtree: true });
  s.uhr = setInterval(ticke, 1000); addEventListener("resize", einpassen);
  zeichne();
  const weg = onAuthStateChanged(auth, (u) => {
    const war = s.user?.uid; s.user = u || null; zeichne();
    if (u?.uid === HOST_UID && war !== HOST_UID && isMac()) tue("Lade die Show …", async () => { await lade(); if (s.x) { await verbinde(); await technikAn(); } });
  });
  return () => { app.removeEventListener("click", klick); app.removeEventListener("change", zahlFeld); app.removeEventListener("keydown", zahlFeld); document.removeEventListener("keydown", taste); mo.disconnect(); removeEventListener("resize", einpassen); clearInterval(s.uhr); clearTimeout(zeitTimer); clearTimeout(timer.t); timer.key = ""; weg(); ab.splice(0).forEach((u) => u()); laufHoerer.forEach((u) => u()); laufHoerer = []; hoertAuf = ""; s.user = undefined; s.st = null; app = document.createElement("div"); };
}

/** Beim Laden der Show: Lautsprecher einstellen und Leinwand öffnen, wie unter Technik gewählt. */
async function technikAn() {
  const f = await T.anwenden(s.code).catch((e) => [String(e.message || e)]);
  if (f.length) { s.fehler = "Technik: " + f.join(" · ") + ". Bitte unter Technik prüfen."; zeichne(); }
  else s.leinwandZu = false;
  toeneVorbereiten();
  // Lautstärke der Filme für den Kasten holen (ältere Mac-Apps kennen den Befehl nicht, dann bleibt „– %“)
  if (isMac()) mac("leinwandSteuer", { was: "" }).then(filmZeit).catch(() => {});
}
