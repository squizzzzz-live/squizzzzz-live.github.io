// Fragenmanager, Oberfläche (F3): vorhandenes Deck prüfen und freigeben. Logik steht in fragen-werk.js.
import { isMac, mac, readText, mediaUrl } from "./mac.js?v=202612141102";
import { parseGames, deckLabel, taschen } from "./games.js?v=202612141102";
import { kopf } from "./kopf.js?v=202612141102";
import { findeRunden } from "./fragen-ablage.js?v=202612141102";
import { leseRunde, maengel, ART_NAME, norm } from "./fragen.js?v=202612141102";
import { setzeOrdner } from "./ordner.js?v=202612141102";
import { waehleDatei } from "./dateiwahl.js?v=202612141102";
import { abende as ladeAbende } from "./abend-werk.js?v=202612141102";
import * as W from "./fragen-werk.js?v=202612141102";

let app;
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const tag = (iso) => (iso ? new Date(iso).toLocaleDateString("de-DE") : "");
const SCHRITTE = [["pick", "Deck wählen"], ["material", "Vollständigkeit"], ["arthur", "Arthur prüft vor"], ["check", "Fragen prüfen"], ["release", "Freigeben"]];

const SCHRITTE_NEU = [["idee", "Idee"], ["sammeln", "Sammeln"], ["bauen", "Ausarbeiten"], ["material", "Vollständigkeit"], ["arthur", "Arthur prüft vor"], ["check", "Fragen prüfen"], ["release", "Freigeben"]];
const direkt = () => !!(s.werk?.block.entwurf?.direkt ?? s.idee?.direkt);
const folge = () => (s.flow === "neu" ? SCHRITTE_NEU.filter(([k]) => k !== "sammeln" || !direkt()) : SCHRITTE);
/** Titel einer Frage in Listen: Text, sonst Lösung. */
const titel = (f) => f.text || f.loesung || "(noch leer)";
const BRAUCHT = { clip: "Clip je Frage", aufloesung: "Auflösung je Frage", bild: "Bild je Frage", ton: "Ton je Frage" };

const s = { flow: "pruefen", idee: null, ansicht: "home", schritt: "pick", fehler: "", hinweis: "", busy: "", bloecke: null, wahl: null, suche: "", neu: null, werk: null, nr: null, rolle: null, gesehen: false, edit: null, such: null };
let ende = false;   // verhindert Doppelklicks, solange etwas läuft

/** Etwas Längeres ausführen: Anzeige, Fehler abfangen, danach neu zeichnen. */
async function tue(text, work) {
  if (ende) return; ende = true; s.busy = text; s.fehler = ""; s.hinweis = ""; zeichne();
  try { await work(); } catch (e) {
    s.fehler = e.message || String(e);
    if (e.code === "konflikt" && s.werk) { try { s.werk = await W.oeffne(s.werk.pfad); s.edit = null; s.rolle = null; s.fehler = "Die Datei wurde inzwischen an anderer Stelle geändert. Ich habe den aktuellen Stand geladen, bitte noch einmal."; } catch {} }
  }
  // Meldungen vom Abgleich der Spiel-Notes: die Arbeit in der App ist gespeichert, nur die Note nicht
  if (W.noteMeldungen.length) { s.fehler = [s.fehler, ...new Set(W.noteMeldungen.splice(0))].filter(Boolean).join("\n"); }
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
  s.bloecke = liste; s.korb = info.trash ? await W.papierkorb() : []; s.kannLoeschen = !!info.trash; s.kannArthur = !!info.arthur; s.arthurDirekt = !!info.arthurDirekt; s.kannUmbenennen = !!info.umbenennen; s.kannClipBild = !!info.clipBild; s.arthurAuto = !!info.arthurAuto; if (fehler.length) s.fehler = "Nicht lesbar: " + fehler.map((f) => `${f.pfad} (${f.grund})`).join(", ");
}
async function ladeAuswahl() {
  const [{ dateien, fehler }, notes] = [await findeRunden((n) => { const el = document.getElementById("busy"); if (el) el.textContent = `Suche Rundendateien … ${n}`; }), await mac("sqNotes").catch(() => ({ notes: [] }))];
  const spiele = parseGames(notes.notes).games, nfc = (x) => x.normalize("NFC");
  const weg = new Set((await W.ausgeblendet()).map(nfc));
  s.auswahl = dateien.filter((p) => !weg.has(nfc(p))).map((path) => {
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
  s.werk = await W.oeffne(pfad); s.arthurLauf = null;
  const weg = await W.pruefeDateien(s.werk);
  if (weg.length) s.hinweis = "Diese Dateien musst Du neu bestätigen:\n" + weg.join("\n");
  const erste = s.werk.block.fragen.find((nr) => !W.frei(s.werk.fragen.get(nr).f, s.werk)) || s.werk.block.fragen[0];
  const entwurf = s.werk.block.entwurf;
  Object.assign(s, { folge: false, zuvor: null, ansicht: "werk", flow: entwurf ? "neu" : "pruefen", schritt: schritt || (s.werk.block.freigabe ? "release" : entwurf ? entwurf.schritt : "check"), nr: erste || null, rolle: null, edit: null, neu: null, idee: null });
  if (s.schritt === "bauen") await oeffneEdit();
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
const rahmen = (inhalt) => `<div class="page">${kopf("fragen", `<button type="button" class="quiet c" data-a="neulesen" title="Ordner neu einlesen, z. B. nach einem ausgetauschten Bild oder Film">↻ Neu einlesen</button>` + (s.ansicht !== "home" ? `<button type="button" class="quiet c" data-a="home">Zur Übersicht</button>` : ""))}${inhalt}</div>`;

function home(oben) {
  const b = s.bloecke || [], offen = b.filter((x) => !x.block.freigabe), fertig = b.filter((x) => x.block.freigabe);
  const zeile = (x, text) => `<div class="reihe"><button type="button" class="line g3" data-a="oeffne" data-v="${esc(x.pfad)}"><b>${esc(x.spiel)}, ${esc(x.block.name)}</b><span class="muted">${x.block.fragen.length} Fragen</span><span class="${x.block.freigabe ? "muted" : "warn"}">${text}</span></button><button type="button" class="quiet" data-a="loeschen" data-v="${esc(x.pfad)}" aria-label="${esc(x.block.name)} löschen">Löschen</button></div>`;
  return `<main class="mid" style="max-width:none"><h1>Was möchtest Du tun?</h1>${oben}
    <div class="cases">
      <button type="button" class="case" data-a="pruefen" ${s.bloecke ? "" : "disabled"}><b>Vorhandenes Deck prüfen</b><span>Frage für Frage durchgehen, Dateien abgleichen, freigeben.</span></button>
      <button type="button" class="case" disabled><b>Deck neu zusammen­stellen</b><span>Folgt in einem späteren Schritt.</span></button>
      <button type="button" class="case" data-a="entwickeln" ${s.bloecke ? "" : "disabled"}><b>Neues Deck entwickeln</b><span>Für ein neues oder ein vorhandenes SQUIZZZzZ, von der Idee bis zur Freigabe.</span></button>
    </div>
    ${offen.length ? `<section><h2>Weitermachen</h2>${offen.map((x) => zeile(x, x.block.entwurf ? "in Entwicklung" : "noch nicht freigegeben")).join("")}</section>` : ""}
    ${fertig.length ? `<section><h2>Freigegeben</h2>${fertig.map((x) => zeile(x, "seit " + tag(x.block.freigabe.am))).join("")}</section>` : ""}
    ${s.korb?.length ? `<details><summary>Gelöschte Decks (${s.korb.length})</summary><div>${s.korb.map((k) => `<div class="line" style="grid-template-columns:minmax(0,1fr) auto auto"><b>${esc(k.name)}</b><span class="muted small">gelöscht ${k.am.toLocaleDateString("de-DE")}</span><button type="button" class="quiet rim" data-a="zurueckholen" data-v="${esc(k.ordner)}">Zurückholen</button></div>`).join("")}</div></details>` : ""}</main>`;
}

function werk(oben) {
  const F = folge(), i = F.findIndex(([k]) => k === s.schritt), wer = s.werk ? [s.werk.spielInfo.name, s.werk.block.name] : s.neu ? [s.neu.a.spiel, s.neu.name] : null;
  const T = s.folge && ["check", "bauen"].includes(s.schritt) ? ["Reihenfolge der Fragen", "Mischen, ziehen oder beides. Die Nummern der Fragen und ihre Freigabe bleiben."] : { idee: ["Was entwickelst Du?", ""], sammeln: ["Fragen sammeln", "Erst einmal nur die Ideen. Ausgearbeitet wird im nächsten Schritt."], bauen: ["Fragen ausarbeiten", "Eine nach der anderen, mit Antworten, Lösung und Medien."], pick: ["Welches Deck willst Du prüfen?", "Alte Decks werden beim Öffnen eingelesen. Die Originale bleiben unverändert."], material: s.flow === "neu" ? ["Was wird noch gebraucht?", "Was noch zu produzieren ist, bleibt hier stehen, bis die Datei da ist."] : ["Ist alles da?", "Die App hat alle Dateien gesucht. Fehlendes kannst Du auch später ergänzen."], arthur: ["Arthur prüft vor", "Arthur prüft Lösungen, Schreibweisen und Fakten. Ändern und freigeben bleibt bei Dir. Du kannst den Schritt auch überspringen."], check: [s.werk?.block.fragen.length && s.werk.block.fragen.every((nr) => W.frei(s.werk.fragen.get(nr).f, s.werk)) ? "Alle Fragen sind freigegeben" : "Stimmt diese Frage?", "Inhalt, Lösung und Medien. Geändertes wird neu geprüft."], release: [s.werk?.block.freigabe ? "Freigegeben" : "Deck freigeben", ""] }[s.schritt];
  const schritte = `<nav class="steps" aria-label="Schritte">${F.map(([, n], k) => `<span class="${k === i ? "cur" : k < i ? "past" : ""}" ${k === i ? 'aria-current="step"' : ""}>${n}</span>`).join("")}</nav>`;
  const inhalt = s.folge && ["check", "bauen"].includes(s.schritt) ? liste(false) + `<div class="row"><button type="button" class="prim big" data-a="folgefertig">Fertig</button></div>` : { idee: ideeTeil, sammeln: sammeln, bauen: bauen, pick: pick, material: material, arthur: arthurTeil, check: check, release: release }[s.schritt]();
  return `${schritte}<main class="mid"><div><h1>${T[0]}</h1>${wer ? `<dl class="wer"><dt>SQUIZZZzZ</dt><dd>${esc(wer[0])}${s.werk && s.kannUmbenennen ? ` <button type="button" class="quiet rim klein" data-a="umbenennen" title="SQUIZZZzZ umbenennen: Ordner, Decks und Spiel-Note">Umbenennen</button>` : ""}</dd><dt>Deck</dt><dd>${esc(wer[1])}</dd></dl>` : ""}<span class="help">${T[1]}</span></div>${oben}${inhalt}</main>${fuss()}`;
}
function fuss() {
  const w = s.werk, nFrei = w ? w.block.fragen.filter((nr) => W.frei(w.fragen.get(nr).f, w)).length : 0;
  let hint = "", label = "Weiter", off = !!s.busy;
  if (s.schritt === "pick") { off ||= !s.wahl; hint = s.wahl ? "" : "Bitte ein Deck wählen"; label = "Weiter: Vollständigkeit"; }
  if (s.schritt === "material") { off ||= !!s.neu && s.neu.doppelt.some((d) => d.wahl === undefined); hint = off && s.neu ? "Bitte die doppelten Fragen entscheiden" : ""; label = s.neu ? "Deck übernehmen" : "Weiter: Arthur"; }
  if (s.schritt === "idee") { label = w ? (direkt() ? "Weiter: Ausarbeiten" : "Weiter: Sammeln") : s.idee?.typ === "neu" ? "SQUIZZZzZ anlegen" : "Deck anlegen"; off ||= !s.idee?.typ; hint = s.idee?.typ ? "" : "Bitte oben wählen"; }
  if (s.schritt === "sammeln") { const z = w.block.fragen.length, ziel = w.block.entwurf.ziel; off ||= !z; hint = `${z} von ${ziel} Fragen`; label = "Weiter: Ausarbeiten"; }
  if (s.schritt === "bauen") { const z = w.block.fragen.filter((nr) => !maengel(w.fragen.get(nr).f).length).length; off ||= !w.block.fragen.length; hint = `${z} von ${w.block.fragen.length} ausgearbeitet`; label = "Weiter: Vollständigkeit"; }
  if (s.schritt === "arthur") label = "Weiter: Fragen prüfen";
  if (s.schritt === "check") { hint = `${nFrei} von ${w.block.fragen.length} freigegeben`; label = "Weiter: Freigeben"; }
  if (s.schritt === "release") { const o = W.offenBlock(w); off ||= !!o.length || !!w.block.freigabe; hint = w.block.freigabe ? "Freigegeben am " + tag(w.block.freigabe.am) : o.join(", "); label = "Deck freigeben"; }
  return `<footer class="foot"><div><button type="button" class="quiet f" data-a="zurueck" ${s.busy ? "disabled" : ""}>${s.schritt === "pick" || s.schritt === "idee" ? (s.werk ? "Zur Übersicht" : "Abbrechen") : "Zurück"}</button><span class="h">${esc(hint)}</span><button type="button" class="${(s.schritt === "check" && nFrei < w.block.fragen.length) || s.schritt === "bauen" || (s.schritt === "sammeln" && w.block.fragen.length < w.block.entwurf.ziel) ? "quiet f" : "prim big"}" data-a="weiter" ${off ? "disabled" : ""}>${label}</button></div></footer>`;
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
  if (!s.neu) return (s.flow === "neu" ? fragenZeilen() : "") + filmZeilen() + aufloesungZeile() + rundenZeilen() + modRunde();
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
/** Auflösung: Jede Frage mit Clip braucht ein Auflösungsbild (Martin, 14.12.2026). Fehlt es, das letzte Bild des Clips nehmen. */
function aufloesungZeile() {
  const w = s.werk, mit = w.block.fragen.filter((nr) => W.datei(w, nr, "clip")?.path); if (!mit.length) return "";
  const ohne = W.ohneAufloesung(w);
  const knopf = ohne.length && s.kannClipBild ? `<button type="button" class="quiet rim" data-a="ausclip">Letztes Bild der Clips nehmen</button>` : "";
  const text = ohne.length ? `${ohne.length} von ${mit.length} Fragen mit Clip ohne Auflösung${s.kannClipBild ? "" : " (braucht die neue Mac-App)"}` : `alle ${mit.length} Fragen mit Clip haben eine`;
  return `<div>${zeileM(!ohne.length, "Auflösung", text, knopf, true)}</div>`;
}
function rundenZeilen() {
  const w = s.werk;
  const z = ["erklaerfilm", "titelbild"].map((k) => { const d = W.rundenDatei(w, k), da = d?.bestaetigt;
    return zeileM(da, W.RUNDE[k], d ? d.name + (da ? "" : ", noch nicht bestätigt") : "fehlt", `${d ? `<button type="button" class="quiet rim" data-a="zeige" data-v="${k}">Ansehen</button>` : ""}<button type="button" class="quiet rim" data-a="suche" data-v="${k}">${d ? "Andere Datei" : "Zuordnen"}</button>`) + (s.rolle === k ? `<div style="padding:14px 0">${player(d, k)}</div>` : ""); }).join("");
  return `<div>${z}${zeileM(!!w.spielInfo.tasche, "Tasche", tascheText(w.spielInfo.tasche), `<span class="small muted" style="align-self:center">Nr.</span><input class="inp" id="tasche" style="width:90px" aria-label="Nummer der Tasche" value="${esc(w.spielInfo.tasche || "")}"><button type="button" class="quiet rim" data-a="tasche">Speichern</button>`, true)}</div>`;
}
const modRunde = () => `<details><summary>Moderation der Runde</summary><div>${[["anmoderation", "Anmoderation"], ["regeln", "Regeln in Kürze"], ["abmoderation", "Abmoderation"]].map(([k, l]) => `<label class="lab">${l}<textarea class="inp" rows="2" data-mod="${k}">${esc(s.werk.block.moderation?.[k])}</textarea></label>`).join("")}<span><button type="button" class="quiet rim" data-a="modrunde">Moderation speichern</button></span></div></details>`;

const istM = (r) => /^M\d+$/.test(r || "");
/** imCheck: Fragen prüfen. Dann bestätigt der große Knopf unter der Karte, das Bild steht auf einer festen Bühne. */
function player(d, rolle, imCheck) {
  const fest = d.bestaetigt, bild = W.ROLLE_ART.bild.test(d.path || "x.png"), ton = W.ROLLE_ART.ton.test(d.path || ""), src = d.path ? mediaUrl(d.path) : s.bild || "";
  const el = bild ? `<img data-media src="${esc(src)}" alt="">` : ton ? `<audio data-media controls src="${esc(src)}"></audio>` : `<video data-media controls playsinline src="${esc(src)}"></video>`;
  const gehoert = imCheck ? "" : `<button type="button" class="prim" data-a="passt" ${fest || !s.gesehen ? "disabled" : ""}>${fest ? "Verbunden" : rolle in W.RUNDE ? "Gehört zum SQUIZZZzZ" : istM(rolle) ? "Gehört zu diesen Fragen" : "Gehört zur Frage"}</button>`;
  return `<div class="player">${imCheck ? `<div class="buehne">${el}</div>` : el}<span id="mfehler" class="warn"></span><div class="row">${gehoert}<button type="button" class="quiet f" data-a="suche" data-v="${rolle}">Andere Datei</button></div><span class="small muted">${fest ? "" : bild ? "" : "Zum Bestätigen einmal starten. "}${fest ? "Liegt im Ordner des SQUIZZZzZes als " + esc(d.name) : "Wird in den Ordner des SQUIZZZzZes kopiert, das Original bleibt liegen."}</span>${istM(rolle) ? `<span class="small" style="font-weight:800">Gilt für ${[...s.werk.fragen.values()].filter((e) => e.f.film === rolle).length} Fragen in diesem Deck. Nur einmal ansehen.</span>` : ""}</div>`;
}

/** Dateien einer Frage mit Player. */
function medienTeil(f, imCheck) {
  const w = s.werk;
  const rollen = [...(f.film ? [f.film] : []), ...W.rollen(f)], dat = (r) => (istM(r) ? W.filmDatei(w, r) : W.datei(w, s.nr, r));
  return rollen.length ? `<div class="media"><div class="mlist">${rollen.map((r) => { const d = dat(r); return `<button type="button" class="mbtn" data-a="${d ? "zeige" : "suche"}" data-v="${r}" aria-pressed="${s.rolle === r}"><span style="min-width:0"><b>${istM(r) ? "Clip " + r : W.ROLLEN[r]}</b><span class="small muted cut" style="display:block">${esc(d?.name || "noch keine Datei")}</span></span><span class="s ${d?.bestaetigt ? "ok" : ""}">${d ? (d.bestaetigt ? "verbunden" : r === "ton" || /\.(mp3|wav|aiff?|m4a|aac)$/i.test(d.name) ? "noch anhören" : "noch ansehen") : "zuordnen"}</span></button>`; }).join("")}</div>${s.rolle && rollen.includes(s.rolle) && dat(s.rolle) ? player(dat(s.rolle), s.rolle, imCheck) : imCheck ? `<div class="player"><div class="buehne leer"><span class="muted">Bild, Clip oder Ton erscheint hier</span></div></div>` : ""}</div>` : "";
}
function punkte(fertig) { const w = s.werk; return w.block.fragen.map((nr, k) => `<button type="button" class="dot ${fertig(w.fragen.get(nr).f) ? "ok" : ""}" data-a="frage" data-v="${nr}" aria-current="${nr === s.nr}" title="${nr}">${k + 1}</button>`).join(""); }

// ---------- Neu entwickeln ----------
function ideeTeil() {
  const e = s.idee; if (!e) return "";
  const anfang = `<div class="lab">Wie fängst Du an?<div class="two"><button type="button" class="pickb" data-a="idirekt" data-v="" aria-pressed="${!e.direkt}"><b>Fragen sammeln</b><span>Erst Ideen notieren, dann ausarbeiten</span></button><button type="button" class="pickb" data-a="idirekt" data-v="1" aria-pressed="${!!e.direkt}"><b>Direkt zu den Fragen</b><span>Filme oder Fragen sind fertig, nur noch zusammenstellen</span></button></div></div>`;
  const fest = !!s.werk, artChips = `<div class="lab">Welche Fragearten?<div class="chips">${Object.entries(ART_NAME).map(([k, l]) => `<button type="button" class="chip" data-a="iart" data-v="${k}" aria-pressed="${e.arten.includes(k)}">${l}</button>`).join("")}</div></div>`;
  const wahl = fest ? "" : `<div class="two"><button type="button" class="pickb" data-a="ityp" data-v="neu" aria-pressed="${e.typ === "neu"}"><b>Neues SQUIZZZzZ</b><span>Ein neues Konzept mit seinem ersten Deck</span></button><button type="button" class="pickb" data-a="ityp" data-v="alt" aria-pressed="${e.typ === "alt"}"><b>Neues Deck</b><span>Für ein SQUIZZZzZ, das es schon gibt</span></button></div>`;
  if (!e.typ) return wahl;
  const namen = fest ? "" : e.typ === "neu"
    ? `<div class="two"><label class="lab">Name des SQUIZZZzZes<input class="inp" data-i="sqName" value="${esc(e.sqName)}" placeholder="z. B. Kuhle Sache"></label><label class="lab">Name des ersten Decks<input class="inp" data-i="name" value="${esc(e.name)}"></label></div>`
    : `<div class="two"><label class="lab">SQUIZZZzZ<select class="inp" data-i="sq"><option value="">Bitte wählen</option>${e.liste.map((x) => `<option value="${esc(x.name)}" ${x.name === e.sq ? "selected" : ""}>${esc(x.name)} (${x.decks.length} ${x.decks.length === 1 ? "Deck" : "Decks"})</option>`).join("")}</select></label><label class="lab">Name des Decks<input class="inp" data-i="name" value="${esc(e.name)}"></label></div>${e.sq ? `<span class="small muted">Vorhandene Decks: ${esc(e.liste.find((x) => x.name === e.sq)?.decks.join(", ") || "keine")}</span>` : ""}`;
  return `${wahl}${namen}${anfang}<label class="lab">${e.typ === "neu" ? "Worum geht es, wie wird gespielt?" : "Worum geht es in diesem Deck? (freiwillig)"}<textarea class="inp" rows="4" data-i="idee">${esc(e.idee)}</textarea></label>${artChips}
    <div class="lab">Was wird gebraucht?<div class="chips">${fest ? "" : `<button type="button" class="chip" data-a="iclip" aria-pressed="${e.clipJeDeck}">Clip je Deck</button>`}${Object.entries(BRAUCHT).map(([k, l]) => `<button type="button" class="chip" data-a="ibraucht" data-v="${k}" aria-pressed="${e.braucht.includes(k)}">${l}</button>`).join("")}</div></div>
    <div class="row" style="font-size:17px;font-weight:800">Ziel<button type="button" class="quiet f" data-a="iziel" data-v="-1" aria-label="Weniger Fragen">−</button><span style="min-width:110px;text-align:center">${e.ziel} ${e.ziel === 1 ? "Frage" : "Fragen"}</span><button type="button" class="quiet f" data-a="iziel" data-v="1" aria-label="Mehr Fragen">+</button></div>
    ${!fest && e.typ === "neu" ? `<span class="help">Titelbild, Erklärfilm und Tasche ordnest Du später zu. Den Steckbrief im Vault legt Oskar an.</span>` : ""}`;
}
function sammeln() {
  const w = s.werk, arten = w.block.entwurf.arten.length ? w.block.entwurf.arten : Object.keys(ART_NAME), art = arten.includes(s.sArt) ? s.sArt : arten[0];
  return `<form data-form="sammeln" style="display:flex;flex-direction:column;gap:10px"><textarea class="inp" rows="2" id="sneu" style="font-size:18px" placeholder="Frage oder Idee, so wie sie Dir einfällt" aria-label="Neue Frage">${esc(s.sText || "")}</textarea><div class="row">${arten.map((k) => `<button type="button" class="chip" data-a="sart" data-v="${k}" aria-pressed="${k === art}">${ART_NAME[k]}</button>`).join("")}<span style="flex:1"></span><button class="prim">Hinzufügen</button></div></form>
    ${liste(true)}`;
}
/** Alle Fragen des Decks untereinander: mischen, ziehen oder mit den Pfeilen verschieben. */
function liste(sammeln) {
  const w = s.werk, nrs = w.block.fragen, n = nrs.length, filme = new Set(nrs.map((nr) => w.fragen.get(nr).f.film).filter(Boolean));
  return `<section class="folge"><div class="row"><h2>${n} ${n === 1 ? "Frage" : "Fragen"}</h2><span style="flex:1"></span>${s.zuvor?.pfad === w.pfad ? `<button type="button" class="quiet" data-a="folgezurueck">Rückgängig</button>` : ""}<button type="button" class="quiet c" data-a="mischen" ${n < 2 ? "disabled" : ""}>Zufällig mischen</button></div>
    ${n > 1 ? `<span class="small muted">Zum Verschieben ziehen.${filme.size > 1 ? " Gemischt wird nur innerhalb eines Clips, damit die Fragen bei ihrem Clip bleiben." : ""}</span>` : ""}
    <div id="folge">${nrs.map((nr, i) => { const f = w.fragen.get(nr).f; return `<div class="line zieh" draggable="true" data-nr="${nr}"><b>${i + 1}</b><span style="min-width:0"><b class="cut" style="display:block">${esc(titel(f))}</b><span class="small muted cut" style="display:block">${[f.text && f.loesung ? "Lösung: " + esc(f.loesung) : "", nr, ART_NAME[f.art] || f.art, filme.size > 1 && f.film ? "Clip " + f.film : ""].filter(Boolean).join(", ")}</span></span><span class="row" style="flex-wrap:nowrap;gap:2px"><button type="button" class="quiet" data-a="rauf" data-v="${nr}" aria-label="Nach oben" ${i ? "" : "disabled"}>↑</button><button type="button" class="quiet" data-a="runter" data-v="${nr}" aria-label="Nach unten" ${i < n - 1 ? "" : "disabled"}>↓</button>${sammeln ? `<button type="button" class="quiet" data-a="raussammeln" data-v="${nr}" aria-label="Herausnehmen">✕</button>` : ""}</span></div>`; }).join("")}</div></section>`;
}
function bauen() {
  const w = s.werk, f = s.nr && frage(), neu = `<button type="button" class="quiet c" data-a="neufrage">+ Neue Frage</button><button type="button" class="quiet c" data-a="ausdateien" title="Clips markieren, je Clip eine Frage, Lösung aus dem Dateinamen">+ Aus Dateien</button>`;
  if (!f || !s.edit) return `<section class="card"><span class="help">Noch keine Fragen im Deck. Liegen die Clips schon fertig in einem Ordner, nimm „Aus Dateien“: Du markierst die Clips, und für jeden entsteht eine Frage. Die Lösung ist der Dateiname, ohne Nummer und Endung.</span><span class="row"><button type="button" class="prim big" data-a="neufrage">Neue Frage</button><button type="button" class="big" data-a="ausdateien">Aus Dateien</button></span></section>`;
  const m = maengel({ ...f, ...ausEdit() }), medien = medienTeil(f);
  return `<div class="dots">${punkte((x) => !maengel(x).length)}<button type="button" class="dot" data-a="neufrage" title="Neue Frage" aria-label="Neue Frage">+</button><span style="flex:1"></span><button type="button" class="quiet c" data-a="folge">Reihenfolge</button></div><section class="card"><div class="qh"><b>Frage ${w.block.fragen.indexOf(s.nr) + 1} von ${w.block.fragen.length}</b><span class="sp"></span><span class="muted">${f.nummer}</span></div>${direkt() ? medien : ""}${formular(f)}${direkt() ? "" : medien}${m.length ? `<span class="warn">Noch offen: ${esc(m.join(", "))}</span>` : ""}</section>
    <div class="row"><button type="button" class="prim big" data-a="bauweiter">Speichern und weiter</button>${neu}<button type="button" class="quiet c" data-a="bauraus">Herausnehmen</button></div>`;
}
/** Was an den Fragen eines neuen Decks noch fehlt. */
function fragenZeilen() {
  const w = s.werk, offen = w.block.fragen.map((nr, i) => [nr, i, [...maengel(w.fragen.get(nr).f), ...W.rollen(w.fragen.get(nr).f).filter((x) => !W.datei(w, nr, x)).map((x) => W.ROLLEN[x] + " fehlt")]]).filter(([, , m]) => m.length), n = w.block.fragen.length, ziel = w.block.entwurf.ziel;
  return `<div>${zeileM(n >= ziel && !offen.length, "Fragen", `${n} von ${ziel}${offen.length ? `, ${offen.length} noch unvollständig` : ""}`)}${offen.map(([nr, i, m]) => zeileM(false, `Frage ${i + 1}`, m.join(", "), `<button type="button" class="quiet rim" data-a="zurfrage" data-v="${nr}">Ausarbeiten</button>`)).join("")}</div>`;
}

function check() {
  if (!s.nr) return `<span class="help">Noch keine Fragen im Deck.</span>`;
  const w = s.werk, nrs = w.block.fragen, f = frage(), o = W.offen(f, w), frei = W.frei(f, w), i = nrs.indexOf(s.nr);
  const dots = nrs.map((nr, k) => `<button type="button" class="dot ${W.frei(w.fragen.get(nr).f, w) ? "ok" : ""}" data-a="frage" data-v="${nr}" aria-current="${nr === s.nr}" title="${nr}">${k + 1}</button>`).join("");
  const kopf = `<div class="qh"><b>Frage ${i + 1} von ${nrs.length}</b><span class="muted">${ART_NAME[f.art] || f.art}</span><span class="sp"></span><span class="muted">${f.nummer}${f.verknuepft ? ", verknüpft mit " + f.verknuepft : ""}</span></div>`;
  if (s.edit) return `<div class="dots">${dots}</div><section class="card">${kopf}${arthurKasten(f, true)}${formular(f)}</section><div class="row"><button type="button" class="prim big" data-a="sichern">Speichern</button><button type="button" class="quiet c" data-a="verwerfen">Verwerfen</button></div>`;
  const opts = f.antworten.length ? `<div class="two">${f.antworten.map((a, k) => `<span class="opt ${f.art === "multiplechoice" && f.richtig === k ? "r" : ""}"><strong>${f.art === "reihenfolge" ? k + 1 : String.fromCharCode(65 + k)}</strong>${esc(a)}</span>`).join("")}</div>` : "";
  const sol = f.art === "multiplechoice" || f.art === "reihenfolge" ? (f.zusatz ? `<span class="muted">${esc(f.zusatz)}</span>` : "") : `<span class="sol">Lösung: <strong>${esc([f.loesung, f.einheit].filter(Boolean).join(" ") || "fehlt")}</strong>${f.art === "buchstabe" && f.richtig ? ` (${esc(f.richtig)})` : ""}</span>${f.zusatz ? `<span class="muted">${esc(f.zusatz)}</span>` : ""}`;
  const media = medienTeil(f, true), x = f.pruefung.arthur;
  const arthur = arthurKasten(f, false);
  return `<div class="dots">${dots}<span style="flex:1"></span><button type="button" class="quiet c" data-a="folge">Reihenfolge</button></div><section class="card">${kopf}<span class="qt">${esc(f.text) || `<span class="muted">${f.film || f.braucht.some((x) => x === "clip" || x === "ton") ? "Der Clip stellt die Frage" : f.braucht.includes("bild") ? "Das Bild stellt die Frage" : "(ohne Text)"}</span>`}</span>${opts}${sol}${arthur}${media}${frei ? `<span class="muted">Freigegeben am ${tag(f.pruefung.freigabe.am)}</span>` : o.length ? `<span class="warn">${esc(o.join(", "))}</span>` : `<span class="warn" aria-hidden="true">&nbsp;</span>`}</section>
    <div class="row">${hauptKnopf(f, frei, o)}<button type="button" class="quiet c" data-a="edit">Ändern</button><button type="button" class="quiet c" data-a="spaeter">${frei ? "Nächste" : "Später"}</button><button type="button" class="quiet c" data-a="neufrage">+ Neue Frage</button><button type="button" class="quiet c" data-a="raus" ${nrs.length < 2 ? "disabled" : ""}>Herausnehmen</button></div>`;
}
/**
 * Großer Knopf beim Prüfen (Martin, 13.12.2026), damit die Maus an einer Stelle bleibt:
 * erst „Bild ansehen“ (bzw. Clip, Ton), dann „Gehört zur Frage“, zuletzt „Passt“. „Andere Datei“ steht unter dem Bild.
 */
function hauptKnopf(f, frei, o) {
  const w = s.werk, k = (a, text, v, aus) => `<button type="button" class="prim big" data-a="${a}"${v ? ` data-v="${esc(v)}"` : ""} ${aus ? "disabled" : ""}>${text}</button>`;
  if (frei) return k("ok", "Freigegeben", "", true);
  const dat = (r) => (istM(r) ? W.filmDatei(w, r) : W.datei(w, s.nr, r));
  const r = [...(f.film ? [f.film] : []), ...W.rollen(f)].find((x) => !dat(x)?.bestaetigt);
  if (r) {
    const d = dat(r);
    if (!d) return k("suche", "Datei zuordnen", r);
    const art = W.ROLLE_ART.ton.test(d.path || "") ? "ton" : W.ROLLE_ART.bild.test(d.path || "x.png") ? "bild" : "clip";
    if (s.rolle !== r) return k("zeige", { bild: "Bild ansehen", ton: "Ton anhören", clip: "Clip ansehen" }[art], r);
    return k("passt", istM(r) ? "Gehört zu diesen Fragen" : "Gehört zur Frage", "", !s.gesehen);
  }
  return k("ok", "Passt", "", o.length);
}
/**
 * Arthurs Hinweis an der Frage (Martin, 13.12.2026): deutlich als Arthurs Kommentar, in der Prüfansicht und beim Ändern.
 * Nur im Fragenmanager, nie in der Show. Ins Hinweisfeld kommt er erst, wenn Martin es will.
 */
const ARTHUR_FELD = { loesung: "Lösung", text: "Frage", zusatz: "Erklärung" };
function arthurKasten(f, imEdit) {
  const x = f.pruefung.arthur;
  if (!x) return "";
  if (x.ergebnis === "ok") return `<span class="muted small">Arthur: in Ordnung${x.uebernommen ? ", sein Vorschlag ist übernommen" : ""}</span>`;
  if (x.erledigt) return `<span class="muted small">Arthurs Hinweis ist erledigt. <button type="button" class="quiet rim" data-a="arthurwieder">Wieder zeigen</button></span>`;
  const vor = Object.entries(x.vorschlag || {}).map(([k, v]) => `<span><b>${ARTHUR_FELD[k] || k}:</b> ${esc(v)}</span>`).join("");
  const quelle = x.quelle ? (/^https?:\/\//.test(x.quelle) ? `<a href="${esc(x.quelle)}" target="_blank" rel="noopener">${esc(x.quelle)}</a>` : esc(x.quelle)) : "";
  const imHinweis = imEdit ? (s.edit.stichworte || "").includes(x.hinweis) : (f.moderation?.stichworte || "").includes(x.hinweis);
  return `<div class="arthur" role="note" aria-label="Arthurs Hinweis"><span class="arthurkopf">Arthur meint</span><span class="arthurtext">${esc(x.hinweis) || "(ohne Text)"}</span>${vor ? `<span class="arthurvor">Vorschlag: ${vor}</span>` : ""}${quelle ? `<span class="small muted">Quelle: ${quelle}</span>` : ""}
    <div class="row">${x.vorschlag ? `<button type="button" class="quiet rim" data-a="arthurja" data-v="${f.nummer}">${imEdit ? "Vorschlag eintragen" : "Vorschlag übernehmen"}</button>` : ""}${x.hinweis ? `<button type="button" class="quiet rim" data-a="arthurhinweis" ${imHinweis ? "disabled" : ""}>${imHinweis ? "Steht im Hinweis" : "In Hinweis übernehmen"}</button>` : ""}<button type="button" class="quiet rim" data-a="arthurerledigt">Erledigt</button></div></div>`;
}
function formular(f) {
  const e = s.edit, mc = e.art === "multiplechoice", mitOpt = mc || e.art === "reihenfolge";
  const inp = (k, l, rows) => `<label class="lab">${l}${rows ? `<textarea class="inp" rows="${rows}" data-e="${k}">${esc(e[k])}</textarea>` : `<input class="inp" data-e="${k}" value="${esc(e[k])}">`}</label>`;
  return `${e.geteilt > 1 ? `<div class="note"><b>Diese Frage steckt in ${e.geteilt} Decks.</b><div class="chips" style="margin-top:10px"><button type="button" class="chip" data-a="wo" data-v="ueberall" aria-pressed="${e.wo === "ueberall"}">Überall ändern</button><button type="button" class="chip" data-a="wo" data-v="hier" aria-pressed="${e.wo === "hier"}">Nur hier</button></div><span class="small muted">${e.wo === "hier" ? "Die Frage bekommt hier eine eigene Nummer und bleibt mit dem Original verknüpft." : "Alle betroffenen Decks müssen danach neu freigegeben werden."}</span></div>` : ""}
    <div class="chips">${Object.entries(ART_NAME).map(([k, l]) => `<button type="button" class="chip" data-a="art" data-v="${k}" aria-pressed="${e.art === k}">${l}</button>`).join("")}</div>
    ${inp("text", e.film || e.braucht.some((x) => ["clip", "ton", "bild"].includes(x)) ? "Frage (freiwillig, wenn Clip, Ton oder Bild sie stellen)" : "Frage", 3)}
    ${inp("stichworte", "Hinweis zur Frage, nur im Pult", 2)}
    ${mitOpt ? `<div class="lab">${mc ? "Antworten, richtige antippen" : "Antworten in der richtigen Reihenfolge"}${e.antworten.map((a, k) => `<span class="row" style="flex-wrap:nowrap"><button type="button" class="chip" data-a="richtig" data-v="${k}" aria-pressed="${mc && e.richtig === k}" ${mc ? "" : "disabled"}>${mc ? String.fromCharCode(65 + k) : k + 1}</button><input class="inp" data-ant="${k}" value="${esc(a)}" aria-label="Antwort ${k + 1}"><button type="button" class="quiet" data-a="antweg" data-v="${k}" aria-label="Antwort ${k + 1} entfernen">✕</button></span>`).join("")}<span><button type="button" class="quiet o" data-a="antneu" ${e.antworten.length >= 6 ? "disabled" : ""}>+ Antwort</button></span></div>` : inp("loesung", "Lösung")}
    ${e.art === "buchstabe" ? inp("buchstabe", "Anfangsbuchstabe") : ""}${e.art === "zahl" || e.art === "nearest" ? inp("einheit", "Einheit") : ""}${inp("zusatz", "Erklärung zur Auflösung", 2)}
    <details><summary>Medien</summary><div class="chips" style="flex-direction:row">${Object.entries(W.ROLLEN).map(([r, l]) => `<button type="button" class="chip" data-a="braucht" data-v="${r}" aria-pressed="${e.braucht.includes(r)}">${l}</button>`).join("")}</div>${s.werk.filme.size ? `<div class="chips" style="flex-direction:row">${[["", "kein Clip des Decks"], ...[...s.werk.filme.keys()].map((m) => [m, "Clip " + m])].map(([m, l]) => `<button type="button" class="chip" data-a="filmfuer" data-v="${m}" aria-pressed="${(e.film || "") === m}">${l}</button>`).join("")}</div>` : ""}</details>
    <details><summary>Moderation</summary><div>${inp("vorlesen", "Vorlesetext", 2)}${inp("aussprache", "Aussprache", 2)}${inp("wissen", "Wissenswertes", 2)}</div></details>
    <details><summary>Weiteres</summary><div>${inp("schlagwoerter", "Schlagwörter, mit Komma getrennt")}</div></details>`;
}
/** Arthur im Hintergrund starten; ein Fehler bleibt beim Auftrag stehen, statt die Seite zu blockieren. */
async function arthurLos() { try { s.arthurLauf = await W.starteArthur(s.werk); } catch (e) { s.arthurLauf = { stand: "fehler", fehler: e.message || String(e) }; } }
/** Läuft Arthur, alle paar Sekunden nachsehen; ist er fertig, das Ergebnis selbst einlesen. */
async function arthurPruefen() {
  const a = s.werk?.block.arthur;
  if (!app.isConnected || s.schritt !== "arthur" || !a?.datei || a.gelesen || !a.auto || ende || document.querySelector("dialog[open]")) return;
  let st; try { st = await W.arthurLaeuft(s.werk); } catch { return; }
  if (s.werk?.block.arthur !== a) return;
  const vorher = JSON.stringify(s.arthurLauf); s.arthurLauf = st;
  if (st.stand === "fertig" || st.stand === "unbekannt") { const r = await W.liesArthur(s.werk, st).catch((e) => ({ fehler: e.message })); if (r?.fehler) { s.arthurLauf = { stand: "fehler", fehler: r.fehler }; return zeichne(); } if (r) { s.hinweis = `Arthur ist fertig: ${r.ok} in Ordnung, ${r.hinweise} mit Hinweis${r.neu ? `, ${r.neu} neue ${r.neu === 1 ? "Frage" : "Fragen"} vorgeschlagen` : ""}.`; s.arthurLauf = null; return zeichne(); } }
  if (JSON.stringify(st) !== vorher || st.stand === "laeuft") zeichne();
}
const dauer = (ms) => { const m = Math.floor((Date.now() - ms) / 60000); return m < 1 ? "weniger als einer Minute" : m === 1 ? "einer Minute" : m + " Minuten"; };
/** Arthurs Vorprüfung: Auftrag ablegen, Ergebnis einlesen, Hinweise übernehmen. */
const satzArthur = (a) => `Arthur, bitte prüf den Auftrag „${a.datei.replace(/\.json$/, "")}“ im Ordner SQUIZZZzZ/00 SQUIZZZzZe/_Arthur/Aufträge.`;
function arthurTeil() {
  const w = s.werk, a = w.block.arthur, nrs = w.block.fragen, ar = (nr) => w.fragen.get(nr).f.pruefung.arthur;
  if (!nrs.length) return `<section class="card"><span class="help">Noch keine Fragen im Deck.</span></section>`;
  if (!a?.datei) return `<section class="card"><span class="help">${s.arthurAuto ? `Arthur bekommt alle ${nrs.length} Fragen und prüft sie im Hintergrund, über Dein Claude-Abo. Sein Ergebnis erscheint hier von selbst.` : `Die App legt einen Auftrag mit allen ${nrs.length} Fragen in den Ordner „00 SQUIZZZzZe/_Arthur/Aufträge“. Danach sagst Du Arthur Bescheid, und er legt sein Ergebnis daneben.`}</span><span><button type="button" class="prim big" data-a="anarthur">An Arthur geben</button></span></section>`;
  const lauf = s.arthurLauf, von = `<span class="help">Auftrag vom ${tag(a.am)}: <b>${esc(a.datei.replace(/\.json$/, ""))}</b></span>`;
  // Automatischer Auftrag ohne Datei: für den Weg von Hand erst einen Auftrag als Datei ablegen
  const handweg = a.direkt ? `<details><summary>Arthur von Hand beauftragen</summary><div><span class="help">Dafür legt die App den Auftrag als Datei in „00 SQUIZZZzZe/_Arthur/Aufträge“. Danach sagst Du Arthur Bescheid.</span><div class="row"><button type="button" class="quiet c" data-a="anarthurhand">Auftrag als Datei ablegen</button></div></div></details>` : `<details><summary>Arthur von Hand beauftragen</summary><div><span class="help">Sag Arthur:</span><span class="note" id="satz">${esc(satzArthur(a))}</span><div class="row"><button type="button" class="quiet c" data-a="satzkopie">Satz kopieren</button><button type="button" class="quiet c" data-a="liesarthur">Ergebnis einlesen</button></div></div></details>`;
  const offen = !a.auto ? `<span class="help">Sag Arthur:</span><span class="note" id="satz">${esc(satzArthur(a))}</span><div class="row"><button type="button" class="prim" data-a="liesarthur">Ergebnis einlesen</button><button type="button" class="quiet c" data-a="satzkopie">Satz kopieren</button><button type="button" class="quiet c" data-a="anarthur">Neuen Auftrag geben</button></div>`
    : lauf?.stand === "fehler" ? `<div class="warn">${esc(lauf.fehler || "Arthur ist nicht fertig geworden.")}</div><div class="row"><button type="button" class="prim" data-a="arthurlos">Noch einmal versuchen</button><button type="button" class="quiet c" data-a="anarthur">Neuen Auftrag geben</button></div>${handweg}`
    : lauf?.stand === "laeuft" ? `<div class="note" id="arthurlaeuft" role="status"><b>Arthur prüft gerade</b>, seit ${dauer(lauf.seit)}. Er sucht im Netz nach Belegen; bei vielen Fragen dauert das einige Minuten. Das Ergebnis wird hier automatisch eingelesen. Die App bitte so lange offen lassen.</div>`
    : lauf ? `<span class="help">Arthur arbeitet gerade nicht an diesem Auftrag, vielleicht wurde die App zwischendurch beendet.</span><div class="row"><button type="button" class="prim" data-a="arthurlos">Arthur starten</button><button type="button" class="quiet c" data-a="anarthur">Neuen Auftrag geben</button></div>${handweg}`
    : `<span class="help">Ich sehe nach, ob Arthur arbeitet …</span>`;
  const auftrag = `<section class="card">${von}${a.gelesen ? `<span class="muted">Ergebnis eingelesen am ${tag(a.gelesen)}.</span><div class="row"><button type="button" class="quiet c" data-a="anarthur">Neuen Auftrag geben</button><button type="button" class="quiet c" data-a="liesarthur">Noch einmal einlesen</button></div>` : offen}</section>`;
  if (!a.gelesen) return auftrag;
  const ok = nrs.filter((nr) => ar(nr)?.ergebnis === "ok"), hin = nrs.filter((nr) => ar(nr)?.ergebnis === "hinweis"), ohne = nrs.filter((nr) => !ar(nr));
  const vor = (v) => Object.entries(v || {}).map(([k, x]) => `${{ loesung: "Lösung", text: "Frage", zusatz: "Zusatz" }[k]}: ${x}`).join(", ");
  const zeilen = hin.map((nr) => { const x = ar(nr); return zeileM(false, `Frage ${nrs.indexOf(nr) + 1}`, [x.hinweis, x.vorschlag ? "Vorschlag: " + vor(x.vorschlag) : "", x.quelle ? "Quelle: " + x.quelle : ""].filter(Boolean).join(" · "), `${x.vorschlag ? `<button type="button" class="quiet rim" data-a="arthurja" data-v="${nr}">Übernehmen</button>` : ""}<button type="button" class="quiet rim" data-a="zurpruefung" data-v="${nr}">Ansehen</button>`, true); }).join("");
  const neu = (a.neu || []).map((x, i) => zeileM(!!x.angelegt, x.angelegt ? "Im Deck" : "Neue Frage", [x.text, x.loesung ? "Lösung: " + x.loesung : "", x.quelle ? "Quelle: " + x.quelle : ""].filter(Boolean).join(" · "), x.angelegt ? "" : `<button type="button" class="quiet rim" data-a="arthurneu" data-v="${i}">Ins Deck</button>`, true)).join("");
  return `${auftrag}<section class="card"><div>${zeileM(!hin.length && !ohne.length, "Ergebnis", `${ok.length} in Ordnung, ${hin.length} mit Hinweis${ohne.length ? `, ${ohne.length} nicht geprüft` : ""}`)}${zeilen}${ohne.length ? zeileM(false, "Nicht geprüft", `Frage ${ohne.map((nr) => nrs.indexOf(nr) + 1).join(", ")}: neu oder nach dem Auftrag geändert. Dafür einen neuen Auftrag geben.`, "", true) : ""}</div></section>${neu ? `<section class="card"><b>Arthurs Vorschläge für weitere Fragen</b><div>${neu}</div></section>` : ""}`;
}
function release() {
  const w = s.werk, n = w.block.fragen.length, z = w.block.fragen.filter((nr) => W.frei(w.fragen.get(nr).f, w)).length;
  return `<div>${zeileM(z === n, "Fragen", `${z} von ${n} freigegeben`, `<button type="button" class="quiet rim" data-a="zufragen">Ansehen</button>`)}</div>${filmZeilen()}${rundenZeilen()}<span class="help">${w.block.freigabe ? "Das Deck ist geprüft." : "Mit der Freigabe gilt das Deck als geprüft. Sind alle Decks des SQUIZZZzZes freigegeben, wird sein Ordner grün. Der alte Ordner bleibt, wo er ist."}</span>${modRunde()}`;
}

// ---------- Bedienung ----------
const A = {
  // Neu einlesen (Martin, 13.12.2026): Ordner und Dateien frisch lesen, z. B. nach einem ausgetauschten Titelbild.
  // Eingaben werden vorher gesichert; Bilder und Filme liefert die Mac-App ohnehin ungespeichert (no-store).
  // SQUIZZZzZ umbenennen (Martin, 14.12.2026): Ordner, Decks, Abende, Fragenverzeichnis und Spiel-Note
  umbenennen: () => {
    const alt = s.werk.spielInfo.name || s.werk.spiel, neu = prompt(`Neuer Name für „${alt}“?\nOrdner, Decks und Spiel-Note werden mit umbenannt.`, alt);
    if (neu == null || !neu.trim() || neu.trim() === alt) return;
    if (inArbeit()) liesFelder();
    return tue("Benenne um …", async () => {
      if (inArbeit()) await sichern();
      const von = s.werk.spiel, ordner = await W.benenneUm(von, neu), datei = s.werk.pfad.split("/").pop();
      s.werk = await W.oeffne(`${ordner}/_App/Decks/${datei}`); s.bloecke = (await W.alleBloecke()).liste;
      s.hinweis = `Umbenannt in „${s.werk.spielInfo.name}“.`;
    });
  },
  neulesen: () => { if (inArbeit()) liesFelder(); return tue("Lese neu ein …", async () => {
    if (inArbeit()) await sichern();
    if (s.werk) { s.werk = await W.oeffne(s.werk.pfad); const weg = await W.pruefeDateien(s.werk); if (weg.length) s.hinweis = "Diese Dateien musst Du neu bestätigen:\n" + weg.join("\n"); s.rolle = null; }
    else await ladeStart();
  }); },
  home: () => { if (inArbeit()) liesFelder(); return tue("Lade …", async () => { if (inArbeit()) await sichern(); Object.assign(s, { folge: false, ansicht: "home", idee: null, werk: null, neu: null, edit: null, rolle: null, wahl: null }); await ladeStart(); }); },
  pruefen: () => tue("Suche Rundendateien …", async () => { Object.assign(s, { ansicht: "werk", flow: "pruefen", schritt: "pick", wahl: null, neu: null, werk: null, suche: "" }); await ladeAuswahl(); }),
  oeffne: (v) => tue("Öffne und vergleiche die Dateien …", () => oeffneWerk(v)),
  wahl: (v) => { s.wahl = v; zeichne(); },
  entwickeln: () => tue("Lade …", async () => {
    const games = parseGames((await mac("sqNotes").catch(() => ({ notes: [] }))).notes).games, m = new Map(games.map((g) => [norm(g.name), { name: g.name, g, decks: g.decks.map((d) => deckLabel(g, d) || "Deck " + d.nr) }]));
    for (const o of await W.spiele()) { const st = await W.stand(o), n = st?.name || o; if (!m.has(norm(n))) m.set(norm(n), { name: n, g: null, decks: [] }); }
    for (const { spiel, block } of (await W.alleBloecke()).liste) { const x = [...m.values()].find((y) => norm(W.sichererName(y.name)) === norm(spiel)); if (x && !x.decks.some((y) => norm(y) === norm(block.name))) x.decks.push(block.name); }
    Object.assign(s, { ansicht: "werk", flow: "neu", schritt: "idee", werk: null, neu: null, edit: null, rolle: null, nr: null, idee: { typ: null, sq: "", sqName: "", name: "", idee: "", arten: [], ziel: 10, braucht: [], clipJeDeck: false, direkt: false, liste: [...m.values()].sort((a, b) => a.name.localeCompare(b.name, "de")) } });
  }),
  ityp: (v) => idee((e) => { e.typ = v; e.name = v === "neu" ? "Deck 1" : naechstesDeck(e); }),
  iart: (v) => idee((e) => { e.arten = e.arten.includes(v) ? e.arten.filter((x) => x !== v) : [...e.arten, v]; }),
  ibraucht: (v) => idee((e) => { e.braucht = e.braucht.includes(v) ? e.braucht.filter((x) => x !== v) : [...e.braucht, v]; }),
  idirekt: (v) => idee((e) => { e.direkt = !!v; }),
  iclip: () => idee((e) => { e.clipJeDeck = !e.clipJeDeck; }), iziel: (v) => idee((e) => { e.ziel = Math.max(1, Math.min(60, e.ziel + +v)); }),
  sart: (v) => { s.sText = document.getElementById("sneu").value; s.sArt = v; zeichne(); document.getElementById("sneu").focus(); },
  rauf: (nr) => ruecke(nr, -1), runter: (nr) => ruecke(nr, 1),
  mischen: () => sortiere(W.gemischt(s.werk)), folgezurueck: () => { const z = s.zuvor; s.zuvor = null; sortiere(z.liste, false); },
  folge: () => (s.schritt === "bauen" ? bau(async () => { s.folge = true; }) : (s.folge = true, s.rolle = null, zeichne())), folgefertig: () => { s.folge = false; zeichne(); },
  raussammeln: (nr) => { if (confirm("Diese Frage aus dem Deck nehmen? Die Frage selbst bleibt gespeichert.")) tue("Speichere …", async () => { await W.herausnehmen(s.werk, nr); if (s.nr === nr) s.nr = s.werk.block.fragen[0] || null; }); },
  ausdateien: () => ausDateien(),
  anarthur: () => { if (!s.kannArthur) { s.fehler = "Dafür bitte die App einmal beenden (⌘Q) und neu öffnen. Die neue Version ist schon installiert."; return zeichne(); } if (s.werk.block.arthur?.datei && !confirm("Neuen Auftrag an Arthur geben? Das bisherige Ergebnis bleibt an den Fragen stehen, bis Arthur neu geantwortet hat.")) return; tue(s.arthurAuto ? "Beauftrage Arthur …" : "Lege den Auftrag ab …", async () => { await W.anArthur(s.werk, { auto: s.arthurAuto, direkt: s.arthurAuto && s.arthurDirekt }); if (s.arthurAuto) await arthurLos(); }); },
  arthurlos: () => tue("Starte Arthur …", arthurLos),
  liesarthur: () => tue("Lese Arthurs Ergebnis …", async () => { const r = await W.liesArthur(s.werk); s.hinweis = r ? [`Eingelesen: ${r.ok} in Ordnung, ${r.hinweise} mit Hinweis.`, r.geaendert.length ? `${r.geaendert.length} ${r.geaendert.length === 1 ? "Frage wurde" : "Fragen wurden"} seit dem Auftrag geändert und nicht übernommen.` : "", r.neu ? `Arthur schlägt ${r.neu} neue ${r.neu === 1 ? "Frage" : "Fragen"} vor.` : ""].filter(Boolean).join(" ") : "Arthurs Ergebnis ist noch nicht da."; }),
  satzkopie: () => { navigator.clipboard?.writeText(satzArthur(s.werk.block.arthur)).then(() => { s.hinweis = "Satz kopiert. In Arthurs Chat mit ⌘V einfügen."; zeichne(); }, () => { s.fehler = "Kopieren ging nicht. Bitte den Satz markieren und mit ⌘C kopieren."; zeichne(); }); },
  arthurja: (nr) => {
    // Beim Ändern: Vorschlag nur in die Felder schreiben, gespeichert wird mit „Speichern“
    if (s.edit) { liesFelder(); Object.assign(s.edit, frage().pruefung.arthur?.vorschlag || {}); return zeichne(); }
    return tue("Übernehme Arthurs Vorschlag …", async () => { const neu = await W.uebernimmArthur(s.werk, nr); if (s.nr === nr) s.nr = neu; });
  },
  arthurhinweis: () => {
    const h = frage().pruefung.arthur?.hinweis || "", dazu = (alt) => [String(alt || "").trim(), h].filter(Boolean).join("\n");
    if (s.edit) { liesFelder(); s.edit.stichworte = dazu(s.edit.stichworte); return zeichne(); }
    return tue("Übernehme den Hinweis …", async () => { const f = frage(); await W.aendereFrage(s.werk, s.nr, { moderation: { ...f.moderation, stichworte: dazu(f.moderation?.stichworte) } }); });
  },
  arthurerledigt: () => { if (s.edit) liesFelder(); return tue("Speichere …", () => W.merkeArthur(s.werk, s.nr, { erledigt: new Date().toISOString() })); },
  arthurwieder: () => { if (s.edit) liesFelder(); return tue("Speichere …", () => W.merkeArthur(s.werk, s.nr, { erledigt: null })); },
  anarthurhand: () => tue("Lege den Auftrag ab …", () => W.anArthur(s.werk, { auto: false })),
  arthurneu: (i) => tue("Lege die Frage an …", async () => { await W.neuVonArthur(s.werk, +i); s.hinweis = "Die Frage steht jetzt am Ende des Decks."; }),
  zurpruefung: (nr) => (s.flow === "neu" ? tue("Öffne …", async () => { await gehe("check"); s.nr = nr; }) : (Object.assign(s, { folge: false, schritt: "check", nr, rolle: null, edit: null, fehler: "", hinweis: "" }), zeichne())),
  neufrage: () => (s.schritt === "bauen" ? bau(neueFrage) : tue("Lege an …", async () => { await neueFrage(); await oeffneEdit(); })),
  bauraus: () => { if (confirm("Diese Frage aus dem Deck nehmen? Die Frage selbst bleibt gespeichert.")) tue("Speichere …", async () => { const i = s.werk.block.fragen.indexOf(s.nr); await W.herausnehmen(s.werk, s.nr); s.nr = s.werk.block.fragen[Math.min(i, s.werk.block.fragen.length - 1)] || null; s.rolle = null; await oeffneEdit(); }); },
  loeschen: (pfad) => loeschen(pfad), zurueckholen: (o) => tue("Hole zurück …", async () => { await W.holeZurueck(o); await ladeStart(); s.hinweis = "Das Deck ist wieder da."; }),
  bauweiter: () => bau(async () => { const nrs = s.werk.block.fragen, i = nrs.indexOf(s.nr), rund = [...nrs.slice(i + 1), ...nrs.slice(0, i)], offen = rund.find((nr) => maengel(s.werk.fragen.get(nr).f).length); if (!offen && i === nrs.length - 1 && direkt() && !maengel(frage()).length) return neueFrage(); s.nr = offen || nrs[i + 1] || s.nr; }),
  zurfrage: (nr) => tue("Öffne …", async () => { s.nr = nr; await gehe("bauen"); }),
  zurueck: () => {
    const F = folge(), z = F[F.findIndex(([k]) => k === s.schritt) - 1]?.[0];
    if (!z) return A.home();
    if (z === "pick") return A.pruefen();
    if (s.flow === "neu") return s.schritt === "bauen" ? bau(() => gehe(z)) : tue("Speichere …", () => gehe(z));
    Object.assign(s, { folge: false, schritt: z, rolle: null, edit: null, fehler: "", hinweis: "" }); zeichne();
  },
  weiter: () => {
    if (s.schritt === "pick") { const a = s.auswahl.find((x) => x.path === s.wahl); return tue("Lese ein …", async () => { if (a.schon) return oeffneWerk(a.schon.pfad); await ladeNeu(a); s.schritt = "material"; }); }
    if (s.schritt === "idee") { liesIdee(); return tue("Lege an …", ideeFertig); }
    if (s.schritt === "material" && s.neu) return tue("Übernehme das Deck …", uebernimm);
    if (s.schritt === "release") return tue("Prüfe alle Dateien und gebe frei …", async () => { await W.gibBlockFrei(s.werk); });
    const F = folge(), n = F[F.findIndex(([k]) => k === s.schritt) + 1][0];
    if (s.flow === "neu") return s.schritt === "bauen" ? bau(() => gehe(n)) : tue("Speichere …", () => gehe(n));
    Object.assign(s, { folge: false, schritt: n, rolle: null, edit: null, fehler: "", hinweis: "" }); zeichne();
  },
  bedarf: (r) => { merkeName(); const n = s.neu, an = n.bedarf.every((b) => b.includes(r)); n.bedarf = n.bedarf.map((b) => (an ? b.filter((x) => x !== r) : [...new Set([...b, r])])); zeichne(); },
  gemeinsam: (k) => { merkeName(); s.neu.doppelt[k].wahl = true; zeichne(); }, eigene: (k) => { merkeName(); s.neu.doppelt[k].wahl = false; zeichne(); },
  frage: (nr) => { if (s.schritt === "bauen") return bau(async () => { s.nr = nr; }); Object.assign(s, { nr, rolle: null, edit: null, fehler: "", hinweis: "" }); zeichne(); },
  zeige: (r) => { if (s.edit) liesFelder(); if (s.rolle === r) { s.rolle = null; return zeichne(); } const mitBild = s.schritt === "check" && !istM(r) && W.datei(s.werk, s.nr, r)?.path === null; s.gesehen = false; if (!mitBild) { s.rolle = r; return zeichne(); } return tue("Lade Bild …", async () => { s.bild = await W.altesBild(s.werk, s.nr); s.rolle = r; }); },
  passt: () => { if (s.edit) liesFelder(); const r = s.rolle; if (!s.gesehen) return; return tue("Kopiere und vergleiche …", async () => { if (istM(r)) { await W.bestaetigeFilm(s.werk, r, W.filmDatei(s.werk, r).path); s.rolle = null; return; } if (r in W.RUNDE) { await W.bestaetigeRunde(s.werk, r, W.rundenDatei(s.werk, r).path); s.rolle = null; return; } await W.bestaetige(s.werk, s.nr, r, W.datei(s.werk, s.nr, r).path); const f = frage(), next = W.rollen(f).find((x) => !f.medien[x] && W.datei(s.werk, s.nr, x)); s.rolle = null; s.gesehen = false; if (next && next !== "bild") s.rolle = next; }); },
  suche: (r) => { if (s.edit) liesFelder(); return waehle(r); },
  ok: () => tue("Speichere …", async () => { await W.gibFrageFrei(s.werk, s.nr); naechste(); }),
  spaeter: () => { naechste(); zeichne(); },
  raus: () => { if (confirm("Diese Frage aus dem Deck nehmen? Die Frage selbst bleibt gespeichert.")) tue("Speichere …", async () => { const nrs = s.werk.block.fragen, i = nrs.indexOf(s.nr); await W.herausnehmen(s.werk, s.nr); s.nr = s.werk.block.fragen[Math.min(i, s.werk.block.fragen.length - 1)]; s.rolle = null; }); },
  edit: () => tue("Öffne …", oeffneEdit),
  verwerfen: () => { s.edit = null; zeichne(); },
  wo: (v) => feld(() => { s.edit.wo = v; }), art: (v) => feld(() => { const e = s.edit; if (v !== e.art) { e.art = v; e.richtig = null; if ((v === "multiplechoice" || v === "reihenfolge") && e.antworten.length < 2) e.antworten = [...e.antworten, "", ""].slice(0, 2); } }),
  richtig: (k) => feld(() => { s.edit.richtig = +k; }), antneu: () => feld(() => s.edit.antworten.push("")),
  antweg: (k) => feld(() => { const e = s.edit; e.antworten.splice(+k, 1); if (e.richtig === +k) e.richtig = null; else if (e.richtig > +k) e.richtig--; }),
  braucht: (r) => { feld(() => { const b = s.edit.braucht; s.edit.braucht = b.includes(r) ? b.filter((x) => x !== r) : [...b, r]; }); if (s.schritt === "bauen") bau(async () => {}); },
  filmfuer: (m) => feld(() => { s.edit.film = m || null; }),
  deckclip: () => { merkeName(); const n = s.neu; if (n.deckClips) { n.gemerkt = n.deckClips; n.deckClips = null; } else n.deckClips = n.gemerkt || []; zeichne(); },
  clipweg: (m) => { if (confirm("Diesen Clip aus dem Deck nehmen? Die Datei und ihre Nummer bleiben bestehen.")) tue("Speichere …", async () => { await W.entferneFilm(s.werk, m); s.rolle = null; }); },
  sichern: () => { liesFelder(); return tue("Speichere …", sichern); },
  zufragen: () => { Object.assign(s, { schritt: "check", rolle: null }); zeichne(); },
  ausclip: () => {
    if (!confirm("Für jede Frage ohne Auflösung nehme ich das letzte Bild ihres Clips.\nDie Freigabe des Decks fällt dabei; Du siehst Dir die Bilder beim Prüfen an und bestätigst sie.")) return;
    return tue("Hole die letzten Bilder aus den Clips …", async () => {
      const r = await W.aufloesungenAusClips(s.werk, (n, z) => { s.busy = `Hole Bild ${n} von ${z} …`; zeichne(); });
      s.werk = await W.oeffne(s.werk.pfad); s.bloecke = (await W.alleBloecke()).liste;
      if (r.fehler.length) throw new Error(`${r.n} Bilder vorgeschlagen, bei diesen ging es nicht:\n${r.fehler.join("\n")}`);
      s.hinweis = `${r.n} Auflösungsbilder vorgeschlagen. Beim Prüfen ansehen und bestätigen.`;
    });
  },
  tasche: () => { const v = document.getElementById("tasche").value; return tue("Speichere …", () => W.setzeTasche(s.werk, v)); },
  modrunde: () => { const m = {}; app.querySelectorAll("[data-mod]").forEach((t) => { m[t.dataset.mod] = t.value; }); return tue("Speichere …", async () => { await W.aendereBlock(s.werk, { moderation: m }); s.hinweis = "Moderation gespeichert."; }); },
};
async function oeffneEdit() { if (!s.nr) { s.edit = null; return; } const f = frage(); s.rolle = null; s.edit = { art: f.art, text: f.text, antworten: [...f.antworten], richtig: f.richtig, loesung: f.loesung, buchstabe: f.art === "buchstabe" ? f.richtig || "" : "", einheit: f.einheit, zusatz: f.zusatz, film: f.film, braucht: [...f.braucht], ...f.moderation, schlagwoerter: f.schlagwoerter.join(", "), geteilt: (await W.verwendet(s.nr)).length, wo: "ueberall" }; }
/** Schritt wechseln und im Deck merken, damit Weitermachen dort beginnt. */
async function gehe(schritt) {
  const w = s.werk, e = w.block.entwurf; if (schritt !== "idee" && e.schritt !== schritt) await W.aendereBlock(w, { entwurf: { ...e, schritt } });
  if (!w.block.fragen.includes(s.nr)) s.nr = w.block.fragen[0] || null;
  Object.assign(s, { schritt, rolle: null, edit: null, folge: false }); if (schritt === "idee") s.idee = { typ: "fest", ...e, liste: [] };
  if (schritt === "bauen") await oeffneEdit();
  scrollTo(0, 0);
}
/** Im Ausarbeiten: erst speichern, dann weiter. */
const bau = (danach) => { if (s.edit) liesFelder(); return tue("Speichere …", async () => { if (s.edit) await sichern(); s.rolle = null; await danach(); if (s.schritt === "bauen") await oeffneEdit(); }); };
function liesIdee() { app.querySelectorAll("[data-i]").forEach((t) => { s.idee[t.dataset.i] = t.value; }); }
function idee(f) { liesIdee(); s.fehler = ""; f(s.idee); zeichne(); }
const naechstesDeck = (e) => { const d = e.liste.find((x) => x.name === e.sq)?.decks || []; let n = d.length + 1; while (d.some((x) => norm(x) === norm("Deck " + n))) n++; return e.sq ? "Deck " + n : ""; };
/** Fragearten und Medien wie im Steckbrief vorschlagen. */
function vorbelegen(e) {
  const g = e.liste.find((x) => x.name === e.sq)?.g; if (!g) return;
  if (!e.arten.length) e.arten = g.mechanik.includes("Buzzin") && g.mechanik.length === 1 ? ["buzzin"] : g.mechanik.includes("Nearest Wins") && g.mechanik.length === 1 ? ["nearest"] : [];
  if (!e.braucht.length) e.braucht = { Film: ["clip"], Ton: ["ton"], Bild: ["bild"] }[g.medien] || [];
}
async function ideeFertig() {
  const e = s.idee, felder = { idee: e.idee.trim(), arten: e.arten, ziel: e.ziel, braucht: e.braucht, direkt: !!e.direkt };
  if (s.werk) { await W.aendereBlock(s.werk, { entwurf: { ...s.werk.block.entwurf, ...felder } }); return gehe(e.direkt ? "bauen" : "sammeln"); }
  const sq = (e.typ === "neu" ? e.sqName : e.sq).trim(); if (!sq) throw new Error(e.typ === "neu" ? "Bitte das SQUIZZZzZ benennen." : "Bitte ein SQUIZZZzZ wählen."); if (!e.name.trim()) throw new Error("Bitte das Deck benennen.");
  const x = e.liste.find((y) => norm(y.name) === norm(sq));
  if (e.typ === "neu" && x) throw new Error("Dieses SQUIZZZzZ gibt es schon. Wähle dafür „Neues Deck“.");
  if (x?.decks.some((d) => norm(d) === norm(e.name))) throw new Error("Ein Deck mit diesem Namen gibt es schon.");
  const g = x?.g, pfad = await W.neuesDeck({ squizzzzz: sq, neu: e.typ === "neu", name: e.name, ...felder, clipJeDeck: e.clipJeDeck, spielInfo: { steckbrief: g?.id, titelbild: g?.titelbild, erklaerfilm: g?.erklaerfilm, tasche: g?.tasche } });
  await oeffneWerk(pfad, e.direkt ? "bauen" : "sammeln");
}
/** Frage ohne Text, Lösung, Antworten und Dateien. */
function leer(nr) { const w = s.werk, f = w.fragen.get(nr).f; return !f.text && !f.loesung && !f.antworten.some((a) => a) && !Object.keys(f.medien).length && !Object.keys(w.block.vorschlag?.[nr] || {}).length; }
/** Clips markieren, je Clip eine Frage mit der Lösung aus dem Dateinamen. Ganz leere Fragen nimmt der Import heraus. */
async function ausDateien() {
  if (s.edit) liesFelder();
  const pfade = await waehleDatei({ titel: "Clips markieren: je Clip eine Frage", start: s.ausOrdner || s.werk.block.quelle?.datei.split("/").slice(0, -1).join("/") || "00 Fragensammlung", re: W.ROLLE_ART.clip, mehrere: true });
  if (!pfade?.length) return;
  s.ausOrdner = pfade[0].split("/").slice(0, -1).join("/");
  return bau(async () => {
    const w = s.werk, art = (s.nr && frage().art) || w.block.entwurf?.arten[0] || "buzzin";
    for (const nr of w.block.fragen.filter(leer)) await W.herausnehmen(w, nr);
    const r = await W.ausDateien(w, pfade, art);
    s.nr = r.neu[0] || w.block.fragen.find((nr) => nr === s.nr) || w.block.fragen[0] || null;
    s.hinweis = [r.neu.length ? `${r.neu.length} ${r.neu.length === 1 ? "Frage" : "Fragen"} angelegt. Die Lösung steht jeweils aus dem Dateinamen drin; Tippfehler bitte in der Frage korrigieren. Die Clips bestätigst Du beim Prüfen.` : "", r.doppelt.length ? `${r.doppelt.length === 1 ? "Ein Clip war" : r.doppelt.length + " Clips waren"} schon im Deck und ${r.doppelt.length === 1 ? "wurde" : "wurden"} übersprungen.` : ""].filter(Boolean).join(" ");
  });
}
/** Leere Frage anlegen und öffnen; Frageart wie bei der letzten Frage. Gibt es schon eine ganz leere, wird sie geöffnet. */
async function neueFrage() {
  const w = s.werk, leere = w.block.fragen.find(leer);
  const letzte = s.nr ? frage().art : null;
  s.nr = leere || await W.ergaenzeFrage(w, { art: letzte || w.block.entwurf?.arten[0] || "buzzin" }); s.rolle = null; scrollTo(0, 0);
}
/** Deck löschen: nachfragen, was mitgeht, dann in den Papierkorb. */
async function loeschen(pfad) {
  if (!s.kannLoeschen) { s.fehler = "Dafür bitte die App einmal beenden (⌘Q) und neu öffnen. Die neue Version ist schon installiert."; return zeichne(); }
  let p, abende = [];
  await tue("Sehe nach …", async () => { p = await W.loeschPlan(pfad); const st = await W.stand(p.deck.spiel); abende = (await ladeAbende()).liste.filter((x) => x.abend.blocks.some((b) => b.deckKey === "b:" + pfad || (b.title === (st?.name || p.deck.spiel) && b.deck === p.deck.block.name))).map((x) => x.abend.name); });
  if (!p) return;
  const dlg = document.createElement("dialog"), n = p.fragen; document.body.append(dlg);
  dlg.innerHTML = `<h2>Deck löschen?</h2><dl class="wer"><dt>SQUIZZZzZ</dt><dd>${esc(p.deck.spiel)}</dd><dt>Deck</dt><dd>${esc(p.deck.block.name)}</dd></dl><p class="help">${n} ${n === 1 ? "Frage" : "Fragen"} und die kopierten Dateien gehen mit in den Papierkorb. Du kannst das Deck von der Übersicht aus zurückholen.${p.bleiben.length ? p.bleiben.length === 1 ? " Eine Frage bleibt, weil sie auch in einem anderen Deck steckt." : ` ${p.bleiben.length} Fragen bleiben, weil sie auch in anderen Decks stecken.` : ""}${p.deck.block.quelle ? " Das alte Deck in der Fragensammlung bleibt liegen, erscheint aber nicht mehr in der Auswahl." : ""}</p>${p.deck.block.freigabe ? `<p class="warn">Das Deck ist freigegeben.</p>` : ""}${abende.length ? `<p class="warn">Eingeplant in: ${esc(abende.join(", "))}</p>` : ""}<div class="row"><button type="button" class="prim" data-ja>Deck löschen</button><button type="button" class="quiet f" data-nein autofocus>Abbrechen</button></div>`;
  dlg.addEventListener("click", (ev) => { if (ev.target.closest("[data-nein]")) dlg.close(); if (ev.target.closest("[data-ja]")) { dlg.close(); tue("Verschiebe in den Papierkorb …", async () => { await W.loescheDeck(pfad); Object.assign(s, { ansicht: "home", werk: null, edit: null, rolle: null }); await ladeStart(); s.hinweis = `„${p.deck.block.name}“ liegt im Papierkorb. Unter „Gelöschte Decks“ kannst Du es zurückholen.`; }); } });
  dlg.addEventListener("close", () => dlg.remove()); dlg.showModal();
}
/** Reihenfolge speichern, ohne die Liste mit einer Meldung zu verschieben. merken = für „Rückgängig“. */
async function sortiere(liste, merken = true) {
  if (ende) return; ende = true; const vorher = [...s.werk.block.fragen], feld = document.getElementById("sneu"); if (feld) s.sText = feld.value; s.fehler = "";
  try { await W.ordne(s.werk, liste); if (merken && liste.some((nr, i) => nr !== vorher[i])) s.zuvor = { pfad: s.werk.pfad, liste: vorher }; }
  catch (e) { s.fehler = e.message || String(e); if (e.code === "konflikt") try { s.werk = await W.oeffne(s.werk.pfad); } catch {} }
  ende = false; zeichne();
}
function ruecke(nr, d) { const l = [...s.werk.block.fragen], i = l.indexOf(nr), j = i + d; if (j < 0 || j >= l.length) return; [l[i], l[j]] = [l[j], l[i]]; return sortiere(l); }
// Ziehen: Linie zeigt, wo die Frage landet (obere Hälfte = davor, untere = danach)
let zieh = null;
const ziel = (ev) => { const el = ev.target.closest?.(".zieh"); if (!el) return null; const r = el.getBoundingClientRect(); return { el, nach: ev.clientY > r.top + r.height / 2 }; };
const linieWeg = () => app.querySelectorAll(".davor,.danach").forEach((x) => x.classList.remove("davor", "danach"));
const ZIEHEN = {
  dragstart: (ev) => { const el = ev.target.closest?.(".zieh"); if (!el || ende) return; zieh = el.dataset.nr; ev.dataTransfer.effectAllowed = "move"; ev.dataTransfer.setData("text/plain", zieh); el.classList.add("gezogen"); },
  dragover: (ev) => { if (!zieh) return; const z = ziel(ev); if (!z) return; ev.preventDefault(); linieWeg(); z.el.classList.add(z.nach ? "danach" : "davor"); },
  drop: (ev) => { const z = ziel(ev), nr = zieh; zieh = null; linieWeg(); if (!nr || !z) return; ev.preventDefault(); const z0 = z.el.dataset.nr; if (z0 === nr) return; const l = s.werk.block.fragen.filter((x) => x !== nr); l.splice(l.indexOf(z0) + (z.nach ? 1 : 0), 0, nr); sortiere(l); },
  dragend: () => { zieh = null; linieWeg(); app.querySelectorAll(".gezogen").forEach((x) => x.classList.remove("gezogen")); },
};
const inArbeit = () => s.schritt === "bauen" && !!s.edit && !!s.werk;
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
  // Neue Decks: Auflösungsbilder gleich aus den Clips vorschlagen, wo keine dabei sind
  if (s.kannClipBild) { const w = await W.oeffne(pfad); if (W.ohneAufloesung(w).length) { const r = await W.aufloesungenAusClips(w); if (r.fehler.length) s.fehler = r.fehler.join("\n"); } }
  await oeffneWerk(pfad, "arthur");
}
function ausEdit() {
  const e = s.edit, mc = e.art === "multiplechoice", opt = mc || e.art === "reihenfolge", antworten = opt ? e.antworten.map((a) => a.trim()) : [];
  const zahl = () => { const t = e.loesung.replace(/\s/g, "").replace(",", "."); return t !== "" && Number.isFinite(+t) ? +t : null; };
  const richtig = mc ? (antworten[e.richtig] ? e.richtig : null) : e.art === "buchstabe" ? (/^\p{L}$/u.test(e.buchstabe.trim()) ? e.buchstabe.trim().toUpperCase() : null) : e.art === "zahl" || e.art === "nearest" ? zahl() : null;
  const neu = { art: e.art, text: e.text.trim(), antworten, richtig, loesung: mc ? antworten[richtig] || "" : opt ? antworten.join(" → ") : e.loesung.trim(), zusatz: e.zusatz.trim(), einheit: e.art === "zahl" || e.art === "nearest" ? e.einheit.trim() : "", braucht: e.braucht, film: e.film || null,
    moderation: { vorlesen: e.vorlesen, stichworte: e.stichworte, aussprache: e.aussprache, wissen: e.wissen }, schlagwoerter: e.schlagwoerter.split(",").map((x) => x.trim()).filter(Boolean) };
  return neu;
}
async function sichern() { s.nr = await W.aendereFrage(s.werk, s.nr, ausEdit(), s.edit.wo); s.edit = null; }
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
  const absenden = (ev) => { ev.preventDefault(); if (ende) return; const f = document.getElementById("sneu"), text = f.value.trim(); if (!text) return f.focus(); const arten = s.werk.block.entwurf.arten.length ? s.werk.block.entwurf.arten : Object.keys(ART_NAME), art = arten.includes(s.sArt) ? s.sArt : arten[0]; s.sText = text; tue("Speichere …", async () => { await W.ergaenzeFrage(s.werk, { text, art }); s.sText = ""; }).then(() => document.getElementById("sneu")?.focus()); };
  // ⌘↩ im Textfeld fügt hinzu
  const taste = (ev) => { if (ev.target.id === "sneu" && ev.key === "Enter" && (ev.metaKey || ev.ctrlKey)) absenden(ev); };
  const wechsel = (ev) => { if (ev.target.dataset.i === "sq") idee((e) => { if (!e.name.trim() || /^Deck \d+$/.test(e.name)) e.name = naechstesDeck(e); vorbelegen(e); }); };
  app.addEventListener("submit", absenden); app.addEventListener("keydown", taste); app.addEventListener("change", wechsel);
  for (const [n, f] of Object.entries(ZIEHEN)) el.addEventListener(n, f);
  app.addEventListener("click", klick); app.addEventListener("input", tippen);
  zeichne();
  if (isMac() && !s.bloecke) tue("Lade …", ladeStart);
  const uhr = setInterval(arthurPruefen, 3000);
  return () => { clearInterval(uhr); if (inArbeit() && !ende && app.querySelector("[data-e]")) { liesFelder(); tue("Speichere …", async () => { await sichern(); await oeffneEdit(); }); } for (const [n, f] of Object.entries(ZIEHEN)) el.removeEventListener(n, f); el.removeEventListener("submit", absenden); el.removeEventListener("keydown", taste); el.removeEventListener("change", wechsel); app.removeEventListener("click", klick); app.removeEventListener("input", tippen); s.rolle = null; app = document.createElement("div"); };
}
