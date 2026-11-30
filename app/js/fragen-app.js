// Fragenmanager, Oberfläche (F3): vorhandenes Deck prüfen und freigeben. Logik steht in fragen-werk.js.
import { isMac, mac, readText, mediaUrl } from "./mac.js?v=202611302214";
import { parseGames, deckLabel, taschen } from "./games.js?v=202611302214";
import { kopf } from "./kopf.js?v=202611302214";
import { findeRunden } from "./fragen-ablage.js?v=202611302214";
import { leseRunde, ART_NAME, norm } from "./fragen.js?v=202611302214";
import { setzeOrdner } from "./ordner.js?v=202611302214";
import { waehleDatei } from "./dateiwahl.js?v=202611302214";
import * as W from "./fragen-werk.js?v=202611302214";

let app;
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const tag = (iso) => (iso ? new Date(iso).toLocaleDateString("de-DE") : "");
const SCHRITTE = [["pick", "Deck wählen"], ["material", "Vollständigkeit"], ["arthur", "Arthur prüft vor"], ["check", "Fragen prüfen"], ["release", "Freigeben"]];

const s = { ansicht: "home", schritt: "pick", fehler: "", hinweis: "", busy: "", bloecke: null, wahl: null, suche: "", neu: null, werk: null, nr: null, rolle: null, gesehen: false, edit: null, such: null };
let ende = false;   // verhindert Doppelklicks, solange etwas läuft

/** Etwas Längeres ausführen: Anzeige, Fehler abfangen, danach neu zeichnen. */
async function tue(text, work) {
  if (ende) return; ende = true; s.busy = text; s.fehler = ""; s.hinweis = ""; zeichne();
  try { await work(); } catch (e) {
    s.fehler = e.message || String(e);
    if (e.code === "konflikt" && s.werk) { try { s.werk = await W.oeffne(s.werk.pfad); s.edit = null; s.rolle = null; s.fehler = "Die Datei wurde inzwischen an anderer Stelle geändert. Ich habe den aktuellen Stand geladen, bitte noch einmal."; } catch {} }
  }
  ende = false; s.busy = ""; zeichne();
}

// ---------- Laden ----------
async function ladeStart() {
  const info = await mac("info");
  if (!info.media) throw new Error("Diese Mac-App ist zu alt für den Fragenmanager. Bitte die neueste Version installieren.");
  setzeOrdner(info);
  if (!info.rootFound) throw new Error("Der Ordner SQUIZZZzZ auf dem Schreibtisch wurde nicht gefunden.");
  s.taschen = taschen(parseGames((await mac("sqNotes").catch(() => ({ notes: [] }))).notes).games);
  const { liste, fehler } = await W.alleBloecke();
  s.bloecke = liste; if (fehler.length) s.fehler = "Nicht lesbar: " + fehler.map((f) => `${f.pfad} (${f.grund})`).join(", ");
}
async function ladeAuswahl() {
  const [{ dateien, fehler }, notes] = [await findeRunden((n) => { const el = document.getElementById("busy"); if (el) el.textContent = `Suche Rundendateien … ${n}`; }), await mac("sqNotes").catch(() => ({ notes: [] }))];
  const spiele = parseGames(notes.notes).games, nfc = (x) => x.normalize("NFC");
  s.auswahl = dateien.map((path) => {
    const name = path.split("/").pop(), ordner = path.split("/")[1];
    const g = spiele.find((x) => x.ordner && nfc(path).startsWith(nfc(x.ordner) + "/")), d = g?.decks.find((x) => x.datei && nfc(x.datei) === nfc(name));
    const spiel = g?.name || ordner, deck = d ? deckLabel(g, d) || (g.decks.length > 1 ? `Deck ${d.nr}` : "Deck 1") : name.replace(/\.\w+$/, "");
    return { path, spiel, deck, g, d, titel: `${spiel}, ${deck}` };
  });
  // Gleicher Spiel- und Deckname: Dateiname als Deckname, damit nichts verwechselt wird.
  const zahl = new Map(); for (const a of s.auswahl) zahl.set(norm(a.titel), (zahl.get(norm(a.titel)) || 0) + 1);
  for (const a of s.auswahl) if (zahl.get(norm(a.titel)) > 1) { a.deck = a.path.split("/").pop().replace(/\.(\w+)$/, " $1"); a.titel = `${a.spiel}, ${a.deck}`; }
  for (const a of s.auswahl) a.schon = s.bloecke.find((b) => b.block.quelle && nfc(b.block.quelle.datei) === nfc(a.path));
  s.auswahl.sort((a, b) => a.titel.localeCompare(b.titel, "de", { numeric: true }));
  if (fehler.length) s.fehler = `${fehler.length} Ordner ließen sich nicht lesen.`;
}
async function ladeNeu(a) {
  const runde = await leseRunde(await readText(a.path), a.path), v = await W.dateiVorschlag(runde, a.g?.medien), da = await W.vorhandene(), fest = await W.stand(a.spiel);
  s.neu = { a, runde, fest, ...v, name: a.deck, gemeinsam: new Map(), doppelt: runde.fragen.map((e, i) => ({ i, hit: da.get(W.vergleich(e)) })).filter((x) => x.hit) };
}
async function oeffneWerk(pfad, schritt) {
  s.werk = await W.oeffne(pfad);
  const weg = await W.pruefeDateien(s.werk);
  if (weg.length) s.hinweis = "Diese Dateien musst Du neu bestätigen:\n" + weg.join("\n");
  const erste = s.werk.block.fragen.find((nr) => !W.frei(s.werk.fragen.get(nr).f, s.werk)) || s.werk.block.fragen[0];
  Object.assign(s, { ansicht: "werk", schritt: schritt || (s.werk.block.freigabe ? "release" : "check"), nr: erste, rolle: null, edit: null, neu: null });
}
const frage = () => s.werk.fragen.get(s.nr).f;

// ---------- Zeichnen ----------
function zeichne() {
  if (!isMac()) { app.innerHTML = rahmen(`<main class="mid"><h1>Nur in der Mac-App</h1><p class="help">Der Fragenmanager arbeitet mit den Dateien auf Deinem Mac. Bitte in der Mac-App „SQUIZZZzZ“ öffnen.</p></main>`); return; }
  const scroll = scrollY;
  const oben = (s.fehler ? `<div class="err" role="alert">${esc(s.fehler)}</div>` : "") + (s.hinweis ? `<div class="note" style="white-space:pre-line">${esc(s.hinweis)}</div>` : "") + (s.busy ? `<div class="note" id="busy" role="status">${esc(s.busy)}</div>` : "");
  app.innerHTML = rahmen(s.ansicht === "home" ? home(oben) : werk(oben));
  scrollTo(0, scroll);
  const media = app.querySelector("[data-media]");
  if (media) {
    const ok = () => { if (s.gesehen) return; s.gesehen = true; const b = app.querySelector("[data-a=passt]"); if (b) b.disabled = false; };
    media.addEventListener(media.tagName === "IMG" ? "load" : "playing", ok);
    media.addEventListener("error", () => { const n = app.querySelector("#mfehler"); if (n) n.textContent = "Diese Datei lässt sich hier nicht abspielen oder nicht finden."; });
    if (media.tagName === "IMG" && media.complete && media.naturalWidth) ok();
  }
}
const rahmen = (inhalt) => `<div class="page">${kopf("fragen", s.ansicht !== "home" ? `<button type="button" class="quiet c" data-a="home">Zur Übersicht</button>` : "")}${inhalt}</div>`;

function home(oben) {
  const b = s.bloecke || [], offen = b.filter((x) => !x.block.freigabe), fertig = b.filter((x) => x.block.freigabe);
  const zeile = (x, text) => `<button type="button" class="line g3" data-a="oeffne" data-v="${esc(x.pfad)}"><b>${esc(x.spiel)}, ${esc(x.block.name)}</b><span class="muted">${x.block.fragen.length} Fragen</span><span class="${x.block.freigabe ? "muted" : "warn"}">${text}</span></button>`;
  return `<main class="mid" style="max-width:none"><h1>Was möchtest Du tun?</h1>${oben}
    <div class="cases">
      <button type="button" class="case" data-a="pruefen" ${s.bloecke ? "" : "disabled"}><b>Vorhandenes Deck prüfen</b><span>Frage für Frage durchgehen, Dateien abgleichen, freigeben.</span></button>
      <button type="button" class="case" disabled><b>Deck neu zusammen­stellen</b><span>Folgt in einem späteren Schritt.</span></button>
      <button type="button" class="case" disabled><b>Neues Deck entwickeln</b><span>Folgt in einem späteren Schritt.</span></button>
    </div>
    ${offen.length ? `<section><h2>Weitermachen</h2>${offen.map((x) => zeile(x, "noch nicht freigegeben")).join("")}</section>` : ""}
    ${fertig.length ? `<section><h2>Freigegeben</h2>${fertig.map((x) => zeile(x, "seit " + tag(x.block.freigabe.am))).join("")}</section>` : ""}</main>`;
}

function werk(oben) {
  const i = SCHRITTE.findIndex(([k]) => k === s.schritt), wer = s.werk ? [s.werk.spielInfo.name, s.werk.block.name] : s.neu ? [s.neu.a.spiel, s.neu.name] : null;
  const T = { pick: ["Welches Deck willst Du prüfen?", "Alte Decks werden beim Öffnen eingelesen. Die Originale bleiben unverändert."], material: ["Ist alles da?", "Die App hat alle Dateien gesucht. Fehlendes kannst Du auch später ergänzen."], arthur: ["Arthur prüft vor", "Dieser Schritt folgt später. Bis dahin prüfst Du allein."], check: [s.werk && s.werk.block.fragen.every((nr) => W.frei(s.werk.fragen.get(nr).f, s.werk)) ? "Alle Fragen sind freigegeben" : "Stimmt diese Frage?", "Inhalt, Lösung und Medien. Geändertes wird neu geprüft."], release: [s.werk?.block.freigabe ? "Freigegeben" : "Deck freigeben", ""] }[s.schritt];
  const schritte = `<nav class="steps" aria-label="Schritte">${SCHRITTE.map(([, n], k) => `<span class="${k === i ? "cur" : k < i ? "past" : ""}" ${k === i ? 'aria-current="step"' : ""}>${n}</span>`).join("")}</nav>`;
  const inhalt = { pick: pick, material: material, arthur: () => `<section class="card"><span class="help">Arthurs Vorprüfung ist noch nicht gebaut. Du kannst direkt weitergehen.</span></section>`, check: check, release: release }[s.schritt]();
  return `${schritte}<main class="mid"><div><h1>${T[0]}</h1>${wer ? `<dl class="wer"><dt>SQUIZZZzZ</dt><dd>${esc(wer[0])}</dd><dt>Deck</dt><dd>${esc(wer[1])}</dd></dl>` : ""}<span class="help">${T[1]}</span></div>${oben}${inhalt}</main>${fuss()}`;
}
function fuss() {
  const w = s.werk, nFrei = w ? w.block.fragen.filter((nr) => W.frei(w.fragen.get(nr).f, w)).length : 0;
  let hint = "", label = "Weiter", off = !!s.busy;
  if (s.schritt === "pick") { off ||= !s.wahl; hint = s.wahl ? "" : "Bitte ein Deck wählen"; label = "Weiter: Vollständigkeit"; }
  if (s.schritt === "material") { off ||= !!s.neu && s.neu.doppelt.some((d) => d.wahl === undefined); hint = off && s.neu ? "Bitte die doppelten Fragen entscheiden" : ""; label = s.neu ? "Deck übernehmen" : "Weiter: Arthur"; }
  if (s.schritt === "arthur") label = "Weiter: Fragen prüfen";
  if (s.schritt === "check") { hint = `${nFrei} von ${w.block.fragen.length} freigegeben`; label = "Weiter: Freigeben"; }
  if (s.schritt === "release") { const o = W.offenBlock(w); off ||= !!o.length || !!w.block.freigabe; hint = w.block.freigabe ? "Freigegeben am " + tag(w.block.freigabe.am) : o.join(", "); label = "Deck freigeben"; }
  return `<footer class="foot"><div><button type="button" class="quiet f" data-a="zurueck" ${s.busy ? "disabled" : ""}>${s.schritt === "pick" ? "Abbrechen" : "Zurück"}</button><span class="h">${esc(hint)}</span><button type="button" class="${s.schritt === "check" && nFrei < w.block.fragen.length ? "quiet f" : "prim big"}" data-a="weiter" ${off ? "disabled" : ""}>${label}</button></div></footer>`;
}

function pick() {
  if (!s.auswahl) return "";
  const q = norm(s.suche), l = s.auswahl.filter((a) => !q || norm(a.titel).includes(q));
  return `<input class="inp" style="max-width:360px" id="suche" value="${esc(s.suche)}" placeholder="SQUIZZZzZ oder Deck suchen" aria-label="SQUIZZZzZ oder Deck suchen">
    <div class="gruppen" id="pickliste">${pickListe(l)}</div>`;
}
/** Decks nach SQUIZZZzZ gruppiert. */
function pickListe(l) {
  const g = new Map(); for (const a of l) (g.get(a.spiel) || g.set(a.spiel, []).get(a.spiel)).push(a);
  return [...g].map(([name, decks]) => `<section><h2>${esc(name)}</h2><div class="two">${decks.map((a) => `<button type="button" class="pickb" data-a="wahl" data-v="${esc(a.path)}" data-titel="${esc(a.titel)}" aria-pressed="${s.wahl === a.path}"><b>${esc(a.deck)}</b><span>${a.schon ? (a.schon.block.freigabe ? "freigegeben" : "in Arbeit") : [a.d?.fragen ? a.d.fragen + " Fragen" : "", "noch alt"].filter(Boolean).join(", ")}</span></button>`).join("")}</div></section>`).join("") || `<span class="muted">Nichts gefunden.</span>`;
}

/** Tasche mit Designer, Name, Farbe/Form und Preis. */
function tascheText(nr) {
  if (!nr) return "nicht eingetragen";
  const t = s.taschen?.get(parseInt(nr, 10));
  return t ? [t.designer, t.name, t.farbe, t.preis].filter(Boolean).join(" · ") : `Nr. ${nr}, Angaben fehlen in den Steckbriefen`;
}
const zeileM = (ok, label, text, knoepfe = "", lang = false) => `<div class="line g4"><span class="mark ${ok ? "ok" : ""}">${ok ? "✓" : "!"}</span><b>${label}</b><span class="muted ${lang ? "" : "cut"}" title="${esc(text)}">${esc(text)}</span><span class="btns">${knoepfe}</span></div>`;
function material() {
  if (!s.neu) return filmZeilen() + rundenZeilen() + modRunde();
  const n = s.neu, g = n.a.g, fehlt = (r) => n.bedarf.map((b, i) => (b.includes(r) && r !== "bild" && !n.vorschlag[i][r] ? i + 1 : 0)).filter(Boolean);
  // Titelbild, Erklärfilm und Tasche gehören zum SQUIZZZzZ und gelten für alle seine Decks.
  const gemeinsam = (k) => { const da = n.fest?.[k], pfad = n.fest?.vorschlag?.[k] || g?.[k]; return zeileM(!!(da || pfad), W.RUNDE[k], da ? "schon bestätigt, gilt für alle Decks" : pfad ? pfad.split("/").pop() : "nicht gefunden"); };
  const tasche = n.fest ? n.fest.tasche : g?.tasche;
  const brauchtRolle = (r) => n.bedarf.every((b) => b.includes(r));
  const rollen = `<button type="button" class="chip" data-a="deckclip" aria-pressed="${!!n.deckClips}">Clip je Deck</button>` + ["clip", "aufloesung", "ton"].map((r) => `<button type="button" class="chip" data-a="bedarf" data-v="${r}" aria-pressed="${brauchtRolle(r)}">${W.ROLLEN[r]} je Frage</button>`).join("");
  const zeilen = ["clip", "aufloesung", "ton"].filter((r) => n.bedarf.some((b) => b.includes(r))).map((r) => { const f = fehlt(r), z = n.bedarf.filter((b) => b.includes(r)).length; return zeileM(!f.length, W.ROLLEN[r], f.length ? `${z - f.length} von ${z} gefunden, offen: Frage ${f.join(", ")}` : `${z} gefunden`); }).join("");
  const bilder = n.runde.fragen.filter((e) => e.bild).length, schlecht = n.runde.fragen.map((e, i) => (e.maengel.length ? `Frage ${i + 1}: ${e.maengel.join(", ")}` : "")).filter(Boolean);
  return `<label class="lab" style="max-width:480px">Name des Decks<input class="inp" id="blockname" value="${esc(n.name)}"></label>
    <div>${zeileM(true, "Fragen", `${n.runde.fragen.length} eingelesen${n.runde.repariert ? ", beim Einlesen repariert" : ""}`)}${n.deckClips ? zeileM(!!n.deckClips.length, "Clip je Deck", n.deckClips.length ? n.deckClips.map((p) => p.split("/").pop()).join(", ") : "nicht gefunden, nach dem Übernehmen zuordnen") : ""}${bilder ? zeileM(true, "Bilder", `${bilder} in der alten Datei`) : ""}${zeilen}
    ${gemeinsam("erklaerfilm")}${gemeinsam("titelbild")}${zeileM(!!tasche, "Tasche", tascheText(tasche), "", true)}</div>
    <div class="lab">Was wird gebraucht?<div class="chips">${rollen}</div></div>
    ${schlecht.length ? `<div class="warn" style="white-space:pre-line">${esc(schlecht.join("\n"))}</div>` : ""}
    ${n.unklar.length ? `<details><summary>${n.unklar.length} Dateien nicht eindeutig zugeordnet</summary><div class="muted small">${n.unklar.map(esc).join("<br>")}</div></details>` : ""}
    ${n.doppelt.length ? `<section><h2>Diese Fragen gibt es schon</h2>${n.doppelt.map((d, k) => `<div class="line" style="grid-template-columns:minmax(0,1fr) auto"><span><b>Frage ${d.i + 1}</b> <span class="muted">gibt es als ${d.hit.nummer} in ${esc(d.hit.spiel)}</span></span><span class="chips"><button type="button" class="chip" data-a="gemeinsam" data-v="${k}" aria-pressed="${d.wahl === true}">Gemeinsam nutzen</button><button type="button" class="chip" data-a="eigene" data-v="${k}" aria-pressed="${d.wahl === false}">Eigene Frage</button></span></div>`).join("")}</section>` : ""}
    <span class="help">Beim Übernehmen bekommt jede Frage ihre Nummer und das Deck seinen Platz im Ordner seines SQUIZZZzZes. Filme werden erst kopiert, wenn Du sie bestätigst.</span>`;
}
function filmZeilen() {
  const w = s.werk, l = w.block.filme || [];
  return `<div>${l.map((m) => { const d = W.filmDatei(w, m); return zeileM(d?.bestaetigt, `Clip ${m}`, d ? d.name + (d.bestaetigt ? "" : ", noch nicht bestätigt") : "fehlt", `${d ? `<button type="button" class="quiet rim" data-a="zeige" data-v="${m}">Ansehen</button>` : ""}<button type="button" class="quiet rim" data-a="suche" data-v="${m}">${d ? "Andere Datei" : "Zuordnen"}</button><button type="button" class="quiet rim" data-a="clipweg" data-v="${m}">Herausnehmen</button>`) + (s.rolle === m && d ? `<div style="padding:14px 0">${player(d, m)}</div>` : ""); }).join("")}<button type="button" class="quiet o" data-a="suche" data-v="neu">+ Clip je Deck</button></div>`;
}
function rundenZeilen() {
  const w = s.werk;
  const z = ["erklaerfilm", "titelbild"].map((k) => { const d = W.rundenDatei(w, k), da = d?.bestaetigt;
    return zeileM(da, W.RUNDE[k], d ? d.name + (da ? "" : ", noch nicht bestätigt") : "fehlt", `${d ? `<button type="button" class="quiet rim" data-a="zeige" data-v="${k}">Ansehen</button>` : ""}<button type="button" class="quiet rim" data-a="suche" data-v="${k}">${d ? "Andere Datei" : "Zuordnen"}</button>`) + (s.rolle === k ? `<div style="padding:14px 0">${player(d, k)}</div>` : ""); }).join("");
  return `<div>${z}${zeileM(!!w.spielInfo.tasche, "Tasche", tascheText(w.spielInfo.tasche), `<span class="small muted" style="align-self:center">Nr.</span><input class="inp" id="tasche" style="width:90px" aria-label="Nummer der Tasche" value="${esc(w.spielInfo.tasche || "")}"><button type="button" class="quiet rim" data-a="tasche">Speichern</button>`, true)}</div>`;
}
const modRunde = () => `<details><summary>Moderation der Runde</summary><div>${[["anmoderation", "Anmoderation"], ["regeln", "Regeln in Kürze"], ["abmoderation", "Abmoderation"]].map(([k, l]) => `<label class="lab">${l}<textarea class="inp" rows="2" data-mod="${k}">${esc(s.werk.block.moderation?.[k])}</textarea></label>`).join("")}<span><button type="button" class="quiet rim" data-a="modrunde">Moderation speichern</button></span></div></details>`;

const istM = (r) => /^M\d+$/.test(r || "");
function player(d, rolle) {
  const fest = d.bestaetigt, bild = /\.(jpe?g|png|gif|webp|heic)$/i.test(d.path || "x.png"), ton = W.ROLLE_ART.ton.test(d.path || ""), src = d.path ? mediaUrl(d.path) : s.bild || "";
  const el = bild ? `<img data-media src="${esc(src)}" alt="">` : ton ? `<audio data-media controls src="${esc(src)}"></audio>` : `<video data-media controls playsinline src="${esc(src)}"></video>`;
  return `<div class="player">${el}<span id="mfehler" class="warn"></span><div class="row"><button type="button" class="prim" data-a="passt" ${fest || !s.gesehen ? "disabled" : ""}>${fest ? "Verbunden" : rolle in W.RUNDE ? "Gehört zum SQUIZZZzZ" : istM(rolle) ? "Gehört zu diesen Fragen" : "Gehört zur Frage"}</button><button type="button" class="quiet f" data-a="suche" data-v="${rolle}">Andere Datei</button></div><span class="small muted">${fest ? "" : bild ? "" : "Zum Bestätigen einmal starten. "}${fest ? "Liegt im Ordner des SQUIZZZzZes als " + esc(d.name) : "Wird in den Ordner des SQUIZZZzZes kopiert, das Original bleibt liegen."}</span>${istM(rolle) ? `<span class="small" style="font-weight:800">Gilt für ${[...s.werk.fragen.values()].filter((e) => e.f.film === rolle).length} Fragen in diesem Deck. Nur einmal ansehen.</span>` : ""}</div>`;
}

function check() {
  const w = s.werk, nrs = w.block.fragen, f = frage(), o = W.offen(f, w), frei = W.frei(f, w), i = nrs.indexOf(s.nr);
  const dots = nrs.map((nr, k) => `<button type="button" class="dot ${W.frei(w.fragen.get(nr).f, w) ? "ok" : ""}" data-a="frage" data-v="${nr}" aria-current="${nr === s.nr}" title="${nr}">${k + 1}</button>`).join("");
  const kopf = `<div class="qh"><b>Frage ${i + 1} von ${nrs.length}</b><span class="muted">${ART_NAME[f.art] || f.art}</span><span class="sp"></span><span class="muted">${f.nummer}${f.verknuepft ? ", verknüpft mit " + f.verknuepft : ""}</span></div>`;
  if (s.edit) return `<div class="dots">${dots}</div><section class="card">${kopf}${formular(f)}</section><div class="row"><button type="button" class="prim big" data-a="sichern">Speichern</button><button type="button" class="quiet c" data-a="verwerfen">Verwerfen</button></div>`;
  const opts = f.antworten.length ? `<div class="two">${f.antworten.map((a, k) => `<span class="opt ${f.art === "multiplechoice" && f.richtig === k ? "r" : ""}"><strong>${f.art === "reihenfolge" ? k + 1 : String.fromCharCode(65 + k)}</strong>${esc(a)}</span>`).join("")}</div>` : "";
  const sol = f.art === "multiplechoice" || f.art === "reihenfolge" ? (f.zusatz ? `<span class="muted">${esc(f.zusatz)}</span>` : "") : `<span class="sol">Lösung: <strong>${esc([f.loesung, f.einheit].filter(Boolean).join(" ") || "fehlt")}</strong>${f.art === "buchstabe" && f.richtig ? ` (${esc(f.richtig)})` : ""}</span>${f.zusatz ? `<span class="muted">${esc(f.zusatz)}</span>` : ""}`;
  const rollen = [...(f.film ? [f.film] : []), ...W.rollen(f)], dat = (r) => (istM(r) ? W.filmDatei(w, r) : W.datei(w, s.nr, r));
  const media = rollen.length ? `<div class="media"><div class="mlist">${rollen.map((r) => { const d = dat(r); return `<button type="button" class="mbtn" data-a="${d ? "zeige" : "suche"}" data-v="${r}" aria-pressed="${s.rolle === r}"><span style="min-width:0"><b>${istM(r) ? "Clip " + r : W.ROLLEN[r]}</b><span class="small muted cut" style="display:block">${esc(d?.name || "noch keine Datei")}</span></span><span class="s ${d?.bestaetigt ? "ok" : ""}">${d ? (d.bestaetigt ? "verbunden" : r === "ton" || /\.(mp3|wav|aiff?|m4a|aac)$/i.test(d.name) ? "noch anhören" : "noch ansehen") : "zuordnen"}</span></button>`; }).join("")}</div>${s.rolle && rollen.includes(s.rolle) && dat(s.rolle) ? player(dat(s.rolle), s.rolle) : ""}</div>` : "";
  return `<div class="dots">${dots}</div><section class="card">${kopf}<span class="qt">${esc(f.text) || "(ohne Text)"}</span>${opts}${sol}${media}${frei ? `<span class="muted">Freigegeben am ${tag(f.pruefung.freigabe.am)}</span>` : o.length ? `<span class="warn">${esc(o.join(", "))}</span>` : ""}</section>
    <div class="row"><button type="button" class="prim big" data-a="ok" ${frei || o.length ? "disabled" : ""}>${frei ? "Freigegeben" : "Passt"}</button><button type="button" class="quiet c" data-a="edit">Ändern</button><button type="button" class="quiet c" data-a="spaeter">${frei ? "Nächste" : "Später"}</button><button type="button" class="quiet c" data-a="raus" ${nrs.length < 2 ? "disabled" : ""}>Herausnehmen</button></div>`;
}
function formular(f) {
  const e = s.edit, mc = e.art === "multiplechoice", mitOpt = mc || e.art === "reihenfolge";
  const inp = (k, l, rows) => `<label class="lab">${l}${rows ? `<textarea class="inp" rows="${rows}" data-e="${k}">${esc(e[k])}</textarea>` : `<input class="inp" data-e="${k}" value="${esc(e[k])}">`}</label>`;
  return `${e.geteilt > 1 ? `<div class="note"><b>Diese Frage steckt in ${e.geteilt} Decks.</b><div class="chips" style="margin-top:10px"><button type="button" class="chip" data-a="wo" data-v="ueberall" aria-pressed="${e.wo === "ueberall"}">Überall ändern</button><button type="button" class="chip" data-a="wo" data-v="hier" aria-pressed="${e.wo === "hier"}">Nur hier</button></div><span class="small muted">${e.wo === "hier" ? "Die Frage bekommt hier eine eigene Nummer und bleibt mit dem Original verknüpft." : "Alle betroffenen Decks müssen danach neu freigegeben werden."}</span></div>` : ""}
    <div class="chips">${Object.entries(ART_NAME).map(([k, l]) => `<button type="button" class="chip" data-a="art" data-v="${k}" aria-pressed="${e.art === k}">${l}</button>`).join("")}</div>
    ${inp("text", "Frage", 3)}
    ${mitOpt ? `<div class="lab">${mc ? "Antworten, richtige antippen" : "Antworten in der richtigen Reihenfolge"}${e.antworten.map((a, k) => `<span class="row" style="flex-wrap:nowrap"><button type="button" class="chip" data-a="richtig" data-v="${k}" aria-pressed="${mc && e.richtig === k}" ${mc ? "" : "disabled"}>${mc ? String.fromCharCode(65 + k) : k + 1}</button><input class="inp" data-ant="${k}" value="${esc(a)}" aria-label="Antwort ${k + 1}"><button type="button" class="quiet" data-a="antweg" data-v="${k}" aria-label="Antwort ${k + 1} entfernen">✕</button></span>`).join("")}<span><button type="button" class="quiet o" data-a="antneu" ${e.antworten.length >= 6 ? "disabled" : ""}>+ Antwort</button></span></div>` : inp("loesung", "Lösung")}
    ${e.art === "buchstabe" ? inp("buchstabe", "Anfangsbuchstabe") : ""}${e.art === "zahl" || e.art === "nearest" ? inp("einheit", "Einheit") : ""}${inp("zusatz", "Zusatz zur Lösung")}
    <details><summary>Medien</summary><div class="chips" style="flex-direction:row">${Object.entries(W.ROLLEN).map(([r, l]) => `<button type="button" class="chip" data-a="braucht" data-v="${r}" aria-pressed="${e.braucht.includes(r)}">${l}</button>`).join("")}</div>${s.werk.filme.size ? `<div class="chips" style="flex-direction:row">${[["", "kein Clip des Decks"], ...[...s.werk.filme.keys()].map((m) => [m, "Clip " + m])].map(([m, l]) => `<button type="button" class="chip" data-a="filmfuer" data-v="${m}" aria-pressed="${(e.film || "") === m}">${l}</button>`).join("")}</div>` : ""}</details>
    <details><summary>Moderation</summary><div>${inp("vorlesen", "Vorlesetext", 2)}${inp("stichworte", "Stichworte für misterQ", 2)}${inp("aussprache", "Aussprache", 2)}${inp("wissen", "Wissenswertes", 2)}</div></details>
    <details><summary>Weiteres</summary><div>${inp("schlagwoerter", "Schlagwörter, mit Komma getrennt")}</div></details>`;
}
function release() {
  const w = s.werk, n = w.block.fragen.length, z = w.block.fragen.filter((nr) => W.frei(w.fragen.get(nr).f, w)).length;
  return `<div>${zeileM(z === n, "Fragen", `${z} von ${n} freigegeben`, `<button type="button" class="quiet rim" data-a="zufragen">Ansehen</button>`)}</div>${filmZeilen()}${rundenZeilen()}<span class="help">${w.block.freigabe ? "Das Deck ist geprüft." : "Mit der Freigabe gilt das Deck als geprüft. Sind alle Decks des SQUIZZZzZes freigegeben, wird sein Ordner grün. Der alte Ordner bleibt, wo er ist."}</span>${modRunde()}`;
}

// ---------- Bedienung ----------
const A = {
  home: () => tue("Lade …", async () => { Object.assign(s, { ansicht: "home", werk: null, neu: null, edit: null, rolle: null, wahl: null }); await ladeStart(); }),
  pruefen: () => tue("Suche Rundendateien …", async () => { Object.assign(s, { ansicht: "werk", schritt: "pick", wahl: null, neu: null, werk: null, suche: "" }); await ladeAuswahl(); }),
  oeffne: (v) => tue("Öffne und vergleiche die Dateien …", () => oeffneWerk(v)),
  wahl: (v) => { s.wahl = v; zeichne(); },
  zurueck: () => {
    const z = { pick: "home", material: "pick", arthur: "material", check: "arthur", release: "check" }[s.schritt];
    if (z === "home") return A.home();
    if (z === "pick") return A.pruefen();
    Object.assign(s, { schritt: z, rolle: null, edit: null, fehler: "", hinweis: "" }); zeichne();
  },
  weiter: () => {
    if (s.schritt === "pick") { const a = s.auswahl.find((x) => x.path === s.wahl); return tue("Lese ein …", async () => { if (a.schon) return oeffneWerk(a.schon.pfad); await ladeNeu(a); s.schritt = "material"; }); }
    if (s.schritt === "material" && s.neu) return tue("Übernehme das Deck …", uebernimm);
    if (s.schritt === "release") return tue("Prüfe alle Dateien und gebe frei …", async () => { await W.gibBlockFrei(s.werk); });
    Object.assign(s, { schritt: { material: "arthur", arthur: "check", check: "release" }[s.schritt], rolle: null, edit: null, fehler: "", hinweis: "" }); zeichne();
  },
  bedarf: (r) => { merkeName(); const n = s.neu, an = n.bedarf.every((b) => b.includes(r)); n.bedarf = n.bedarf.map((b) => (an ? b.filter((x) => x !== r) : [...new Set([...b, r])])); zeichne(); },
  gemeinsam: (k) => { merkeName(); s.neu.doppelt[k].wahl = true; zeichne(); }, eigene: (k) => { merkeName(); s.neu.doppelt[k].wahl = false; zeichne(); },
  frage: (nr) => { Object.assign(s, { nr, rolle: null, edit: null, fehler: "", hinweis: "" }); zeichne(); },
  zeige: (r) => { if (s.rolle === r) { s.rolle = null; return zeichne(); } const mitBild = s.schritt === "check" && !istM(r) && W.datei(s.werk, s.nr, r)?.path === null; s.gesehen = false; if (!mitBild) { s.rolle = r; return zeichne(); } return tue("Lade Bild …", async () => { s.bild = await W.altesBild(s.werk, s.nr); s.rolle = r; }); },
  passt: () => { const r = s.rolle; if (!s.gesehen) return; return tue("Kopiere und vergleiche …", async () => { if (istM(r)) { await W.bestaetigeFilm(s.werk, r, W.filmDatei(s.werk, r).path); s.rolle = null; return; } if (r in W.RUNDE) { await W.bestaetigeRunde(s.werk, r, W.rundenDatei(s.werk, r).path); s.rolle = null; return; } await W.bestaetige(s.werk, s.nr, r, W.datei(s.werk, s.nr, r).path); const f = frage(), next = W.rollen(f).find((x) => !f.medien[x] && W.datei(s.werk, s.nr, x)); s.rolle = null; s.gesehen = false; if (next && next !== "bild") s.rolle = next; }); },
  suche: (r) => waehle(r),
  ok: () => tue("Speichere …", async () => { await W.gibFrageFrei(s.werk, s.nr); naechste(); }),
  spaeter: () => { naechste(); zeichne(); },
  raus: () => { if (confirm("Diese Frage aus dem Deck nehmen? Die Frage selbst bleibt gespeichert.")) tue("Speichere …", async () => { const nrs = s.werk.block.fragen, i = nrs.indexOf(s.nr); await W.herausnehmen(s.werk, s.nr); s.nr = s.werk.block.fragen[Math.min(i, s.werk.block.fragen.length - 1)]; s.rolle = null; }); },
  edit: () => tue("Öffne …", async () => { const f = frage(); s.rolle = null; s.edit = { art: f.art, text: f.text, antworten: [...f.antworten], richtig: f.richtig, loesung: f.loesung, buchstabe: f.art === "buchstabe" ? f.richtig || "" : "", einheit: f.einheit, zusatz: f.zusatz, film: f.film, braucht: [...f.braucht], ...f.moderation, schlagwoerter: f.schlagwoerter.join(", "), geteilt: (await W.verwendet(s.nr)).length, wo: "ueberall" }; }),
  verwerfen: () => { s.edit = null; zeichne(); },
  wo: (v) => feld(() => { s.edit.wo = v; }), art: (v) => feld(() => { const e = s.edit; if (v !== e.art) { e.art = v; e.richtig = null; if ((v === "multiplechoice" || v === "reihenfolge") && e.antworten.length < 2) e.antworten = [...e.antworten, "", ""].slice(0, 2); } }),
  richtig: (k) => feld(() => { s.edit.richtig = +k; }), antneu: () => feld(() => s.edit.antworten.push("")),
  antweg: (k) => feld(() => { const e = s.edit; e.antworten.splice(+k, 1); if (e.richtig === +k) e.richtig = null; else if (e.richtig > +k) e.richtig--; }),
  braucht: (r) => feld(() => { const b = s.edit.braucht; s.edit.braucht = b.includes(r) ? b.filter((x) => x !== r) : [...b, r]; }),
  filmfuer: (m) => feld(() => { s.edit.film = m || null; }),
  deckclip: () => { merkeName(); const n = s.neu; if (n.deckClips) { n.gemerkt = n.deckClips; n.deckClips = null; } else n.deckClips = n.gemerkt || []; zeichne(); },
  clipweg: (m) => { if (confirm("Diesen Clip aus dem Deck nehmen? Die Datei und ihre Nummer bleiben bestehen.")) tue("Speichere …", async () => { await W.entferneFilm(s.werk, m); s.rolle = null; }); },
  sichern: () => { liesFelder(); return tue("Speichere …", sichern); },
  zufragen: () => { Object.assign(s, { schritt: "check", rolle: null }); zeichne(); },
  tasche: () => { const v = document.getElementById("tasche").value; return tue("Speichere …", () => W.setzeTasche(s.werk, v)); },
  modrunde: () => { const m = {}; app.querySelectorAll("[data-mod]").forEach((t) => { m[t.dataset.mod] = t.value; }); return tue("Speichere …", async () => { await W.aendereBlock(s.werk, { moderation: m }); s.hinweis = "Moderation gespeichert."; }); },
};
const merkeName = () => { const n = document.getElementById("blockname"); if (n && s.neu) s.neu.name = n.value; };
function liesFelder() { const e = s.edit; app.querySelectorAll("[data-e]").forEach((t) => { e[t.dataset.e] = t.value; }); app.querySelectorAll("[data-ant]").forEach((t) => { e.antworten[+t.dataset.ant] = t.value; }); }
function feld(f) { liesFelder(); f(); const offen = [...app.querySelectorAll("details")].map((d) => d.open); zeichne(); app.querySelectorAll("details").forEach((d, i) => { d.open = offen[i]; }); }
function naechste() {
  const nrs = s.werk.block.fragen, i = nrs.indexOf(s.nr), rund = [...nrs.slice(i + 1), ...nrs.slice(0, i)];
  s.nr = rund.find((nr) => !W.frei(s.werk.fragen.get(nr).f, s.werk)) || rund[0] || s.nr; s.rolle = null; s.gesehen = false; s.fehler = ""; s.hinweis = "";
}
async function uebernimm() {
  const n = s.neu, g = n.a.g;
  for (const d of n.doppelt) if (d.wahl) n.gemeinsam.set(d.i, d.hit); else n.gemeinsam.delete(d.i);
  const pfad = await W.uebernehme({ spiel: n.a.spiel, name: n.name, runde: n.runde, vorschlag: n.vorschlag, bedarf: n.bedarf, deckClips: n.deckClips, gemeinsam: n.gemeinsam, spielInfo: { steckbrief: g?.id, titelbild: g?.titelbild, erklaerfilm: g?.erklaerfilm, tasche: g?.tasche } });
  await oeffneWerk(pfad, "arthur");
}
async function sichern() {
  const e = s.edit, mc = e.art === "multiplechoice", opt = mc || e.art === "reihenfolge", antworten = opt ? e.antworten.map((a) => a.trim()) : [];
  const zahl = () => { const t = e.loesung.replace(/\s/g, "").replace(",", "."); return t !== "" && Number.isFinite(+t) ? +t : null; };
  const richtig = mc ? (antworten[e.richtig] ? e.richtig : null) : e.art === "buchstabe" ? (/^\p{L}$/u.test(e.buchstabe.trim()) ? e.buchstabe.trim().toUpperCase() : null) : e.art === "zahl" || e.art === "nearest" ? zahl() : null;
  const neu = { art: e.art, text: e.text.trim(), antworten, richtig, loesung: mc ? antworten[richtig] || "" : opt ? antworten.join(" → ") : e.loesung.trim(), zusatz: e.zusatz.trim(), einheit: e.art === "zahl" || e.art === "nearest" ? e.einheit.trim() : "", braucht: e.braucht, film: e.film || null,
    moderation: { vorlesen: e.vorlesen, stichworte: e.stichworte, aussprache: e.aussprache, wissen: e.wissen }, schlagwoerter: e.schlagwoerter.split(",").map((x) => x.trim()).filter(Boolean) };
  s.nr = await W.aendereFrage(s.werk, s.nr, neu, e.wo); s.edit = null;
}
/** Datei wählen: Liste der passenden Dateien, startet im alten Ordner. */
async function waehle(rolle) {
  const re = rolle === "neu" || istM(rolle) ? { test: W.istClip } : rolle === "titelbild" ? W.ROLLE_ART.bild : rolle === "erklaerfilm" ? W.ROLLE_ART.clip : W.ROLLE_ART[rolle];
  const path = await waehleDatei({ titel: "Datei wählen: " + (rolle === "neu" ? "Clip je Deck" : istM(rolle) ? "Clip " + rolle : W.ROLLEN[rolle] || W.RUNDE[rolle]), start: s.werk.block.quelle?.datei.split("/").slice(0, -1).join("/") || "00 Fragensammlung", re });
  if (path) tue("Speichere …", async () => { if (rolle === "neu") rolle = await W.neuerFilm(s.werk, path); else if (istM(rolle)) await W.andererFilm(s.werk, rolle, path); else if (rolle in W.RUNDE) await W.andereRundenDatei(s.werk, rolle, path); else await W.andereDatei(s.werk, s.nr, rolle, path); s.rolle = rolle; s.gesehen = false; });
}
/** Bereich anzeigen. Liefert eine Funktion zum Aufräumen beim Verlassen. */
export function start(el) {
  app = el;
  const klick = (ev) => { const b = ev.target.closest("[data-a]"); if (b && !b.disabled && !ende) A[b.dataset.a](b.dataset.v); };
  const tippen = (ev) => { if (ev.target.id !== "suche") return; s.suche = ev.target.value; const q = norm(s.suche); document.getElementById("pickliste").innerHTML = pickListe(s.auswahl.filter((a) => !q || norm(a.titel).includes(q))); };
  app.addEventListener("click", klick); app.addEventListener("input", tippen);
  zeichne();
  if (isMac() && !s.bloecke) tue("Lade …", ladeStart);
  return () => { app.removeEventListener("click", klick); app.removeEventListener("input", tippen); s.rolle = null; app = document.createElement("div"); };
}
