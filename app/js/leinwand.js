// Leinwand für den Beamer: folgt dem Spielstand wie die Handys (nur lesen).
// Vor der ersten Runde läuft der Vorfilm als Endlosschleife: Willkommen mit Logo, WLAN-QR, Spiel-QR, Anleitung fürs Vollbild, Handy bereit?, das goldene Q.
// Sonst steht das Grundbild: Logo, beim Rundenstart der Rundentitel. Dahinter immer die bewegten Linien.
import { auth, db, HANDY_URL } from "./fb.js?v=202612082035";
import * as L from "./live.js?v=202612082035";
import { startLinien } from "./linien.js?v=202612082035";
import * as VB from "./vollbild.js?v=202612082035";
import { signInAnonymously, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { ref, onValue } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";

const WORT = `<span class="word" role="img" aria-label="SQUIZZZzZ"><i>SQU</i><u>IZ</u><b>ZZzZ</b></span>`;
const LOGO = `<img class="logo" src="../img/brand-logo.png" alt="SQUIZZZzZ">`, Q = `<img class="goldq" src="../img/q-gold.png" alt="">`;
const HB = {
  ton: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z" fill="currentColor"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/></svg>`,
  akku: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="2.5" y="7" width="17" height="10" rx="2.5"/><path d="M21.5 10.5v3"/><rect x="5" y="9.5" width="10" height="5" rx="1" fill="currentColor" stroke="none"/></svg>`,
  hell: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="12" cy="12" r="4" fill="currentColor"/><path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8"/></svg>`,
};
const ICON = { spiel: `<svg viewBox="0 0 24 24"><path d="M8 5.5v13l10.5-6.5z" fill="currentColor"/></svg>`, wlan: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M2.5 9a14 14 0 0 1 19 0M5.8 12.6a9 9 0 0 1 12.4 0M9.1 16.1a4.2 4.2 0 0 1 5.8 0"/><circle cx="12" cy="19.3" r="1.3" fill="currentColor" stroke="none"/></svg>` };
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const lw = document.getElementById("lw");
const code = L.spielcode(new URLSearchParams(location.search).get("g"));
let pub = {}, gemalt = "";

startLinien();

/** WLAN-QR nach dem üblichen Schema WIFI:T:WPA;S:…;P:…;; (Sonderzeichen mit \ geschützt). */
const wifi = (w) => { const e = (t) => String(t).replace(/([\;,:"])/g, "\\$1"); return `WIFI:T:${w.pass ? "WPA" : "nopass"};S:${e(w.name)};${w.pass ? `P:${e(w.pass)};` : ""};`; };
function qr(text) { if (!globalThis.qrcode) return ""; const q = globalThis.qrcode(0, "M"); q.addData(text); q.make(); return q.createSvgTag({ cellSize: 4, margin: 0, scalable: true }); }

// Vorfilm: Szenen im Wechsel (Dauer in ms). Takt aus der Uhrzeit, damit Neuladen nichts verschiebt.
const DAUER = { willkommen: 9000, wlan: 12000, spiel: 15000, vollbild: 20000, handy: 11000, q: 7000 };
function szeneJetzt(namen) { const runde = namen.reduce((a, n) => a + DAUER[n], 0); let t = Date.now() % runde; for (const [i, n] of namen.entries()) { if (t < DAUER[n]) return i; t -= DAUER[n]; } return 0; }

function vorfilm() {
  const w = pub.leinwand?.wlan, spiel = `${HANDY_URL}?g=${code}`;
  const sz = [["willkommen", `<span class="kick">Willkommen bei</span>${LOGO}${pub.abend ? `<span class="unter">${esc(pub.abend)}</span>` : ""}`]];
  if (w?.name) sz.push(["wlan", `<span class="kick">Ins WLAN</span><span class="icon">${ICON.wlan}</span><div class="qrbild">${qr(wifi(w))}</div>`]);
  sz.push(["spiel", `<span class="kick">Mitspielen</span><span class="icon">${ICON.spiel}</span><div class="qrbild">${qr(spiel)}</div><p class="zeile"><span>${esc(HANDY_URL.replace("https://", ""))}</span><span>Spielcode <b class="code">${esc(code)}</b></span></p>`]);
  const spalte = (icon, wer, browser, weg, zusatz = "") => `<div class="vbk"><h2><span class="vbwer">${VB.ICON[icon]}</span>${wer}<small>${browser}</small></h2>${VB.schritte(weg)}${zusatz}</div>`;
  sz.push(["vollbild", `<span class="kick">Im Vollbild spielen</span><p class="vbintro">Vor der Namenswahl SQUIZZZzZ als App auf den Home-Bildschirm legen, dann über das neue Symbol öffnen.</p><div class="vbs">${spalte("iphone", "iPhone", "Safari", "ios26", `<p class="vbalt">Bis iOS 18: unten direkt auf ${VB.ICON.teilen} Teilen tippen.</p>`)}${spalte("android", "Android", "Chrome", "android")}</div>`]);
  const punkt = (icon, text) => `<li><span class="hbi">${HB[icon]}</span>${text}</li>`;
  sz.push(["handy", `<span class="kick">Handy bereit?</span><ul class="hb">${punkt("ton", "Ton an, Lautlos aus")}${punkt("akku", "Akku geladen?")}${punkt("hell", "Helligkeit hoch")}</ul><p class="hbname">Dein Name fehlt in der Namensliste auf dem Handy? Sag es misterQ.</p>`]);
  sz.push(["q", Q]);
  return sz;
}
function grundbild() {
  if (pub.phase === "titel" && pub.runde?.titel) return [["titel", `<span class="kick">Gleich kommt</span><span class="titel">${esc(pub.runde.titel)}</span>`]];
  return [["grund", LOGO]];
}
function male() {
  if (!code) { if (!lw.querySelector(".start")) lw.innerHTML = `<div class="start"><form>${WORT}<label>Spielcode <input name="g" autocomplete="off" autocapitalize="characters" maxlength="8"></label><button>Leinwand starten</button></form></div>`; return; }
  const vf = !pub.phase || pub.leinwand?.vorfilm, sz = vf ? vorfilm() : grundbild(), an = vf ? szeneJetzt(sz.map(([n]) => n)) : 0;
  const key = JSON.stringify([vf, sz]);
  if (key !== gemalt) { gemalt = key; lw.innerHTML = sz.map(([n, h], i) => `<section class="szene ${n}" data-i="${i}">${h}</section>`).join(""); }
  for (const el of lw.querySelectorAll(".szene")) el.classList.toggle("an", +el.dataset.i === an);
}
setInterval(male, 500);

if (code) onAuthStateChanged(auth, (u) => {
  if (!u) { signInAnonymously(auth).catch(() => {}); return; }
  onValue(ref(db, `live/${code}/public`), (s) => { pub = s.val() || {}; male(); });
});
male();
