// Leinwand für den Beamer: folgt dem Spielstand wie die Handys (nur lesen).
// Vor der ersten Runde läuft der Vorfilm als Endlosschleife: Lichtlinien, „Willkommen bei SQUIZZZzZ“, QR-Codes für WLAN und Spiel.
// Sonst steht das Grundbild: Lichtlinien und Schriftzug, beim Rundenstart der Rundentitel.
import { auth, db, HANDY_URL } from "./fb.js?v=202612072328";
import * as L from "./live.js?v=202612072328";
import { startRibbons } from "../../js/ribbons.js?v=202612072328";
import { signInAnonymously, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { ref, onValue } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";

const WORT = `<span class="word" role="img" aria-label="SQUIZZZzZ"><i>SQU</i><u>IZ</u><b>ZZzZ</b></span>`;
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const lw = document.getElementById("lw");
const code = L.spielcode(new URLSearchParams(location.search).get("g"));
let pub = {}, gemalt = "";

startRibbons({ height: "100%", aufbau: 3000 });

/** WLAN-QR nach dem üblichen Schema WIFI:T:WPA;S:…;P:…;; (Sonderzeichen mit \ geschützt). */
const wifi = (w) => { const e = (t) => String(t).replace(/([\;,:"])/g, "\\$1"); return `WIFI:T:${w.pass ? "WPA" : "nopass"};S:${e(w.name)};${w.pass ? `P:${e(w.pass)};` : ""};`; };
function qr(text) { if (!globalThis.qrcode) return ""; const q = globalThis.qrcode(0, "M"); q.addData(text); q.make(); return q.createSvgTag({ cellSize: 4, margin: 0, scalable: true }); }

// Vorfilm: zwei Szenen im Wechsel, Willkommen 8 s, QR-Codes 16 s. Takt aus der Uhrzeit, damit Neuladen nichts verschiebt.
const SZENEN = [8000, 16000], RUNDE = SZENEN.reduce((a, b) => a + b, 0);
function szeneJetzt() { let t = Date.now() % RUNDE; for (const [i, d] of SZENEN.entries()) { if (t < d) return i; t -= d; } return 0; }

function vorfilm() {
  const w = pub.leinwand?.wlan, spiel = `${HANDY_URL}?g=${code}`;
  const willkommen = `<span class="kick">Willkommen bei</span><span class="gross">${WORT}</span>${pub.abend ? `<span class="unter">${esc(pub.abend)}</span>` : ""}`;
  const karte = (nr, titel, bild, text) => `<div class="qrk"><span class="nr">${nr}</span><h2>${titel}</h2><div class="qrbild">${bild}</div><p>${text}</p></div>`;
  const qrs = `<span class="kick">Mitspielen</span><div class="qrs">${w ? karte(1, "Ins WLAN", qr(wifi(w)), `Netz <b>${esc(w.name)}</b>${w.pass ? `<br>Passwort <b>${esc(w.pass)}</b>` : ""}`) : ""}${karte(w ? 2 : "▶", "Zum Spiel", qr(spiel), `<span class="url">${esc(HANDY_URL.replace("https://", ""))}</span><br>Spielcode <span class="code">${esc(code)}</span>`)}</div>`;
  return [willkommen, qrs];
}
function grundbild() {
  if (pub.phase === "titel" && pub.runde?.titel) return [`<span class="kick">Gleich kommt</span><span class="titel">${esc(pub.runde.titel)}</span>`];
  return [`<span class="gross">${WORT}</span>`];
}
function male() {
  if (!code) { if (!lw.querySelector(".start")) lw.innerHTML = `<div class="start"><form>${WORT}<label>Spielcode <input name="g" autocomplete="off" autocapitalize="characters" maxlength="8"></label><button>Leinwand starten</button></form></div>`; return; }
  const vf = !pub.phase || pub.leinwand?.vorfilm, sz = vf ? vorfilm() : grundbild(), an = vf ? szeneJetzt() : 0;
  const key = JSON.stringify([vf, sz]);
  if (key !== gemalt) { gemalt = key; lw.innerHTML = sz.map((h, i) => `<section class="szene" data-i="${i}">${h}</section>`).join(""); }
  for (const el of lw.querySelectorAll(".szene")) el.classList.toggle("an", +el.dataset.i === an);
}
setInterval(male, 500);

if (code) onAuthStateChanged(auth, (u) => {
  if (!u) { signInAnonymously(auth).catch(() => {}); return; }
  onValue(ref(db, `live/${code}/public`), (s) => { pub = s.val() || {}; male(); });
});
male();
