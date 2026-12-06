// Bereich „Show“ nach dem Entwurf (Durchstich): Ablaufleiste, WEITER mit Leertaste, R und F, Lösung nur im Pult, Wertung, Einlass.
// Noch ohne QLab, Filme, Töne, Leinwand, Pausen-Countdown und Siegerfilm. Spielzustand in der Datenbank unter live/<Spielcode>.
import { isMac, mac, readBlob } from "./mac.js?v=202612062203";
import { kopf } from "./kopf.js?v=202612062203";
import { setzeOrdner } from "./ordner.js?v=202612062203";
import * as A from "./abend-werk.js?v=202612062203";
import * as S from "./spieler-werk.js?v=202612062203";
import { oeffne, datei, altesBild } from "./fragen-werk.js?v=202612062203";
import * as L from "./live.js?v=202612062203";
import * as W from "./show-werk.js?v=202612062203";
import { auth, db, HOST_UID, HANDY_URL } from "./fb.js?v=202612062203";
import { GoogleAuthProvider, signInWithPopup, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { ref, set, update, remove, onValue, get } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";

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
  s.st = st && st.abend === s.x.pfad && s.plan[st.bi] ? { ...W.neuerStand(), ...st, pp: st.pp || {}, locks: st.locks || {}, buzz: st.buzz || null, wertung: st.wertung ? { treffer: [], je: {}, schnellster: null, ...st.wertung } : null } : { ...W.neuerStand(), abend: s.x.pfad, phase: W.erster(s.plan[0].block) };
  s.hist = [];
  ab.push(onValue(ref(db, pfad("claims")), (x) => { s.claims = x.val() || {}; zeichne(); }));
  ab.push(onValue(ref(db, pfad("presence")), (x) => { s.presence = x.val() || {}; zeichne(); }));
  await veroeffentliche();
}

// ---------- Hilfen ----------
const eintrag = () => s.plan?.[s.st?.bi];
const frage = () => eintrag()?.fragen?.[s.st.qi] || null;
const qid = (st = s.st) => `q${st.bi}_${st.qi}`;
const buzzId = (st = s.st) => `b${st.bi}_${st.qi}_${st.buzzN || 0}`;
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
const bilder = new Set();
async function bildHoch(st) {
  const e = s.plan[st.bi], f = e.fragen?.[st.qi], id = qid(st); if (!f || bilder.has(id)) return false;
  const d = datei(e.w, f.nummer, "bild"); if (!d) return false;
  bilder.add(id);
  try {
    const url = d.path ? await klein(URL.createObjectURL(await readBlob(d.path))) : await klein(await altesBild(e.w, f.nummer));
    if (url) await set(ref(db, pfad("bilder/" + id)), url);
    return !!url;
  } catch { bilder.delete(id); return false; }
}
/** Bild für die Handys verkleinern: höchstens 900 px, JPEG. */
function klein(src) {
  return new Promise((ok) => { if (!src) return ok(null); const im = new Image(); im.onload = () => { const k = Math.min(1, 900 / Math.max(im.width, im.height)), c = document.createElement("canvas"); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k); c.getContext("2d").drawImage(im, 0, 0, c.width, c.height); ok(c.toDataURL("image/jpeg", 0.8)); }; im.onerror = () => ok(null); im.src = src; });
}

function oeffentlich() {
  const st = s.st, e = eintrag(), b = e?.block, f = frage();
  const pub = { v: 1, abend: s.x.abend.name, foyer: s.sp.foyer, phase: "foyer", state: null };
  if (st.phase === "aus") pub.phase = "ende";
  else if (b?.type === "runde" && st.phase === "intro") { pub.phase = "titel"; pub.runde = { titel: b.title, deck: b.deck || "" }; }
  else if (f && ["show", "time", "sol", "fast", "open", "buzzed", "solved"].includes(st.phase)) {
    const { q, key } = handyFrage();
    pub.phase = "frage"; pub.runde = { titel: b.title }; pub.q = { ...q, bild: bilder.has(qid()) }; pub.dauer = st.dauer;
    pub.state = { show: "show", time: st.zu ? "closed" : "open", sol: "reveal", fast: "fast", open: "buzz", buzzed: "buzzed", solved: "solved" }[st.phase];
    if (st.phase === "sol" || st.phase === "fast") pub.reveal = { key, loesung: loesung(f), zusatz: f.zusatz || "", ...(f.art === "nearest" ? { treffer: st.wertung?.treffer || [], naechste: (st.wertung?.treffer || []).map((pid) => spieler(pid)?.name || "") } : {}) };
    if (st.phase === "fast") { const sn = st.wertung?.schnellster, p = sn && spieler(sn.pid); pub.schnellster = p ? { name: p.name, team: team(p.team)?.name || "", ms: sn.ms } : null; }
    if (f.art === "buzzin") {
      pub.buzzId = buzzId(); pub.locks = Object.fromEntries(Object.entries(st.locks).map(([uid, l]) => [uid, { bis: l.bis }]));
      if (st.buzz) pub.buzz = { uid: st.buzz.uid, name: spieler(st.buzz.pid)?.name || "" };
      if (st.phase === "solved") pub.reveal = { loesung: loesung(f), zusatz: f.zusatz || "" };
    }
  }
  return pub;
}
let schreibt = Promise.resolve();
function veroeffentliche() {
  const st = s.st, pub = oeffentlich();
  hoereFrage();
  schreibt = schreibt.then(async () => {
    try { await update(ref(db, pfad()), { public: pub, "private/stand": st }); }
    catch (e) { s.fehler = "Die Handys sind gerade nicht erreichbar: " + (e.code || e.message || e); zeichne(); }
  });
  zeitUm();
  return schreibt;
}
let hoertAuf = "";
function hoereFrage() {
  const f = frage(), k = f && (f.art === "buzzin" ? buzzId() : qid());
  if (k === hoertAuf) return; hoertAuf = k;
  laufHoerer.forEach((u) => u()); laufHoerer = []; s.answers = {}; s.buzzes = {};
  if (!f) return;
  if (f.art === "buzzin") laufHoerer.push(onValue(ref(db, pfad("buzzes/" + k)), (x) => { s.buzzes = x.val() || {}; buzzKam(); }));
  else laufHoerer.push(onValue(ref(db, pfad("answers/" + k)), (x) => { s.answers = x.val() || {}; ticke(); }));
}
function buzzKam() {
  if (s.st.phase !== "open") return zeichne();
  const b = W.ersterBuzz(s.buzzes, s.st.locks, pidByUid()); if (!b) return zeichne();
  s.hist.push(s.st); s.st = { ...s.st, phase: "buzzed", buzz: { uid: b.uid, pid: b.pid, t: b.t } };
  zeichne(); veroeffentliche();
}
// Antwortzeit: nach Ablauf sind die Antworten zu. Läuft auch nach Neuladen des Pults weiter.
let zeitTimer = 0;
function zeitUm() {
  clearTimeout(zeitTimer);
  if (s.st.phase !== "time" || s.st.zu) return;
  if (!s.st.seit) { s.st.seit = Date.now(); }
  const rest = s.st.seit + s.st.dauer * 1000 + 600 - Date.now();
  zeitTimer = setTimeout(() => { if (s.st.phase === "time" && !s.st.zu) { s.st = { ...s.st, zu: true }; zeichne(); veroeffentliche(); } }, Math.max(0, rest));
}

// ---------- Schritte ----------
function weiter() {
  const nx = W.naechster(s.plan, s.st); if (!nx) return;
  const extra = {};
  if (nx.phase === "time") extra.seit = Date.now();
  let n = W.gehe(s.plan, s.st, { ...nx, ...extra }, { antworten: s.answers, pidByUid: pidByUid(), key: nx.phase === "sol" || (nx.phase === "fast" && s.st.phase === "time") ? handyFrage().key : null });
  if (n.phase !== "time") delete n.seit;
  s.hist.push(s.st); s.hist = s.hist.slice(-200); s.st = n;
  vorbereiten(n); zeichne(); veroeffentliche();
}
/** Bild einer Frage schon hochladen, wenn sie gleich kommt. */
function vorbereiten(st) { if (["show", "open"].includes(st.phase)) bildHoch(st).then((neu) => { if (neu && s.st === st) veroeffentliche(); }); }
function rf(gut) { const n = gut ? W.richtigGebuzzert(s.st) : W.falschGebuzzert(s.st); if (!n) return; s.hist.push(s.st); s.st = n; zeichne(); veroeffentliche(); }
function springe(patch) { s.hist.push(s.st); s.st = W.gehe(s.plan, s.st, { ...patch, zu: false, ...(patch.phase === "time" ? { seit: Date.now() } : {}) }); if (s.st.phase !== "time") delete s.st.seit; vorbereiten(s.st); zeichne(); veroeffentliche(); }
const TUN = {
  login: () => signInWithPopup(auth, new GoogleAuthProvider()).catch((e) => { s.fehler = "Anmeldung fehlgeschlagen: " + (e.code || e.message); zeichne(); }),
  weiter, richtig: () => rf(true), falsch: () => rf(false),
  zurueck: () => { if (!s.hist.length) return; s.st = s.hist.pop(); zeichne(); veroeffentliche(); },
  skip: () => { const n = s.st.bi + 1 < s.plan.length ? { bi: s.st.bi + 1, phase: W.erster(s.plan[s.st.bi + 1].block), qi: 0, locks: {} } : { phase: "aus" }; springe(n); },
  sprung: (v) => { const i = +v; if (i === s.st.bi) return; if (confirm(`Zu „${s.plan[i].block.title}“ wechseln? Der laufende Block wird verlassen.`)) springe({ bi: i, phase: W.erster(s.plan[i].block), qi: 0, locks: {} }); },
  vor: () => { const e = eintrag(); if (s.st.qi + 1 < (e.fragen?.length || 0)) springe({ qi: s.st.qi + 1, phase: W.frageStart(e.fragen[s.st.qi + 1], e.block) }); },
  rueck: () => { const e = eintrag(); if (s.st.qi > 0) springe({ qi: s.st.qi - 1, phase: W.frageStart(e.fragen[s.st.qi - 1], e.block) }); },
  beenden: () => { if (confirm("Runde wirklich vorzeitig beenden? Die restlichen Fragen werden übersprungen.")) springe({ phase: "end" }); },
  plus: (v) => stelle(v, +1), minus: (v) => stelle(v, -1),
  qr: () => { s.qrGross = !s.qrGross; zeichne(); },
  zwei: () => { s.st = { ...s.st, zwei: !W.zweiJetzt(s.plan, s.st) }; zeichne(); veroeffentliche(); },
  zeitN: () => { s.st = { ...s.st, zeitN: !W.zeitNaechste(s.plan, s.st) }; zeichne(); veroeffentliche(); },
  ansicht: () => { s.ansicht = s.ansicht === "team" ? "spieler" : "team"; zeichne(); },
  punkte: () => { s.punkteAus = !s.punkteAus; zeichne(); },
  frei: (v) => { if (confirm(`Handy von ${spieler(v)?.name} freigeben? Der Name lässt sich dann neu wählen, z. B. auf einem anderen Handy.`)) remove(ref(db, pfad("claims/" + v))); },
  vonvorn: () => tue("Beginne von vorn …", async () => {
    if (!confirm("Show wirklich von vorn beginnen? Alle Punkte und Antworten dieses Abends werden gelöscht. Die Handys bleiben angemeldet.")) return;
    await update(ref(db, pfad()), { answers: null, buzzes: null, bilder: null, "private/stand": null }); bilder.clear();
    s.st = { ...W.neuerStand(), abend: s.x.pfad, phase: W.erster(s.plan[0].block) }; s.hist = []; await veroeffentliche();
  }),
};
const GRENZE = { pts: [0, 50, 1], speed: [0, 50, 1], dauer: [5, 180, 5] };
function stelle(k, r) { const [a, b, d] = GRENZE[k]; const v = Math.min(b, Math.max(a, s.st[k] + r * d)); if (v === s.st[k]) return; s.st = { ...s.st, [k]: v }; zeichne(); veroeffentliche(); }

// ---------- Was gerade passiert ----------
function info() {
  const st = s.st, e = eintrag(), b = e?.block, f = frage(), p = st.phase, n = e?.fragen?.length || 0, nr = st.qi + 1;
  const wer = (pid) => spieler(pid)?.name || "?";
  if (p === "aus") return { nr: "✓", titel: "Ende der Show", hilfe: "Alle Blöcke sind gespielt.", handy: ["Ende", "Danke fürs Mitspielen."] };
  if (p === "block") return { nr: { film: "▶", mod: "🎤", pause: "☕" }[b.type] || "•", titel: b.title, hilfe: (b.sub ? b.sub + ". " : "") + "Filme und Töne kommen später dazu. WEITER geht zum nächsten Block.", handy: ["Foyer", "Begrüßung, Lauftext und Teams."] };
  if (p === "check") { const l = W.sieger(s.sp.teams, s.sp.players, st.pp), gleich = l.length > 1 && Math.abs(l[0].schnitt - l[1].schnitt) < 1e-9; return { nr: "🏆", titel: !l.length ? "Siegerverkündung" : gleich ? "Gleichstand an der Spitze" : "Siegerteam: " + l[0].name, hilfe: "Das sieht nur das Pult. Der Siegerfilm kommt später dazu.", handy: ["Foyer", "Verrät noch nichts."] }; }
  if (e?.fehlt) return { nr: "!", titel: b.title, hilfe: `Diese Runde kann die Show noch nicht spielen (${e.fehlt}). WEITER überspringt sie.`, handy: ["Foyer", ""] };
  if (p === "intro") return { nr: "1", titel: "Runde: " + b.title, hilfe: `${n} Fragen. Erklärfilm und Titelbild kommen später dazu. Kurz moderieren, dann WEITER.`, handy: ["Titel", "Titel der Runde."] };
  if (p === "end") return { nr: "✓", titel: "Runde beendet", hilfe: "WEITER geht zum nächsten Block.", handy: ["Foyer", "Zwischen den Runden."] };
  if (p === "show") return { nr: "3a", titel: `Frage ${nr} zeigen`, hilfe: "Frage steht auf den Handys, Antworten noch gesperrt. misterQ liest vor.", handy: [`Frage ${nr}`, "Frage sichtbar, Antwortfelder noch gesperrt."] };
  if (p === "time") return { nr: "3b", titel: st.zu ? "Zeit ist um" : "Zeit läuft", hilfe: st.zu ? "Die Antworten sind zu. WEITER zeigt die Lösung." : `Countdown ${st.dauer} s auf den Handys. WEITER schließt vorzeitig und zeigt die Lösung.`, handy: [st.zu ? "Zeit ist um" : "Antworten!", st.zu ? "" : `Countdown ${st.dauer} s läuft.`] };
  if (p === "sol") { const w = st.wertung, t = w?.treffer.length || 0; return { nr: "5a", titel: `Lösung Frage ${nr}`, hilfe: f.art === "nearest" ? (t ? `Am nächsten dran: ${w.treffer.map(wer).join(", ")}. ${st.pts} Punkte.` : "Keine gültige Zahl abgegeben.") : `${t} von ${w?.zahl || 0} richtig, je ${st.pts} Punkte verbucht.`, handy: ["Lösung", "Jeder sieht, ob er richtig lag."] }; }
  if (p === "fast") {
    const sn = st.wertung?.schnellster, t = st.wertung?.treffer.length || 0;
    // Auflösung in einem Schritt: hier steht auch, wie viele richtig lagen
    const vorab = W.zweiJetzt(s.plan, st) ? "" : f.art === "nearest" ? (t ? `Am nächsten dran: ${st.wertung.treffer.map(wer).join(", ")}, je ${st.pts} Punkte. ` : "Keine gültige Zahl abgegeben. ") : `${t} von ${st.wertung?.zahl || 0} richtig, je ${st.pts} Punkte. `;
    return { nr: "5b", titel: sn ? (f.art === "nearest" ? `Am nächsten und am schnellsten: ${wer(sn.pid)}` : `Die schnellste Kuh: ${wer(sn.pid)}`) : "Niemand lag richtig", hilfe: vorab + (sn ? `${L.sek(sn.ms)}. ${st.speed} Punkte für die schnellste Antwort.` : "Keine Punkte für die schnellste Antwort."), handy: [sn ? wer(sn.pid) : "niemand", sn ? "war am schnellsten." : ""] }; }
  if (p === "open") return { nr: "3", titel: `Frage ${nr} läuft, Buzzer frei`, hilfe: "Warte auf den ersten Buzz. WEITER, wenn es keiner weiß: dann kommt die Auflösung ohne Punkte.", handy: ["BUZZ", "Alle sehen den großen Buzzer."] };
  if (p === "buzzed") return { nr: "4", titel: `Buzz: ${wer(st.buzz.pid)} ist dran`, hilfe: "Antwort anhören, dann R oder F.", handy: [`${wer(st.buzz.pid)} ist dran`, "Bei ihm blitzt der Bildschirm orange, die anderen sehen den Namen."] };
  if (p === "solved") return { nr: "5", titel: st.buzz ? `Richtig: ${wer(st.buzz.pid)}` : "Keiner wusste es", hilfe: st.buzz ? `${st.pts} Punkte für ${wer(st.buzz.pid)}.` : "Auflösung ohne Punkte.", handy: [st.buzz ? `${wer(st.buzz.pid)} hat es gewusst` : "Auflösung", "Auf allen Handys."] };
  return { nr: "", titel: "", hilfe: "", handy: ["", ""] };
}
function kurz(st, vorher = null) {
  if (!st) return "Ende der Show";
  const e = s.plan[st.bi], f = e?.fragen?.[st.qi], nr = st.qi + 1;
  return { aus: "Show beenden", block: e?.block.title, check: "Zur Siegerverkündung", intro: "Runde " + (e?.block.title || ""), end: "Runde beenden", show: `Frage ${nr} zeigen`, time: vorher === "show" ? "Zeit starten" : `Frage ${nr} mit Zeit starten`, sol: "Lösung zeigen", fast: vorher === "time" ? (f?.art === "nearest" ? "Lösung und Nächsten zeigen" : "Lösung und Schnellste Kuh zeigen") : f?.art === "nearest" ? "Nächsten zeigen" : "Schnellste Kuh zeigen", open: `Frage ${nr} starten`, solved: "Auflösung" }[st.phase] || "";
}

// ---------- Zeichnen ----------
function zeichne() {
  const oben = (s.fehler ? `<div class="err" role="alert">${esc(s.fehler)}</div>` : "") + (s.busy ? `<div class="note" role="status" id="busy">${esc(s.busy)}</div>` : "");
  const leer = (t, h) => `<div class="page">${kopf("show")}<main class="mid"><h1>${t}</h1>${oben}${h}</main></div>`;
  if (!isMac()) app.innerHTML = leer("Nur in der Mac-App", `<p class="help">Bitte in der Mac-App „SQUIZZZzZ“ öffnen.</p>`);
  else if (s.user === undefined) app.innerHTML = leer("Show", "");
  else if (!s.user || s.user.uid !== HOST_UID) app.innerHTML = leer("Show", `<p class="help">Die Show steuert nur der Host. Bitte mit dem SQUIZZZzZ-Google-Konto anmelden.</p><div class="row"><button type="button" class="prim" data-a="login">Mit Google anmelden</button></div>`);
  else if (!s.st) app.innerHTML = leer("Show", s.busy || !s.plan ? "" : `<p class="help">Es gibt noch keinen Abend. Lege ihn zuerst unter <a href="#abend" style="color:var(--w)">Abend vorbereiten</a> an.</p>`);
  else app.innerHTML = seite(oben);
}
function seite(oben) {
  const st = s.st, e = eintrag(), b = e?.block, f = frage(), i = info(), nx = W.naechster(s.plan, st);
  const runde = b?.type === "runde", inFrage = !!f && !["intro", "end", "aus"].includes(st.phase) && !e.fehlt;
  const nrRunde = s.plan.slice(0, st.bi + 1).filter((x) => x.block.type === "runde").length, alleRunden = s.plan.filter((x) => x.block.type === "runde").length;
  const art = inFrage ? L.ART_KURZ[f.art] : "", da = s.sp.players.filter((p) => !p.fehlt && p.name), on = pidOnline();
  const uhr = new Date().toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
  const rechts = `<span class="small muted">${esc(s.x.abend.name)}</span><button type="button" class="qrknopf" data-a="qr" aria-pressed="${!!s.qrGross}" title="QR-Code groß einblenden (Taste Q)">QR</button><span class="code" title="${da.length - on.size} Handys nicht verbunden"><span><i class="pt ${on.size === da.length ? "g" : "w"}"></i>${on.size}/${da.length} Handys · <span id="uhr">${uhr}</span></span><b>${esc(s.code)}</b></span>`;
  const leiste = `<nav class="leiste" aria-label="Ablauf">${s.plan.map((x, k) => `<button type="button" data-a="sprung" data-v="${k}" class="${k === st.bi && st.phase !== "aus" ? "jetzt" : k < st.bi || st.phase === "aus" ? "war" : ""}" ${k === st.bi ? 'aria-current="step"' : ""} title="${esc(x.block.title)}">${k < st.bi || st.phase === "aus" ? "✓ " : ""}${esc(x.block.title)}</button>`).join("")}</nav>`;
  const art2 = runde ? `RUNDE ${nrRunde} VON ${alleRunden}${art ? " · " + art.toUpperCase() : ""}${inFrage ? ` · FRAGE ${st.qi + 1} VON ${e.fragen.length}` : ""}` : st.phase === "aus" ? "ENDE" : "RAHMEN · " + ({ film: "FILM", mod: "MODERATION", pause: "PAUSE", sieger: "SIEGERVERKÜNDUNG" }[b.type] || "");
  const stepper = (k, label) => `<span class="stp"><span>${label}</span><button type="button" data-a="minus" data-v="${k}" aria-label="${label} weniger">−</button><b>${st[k]}${k === "dauer" ? " s" : ""}</b><button type="button" data-a="plus" data-v="${k}" aria-label="${label} mehr">+</button></span>`;
  // Zeit: vor dem Start und auch während der Countdown läuft (Handys und Pult rechnen sofort neu)
  const zeitStellbar = st.phase === "show" || (st.phase === "time" && !st.zu);
  const steppers = inFrage && ["show", "time", "open", "buzzed"].includes(st.phase) ? stepper("pts", "Punkte") + (f.art !== "buzzin" ? stepper("speed", "Schnellste") + (zeitStellbar ? stepper("dauer", "Zeit") : "") : "") : "";
  // Rundenschalter je Frage: Auflösung für die laufende Frage, Zeitstart für die Frage, die WEITER als Nächstes startet
  const schalt = (a, an, text) => `<button type="button" class="schalt" data-a="${a}" aria-pressed="${an}"><i></i>${text}</button>`;
  const zweiTog = inFrage && f.art !== "buzzin" && ["show", "time"].includes(st.phase) ? schalt("zwei", W.zweiJetzt(s.plan, st), "Auflösung in zwei Schritten") : "";
  const kommt = nx?.qi !== undefined && ["show", "time"].includes(nx.phase) ? s.plan[nx.bi ?? st.bi]?.fragen?.[nx.qi] : null;
  const zeitTog = kommt ? schalt("zeitN", W.zeitNaechste(s.plan, st), `Frage ${nx.qi + 1}: Zeit getrennt starten`) : "";
  const geantwortet = Object.keys(s.answers).filter((uid) => pidByUid()[uid]).length, rest = st.phase === "time" && !st.zu && st.seit ? Math.max(0, Math.ceil((st.seit + st.dauer * 1000 - Date.now()) / 1000)) : null;
  const buzzZeiten = st.buzz ? (() => { const l = W.ersterBuzz(s.buzzes, {}, pidByUid())?.alle || []; const t0 = l[0]?.[1]; return l.slice(0, 4).map(([uid, t]) => `${esc(spieler(pidByUid()[uid])?.name)} ${t === t0 ? "" : "+" + L.sek(t - t0)}`).join(" · "); })() : "";
  const gesperrt = Object.values(st.locks).map((l) => spieler(l.pid)?.name).filter(Boolean);
  const karte = `<section class="schritt"><div class="sk"><span class="snr">${esc(i.nr)}</span><span><b>${esc(i.titel)}</b><span class="muted">${esc(i.hilfe)}</span></span></div>
    ${inFrage ? `<div class="loes"><span>Lösung, nur im Pult</span><b>${esc(loesung(f) || "fehlt")}</b>${f.zusatz ? `<span class="muted">${esc(f.zusatz)}</span>` : ""}</div>` : ""}
    ${st.phase === "buzzed" ? `<div class="bz"><b>${esc(spieler(st.buzz.pid)?.name)}</b><span>${esc(team(spieler(st.buzz.pid)?.team)?.name || "")}</span><span class="muted">${buzzZeiten}</span></div>` : ""}
    ${gesperrt.length && f?.art === "buzzin" ? `<p class="warn">Gesperrt bis einschließlich nächster Frage: ${esc(gesperrt.join(", "))}</p>` : ""}
    ${inFrage && f.art !== "buzzin" && ["time", "sol", "fast"].includes(st.phase) ? `<div class="antw"><span id="geantwortet">${geantwortet} von ${on.size} haben geantwortet</span>${rest !== null ? `<b id="rest">${rest} s</b>` : ""}</div>` : ""}
    ${st.phase === "check" ? rangliste(true) : ""}</section>`;
  const knoepfe = `<div class="wbar"><button type="button" class="weiter" data-a="weiter" ${nx ? "" : "disabled"}><span>Weiter, Leertaste</span><b>${esc(nx ? kurz({ ...st, ...nx }, st.phase) : st.phase === "buzzed" ? "Erst R oder F" : "Ende der Show")}</b></button>
    ${f?.art === "buzzin" && ["open", "buzzed"].includes(st.phase) ? `<button type="button" class="rf r" data-a="richtig" ${st.phase === "buzzed" ? "" : "disabled"}><b>R</b><span>Richtig</span></button><button type="button" class="rf f" data-a="falsch" ${st.phase === "buzzed" ? "" : "disabled"}><b>F</b><span>Falsch</span></button>` : ""}</div>
    <div class="row nav2">${runde && e.fragen?.length && !["intro", "end"].includes(st.phase) ? `<button type="button" class="quiet" data-a="rueck" ${st.qi ? "" : "disabled"}>◀ Vorherige Frage</button><button type="button" class="quiet" data-a="vor" ${st.qi + 1 < e.fragen.length ? "" : "disabled"}>Nächste Frage ▶</button><button type="button" class="quiet" data-a="beenden">Runde vorzeitig beenden</button>` : ""}<span style="flex:1"></span>
      <button type="button" class="quiet" data-a="zurueck" ${s.hist.length ? "" : "disabled"}>Zurück</button><button type="button" class="quiet" data-a="skip" ${st.phase === "aus" ? "disabled" : ""}>Block überspringen</button><button type="button" class="quiet o" data-a="vonvorn">Show von vorn</button></div>`;
  const einlass = !runde && st.phase !== "aus" ? `<section class="box einlass"><div><h2>Einlass <span class="muted">${on.size} von ${da.length} da</span></h2><div class="eteams">${s.sp.teams.map((t) => `<div><b style="border-color:${t.farbe}">${esc(t.name)}</b>${da.filter((p) => p.team === t.id).map((p) => `<span class="ep"><i class="pt ${on.has(p.id) ? "g" : ""}" style="${on.has(p.id) ? `background:${t.farbe}` : ""}"></i>${esc(p.name)}${s.claims[p.id] ? `<button type="button" class="quiet" data-a="frei" data-v="${p.id}" title="Handy freigeben, z. B. bei Handywechsel oder leerem Akku">freigeben</button>` : `<span class="muted small">fehlt noch</span>`}</span>`).join("")}</div>`).join("")}</div></div>
    <div class="qr"><div id="qr" data-qr aria-label="QR-Code zum Spiel"></div><span>Spielcode</span><b>${esc(s.code)}</b><span class="small muted">${esc(HANDY_URL.replace("https://", ""))}</span></div></section>` : "";
  return `<div class="page show">${kopf("show", rechts)}${oben}${leiste}
    <div class="sh"><main><div class="kopfz"><h1>${esc(b?.title || "Ende")}</h1><span class="kind">${esc(art2)}</span>${inFrage && f.text ? `<span class="qtext">${esc(f.text)}</span>` : ""}<span class="row">${steppers}${zweiTog}${zeitTog}</span></div>${einlass}${karte}${knoepfe}</main>
    <aside class="box"><div class="handy"><span class="kind">AUF DEN HANDYS</span><b>${esc(i.handy[0])}</b><span class="muted">${esc(i.handy[1])}</span></div>${rangliste(false)}</aside></div>${s.qrGross ? qrGross() : ""}</div>`;
}
/** QR-Code groß über dem Pult, jederzeit (Knopf „QR“ oder Taste Q); der Ablauf läuft darunter weiter. */
function qrGross() {
  return `<div class="qrgross" role="dialog" aria-label="QR-Code zum Mitspielen"><div class="qrkarte"><span class="kind">MITSPIELEN</span><div class="qrbild" data-qr aria-label="QR-Code zum Spiel"></div><span>Spielcode</span><b>${esc(s.code)}</b><span class="muted">${esc(HANDY_URL.replace("https://", ""))}</span><button type="button" class="prim" data-a="qr">Ausblenden (esc)</button></div></div>`;
}
function pidOnline() { const on = new Set(); for (const [pid, uid] of Object.entries(s.claims)) if (s.presence[uid]) on.add(pid); return on; }
function rangliste(gross) {
  const l = W.sieger(s.sp.teams, s.sp.players, s.st.pp), aus = s.punkteAus && !gross;
  const kopfz = gross ? "" : `<div class="row"><button type="button" class="quiet c" data-a="ansicht">${s.ansicht === "team" ? "Teams" : "Spieler"} ⇄</button><button type="button" class="quiet" data-a="punkte">${s.punkteAus ? "Punkte zeigen" : "Punkte ausblenden"}</button></div>`;
  if (s.ansicht === "spieler" && !gross) {
    const ps = s.sp.players.filter((p) => !p.fehlt && p.name).map((p) => ({ ...p, pkt: s.st.pp[p.id] || 0 })).sort((a, b) => b.pkt - a.pkt || a.name.localeCompare(b.name, "de"));
    return `${kopfz}<ol class="rang">${ps.map((p, k) => `<li><span class="muted">${k + 1}</span><i class="pt" style="background:${team(p.team)?.farbe || "#888"}"></i><span>${esc(p.name)}</span><b>${aus ? "·" : p.pkt}</b></li>`).join("")}</ol>`;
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
function klick(ev) { const b = ev.target.closest("button[data-a]"); if (!b || b.disabled || !app.contains(b)) return; TUN[b.dataset.a]?.(b.dataset.v, b); }
function taste(ev) {
  if (!s.st || ev.metaKey || ev.ctrlKey || ev.altKey || ev.target.closest?.("input,textarea,select,[contenteditable]")) return;
  if (ev.key === " ") { ev.preventDefault(); document.activeElement?.blur?.(); weiter(); }
  else if (ev.key === "r" || ev.key === "R") rf(true);
  else if (ev.key === "f" || ev.key === "F") rf(false);
  else if (ev.key === "q" || ev.key === "Q") TUN.qr();
  else if (ev.key === "Escape" && s.qrGross) TUN.qr();
}
/** Uhr, Countdown und Zahl der Antworten an Ort und Stelle, damit kein Klick verloren geht. */
function ticke() {
  if (!s.st) return;
  const u = app.querySelector("#uhr"); if (u) u.textContent = new Date().toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
  const r = app.querySelector("#rest"); if (r && s.st.seit) r.textContent = Math.max(0, Math.ceil((s.st.seit + s.st.dauer * 1000 - Date.now()) / 1000)) + " s";
  const g = app.querySelector("#geantwortet"); if (g) g.textContent = `${Object.keys(s.answers).filter((uid) => pidByUid()[uid]).length} von ${pidOnline().size} haben geantwortet`;
}

export function start(el) {
  app = el; app.addEventListener("click", klick); document.addEventListener("keydown", taste);
  const mo = new MutationObserver(qrMalen); mo.observe(app, { childList: true, subtree: true });
  s.uhr = setInterval(ticke, 1000);
  zeichne();
  const weg = onAuthStateChanged(auth, (u) => {
    const war = s.user?.uid; s.user = u || null; zeichne();
    if (u?.uid === HOST_UID && war !== HOST_UID && isMac()) tue("Lade die Show …", async () => { await lade(); if (s.x) await verbinde(); });
  });
  return () => { app.removeEventListener("click", klick); document.removeEventListener("keydown", taste); mo.disconnect(); clearInterval(s.uhr); clearTimeout(zeitTimer); weg(); ab.splice(0).forEach((u) => u()); laufHoerer.forEach((u) => u()); laufHoerer = []; hoertAuf = ""; s.user = undefined; s.st = null; app = document.createElement("div"); };
}
