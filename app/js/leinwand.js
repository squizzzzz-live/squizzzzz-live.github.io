// Leinwand für den Beamer: folgt dem Spielstand wie die Handys (nur lesen).
// Vor der ersten Runde läuft die Einlass-Schleife: Willkommen mit Logo, die Teams mit Wappen, WLAN-QR, Spiel-QR, Anleitung fürs Vollbild, Handy bereit?, das goldene Q.
// Sonst steht das Grundbild: funkelnder Hintergrund mit Logo und Wappen im Wechsel, beim Rundenstart der Rundentitel.
// Filme spielt die Leinwand auf Zuruf des Pults über die Mac-App (siehe unten).
import { auth, db, HANDY_URL } from "./fb.js?v=202612082335";
import * as L from "./live.js?v=202612082335";
import { startLinien } from "./linien.js?v=202612082335";
import { startFunkeln } from "./funkeln.js?v=202612082335";
import * as VB from "./vollbild.js?v=202612082335";
import { signInAnonymously, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { ref, get, onValue } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";

const WORT = `<span class="word" role="img" aria-label="SQUIZZZzZ"><i>SQU</i><u>IZ</u><b>ZZzZ</b></span>`;
const LOGO = `<span class="marke"><img class="logo" src="../img/logo.png" alt="SQUIZZZzZ"></span>`, Q = `<span class="marke qm"><img class="goldq" src="../img/q-gold.png" alt=""></span>`;
const HB = {
  ton: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z" fill="currentColor"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/></svg>`,
  akku: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="2.5" y="7" width="17" height="10" rx="2.5"/><path d="M21.5 10.5v3"/><rect x="5" y="9.5" width="10" height="5" rx="1" fill="currentColor" stroke="none"/></svg>`,
  hell: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="12" cy="12" r="4" fill="currentColor"/><path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8"/></svg>`,
};
const ICON = { spiel: `<svg viewBox="0 0 24 24"><path d="M8 5.5v13l10.5-6.5z" fill="currentColor"/></svg>`, wlan: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M2.5 9a14 14 0 0 1 19 0M5.8 12.6a9 9 0 0 1 12.4 0M9.1 16.1a4.2 4.2 0 0 1 5.8 0"/><circle cx="12" cy="19.3" r="1.3" fill="currentColor" stroke="none"/></svg>` };
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const lw = document.getElementById("lw");
const code = L.spielcode(new URLSearchParams(location.search).get("g"));
let pub = {}, teams = {}, gemalt = "";
const bild = {};
/** Wappen aus live/<code>/bilder/<k> einmal holen; null, solange es lädt. */
function holeBild(k) { if (bild[k] === undefined) { bild[k] = null; get(ref(db, `live/${code}/bilder/${k}`)).then((s) => { bild[k] = s.val() || false; male(); }).catch(() => { bild[k] = false; }); } return bild[k] || null; }
const kuerzel = (n) => String(n || "").replace(/^team\s+/i, "").trim().slice(0, 2).toUpperCase() || "?";
const dunkel = (c) => { const m = /^#?([0-9a-f]{6})$/i.exec(String(c || "")); if (!m) return true; const n = parseInt(m[1], 16); return 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255) < 140; };

const linien = startLinien(), funkeln = startFunkeln();

// ---------- Filme (nur in der Mac-App) ----------
// Das Pult schickt über die Mac-App { pfad, id } oder { aus: true }. Die Leinwand blendet weich zum ersten Bild, spielt den Film
// und meldet „ende“ (oder „fehler“) zurück; das Pult geht dann von selbst weiter. Der Pfad steht nie in der Datenbank:
// sonst könnte ein Handy vorher lesen, wie der Siegerfilm heißt.
const mediaUrl = (p) => "sqz-media://datei/" + p.split("/").map(encodeURIComponent).join("/");
const melde = (d) => { try { window.webkit?.messageHandlers?.sqzlw?.postMessage(d); } catch { /* kein Mac */ } };
const filmEbene = document.createElement("div"); filmEbene.id = "film";
const video = document.createElement("video"); video.playsInline = true; video.preload = "auto"; filmEbene.append(video); document.body.append(filmEbene);
let filmId = null, filmStart = 0;
function filmAus() {
  filmId = null; clearTimeout(filmStart); filmEbene.classList.remove("an"); video.pause();
  setTimeout(() => { if (!filmEbene.classList.contains("an")) { video.removeAttribute("src"); video.load(); } }, 1900);
}
video.addEventListener("ended", () => { const id = filmId; if (!id) return; melde({ art: "ende", id }); filmAus(); });
video.addEventListener("error", () => { const id = filmId; if (!id) return; melde({ art: "fehler", id, text: "Die Datei lässt sich nicht abspielen." }); filmAus(); });
window.sqzLeinwand = (b) => {
  if (!b || b.aus) return filmAus();
  filmId = b.id || String(Date.now()); clearTimeout(filmStart);
  video.src = mediaUrl(b.pfad); video.currentTime = 0;
  // Erst das erste Bild weich einblenden, dann abspielen
  video.addEventListener("loadeddata", function los() {
    video.removeEventListener("loadeddata", los); if (!filmId) return;
    filmEbene.classList.add("an");
    filmStart = setTimeout(() => video.play().then(() => melde({ art: "laeuft", id: filmId })).catch((e) => { melde({ art: "fehler", id: filmId, text: String(e?.message || e) }); filmAus(); }), 1700);
  });
  video.load();
};

/** WLAN-QR nach dem üblichen Schema WIFI:T:WPA;S:…;P:…;; (Sonderzeichen mit \ geschützt). */
const wifi = (w) => { const e = (t) => String(t).replace(/([\;,:"])/g, "\\$1"); return `WIFI:T:${w.pass ? "WPA" : "nopass"};S:${e(w.name)};${w.pass ? `P:${e(w.pass)};` : ""};`; };
function qr(text) { if (!globalThis.qrcode) return ""; const q = globalThis.qrcode(0, "M"); q.addData(text); q.make(); return q.createSvgTag({ cellSize: 4, margin: 0, scalable: true }); }

// Einlass-Schleife: Szenen im Wechsel (Dauer in ms). Takt aus der Uhrzeit, damit Neuladen nichts verschiebt.
const DAUER = { grund: 16000, wappen: 11000, titel: 1, willkommen: 9000, teams: 12000, wlan: 12000, spiel: 15000, vollbild: 20000, handy: 11000, q: 7000 };
function szeneJetzt(namen) { const runde = namen.reduce((a, n) => a + DAUER[n], 0); let t = Date.now() % runde; for (const [i, n] of namen.entries()) { if (t < DAUER[n]) return i; t -= DAUER[n]; } return 0; }

function vorfilm() {
  const w = pub.leinwand?.wlan, spiel = `${HANDY_URL}?g=${code}`;
  const sz = [["willkommen", `<span class="kick">Willkommen bei</span>${LOGO}${pub.abend ? `<span class="unter">${esc(pub.abend)}</span>` : ""}`]];
  // Die Teams des Abends: Wappen (oder Kürzel in Teamfarbe) und Name, ohne Spielernamen
  if (Object.keys(teams).length) sz.push(["teams", `<span class="kick">Die Teams des Abends</span>${teamReihe()}`]);
  if (w?.name) sz.push(["wlan", `<span class="kick">Ins WLAN</span><span class="icon">${ICON.wlan}</span><div class="qrbild">${qr(wifi(w))}</div>`]);
  sz.push(["spiel", `<span class="kick">Mitspielen</span><span class="icon">${ICON.spiel}</span><div class="qrbild">${qr(spiel)}</div><p class="zeile"><span>${esc(HANDY_URL.replace("https://", ""))}</span><span>Spielcode <b class="code">${esc(code)}</b></span></p>`]);
  const spalte = (icon, wer, browser, weg, zusatz = "") => `<div class="vbk"><h2><span class="vbwer">${VB.ICON[icon]}</span>${wer}<small>${browser}</small></h2>${VB.schritte(weg)}${zusatz}</div>`;
  sz.push(["vollbild", `<span class="kick">Im Vollbild spielen</span><p class="vbintro">Vor der Namenswahl SQUIZZZzZ als App auf den Home-Bildschirm legen, dann über das neue Symbol öffnen.</p><div class="vbs">${spalte("iphone", "iPhone", "Safari", "ios26", `<p class="vbalt">Bis iOS 18: unten direkt auf ${VB.ICON.teilen} Teilen tippen.</p>`)}${spalte("android", "Android", "Chrome", "android")}</div>`]);
  const punkt = (icon, text) => `<li><span class="hbi">${HB[icon]}</span>${text}</li>`;
  sz.push(["handy", `<span class="kick">Handy bereit?</span><ul class="hb">${punkt("ton", "Ton an, Lautlos aus")}${punkt("akku", "Akku geladen?")}${punkt("hell", "Helligkeit hoch")}</ul><p class="hbname">Dein Name fehlt in der Namensliste auf dem Handy? Sag es misterQ.</p>`]);
  sz.push(["q", Q]);
  return sz;
}
/** Teams mit Wappen (oder Kürzel in Teamfarbe) und Name. */
function teamReihe() {
  const tl = Object.entries(teams).sort((a, b) => a[1].name.localeCompare(b[1].name, "de"));
  return `<ul class="lteams" style="--n:${Math.min(tl.length, 4)}">${tl.map(([tid, t]) => { const k = pub.wappen?.[tid], b = k && holeBild(k);
    return `<li style="--tf:${esc(t.farbe)}">${b ? `<img class="lwappen" src="${b}" alt="">` : `<span class="lkurz" style="background:${esc(t.farbe)};color:${dunkel(t.farbe) ? "#F4F5FF" : "#060945"}">${esc(kuerzel(t.name))}</span>`}<b>${esc(t.name)}</b></li>`; }).join("")}</ul>`;
}
/** Grundbild: funkelnder Hintergrund, darauf das Logo und im langsamen Wechsel alle Wappen zusammen. Beim Rundenstart der Titel. */
function grundbild() {
  if (pub.phase === "titel" && pub.runde?.titel) return [["titel", `<span class="kick">Gleich kommt</span><span class="titel">${esc(pub.runde.titel)}</span>`]];
  const sz = [["grund", LOGO]];
  if (Object.keys(teams).length) sz.push(["wappen", teamReihe()]);
  return sz;
}
function male() {
  if (!code) { if (!lw.querySelector(".start")) lw.innerHTML = `<div class="start"><form>${WORT}<label>Spielcode <input name="g" autocomplete="off" autocapitalize="characters" maxlength="8"></label><button>Leinwand starten</button></form></div>`; return; }
  const vf = !pub.phase || pub.leinwand?.vorfilm, sz = vf ? vorfilm() : grundbild(), an = szeneJetzt(sz.map(([n]) => n));
  linien.zeige(!!vf); funkeln.zeige(!vf);
  const key = JSON.stringify([vf, sz]);
  if (key !== gemalt) { gemalt = key; lw.innerHTML = sz.map(([n, h], i) => `<section class="szene ${n}" data-i="${i}">${h}</section>`).join(""); }
  for (const el of lw.querySelectorAll(".szene")) el.classList.toggle("an", +el.dataset.i === an);
}
setInterval(male, 500);

if (code) onAuthStateChanged(auth, (u) => {
  if (!u) { signInAnonymously(auth).catch(() => {}); return; }
  onValue(ref(db, `live/${code}/public`), (s) => { pub = s.val() || {}; male(); });
  onValue(ref(db, `live/${code}/teams`), (s) => { teams = s.val() || {}; male(); }, () => {});
});
male();
