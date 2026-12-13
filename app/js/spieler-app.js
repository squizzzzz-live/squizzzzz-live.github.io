// Bereich „Spieler“ nach dem Entwurf: Teams und Spieler des Abends. Durchstich: ohne Logos, Siegerfilme, Buzzernamen, Diashow, QR und WLAN.
import { isMac, mac, readBlob } from "./mac.js?v=202612132249";
import { kopf } from "./kopf.js?v=202612132249";
import { setzeOrdner } from "./ordner.js?v=202612132249";
import * as A from "./abend-werk.js?v=202612132249";
import * as S from "./spieler-werk.js?v=202612132249";
import * as H from "./handybilder.js?v=202612132249";
import * as L from "./live.js?v=202612132249";
import { auth, db, HOST_UID } from "./fb.js?v=202612132249";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { ref, onValue, set } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";

let app = document.createElement("div");
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const s = { x: null, liste: null, fehler: "", busy: "", fokus: null, bilder: null };
const sp = () => S.spielerVon(s.x.abend);

// ---------- Speichern: gesammelt kurz nach der letzten Änderung ----------
let timer = null, laeuft = Promise.resolve(), schmutzig = null;
function aendere(fn, zeichnen = true) { const d = sp(); fn(d); s.x.abend.spieler = d; schmutzig = s.x; clearTimeout(timer); timer = setTimeout(sichern, 900); if (zeichnen) zeichne(); else stand("…"); }
function sichern() {
  clearTimeout(timer);
  laeuft = laeuft.then(async () => {
    const x = schmutzig; if (!x) return; schmutzig = null;
    try { await A.speichere(x); stand("gespeichert"); } catch (e) {
      if (e.code === "konflikt") { s.fehler = "Dieser Abend wurde inzwischen an anderer Stelle geändert. Ich habe den aktuellen Stand geladen, bitte die letzte Änderung wiederholen."; try { const n = await A.ladeAbend(x.pfad); if (s.x === x) s.x = n; } catch (f) { s.fehler += " " + (f.message || f); } }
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
  const r = await A.abende(); s.liste = r.liste; if (r.fehler.length) s.fehler = "Nicht lesbar: " + r.fehler.join(", ");
  s.x = s.x ? r.liste.find((l) => l.pfad === s.x.pfad) || A.waehle(r.liste) : A.waehle(r.liste);
}

// ---------- Wer ist eingewählt? ----------
// Läuft der Abend schon, zeigt jede Spielerzeile „eingewählt“ statt „fehlt heute“. Zwei kleine Hörer (claims, presence),
// nur solange diese Seite offen ist; die Zeilen werden direkt umgeschaltet, ohne alles neu zu zeichnen.
const live = { code: "", claims: {}, presence: {}, ab: [] };
const eingewaehlt = (pid) => { const uid = live.claims[pid]; return !!uid && !!live.presence[uid]; };
/** Eingewählt heißt hier: Der Name ist von einem Handy belegt (auch wenn das Handy gerade schläft). Nur dann gibt es „freigeben“. */
const drin = (pid) => !!live.claims[pid];
function hoereLive() {
  const code = s.x && auth.currentUser?.uid === HOST_UID ? L.spielcode(s.x.abend.code) : "";
  if (code === live.code) return;
  for (const f of live.ab) f(); Object.assign(live, { code, claims: {}, presence: {}, ab: [] });
  if (!code) return;
  live.ab.push(onValue(ref(db, `live/${code}/claims`), (x) => { live.claims = x.val() || {}; markiere(); }, () => {}));
  live.ab.push(onValue(ref(db, `live/${code}/presence`), (x) => { live.presence = x.val() || {}; markiere(); }, () => {}));
}
function markiere() {
  for (const li of app.querySelectorAll(".spz[data-p]")) {
    const pid = li.dataset.p, da = drin(pid); li.classList.toggle("online", eingewaehlt(pid)); li.classList.toggle("belegt", da);
    for (const [sel, an] of [[".ein", da], [".nein", !da], ["[data-a=pweg]", !da], ["[data-a=pfrei]", da]]) { const e = li.querySelector(sel); if (e) e.hidden = !an; }
  }
}

// ---------- Zeichnen ----------
function zeichne() {
  hoereLive();   // anderer Abend gewählt: Hörer umhängen
  const y = scrollY;
  const oben = (s.fehler ? `<div class="err" role="alert">${esc(s.fehler)}</div>` : "") + (s.busy ? `<div class="note" role="status" id="busy">${esc(s.busy)}</div>` : "");
  if (!isMac()) app.innerHTML = `<div class="page">${kopf("spieler")}<main class="mid"><h1>Nur in der Mac-App</h1><p class="help">Bitte in der Mac-App „SQUIZZZzZ“ öffnen.</p></main></div>`;
  else if (!s.x) app.innerHTML = `<div class="page">${kopf("spieler")}<main class="mid"><h1>Spieler</h1>${oben}${s.liste ? `<p class="help">Es gibt noch keinen Abend. Lege ihn zuerst unter <a href="#abend" style="color:var(--w)">Abend vorbereiten</a> an.</p>` : ""}</main></div>`;
  else app.innerHTML = seite(oben);
  scrollTo(0, y);
  if (s.fokus) { const el = app.querySelector(s.fokus); s.fokus = null; el?.focus(); el?.select?.(); }
}
function seite(oben) {
  const d = sp();
  const wahl = s.liste.length > 1 ? `<select class="inp" style="width:auto" data-i="abend" aria-label="Abend">${s.liste.map((l) => `<option value="${esc(l.pfad)}" ${l.pfad === s.x.pfad ? "selected" : ""}>${esc(l.abend.name)}</option>`).join("")}</select>` : "";
  const rechts = `<span class="small muted" id="stand" role="status"></span>${wahl}<span class="code"><span>Spielcode</span><b>${esc(s.x.abend.code)}</b></span>`;
  return `<div class="page ab">${kopf("spieler", rechts, `<span class="small muted">${esc(s.x.abend.name)}</span>`)}${oben}
    ${ueberblick(d)}
    <section class="tgrid" aria-label="Teams">${d.teams.map((t) => karte(d, t)).join("")}<button type="button" class="add" data-a="teamneu">+ Team hinzufügen</button></section>
    <section class="box foyer" aria-label="Wappen">
      <div id="bildinfo">${bildinfo(d)}</div></section>
    <p class="help">Spieler ziehst Du mit der Maus in ein anderes Team. Wer heute nicht kommt, nimmst Du mit ✕ heraus; die Gewichtung rechnet mit der Zahl der Spieler, die im Team stehen. Am Abend wählen sich die Spieler mit ihrem Namen ein, die Zeile zeigt dann „eingewählt“. Wechselt jemand das Handy oder ist der Akku leer, gibst Du den Namen mit dem Pfeil frei. Kommt jemand unerwartet dazu, legst Du ihn hier an.</p></div>`;
}
/** Bilder zwischen den Runden: Event-Ordner wählen, Wappen je Team prüfen, Zahl der Staff- und SQUIZZZzZ-Bilder. */
function bildinfo(d) {
  const b = s.bilder; if (!b) return `<p class="small muted">Prüfe Handy-Bilder und Wappen …</p>`;
  const opt = (v, t) => `<option value="${esc(v)}" ${(d.foyer.ordner || "") === v ? "selected" : ""}>${esc(t)}</option>`;
  const wahl = `<label class="lab">Event-Ordner für die Teamwappen<select class="inp" data-i="eventordner">${opt("", b.auto ? `Automatisch: ${b.auto}` : "Automatisch: keiner passt zum Namen des Abends")}${b.ordnerListe.map((o) => opt(o, o)).join("")}</select></label>`;
  return `${wahl}${!b.ordner ? `<p class="warn">Kein Event-Ordner gefunden. Bitte oben wählen, sonst fehlen die Wappen.</p>` : `<p class="small muted">Wappen liegen in ${wappenPfad(b)}, Dateiname wie der Teamname.</p>`}`;
}
/** Ablageort kurz: 06 / ‹Abend› / 30 Show / 31 Teams / Wappen (der Abend-Ordner steht schon in der Auswahl darüber). */
function wappenPfad(b) {
  const teile = b.wdir.split("/"), i = teile.indexOf(b.ordner.split("/").pop());
  const rest = i >= 0 ? teile.slice(i + 1) : [teile.pop()];
  return `<span class="pfad">06 / <i>Abend</i> / ${rest.map(esc).join(" / ")}</span>`;
}
let bilderLauf = 0;
async function ladeBilder() {
  const n = ++bilderLauf, d = sp();
  const [ordnerListe, auto, std] = await Promise.all([H.eventOrdner(), H.ordnerFuer(s.x.abend.name, null), H.standardBilder()]);
  const ordner = d.foyer.ordner || auto, wappen = await H.wappen(ordner, d.teams);
  if (n !== bilderLauf) return;
  s.bilder = { ordnerListe, auto, ordner, wappen, std, wdir: ordner ? await H.wappenOrdner(ordner) : null };
  const el = app.querySelector("#bildinfo"); if (el) el.innerHTML = bildinfo(sp());
  // Wappen als Miniatur statt des Kürzels (Martin, 13.12.2026): einmal lesen, dann direkt in die Teamkarten setzen
  for (const [tid, pfad] of Object.entries(wappen)) {
    if (!pfad) continue;
    if (!wappenUrl.has(pfad)) { try { wappenUrl.set(pfad, URL.createObjectURL(await readBlob(pfad))); } catch { continue; } }
    if (n !== bilderLauf) return;
    const lo = app.querySelector(`.tkarte[data-team="${tid}"] .tlogo`); if (lo) { lo.innerHTML = `<img src="${wappenUrl.get(pfad)}" alt="">`; lo.classList.add("mitw"); }
  }
}
function ueberblick(d) {
  const fehlen = s.bilder && d.teams.some((t) => !s.bilder.wappen[t.id]);
  const da = d.players.filter((p) => !p.fehlt), todo = [...S.offen(d), ...(s.bilder ? d.teams.filter((t) => !s.bilder.wappen[t.id]).map((t) => `Wappen fehlt: ${t.name}${s.bilder.wdir ? ` (${s.bilder.wdir.split("/").slice(-3).join("/")}/${t.name}.png)` : ""}`) : [])];
  const zahlen = [[String(da.length), d.players.length !== da.length ? `Spieler da, ${d.players.length - da.length} fehlt heute` : "Spieler"], [String(d.teams.length), "Teams"]];
  return `<section class="ab4" id="ueberblick" aria-label="Überblick">${zahlen.map(([v, l]) => `<div class="box stat"><b>${v}</b><span>${esc(l)}</span></div>`).join("")}
      <div class="box s2"><h2>Noch zu erledigen</h2>${todo.length ? `<ul class="todo">${todo.map((t) => `<li><span class="warn">! </span>${esc(t)}</li>`).join("")}</ul>` : `<p class="okt">Alles bereit.</p>`}${fehlen ? `<button type="button" class="quiet o" data-a="wappenneu">Wappen neu prüfen</button>` : ""}</div></section>`;
}
/** Farbwahl als Klappkasten (Martin, 13.12.2026); Farben anderer Teams sind vergeben und nicht wählbar. */
const farbAuf = new Set();
function farbwahl(d, t) {
  const name = S.FARBEN.find(([c]) => c === t.farbe)?.[1] || "eigene Farbe";
  const knopf = ([c, n]) => { const bei = d.teams.find((x) => x.id !== t.id && x.farbe === c);
    return `<button type="button" class="sw" data-a="farbe" data-v="${t.id}" data-c="${c}" aria-label="Teamfarbe ${n}${bei ? `, vergeben an ${esc(bei.name)}` : ""}" title="${bei ? `${n}: schon bei ${esc(bei.name)}` : n}" aria-pressed="${t.farbe === c}" ${bei ? "disabled" : ""} style="background:${c}"></button>`; };
  return `<details class="farbwahl" data-team="${t.id}" ${farbAuf.has(t.id) ? "open" : ""}><summary><i class="swpunkt" style="background:${t.farbe}" aria-hidden="true"></i>Farbe: ${esc(name)}</summary><div class="swatches" role="group" aria-label="Teamfarbe">${S.FARBEN.map(knopf).join("")}</div></details>`;
}
const wappenUrl = new Map();   // Pfad → Object-URL der Wappendatei
/** Kürzel im Farbquadrat, oder das Wappen, wenn es schon gelesen ist. */
const teamLogo = (t) => { const pf = s.bilder?.wappen?.[t.id], u = pf && wappenUrl.get(pf); return u ? `<img src="${u}" alt="">` : kuerzel(t); };
const kuerzel = (t) => esc((t.name.replace(/^Team\s+/i, "") || "?").slice(0, 2).toUpperCase());
function karte(d, t) {
  const alle = d.players.filter((p) => p.team === t.id), da = alle.filter((p) => !p.fehlt), rand = t.farbe === "#000000" ? "#3A3D5C" : t.farbe;
  const schrift = S.DUNKLE_SCHRIFT.has(t.farbe) ? "#060945" : "#F4F5FF";
  const zahl = alle.length === da.length ? `${alle.length} Spieler, Wertung mit ${da.length}` : `${alle.length} Spieler, ${alle.length - da.length} fehlt heute, Wertung mit ${da.length}`;
  return `<div class="tkarte" data-team="${t.id}" style="border-top-color:${rand}">
    <div class="trow"><span class="tlogo ${s.bilder?.wappen?.[t.id] && wappenUrl.get(s.bilder.wappen[t.id]) ? "mitw" : ""}" style="background:${t.farbe};color:${schrift}" aria-hidden="true">${teamLogo(t)}</span><input class="inp tname" data-i="tname" data-v="${t.id}" value="${esc(t.name)}" aria-label="Teamname"></div>
    ${farbwahl(d, t)}
    <span class="small muted">${zahl}</span>
    <ul class="spl">${alle.map((p) => `<li class="spz ${p.fehlt ? "fehlt" : ""}" draggable="true" data-p="${p.id}"><span class="griff" aria-hidden="true">⠿</span><input class="inp" data-i="pname" data-v="${p.id}" value="${esc(p.name)}" placeholder="Name" aria-label="Name"><span class="spstat"><span class="ein" ${drin(p.id) ? "" : "hidden"} title="Hat sich mit dem Handy eingewählt">● eingewählt</span>${p.fehlt ? `<button type="button" class="chip2 nein" data-a="dabei" data-v="${p.id}" ${drin(p.id) ? "hidden" : ""} title="Alte Markierung „fehlt heute“ aufheben">fehlt heute · wieder dabei</button>` : `<span class="nein" ${drin(p.id) ? "hidden" : ""}>nicht eingewählt</span>`}</span><button type="button" class="zu" data-a="pweg" data-v="${p.id}" ${drin(p.id) ? "hidden" : ""} title="Spieler entfernen" aria-label="${esc(p.name || "Spieler")} entfernen">✕</button><button type="button" class="zu frei" data-a="pfrei" data-v="${p.id}" ${drin(p.id) ? "" : "hidden"} title="${esc(p.name || "Spieler")} freigeben" aria-label="${esc(p.name || "Spieler")} freigeben"><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/><path d="M10 17l-5-5 5-5"/><path d="M5 12h11"/></svg></button></li>`).join("")}</ul>
    <div class="tfuss"><button type="button" class="quiet o" data-a="pneu" data-v="${t.id}">+ Spieler hinzufügen</button><button type="button" class="quiet tweg" data-a="teamweg" data-v="${t.id}" aria-label="Team ${esc(t.name)} löschen"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/></svg>Team löschen</button></div></div>`;
}

// ---------- Bedienen ----------
const TUN = {
  teamneu: () => aendere((d) => { const id = S.neuesTeam(d); s.fokus = `[data-i=tname][data-v=${id}]`; }),
  teamweg: (v) => {
    const d0 = sp(), t = d0.teams.find((x) => x.id === v), n = d0.players.filter((p) => p.team === v).length;
    if (n && d0.teams.length < 2) { s.fehler = "Das letzte Team kann nicht entfernt werden, solange es Spieler hat."; return zeichne(); }
    if (!confirm(n ? `Team „${t.name}“ löschen?\n\nSeine ${n} Spieler werden gleichmäßig auf die anderen Teams verteilt. Danach kannst Du sie noch mit der Maus umsetzen.` : `Team „${t.name}“ löschen?`)) return;
    aendere((d) => { S.entferneTeam(d, v); });
    ladeBilder().then(() => { const u = app.querySelector("#ueberblick"); if (u) u.outerHTML = ueberblick(sp()); });
  },
  wappenneu: () => { s.bilder = null; const el = app.querySelector("#bildinfo"); if (el) el.innerHTML = bildinfo(sp()); ladeBilder().then(() => { const u = app.querySelector("#ueberblick"); if (u) u.outerHTML = ueberblick(sp()); }); },
  farbe: (v, b) => { if (sp().teams.some((x) => x.id !== v && x.farbe === b.dataset.c)) return; farbAuf.delete(v); aendere((d) => S.setzeTeam(d, v, { farbe: b.dataset.c })); },
  pneu: (v) => aendere((d) => { const id = S.neuerSpieler(d, v); s.fokus = `[data-i=pname][data-v=${id}]`; }),
  // Ältere Abende: „fehlt heute“ gibt es nicht mehr, die alte Markierung lässt sich hier aufheben
  dabei: (v) => aendere((d) => S.setzeSpieler(d, v, { fehlt: false })),
  // Freigeben (Martin, 13.12.2026): der Name wird wieder frei, z. B. bei Handywechsel oder leerem Akku; Punkte bleiben
  pfrei: (v) => { const p = sp().players.find((x) => x.id === v); if (!live.code || !confirm(`${p?.name || "Spieler"} freigeben?\n\nDer Name lässt sich dann neu wählen, z. B. auf einem anderen Handy. Punkte bleiben erhalten.`)) return;
    set(ref(db, `live/${live.code}/claims/${v}`), null).catch((e) => { s.fehler = "Freigeben ging nicht: " + (e.code || e.message || e); zeichne(); }); },
  pweg: (v) => { const p = sp().players.find((x) => x.id === v); if (!p.name || confirm(`${p.name} wirklich entfernen?`)) aendere((d) => S.entferneSpieler(d, v)); },
};
function klick(ev) { const b = ev.target.closest("button[data-a]"); if (!b || b.disabled || !app.contains(b)) return; TUN[b.dataset.a]?.(b.dataset.v, b); }
function tippe(ev) {
  const el = ev.target, i = el.dataset?.i; if (!i || !s.x) return;
  if (i === "tname") aendere((d) => S.setzeTeam(d, el.dataset.v, { name: el.value }), false);
  if (i === "pname") aendere((d) => S.setzeSpieler(d, el.dataset.v, { name: el.value }), false);
}
function fertig(ev) {
  const i = ev.target.dataset?.i;
  if (i === "abend") return tue("Öffne …", async () => { await sichern(); s.x = s.liste.find((l) => l.pfad === ev.target.value); A.merke(s.x.pfad); s.bilder = null; ladeBilder(); });
  if (i === "eventordner") { aendere((d) => { d.foyer.ordner = ev.target.value || ""; }, false); s.bilder = null; zeichne(); ladeBilder().then(() => { const u = app.querySelector("#ueberblick"); if (u) u.outerHTML = ueberblick(sp()); }); return; }
  // Nicht alles neu zeichnen: sonst geht der Klick verloren, der das Feld gerade verlassen hat
  if (i === "tname") ladeBilder().then(() => { const u = app.querySelector("#ueberblick"); if (u) u.outerHTML = ueberblick(sp()); });
  if (i === "tname" || i === "pname") { const d = sp(), u = app.querySelector("#ueberblick"); if (u) u.outerHTML = ueberblick(d); for (const t of d.teams) { const l = app.querySelector(`[data-team="${t.id}"] .tlogo`); if (l) l.innerHTML = kuerzel(t); } }
}
let gezogen = null;
const HOERT = [["click", klick], ["input", tippe], ["change", fertig],
  ["dragstart", (e) => { const li = e.target.closest?.(".spz"); if (!li) return; gezogen = li.dataset.p; li.classList.add("gezogen"); try { e.dataTransfer.setData("text/plain", gezogen); e.dataTransfer.effectAllowed = "move"; } catch { /* alt */ } }],
  ["dragend", () => { gezogen = null; app.querySelectorAll(".gezogen,.ziel").forEach((x) => x.classList.remove("gezogen", "ziel")); }],
  ["dragover", (e) => { const k = e.target.closest?.(".tkarte"); if (!k || !gezogen) return; e.preventDefault(); app.querySelectorAll(".ziel").forEach((x) => x !== k && x.classList.remove("ziel")); k.classList.add("ziel"); }],
  ["drop", (e) => { const k = e.target.closest?.(".tkarte"); if (!k || !gezogen) return; e.preventDefault(); const id = gezogen; gezogen = null; aendere((d) => S.setzeSpieler(d, id, { team: k.dataset.team })); }]];

export function start(el) {
  app = el; for (const [n, f] of HOERT) app.addEventListener(n, f);
  const klapp = (e) => { const d = e.target; if (d.matches?.("details.farbwahl")) d.open ? farbAuf.add(d.dataset.team) : farbAuf.delete(d.dataset.team); };
  app.addEventListener("toggle", klapp, true);
  const weg = (ev) => { if (schmutzig) { sichern(); ev.preventDefault(); } }; addEventListener("beforeunload", weg);
  // Zurück aus dem Finder: Wappen neu prüfen, damit gerade abgelegte Bilder sofort zählen
  const wieder = () => { if (s.x && s.bilder) TUN.wappenneu(); }; addEventListener("focus", wieder);
  const authWeg = onAuthStateChanged(auth, () => hoereLive());
  zeichne(); if (isMac()) tue("Lade …", lade).then(() => { hoereLive(); markiere(); }).then(() => s.x && ladeBilder().then(() => { const u = app.querySelector("#ueberblick"); if (u) u.outerHTML = ueberblick(sp()); }));
  return () => { el.removeEventListener("toggle", klapp, true); authWeg(); for (const f of live.ab) f(); Object.assign(live, { code: "", ab: [] }); sichern(); removeEventListener("beforeunload", weg); removeEventListener("focus", wieder); for (const [n, f] of HOERT) el.removeEventListener(n, f); app = document.createElement("div"); };
}
