// Fragenmanager, Oberfläche (F3): vorhandenes Deck prüfen und freigeben. Logik steht in fragen-werk.js.
import { isMac, mac, readText, mediaUrl } from "./mac.js?v=202612281904";
import { parseGames, deckLabel, taschen } from "./games.js?v=202612281904";
import { kopf } from "./kopf.js?v=202612281904";
import { findeRunden } from "./fragen-ablage.js?v=202612281904";
import { anfangsbuchstabe, einBuchstabe, leseRunde, maengel, ART_NAME, norm } from "./fragen.js?v=202612281904";
import { setzeOrdner, NEU } from "./ordner.js?v=202612281904";
import * as N from "./notes-werk.js?v=202612281904";
import { waehleDatei } from "./dateiwahl.js?v=202612281904";
import { abende as ladeAbende } from "./abend-werk.js?v=202612281904";
import * as W from "./fragen-werk.js?v=202612281904";

let app;
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const tag = (iso) => (iso ? new Date(iso).toLocaleDateString("de-DE") : "");
const SCHRITTE = [["pick", "Deck wählen"], ["spiel", "SQUIZZZzZ"], ["material", "Vollständigkeit"], ["arthur", "Arthur prüft vor"], ["check", "Fragen prüfen"], ["release", "Freigeben"]];

const SCHRITTE_NEU = [["idee", "Idee"], ["sammeln", "Sammeln"], ["bauen", "Ausarbeiten"], ["spiel", "SQUIZZZzZ"], ["material", "Vollständigkeit"], ["arthur", "Arthur prüft vor"], ["check", "Fragen prüfen"], ["release", "Freigeben"]];
const SCHRITTE_STELL = [["stell", "Zusammenstellen"], ...SCHRITTE.slice(1)];
const direkt = () => !!(s.werk?.block.entwurf?.direkt ?? s.idee?.direkt);
const folge = () => (s.flow === "neu" ? SCHRITTE_NEU.filter(([k]) => k !== "sammeln" || !direkt()) : s.flow === "stell" ? SCHRITTE_STELL : SCHRITTE);
/** Titel einer Frage in Listen: Text, sonst Lösung. */
const titel = (f) => f.text || f.loesung || "(noch leer)";
const BRAUCHT = { clip: "Clip je Frage", aufloesung: "Auflösung je Frage", bild: "Bild je Frage", ton: "Ton je Frage" };

const s = { flow: "pruefen", idee: null, stell: null, ansicht: "home", schritt: "pick", fehler: "", hinweis: "", busy: "", bloecke: null, wahl: null, suche: "", neu: null, werk: null, nr: null, rolle: null, gesehen: new Set(), edit: null, such: null, pick: null, pos: {}, fenster: null, gross: null, frag: new Map(), fragOffen: false, fragText: "", tEdit: null, tascheEdit: false, altBild: null };
let ende = false;   // verhindert Doppelklicks, solange etwas läuft

/** Etwas Längeres ausführen: Anzeige, Fehler abfangen, danach neu zeichnen. */
async function tue(text, work) {
  if (ende) return; if (s.schritt === "check") liesFelder(); ende = true; s.busy = text; s.fehler = ""; s.hinweis = ""; zeichne();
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
  await ladeNotes();
  const { liste, fehler } = await W.alleBloecke();
  s.bloecke = liste; s.korb = info.trash ? await W.papierkorb() : []; s.kannLoeschen = !!info.trash; s.kannArthur = !!info.arthur; s.arthurDirekt = !!info.arthurDirekt; s.kannUmbenennen = !!info.umbenennen; s.kannClipBild = !!info.clipBild; s.kannClipStelle = !!info.clipStelle; s.kannArthurFrage = !!info.arthurBilder && !!info.arthurAuto; s.arthurAuto = !!info.arthurAuto; s.kannFilmJe = !!info.filmJe; if (fehler.length) s.fehler = "Nicht lesbar: " + fehler.map((f) => `${f.pfad} (${f.grund})`).join(", ");
}
/** Spiel-Notes (Steckbriefe) frisch lesen: Taschen, Spielerklärung. */
async function ladeNotes() {
  s.notes = (await mac("sqNotes").catch(() => ({ notes: [] }))).notes || [];
  s.spiele = parseGames(s.notes).games; s.taschen = taschen(s.spiele);
  if (s.werk || s.neu) await bestimmeArten();
}
/** Spielarten dieses SQUIZZZzZes (Note und Decks in der App). Mehr als eine: Erklärfilm und Text je Spielart (Martin, 27.12.2026). */
async function bestimmeArten() {
  const da = await W.spielarten(s.werk ? s.werk.spiel : W.sichererName(s.neu.a.spiel));
  for (const [k, n] of Object.entries(W.SPIELARTEN)) if (spielG()?.mechanik.includes(n)) da.add(k);
  if (jetztArt()) da.add(jetztArt());
  s.arten = Object.keys(W.SPIELARTEN).filter((k) => da.has(k));
  if (s.werk && s.arten.length > 1) await W.setzeFilmJe(s.werk);
}
const jetztArt = () => (s.werk ? W.spielart(s.werk) : W.artZu(s.neu?.runde.fragen[0]?.frage.art));
/** Gibt es Erklärfilm und Text je Spielart? */
const jeArt = () => !!jetztArt() && (s.werk ? !!s.werk.spielInfo.filmJe : !!s.neu?.fest?.filmJe || (s.arten || []).length > 1);
/** Der Erklärfilm, der zum Deck gehört, und alle Zeilen auf der Seite „SQUIZZZzZ“ (der eigene zuerst). */
const filmKey = () => (jeArt() ? "erklaerfilm_" + jetztArt() : "erklaerfilm");
const filmKeys = () => (jeArt() ? [filmKey(), ...(s.arten || []).filter((a) => a !== jetztArt()).map((a) => "erklaerfilm_" + a)] : ["erklaerfilm"]);
async function ladeAuswahl() {
  const [{ dateien, fehler }, notes] = [await findeRunden((n) => { const el = document.getElementById("busy"); if (el) el.textContent = `Suche Rundendateien … ${n}`; }), await mac("sqNotes").catch(() => ({ notes: [] }))];
  const spiele = parseGames(notes.notes).games, nfc = (x) => x.normalize("NFC");
  const weg = new Set((await W.ausgeblendet()).map(nfc));
  const alle = dateien.map((path) => {
    const name = path.split("/").pop(), ordner = path.split("/")[1];
    const g = spiele.find((x) => x.ordner && nfc(path).startsWith(nfc(x.ordner) + "/")), d = g?.decks.find((x) => x.datei && nfc(x.datei) === nfc(name));
    const spiel = g?.name || ordner, deck = d ? deckLabel(g, d) || (g.decks.length > 1 ? `Deck ${d.nr}` : "Deck 1") : name.replace(/\.\w+$/, "");
    return { path, spiel, deck, g, d, titel: `${spiel}, ${deck}` };
  });
  s.auswahl = alle.filter((a) => !weg.has(nfc(a.path))); s.altWeg = alle.filter((a) => weg.has(nfc(a.path)));
  // Gleicher Spiel- und Deckname: Dateiname als Deckname, damit nichts verwechselt wird.
  const zahl = new Map(); for (const a of s.auswahl) zahl.set(norm(a.titel), (zahl.get(norm(a.titel)) || 0) + 1);
  for (const a of s.auswahl) if (zahl.get(norm(a.titel)) > 1) { a.deck = a.path.split("/").pop().replace(/\.(\w+)$/, " $1"); a.titel = `${a.spiel}, ${a.deck}`; }
  for (const a of s.auswahl) a.schon = s.bloecke.find((b) => b.block.quelle && nfc(b.block.quelle.datei) === nfc(a.path));
  for (const a of s.auswahl) if (a.schon) { a.deck = a.schon.block.name; a.titel = `${a.spiel}, ${a.deck}`; }   // im Fragenmanager umbenannt
  // Decks ohne alte Datei (neu entwickelt oder zusammengestellt) gehören auch in die Auswahl
  const nameVon = new Map(); for (const a of alle) nameVon.set(norm(W.sichererName(a.spiel)), a.spiel); for (const a of s.auswahl) if (a.schon) nameVon.set(norm(a.schon.spiel), a.spiel);
  const drin = new Set(s.auswahl.map((a) => a.schon?.pfad));
  for (const b of s.bloecke) if (!drin.has(b.pfad)) {
    if (!nameVon.has(norm(b.spiel))) nameVon.set(norm(b.spiel), (await W.stand(b.spiel))?.name || b.spiel);
    const spiel = nameVon.get(norm(b.spiel)); s.auswahl.push({ path: b.pfad, spiel, deck: b.block.name, schon: b, titel: `${spiel}, ${b.block.name}` });
  }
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
  Object.assign(s, { pick: null, fenster: null, gross: null, fragOffen: false, tEdit: null, tascheEdit: false, altBild: null });
  Object.assign(s, { folge: false, zuvor: null, ansicht: "werk", flow: entwurf ? "neu" : "pruefen", schritt: schritt || (s.werk.block.freigabe ? "release" : entwurf ? entwurf.schritt : "check"), nr: erste || null, rolle: null, edit: null, neu: null, idee: null });
  if (s.notes) await bestimmeArten(); else await ladeNotes();
  // Ist auf der Seite „SQUIZZZzZ“ noch etwas offen (Spielerklärung, Erklärfilm, Titelbild, Tasche), dort anfangen, wenn das Deck schon weiter ist
  if (!schritt && !s.werk.block.freigabe) {
    const F = folge(), iS = F.findIndex(([k]) => k === "spiel"), iJ = F.findIndex(([k]) => k === s.schritt);
    if (iS >= 0 && iJ > iS && spielOffen()) { s.schritt = "spiel"; if (s.flow === "neu") await gehe("spiel"); }
  }
  if (s.schritt === "bauen") await oeffneEdit();
}
/** Auf der Seite „SQUIZZZzZ“ fehlt noch etwas. */
const spielOffen = () => !erklFrei() || [filmKey(), "titelbild"].some((k) => !rundeInfo(k)?.bestaetigt) || !tascheNr();
const frage = () => s.werk.fragen.get(s.nr).f;

// ---------- Zeichnen ----------
function zeichne() {
  if (!isMac()) { app.innerHTML = rahmen(`<main class="mid"><h1>Nur in der Mac-App</h1><p class="help">Der Fragenmanager arbeitet mit den Dateien auf Deinem Mac. Bitte in der Mac-App „SQUIZZZzZ“ öffnen.</p></main>`); return; }
  const scroll = scrollY;
  const offen = new Set([...app.querySelectorAll("details[data-d][open]")].map((d) => d.dataset.d));
  const oben = (s.fehler ? `<div class="err" role="alert">${esc(s.fehler)}</div>` : "") + (s.hinweis ? `<div class="note" style="white-space:pre-line">${esc(s.hinweis)}</div>` : "") + (s.busy ? `<div class="note" id="busy" role="status">${esc(s.busy)}</div>` : "");
  app.innerHTML = rahmen(s.ansicht === "home" ? home(oben) : werk(oben));
  app.querySelectorAll("details[data-d]").forEach((d) => { if (offen.has(d.dataset.d)) d.open = true; });
  scrollTo(0, scroll);
  // Gesehen: Bild geladen bzw. Clip oder Ton einmal gestartet. Erst dann lässt sich eine Datei bestätigen.
  for (const media of app.querySelectorAll("[data-media]")) {
    const key = media.dataset.key;
    const ok = () => {
      if (!key || s.gesehen.has(key)) return; s.gesehen.add(key);
      app.querySelectorAll("[data-wartet]").forEach((b) => { if (b.dataset.wartet === key) b.disabled = false; });
      const h = app.querySelector("#haupt"); if (h && s.schritt === "check") { liesFelder(); h.outerHTML = hauptPruefen(); }
    };
    media.addEventListener(media.tagName === "IMG" ? "load" : "playing", ok);
    media.addEventListener("error", () => { const n = media.closest(".mfeld,.player,.fkarte")?.querySelector(".mfehl"); if (n) n.textContent = "Diese Datei lässt sich hier nicht abspielen oder nicht finden."; });
    if (media.tagName === "IMG" && media.complete && media.naturalWidth) ok();
  }
  verdrahteWahl();
}
const rahmen = (inhalt) => `<div class="page">${kopf("fragen", `<button type="button" class="quiet c" data-a="neulesen" title="Ordner neu einlesen, z. B. nach einem ausgetauschten Bild oder Film">↻ Neu einlesen</button>` + (s.ansicht !== "home" ? `<button type="button" class="quiet c" data-a="home">Zur Übersicht</button>` : ""))}${inhalt}</div>`;

function home(oben) {
  const b = s.bloecke || [], offen = b.filter((x) => !x.block.freigabe), fertig = b.filter((x) => x.block.freigabe);
  const zeile = (x, text) => `<div class="reihe"><button type="button" class="line g3" data-a="oeffne" data-v="${esc(x.pfad)}"><b>${esc(x.spiel)}, ${esc(x.block.name)}</b><span class="muted">${x.block.fragen.length} Fragen</span><span class="${x.block.freigabe ? "muted" : "warn"}">${text}</span></button><button type="button" class="quiet" data-a="loeschen" data-v="${esc(x.pfad)}" aria-label="${esc(x.block.name)} löschen">Löschen</button></div>`;
  return `<main class="mid" style="max-width:none"><h1>Was möchtest Du tun?</h1>${oben}
    <div class="cases">
      <button type="button" class="case" data-a="pruefen" ${s.bloecke ? "" : "disabled"}><b>Vorhandenes Deck prüfen</b><span>Frage für Frage durchgehen, Dateien abgleichen, freigeben.</span></button>
      <button type="button" class="case" data-a="stellen" ${s.bloecke ? "" : "disabled"}><b>Deck neu zusammen­stellen</b><span>Fragen aus einem oder mehreren Decks, auf Wunsch mit anderem Antworttyp.</span></button>
      <button type="button" class="case" data-a="entwickeln" ${s.bloecke ? "" : "disabled"}><b>Neues Deck entwickeln</b><span>Für ein neues oder ein vorhandenes SQUIZZZzZ, von der Idee bis zur Freigabe.</span></button>
    </div>
    ${offen.length ? `<section><h2>Weitermachen</h2>${offen.map((x) => zeile(x, x.block.entwurf ? "in Entwicklung" : "noch nicht freigegeben")).join("")}</section>` : ""}
    ${fertig.length ? `<section><h2>Freigegeben</h2>${fertig.map((x) => zeile(x, "seit " + tag(x.block.freigabe.am))).join("")}</section>` : ""}
    ${s.korb?.length ? `<details><summary>Gelöschte Decks (${s.korb.length})</summary><div>${s.korb.map((k) => `<div class="line" style="grid-template-columns:minmax(0,1fr) auto auto"><b>${esc(k.name)}</b><span class="muted small">gelöscht ${k.am.toLocaleDateString("de-DE")}</span><button type="button" class="quiet rim" data-a="zurueckholen" data-v="${esc(k.ordner)}">Zurückholen</button></div>`).join("")}</div></details>` : ""}</main>`;
}

function werk(oben) {
  const F = folge(), i = F.findIndex(([k]) => k === s.schritt), wer = s.werk ? [s.werk.spielInfo.name, s.werk.block.name] : s.neu ? [s.neu.a.spiel, s.neu.name] : null;
  const T = s.folge && ["check", "bauen"].includes(s.schritt) ? ["Reihenfolge der Fragen", "Mischen, ziehen oder beides. Die Nummern der Fragen und ihre Freigabe bleiben."] : { stell: ["Deck neu zusammenstellen", "Es entsteht ein neues Deck. Die alten Decks und ihre Fragen bleiben, wie sie sind."], idee: ["Was entwickelst Du?", ""], sammeln: ["Fragen sammeln", "Erst einmal nur die Ideen. Ausgearbeitet wird im nächsten Schritt."], bauen: ["Fragen ausarbeiten", "Eine nach der anderen, mit Antworten, Lösung und Medien."], pick: ["Welches Deck willst Du prüfen?", "Alte Decks werden beim Öffnen eingelesen. Die Originale bleiben unverändert."], spiel: ["Das SQUIZZZzZ", "Kommt bei jedem Deck zuerst. " + (jeArt() ? "Titelbild und Tasche gelten für alle Decks, Spielerklärung und Erklärfilm je Spielart." : "Spielerklärung, Erklärfilm, Titelbild und Tasche gelten für alle Decks.")], material: s.flow === "neu" ? ["Was wird noch gebraucht?", "Was noch zu produzieren ist, bleibt hier stehen, bis die Datei da ist."] : ["Ist alles da?", "Die App hat alle Dateien gesucht. Fehlendes kannst Du auch später ergänzen."], arthur: ["Arthur prüft vor", "Arthur prüft Lösungen, Schreibweisen und Fakten. Ändern und freigeben bleibt bei Dir. Du kannst den Schritt auch überspringen."], check: [s.werk?.block.fragen.length && s.werk.block.fragen.every((nr) => W.frei(s.werk.fragen.get(nr).f, s.werk)) ? "Alle Fragen sind freigegeben" : "Stimmt diese Frage?", "Inhalt, Lösung und Medien. Geändertes wird neu geprüft."], release: [s.werk?.block.freigabe ? "Freigegeben" : "Deck freigeben", ""] }[s.schritt];
  // Springen (Martin, 14.12.2026): jeder Schritt außer „Deck wählen“, solange das Deck schon da ist; vor dem Übernehmen nur zurück
  const springbar = (k, key) => key !== "pick" && key !== s.schritt && !s.folge && (s.werk ? !(key === "idee" && !s.werk.block.entwurf) : s.neu ? k < i : false);
  const schritte = `<nav class="steps" aria-label="Schritte">${F.map(([key, n], k) => springbar(k, key) ? `<button type="button" class="${k < i ? "past" : ""}" data-a="springe" data-v="${key}" title="Zu „${n}“ springen">${n}</button>` : `<span class="${k === i ? "cur" : k < i ? "past" : ""}" ${k === i ? 'aria-current="step"' : ""}>${n}</span>`).join("")}</nav>`;
  const inhalt = s.folge && ["check", "bauen"].includes(s.schritt) ? liste(false) + `<div class="row"><button type="button" class="prim big" data-a="folgefertig">Fertig</button></div>` : { stell: stellTeil, idee: ideeTeil, sammeln: sammeln, bauen: bauen, pick: pick, spiel: spielTeil, material: material, arthur: arthurTeil, check: check, release: release }[s.schritt]();
  return `${schritte}<main class="mid fm ${["spiel", "check"].includes(s.schritt) ? "breit" : ""}"><div><h1>${T[0]}</h1>${wer ? `<dl class="wer"><dt>SQUIZZZzZ</dt><dd>${esc(wer[0])}${s.werk && s.kannUmbenennen ? ` <button type="button" class="quiet rim klein" data-a="umbenennen" title="SQUIZZZzZ umbenennen: Ordner, Decks und Spiel-Note">Umbenennen</button>` : ""}</dd><dt>Deck</dt><dd>${esc(wer[1])}${s.werk ? ` <button type="button" class="quiet rim klein" data-a="deckname" title="Deck umbenennen, auch in der Spiel-Note">Umbenennen</button>` : ""}</dd></dl>` : ""}<span class="help">${T[1]}</span></div>${oben}${inhalt}</main>${fuss()}`;
}
function fuss() {
  const w = s.werk, nFrei = w ? w.block.fragen.filter((nr) => W.frei(w.fragen.get(nr).f, w)).length : 0;
  let hint = "", label = "Weiter", off = !!s.busy, extra = "";
  if (s.schritt === "pick") { off ||= !s.wahl; hint = s.wahl ? "" : "Bitte ein Deck wählen"; label = "Weiter: Vollständigkeit"; }
  if (s.schritt === "material") { off ||= !!s.neu && s.neu.doppelt.some((d) => d.wahl === undefined); hint = off && s.neu ? "Bitte die doppelten Fragen entscheiden" : ""; label = s.neu ? "Deck übernehmen" : "Weiter: Arthur"; }
  if (s.schritt === "stell") { const n = stellWahl().length; off ||= !n || !s.stell.name.trim(); hint = !n ? "Bitte Fragen wählen" : !s.stell.name.trim() ? "Bitte das Deck benennen" : `${n} ${n === 1 ? "Frage" : "Fragen"} gewählt`; label = "Deck anlegen"; }
  if (s.schritt === "idee") { label = w ? (direkt() ? "Weiter: Ausarbeiten" : "Weiter: Sammeln") : s.idee?.typ === "neu" ? "SQUIZZZzZ anlegen" : "Deck anlegen"; off ||= !s.idee?.typ; hint = s.idee?.typ ? "" : "Bitte oben wählen"; }
  if (s.schritt === "sammeln") { const z = w.block.fragen.length, ziel = w.block.entwurf.ziel; off ||= !z; hint = `${z} von ${ziel} Fragen`; label = "Weiter: Ausarbeiten"; }
  if (s.schritt === "bauen") { const z = w.block.fragen.filter((nr) => !maengel(w.fragen.get(nr).f).length).length; off ||= !w.block.fragen.length; hint = `${z} von ${w.block.fragen.length} ausgearbeitet`; label = "Weiter: Vollständigkeit"; }
  if (s.schritt === "spiel") {
    const fr = erklFrei(), am = erklAm(); label = fr ? "Weiter: Vollständigkeit" : "Spielerklärung freigeben und weiter"; off ||= !!s.tEdit;
    hint = s.tEdit ? "Erst speichern oder verwerfen" : fr ? (am ? "Freigegeben am " + tag(am) : "Freigegeben") : "Erst freigeben, dann geht es zum Deck";
    extra = `<button type="button" class="quiet f" data-a="textedit" ${s.tEdit || !spielG() || s.busy ? "disabled" : ""}>Text ändern</button>`;
  }
  if (s.schritt === "arthur") {
    const a = w.block.arthur, laeuft = s.arthurLauf?.stand === "laeuft"; label = "Weiter: Fragen prüfen"; off ||= laeuft; hint = laeuft ? "Arthur prüft gerade" : "";
    if (!a?.gelesen) extra = `<button type="button" class="quiet f" data-a="ohnearthur" ${s.busy ? "disabled" : ""}>Ohne Arthur weiter</button>`;
  }
  if (s.schritt === "check") { hint = `${nFrei} von ${w.block.fragen.length} freigegeben`; label = "Weiter: Freigeben"; }
  if (s.schritt === "release") { const o = W.offenBlock(w, aktStand()); off ||= !!o.length || !!w.block.freigabe; hint = w.block.freigabe ? "Freigegeben am " + tag(w.block.freigabe.am) : o.join(", "); label = "Deck freigeben"; }
  return `<footer class="foot"><div><button type="button" class="quiet f" data-a="zurueck" ${s.busy ? "disabled" : ""}>${["pick", "idee", "stell"].includes(s.schritt) ? (s.werk ? "Zur Übersicht" : "Abbrechen") : "Zurück"}</button>${extra}<span class="h">${esc(hint)}</span><button type="button" class="${(s.schritt === "check" && nFrei < w.block.fragen.length) || s.schritt === "bauen" || (s.schritt === "sammeln" && w.block.fragen.length < w.block.entwurf.ziel) ? "quiet f" : "prim big"}" data-a="weiter" ${off ? "disabled" : ""}>${label}</button></div></footer>`;
}

function pick() {
  if (!s.auswahl) return "";
  const q = norm(s.suche), l = s.auswahl.filter((a) => !q || norm(a.titel).includes(q));
  return `<input class="inp" style="max-width:360px" id="suche" value="${esc(s.suche)}" placeholder="SQUIZZZzZ oder Deck suchen" aria-label="SQUIZZZzZ oder Deck suchen">
    <div class="gruppen" id="pickliste">${pickListe(l)}</div>
    ${s.altWeg?.length ? `<details ${s.altWegAuf ? "open" : ""}><summary>Gelöschte alte Decks (${s.altWeg.length})</summary><div>${s.altWeg.map((a) => `<div class="line" style="grid-template-columns:minmax(0,1fr) auto"><b>${esc(a.titel)}</b><button type="button" class="quiet rim" data-a="altzurueck" data-v="${esc(a.path)}">Zurückholen</button></div>`).join("")}</div></details>` : ""}`;
}
/** Erst alles, was noch zu prüfen ist, darunter das Geprüfte (Martin, 28.12.2026). Innen nach SQUIZZZzZ, alphabetisch. */
function pickListe(l) {
  const fertig = (a) => !!a.schon?.block.freigabe, stand = (a) => (fertig(a) ? "geprüft am " + tag(a.schon.block.freigabe.am) : !a.schon ? "noch alt" : a.schon.block.entwurf ? "in Entwicklung" : "in Arbeit");
  const karte = (a) => { const n = a.schon ? a.schon.block.fragen.length : a.d?.fragen; return `<div class="pickr"><button type="button" class="pickb" data-a="wahl" data-v="${esc(a.path)}" data-titel="${esc(a.titel)}" aria-pressed="${s.wahl === a.path}"><b>${esc(a.deck)}</b><span>${[n || a.schon ? `${n} ${+n === 1 ? "Frage" : "Fragen"}` : "", stand(a)].filter(Boolean).join(", ")}</span></button><button type="button" class="quiet" data-a="${a.schon ? "loeschen" : "altweg"}" data-v="${esc(a.schon ? a.schon.pfad : a.path)}" aria-label="${esc(a.titel)} löschen">Löschen</button></div>`; };
  const teil = (titel, k, decks) => {
    if (!decks.length) return "";
    const g = new Map(); for (const a of decks) (g.get(a.spiel) || g.set(a.spiel, []).get(a.spiel)).push(a);
    return `<section class="pteil" data-teil="${k}"><h2>${titel} <span class="muted">${decks.length}</span></h2>${[...g].map(([name, d]) => `<div><h3>${esc(name)}</h3><div class="two">${d.map(karte).join("")}</div></div>`).join("")}</section>`;
  };
  return teil("Noch zu prüfen", "offen", l.filter((a) => !fertig(a))) + teil("Schon geprüft", "fertig", l.filter(fertig)) || `<span class="muted">Nichts gefunden.</span>`;
}

// ---------- Deck neu zusammenstellen (Martin, 28.12.2026) ----------
const ZIEL_TEXT = { "": ["Wie im Original", "Die Fragen bleiben, wie sie sind, auch ihre Freigabe."], buzzin: ["Buzzin", "Wer zuerst buzzert, antwortet laut."], multiplechoice: ["Keypad: Multiple Choice", "Die falschen Antworten schlägt die App aus den Lösungen der anderen gewählten Fragen vor."], buchstabe: ["Keypad: Anfangsbuchstabe", "Die App schlägt den Buchstaben vor, Artikel zählen nicht."], zahl: ["Keypad: Zahl", "Nur Fragen, deren Lösung eine Zahl ist."], nearest: ["Nearest Wins", "Nur Fragen, deren Lösung eine Zahl ist."] };
/** Gewählte Fragen in der Reihenfolge der Decks: [{ pfad, nr, x }]. */
const stellWahl = () => s.stell.decks.flatMap((d) => d.fragen.filter((x) => s.stell.wahl.get(x.nr) === d.pfad).map((x) => ({ pfad: d.pfad, nr: x.nr, x, d })));
/** Warum eine Frage gerade nicht wählbar ist: passt nicht zum Antworttyp oder steckt schon in einer anderen Fassung drin. */
function stellSperre(d, x) {
  const h = W.wandelHindernis(x.f, s.stell.art); if (h) return h;
  if (s.stell.wahl.get(x.nr) === d.pfad) return "";
  return stellWahl().some((y) => y.x.wurzel === x.wurzel) ? "schon gewählt" : "";
}
/** Namensvorschlag, solange Martin keinen eigenen eingetragen hat. */
function stellName() {
  const e = s.stell; if (e.eigen) return;
  const d = [...new Set(stellWahl().map((x) => x.d))], kurz = { buzzin: "Buzz-In", multiplechoice: "Multiple Choice", buchstabe: "Anfangsbuchstabe", zahl: "Zahl", nearest: "Nearest Wins" }[e.art];
  if (d.length !== 1) { e.name = ""; return; }
  const ohne = d[0].name.replace(/\s*\b(buzz-?in|keypad|multiple choice|anfangsbuchstabe|nearest wins)\b/gi, "").trim();
  e.name = kurz ? `${ohne} ${kurz}`.trim() : `${d[0].name} neu`;
  if (e.decks.some((x) => x.spiel === e.sq && norm(x.name) === norm(e.name))) e.name += " 2";
}
function stellTeil() {
  const e = s.stell; if (!e) return "";
  const spiel = new Map(); for (const d of e.decks) (spiel.get(d.spiel) || spiel.set(d.spiel, []).get(d.spiel)).push(d);
  const deck = (d) => {
    const n = d.fragen.filter((x) => e.wahl.get(x.nr) === d.pfad).length, geht = d.fragen.filter((x) => !stellSperre(d, x)).length, arten = [...new Set(d.fragen.map((x) => ART_NAME[x.f.art] || x.f.art))].join(", ");
    return `<div class="stdeck"><details data-d="st:${esc(d.pfad)}"><summary><b>${esc(d.name)}</b><span class="muted small">${d.fragen.length} ${d.fragen.length === 1 ? "Frage" : "Fragen"}, ${esc(arten)}${d.frei ? "" : ", noch nicht geprüft"}</span>${n ? `<span class="ok small">${n} gewählt</span>` : ""}</summary><div class="stfragen">${d.fragen.map((x, i) => { const an = e.wahl.get(x.nr) === d.pfad, zu = stellSperre(d, x); return `<button type="button" class="stf" data-a="stfrage" data-v="${esc(d.pfad)}|${x.nr}" aria-pressed="${an}" ${zu && !an ? "disabled" : ""}><span class="mark ${an ? "ok" : ""}">${an ? "✓" : ""}</span><span><b>${i + 1}. ${esc(titel(x.f))}</b>${x.f.text && x.f.loesung ? `<span class="small muted">Lösung: ${esc(x.f.loesung)}</span>` : ""}</span><span class="small muted">${zu}</span></button>`; }).join("")}</div></details><button type="button" class="quiet rim" data-a="stdeck" data-v="${esc(d.pfad)}" ${n || geht ? "" : "disabled"}>${n && n >= geht ? "Keine nehmen" : "Alle nehmen"}</button></div>`;
  };
  const da = e.decks.filter((d) => d.spiel === e.sq).map((d) => d.name);
  return `<section class="card"><h2>1. Welcher Antworttyp?</h2><div class="chips">${Object.entries(ZIEL_TEXT).map(([k, [n]]) => `<button type="button" class="chip" data-a="stziel" data-v="${k}" aria-pressed="${e.art === k}">${n}</button>`).join("")}</div><span class="help">${ZIEL_TEXT[e.art][1]}</span></section>
    <section class="card"><h2>2. Welche Fragen?</h2><span class="help">Zum Aufklappen auf ein Deck klicken. Alte Decks erscheinen hier, sobald Du sie einmal über „Vorhandenes Deck prüfen“ übernommen hast.</span>${[...spiel].map(([k, d]) => `<div><h3>${esc(e.namen.get(k) || k)}</h3>${d.map(deck).join("")}</div>`).join("") || `<span class="muted">Noch keine Decks mit Fragen.</span>`}</section>
    <section class="card"><h2>3. Wie heißt das neue Deck?</h2><div class="two"><label class="lab">SQUIZZZzZ<select class="inp" id="stsq">${[...e.namen].map(([k, n]) => `<option value="${esc(k)}" ${k === e.sq ? "selected" : ""}>${esc(n)}</option>`).join("")}</select></label><label class="lab">Name des Decks<input class="inp" id="stname" value="${esc(e.name)}"></label></div>${da.length ? `<span class="small muted">Vorhandene Decks: ${esc(da.join(", "))}</span>` : ""}</section>`;
}
/** Nach jeder Wahl: SQUIZZZzZ und Name vorschlagen. */
function stellNeu() { const e = s.stell, w = stellWahl(); if (!e.sqEigen && w.length) e.sq = w[0].d.spiel; stellName(); s.fehler = ""; zeichne(); }

/** Tasche mit Designer, Name, Farbe/Form und Preis. */
function tascheText(nr) {
  if (!nr) return "nicht eingetragen";
  const t = s.taschen?.get(parseInt(nr, 10));
  return t ? [t.designer, t.name, t.farbe, t.preis].filter(Boolean).join(" · ") : `Nr. ${nr}, Angaben fehlen in den Steckbriefen`;
}
const zeileM = (ok, label, text, knoepfe = "", lang = false) => `<div class="line g4"><span class="mark ${ok ? "ok" : ""}">${ok ? "✓" : "!"}</span><b>${label}</b><span class="muted ${lang ? "" : "cut"}" title="${esc(text)}">${esc(text)}</span><span class="btns">${knoepfe}</span></div>`;
// ---------- Seite „SQUIZZZzZ“ (Martin, 14.12.2026): kommt bei jedem Deck zuerst ----------
const inline = (x) => esc(x).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/\[\[(?:[^\]|]*\|)?([^\]|]+)\]\]/g, "$1").replace(/`([^`]+)`/g, "$1");
/** Etwas Markdown aus der Spiel-Note: Absätze, nummerierte und einfache Listen, fett. Kästen werden zu Text. */
function md(text) {
  const out = []; let liste = null;
  const zu = () => { if (liste) { out.push(`</${liste}>`); liste = null; } };
  for (const roh of String(text || "").split("\n")) {
    const z = roh.replace(/^>\s?/, "").replace(/^\[![\w-]+\][-+]?\s*/, "").trimEnd(), ol = /^\s*\d+\.\s+(.*)$/.exec(z), ul = /^\s*[-*]\s+(.*)$/.exec(z);
    if (ol || ul) { const art = ol ? "ol" : "ul"; if (liste !== art) { zu(); out.push(`<${art}>`); liste = art; } out.push(`<li>${inline((ol || ul)[1])}</li>`); continue; }
    zu(); if (z.trim()) out.push(`<p>${inline(z)}</p>`);
  }
  zu(); return out.join("");
}
/** Spiel-Note dieses SQUIZZZzZes (nach Steckbrief-Nummer, sonst nach Namen). */
function spielG() {
  const w = s.werk, id = w ? w.spielInfo?.steckbrief : s.neu?.a.g?.id, name = w ? w.spielInfo?.name || w.spiel : s.neu?.a.spiel;
  return (s.spiele || []).find((g) => (id ? g.id === id : norm(g.name) === norm(name || ""))) || s.neu?.a.g || null;
}
const spielName = () => (s.werk ? s.werk.spielInfo?.name || s.werk.spiel : s.neu?.a.spiel || "");
/** Die Spiel-Note, bei mehreren Spielarten nur mit dem Text zur Spielart dieses Decks. */
const teilG = () => { const g = spielG(), n = W.SPIELARTEN[jetztArt()]; return g && jeArt() ? { ...g, gespielt: N.nurSpielart(g.gespielt, n), ablauf: N.nurSpielart(g.ablauf, n) } : g; };
const aktStand = () => W.erklaerungStand(teilG());
function erklFrei() { const st = aktStand(); if (s.werk) return W.erklaerungFrei(s.werk, st); const n = s.neu; return !!n && (n.erklaerung === st || !!W.erklaerungVon(n.fest, jetztArt(), st)); }
const erklAm = () => (s.neu?.erklaerung ? null : W.erklaerungVon(s.werk ? s.werk.spielInfo : s.neu?.fest, jetztArt(), aktStand())?.am);
/** Titelbild bzw. Erklärfilm: im Werk aus dem Ordner, vor dem Übernehmen aus Martins Wahl, dem Stand oder der Note. */
function rundeInfo(k) {
  if (s.werk) return W.rundenDatei(s.werk, k);
  const n = s.neu, wahl = n.runde?.[k], fest = n.fest?.[k];
  if (wahl) return { path: wahl.path, name: wahl.path.split("/").pop(), bestaetigt: !!wahl.ok, spaeter: true };
  if (fest) return { path: `${NEU}/${W.sichererName(n.a.spiel)}/${fest.datei}`, name: fest.datei, bestaetigt: true };
  const p = n.fest?.vorschlag?.[k] || n.a.g?.[k]; if (p) return { path: p, name: p.split("/").pop(), bestaetigt: false };
  if (k.startsWith("erklaerfilm_")) { const d = rundeInfo("erklaerfilm"); if (d && W.passtZuArt(n.fest, d.path, k)) return { ...d, bestaetigt: false }; }
  return null;
}
function rundeZeile(k) {
  const d = rundeInfo(k), film = k !== "titelbild", fremd = film && k !== filmKey();
  const text = !d ? `<span class="${fremd ? "muted" : "warn"}">fehlt${fremd ? " noch, dieses Deck braucht ihn nicht" : ""}</span>` : d.bestaetigt ? `<span class="muted">${d.spaeter ? "wird beim Übernehmen bestätigt" : "bestätigt"} · ${esc(d.name)}</span>` : `<span class="warn">gefunden, noch nicht bestätigt</span> <span class="muted small">· ${esc(d.name)}</span>`;
  const ansehen = d ? `<button type="button" class="chip" data-a="fenster" data-v="${k}" aria-label="${W.RUNDE[k]} ansehen" title="Ansehen">${film ? "▶" : "🖼"}</button>` : "";
  const tun = !d ? `<button type="button" class="chip ${fremd ? "" : "an"}" data-a="rundewahl" data-v="${k}">Zuordnen</button>` : !d.bestaetigt ? `<button type="button" class="chip an" data-a="fenster" data-v="${k}">Bestätigen</button><button type="button" class="chip" data-a="rundewahl" data-v="${k}">Andere Datei</button>` : `<button type="button" class="chip" data-a="rundewahl" data-v="${k}">Ändern</button>`;
  return `<div class="fzeile"><span class="mark ${d?.bestaetigt ? "ok" : fremd ? "no2" : ""}">${d?.bestaetigt ? "✓" : fremd ? "–" : "!"}</span><b>${W.RUNDE[k]}</b><span class="ftxt">${text}</span><span class="btns">${ansehen}${tun}</span></div>`;
}
const tascheNr = () => (s.werk ? s.werk.spielInfo.tasche : s.neu.tasche !== undefined ? s.neu.tasche : s.neu.fest ? s.neu.fest.tasche : s.neu.a.g?.tasche);
function tascheZeile() {
  const t = tascheNr();
  const tun = s.tascheEdit ? `<span class="small muted">Nr.</span><input class="inp" id="tasche" style="width:90px" aria-label="Nummer der Tasche" value="${esc(t || "")}"><button type="button" class="chip an" data-a="tasche">Speichern</button>` : `<button type="button" class="chip ${t ? "" : "an"}" data-a="tascheedit">${t ? "Ändern" : "Zuordnen"}</button>`;
  return `<div class="fzeile"><span class="mark ${t ? "ok" : ""}">${t ? "✓" : "!"}</span><b>Tasche</b><span class="ftxt muted">${esc(tascheText(t))}</span><span class="btns">${tun}</span></div>`;
}
/** Die Decks dieses SQUIZZZzZes mit ihrem Stand. */
function deckListe() {
  const ordner = s.werk ? s.werk.spiel : W.sichererName(s.neu.a.spiel), jetzt = s.werk ? s.werk.block.name : s.neu.name;
  const z = [...(s.bloecke || []).filter((x) => norm(x.spiel) === norm(ordner)).map((x) => [x.block.name, x.block.freigabe ? `<span class="ok">geprüft</span>` : `<span class="muted">in Arbeit</span>`]),
    ...(s.auswahl || []).filter((a) => !a.schon && norm(W.sichererName(a.spiel)) === norm(ordner) && a !== s.neu?.a).map((a) => [a.deck, `<span class="muted">noch alt</span>`])];
  z.push([jetzt, null]);
  return z.map(([n, st]) => `<span class="small">${st === null ? `<b>${esc(n)}</b> · jetzt` : `${esc(n)} · ${st}`}</span>`).join("");
}
/** Fenster mit Erklärfilm oder Titelbild, ✕ schließt. Ist die Datei noch nicht bestätigt, lässt sie sich hier bestätigen. */
function fenster() {
  const k = s.fenster, d = k && rundeInfo(k); if (!d) return "";
  const key = "runde:" + k, src = esc(mediaUrl(d.path, d.sha));
  const el = k === "titelbild" ? `<img data-media data-key="${key}" src="${src}" alt="Titelbild">` : `<video data-media data-key="${key}" controls playsinline autoplay src="${src}"></video>`;
  const ok = d.bestaetigt ? "" : `<button type="button" class="prim big" data-a="rundeok" data-v="${k}" data-wartet="${key}" ${s.gesehen.has(key) ? "" : "disabled"}>Gehört zum SQUIZZZzZ</button><span class="small muted">${k === "titelbild" ? "" : "Zum Bestätigen einmal starten. "}${s.werk ? "Wird in den Ordner des SQUIZZZzZes kopiert, das Original bleibt liegen." : "Wird beim Übernehmen des Decks bestätigt."}</span>`;
  return `<div class="fenster" role="dialog" aria-modal="true" aria-label="${W.RUNDE[k]}"><div class="fkarte"><div class="fkopf"><b>${W.RUNDE[k]} · ${esc(spielName())}</b><span class="sp"></span><button type="button" class="xzu" data-a="fensterzu" aria-label="Schließen" autofocus>✕</button></div><div class="fbuehne">${el}</div><span class="warn mfehl"></span><div class="row">${ok}<button type="button" class="quiet rim" data-a="rundewahl" data-v="${k}">Andere Datei wählen</button></div></div></div>`;
}
function spielTeil() {
  const g = teilG(), frei = erklFrei(), deck = s.werk ? s.werk.block.name : s.neu.name;
  const pille = frei ? `<span class="pille an">✓ Spielerklärung freigegeben</span>` : `<button type="button" class="pille" data-a="erklfrei">Spielerklärung noch nicht freigegeben</button>`;
  const kopf = `<div class="spkopf"><span class="kind">${esc([g?.id, "SQUIZZZzZ", `jetzt: Deck „${deck}“`].filter(Boolean).join(" · "))}</span><span class="sp"></span>${pille}</div>`;
  if (s.tEdit) {
    const ta = (k, l, rows) => `<label class="lab">${l}<textarea class="inp" rows="${rows}" data-t="${k}">${esc(s.tEdit[k])}</textarea></label>`;
    return `${kopf}<section class="card">${ta("kurz", "Kurzbeschreibung", 2)}${ta("gespielt", "So wird gespielt", 5)}${ta("ablauf", "Ablauf am Abend", 9)}${ta("buehne", "Für die Bühne", 3)}
      <span class="help">Wird direkt in die Spiel-Note „${esc(g.note.replace(/\.md$/, ""))}“ geschrieben. Listen mit „1.“ oder „-“, fett mit **Sternchen**. Nach dem Ändern gibst Du die Spielerklärung neu frei.</span>
      <div class="row"><button type="button" class="prim" data-a="textsichern">In die Spiel-Note schreiben</button><button type="button" class="quiet c" data-a="textweg">Verwerfen</button></div></section>`;
  }
  const box = (lab, text) => `<section class="box"><span class="lab2">${lab}</span>${text ? `<div class="md">${md(text)}</div>` : `<span class="muted">Steht noch nicht in der Spiel-Note.</span>`}</section>`;
  return `${kopf}${g ? `<p class="kurz">${inline(g.kurz) || `<span class="muted">Noch keine Kurzbeschreibung in der Spiel-Note.</span>`}</p>` : `<div class="note">Zu diesem SQUIZZZzZ habe ich keine Spiel-Note gefunden. Die Spielerklärung kannst Du trotzdem freigeben; Erklärfilm, Titelbild und Tasche stehen rechts.</div>`}
    <div class="spgrid"><div class="spl">${box("So wird gespielt", g?.gespielt)}${box("Ablauf am Abend", g?.ablauf)}${box("Für die Bühne", g?.buehne)}</div>
    <aside class="spr"><section class="box"><span class="lab2">${jeArt() ? "Film, Bild und Tasche" : "Gilt für alle Decks"}</span>${filmKeys().map(rundeZeile).join("")}${rundeZeile("titelbild")}${tascheZeile()}${jeArt() ? `<span class="small muted">Den Erklärfilm gibt es je Spielart. Die Show spielt den, der zum Deck passt: hier ${esc(W.SPIELARTEN[jetztArt()])}.</span>` : ""}</section><section class="box"><span class="lab2">Decks</span>${deckListe()}${s.werk && W.kannBuchstaben(s.werk) ? `<button type="button" class="chip" style="margin-top:10px" data-a="buchstaben">Als Anfangsbuchstaben-Deck kopieren</button>` : ""}</section></aside></div>${fenster()}`;
}

// ---------- Vollständigkeit (Martin, 14.12.2026): sechs gleichrangige Zeilen, Schalter „Braucht dieses Deck“ ----------
const schalter = (r, an) => `<button type="button" class="schalter" role="switch" aria-checked="${an}" data-a="schalter" data-v="${r}"><span>Braucht dieses Deck</span><i aria-hidden="true"></i></button>`;
function vzeile(r, an, ok, label, text, knoepfe = "", unter = "") {
  return `<div class="fzeile ${an ? "" : "aus"}"><span class="mark ${!an ? "no2" : ok ? "ok" : ""}">${!an ? "–" : ok ? "✓" : "!"}</span><b>${label}</b><span class="ftxt ${an && !ok ? "warn" : "muted"}">${an ? text : "nicht erforderlich"}</span><span class="btns">${an ? knoepfe : ""}${r ? schalter(r, an) : ""}</span></div>${an ? unter : ""}`;
}
const V_NAME = { bild: "Bilder", deck: "Clip je Deck", clip: "Clip je Frage", ton: "Ton zur Frage", aufloesung: "Auflösung" };
/** Vor dem Übernehmen: ist die Rolle für dieses Deck eingeschaltet? */
function neuAn(r) {
  const n = s.neu, hat = (x) => n.bedarf.some((b) => b.includes(x));
  if (r === "deck") return !!n.deckClips;
  if (r === "bild") return hat("bild") || n.runde.fragen.some((e) => e.bild);
  if (r === "aufloesung") return hat("aufloesung") || hat("clip") || !!n.deckClips;   // jede Frage mit Clip braucht eine Auflösung
  return hat(r);
}
function material() {
  if (s.werk) return materialWerk();
  const n = s.neu, hat = (r) => n.bedarf.some((b) => b.includes(r));
  const fehlt = (r) => n.bedarf.map((b, i) => (b.includes(r) && !n.vorschlag[i]?.[r] && !(r === "bild" && n.runde.fragen[i].bild) ? i + 1 : 0)).filter(Boolean);
  const zaehl = (r) => { const f = fehlt(r), k = n.bedarf.filter((b) => b.includes(r)).length; return [!f.length, f.length ? `${k - f.length} von ${k} gefunden, offen: Frage ${f.join(", ")}` : `${k} von ${k} gefunden`]; };
  const bilder = n.runde.fragen.filter((e) => e.bild).length;
  const [bOk, bText] = hat("bild") ? zaehl("bild") : [true, `${bilder} in der alten Datei`];
  const [aOk0, aText0] = zaehl("aufloesung"), ausClip = hat("clip") && n.ausClip !== false && !!s.kannClipBild;
  const aText = !hat("aufloesung") ? "Fehlende nehme ich aus dem letzten Bild der Clips; Du prüfst sie bei den Fragen." : aOk0 ? aText0 : aText0 + (ausClip ? ". Fehlende nehme ich aus dem letzten Bild der Clips." : "");
  const aKnopf = hat("clip") && s.kannClipBild ? `<button type="button" class="chip" data-a="ausclipneu" aria-pressed="${n.ausClip !== false}">Letztes Bild der Clips</button>` : "";
  const schlecht = n.runde.fragen.map((e, i) => (e.maengel.length ? `Frage ${i + 1}: ${e.maengel.join(", ")}` : "")).filter(Boolean);
  return `<label class="lab" style="max-width:520px">Name des Decks<input class="inp" id="blockname" value="${esc(n.name)}"><span class="small muted" style="font-weight:400">Gilt nur für dieses Deck: So heißt es danach überall (Pult, Abendplan, Spiel-Note). Den Namen des SQUIZZZzZes ändert „Umbenennen“.</span></label>
    <section class="box">${vzeile("", true, true, "Fragen", `${n.runde.fragen.length} eingelesen${n.runde.repariert ? ", beim Einlesen repariert" : ""}`)}
    ${vzeile("bild", neuAn("bild"), bOk, V_NAME.bild, bText)}
    ${vzeile("deck", neuAn("deck"), !!n.deckClips?.length, V_NAME.deck, n.deckClips?.length ? n.deckClips.map((p) => p.split("/").pop()).join(", ") : "nicht gefunden, nach dem Übernehmen zuordnen")}
    ${["clip", "ton"].map((r) => { const [ok, text] = zaehl(r); return vzeile(r, neuAn(r), ok, V_NAME[r], text); }).join("")}
    ${vzeile("aufloesung", neuAn("aufloesung"), aOk0 && hat("aufloesung"), V_NAME.aufloesung, aText, aKnopf)}</section>
    <span class="help">Eigene Auflösungsbilder oder kurze Filme ordnest Du beim Prüfen je Frage zu, dort kannst Du auch ein Bild an jeder Stelle eines Clips wählen.</span>
    ${schlecht.length ? `<div class="warn" style="white-space:pre-line">${esc(schlecht.join("\n"))}</div>` : ""}
    ${n.unklar.length ? `<details><summary>${n.unklar.length} Dateien nicht eindeutig zugeordnet</summary><div class="muted small">${n.unklar.map(esc).join("<br>")}</div></details>` : ""}
    ${n.doppelt.length ? `<section><h2>Diese Fragen gibt es schon</h2>${n.doppelt.map((d, k) => `<div class="line" style="grid-template-columns:minmax(0,1fr) auto"><span><b>Frage ${d.i + 1}</b> <span class="muted">gibt es als ${d.hit.nummer} in ${esc(d.hit.spiel)}</span></span><span class="chips"><button type="button" class="chip" data-a="gemeinsam" data-v="${k}" aria-pressed="${d.wahl === true}">Gemeinsam nutzen</button><button type="button" class="chip" data-a="eigene" data-v="${k}" aria-pressed="${d.wahl === false}">Eigene Frage</button></span></div>`).join("")}</section>` : ""}
    <span class="help">Beim Übernehmen bekommt jede Frage ihre Nummer und das Deck seinen Platz im Ordner seines SQUIZZZzZes. Filme werden erst kopiert, wenn Du sie bestätigst.</span>`;
}
/** Vollständigkeit eines Decks, das schon in der App ist. */
const werkAn = (r) => (r === "deck" ? !!s.werk.block.filme?.length : s.werk.block.fragen.some((nr) => W.rollen(s.werk.fragen.get(nr).f).includes(r)));
function materialWerk() {
  const w = s.werk, nrs = w.block.fragen, F = (nr) => w.fragen.get(nr).f;
  const zaehl = (r) => { const mit = nrs.filter((nr) => W.rollen(F(nr)).includes(r)), fehlt = mit.filter((nr) => !W.datei(w, nr, r)).map((nr) => nrs.indexOf(nr) + 1), frei = mit.filter((nr) => F(nr).medien[r]).length;
    return [!fehlt.length, fehlt.length ? `${mit.length - fehlt.length} von ${mit.length} da, offen: Frage ${fehlt.join(", ")}` : `${mit.length} von ${mit.length} da${frei < mit.length ? `, ${mit.length - frei} noch zu bestätigen` : ""}`]; };
  let fz;
  if (s.flow === "neu") { const ziel = w.block.entwurf.ziel, offen = nrs.filter((nr) => maengel(F(nr)).length || W.rollen(F(nr)).some((x) => !W.datei(w, nr, x))); fz = vzeile("", true, nrs.length >= ziel && !offen.length, "Fragen", `${nrs.length} von ${ziel}${offen.length ? `, ${offen.length} noch unvollständig` : ""}`, "", offen.length ? `<div class="unter">${fragenZeilen()}</div>` : ""); }
  else fz = vzeile("", true, nrs.length > 0, "Fragen", `${nrs.length} im Deck`);
  const filme = w.block.filme || [], ohne = W.ohneAufloesung(w), [aOk, aText] = zaehl("aufloesung");
  const aKn = (!aOk ? `<button type="button" class="chip" data-a="zuaufl">Bild oder Film zuordnen</button>` : "") + (ohne.length && s.kannClipBild ? `<button type="button" class="chip" data-a="ausclip">Letztes Bild der Clips</button>` : "");
  return `<section class="box">${fz}${vzeile("bild", werkAn("bild"), zaehl("bild")[0], V_NAME.bild, zaehl("bild")[1])}
    ${vzeile("deck", werkAn("deck"), filme.every((m) => W.filmDatei(w, m)), V_NAME.deck, filme.map((m) => W.filmDatei(w, m)?.name || `${m} fehlt`).join(", "), "", `<div class="unter">${filmZeilen()}</div>`)}
    ${["clip", "ton"].map((r) => { const [ok, text] = zaehl(r); return vzeile(r, werkAn(r), ok, V_NAME[r], text); }).join("")}
    ${vzeile("aufloesung", werkAn("aufloesung"), aOk, V_NAME.aufloesung, aText, aKn)}</section>
    <span class="help">Eigene Auflösungsbilder oder kurze Filme ordnest Du bei den Fragen zu, dort kannst Du auch ein Bild an jeder Stelle eines Clips wählen.</span>${modRunde()}`;
}
function filmZeilen() {
  const w = s.werk, l = w.block.filme || [];
  return `<div>${l.map((m) => { const d = W.filmDatei(w, m); return zeileM(d?.bestaetigt, `Clip ${m}`, d ? d.name + (d.bestaetigt ? "" : ", noch nicht bestätigt") : "fehlt", `${d ? `<button type="button" class="quiet rim" data-a="zeige" data-v="${m}">Ansehen</button>` : ""}<button type="button" class="quiet rim" data-a="suche" data-v="${m}">${d ? "Andere Datei" : "Zuordnen"}</button><button type="button" class="quiet rim" data-a="clipweg" data-v="${m}">Herausnehmen</button>`) + (s.rolle === m && d ? `<div style="padding:14px 0">${player(d, m)}</div>` : ""); }).join("")}<button type="button" class="quiet o" data-a="suche" data-v="neu">+ Clip je Deck</button></div>`;
}
function rundenZeilen() {
  const w = s.werk;
  const z = [filmKey(), "titelbild"].map((k) => { const d = W.rundenDatei(w, k), da = d?.bestaetigt;
    return zeileM(da, W.RUNDE[k], d ? d.name + (da ? "" : ", noch nicht bestätigt") : "fehlt", `${d ? `<button type="button" class="quiet rim" data-a="zeige" data-v="${k}">Ansehen</button>` : ""}<button type="button" class="quiet rim" data-a="suche" data-v="${k}">${d ? "Andere Datei" : "Zuordnen"}</button>`) + (s.rolle === k ? `<div style="padding:14px 0">${player(d, k)}</div>` : ""); }).join("");
  return `<div>${z}${zeileM(!!w.spielInfo.tasche, "Tasche", tascheText(w.spielInfo.tasche), `<span class="small muted" style="align-self:center">Nr.</span><input class="inp" id="tasche" style="width:90px" aria-label="Nummer der Tasche" value="${esc(w.spielInfo.tasche || "")}"><button type="button" class="quiet rim" data-a="tasche">Speichern</button>`, true)}</div>`;
}
const modRunde = () => `<details><summary>Moderation der Runde</summary><div>${[["anmoderation", "Anmoderation"], ["regeln", "Regeln in Kürze"], ["abmoderation", "Abmoderation"]].map(([k, l]) => `<label class="lab">${l}<textarea class="inp" rows="2" data-mod="${k}">${esc(s.werk.block.moderation?.[k])}</textarea></label>`).join("")}<span><button type="button" class="quiet rim" data-a="modrunde">Moderation speichern</button></span></div></details>`;

const istM = (r) => /^M\d+$/.test(r || "");
const keyM = (nr, r) => `${nr}:${r}`;
const datR = (r, nr = s.nr) => (istM(r) ? W.filmDatei(s.werk, r) : W.datei(s.werk, nr, r));
const artVon = (d) => (!d ? "" : d.path === null || W.ROLLE_ART.bild.test(d.path) ? "bild" : W.ROLLE_ART.ton.test(d.path) ? "ton" : "clip");
const altSrc = () => (s.altBild?.nr === s.nr ? s.altBild.data || "" : "");
/** Player mit „Gehört zur Frage“ (Ausarbeiten, Vollständigkeit, Freigeben). Bestätigen geht erst, wenn die Datei gesehen ist. */
function player(d, rolle) {
  const fest = d.bestaetigt, art = artVon(d), src = d.path ? mediaUrl(d.path, d.sha) : altSrc();
  const key = istM(rolle) ? "film:" + rolle : rolle in W.RUNDE ? "runde:" + rolle : keyM(s.nr, rolle);
  const el = art === "bild" ? `<img data-media data-key="${key}" src="${esc(src)}" alt="">` : art === "ton" ? `<audio data-media data-key="${key}" controls src="${esc(src)}"></audio>` : `<video data-media data-key="${key}" controls playsinline src="${esc(src)}"></video>`;
  const gehoert = `<button type="button" class="prim" data-a="passt" data-v="${esc(rolle)}" ${fest ? "disabled" : `data-wartet="${key}" ${s.gesehen.has(key) ? "" : "disabled"}`}>${fest ? "Verbunden" : rolle in W.RUNDE ? "Gehört zum SQUIZZZzZ" : istM(rolle) ? "Gehört zu diesen Fragen" : "Gehört zur Frage"}</button>`;
  return `<div class="player">${el}<span class="warn mfehl"></span><div class="row">${gehoert}<button type="button" class="quiet f" data-a="suche" data-v="${rolle}">Andere Datei</button></div><span class="small muted">${fest ? "" : art === "bild" ? "" : "Zum Bestätigen einmal starten. "}${fest ? "Liegt im Ordner des SQUIZZZzZes als " + esc(d.name) : "Wird in den Ordner des SQUIZZZzZes kopiert, das Original bleibt liegen."}</span>${istM(rolle) ? `<span class="small" style="font-weight:800">Gilt für ${[...s.werk.fragen.values()].filter((e) => e.f.film === rolle).length} Fragen in diesem Deck. Nur einmal ansehen.</span>` : ""}</div>`;
}

/** Dateien einer Frage mit Player (Ausarbeiten). */
function medienTeil(f) {
  const w = s.werk;
  const rollen = [...(f.film ? [f.film] : []), ...W.rollen(f)], dat = (r) => (istM(r) ? W.filmDatei(w, r) : W.datei(w, s.nr, r));
  return rollen.length ? `<div class="media"><div class="mlist">${rollen.map((r) => { const d = dat(r); return `<button type="button" class="mbtn" data-a="${d ? "zeige" : "suche"}" data-v="${r}" aria-pressed="${s.rolle === r}"><span style="min-width:0"><b>${istM(r) ? "Clip " + r : W.ROLLEN[r]}</b><span class="small muted cut" style="display:block">${esc(d?.name || "noch keine Datei")}</span></span><span class="s ${d?.bestaetigt ? "ok" : ""}">${d ? (d.bestaetigt ? "verbunden" : r === "ton" || /\.(mp3|wav|aiff?|m4a|aac)$/i.test(d.name) ? "noch anhören" : "noch ansehen") : "zuordnen"}</span></button>`; }).join("")}</div>${s.rolle && rollen.includes(s.rolle) && dat(s.rolle) ? player(dat(s.rolle), s.rolle) : ""}</div>` : "";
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
  return `<div class="dots">${punkte((x) => !maengel(x).length)}<button type="button" class="dot" data-a="neufrage" title="Neue Frage" aria-label="Neue Frage">+</button><span style="flex:1"></span><button type="button" class="quiet c" data-a="folge">Reihenfolge</button></div><section class="card" data-fnr="${s.nr}"><div class="qh"><b>Frage ${w.block.fragen.indexOf(s.nr) + 1} von ${w.block.fragen.length}</b><span class="sp"></span><span class="muted">${f.nummer}</span></div>${direkt() ? medien : ""}${formular(f)}${direkt() ? "" : medien}${m.length ? `<span class="warn">Noch offen: ${esc(m.join(", "))}</span>` : ""}</section>
    <div class="row"><button type="button" class="prim big" data-a="bauweiter">Speichern und weiter</button>${neu}<button type="button" class="quiet c" data-a="bauraus">Herausnehmen</button></div>`;
}
/** Was an den Fragen eines neuen Decks noch fehlt (Zeilen unter „Fragen“ auf der Seite Vollständigkeit). */
function fragenZeilen() {
  const w = s.werk, offen = w.block.fragen.map((nr, i) => [nr, i, [...maengel(w.fragen.get(nr).f), ...W.rollen(w.fragen.get(nr).f).filter((x) => !W.datei(w, nr, x)).map((x) => W.ROLLEN[x] + " fehlt")]]).filter(([, , m]) => m.length);
  return `<div>${offen.map(([nr, i, m]) => zeileM(false, `Frage ${i + 1}`, m.join(", "), `<button type="button" class="quiet rim" data-a="zurfrage" data-v="${nr}">Ausarbeiten</button>`)).join("")}</div>`;
}

// ---------- Fragen prüfen (Martin, 14.12.2026): alles auf einer Seite und gleich änderbar ----------
// Aufbau wie die Frage in der Show. Clip, Bild, Ton und Auflösung stehen sofort da; der große Knopf speichert,
// bestätigt die gesehenen Dateien und gibt frei. Das Auflösungsbild lässt sich an jeder Stelle eines Clips wählen.
const MEDIUM = { clip: "Clip", bild: "Bild", ton: "Ton" }, ANDERE = { clip: "Anderer Film", bild: "Anderes Bild", ton: "Anderer Ton" };
function medienEl(d, key) {
  const art = artVon(d), src = d.path === null ? altSrc() : mediaUrl(d.path, d.sha);
  if (art === "bild") return src ? `<img data-media data-key="${key}" src="${esc(src)}" alt="" data-a="gross" data-v="${esc(d.name || "Bild")}" title="Groß ansehen">` : `<span class="muted">Lade Bild …</span>`;
  if (art === "ton") return `<audio data-media data-key="${key}" controls src="${esc(src)}"></audio>`;
  return `<video data-media data-key="${key}" controls playsinline preload="metadata" src="${esc(src)}"></video>`;
}
/** Clips, aus denen sich ein Auflösungsbild wählen lässt: der Clip der Frage, der Clip des Decks. Nur Filme. */
function quellen(f) {
  const w = s.werk, q = [], c = W.datei(w, s.nr, "clip"), m = f.film || (w.block.filme?.length === 1 ? w.block.filme[0] : null), d = m && W.filmDatei(w, m);
  if (c?.path && W.ROLLE_ART.clip.test(c.path)) q.push(["frage", c]);
  if (d?.path && W.ROLLE_ART.clip.test(d.path)) q.push(["deck", d]);
  return q;
}
function medienFelder(f) {
  const w = s.werk, links = [...(f.film ? [f.film] : []), ...W.rollen(f).filter((r) => r !== "aufloesung")], q = quellen(f);
  if (s.pick && q.length) return wahlTeil(q);
  s.pick = null;
  const feld = (r) => {
    const d = datR(r), name = istM(r) ? "Clip des Decks" : MEDIUM[r];
    const st = !d ? `<span class="warn">fehlt</span>` : d.bestaetigt ? `<span class="ok">bestätigt</span>` : `<span class="warn">noch nicht bestätigt</span>`;
    const anders = istM(r) ? `<button type="button" class="chip" data-a="suche" data-v="${r}">Anderer Film</button>` : `<button type="button" class="chip ${d ? "" : "an"}" data-a="suche" data-v="${r}">${d ? ANDERE[r] : "Datei zuordnen"}</button>`;
    return `<div class="mfeld"><span class="lab2">${name}${d ? " · " + esc(d.name) : ""} · ${st}</span><div class="mbuehne">${d ? medienEl(d, keyM(s.nr, r)) : `<span class="muted">Noch keine Datei</span>`}</div><span class="warn mfehl"></span><span class="row">${anders}<button type="button" class="chip" data-a="weglassen" data-v="${istM(r) ? "film" : r}">Weglassen</button>${istM(r) ? `<span class="small muted">gilt für ${[...w.fragen.values()].filter((e) => e.f.film === r).length} Fragen</span>` : ""}</span></div>`;
  };
  const weg = f.weg?.includes("aufloesung"), braucht = W.rollen(f).includes("aufloesung"), d = weg ? null : datR("aufloesung"), v = w.block.vorschlag?.[s.nr];
  const st = !d ? (braucht ? `<span class="warn">fehlt</span>` : `<span class="muted">keine</span>`) : d.bestaetigt ? `<span class="ok">${f.medien.aufloesung?.ausClip ? "aus dem Clip gewählt" : "bestätigt"}</span>` : `<span class="warn">${v?.aufloesungAus === "clipende" ? "Vorschlag: letztes Bild des Clips" : "Vorschlag, noch nicht bestätigt"}</span>`;
  const aKn = (q.length ? `<button type="button" class="chip an" data-a="pick" ${s.kannClipStelle ? "" : 'disabled title="Dafür bitte die neue Mac-App installieren"'}>Bild aus einem Clip wählen</button>` : "")
    + `<button type="button" class="chip" data-a="suche" data-v="aufloesung">Anderes Bild oder Film</button>` + (d || braucht ? `<button type="button" class="chip" data-a="weglassen" data-v="aufloesung">Keine Auflösung</button>` : "");
  const aufl = `<div class="mfeld"><span class="lab2">Auflösung${d ? " · " + esc(d.name) : ""} · ${st}</span><div class="mbuehne">${d ? medienEl(d, keyM(s.nr, "aufloesung")) : `<span class="muted">${weg ? "Diese Frage hat keine Auflösung." : "Noch kein Auflösungsbild"}</span>`}</div><span class="warn mfehl"></span><span class="row">${aKn}</span>${f.medien.aufloesung?.ausClip ? `<span class="small muted">${esc(f.medien.aufloesung.original || "")}</span>` : ""}</div>`;
  return `<div class="fmed">${links.length ? `<div class="mspalte">${links.map(feld).join("")}</div>` : ""}<div class="mspalte">${aufl}</div></div>`;
}
/** Auflösungsbild wählen: Quelle, Clip, an die Stelle spulen, Bild für Bild genau. */
function wahlTeil(q) {
  const [k, d] = q.find(([x]) => x === s.pick.q) || q[0];
  return `<div class="wahl" role="group" aria-label="Auflösungsbild aus einem Clip wählen"><div class="row"><span class="lab2">Auflösungsbild wählen · Quelle</span>${q.map(([kk, dd]) => `<button type="button" class="chip" data-a="pickq" data-v="${kk}" aria-pressed="${kk === k}">${kk === "frage" ? "Clip dieser Frage" : "Clip des Decks"} · ${esc(dd.name)}</button>`).join("")}<span class="sp"></span><button type="button" class="xzu" data-a="pickzu" aria-label="Bildwahl schließen">✕</button></div>
    <div class="wbuehne"><video id="wahlvideo" playsinline preload="auto" src="${esc(mediaUrl(d.path))}" data-pfad="${esc(d.path)}" data-name="${esc(d.name)}"></video></div>
    <div class="row wleiste"><span id="wzeit" class="wzeit">0:00.00</span><input type="range" id="wpos" min="0" max="1000" step="1" value="0" aria-label="Stelle im Clip"><span id="wdauer" class="muted small">–</span></div>
    <div class="row"><button type="button" class="chip" data-a="bildschritt" data-v="-1">◀ 1 Bild</button><button type="button" class="chip" data-a="wspiel" aria-label="Abspielen oder anhalten">▶ / ❚❚</button><button type="button" class="chip" data-a="bildschritt" data-v="1">1 Bild ▶</button><span class="small muted">auch mit ← und →, mit ⇧ eine Sekunde</span><span class="sp"></span><button type="button" class="prim big" data-a="grab">Dieses Bild als Auflösung</button></div></div>`;
}
const uhr = (t) => { if (!isFinite(t)) return "–"; const m = Math.floor(t / 60), x = t - m * 60; return `${m}:${x.toFixed(2).padStart(5, "0")}`; };
function verdrahteWahl() {
  const v = app.querySelector("#wahlvideo"); if (!v) return;
  const pos = app.querySelector("#wpos"), z = app.querySelector("#wzeit"), du = app.querySelector("#wdauer"), p = v.dataset.pfad;
  const zeige = () => { z.textContent = uhr(v.currentTime); if (v.duration) pos.value = Math.round((v.currentTime / v.duration) * 1000); s.pos[p] = v.currentTime; };
  v.addEventListener("loadedmetadata", () => { du.textContent = uhr(v.duration); const t = s.pos[p]; if (t) v.currentTime = Math.min(t, v.duration); zeige(); });
  v.addEventListener("timeupdate", zeige); v.addEventListener("seeked", zeige);
  v.addEventListener("error", () => { z.textContent = "Dieser Clip lässt sich hier nicht abspielen."; });
  pos.addEventListener("input", () => { if (v.duration) { v.pause(); v.currentTime = (pos.value / 1000) * v.duration; } });
}
/** Ein Bild vor oder zurück (25 Bilder je Sekunde). */
function bildSchritt(n) { const v = app.querySelector("#wahlvideo"); if (!v) return; v.pause(); v.currentTime = Math.max(0, Math.min((v.duration || 0) - 0.001, v.currentTime + n / 25)); }
/** Die nächste noch nicht freigegebene Frage nach dieser, sonst null. */
/** Nächste Frage beim Prüfen (Martin, 14.12.2026): der Reihe nach, also von 8 zu 9; nach der letzten die erste noch offene. */
function naechsteOffene() { const w = s.werk, nrs = w.block.fragen, i = nrs.indexOf(s.nr); return nrs[i + 1] || nrs.slice(0, i).find((nr) => !W.frei(w.fragen.get(nr).f, w)) || null; }
const frageTitel = (f) => f.text || (f.film || f.braucht.some((x) => x === "clip" || x === "ton") ? "Der Clip stellt die Frage" : f.braucht.includes("bild") ? "Das Bild stellt die Frage" : "(ohne Text)");
function danach() {
  const w = s.werk, z = naechsteOffene();
  if (!z) return `<div class="nxtq"><span class="kind">DANACH</span><b>Alle anderen Fragen sind freigegeben.</b></div>`;
  const f = w.fragen.get(z).f;
  return `<div class="nxtq"><span class="kind">DANACH · FRAGE ${w.block.fragen.indexOf(z) + 1}</span><b>${esc(frageTitel(f))}${f.loesung ? ` <span class="muted">Lösung: <span class="ok">${esc(f.loesung)}</span></span>` : ""}</b></div>`;
}
/** Großer Knopf (Leertaste): fehlende Datei zuordnen, sonst Clip einmal starten, sonst speichern, bestätigen, freigeben, weiter. */
function hauptPruefen() {
  const w = s.werk, f = frage(), z = naechsteOffene(), ziel = z ? `weiter zu Frage ${w.block.fragen.indexOf(z) + 1}` : "dann sind alle Fragen fertig";
  const k = (a, oben, unten, aus, v) => `<button type="button" id="haupt" class="prim haupt" data-a="${a}"${v ? ` data-v="${esc(v)}"` : ""} ${aus ? "disabled" : ""}><span class="ho">${oben}</span><span class="hu">${unten}</span></button>`;
  const rs = [...(f.film ? [f.film] : []), ...W.rollen(f)], fehlt = rs.find((r) => r !== "aufloesung" && !datR(r));
  if (fehlt) return k("suche", "ERST ZUORDNEN", `${istM(fehlt) ? "Clip des Decks" : W.ROLLEN[fehlt]} fehlt`, false, fehlt);
  const m = maengel({ ...f, ...ausEdit() }); if (m.length) return k("stimmt", "NOCH OFFEN", esc(m.join(", ")), true);
  const ungesehen = rs.find((r) => { const d = datR(r); return d && !d.bestaetigt && artVon(d) !== "bild" && !s.gesehen.has(keyM(s.nr, r)); });
  if (ungesehen) return k("stimmt", "ERST ANSEHEN", `${artVon(datR(ungesehen)) === "ton" ? "Ton" : istM(ungesehen) ? "Clip des Decks" : ungesehen === "aufloesung" ? "Auflösungsfilm" : "Clip"} einmal starten`, true);
  // Jede Frage mit Clip braucht eine Auflösung (Martin, 14.12.2026): erst dann freigeben
  if (rs.includes("aufloesung") && !datR("aufloesung")) return quellen(f).length && s.kannClipStelle ? k("pick", "AUFLÖSUNG FEHLT", "Bild aus dem Clip wählen", false) : k("suche", "AUFLÖSUNG FEHLT", "Bild oder Film zuordnen", false, "aufloesung");
  if (W.frei(f, w) && !geaendert()) return k("spaeter", "FREIGEGEBEN", z ? `Weiter zu Frage ${w.block.fragen.indexOf(z) + 1}` : "Alle Fragen sind freigegeben", !z);
  return k("stimmt", "STIMMT, LEERTASTE", `Freigeben, ${ziel}`, false);
}
/** Nebenbei laden, was die Frage braucht: in wie vielen Decks sie steckt, das Bild aus der alten Datei. */
function ladeNebenbei() {
  const w = s.werk, nr = s.nr;
  W.verwendet(nr).then((l) => { if (s.edit?.nr === nr && l.length > 1 && s.edit.geteilt !== l.length) { liesFelder(); s.edit.geteilt = l.length; zeichne(); } }, () => {});
  if (W.datei(w, nr, "bild")?.path === null && s.altBild?.nr !== nr) { s.altBild = { nr, data: null }; W.altesBild(w, nr).then((data) => { s.altBild = { nr, data }; if (s.nr === nr && s.schritt === "check" && !ende) { liesFelder(); zeichne(); } }, () => {}); }
}
function check() {
  if (!s.nr) return `<span class="help">Noch keine Fragen im Deck.</span>`;
  const w = s.werk, nrs = w.block.fragen, i = nrs.indexOf(s.nr), f = frage();
  if (!s.edit || s.edit.nr !== s.nr) { s.edit = editFuer(s.nr); ladeNebenbei(); }
  const e = s.edit, frei = W.frei(f, w), nFrei = nrs.filter((nr) => W.frei(w.fragen.get(nr).f, w)).length;
  const dots = nrs.map((nr, k) => { const g = w.fragen.get(nr).f, a = g.pruefung.arthur, ah = a?.ergebnis === "hinweis" && !a.erledigt; return `<button type="button" class="dot ${W.frei(g, w) ? "ok" : ""} ${ah ? "ah" : ""}" data-a="frage" data-v="${nr}" aria-current="${nr === s.nr}" title="${nr}${ah ? ", Arthur hat einen Hinweis" : ""}">${k + 1}</button>`; }).join("");
  const mc = e.art === "multiplechoice", mitOpt = mc || e.art === "reihenfolge";
  const inp = (k, l, extra = "") => `<label class="feld2"><span class="lab2">${l}</span><input class="inp" data-e="${k}" value="${esc(e[k])}" ${extra}></label>`;
  const ta = (k, l, rows) => `<label class="feld2"><span class="lab2">${l}</span><textarea class="inp" rows="${rows}" data-e="${k}">${esc(e[k])}</textarea></label>`;
  const antworten = mitOpt ? `<div class="feld2"><span class="lab2">${mc ? "Antworten, richtige antippen" : "Antworten in der richtigen Reihenfolge"}</span>${e.antworten.map((a, k) => `<span class="row" style="flex-wrap:nowrap"><button type="button" class="chip" data-a="richtig" data-v="${k}" aria-pressed="${mc && e.richtig === k}" ${mc ? "" : "disabled"}>${mc ? String.fromCharCode(65 + k) : k + 1}</button><input class="inp" data-ant="${k}" value="${esc(a)}" aria-label="Antwort ${k + 1}"><button type="button" class="quiet" data-a="antweg" data-v="${k}" aria-label="Antwort ${k + 1} entfernen">✕</button></span>`).join("")}<span><button type="button" class="quiet o" data-a="antneu" ${e.antworten.length >= 6 ? "disabled" : ""}>+ Antwort</button></span></div>` : "";
  const loes = mitOpt ? "" : `<div class="fgrid"><label class="feld2"><span class="lab2">Lösung, nur im Pult</span><input class="inp gross" data-e="loesung" value="${esc(e.loesung)}"></label>${e.art === "buchstabe" ? inp("buchstabe", "Anfangsbuchstabe, ohne Artikel", 'maxlength="1"') : e.art === "zahl" || e.art === "nearest" ? inp("einheit", "Einheit", 'placeholder="z. B. m, €, Jahre"') : "<span></span>"}</div>`;
  const geteilt = e.geteilt > 1 ? `<div class="note"><b>Diese Frage steckt in ${e.geteilt} Decks.</b><div class="chips" style="margin-top:10px"><button type="button" class="chip" data-a="wo" data-v="ueberall" aria-pressed="${e.wo === "ueberall"}">Überall ändern</button><button type="button" class="chip" data-a="wo" data-v="hier" aria-pressed="${e.wo === "hier"}">Nur hier</button></div><span class="small muted">${e.wo === "hier" ? "Ändert sich der Inhalt, bekommt die Frage hier eine eigene Nummer und bleibt mit dem Original verknüpft." : "Ändert sich der Inhalt, müssen alle betroffenen Decks neu freigegeben werden."}</span></div>` : "";
  const weiteres = `<details data-d="weiteres"><summary>Weiteres: Frageart, Medien, Moderation, Schlagwörter</summary><div>
    <div class="lab">Frageart<div class="chips">${Object.entries(ART_NAME).map(([k, l]) => `<button type="button" class="chip" data-a="art" data-v="${k}" aria-pressed="${e.art === k}">${l}</button>`).join("")}</div></div>
    <div class="lab">Diese Frage braucht<div class="chips">${Object.entries(W.ROLLEN).map(([r, l]) => `<button type="button" class="chip" data-a="braucht1" data-v="${r}" aria-pressed="${f.braucht.includes(r)}">${l}</button>`).join("")}</div></div>
    ${w.filme.size ? `<div class="lab">Clip des Decks<div class="chips">${[["", "keiner"], ...[...w.filme.keys()].map((m) => [m, "Clip " + m])].map(([m, l]) => `<button type="button" class="chip" data-a="film1" data-v="${m}" aria-pressed="${(f.film || "") === m}">${l}</button>`).join("")}</div></div>` : ""}
    ${ta("vorlesen", "Vorlesetext", 2)}${ta("aussprache", "Aussprache", 2)}${ta("wissen", "Wissenswertes", 2)}${inp("schlagwoerter", "Schlagwörter, mit Komma getrennt")}</div></details>`;
  return `<div class="dots">${dots}<span style="flex:1"></span><span class="muted small">${nFrei} von ${nrs.length} freigegeben</span><button type="button" class="quiet c" data-a="folge">Reihenfolge</button></div>
    <section class="card fp" data-fnr="${s.nr}"><div class="fpkopf"><span class="snr" aria-label="Frage ${i + 1} von ${nrs.length}">${i + 1}</span><textarea class="inp ftitel" rows="2" data-e="text" placeholder="${esc(frageTitel({ ...f, text: "" }))}" aria-label="Frage">${esc(e.text)}</textarea><span class="muted small">${ART_NAME[e.art] || e.art} · ${f.nummer}${f.verknuepft ? ", verknüpft mit " + f.verknuepft : ""}</span><span class="pill2 ${frei ? "ok" : ""}">${frei ? "freigegeben" : "noch nicht freigegeben"}</span></div>
    ${geteilt}${medienFelder(f)}${antworten}${loes}${ta("stichworte", "Hinweis zur Frage, zum Vorlesen", 2)}${ta("zusatz", "Erklärung zur Auflösung", 2)}${arthurKasten(f, true)}${arthurFragTeil(f)}${weiteres}</section>${grossFenster()}
    <section class="nxtp">${danach()}${hauptPruefen()}</section>
    <nav class="navq" aria-label="Fragen">${i > 0 ? `<button type="button" class="quiet c" data-a="frage" data-v="${nrs[i - 1]}">◀ Frage ${i}</button>` : ""}${i < nrs.length - 1 ? `<button type="button" class="quiet c" data-a="frage" data-v="${nrs[i + 1]}">Frage ${i + 2} ▶</button>` : ""}<span class="sp"></span><button type="button" class="quiet c" data-a="neufrage">+ Neue Frage</button><button type="button" class="quiet c" data-a="raus" ${nrs.length < 2 ? "disabled" : ""}>Frage herausnehmen</button></nav>`;
}
/**
 * Arthurs Hinweis an der Frage (Martin, 13.12.2026): deutlich als Arthurs Kommentar, in der Prüfansicht und beim Ändern.
 * Nur im Fragenmanager, nie in der Show. Ins Hinweisfeld kommt er erst, wenn Martin es will.
 */
const ARTHUR_FELD = { loesung: "Lösung", text: "Frage", stichworte: "Hinweis zur Frage", zusatz: "Erklärung" };
function arthurKasten(f, imEdit) {
  const x = f.pruefung.arthur;
  if (!x) return "";
  if (x.ergebnis === "ok") return `<span class="muted small">Arthur: in Ordnung${x.uebernommen ? ", sein Vorschlag ist übernommen" : ""}</span>`;
  if (x.erledigt) return `<span class="muted small">Arthurs Hinweis ist erledigt. <button type="button" class="quiet rim" data-a="arthurwieder">Wieder zeigen</button></span>`;
  const vor = Object.entries(x.vorschlag || {}).map(([k, v]) => `<span><b>${ARTHUR_FELD[k] || k}:</b> ${esc(v)}</span>`).join("");
  const quelle = x.quelle ? (/^https?:\/\//.test(x.quelle) ? `<a href="${esc(x.quelle)}" target="_blank" rel="noopener">${esc(x.quelle)}</a>` : esc(x.quelle)) : "";
  const imHinweis = imEdit ? (s.edit.stichworte || "").includes(x.hinweis) : (f.moderation?.stichworte || "").includes(x.hinweis);
  return `<div class="arthur" role="note" aria-label="Arthurs Hinweis"><span class="arthurkopf">Arthur meint</span>${x.frage ? `<span class="small muted">Du hast gefragt: „${esc(x.frage)}“</span>` : ""}<span class="arthurtext">${esc(x.hinweis) || "(ohne Text)"}</span>${vor ? `<span class="arthurvor">Vorschlag: ${vor}</span>` : ""}${quelle ? `<span class="small muted">Quelle: ${quelle}</span>` : ""}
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
/** Bild groß ansehen (Klick aufs Bild beim Prüfen), Esc oder ✕ schließt. */
function grossFenster() {
  const g = s.gross; if (!g) return "";
  return `<div class="fenster" role="dialog" aria-modal="true" aria-label="${esc(g.titel)}"><div class="fkarte"><div class="fkopf"><b>${esc(g.titel)}</b><span class="sp"></span><button type="button" class="xzu" data-a="grosszu" aria-label="Schließen" autofocus>✕</button></div><div class="fbuehne"><img src="${esc(g.src)}" alt="${esc(g.titel)}"></div></div></div>`;
}
/**
 * „Arthur fragen“ an jeder Frage (Martin, 14.12.2026): Martin schreibt, was Arthur herausfinden soll, Arthur sieht die Bilder der Frage
 * (bei Clips Standbilder) und antwortet in seinen Kasten. Läuft im Hintergrund; Martin kann weiter prüfen.
 */
function arthurFragTeil(f) {
  const nr = f.nummer, l = s.frag.get(nr);
  if (l?.stand === "laeuft") return `<div class="arthurlauf klein" role="status"><span class="spin" aria-hidden="true"></span><b>Arthur sieht sich die Frage an …</b><span class="small muted">„${esc(l.wunsch)}“ · seit ${dauer(l.seit)}. Du kannst solange weiterprüfen, die Antwort erscheint hier.</span></div>`;
  const fehler = l?.stand === "fehler" ? `<span class="warn small">${esc(l.fehler)}</span>` : "";
  if (!s.kannArthurFrage) return "";
  if (!s.fragOffen) return `<div class="row">${fehler}<button type="button" class="chip" data-a="fragauf">Arthur fragen …</button></div>`;
  return `<div class="feld2 arthurfrag"><span class="lab2">Arthur fragen</span><textarea class="inp" id="fragwunsch" rows="2" placeholder="z. B. Wer ist auf dem Bild zu sehen? Welche vier Schauspieler sind das?">${esc(s.fragText || "")}</textarea><span class="row"><button type="button" class="chip an" data-a="fraglos">An Arthur schicken</button><button type="button" class="chip" data-a="fragzu">Abbrechen</button><span class="small muted">Arthur sieht die Bilder dieser Frage, bei Clips einige Standbilder. Seine Antwort steht danach in seinem Kasten.</span></span>${fehler}</div>`;
}
/** Bilder und Clips der Frage für Arthur (nur Dateien mit Pfad, keine eingebetteten alten Bilder). */
function arthurBilder(f) {
  const w = s.werk, r = [];
  for (const x of [...W.rollen(f), "aufloesung"]) { const d = W.datei(w, s.nr, x); if (d?.path && !r.includes(d.path) && artVon(d) !== "ton") r.push(d.path); }
  const m = f.film && W.filmDatei(w, f.film); if (m?.path && !r.includes(m.path)) r.push(m.path);
  return r;
}
async function fragPruefen() {
  if (!s.werk || ende || !app.isConnected) return;
  for (const [nr, l] of s.frag) {
    if (l.stand !== "laeuft") continue;
    let st; try { st = await W.arthurLaeuftFrage(l.datei); } catch { continue; }
    if (st.stand === "laeuft") { if (s.schritt === "check" && s.nr === nr) { const b = app.querySelector(".arthurlauf.klein .small"); if (b) b.textContent = `„${l.wunsch}“ · seit ${dauer(l.seit)}. Du kannst solange weiterprüfen, die Antwort erscheint hier.`; } continue; }
    if (st.stand === "fertig" && st.ergebnisText) {
      try { await W.liesArthurFrage(s.werk, nr, st, l.wunsch); s.frag.delete(nr); if (s.nr !== nr) s.hinweis = `Arthur hat zu Frage ${s.werk.block.fragen.indexOf(nr) + 1} geantwortet.`; }
      catch (e) { s.frag.set(nr, { ...l, stand: "fehler", fehler: e.message || String(e) }); }
    } else s.frag.set(nr, { ...l, stand: "fehler", fehler: st.fehler || "Arthur hat nicht geantwortet." });
    if (s.schritt === "check" && !document.querySelector("dialog[open]")) { liesFelder(); zeichne(); }
  }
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
  if (!a?.datei) return `<section class="card arthurstart"><b class="gross">Arthur prüft die ${nrs.length} ${nrs.length === 1 ? "Frage" : "Fragen"} vor</b><span class="help">Er prüft Fakten und Lösungen und trägt, was in den alten Fragen steht, in die neuen Felder ein (Hinweis zur Frage, Erklärung zur Auflösung). ${s.arthurAuto ? "Er arbeitet im Hintergrund über Dein Claude-Abo; sein Ergebnis erscheint hier von selbst." : "Die App legt einen Auftrag in den Ordner „00 SQUIZZZzZe/_Arthur/Aufträge“. Danach sagst Du Arthur Bescheid, und er legt sein Ergebnis daneben."}</span><span><button type="button" class="prim big" data-a="anarthur">An Arthur geben</button></span></section>`;
  const lauf = s.arthurLauf, von = `<span class="help">Auftrag vom ${tag(a.am)}: <b>${esc(a.datei.replace(/\.json$/, ""))}</b></span>`;
  // Automatischer Auftrag ohne Datei: für den Weg von Hand erst einen Auftrag als Datei ablegen
  const handweg = a.direkt ? `<details><summary>Arthur von Hand beauftragen</summary><div><span class="help">Dafür legt die App den Auftrag als Datei in „00 SQUIZZZzZe/_Arthur/Aufträge“. Danach sagst Du Arthur Bescheid.</span><div class="row"><button type="button" class="quiet c" data-a="anarthurhand">Auftrag als Datei ablegen</button></div></div></details>` : `<details><summary>Arthur von Hand beauftragen</summary><div><span class="help">Sag Arthur:</span><span class="note" id="satz">${esc(satzArthur(a))}</span><div class="row"><button type="button" class="quiet c" data-a="satzkopie">Satz kopieren</button><button type="button" class="quiet c" data-a="liesarthur">Ergebnis einlesen</button></div></div></details>`;
  const offen = !a.auto ? `<span class="help">Sag Arthur:</span><span class="note" id="satz">${esc(satzArthur(a))}</span><div class="row"><button type="button" class="prim" data-a="liesarthur">Ergebnis einlesen</button><button type="button" class="quiet c" data-a="satzkopie">Satz kopieren</button><button type="button" class="quiet c" data-a="anarthur">Neuen Auftrag geben</button></div>`
    : lauf?.stand === "fehler" ? `<div class="warn">${esc(lauf.fehler || "Arthur ist nicht fertig geworden.")}</div><div class="row"><button type="button" class="prim" data-a="arthurlos">Noch einmal versuchen</button><button type="button" class="quiet c" data-a="anarthur">Neuen Auftrag geben</button></div>${handweg}`
    : lauf?.stand === "laeuft" ? `<div class="arthurlauf" id="arthurlaeuft" role="status"><span class="spin" aria-hidden="true"></span><b class="gross">Arthur prüft gerade …</b><span class="muted">${nrs.length} Fragen, läuft seit ${dauer(lauf.seit)}. Er sucht im Netz nach Belegen; bei vielen Fragen dauert das einige Minuten.</span><span class="lbalken" aria-hidden="true"><i></i></span><span class="muted small">Du kannst hier warten. Sobald er fertig ist, erscheint sein Ergebnis hier von selbst. Die App bitte so lange offen lassen.</span></div>`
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
/**
 * Deck freigeben (Martin, 14.12.2026): nur, was zum Deck gehört, gezählt: Fragen, Bilder, Clips, Ton, Auflösungen, Clip des Decks.
 * Spielerklärung, Erklärfilm, Titelbild und Tasche sind auf der Seite „SQUIZZZzZ“ schon geprüft; hier nur eine Zeile, ob dort alles erledigt ist.
 */
function release() {
  const w = s.werk, nrs = w.block.fragen, F = (nr) => w.fragen.get(nr).f, n = nrs.length, z = nrs.filter((nr) => W.frei(F(nr), w)).length;
  const NAME = { bild: "Bilder", clip: "Clips", ton: "Ton", aufloesung: "Auflösungen" };
  const zeilen = Object.keys(NAME).map((r) => {
    const mit = nrs.filter((nr) => W.rollen(F(nr)).includes(r)); if (!mit.length) return "";
    const ok = mit.filter((nr) => F(nr).medien[r]).length, ohne = r === "aufloesung" ? nrs.filter((nr) => F(nr).weg?.includes("aufloesung")).length : 0;
    return zeileM(ok === mit.length, NAME[r], `${ok} von ${mit.length} bestätigt${ohne ? `, ${ohne === 1 ? "eine Frage" : ohne + " Fragen"} bewusst ohne Auflösung` : ""}`);
  }).join("");
  const filme = w.block.filme || [], fOk = filme.filter((m) => W.filmDatei(w, m)?.bestaetigt).length;
  const deck = filme.length ? zeileM(fOk === filme.length, filme.length === 1 ? "Clip des Decks" : "Clips des Decks", `${fOk} von ${filme.length} bestätigt`) : "";
  const offen = spielOffen(), was = [!erklFrei() && "Spielerklärung", ...[filmKey(), "titelbild"].filter((k) => !rundeInfo(k)?.bestaetigt).map((k) => W.RUNDE[k]), !tascheNr() && "Tasche"].filter(Boolean);
  const spiel = zeileM(!offen, "SQUIZZZzZ", offen ? `noch offen: ${was.join(", ")}` : "Spielerklärung, Erklärfilm, Titelbild und Tasche sind geprüft", offen ? `<button type="button" class="quiet rim" data-a="zuspiel">Zur Seite SQUIZZZzZ</button>` : "");
  return `<div>${zeileM(z === n, "Fragen", `${z} von ${n} freigegeben`, `<button type="button" class="quiet rim" data-a="zufragen">Ansehen</button>`)}${zeilen}${deck}</div><div>${spiel}</div><span class="help">${w.block.freigabe ? "Das Deck ist geprüft." : "Mit der Freigabe gilt das Deck als geprüft. Sind alle Decks des SQUIZZZzZes freigegeben, wird sein Ordner grün. Der alte Ordner bleibt, wo er ist."}</span>${modRunde()}`;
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
      if (inArbeit()) await speichereArbeit();
      const von = s.werk.spiel, ordner = await W.benenneUm(von, neu), datei = s.werk.pfad.split("/").pop();
      s.werk = await W.oeffne(`${ordner}/_App/Decks/${datei}`); s.bloecke = (await W.alleBloecke()).liste;
      s.hinweis = `Umbenannt in „${s.werk.spielInfo.name}“.`;
    });
  },
  // Alte, noch nicht übernommene Decks aus der Auswahl nehmen und zurückholen (Martin, 28.12.2026)
  altweg: (v) => {
    const a = s.auswahl.find((x) => x.path === v); if (!a || !confirm(`„${a.titel}“ löschen?\n\nEs verschwindet hier und in der Abendvorbereitung. Die alte Datei in der Fragensammlung bleibt liegen, unten auf dieser Seite kannst Du das Deck zurückholen.`)) return;
    return tue("Lösche …", async () => { await W.sortiereAus(v, a.spiel, true); s.auswahl = s.auswahl.filter((x) => x !== a); s.altWeg = [...(s.altWeg || []), a]; if (s.wahl === v) s.wahl = null; s.hinweis = `„${a.titel}“ ist gelöscht.`; });
  },
  altzurueck: (v) => tue("Hole zurück …", async () => {
    const a = s.altWeg.find((x) => x.path === v); if (!a) return;
    await W.sortiereAus(v, a.spiel, false); s.altWegAuf = true; await ladeAuswahl(); s.hinweis = `„${a.titel}“ ist wieder da.`;
  }),
  // Deck umbenennen (Martin, 28.12.2026)
  deckname: () => {
    const alt = s.werk.block.name, neu = prompt(`Neuer Name für das Deck „${alt}“?`, alt);
    if (neu == null || !neu.trim() || neu.trim() === alt) return;
    if (inArbeit()) liesFelder();
    return tue("Benenne um …", async () => {
      if (inArbeit()) await speichereArbeit();
      const name = await W.benenneDeck(s.werk, neu); s.bloecke = (await W.alleBloecke()).liste;
      s.hinweis = `Das Deck heißt jetzt „${name}“.`;
    });
  },
  neulesen: () => { if (inArbeit()) liesFelder(); return tue("Lese neu ein …", async () => {
    if (inArbeit()) await speichereArbeit();
    await ladeNotes();
    if (s.werk) { s.werk = await W.oeffne(s.werk.pfad); const weg = await W.pruefeDateien(s.werk); if (weg.length) s.hinweis = "Diese Dateien musst Du neu bestätigen:\n" + weg.join("\n"); s.rolle = null; s.edit = null; s.pick = null; s.altBild = null; }
    else if (!s.neu) await ladeStart();
  }); },
  home: () => { if (inArbeit()) liesFelder(); return tue("Lade …", async () => { if (inArbeit()) await speichereArbeit(); Object.assign(s, { folge: false, ansicht: "home", idee: null, stell: null, werk: null, neu: null, edit: null, rolle: null, wahl: null }); await ladeStart(); }); },
  pruefen: () => tue("Suche Rundendateien …", async () => { Object.assign(s, { ansicht: "werk", flow: "pruefen", schritt: "pick", wahl: null, neu: null, werk: null, suche: "" }); await ladeAuswahl(); }),
  stellen: () => tue("Lade Decks und Fragen …", async () => {
    const decks = await W.zumAuswaehlen(), namen = new Map();
    for (const o of await W.spiele()) { const st = await W.stand(o); if (st) namen.set(o, st.name || o); }
    decks.sort((a, b) => (namen.get(a.spiel) || a.spiel).localeCompare(namen.get(b.spiel) || b.spiel, "de", { numeric: true }) || a.name.localeCompare(b.name, "de", { numeric: true }));
    Object.assign(s, { ansicht: "werk", flow: "stell", schritt: "stell", werk: null, neu: null, edit: null, rolle: null, nr: null, folge: false, stell: { decks, namen: new Map([...namen].sort((a, b) => a[1].localeCompare(b[1], "de"))), art: "", wahl: new Map(), sq: [...namen.keys()][0] || "", sqEigen: false, name: "", eigen: false } });
    scrollTo(0, 0);
  }),
  stziel: (k) => { const e = s.stell; e.art = k; for (const { nr, x } of stellWahl()) if (W.wandelHindernis(x.f, k)) e.wahl.delete(nr); stellNeu(); },
  stfrage: (v) => { const i = v.lastIndexOf("|"), pfad = v.slice(0, i), nr = v.slice(i + 1), m = s.stell.wahl; if (m.get(nr) === pfad) m.delete(nr); else m.set(nr, pfad); stellNeu(); },
  stdeck: (pfad) => {
    const m = s.stell.wahl, d = s.stell.decks.find((x) => x.pfad === pfad), frei = d.fragen.filter((x) => m.get(x.nr) !== pfad && !stellSperre(d, x));
    if (!frei.length) for (const x of d.fragen) { if (m.get(x.nr) === pfad) m.delete(x.nr); }
    else for (const x of frei) if (!stellSperre(d, x)) m.set(x.nr, pfad);
    stellNeu();
  },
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
    if (s.edit && s.schritt !== "check") { liesFelder(); Object.assign(s.edit, frage().pruefung.arthur?.vorschlag || {}); return zeichne(); }
    if (s.edit) liesFelder();
    return tue("Übernehme Arthurs Vorschlag …", async () => { if (s.schritt === "check") await sicherePruefung(); const neu = await W.uebernimmArthur(s.werk, nr); if (s.nr === nr) s.nr = neu; s.edit = null; });
  },
  arthurhinweis: () => {
    const h = frage().pruefung.arthur?.hinweis || "", dazu = (alt) => [String(alt || "").trim(), h].filter(Boolean).join("\n");
    if (s.edit) { liesFelder(); s.edit.stichworte = dazu(s.edit.stichworte); return zeichne(); }   // beim Prüfen: ins Feld, gespeichert mit „Stimmt“ oder beim Wechsel
    return tue("Übernehme den Hinweis …", async () => { const f = frage(); await W.aendereFrage(s.werk, s.nr, { moderation: { ...f.moderation, stichworte: dazu(f.moderation?.stichworte) } }); });
  },
  arthurerledigt: () => { if (s.edit) liesFelder(); return tue("Speichere …", () => W.merkeArthur(s.werk, s.nr, { erledigt: new Date().toISOString() })); },
  arthurwieder: () => { if (s.edit) liesFelder(); return tue("Speichere …", () => W.merkeArthur(s.werk, s.nr, { erledigt: null })); },
  anarthurhand: () => tue("Lege den Auftrag ab …", () => W.anArthur(s.werk, { auto: false })),
  arthurneu: (i) => tue("Lege die Frage an …", async () => { await W.neuVonArthur(s.werk, +i); s.hinweis = "Die Frage steht jetzt am Ende des Decks."; }),
  zurpruefung: (nr) => (s.flow === "neu" ? tue("Öffne …", async () => { await gehe("check"); s.nr = nr; }) : (Object.assign(s, { folge: false, schritt: "check", nr, rolle: null, edit: null, fehler: "", hinweis: "" }), zeichne())),
  neufrage: () => { if (s.schritt === "bauen") return bau(neueFrage); liesFelder(); return tue("Lege an …", async () => { await sicherePruefung(); await neueFrage(); s.edit = null; s.pick = null; if (s.schritt !== "check") await oeffneEdit(); }); },
  bauraus: () => { if (confirm("Diese Frage aus dem Deck nehmen? Die Frage selbst bleibt gespeichert.")) tue("Speichere …", async () => { const i = s.werk.block.fragen.indexOf(s.nr); await W.herausnehmen(s.werk, s.nr); s.nr = s.werk.block.fragen[Math.min(i, s.werk.block.fragen.length - 1)] || null; s.rolle = null; await oeffneEdit(); }); },
  loeschen: (pfad) => loeschen(pfad), zurueckholen: (o) => tue("Hole zurück …", async () => { await W.holeZurueck(o); await ladeStart(); s.hinweis = "Das Deck ist wieder da."; }),
  bauweiter: () => bau(async () => { const nrs = s.werk.block.fragen, i = nrs.indexOf(s.nr), rund = [...nrs.slice(i + 1), ...nrs.slice(0, i)], offen = rund.find((nr) => maengel(s.werk.fragen.get(nr).f).length); if (!offen && i === nrs.length - 1 && direkt() && !maengel(frage()).length) return neueFrage(); s.nr = offen || nrs[i + 1] || s.nr; }),
  zurfrage: (nr) => tue("Öffne …", async () => { s.nr = nr; await gehe("bauen"); }),
  zurueck: () => {
    if (s.schritt === "check" && geaendert(true)) return tue("Speichere …", sicherePruefung).then(() => { if (!s.fehler) A.zurueck(); });
    Object.assign(s, { pick: null, fenster: null, tEdit: null, tascheEdit: false });
    const F = folge(), z = F[F.findIndex(([k]) => k === s.schritt) - 1]?.[0];
    if (!z) return A.home();
    if (z === "pick") return A.pruefen();
    if (s.flow === "neu") return s.schritt === "bauen" ? bau(() => gehe(z)) : tue("Speichere …", () => gehe(z));
    Object.assign(s, { folge: false, schritt: z, rolle: null, edit: null, fehler: "", hinweis: "" }); zeichne();
  },
  weiter: () => {
    if (s.schritt === "check" && geaendert(true)) return tue("Speichere …", sicherePruefung).then(() => { if (!s.fehler) A.weiter(); });
    if (s.schritt === "pick") { const a = s.auswahl.find((x) => x.path === s.wahl); return tue("Lese ein …", async () => { if (a.schon) return oeffneWerk(a.schon.pfad); await ladeNeu(a); await ladeNotes(); Object.assign(s, { schritt: "spiel", fenster: null, tEdit: null, tascheEdit: false }); scrollTo(0, 0); }); }
    if (s.schritt === "spiel" && !erklFrei()) {
      const st = aktStand();
      if (s.neu) s.neu.erklaerung = st;
      else return tue("Gebe die Spielerklärung frei …", () => W.gibErklaerungFrei(s.werk, st)).then(() => { if (!s.fehler && erklFrei()) A.weiter(); });
    }
    Object.assign(s, { pick: null, fenster: null, tEdit: null, tascheEdit: false });
    if (s.schritt === "stell") return tue("Lege das Deck an und kopiere Medien …", async () => {
      const e = s.stell, wahl = stellWahl().map(({ pfad, nr }) => ({ pfad, nr })), r = await W.stelleZusammen({ spiel: e.sq, name: e.name, art: e.art, wahl });
      await oeffneWerk(r.pfad); s.stell = null; s.bloecke = (await W.alleBloecke()).liste; scrollTo(0, 0);
      const n = wahl.length, f = (k) => `${k} ${k === 1 ? "Frage" : "Fragen"}`;
      s.hinweis = `Neues Deck mit ${f(n)} angelegt.` + (r.umgewandelt ? ` ${f(r.umgewandelt)} ${r.umgewandelt === 1 ? "hat" : "haben"} jetzt einen anderen Antworttyp. Bitte jede davon prüfen und freigeben.` : "") + (e.art === "multiplechoice" && r.umgewandelt ? "\nDie falschen Antworten sind nur ein Vorschlag aus den Lösungen der anderen Fragen." : "") + (r.luecken.length ? `\nHier fehlt noch die Antwort: Frage ${r.luecken.join(", ")}.` : "");
    });
    if (s.schritt === "idee") { liesIdee(); return tue("Lege an …", ideeFertig); }
    if (s.schritt === "material" && s.neu) return tue("Übernehme das Deck …", uebernimm);
    if (s.schritt === "release") return tue("Prüfe alle Dateien und gebe frei …", async () => { await W.gibBlockFrei(s.werk, aktStand()); });
    return naechsterSchritt();
  },
  bedarf: (r) => { merkeName(); const n = s.neu, an = n.bedarf.every((b) => b.includes(r)); n.bedarf = n.bedarf.map((b) => (an ? b.filter((x) => x !== r) : [...new Set([...b, r])])); zeichne(); },
  gemeinsam: (k) => { merkeName(); s.neu.doppelt[k].wahl = true; zeichne(); }, eigene: (k) => { merkeName(); s.neu.doppelt[k].wahl = false; zeichne(); },
  frage: (nr) => { if (s.schritt === "bauen") return bau(async () => { s.nr = nr; }); if (s.schritt === "check") return wechsle(() => { s.nr = nr; }); Object.assign(s, { nr, rolle: null, edit: null, fehler: "", hinweis: "" }); zeichne(); },
  zeige: (r) => { if (s.edit) liesFelder(); if (s.rolle === r) { s.rolle = null; return zeichne(); } const alt = !istM(r) && !(r in W.RUNDE) && W.datei(s.werk, s.nr, r)?.path === null; if (!alt || (s.altBild?.nr === s.nr && s.altBild.data)) { s.rolle = r; return zeichne(); } return tue("Lade Bild …", async () => { s.altBild = { nr: s.nr, data: await W.altesBild(s.werk, s.nr) }; s.rolle = r; }); },
  passt: (v) => { if (s.edit) liesFelder(); const r = v || s.rolle, key = istM(r) ? "film:" + r : r in W.RUNDE ? "runde:" + r : keyM(s.nr, r); if (!s.gesehen.has(key)) return; return tue("Kopiere und vergleiche …", async () => { if (istM(r)) { await W.bestaetigeFilm(s.werk, r, W.filmDatei(s.werk, r).path); s.rolle = null; return; } if (r in W.RUNDE) { await W.bestaetigeRunde(s.werk, r, W.rundenDatei(s.werk, r).path); s.rolle = null; return; } await W.bestaetige(s.werk, s.nr, r, W.datei(s.werk, s.nr, r).path); const f = frage(), next = W.rollen(f).find((x) => !f.medien[x] && W.datei(s.werk, s.nr, x)); s.rolle = null; if (next && next !== "bild") s.rolle = next; }); },
  // ---------- Schritte springen ----------
  springe: (k) => {
    if (s.schritt === "check" && geaendert(true)) return tue("Speichere …", sicherePruefung).then(() => { if (!s.fehler) A.springe(k); });
    const los = () => {
      if (s.flow === "neu" && s.werk) return s.schritt === "bauen" ? bau(() => gehe(k)) : tue("Öffne …", () => gehe(k));
      Object.assign(s, { schritt: k, rolle: null, edit: null, pick: null, fenster: null, gross: null, tEdit: null, tascheEdit: false, folge: false, fehler: "", hinweis: "", fragOffen: false });
      scrollTo(0, 0);
      return k === "spiel" ? tue("Lade …", ladeNotes) : zeichne();
    };
    if (s.schritt === "bauen" && s.edit) liesFelder();
    return los();
  },
  gross: (titel) => { const img = app.querySelector(".fp img[data-a=gross][data-v=\"" + CSS.escape(titel) + "\"]") || app.querySelector(".fp img[data-a=gross]"); if (!img) return; liesFelder(); s.gross = { src: img.src, titel }; zeichne(); },
  grosszu: () => { liesFelder(); s.gross = null; zeichne(); },
  fragauf: () => { liesFelder(); s.fragOffen = true; zeichne(); document.getElementById("fragwunsch")?.focus(); },
  fragzu: () => { liesFelder(); s.fragOffen = false; s.fragText = ""; zeichne(); },
  fraglos: () => {
    const wunsch = (document.getElementById("fragwunsch")?.value || "").trim(); liesFelder();
    if (!wunsch) { s.fragText = ""; return document.getElementById("fragwunsch")?.focus(); }
    const nr = s.nr, f = frage();
    return tue("Gebe Arthur Bescheid …", async () => {
      try { const datei = await W.fragArthur(s.werk, nr, wunsch, arthurBilder(f)); s.frag.set(nr, { datei, wunsch, seit: Date.now(), stand: "laeuft" }); }
      catch (e) { s.frag.set(nr, { wunsch, stand: "fehler", fehler: e.message || String(e) }); }
      s.fragOffen = false; s.fragText = "";
    });
  },
  // ---------- Seite „SQUIZZZzZ“ ----------
  erklfrei: () => { const st = aktStand(); if (s.neu) { s.neu.erklaerung = st; return zeichne(); } return tue("Gebe die Spielerklärung frei …", () => W.gibErklaerungFrei(s.werk, st)); },
  textedit: () => { const g = spielG(); if (!g) return; s.tEdit = { kurz: g.kurz, gespielt: g.gespielt, ablauf: g.ablauf, buehne: g.buehne }; zeichne(); },
  textweg: () => { s.tEdit = null; zeichne(); },
  textsichern: () => {
    const e = { ...s.tEdit }; app.querySelectorAll("[data-t]").forEach((x) => { e[x.dataset.t] = x.value; }); s.tEdit = e;
    const g = spielG(), warFrei = erklFrei();
    return tue("Schreibe in die Spiel-Note …", async () => {
      const notes = (await mac("sqNotes")).notes || [], n = notes.find((x) => x.name.normalize("NFC") === g.note.normalize("NFC"));
      if (!n) throw new Error("Die Spiel-Note ist nicht mehr da.");
      let t = N.setzeKurz(n.text, e.kurz); t = N.setzeAbschnitt(t, "So wird gespielt", e.gespielt); t = N.setzeAbschnitt(t, "Ablauf am Abend", e.ablauf); t = N.setzeAbschnitt(t, "Für die Bühne", e.buehne);
      if (t !== n.text) await mac("noteWrite", { name: n.name, text: t, base: n.sha });
      s.tEdit = null; await ladeNotes();
      s.hinweis = "In der Spiel-Note gespeichert." + (warFrei && !erklFrei() ? " Bitte die Spielerklärung neu freigeben." : "");
    });
  },
  // Dasselbe Deck als Keypad-Runde mit Anfangsbuchstaben (Martin, 27.12.2026)
  buchstaben: () => {
    const alt = s.werk.block.name, vor = /buzz-?in/i.test(alt) ? alt.replace(/buzz-?in/i, "Anfangsbuchstabe") : `${alt} Anfangsbuchstabe`;
    const name = prompt(`Name des neuen Decks. „${alt}“ bleibt, wie es ist.`, vor); if (!name?.trim()) return;
    return tue("Kopiere Fragen und Medien …", async () => {
      const r = await W.kopiereAlsBuchstaben(s.werk, name), n = s.werk.block.fragen.length; await oeffneWerk(r.pfad); s.bloecke = (await W.alleBloecke()).liste;
      s.hinweis = `Neues Deck mit ${n} Fragen angelegt. Die Anfangsbuchstaben sind vorgeschlagen, Artikel zählen nicht. Bitte jede Frage prüfen und freigeben.` + (r.ohne.length ? `\nOhne Buchstaben, weil die Lösung mit einer Zahl beginnt: Frage ${r.ohne.join(", ")}.` : "");
    });
  },
  fenster: (k) => { s.fenster = k; zeichne(); },
  fensterzu: () => { s.fenster = null; zeichne(); },
  rundeok: (k) => {
    const d = rundeInfo(k); if (!d || !s.gesehen.has("runde:" + k)) return;
    if (k.startsWith("erklaerfilm_") && !s.kannFilmJe) { s.fenster = null; s.fehler = "Für Erklärfilme je Spielart braucht es die neueste Mac-App. Bitte die App mit ⌘Q beenden und neu öffnen."; return zeichne(); }
    if (!s.werk) { s.neu.runde = { ...s.neu.runde, [k]: { path: d.path, ok: true } }; s.fenster = null; return zeichne(); }
    return tue("Kopiere und vergleiche …", async () => { await W.bestaetigeRunde(s.werk, k, d.path); s.fenster = null; });
  },
  rundewahl: async (k) => {
    if (s.werk) return waehle(k);
    const path = await waehleDatei({ titel: "Datei wählen: " + W.RUNDE[k], start: (rundeInfo(k)?.bestaetigt ? "" : rundeInfo(k)?.path || "").split("/").slice(0, -1).join("/") || s.neu.a.path.split("/").slice(0, -1).join("/") || "00 Fragensammlung", re: k === "titelbild" ? W.ROLLE_ART.bild : W.ROLLE_ART.clip });
    if (path) { s.neu.runde = { ...s.neu.runde, [k]: { path, ok: false } }; s.fenster = k; zeichne(); }
  },
  tascheedit: () => { s.tascheEdit = true; zeichne(); document.getElementById("tasche")?.focus(); },
  zuspiel: () => (s.flow === "neu" ? tue("Öffne …", () => gehe("spiel")) : (Object.assign(s, { schritt: "spiel", rolle: null, edit: null }), zeichne())),
  // ---------- Vollständigkeit ----------
  schalter: (r) => {
    if (s.neu) {
      merkeName(); const n = s.neu;
      if (r === "deck") return A.deckclip();
      const an = !neuAn(r); n.bedarf = n.bedarf.map((b) => (an ? [...new Set([...b, r])] : b.filter((x) => x !== r)));
      if (r === "aufloesung") n.ausClip = an ? n.ausClip : false;
      return zeichne();
    }
    const w = s.werk, an = !werkAn(r);
    if (r === "deck") {
      if (an) return waehle("neu");
      if (!confirm("Alle Clips des Decks herausnehmen? Die Dateien und ihre Nummern bleiben bestehen.")) return;
      return tue("Speichere …", async () => { for (const m of [...(w.block.filme || [])]) await W.entferneFilm(w, m); });
    }
    // Auflösung abschalten heißt bei Fragen mit Clip: „Keine Auflösung“ für jede dieser Fragen, ausdrücklich
    if (r === "aufloesung" && !an && w.block.fragen.some((nr) => W.brauchtAufloesung(w.fragen.get(nr).f))) {
      if (!confirm("Jede Frage mit Clip braucht eine Auflösung. Wirklich bei allen Fragen dieses Decks „Keine Auflösung“?")) return;
      return tue("Speichere …", async () => { await W.setzeBedarf(w, r, false); for (const nr of [...w.block.fragen]) if (W.rollen(w.fragen.get(nr).f).includes("aufloesung")) await W.weglassen(w, nr, "aufloesung"); });
    }
    return tue("Speichere …", () => W.setzeBedarf(w, r, an));
  },
  ausclipneu: () => { merkeName(); s.neu.ausClip = s.neu.ausClip === false; zeichne(); },
  zuaufl: () => { const w = s.werk, nr = w.block.fragen.find((x) => W.rollen(w.fragen.get(x).f).includes("aufloesung") && !W.datei(w, x, "aufloesung")); if (!nr) return; return s.flow === "neu" ? tue("Öffne …", async () => { await gehe("check"); s.nr = nr; }) : (Object.assign(s, { schritt: "check", nr, rolle: null, edit: null }), zeichne()); },
  // ---------- Arthur ----------
  ohnearthur: () => {
    if (s.arthurLauf?.stand === "laeuft" && !confirm("Arthur prüft gerade. Trotzdem ohne sein Ergebnis weiter?\nEr arbeitet im Hintergrund weiter; sein Ergebnis liest Du später hier ein.")) return;
    return naechsterSchritt();
  },
  // ---------- Fragen prüfen ----------
  stimmt: () => {
    liesFelder();
    return tue("Speichere und gebe frei …", async () => {
      await sicherePruefung();
      const w = s.werk, nr = s.nr, f = frage();
      for (const r of [...(f.film ? [f.film] : []), ...W.rollen(f)]) {
        const d = datR(r); if (!d || d.bestaetigt) continue;
        if (istM(r)) await W.bestaetigeFilm(w, r, d.path); else await W.bestaetige(w, nr, r, d.path);
      }
      await W.gibFrageFrei(w, nr); naechste();
    });
  },
  weglassen: (r) => { liesFelder(); return tue("Speichere …", async () => { s.nr = await W.weglassen(s.werk, s.nr, r, s.edit?.wo); s.pick = null; }); },
  braucht1: (r) => { liesFelder(); return tue("Speichere …", async () => { const f = frage(), b = f.braucht.includes(r) ? f.braucht.filter((x) => x !== r) : [...f.braucht, r]; s.nr = await W.aendereFrage(s.werk, s.nr, { braucht: b }, s.edit?.wo); }); },
  film1: (m) => { liesFelder(); return tue("Speichere …", async () => { s.nr = await W.aendereFrage(s.werk, s.nr, { film: m || null }, s.edit?.wo); }); },
  pick: () => { liesFelder(); const q = quellen(frage()); s.pick = { q: q[0]?.[0] || "frage" }; zeichne(); app.querySelector(".wahl")?.scrollIntoView({ block: "nearest" }); },
  pickq: (v) => { liesFelder(); s.pick = { q: v }; zeichne(); },
  pickzu: () => { liesFelder(); s.pick = null; zeichne(); },
  bildschritt: (v) => bildSchritt(+v),
  wspiel: () => { const v = app.querySelector("#wahlvideo"); if (v) v.paused ? v.play().catch(() => {}) : v.pause(); },
  grab: () => {
    const v = app.querySelector("#wahlvideo"); if (!v) return; v.pause(); liesFelder();
    const t = v.currentTime, p = v.dataset.pfad, name = v.dataset.name;
    return tue("Schneide das Bild aus dem Clip …", async () => { const { data } = await mac("clipBild", { path: p, zeit: t }); await W.aufloesungAusBild(s.werk, s.nr, data, `${name} bei ${uhr(t)}`); s.pick = null; });
  },
  suche: (r) => { if (s.edit) liesFelder(); return waehle(r); },
  ok: () => tue("Speichere …", async () => { await W.gibFrageFrei(s.werk, s.nr); naechste(); }),
  spaeter: () => (s.schritt === "check" ? wechsle(naechste) : (naechste(), zeichne())),
  raus: () => { if (confirm("Diese Frage aus dem Deck nehmen? Die Frage selbst bleibt gespeichert.")) tue("Speichere …", async () => { const nrs = s.werk.block.fragen, i = nrs.indexOf(s.nr); await W.herausnehmen(s.werk, s.nr); s.nr = s.werk.block.fragen[Math.min(i, s.werk.block.fragen.length - 1)]; s.rolle = null; s.edit = null; s.pick = null; }); },
  edit: () => tue("Öffne …", oeffneEdit),
  verwerfen: () => { s.edit = null; zeichne(); },
  wo: (v) => feld(() => { s.edit.wo = v; }), art: (v) => feld(() => { const e = s.edit; if (v !== e.art) { e.art = v; e.richtig = null; if (v === "buchstabe" && !e.buchstabe) e.buchstabe = anfangsbuchstabe(e.loesung) || ""; if ((v === "multiplechoice" || v === "reihenfolge") && e.antworten.length < 2) e.antworten = [...e.antworten, "", ""].slice(0, 2); } }),
  richtig: (k) => feld(() => { s.edit.richtig = +k; }), antneu: () => feld(() => s.edit.antworten.push("")),
  antweg: (k) => feld(() => { const e = s.edit; e.antworten.splice(+k, 1); if (e.richtig === +k) e.richtig = null; else if (e.richtig > +k) e.richtig--; }),
  braucht: (r) => { feld(() => { const b = s.edit.braucht; s.edit.braucht = b.includes(r) ? b.filter((x) => x !== r) : [...b, r]; }); if (s.schritt === "bauen") bau(async () => {}); },
  filmfuer: (m) => feld(() => { s.edit.film = m || null; }),
  deckclip: () => { merkeName(); const n = s.neu; if (n.deckClips) { n.gemerkt = n.deckClips; n.deckClips = null; } else n.deckClips = n.gemerkt || []; zeichne(); },
  clipweg: (m) => { if (confirm("Diesen Clip aus dem Deck nehmen? Die Datei und ihre Nummer bleiben bestehen.")) tue("Speichere …", async () => { await W.entferneFilm(s.werk, m); s.rolle = null; }); },
  sichern: () => { liesFelder(); return tue("Speichere …", sichern); },
  zufragen: () => { Object.assign(s, { schritt: "check", rolle: null, edit: null }); zeichne(); },
  ausclip: () => {
    if (!confirm("Für jede Frage ohne Auflösung nehme ich das letzte Bild ihres Clips.\nDie Freigabe des Decks fällt dabei; Du siehst Dir die Bilder beim Prüfen an und bestätigst sie.")) return;
    return tue("Hole die letzten Bilder aus den Clips …", async () => {
      const r = await W.aufloesungenAusClips(s.werk, (n, z) => { s.busy = `Hole Bild ${n} von ${z} …`; zeichne(); });
      s.werk = await W.oeffne(s.werk.pfad); s.bloecke = (await W.alleBloecke()).liste;
      if (r.fehler.length) throw new Error(`${r.n} Bilder vorgeschlagen, bei diesen ging es nicht:\n${r.fehler.join("\n")}`);
      s.hinweis = `${r.n} Auflösungsbilder vorgeschlagen. Beim Prüfen ansehen und bestätigen.`;
    });
  },
  tasche: () => { const v = document.getElementById("tasche").value.trim(); s.tascheEdit = false; if (!s.werk) { s.neu.tasche = v || null; return zeichne(); } return tue("Speichere …", () => W.setzeTasche(s.werk, v)); },
  modrunde: () => { const m = {}; app.querySelectorAll("[data-mod]").forEach((t) => { m[t.dataset.mod] = t.value; }); return tue("Speichere …", async () => { await W.aendereBlock(s.werk, { moderation: m }); s.hinweis = "Moderation gespeichert."; }); },
};
/** Felder einer Frage zum Bearbeiten. */
function editFuer(nr) { const f = s.werk.fragen.get(nr).f; return { nr, art: f.art, text: f.text, antworten: [...f.antworten], richtig: f.richtig, loesung: f.loesung, buchstabe: f.art === "buchstabe" ? f.richtig || "" : "", einheit: f.einheit, zusatz: f.zusatz, film: f.film, braucht: [...f.braucht], vorlesen: "", stichworte: "", aussprache: "", wissen: "", ...f.moderation, schlagwoerter: f.schlagwoerter.join(", "), geteilt: null, wo: "ueberall" }; }
async function oeffneEdit() { if (!s.nr) { s.edit = null; return; } s.rolle = null; s.edit = editFuer(s.nr); s.edit.geteilt = (await W.verwendet(s.nr)).length; }
/** Nächster Schritt in der Folge. */
function naechsterSchritt() {
  const F = folge(), n = F[F.findIndex(([k]) => k === s.schritt) + 1][0];
  if (s.flow === "neu") return s.schritt === "bauen" ? bau(() => gehe(n)) : tue("Speichere …", () => gehe(n));
  Object.assign(s, { folge: false, schritt: n, rolle: null, edit: null, pick: null, fehler: "", hinweis: "" }); scrollTo(0, 0); zeichne();
}
/** Beim Prüfen eine andere Frage zeigen: vorher Geändertes speichern (ohne Freigabe). */
function wechsle(setze) {
  const fertig = () => { setze(); Object.assign(s, { rolle: null, pick: null, edit: null, fehler: "", hinweis: "" }); };
  if (geaendert(true)) return tue("Speichere …", async () => { await sicherePruefung(); fertig(); });
  fertig(); zeichne(); scrollTo(0, 0);
}
/** Schritt wechseln und im Deck merken, damit Weitermachen dort beginnt. */
async function gehe(schritt) {
  const w = s.werk, e = w.block.entwurf; if (schritt !== "idee" && e.schritt !== schritt) await W.aendereBlock(w, { entwurf: { ...e, schritt } });
  if (!w.block.fragen.includes(s.nr)) s.nr = w.block.fragen[0] || null;
  Object.assign(s, { schritt, rolle: null, edit: null, folge: false, pick: null, fenster: null, tEdit: null, tascheEdit: false }); if (schritt === "idee") s.idee = { typ: "fest", ...e, liste: [] };
  if (schritt === "spiel") await ladeNotes();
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
const inArbeit = () => (s.schritt === "bauen" || s.schritt === "check") && !!s.edit && !!s.werk;
const speichereArbeit = () => (s.schritt === "check" ? sicherePruefung() : sichern());
const merkeName = () => { const n = document.getElementById("blockname"); if (n && s.neu) s.neu.name = n.value; };
function liesFelder() {
  const e = s.edit; if (!e) return;
  const box = app.querySelector("[data-fnr]"); if (box && e.nr && box.dataset.fnr !== e.nr) return;   // Felder einer anderen Frage
  app.querySelectorAll("[data-e]").forEach((t) => { e[t.dataset.e] = t.value; }); app.querySelectorAll("[data-ant]").forEach((t) => { e.antworten[+t.dataset.ant] = t.value; }); }
function feld(f) { liesFelder(); f(); const offen = [...app.querySelectorAll("details")].map((d) => d.open); zeichne(); app.querySelectorAll("details").forEach((d, i) => { d.open = offen[i]; }); }
function naechste() {
  const nrs = s.werk.block.fragen, i = nrs.indexOf(s.nr), rund = [...nrs.slice(i + 1), ...nrs.slice(0, i)];
  s.nr = s.schritt === "check" ? naechsteOffene() || s.nr : rund.find((nr) => !W.frei(s.werk.fragen.get(nr).f, s.werk)) || rund[0] || s.nr; s.rolle = null; s.edit = null; s.pick = null; s.fehler = ""; s.hinweis = "";
}
async function uebernimm() {
  const n = s.neu, g = n.a.g;
  for (const d of n.doppelt) if (d.wahl) n.gemeinsam.set(d.i, d.hit); else n.gemeinsam.delete(d.i);
  const pfad = await W.uebernehme({ spiel: n.a.spiel, name: n.name, runde: n.runde, vorschlag: n.vorschlag, bedarf: n.bedarf, deckClips: n.deckClips, gemeinsam: n.gemeinsam, spielInfo: { steckbrief: g?.id, titelbild: g?.titelbild, erklaerfilm: g?.erklaerfilm, tasche: g?.tasche } });
  const w = await W.oeffne(pfad); if (jeArt()) await W.setzeFilmJe(w);
  // Was Martin auf der Seite „SQUIZZZzZ“ schon entschieden hat: Erklärfilm, Titelbild, Tasche, Spielerklärung
  for (const [k, x] of Object.entries(n.runde || {})) { if (W.rundenDatei(w, k)?.path !== x.path) await W.andereRundenDatei(w, k, x.path); if (x.ok) await W.bestaetigeRunde(w, k, W.rundenDatei(w, k).path); }
  if (n.tasche !== undefined && n.tasche !== w.spielInfo.tasche) await W.setzeTasche(w, n.tasche);
  if (n.erklaerung != null && !W.erklaerungFrei(w, n.erklaerung)) await W.gibErklaerungFrei(w, n.erklaerung);
  // Neue Decks: Auflösungsbilder gleich aus den Clips vorschlagen, wo keine dabei sind (abschaltbar auf der Seite Vollständigkeit)
  if (s.kannClipBild && n.ausClip !== false && W.ohneAufloesung(w).length) { const r = await W.aufloesungenAusClips(w); if (r.fehler.length) s.fehler = r.fehler.join("\n"); }
  await oeffneWerk(pfad, "arthur");
}
function ausEdit() {
  const e = s.edit, mc = e.art === "multiplechoice", opt = mc || e.art === "reihenfolge", antworten = opt ? e.antworten.map((a) => a.trim()) : [];
  const zahl = () => { const t = e.loesung.replace(/\s/g, "").replace(",", "."); return t !== "" && Number.isFinite(+t) ? +t : null; };
  const richtig = mc ? (antworten[e.richtig] ? e.richtig : null) : e.art === "buchstabe" ? einBuchstabe(e.buchstabe) : e.art === "zahl" || e.art === "nearest" ? zahl() : null;
  // Beim Prüfen ändern Knöpfe Medien und Clip sofort; dann gilt der Stand der Frage, nicht der beim Öffnen
  const f0 = s.schritt === "check" && s.werk?.fragen.has(e.nr) ? s.werk.fragen.get(e.nr).f : null;
  const neu = { art: e.art, text: e.text.trim(), antworten, richtig, loesung: mc ? antworten[richtig] || "" : opt ? antworten.join(" → ") : e.loesung.trim(), zusatz: e.zusatz.trim(), einheit: e.art === "zahl" || e.art === "nearest" ? e.einheit.trim() : "", braucht: f0 ? f0.braucht : e.braucht, film: f0 ? f0.film : e.film || null,
    moderation: { vorlesen: e.vorlesen, stichworte: e.stichworte, aussprache: e.aussprache, wissen: e.wissen }, schlagwoerter: e.schlagwoerter.split(",").map((x) => x.trim()).filter(Boolean) };
  return neu;
}
async function sichern() { s.nr = await W.aendereFrage(s.werk, s.nr, ausEdit(), s.edit.wo); s.edit = null; }
/**
 * Beim Prüfen nur speichern, was Martin geändert hat. So fällt die Freigabe nicht, wenn er nur den Hinweis ergänzt;
 * „richtig“ wird nur neu gesetzt, wenn sich Lösung, Antworten oder Art ändern (bei Zahlen rechnet die App es aus der Lösung).
 */
function aenderungen() {
  if (!s.edit || !s.werk?.fragen.has(s.edit.nr)) return {};
  const f = s.werk.fragen.get(s.edit.nr).f, n = ausEdit(), d = {};
  const glatt = (x) => (typeof x === "string" ? x.trim() : Array.isArray(x) ? x.map(glatt) : x ?? null), gl = (a, b) => JSON.stringify(glatt(a)) === JSON.stringify(glatt(b));
  for (const k of ["art", "text", "antworten", "loesung", "zusatz", "einheit", "schlagwoerter"]) if (!gl(n[k], f[k])) d[k] = n[k];
  const m = (x) => ({ vorlesen: x?.vorlesen || "", stichworte: x?.stichworte || "", aussprache: x?.aussprache || "", wissen: x?.wissen || "" });
  if (!gl(m(n.moderation), m(f.moderation))) d.moderation = { ...f.moderation, ...m(n.moderation) };
  if ((["multiplechoice", "buchstabe"].includes(n.art) || "loesung" in d || "art" in d || "antworten" in d) && !gl(n.richtig, f.richtig)) d.richtig = n.richtig;
  return d;
}
/** lesen: vorher die Felder lesen (nur, wenn die Seite gerade die Felder dieser Frage zeigt, also beim Klick). */
function geaendert(lesen) { if (s.schritt !== "check" || !s.edit || s.edit.nr !== s.nr) return false; if (lesen) liesFelder(); return Object.keys(aenderungen()).length > 0; }
async function sicherePruefung() {
  if (!s.edit || s.edit.nr !== s.nr) return;
  const d = aenderungen(); if (Object.keys(d).length) s.nr = await W.aendereFrage(s.werk, s.nr, d, s.edit.wo);
  s.edit = null;
}
/** Datei wählen: Liste der passenden Dateien, startet im alten Ordner. */
async function waehle(rolle) {
  const re = rolle === "neu" || istM(rolle) ? { test: W.istClip } : rolle === "titelbild" ? W.ROLLE_ART.bild : rolle in W.RUNDE ? W.ROLLE_ART.clip : W.ROLLE_ART[rolle];
  const path = await waehleDatei({ titel: "Datei wählen: " + (rolle === "neu" ? "Clip je Deck" : istM(rolle) ? "Clip " + rolle : W.ROLLEN[rolle] || W.RUNDE[rolle]), start: ((() => { const d = rolle in W.RUNDE ? rundeInfo(rolle) : datR(rolle); return d && !d.bestaetigt ? d.path : ""; })() || s.werk.block.quelle?.datei || "").split("/").slice(0, -1).join("/") || "00 Fragensammlung", re });
  if (path) tue("Speichere …", async () => { if (rolle === "neu") rolle = await W.neuerFilm(s.werk, path); else if (istM(rolle)) await W.andererFilm(s.werk, rolle, path); else if (rolle in W.RUNDE) await W.andereRundenDatei(s.werk, rolle, path); else await W.andereDatei(s.werk, s.nr, rolle, path); for (const k of [keyM(s.nr, rolle), "film:" + rolle, "runde:" + rolle]) s.gesehen.delete(k); s.rolle = s.schritt === "check" ? null : rolle; if (s.schritt === "spiel" && rolle in W.RUNDE) { s.rolle = null; s.fenster = rolle; } });
}
/** Bereich anzeigen. Liefert eine Funktion zum Aufräumen beim Verlassen. */
export function start(el) {
  app = el;
  const klick = (ev) => { const b = ev.target.closest("[data-a]"); if (b && !b.disabled && !ende) A[b.dataset.a](b.dataset.v); };
  const tippen = (ev) => { if (s.schritt === "check" && (ev.target.dataset?.e || ev.target.dataset?.ant)) { const h = app.querySelector("#haupt"); if (h) { liesFelder(); h.outerHTML = hauptPruefen(); } return; } if (ev.target.id === "stname" && s.stell) { s.stell.name = ev.target.value; s.stell.eigen = !!s.stell.name.trim(); app.querySelector(".foot").outerHTML = fuss(); return; } if (ev.target.id !== "suche") return; s.suche = ev.target.value; const q = norm(s.suche); document.getElementById("pickliste").innerHTML = pickListe(s.auswahl.filter((a) => !q || norm(a.titel).includes(q))); };
  const absenden = (ev) => { ev.preventDefault(); if (ende) return; const f = document.getElementById("sneu"), text = f.value.trim(); if (!text) return f.focus(); const arten = s.werk.block.entwurf.arten.length ? s.werk.block.entwurf.arten : Object.keys(ART_NAME), art = arten.includes(s.sArt) ? s.sArt : arten[0]; s.sText = text; tue("Speichere …", async () => { await W.ergaenzeFrage(s.werk, { text, art }); s.sText = ""; }).then(() => document.getElementById("sneu")?.focus()); };
  // ⌘↩ im Textfeld fügt hinzu
  const taste = (ev) => { if (ev.target.id === "sneu" && ev.key === "Enter" && (ev.metaKey || ev.ctrlKey)) absenden(ev); };
  const wechsel = (ev) => { if (ev.target.id === "stsq" && s.stell) { s.stell.sq = ev.target.value; s.stell.sqEigen = true; stellName(); return zeichne(); } if (ev.target.dataset.i === "sq") idee((e) => { if (!e.name.trim() || /^Deck \d+$/.test(e.name)) e.name = naechstesDeck(e); vorbelegen(e); }); };
  // Leertaste = großer Knopf beim Prüfen, ← → = Bild für Bild beim Wählen des Auflösungsbilds, Esc schließt Fenster und Bildwahl
  const tasten = (ev) => {
    if (ev.metaKey || ev.ctrlKey || ev.altKey || !app.isConnected || ende) return;
    const z = ev.target, feld = z.closest?.("input:not([type=range]),textarea,select,[contenteditable]");
    if (ev.key === "Escape") { if (s.gross) { liesFelder(); s.gross = null; zeichne(); } else if (s.fenster) { s.fenster = null; zeichne(); } else if (s.pick) { liesFelder(); s.pick = null; zeichne(); } return; }
    if (feld) return;
    if (s.pick && (ev.key === "ArrowLeft" || ev.key === "ArrowRight")) { ev.preventDefault(); bildSchritt((ev.key === "ArrowRight" ? 1 : -1) * (ev.shiftKey ? 25 : 1)); return; }
    if (ev.key === " " && s.schritt === "check" && !s.pick && !s.fenster && !s.gross && !z.closest?.("button,video,audio,a,summary,input")) { const b = app.querySelector("#haupt"); if (b && !b.disabled) { ev.preventDefault(); b.click(); } }
  };
  document.addEventListener("keydown", tasten);
  app.addEventListener("submit", absenden); app.addEventListener("keydown", taste); app.addEventListener("change", wechsel);
  for (const [n, f] of Object.entries(ZIEHEN)) el.addEventListener(n, f);
  app.addEventListener("click", klick); app.addEventListener("input", tippen);
  zeichne();
  if (isMac() && !s.bloecke) tue("Lade …", ladeStart);
  const uhr = setInterval(() => { arthurPruefen(); fragPruefen(); }, 3000);
  return () => { clearInterval(uhr); document.removeEventListener("keydown", tasten); if (inArbeit() && !ende && app.querySelector("[data-e]")) { liesFelder(); const bau = s.schritt === "bauen"; tue("Speichere …", async () => { await speichereArbeit(); if (bau) await oeffneEdit(); }); } for (const [n, f] of Object.entries(ZIEHEN)) el.removeEventListener(n, f); el.removeEventListener("submit", absenden); el.removeEventListener("keydown", taste); el.removeEventListener("change", wechsel); app.removeEventListener("click", klick); app.removeEventListener("input", tippen); s.rolle = null; app = document.createElement("div"); };
}
