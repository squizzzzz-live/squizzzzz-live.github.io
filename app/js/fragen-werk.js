// Fragenmanager F3: alte Decks übernehmen, Dateien bestätigen, Fragen und Blöcke freigeben.
// Ohne Oberfläche, damit es sich testen lässt. Regeln: APP-007 im Vault, Abschnitte 4 bis 9.
import { mac, listDir, readText, gameRead, gameWrite, gameAdopt, gameImage, gameLabel, mediaHash } from "./mac.js?v=202612282005";
import { ART_NAME, FORMAT, anfangsbuchstabe, leseRunde, maengel, norm, schluessel } from "./fragen.js?v=202612282005";
import { vergebeNummern } from "./fragen-ablage.js?v=202612282005";
import { NEU } from "./ordner.js?v=202612282005";
import { AUDIO, VIDEO, mapByNumber } from "./clipmap.js?v=202612282005";
import * as N from "./notes-werk.js?v=202612282005";
import { parseGames, frontmatter } from "./games.js?v=202612282005";
import { zahl } from "./live.js?v=202612282005";

export const ROLLEN = { clip: "Clip", aufloesung: "Auflösung", bild: "Bild", ton: "Ton" };
// Bilder: alle gängigen Formate (Martin, 13.12.2026)
export const ROLLE_ART = { clip: /\.(mp4|mov|m4v)$/i, aufloesung: /\.(mp4|mov|m4v|jpe?g|png|gif|webp|heic|heif|avif|tiff?|bmp)$/i, bild: /\.(jpe?g|png|gif|webp|heic|heif|avif|tiff?|bmp)$/i, ton: /\.(mp3|wav|aiff?|m4a|aac)$/i };
const VERZEICHNIS = "_App/System/Fragenverzeichnis.json";
const jetzt = () => new Date().toISOString();
const endung = (p) => (p.match(/\.[^./]+$/) || [""])[0].toLowerCase();
const kopie = (x) => JSON.parse(JSON.stringify(x));
const gleich = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** Ordner- oder Dateiname, der auf dem Mac erlaubt ist. */
export function sichererName(s) {
  const n = String(s ?? "").normalize("NFC").replace(/[/\\:\u0000-\u001f\u007f]+/g, "-").replace(/\s+/g, " ").replace(/^[.\s_]+/, "").trim().slice(0, 80).trim();
  if (!n) throw new Error("Der Name ist leer.");
  return n;
}
const fragePfad = (spiel, nr) => `${spiel}/_App/Fragen/${nr}.json`;
export const blockPfad = (spiel, name) => `${spiel}/_App/Decks/${sichererName(name)}.json`;

async function dateien(dir) { try { return (await listDir(dir)).filter((f) => !f.dir).map((f) => f.name); } catch (e) { if (await gibtEs(dir)) throw e; return []; } }
export async function gibtEs(dir) {
  const teile = dir.split("/");
  for (let i = 0; i < teile.length; i++) if (!(await listDir(teile.slice(0, i).join("/"))).some((f) => f.dir && f.name.normalize("NFC") === teile[i].normalize("NFC"))) return false;
  return true;
}

// ---------- Überblick ----------
/** Alle Spielordner in „00 SQUIZZZzZe“. */
export async function spiele() {
  if (!(await gibtEs(NEU))) return [];
  return (await listDir(NEU)).filter((f) => f.dir && !f.name.startsWith("_")).map((f) => f.name.normalize("NFC"));
}

/** Alle Blöcke: [{ spiel, pfad, sha, block }] · unlesbare in fehler. */
export async function alleBloecke() {
  const liste = [], fehler = [];
  for (const spiel of await spiele()) for (const n of await dateien(`${NEU}/${spiel}/_App/Decks`)) {
    if (!/\.json$/i.test(n)) continue;
    const pfad = `${spiel}/_App/Decks/${n.normalize("NFC")}`;
    try { const r = await gameRead(pfad); if (r) { pruefeFormat(r.data); liste.push({ spiel, pfad, sha: r.sha, block: r.data }); } } catch (e) { fehler.push({ pfad, grund: e.message || String(e) }); }
  }
  return { liste, fehler };
}
function pruefeFormat(d) { if (d.format !== FORMAT) throw new Error("Unbekanntes Format, die Datei bleibt unberührt."); }

/** Alle Fragen aus „00 SQUIZZZzZe“: [{ spiel, f }]. */
export async function alleFragen() {
  const out = [];
  for (const spiel of await spiele()) for (const n of await dateien(`${NEU}/${spiel}/_App/Fragen`)) {
    if (!/^F\d+\.json$/.test(n)) continue;
    const r = await gameRead(`${spiel}/_App/Fragen/${n}`);
    if (r) out.push({ spiel, f: r.data });
  }
  return out;
}

/** Was zu einem SQUIZZZzZ schon festliegt (Titelbild, Erklärfilm, Tasche), oder null. Gilt für alle seine Decks. */
export async function stand(name) { const r = await gameRead(`${sichererName(name)}/_App/squizzzzz.json`); return r ? r.data : null; }

/** Gibt es diese Frage schon? Map: Schlüssel (mit Bild) → { nummer, spiel }. */
export async function vorhandene() {
  const m = new Map();
  for (const { spiel, f } of await alleFragen()) { const s = schluessel(f), k = s.genau + "\u0004" + s.bild; if (!m.has(k)) m.set(k, { nummer: f.nummer, spiel }); }
  return m;
}
export const vergleich = (e) => e.schluessel.genau + "\u0004" + e.schluessel.bild;

// ---------- Vorschlag für die Dateien ----------
/** Ordnet Clips und Auflösungen nach Nummer zu. Nichts wird geraten, Unklares bleibt offen. */
export async function dateiVorschlag(runde, medien) {
  const dir = runde.path.split("/").slice(0, -1).join("/"), namen = await dateien(dir), n = runde.fragen.length;
  const art = medien === "Film" ? "video" : medien === "Ton" ? "audio" : null;
  const out = runde.fragen.map(() => ({})), bedarf = runde.fragen.map((e) => (e.bild ? ["bild"] : []));
  let unklar = [];
  if (art) {
    const r = mapByNumber(namen, art, n);
    // Ein oder zwei Clips ohne Nummer und keiner mit: ein Clip für das ganze Deck (Muhviestar, Zehnerkarte).
    const ohne = namen.filter((x) => !x.startsWith(".") && !/^n\./i.test(x) && (VIDEO.test(x) || AUDIO.test(x)));
    if (!r.clips.size && ohne.length && ohne.length <= 2 && n > 2) return { vorschlag: out, bedarf, unklar: [], dir, deckClips: ohne.map((x) => `${dir}/${x}`) };
    const rolle = art === "video" ? "clip" : "ton";
    // Mehrfach vergebene Nummern sind nicht eindeutig: für diese Fragen kein Vorschlag.
    const doppelt = new Set(r.dup.map((x) => parseInt(x, 10)));
    for (let q = 1; q <= n; q++) {
      bedarf[q - 1].push(rolle);
      if (r.clips.has(q) && !doppelt.has(q)) out[q - 1][rolle] = `${dir}/${r.clips.get(q)}`;
      if (r.solves.has(q) && !doppelt.has(q)) { out[q - 1].aufloesung = `${dir}/${r.solves.get(q)}`; bedarf[q - 1].push("aufloesung"); }
    }
    unklar = [...r.dup, ...r.loose, ...r.extra.map((q) => r.clips.get(q))];
  }
  return { vorschlag: out, bedarf, unklar, dir, deckClips: null };
}

// ---------- Übernehmen ----------
/**
 * Alten Block in „00 SQUIZZZzZe“ anlegen. Originale bleiben unverändert.
 * gemeinsam: Map Fragenindex → { nummer } einer vorhandenen Frage, die mitbenutzt werden soll.
 * Reihenfolge: erst der Block mit allen Nummern, dann die Fragen. Bricht es ab, holt oeffne() den Rest nach.
 */
export async function uebernehme({ spiel, name, runde, vorschlag, bedarf, deckClips = null, gemeinsam = new Map(), spielInfo = {} }) {
  const ordner = sichererName(spiel), pfad = await neuerDeckPfad(ordner, name);
  const eigene = runde.fragen.map((_, i) => i).filter((i) => !gemeinsam.has(i));
  const neu = eigene.length ? await vergebeNummern("F", eigene.length) : [];
  const nr = runde.fragen.map((_, i) => gemeinsam.get(i)?.nummer ?? neu[eigene.indexOf(i)]);
  // deckClips: Liste der Clips für das ganze Deck ([] = gebraucht, aber noch keiner gefunden), null = keiner
  const filme = deckClips ? await vergebeNummern("M", Math.max(1, deckClips.length)) : [];
  const filmFuer = filme[0] || null;
  const block = {
    format: FORMAT, name, squizzzzz: ordner, fragen: nr, filme,
    quelle: { datei: runde.path, stellen: Object.fromEntries(eigene.map((i) => [nr[i], i + 1])) },
    vorschlag: Object.fromEntries(eigene.map((i) => [nr[i], vorschlag[i]])), bedarf: Object.fromEntries(eigene.map((i) => [nr[i], bedarf[i]])), filmVorschlag: Object.fromEntries(filme.map((m, k) => [m, deckClips[k] || null])), filmFuer,
    moderation: { anmoderation: "", regeln: "", abmoderation: "" }, arthur: null, freigabe: null, uebernommen: jetzt(),
  };
  if (!(await gameRead(`${ordner}/_App/squizzzzz.json`))) await gameWrite(`${ordner}/_App/squizzzzz.json`, { format: FORMAT, name: spiel, steckbrief: spielInfo.steckbrief || null, titelbild: null, erklaerfilm: null, tasche: spielInfo.tasche || null, vorschlag: { titelbild: spielInfo.titelbild || null, erklaerfilm: spielInfo.erklaerfilm || null } }, "");
  await gameWrite(pfad, block, "");
  for (const m of filme) await legeFilmAn(ordner, m, block.filmVorschlag[m]);
  for (const i of eigene) await legeFrageAn(ordner, nr[i], runde.fragen[i].frage, bedarf[i], filmFuer);
  await gameLabel(ordner, "orange").catch(() => {});
  await stimmeNote(ordner).catch((e) => { noteMeldungen.push(`Spiel-Note nicht aktualisiert: ${e.message || e}`); });
  await mac("gameFolders", { folder: ordner }).catch(() => {});   // leere Vorlagen-Ordner für Martins Arbeitsdateien
  return pfad;
}
// ---------- Neu entwickeln ----------
/** Namen der Decks eines SQUIZZZzZes, die es in der App schon gibt. */
export async function deckNamen(squizzzzz) { const o = sichererName(squizzzzz); return (await alleBloecke()).liste.filter((x) => norm(x.spiel) === norm(o)).map((x) => x.block.name); }

/** Platz für ein neues Deck. Gleich heißen darf keins; liegt am Platz ein umbenanntes Deck (die Datei behält ihren Namen), kommt „(2)“ dazu. */
async function neuerDeckPfad(ordner, name) {
  if ((await deckNamen(ordner)).some((x) => norm(x) === norm(name))) throw new Error("Dieses Deck gibt es schon.");
  let p = blockPfad(ordner, name);
  for (let k = 2; await gameRead(p); k++) p = blockPfad(ordner, `${sichererName(name).slice(0, 72)} (${k})`);
  return p;
}
/**
 * Deck umbenennen (Martin, 28.12.2026): nur der Name, dazu die Zeile in der Spiel-Note. Die Datei behält ihren Platz,
 * daran hängen Abende und Fragenverzeichnis. Die Freigabe bleibt, an den Fragen ändert sich nichts.
 */
export async function benenneDeck(w, neuerName) {
  const neu = String(neuerName ?? "").normalize("NFC").replace(/\|/g, "-").replace(/\s+/g, " ").trim(), alt = w.block.name;
  sichererName(neu); if (neu === alt) return alt;
  if ((await alleBloecke()).liste.some((x) => x.pfad !== w.pfad && x.spiel === w.spiel && norm(x.block.name) === norm(neu))) throw new Error(`Ein Deck „${neu}“ gibt es bei diesem SQUIZZZzZ schon.`);
  await schreibeBlock(w, (b) => { b.name = neu; });
  await stimmeNote(w.spiel, { pfad: w.pfad, alt }).catch((e) => { noteMeldungen.push(`Das Deck ist umbenannt, die Zeile in der Spiel-Note aber nicht: ${e.message || e}`); });
  return neu;
}

/**
 * Leeres Deck anlegen, auf Wunsch mit neuem SQUIZZZzZ.
 * neu: true = das SQUIZZZzZ darf es noch nicht geben. Reihenfolge: erst das SQUIZZZzZ, dann das Deck.
 */
export async function neuesDeck({ squizzzzz, neu, name, idee = "", arten = [], ziel = 10, braucht = [], clipJeDeck = false, direkt = false, spielInfo = {} }) {
  const titel = squizzzzz.trim(), ordner = sichererName(titel), deck = name.trim();
  const da = (await spiele()).find((x) => norm(x) === norm(ordner));
  if (neu && da) throw new Error("Dieses SQUIZZZzZ gibt es schon.");
  if (da && da !== ordner) throw new Error(`Das SQUIZZZzZ heißt schon „${da}“. Bitte genau so schreiben.`);
  const pfad = await neuerDeckPfad(ordner, deck);
  // Neues SQUIZZZzZ ohne Steckbrief: Spiel-Note anlegen (Martin, 14.12.2026)
  let steckbrief = spielInfo.steckbrief || null;
  if (neu && !steckbrief && !(await gameRead(`${ordner}/_App/squizzzzz.json`))) steckbrief = await legeNoteAn(titel, idee).catch((e) => { noteMeldungen.push(`Spiel-Note nicht angelegt: ${e.message || e}`); return null; });
  if (!(await gameRead(`${ordner}/_App/squizzzzz.json`))) await gameWrite(`${ordner}/_App/squizzzzz.json`, { format: FORMAT, name: titel, steckbrief, idee: neu ? idee : "", titelbild: null, erklaerfilm: null, tasche: spielInfo.tasche || null, vorschlag: { titelbild: spielInfo.titelbild || null, erklaerfilm: spielInfo.erklaerfilm || null } }, "");
  const filme = clipJeDeck ? await vergebeNummern("M", 1) : [];
  await gameWrite(pfad, { format: FORMAT, name: deck, squizzzzz: ordner, fragen: [], filme, quelle: null, vorschlag: {}, bedarf: {}, filmVorschlag: Object.fromEntries(filme.map((m) => [m, null])), filmFuer: filme[0] || null,
    entwurf: { idee, arten, ziel, braucht, direkt, schritt: direkt ? "bauen" : "sammeln" }, moderation: { anmoderation: "", regeln: "", abmoderation: "" }, arthur: null, freigabe: null, angelegt: jetzt() }, "");
  for (const m of filme) await legeFilmAn(ordner, m, null);
  await gameLabel(ordner, "orange").catch(() => {});
  await mac("gameFolders", { folder: ordner }).catch(() => {});
  await etikett(ordner);   // auch die Spiel-Note bekommt das neue Deck
  return pfad;
}
/** Lässt sich dieses Deck als Anfangsbuchstaben-Deck kopieren? */
export const kannBuchstaben = (w) => w.block.fragen.length > 0 && w.block.fragen.every((nr) => ["buzzin", "multiplechoice"].includes(w.fragen.get(nr).f.art));
/**
 * Dieselben Fragen als neues Deck, Antwort per Anfangsbuchstabe (Martin, 27.12.2026: 4 Gewinnt mal Buzzin, mal Keypad).
 * Eigene Nummern, mit dem Original verknüpft; bestätigte Bilder, Clips und Auflösungen kommen mit. Buchstabe als Vorschlag,
 * freigeben muss Martin jede Frage. Das Deck wird zuletzt geschrieben: Bricht es ab, bleibt das alte Deck unberührt.
 */
export async function kopiereAlsBuchstaben(w, name) {
  if (!name.trim()) throw new Error("Bitte das Deck benennen.");
  if (!kannBuchstaben(w)) throw new Error("Das geht nur mit Buzzin- und Multiple-Choice-Fragen.");
  const { pfad, luecken } = await stelleZusammen({ spiel: w.spiel, name, art: "buchstabe", wahl: w.block.fragen.map((nr) => ({ pfad: w.pfad, nr })) });
  return { pfad, ohne: luecken };
}

// ---------- Deck neu zusammenstellen (Martin, 28.12.2026) ----------
/** In diese Antworttypen lassen sich Fragen umwandeln. Sequence fehlt: Dafür braucht jede Frage eine neue Reihenfolge. */
export const ZIEL_ARTEN = ["buzzin", "multiplechoice", "buchstabe", "zahl", "nearest"];
/** Zahl und Einheit aus einer Lösung („300“, „12,5 Meter“), sonst null. Mehr als ein Wort dahinter ist ein Titel, keine Einheit. */
export function zahlAus(loesung) {
  const m = /^\s*(-?\d[\d.\s]*(?:,\d+)?)\s*([\p{L}%€°²³/.]{0,20})\s*$/u.exec(String(loesung ?? "")); if (!m) return null;
  const z = zahl(m[1]); return z === null ? null : { zahl: z, einheit: m[2].trim() };
}
/** Warum sich die Frage nicht in diesen Antworttyp umwandeln lässt; "" = geht. art "" = wie im Original. */
export function wandelHindernis(f, art) {
  if (!art || f.art === art) return "";
  if (f.art === "reihenfolge" && art !== "buzzin") return "Sequence-Frage";
  const n = f.art === "zahl" || f.art === "nearest";
  if ((art === "zahl" || art === "nearest") && !n && !zahlAus(f.loesung)) return "Lösung ist keine Zahl";
  return "";
}
const wuerfel = (n) => { const max = Math.floor(2 ** 32 / n) * n, x = new Uint32Array(1); do crypto.getRandomValues(x); while (x[0] >= max); return x[0] % n; };
/** Frage f (eine Kopie) auf den neuen Antworttyp umstellen. andere: Lösungen der übrigen Fragen, daraus kommen falsche Antworten als Vorschlag. */
export function wandle(f, art, andere = [], zufall = wuerfel) {
  const hatZahl = f.art === "zahl" || f.art === "nearest", voll = hatZahl && f.einheit ? `${f.loesung} ${f.einheit}` : f.loesung;
  const neu = { art, antworten: [], richtig: null, loesung: voll, einheit: "" };
  if (art === "buchstabe") neu.richtig = anfangsbuchstabe(voll);
  if (art === "zahl" || art === "nearest") {
    const z = hatZahl ? { zahl: f.richtig, einheit: f.einheit } : zahlAus(f.loesung);
    Object.assign(neu, { richtig: z?.zahl ?? null, einheit: z?.einheit || "", loesung: hatZahl || !z ? f.loesung : String(z.zahl).replace(".", ",") });
  }
  if (art === "multiplechoice") {
    const topf = [], da = new Set([norm(voll)]); for (const x of andere) if (x?.trim() && !da.has(norm(x))) { da.add(norm(x)); topf.push(x.trim()); }
    const falsch = []; while (falsch.length < 3) falsch.push(topf.length ? topf.splice(zufall(topf.length), 1)[0] : "");
    neu.richtig = zufall(4); neu.antworten = [...falsch]; neu.antworten.splice(neu.richtig, 0, voll);
  }
  return Object.assign(f, neu);
}
/** Decks und ihre Fragen zum Auswählen: [{ pfad, spiel, name, frei, fragen: [{ nr, f, wurzel }] }]. Leere Decks fehlen. wurzel = erste Fassung der Frage. */
export async function zumAuswaehlen() {
  const alle = new Map((await alleFragen()).map(({ f }) => [f.nummer, f])), decks = [];
  const wurzel = (nr) => { const da = new Set(); while (alle.get(nr)?.verknuepft && !da.has(nr)) { da.add(nr); nr = alle.get(nr).verknuepft; } return nr; };
  for (const { pfad, spiel, block } of (await alleBloecke()).liste) {
    if (!block.fragen.length) continue;
    if (block.fragen.some((nr) => !alle.has(nr))) for (const [nr, e] of (await oeffne(pfad)).fragen) alle.set(nr, e.f);
    decks.push({ pfad, spiel, name: block.name, frei: !!block.freigabe, fragen: block.fragen.map((nr) => ({ nr, f: alle.get(nr), wurzel: wurzel(nr) })) });
  }
  return decks;
}
/**
 * Neues Deck aus Fragen eines oder mehrerer Decks. wahl: [{ pfad, nr }] in der gewünschten Reihenfolge.
 * Gleicher Antworttyp: dieselbe Frage mit ihrer Nummer, ihre Freigabe gilt weiter. Anderer Antworttyp: eigene Nummer, mit dem
 * Original verknüpft, Medien kommen mit, Martin gibt neu frei. Die alten Decks bleiben, wie sie sind; das neue wird zuletzt geschrieben.
 * Liefert { pfad, umgewandelt, luecken } (luecken: Plätze, an denen die Antwort noch fehlt).
 */
export async function stelleZusammen({ spiel, name, art = "", wahl }) {
  const deck = name.trim(); if (!deck) throw new Error("Bitte das Deck benennen."); if (!wahl.length) throw new Error("Bitte Fragen wählen.");
  if (new Set(wahl.map((x) => x.nr)).size !== wahl.length) throw new Error("Eine Frage ist doppelt gewählt.");
  const pfad = await neuerDeckPfad(spiel, deck), quellen = new Map();
  for (const { pfad: p } of wahl) if (!quellen.has(p)) quellen.set(p, await oeffne(p));
  const teile = wahl.map(({ pfad: p, nr }) => ({ w: quellen.get(p), nr, e: quellen.get(p).fragen.get(nr) }));
  for (const [i, { e }] of teile.entries()) { if (!e) throw new Error(`Frage ${wahl[i].nr} ist nicht mehr in ihrem Deck. Bitte neu wählen.`); const h = wandelHindernis(e.f, art); if (h) throw new Error(`Frage ${wahl[i].nr}: ${h}.`); }
  const neue = art ? teile.filter(({ e }) => e.f.art !== art) : [], frisch = neue.length ? await vergebeNummern("F", neue.length) : [], fragen = [], luecken = [], vorschlag = {};
  for (const [i, { w, nr, e }] of teile.entries()) {
    const k = neue.indexOf(teile[i]), ziel = k < 0 ? nr : frisch[k];
    if (k >= 0) {
      const f = kopie(e.f);
      wandle(f, art, teile.filter((x) => x.e !== e).map((x) => x.e.f.loesung));
      Object.assign(f, { nummer: ziel, verknuepft: nr, pruefung: { arthur: null, freigabe: null, wiederPruefen: null } });
      if ((art !== "buzzin" && f.richtig === null) || f.antworten.some((x) => !x)) luecken.push(i + 1);
      await nimmMedienMit(e, f, ziel, spiel);
      await gameWrite(fragePfad(spiel, ziel), f, "");
    }
    if (w.block.vorschlag?.[nr]) vorschlag[ziel] = kopie(w.block.vorschlag[nr]);
    fragen.push(ziel);
  }
  // Clips je Deck kommen mit: die der gewählten Fragen und die des Decks, aus dem sie stammen
  const filme = [...new Set([...quellen.values()].flatMap((w) => [...(w.block.filme || []).filter((m) => ![...w.fragen.values()].some((e) => e.f.film === m)), ...teile.filter((x) => x.w === w && x.e.f.film).map((x) => x.e.f.film)]))];
  const namen = [...quellen.values()].map((w) => w.block.name);
  await gameWrite(pfad, { format: FORMAT, name: deck, squizzzzz: spiel, fragen, filme, quelle: null, vorschlag, bedarf: {}, filmVorschlag: {}, filmFuer: filme.length === 1 ? filme[0] : null,
    moderation: { anmoderation: "", regeln: "", abmoderation: "" }, arthur: null, freigabe: null, angelegt: jetzt(), kopieVon: namen.join(", ") }, "");
  await etikett(spiel);
  return { pfad, umgewandelt: neue.length, luecken };
}
/** Neue Frage ans Ende des Decks. Erst die Frage, dann der Eintrag im Deck. Liefert die Nummer. */
export async function ergaenzeFrage(w, { text = "", art, nach = null }) {
  // Was gebraucht wird: aus dem Entwurf, sonst wie bei der letzten Frage des Decks
  const letzte = w.block.fragen.at(-1), braucht = w.block.entwurf?.braucht || (letzte ? w.fragen.get(letzte).f.braucht.filter((r) => r !== "bild" || !w.fragen.get(letzte).f.herkunft?.bild) : []);
  const [nr] = await vergebeNummern("F", 1);
  await legeFrageAn(w.spiel, nr, leereFrage(art, text), braucht, w.block.filme?.[0] || null);
  w.fragen.set(nr, await findeFrage(nr, w.spiel));
  await schreibeBlock(w, (b) => { const i = nach ? b.fragen.indexOf(nach) : -1; b.fragen.splice(i < 0 ? b.fragen.length : i + 1, 0, nr); b.freigabe = null; });
  await etikett(w.spiel); return nr;
}
const leereFrage = (art, text = "") => ({ format: FORMAT, nummer: null, art, text: text.trim(), antworten: art === "multiplechoice" || art === "reihenfolge" ? ["", "", "", ""] : [], loesung: "", richtig: null, zusatz: "", einheit: "", medien: {}, film: null,
  moderation: { vorlesen: "", stichworte: "", aussprache: "", wissen: "" }, pruefung: { arthur: null, freigabe: null, wiederPruefen: null }, herkunft: { datei: null, frage: null, id: null, bild: null, neu: jetzt() }, verknuepft: null, schlagwoerter: [] });
/** Lösung aus einem Dateinamen: ohne Ordner, Endung, Nummer vorne und angehängte Ziffer („03 Friedrich Dürrenmatt1.mp4“ → „Friedrich Dürrenmatt“). */
export function loesungAusName(p) {
  return p.split("/").pop().replace(/\.[^.]+$/, "").replace(/_/g, " ").replace(/^\s*\d+(?:\.\d+)*[\s.\-]+(?=\S)/, "").replace(/(\p{Ll})\d$/u, "$1").replace(/\s+/g, " ").trim();
}
/** Für jede Datei eine Frage: Clip als Vorschlag (bestätigt wird beim Prüfen), Lösung aus dem Dateinamen.
 *  Reihenfolge nach Dateinamen (Nummern als Zahl). Clips, die schon im Deck sind, werden übersprungen. Liefert { neu, doppelt }. */
export async function ausDateien(w, pfade, art) {
  const schon = new Set();
  for (const nr of w.block.fragen) { const v = w.block.vorschlag?.[nr]?.clip, o = w.fragen.get(nr).f.medien.clip?.original; if (v) schon.add(v); if (o) schon.add(o); }
  const name = (p) => p.split("/").pop(), liste = [], doppelt = [];
  for (const p of [...new Set(pfade)].sort((a, b) => name(a).localeCompare(name(b), "de", { numeric: true }))) {
    if (!ROLLE_ART.clip.test(p)) throw new Error(`„${name(p)}“ ist kein Clip.`);
    (schon.has(p) ? doppelt : liste).push(p);
  }
  if (!liste.length) return { neu: [], doppelt };
  const braucht = [...new Set([...(w.block.entwurf?.braucht || []), "clip"])], nrs = await vergebeNummern("F", liste.length);
  for (const [i, p] of liste.entries()) {
    await legeFrageAn(w.spiel, nrs[i], { ...leereFrage(art), loesung: loesungAusName(p) }, braucht, w.block.filme?.[0] || null);
    w.fragen.set(nrs[i], await findeFrage(nrs[i], w.spiel));
  }
  await schreibeBlock(w, (b) => { b.vorschlag ||= {}; liste.forEach((p, i) => { b.vorschlag[nrs[i]] = { clip: p }; }); b.fragen.push(...nrs); b.freigabe = null; });
  await etikett(w.spiel); return { neu: nrs, doppelt };
}
/** Reihenfolge des Decks setzen: genau dieselben Fragen, nur anders sortiert. Die Freigabe bleibt, die Reihenfolge gehört nicht zum Inhalt. */
export async function ordne(w, liste) {
  if (liste.length !== w.block.fragen.length || new Set(liste).size !== liste.length || liste.some((nr) => !w.block.fragen.includes(nr))) throw new Error("Die Reihenfolge passt nicht zum Deck.");
  await schreibeBlock(w, (b) => { b.fragen = [...liste]; });
}
/**
 * Zufällige Reihenfolge, immer anders als die jetzige (soweit möglich). Gehören die Fragen zu mehreren Clips des Decks,
 * wird nur innerhalb eines Clips gemischt, damit die Fragen bei ihrem Clip bleiben.
 */
export function gemischt(w, zufall = (n) => { const max = Math.floor(2 ** 32 / n) * n, x = new Uint32Array(1); do crypto.getRandomValues(x); while (x[0] >= max); return x[0] % n; }) {
  const alt = w.block.fragen, film = (nr) => w.fragen.get(nr).f.film || "", gruppen = new Map();
  alt.forEach((nr, i) => (gruppen.get(film(nr)) || gruppen.set(film(nr), []).get(film(nr))).push(i));
  if (![...gruppen.values()].some((g) => g.length > 1)) return [...alt];
  for (;;) {
    const neu = [...alt];
    for (const plaetze of gruppen.values()) { const nrs = plaetze.map((i) => alt[i]); for (let i = nrs.length - 1; i > 0; i--) { const k = zufall(i + 1); [nrs[i], nrs[k]] = [nrs[k], nrs[i]]; } plaetze.forEach((p, i) => { neu[p] = nrs[i]; }); }
    if (neu.some((nr, i) => nr !== alt[i])) return neu;
  }
}

async function legeFrageAn(spiel, nummer, f, braucht, film = null) { await gameWrite(fragePfad(spiel, nummer), { ...kopie(f), nummer, braucht: [...braucht], film }, ""); }
const filmPfad = (spiel, m) => `${spiel}/_App/Filme/${m}.json`;
async function legeFilmAn(spiel, nummer, vorschlag) { await gameWrite(filmPfad(spiel, nummer), { format: FORMAT, nummer, vorschlag, datei: null, original: null, sha256: null, bestaetigt: null }, ""); }
async function findeFilm(m, zuerst) { for (const s of [zuerst, ...(await spiele()).filter((x) => x !== zuerst)]) { const r = await gameRead(filmPfad(s, m)); if (r) return { spiel: s, f: r.data, sha: r.sha }; } return null; }

/** Spiel, in dem eine Frage liegt (gemeinsame Fragen können in einem anderen Spielordner liegen). */
async function findeFrage(nummer, zuerst) {
  for (const s of [zuerst, ...(await spiele()).filter((x) => x !== zuerst)]) { const r = await gameRead(fragePfad(s, nummer)); if (r) return { spiel: s, f: r.data, sha: r.sha }; }
  return null;
}

/** Block mit allen Fragen laden. Fehlt eine Frage (Abbruch beim Übernehmen), wird sie aus der alten Datei nachgeholt. */
export async function oeffne(pfad) {
  const b = await gameRead(pfad); if (!b) throw new Error("Deck nicht gefunden.");
  pruefeFormat(b.data);
  const w = { pfad, spiel: b.data.squizzzzz, block: b.data, sha: b.sha, fragen: new Map(), filme: new Map(), spielInfo: null, spielSha: "", alt: null };
  for (const nr of b.data.fragen) {
    let e = await findeFrage(nr, w.spiel);
    if (!e && b.data.quelle?.stellen?.[nr]) {
      const r = await alteRunde(w);
      await legeFrageAn(w.spiel, nr, r.fragen[b.data.quelle.stellen[nr] - 1].frage, b.data.bedarf?.[nr] || [], b.data.filmFuer);
      e = await findeFrage(nr, w.spiel);
    }
    if (!e) throw new Error(`Frage ${nr} fehlt.`);
    pruefeFormat(e.f); w.fragen.set(nr, e);
  }
  for (const m of new Set([...(b.data.filme || []), ...[...w.fragen.values()].map((e) => e.f.film).filter(Boolean)])) {
    let e = await findeFilm(m, w.spiel);
    if (!e && b.data.filmVorschlag && m in b.data.filmVorschlag) { await legeFilmAn(w.spiel, m, b.data.filmVorschlag[m]); e = await findeFilm(m, w.spiel); }
    if (!e) throw new Error(`Clip ${m} fehlt.`);
    pruefeFormat(e.f); w.filme.set(m, e);
  }
  const s = await gameRead(`${w.spiel}/_App/squizzzzz.json`); if (!s) throw new Error("squizzzzz.json fehlt.");
  w.spielInfo = s.data; w.spielSha = s.sha;
  w.imOrdner = await imOrdner(w.spiel);
  return w;
}
async function alteRunde(w) { return (w.alt ||= await leseRunde(await readText(w.block.quelle.datei), w.block.quelle.datei)); }

/** Bild aus der alten Rundendatei (Data-URL), solange es noch nicht übernommen ist. */
export async function altesBild(w, nr) {
  const h = w.fragen.get(nr).f.herkunft; if (!h?.bild || !h.datei) return null;
  const r = w.block.quelle?.datei === h.datei ? await alteRunde(w) : await leseRunde(await readText(h.datei), h.datei);
  return r.fragen[h.frage - 1]?.bild || null;
}

// ---------- Deck löschen (Papierkorb) ----------
const WEG = "_App/System/Ausgeblendet.json";
/** Alte Rundendateien, deren Deck gelöscht wurde; sie erscheinen nicht mehr in der Auswahl. */
export async function ausgeblendet() { const r = await gameRead(WEG); return r ? r.data.quellen : []; }
async function blende(quelle, aus) {
  for (let i = 0; i < 5; i++) {
    const r = await gameRead(WEG), alt = r?.data.quellen || [], neu = aus ? [...new Set([...alt, quelle])] : alt.filter((x) => x !== quelle);
    if (gleich(alt, neu)) return;
    try { await gameWrite(WEG, { format: FORMAT, quellen: neu }, r?.sha || ""); return; } catch (e) { if (e.code !== "konflikt") throw e; }
  }
}
/** Altes Deck, das noch nicht übernommen ist, aus der Auswahl nehmen oder zurückholen (Martin, 28.12.2026). Die Datei in der Fragensammlung bleibt liegen. */
export async function sortiereAus(quelle, spiel, aus) { await blende(quelle, aus); await etikett(sichererName(spiel)); }
/** Was beim Löschen mitgeht: nur Fragen, Clips und Medien, die in keinem anderen Deck stecken. */
export async function loeschPlan(pfad) {
  const { liste, fehler } = await alleBloecke(); if (fehler.length) throw new Error("Nicht alle Decks sind lesbar, deshalb wird nichts gelöscht.");
  const d = liste.find((x) => x.pfad === pfad); if (!d) throw new Error("Deck nicht gefunden.");
  const andere = liste.filter((x) => x.pfad !== pfad), woanders = new Set(andere.flatMap((x) => x.block.fragen)), paths = [pfad], nrs = [], bleiben = [];
  for (const nr of d.block.fragen) { if (woanders.has(nr)) { bleiben.push(nr); continue; } const e = await findeFrage(nr, d.spiel); if (!e) continue; nrs.push(nr); paths.push(fragePfad(e.spiel, nr)); for (const m of Object.values(e.f.medien)) paths.push(`${e.spiel}/Medien/${m.datei}`); }
  const filmeWoanders = new Set(andere.flatMap((x) => x.block.filme || []));
  for (const { f } of await alleFragen()) if (f.film && !nrs.includes(f.nummer)) filmeWoanders.add(f.film);
  for (const m of d.block.filme || []) { if (filmeWoanders.has(m)) continue; const e = await findeFilm(m, d.spiel); if (!e) continue; paths.push(filmPfad(e.spiel, m)); if (e.f.datei) paths.push(`${e.spiel}/Medien/${e.f.datei}`); }
  return { deck: d, paths, fragen: nrs.length, bleiben };
}
export async function loescheDeck(pfad) {
  const p = await loeschPlan(pfad), q = p.deck.block.quelle?.datei;
  const ordner = await mac("gameTrash", { name: sichererName(`${p.deck.spiel}, ${p.deck.block.name}`), paths: p.paths });
  if (q) await blende(q, true);
  await etikett(p.deck.spiel); await schreibeVerzeichnis().catch(() => {});
  return ordner;
}
/** Gelöschte Decks, neueste zuerst: [{ ordner, name, am }] */
export async function papierkorb() {
  const dir = `${NEU}/_App/Papierkorb`; if (!(await gibtEs(dir))) return [];
  const out = [];
  for (const f of await listDir(dir)) { const m = f.name.normalize("NFC").match(/^(\d{4}-\d\d-\d\d)T(\d\d)-(\d\d)-(\d\d)-(\d{3}) (.+)$/); if (f.dir && m && (await hatDateien(`${dir}/${f.name}`))) out.push({ ordner: f.name, name: m[6], am: new Date(`${m[1]}T${m[2]}:${m[3]}:${m[4]}.${m[5]}Z`) }); }
  return out.sort((a, b) => b.am - a.am);
}
async function hatDateien(dir) { for (const f of await listDir(dir)) if (f.dir ? await hatDateien(`${dir}/${f.name}`) : f.name !== ".DS_Store") return true; return false; }
export async function holeZurueck(ordner) {
  const dateien = await mac("gameUntrash", { folder: ordner });
  for (const p of dateien) if (/\/_App\/Decks\//.test(p)) { const r = await gameRead(p); if (r?.data.quelle) await blende(r.data.quelle.datei, false); await etikett(r.data.squizzzzz); }
  await schreibeVerzeichnis().catch(() => {});
}

// ---------- Speichern ----------
async function schreibeBlock(w, aendern) { const b = kopie(w.block); aendern(b); if (gleich(b, w.block)) return; w.sha = await gameWrite(w.pfad, b, w.sha); w.block = b; }
async function schreibeFrage(w, nr, aendern) {
  const e = w.fragen.get(nr), f = kopie(e.f); aendern(f); if (gleich(f, e.f)) return;
  e.sha = await gameWrite(fragePfad(e.spiel, nr), f, e.sha); e.f = f;
}
/** Freigabe aller Blöcke zurücknehmen, in denen die Frage steckt. Immer vor der Änderung der Frage. */
async function blockFreigabenWeg(w, nr) {
  await schreibeBlock(w, (b) => { b.freigabe = null; });
  const betroffen = new Set([w.spiel]);
  for (const x of await verwendet(nr)) if (x.pfad !== w.pfad && x.block.freigabe) { await gameWrite(x.pfad, { ...x.block, freigabe: null }, x.sha); betroffen.add(x.spiel); }
  for (const s of betroffen) await etikett(s);
}
/** Blöcke, in denen die Frage steckt. */
export async function verwendet(nr) { return (await alleBloecke()).liste.filter((x) => x.block.fragen.includes(nr)); }

const INHALT = ["art", "text", "antworten", "loesung", "richtig", "zusatz", "einheit", "braucht", "film"];
/** Frage ändern. Ändert sich der Inhalt, fällt die Freigabe von Frage und Blöcken zurück. wo: "ueberall" | "hier". Liefert die Nummer. */
export async function aendereFrage(w, nr, neu, wo = "ueberall") {
  const alt = w.fragen.get(nr).f, inhaltlich = INHALT.some((k) => k in neu && !gleich(neu[k], alt[k]));
  if (inhaltlich && wo === "hier" && (await verwendet(nr)).length > 1) nr = await eigeneFassung(w, nr);
  if (inhaltlich) await blockFreigabenWeg(w, nr);
  await schreibeFrage(w, nr, (f) => { Object.assign(f, kopie(neu)); if (inhaltlich) { f.pruefung.freigabe = null; f.pruefung.arthur = null; } });
  return nr;
}
/** Bestätigte Dateien der Frage e unter der neuen Nummer ablegen; f ist die Kopie der Frage. */
async function nimmMedienMit(e, f, neu, spiel) {
  for (const [rolle, m] of Object.entries(f.medien)) {
    const name = `${neu} ${ROLLEN[rolle]}${endung(m.datei)}`;
    m.sha256 = await uebernimmDatei(`${NEU}/${e.spiel}/Medien/${m.datei}`, `${spiel}/Medien/${name}`); m.datei = name;
  }
}
/** „Nur hier“: neue Nummer, verknüpft mit dem Original; bestätigte Dateien werden unter der neuen Nummer mitgenommen. */
async function eigeneFassung(w, nr) {
  const e = w.fragen.get(nr), [neu] = await vergebeNummern("F", 1), f = kopie(e.f);
  f.nummer = neu; f.verknuepft = nr; f.pruefung.freigabe = null;
  await nimmMedienMit(e, f, neu, w.spiel);
  const sha = await gameWrite(fragePfad(w.spiel, neu), f, "");
  await schreibeBlock(w, (b) => { b.fragen = b.fragen.map((x) => (x === nr ? neu : x)); b.freigabe = null; });
  w.fragen.delete(nr); w.fragen.set(neu, { spiel: w.spiel, f, sha });
  return neu;
}
/** Kopieren; liegt am Ziel schon etwas anderes, wird es in „_Versionen“ gesichert und ersetzt. */
async function uebernimmDatei(von, nach) {
  try { return await gameAdopt(von, nach, ""); } catch (e) { if (e.code !== "konflikt") throw e; return gameAdopt(von, nach, e.sha); }
}

export async function aendereBlock(w, neu) { await schreibeBlock(w, (b) => { Object.assign(b, kopie(neu)); }); }
/** Frage nur aus diesem Block nehmen; die Frage selbst bleibt bestehen. */
export async function herausnehmen(w, nr) {
  if (w.block.fragen.length < 2 && !w.block.entwurf) throw new Error("Die letzte Frage lässt sich nicht herausnehmen.");
  await schreibeBlock(w, (b) => { b.fragen = b.fragen.filter((x) => x !== nr); b.freigabe = null; });
  w.fragen.delete(nr); await etikett(w.spiel);
}

// ---------- Dateien bestätigen ----------
/** Datei, die zu einer Rolle gehört: bestätigte Kopie, sonst Vorschlag. { path, bestaetigt, original } oder null */
export function datei(w, nr, rolle) {
  const e = w.fragen.get(nr), m = e.f.medien[rolle];
  if (m) return { path: `${NEU}/${e.spiel}/Medien/${m.datei}`, name: m.datei, bestaetigt: true, sha: m.sha256 || m.bestaetigt || "" };
  const v = w.block.vorschlag?.[nr]?.[rolle];
  if (v) return { path: v, name: v.split("/").pop(), bestaetigt: false };
  if (rolle === "bild" && e.f.herkunft?.bild) return { path: null, name: "Bild aus der alten Datei", bestaetigt: false };
  return null;
}
/**
 * Jede Frage mit Clip (eigener Clip oder Clip des Decks) braucht eine Auflösung, in allen SQUIZZZzZen (Martin, 14.12.2026):
 * Wer früh buzzert, hat dem Saal nur einen Schnipsel gezeigt. Ohne Auflösung nur, wenn Martin „Keine Auflösung“ gewählt hat.
 */
export const brauchtAufloesung = (f) => !f.weg?.includes("aufloesung") && !!(f.film || f.braucht?.includes("clip") || f.medien?.clip);
export const rollen = (f) => Object.keys(ROLLEN).filter((r) => f.braucht?.includes(r) || f.medien[r] || (r === "aufloesung" && brauchtAufloesung(f)));

/** „Gehört zur Frage“: kopieren, vergleichen, vermerken. path null = eingebettetes Bild. */
export async function bestaetige(w, nr, rolle, path) {
  const e = w.fragen.get(nr); let nach, sha, original;
  if (path === null) {
    const bild = await altesBild(w, nr); if (!bild) throw new Error("Das Bild aus der alten Datei ist nicht lesbar.");
    nach = `${nr} Bild.${bild.startsWith("data:image/png") ? "png" : bild.startsWith("data:image/gif") ? "gif" : "jpg"}`;
    const ziel = `${e.spiel}/Medien/${nach}`;
    try { sha = await gameImage(bild, ziel, ""); } catch (x) { if (x.code !== "konflikt") throw x; sha = await gameImage(bild, ziel, x.sha); }
    original = e.f.herkunft.datei;
  } else {
    if (!ROLLE_ART[rolle].test(path)) throw new Error(`Diese Datei passt nicht als ${ROLLEN[rolle]}.`);
    nach = `${nr} ${ROLLEN[rolle]}${endung(path)}`;
    sha = await uebernimmDatei(path, `${e.spiel}/Medien/${nach}`); original = path;
  }
  const alt = e.f.medien[rolle];
  if (alt && alt.sha256 !== sha) await blockFreigabenWeg(w, nr);
  await schreibeFrage(w, nr, (f) => {
    if (alt && alt.sha256 !== sha) f.pruefung.freigabe = null;
    f.medien[rolle] = { datei: nach, original, sha256: sha, bestaetigt: jetzt() };
    if (!f.braucht.includes(rolle)) f.braucht.push(rolle);
  });
}

// ---------- Auflösungsbild aus dem Clip (Martin, 14.12.2026) ----------
// Jede Frage mit Clip braucht eine Auflösung: buzzert jemand früh, hat der Saal nur einen Schnipsel gesehen.
// Fehlt sie, nimmt der Fragenmanager das letzte Bild des Clips als Vorschlag; Martin bestätigt es beim Prüfen.
/** Fragen des Decks mit Clip, aber ohne Auflösung (weder bestätigt noch vorgeschlagen). */
export function ohneAufloesung(w) { return w.block.fragen.filter((nr) => datei(w, nr, "clip")?.path && !datei(w, nr, "aufloesung") && !w.fragen.get(nr).f.weg?.includes("aufloesung")); }
/** Für jede dieser Fragen das letzte Bild des Clips als „<Nr> Auflösung.jpg“ ablegen und vorschlagen. Liefert { n, fehler }. */
export async function aufloesungenAusClips(w, melde = () => {}) {
  const liste = ohneAufloesung(w), fehler = []; let n = 0;
  for (const nr of liste) {
    const e = w.fragen.get(nr), ziel = `${e.spiel}/Medien/${nr} ${ROLLEN.aufloesung}.jpg`;
    try {
      const { data } = await mac("clipBild", { path: datei(w, nr, "clip").path });
      try { await gameImage(data, ziel, ""); } catch (x) { if (x.code !== "konflikt") throw x; await gameImage(data, ziel, x.sha); }
      await blockFreigabenWeg(w, nr);
      await schreibeBlock(w, (b) => { (b.vorschlag ||= {})[nr] = { ...b.vorschlag[nr], aufloesung: `${NEU}/${ziel}`, aufloesungAus: "clipende" }; });
      await schreibeFrage(w, nr, (f) => { f.pruefung.freigabe = null; if (!f.braucht.includes("aufloesung")) f.braucht.push("aufloesung"); });
      melde(++n, liste.length);
    } catch (x) { fehler.push(`Frage ${w.block.fragen.indexOf(nr) + 1}: ${x.message || x}`); }
  }
  return { n, fehler };
}

/** Andere Datei wählen: hebt Bestätigung und Freigabe auf, die bisherige Kopie bleibt liegen. */
export async function andereDatei(w, nr, rolle, path) {
  if (!ROLLE_ART[rolle].test(path)) throw new Error(`Diese Datei passt nicht als ${ROLLEN[rolle]}.`);
  await blockFreigabenWeg(w, nr);
  await schreibeBlock(w, (b) => { const v = { ...b.vorschlag?.[nr], [rolle]: path }; if (rolle === "aufloesung") delete v.aufloesungAus; (b.vorschlag ||= {})[nr] = v; });
  await schreibeFrage(w, nr, (f) => { delete f.medien[rolle]; f.pruefung.freigabe = null; if (!f.braucht.includes(rolle)) f.braucht.push(rolle); if (f.weg) f.weg = f.weg.filter((x) => x !== rolle); });
}

/**
 * Auflösungsbild an einer frei gewählten Stelle eines Clips (Martin, 14.12.2026): Martin spult im Fragenmanager
 * an die Stelle, die Mac-App schneidet genau dieses Bild aus der Originaldatei. Er hat es gesehen, es gilt sofort als bestätigt.
 * data: JPEG als data:-URL, herkunft: z. B. „02 Eiffelturm.mp4 bei 0:11.04“.
 */
export async function aufloesungAusBild(w, nr, data, herkunft) {
  const e = w.fragen.get(nr), nach = `${nr} ${ROLLEN.aufloesung}.jpg`, ziel = `${e.spiel}/Medien/${nach}`;
  let sha; try { sha = await gameImage(data, ziel, ""); } catch (x) { if (x.code !== "konflikt") throw x; sha = await gameImage(data, ziel, x.sha); }
  await blockFreigabenWeg(w, nr);
  await schreibeBlock(w, (b) => { if (b.vorschlag?.[nr]) { const v = { ...b.vorschlag[nr] }; delete v.aufloesung; delete v.aufloesungAus; b.vorschlag[nr] = v; } });
  await schreibeFrage(w, nr, (f) => {
    f.medien.aufloesung = { datei: nach, original: herkunft, sha256: sha, bestaetigt: jetzt(), ausClip: true };
    f.pruefung.freigabe = null; if (!f.braucht.includes("aufloesung")) f.braucht.push("aufloesung"); if (f.weg) f.weg = f.weg.filter((x) => x !== "aufloesung");
  });
}
/**
 * „Weglassen“ bzw. „Keine Auflösung“: die Frage braucht diese Datei nicht. Die kopierte Datei bleibt liegen.
 * Ein Clip des Decks (film) gilt danach nicht mehr für diese Frage.
 */
export async function weglassen(w, nr, rolle) {
  if (rolle === "film") return aendereFrage(w, nr, { film: null });
  await blockFreigabenWeg(w, nr);
  await schreibeBlock(w, (b) => { if (b.vorschlag?.[nr]) { const v = { ...b.vorschlag[nr] }; delete v[rolle]; if (rolle === "aufloesung") delete v.aufloesungAus; b.vorschlag[nr] = v; } });
  await schreibeFrage(w, nr, (f) => { delete f.medien[rolle]; f.braucht = f.braucht.filter((x) => x !== rolle); f.weg = [...new Set([...(f.weg || []), rolle])]; f.pruefung.freigabe = null; });
  return nr;
}
/** „Braucht dieses Deck“ (Seite Vollständigkeit): Rolle bei allen Fragen des Decks verlangen oder nicht mehr verlangen. */
export async function setzeBedarf(w, rolle, an) {
  for (const nr of w.block.fragen) {
    const f = w.fragen.get(nr).f;
    if (an ? f.braucht.includes(rolle) && !f.weg?.includes(rolle) : !f.braucht.includes(rolle)) continue;
    await schreibeFrage(w, nr, (x) => { x.braucht = an ? [...new Set([...x.braucht, rolle])] : x.braucht.filter((r) => r !== rolle); if (an && x.weg) x.weg = x.weg.filter((r) => r !== rolle); });
  }
  if (an) await schreibeBlock(w, (b) => { b.freigabe = null; });
}

/** Vergleicht alle bestätigten Dateien mit ihrer Prüfsumme. Passt etwas nicht, fällt die Bestätigung. Liefert Texte. */
export async function pruefeDateien(w) {
  const weg = [];
  for (const [nr, e] of w.fragen) for (const [rolle, m] of Object.entries(e.f.medien)) {
    let sha = ""; try { sha = (await mediaHash(`${NEU}/${e.spiel}/Medien/${m.datei}`)).sha; } catch {}
    if (sha === m.sha256) continue;
    weg.push(`${nr} ${ROLLEN[rolle]}: ${sha ? "Datei wurde ausgetauscht" : "Datei fehlt"}`);
    await blockFreigabenWeg(w, nr);
    await schreibeFrage(w, nr, (f) => { delete f.medien[rolle]; f.pruefung.freigabe = null; });
  }
  for (const [m, e] of w.filme) {
    if (!e.f.bestaetigt) continue;
    let sha = ""; try { sha = (await mediaHash(`${NEU}/${e.spiel}/Medien/${e.f.datei}`)).sha; } catch {}
    if (sha === e.f.sha256) continue;
    weg.push(`Clip ${m}: ${sha ? "Datei wurde ausgetauscht" : "Datei fehlt"}`);
    await filmFreigabenWeg(w, m); await schreibeFilm(w, m, (f) => { f.bestaetigt = null; f.vorschlag = f.original; f.datei = null; f.sha256 = null; });
  }
  for (const k of ["titelbild", ...filmKeys(w)]) {
    const m = w.spielInfo[k]; if (!m) continue;
    let sha = ""; try { sha = (await mediaHash(`${NEU}/${w.spiel}/${m.datei}`)).sha; } catch {}
    if (sha === m.sha256) continue;
    weg.push(`${RUNDE[k]}: ${sha ? "Datei wurde ausgetauscht" : "Datei fehlt"}`);
    await spielFreigabenWeg(w, artVonKey(k)); await schreibeSpiel(w, (s) => { s[k] = null; });
  }
  return weg;
}

// ---------- Clip je Deck (M-Nummer) ----------
async function schreibeFilm(w, m, aendern) { const e = w.filme.get(m), f = kopie(e.f); aendern(f); if (gleich(f, e.f)) return; e.sha = await gameWrite(filmPfad(e.spiel, m), f, e.sha); e.f = f; }
/** Freigaben aller Fragen und Decks zurücknehmen, die an diesem Clip hängen. Erst die Decks, dann die Fragen. */
async function filmFreigabenWeg(w, m) {
  const betroffen = (await alleFragen()).filter((x) => x.f.film === m).map((x) => x.f.nummer), ordner = new Set([w.spiel]);
  await schreibeBlock(w, (b) => { b.freigabe = null; });
  for (const x of (await alleBloecke()).liste) if (x.pfad !== w.pfad && x.block.freigabe && (x.block.filme?.includes(m) || x.block.fragen.some((n) => betroffen.includes(n)))) { await gameWrite(x.pfad, { ...x.block, freigabe: null }, x.sha); ordner.add(x.spiel); }
  for (const n of betroffen) {
    if (w.fragen.has(n)) await schreibeFrage(w, n, (f) => { f.pruefung.freigabe = null; });
    else { const e = await findeFrage(n, w.spiel); if (e?.f.pruefung.freigabe) { e.f.pruefung.freigabe = null; await gameWrite(fragePfad(e.spiel, n), e.f, e.sha); } }
  }
  for (const s of ordner) await etikett(s);
}
export const istClip = (p) => VIDEO.test(p) || AUDIO.test(p);
export function filmDatei(w, m) {
  const e = w.filme.get(m); if (!e) return null;
  if (e.f.bestaetigt) return { path: `${NEU}/${e.spiel}/Medien/${e.f.datei}`, name: e.f.datei, bestaetigt: true, sha: e.f.sha256 || e.f.bestaetigt || "" };
  return e.f.vorschlag ? { path: e.f.vorschlag, name: e.f.vorschlag.split("/").pop(), bestaetigt: false } : null;
}
export async function bestaetigeFilm(w, m, path) {
  if (!istClip(path)) throw new Error("Das ist kein Film und kein Ton.");
  const e = w.filme.get(m), datei = `${m} ${AUDIO.test(path) ? "Ton" : "Film"}${endung(path)}`, sha = await uebernimmDatei(path, `${e.spiel}/Medien/${datei}`);
  if (e.f.sha256 && e.f.sha256 !== sha) await filmFreigabenWeg(w, m);
  await schreibeFilm(w, m, (f) => { Object.assign(f, { datei, original: path, sha256: sha, bestaetigt: jetzt() }); });
}
export async function andererFilm(w, m, path) {
  if (!istClip(path)) throw new Error("Das ist kein Film und kein Ton.");
  await filmFreigabenWeg(w, m); await schreibeFilm(w, m, (f) => { Object.assign(f, { vorschlag: path, datei: null, sha256: null, bestaetigt: null }); });
}
/** Weiterer Clip je Deck. Fragen ohne Clip werden ihm zugeordnet. */
export async function neuerFilm(w, path) {
  if (!istClip(path)) throw new Error("Das ist kein Film und kein Ton.");
  const [m] = await vergebeNummern("M", 1);
  await legeFilmAn(w.spiel, m, path); w.filme.set(m, await findeFilm(m, w.spiel));
  await schreibeBlock(w, (b) => { b.filme = [...(b.filme || []), m]; b.freigabe = null; });
  for (const [nr, e] of w.fragen) if (!e.f.film) { await blockFreigabenWeg(w, nr); await schreibeFrage(w, nr, (f) => { f.film = m; f.pruefung.freigabe = null; }); }
  await etikett(w.spiel); return m;
}
/** Clip aus dem Deck nehmen. Die Datei und ihre Nummer bleiben bestehen. */
export async function entferneFilm(w, m) {
  for (const [nr, e] of w.fragen) if (e.f.film === m) { await blockFreigabenWeg(w, nr); await schreibeFrage(w, nr, (f) => { f.film = null; f.pruefung.freigabe = null; }); }
  await schreibeBlock(w, (b) => { b.filme = (b.filme || []).filter((x) => x !== m); b.freigabe = null; });
  w.filme.delete(m); await etikett(w.spiel);
}

// ---------- Titelbild, Erklärfilm, Tasche ----------
// Erklärfilm je Spielart (Martin, 27.12.2026): Spielt ein SQUIZZZzZ mal Buzzin, mal Keypad (4 Gewinnt), erklärt Lissi das in
// zwei Filmen. squizzzzz.json: filmJe = true, dann gelten erklaerfilm_buzzin, erklaerfilm_keypad, erklaerfilm_nearest statt erklaerfilm.
// Die Spielart eines Decks ergibt sich aus seiner ersten Frage. Titelbild und Tasche gelten weiter für alle Decks.
export const SPIELARTEN = { buzzin: "Buzzin", keypad: "Keypad", nearest: "Nearest Wins" };
export const RUNDE = { titelbild: "Titelbild", erklaerfilm: "Erklärfilm", ...Object.fromEntries(Object.entries(SPIELARTEN).map(([k, n]) => ["erklaerfilm_" + k, "Erklärfilm " + n])) };
export const artZu = (art) => (!art ? null : art === "buzzin" || art === "nearest" ? art : "keypad");
const artVonKey = (k) => k.split("_")[1] || null;
export const spielart = (w) => artZu(w.block.fragen.length ? w.fragen.get(w.block.fragen[0]).f.art : w.block.entwurf?.arten?.[0]);
/** Spielart eines Decks, das nicht geöffnet ist. */
export async function deckArt(block, spiel) { return artZu(block.fragen[0] ? (await findeFrage(block.fragen[0], spiel))?.f.art : block.entwurf?.arten?.[0]); }
/** Spielarten aller Decks eines SQUIZZZzZes in der App. */
export async function spielarten(spiel) { const o = new Set(); for (const x of (await alleBloecke()).liste) if (norm(x.spiel) === norm(spiel)) { const a = await deckArt(x.block, x.spiel); if (a) o.add(a); } return o; }
/** Welcher Erklärfilm gehört zu diesem Stand und dieser Spielart? */
export const filmKeyFuer = (info, art) => (info?.filmJe && art ? "erklaerfilm_" + art : "erklaerfilm");
export const filmKey = (w) => filmKeyFuer(w.spielInfo, spielart(w));
const filmKeys = (w) => (w.spielInfo.filmJe ? Object.keys(SPIELARTEN).map((a) => "erklaerfilm_" + a) : ["erklaerfilm"]);
/** Nennt der Dateiname eine Spielart („00 Tonball Keypad.mp4“)? */
const artImNamen = (p) => { const n = String(p || "").split("/").pop(); return /buzz/i.test(n) ? "buzzin" : /key\W?pad/i.test(n) ? "keypad" : /nearest/i.test(n) ? "nearest" : null; };
/** Der frühere, allgemeine Erklärfilm taugt als Vorschlag, solange nichts dafür spricht, dass er die andere Spielart erklärt (Zuordnung beim Umstellen, sonst Dateiname). */
export const passtZuArt = (info, p, k) => { const a = info?.filmAlt || artImNamen(info?.erklaerfilm?.original) || artImNamen(p); return !a || a === artVonKey(k); };
/**
 * Auf Erklärfilme je Spielart umstellen. Ein schon bestätigter Film bleibt bei der Spielart, zu der er gehört: nach dem
 * Dateinamen, sonst nach den freigegebenen Decks, sonst nach den übrigen. Ist das nicht eindeutig, bestätigt Martin neu.
 */
export async function setzeFilmJe(w) {
  if (w.spielInfo.filmJe) return;
  const alt = w.spielInfo.erklaerfilm; let art = null;
  if (alt) {
    const frei = new Set(), andere = new Set();
    for (const x of (await alleBloecke()).liste) { if (x.spiel !== w.spiel) continue; const a = await deckArt(x.block, x.spiel); if (!a) continue; if (x.block.freigabe) frei.add(a); if (x.pfad !== w.pfad) andere.add(a); }
    const wer = frei.size ? frei : andere.size ? andere : new Set([spielart(w)].filter(Boolean));
    art = artImNamen(alt.original) || artImNamen(alt.datei) || (wer.size === 1 ? [...wer][0] : null);
    for (const a of Object.keys(SPIELARTEN)) if (a !== art) await spielFreigabenWeg(w, a);
  }
  await schreibeSpiel(w, (s) => { s.filmJe = true; if (art) { s["erklaerfilm_" + art] = alt; s.filmAlt = art; } });
}
async function schreibeSpiel(w, aendern) { const s = kopie(w.spielInfo); aendern(s); if (gleich(s, w.spielInfo)) return; w.spielSha = await gameWrite(`${w.spiel}/_App/squizzzzz.json`, s, w.spielSha); w.spielInfo = s; }
/** art: nur die Decks dieser Spielart (Erklärfilm je Spielart), sonst alle Decks. */
async function spielFreigabenWeg(w, art = null) {
  if (!art || spielart(w) === art) await schreibeBlock(w, (b) => { b.freigabe = null; });
  for (const x of (await alleBloecke()).liste) if (x.spiel === w.spiel && x.pfad !== w.pfad && x.block.freigabe && (!art || (await deckArt(x.block, x.spiel)) === art)) await gameWrite(x.pfad, { ...x.block, freigabe: null }, x.sha);
  await etikett(w.spiel);
}
/**
 * Titelbild und Erklärfilm, die direkt im Ordner des SQUIZZZzZ liegen („Titelbild.png“, „Erklärfilm.mp4“), jede Dateiart.
 * Bei mehreren gleichnamigen der jüngste. Liefert { titelbild: "Titelbild.png", … }.
 */
async function imOrdner(spiel) {
  const l = await listDir(`${NEU}/${spiel}`).catch(() => []), o = {};
  for (const [k, name] of Object.entries(RUNDE)) {
    const passt = l.filter((x) => !x.dir && (k === "titelbild" ? ROLLE_ART.bild : ROLLE_ART.clip).test(x.name) && x.name.normalize("NFC").replace(/\.[^.]+$/, "").toLowerCase() === name.toLowerCase());
    passt.sort((a, b) => (b.mtime || 0) - (a.mtime || 0)); if (passt[0]) o[k] = passt[0].name.normalize("NFC");
  }
  return o;
}
/**
 * Datei für Titelbild bzw. Erklärfilm. Bestätigt gilt, solange im Ordner keine andere Datei dieses Namens liegt;
 * hat Martin sie dort ersetzt (z. B. Titelbild.jpg → Titelbild.png), wird die neue vorgeschlagen.
 * Sonst schlägt der Ordner vor dem alten Vorschlag aus der Fragensammlung.
 */
export function rundenDatei(w, k) {
  const m = w.spielInfo[k], o = w.imOrdner?.[k], g = w.spielInfo.gewaehlt?.[k];
  // Martin hat gerade eine andere Datei gewählt: sie geht vor, auch wenn im Ordner noch die bisherige liegt
  if (!m && g) return { path: g, name: g.split("/").pop(), bestaetigt: false };
  if (m && (!o || o === m.datei.normalize("NFC"))) return { path: `${NEU}/${w.spiel}/${m.datei}`, name: m.datei, bestaetigt: true, sha: m.sha256 || m.bestaetigt || "" };
  if (o) return { path: `${NEU}/${w.spiel}/${o}`, name: o, bestaetigt: false, imOrdner: true };
  const v = w.spielInfo.vorschlag?.[k]; if (v) return { path: v, name: v.split("/").pop(), bestaetigt: false };
  if (artVonKey(k)) { const d = rundenDatei(w, "erklaerfilm"); if (d && passtZuArt(w.spielInfo, d.path, k)) return { ...d, bestaetigt: false }; }
  return null;
}
export async function bestaetigeRunde(w, k, path) {
  if (!(k === "titelbild" ? ROLLE_ART.bild : ROLLE_ART.clip).test(path)) throw new Error(`Diese Datei passt nicht als ${RUNDE[k]}.`);
  const datei = RUNDE[k] + endung(path), alt = w.spielInfo[k];
  // Liegt die Datei schon an ihrem Platz im SQUIZZZzZ-Ordner, wird nichts kopiert
  const sha = path.normalize("NFC") === `${NEU}/${w.spiel}/${datei}`.normalize("NFC") ? (await mediaHash(path)).sha : await uebernimmDatei(path, `${w.spiel}/${datei}`);
  if (alt && alt.sha256 !== sha) await spielFreigabenWeg(w, artVonKey(k));
  await schreibeSpiel(w, (s) => { s[k] = { datei, original: path, sha256: sha, bestaetigt: jetzt() }; if (s.gewaehlt) delete s.gewaehlt[k]; });
}
export async function andereRundenDatei(w, k, path) { await spielFreigabenWeg(w, artVonKey(k)); await schreibeSpiel(w, (s) => { s[k] = null; s.vorschlag = { ...s.vorschlag, [k]: path }; s.gewaehlt = { ...s.gewaehlt, [k]: path }; }); }
/**
 * Spielerklärung (Seite „SQUIZZZzZ“, Martin 14.12.2026): Kurzbeschreibung, So wird gespielt, Ablauf am Abend, Für die Bühne
 * aus der Spiel-Note. Martin gibt sie einmal je SQUIZZZzZ frei; ändert sich der Text, gilt sie wieder als offen.
 */
export const erklaerungStand = (g) => (g ? JSON.stringify([g.kurz, g.gespielt, g.ablauf, g.buehne].map((x) => String(x || "").replace(/\s+/g, " ").trim())) : "");
// Mit Erklärfilmen je Spielart gibt Martin auch den Text je Spielart frei (erklaerungJe); eine ältere Freigabe gilt, wenn der Text derselbe ist.
const artText = (w) => (w.spielInfo?.filmJe ? spielart(w) : null);
export const erklaerungVon = (info, art, stand) => [art && info?.filmJe ? info.erklaerungJe?.[art] : null, info?.erklaerung].find((e) => e && (stand == null || e.stand === stand)) || null;
export const erklaerungFrei = (w, stand) => !!erklaerungVon(w.spielInfo, spielart(w), stand);
export async function gibErklaerungFrei(w, stand) { const e = { am: jetzt(), von: "Martin", stand: stand ?? "" }, art = artText(w); await schreibeSpiel(w, (s) => { if (art) s.erklaerungJe = { ...s.erklaerungJe, [art]: e }; else s.erklaerung = e; }); }
export async function setzeTasche(w, t) { const v = String(t ?? "").trim() || null; if (!v) await spielFreigabenWeg(w); await schreibeSpiel(w, (s) => { s.tasche = v; }); }

// ---------- Freigeben ----------
/** Was einer Frage zur Freigabe fehlt. */
export function offen(f, w) {
  const m = maengel(f);
  if (f.film && !w.filme.get(f.film)?.f.bestaetigt) m.push(`Clip des Decks (${f.film}) noch nicht bestätigt`);
  for (const r of rollen(f)) if (!f.medien[r]) m.push(`${ROLLEN[r]} noch nicht bestätigt`);
  return m;
}
export async function gibFrageFrei(w, nr) {
  const m = offen(w.fragen.get(nr).f, w); if (m.length) throw new Error(m.join(", "));
  await schreibeFrage(w, nr, (f) => { f.pruefung.freigabe = { am: jetzt(), von: "Martin" }; });
}
/** Was dem Block zur Freigabe fehlt. */
export function offenBlock(w, stand) {
  const o = [];
  if (!w.block.fragen.length) o.push("noch keine Fragen");
  const n = w.block.fragen.filter((nr) => !frei(w.fragen.get(nr).f, w)).length;
  if (n) o.push(n === 1 ? "eine Frage ist noch nicht freigegeben" : `${n} Fragen sind noch nicht freigegeben`);
  for (const k of ["titelbild", filmKey(w)]) if (!w.spielInfo[k]) o.push(`${RUNDE[k]} noch nicht bestätigt`);
  if (!w.spielInfo.tasche) o.push("Tasche fehlt");
  if (!erklaerungFrei(w, stand)) o.push("Spielerklärung noch nicht freigegeben");
  return o;
}
export const frei = (f, w) => !!f.pruefung.freigabe && !offen(f, w).length;

export async function gibBlockFrei(w, stand) {
  const weg = await pruefeDateien(w); if (weg.length) throw new Error(weg.join(", "));
  const o = offenBlock(w, stand); if (o.length) throw new Error(o.join(", "));
  await schreibeBlock(w, (b) => { b.freigabe = { am: jetzt(), von: "Martin" }; });
  await etikett(w.spiel);
  await schreibeVerzeichnis().catch(() => {});
}
/** Ordner grün, wenn alle seine Blöcke freigegeben sind, sonst orange. Maßgeblich bleiben die Dateien. */
async function etikett(spiel) {
  try {
    const b = (await alleBloecke()).liste.filter((x) => x.spiel === spiel);
    await gameLabel(spiel, b.length && b.every((x) => x.block.freigabe) ? "gruen" : "orange");
  } catch { /* das Etikett zeigt den Stand nur an */ }
  await stimmeNote(spiel).catch((e) => { noteMeldungen.push(`Spiel-Note nicht aktualisiert: ${e.message || e}`); });
}

// ---------- Spiel-Notes im Vault (Martin, 14.12.2026; Textarbeit in notes-werk.js) ----------
// Geprüfte Decks und SQUIZZZzZe werden in der Note abgehakt, neue SQUIZZZzZe bekommen eine Note, Umbenennen nimmt sie mit.
// Klappt etwas nicht (Note gerade in Obsidian geändert, alte Mac-App), bleibt die Arbeit in der App trotzdem gespeichert;
// der Fragenmanager zeigt die Meldung an.
export const noteMeldungen = [];
let notesAn = null;
async function kannNotes() { if (notesAn === null) notesAn = !!(await mac("info").catch(() => ({}))).notes; return notesAn; }
async function liesNotes() { return (await mac("sqNotes")).notes || []; }
const schreibeNote = (n, text) => (text === n.text ? null : mac("noteWrite", { name: n.name, text, base: n.sha }));

/** Note eines SQUIZZZzZ mit dem Stand seiner Decks abgleichen: Spalte „Geprüft“, und ob das Ganze geprüft ist. */
const zaehle = (block, fr, rolle) => block.fragen.filter((nr, i) => fr[i]?.medien?.[rolle] || block.vorschlag?.[nr]?.[rolle]).length;
export async function stimmeNote(spiel, umbenannt = null) {
  if (!(await kannNotes())) return;
  const id = (await gameRead(`${spiel}/_App/squizzzzz.json`))?.data.steckbrief; if (!id) return;
  const notes = await liesNotes(), n = notes.find((x) => x.name.normalize("NFC").startsWith(id + "-")); if (!n) return;
  const bloecke = (await alleBloecke()).liste.filter((x) => x.spiel === spiel);
  // je Deck: an welchen Stellen eine Dürrenmatt-Frage steht (Running Gag, Spalte „Dürrenmatt“)
  const decks = await Promise.all(bloecke.map(async (x) => {
    const fr = await Promise.all(x.block.fragen.map((nr) => gameRead(fragePfad(spiel, nr)).then((q) => q?.data, () => null)));
    return { datei: x.block.quelle?.datei ? x.block.quelle.datei.split("/").pop() : null, deck: x.block.name, altName: umbenannt?.pfad === x.pfad ? umbenannt.alt : null, frei: !!x.block.freigabe, am: x.block.freigabe?.am, fragen: x.block.fragen.length,
      mechanik: SPIELARTEN[artZu(fr[0]?.art)] || "",
      treffer: fr.map((f, i) => (N.istDuerrenmatt(f) ? i + 1 : 0)).filter(Boolean),
      // Clips und Auflösungsbilder je Deck (bestätigt oder vorgeschlagen), für die Spalten „Clips“ und „Auflösung“
      clips: zaehle(x.block, fr, "clip"), aufl: zaehle(x.block, fr, "aufloesung") };
  }));
  // Aussortierte alte Decks bleiben als Zeile stehen, zählen aber nicht mehr mit
  const nfc = (x) => String(x || "").normalize("NFC"), ordner = nfc(parseGames([n]).games[0]?.ordner);
  const weg = ordner ? (await ausgeblendet()).map(nfc).filter((q) => q.startsWith(ordner + "/")).map((q) => q.split("/").pop()) : [];
  const r = N.setzeDecks(n.text, decks, weg);
  await schreibeNote(n, N.setzeGeprueft(r.text, r.alle));
  const v = notes.find((x) => x.name.normalize("NFC") === N.VERZEICHNIS_NOTE);
  if (v) await schreibeNote(v, N.verzeichnisGeprueft(v.text, id, r.alle));
}

/** Neue Note für ein neues SQUIZZZzZ, dazu die Zeile im Verzeichnis. Liefert die Nummer (SQ-0xx). */
async function legeNoteAn(titel, idee) {
  if (!(await kannNotes())) return null;
  const notes = await liesNotes(), id = N.naechsteId(notes.map((x) => x.name.normalize("NFC"))), name = N.notizName(id, titel);
  await mac("noteWrite", { name, text: N.neueNote(id, titel, { idee }), base: "" });
  const v = notes.find((x) => x.name.normalize("NFC") === N.VERZEICHNIS_NOTE);
  if (v) await schreibeNote(v, N.verzeichnisNeu(v.text, id, name, titel)).catch(() => {});
  return id;
}

/**
 * SQUIZZZzZ umbenennen (Martin, 14.12.2026): Ordner, Name in squizzzzz.json und in den Decks, Verweise in den Abenden,
 * Fragenverzeichnis, dazu die Spiel-Note (Dateiname, Name, Überschrift) und alle Verweise in den anderen Spiel-Notes.
 * Liefert den neuen Ordnernamen.
 */
export async function benenneUm(spiel, neuerName) {
  const titel = String(neuerName ?? "").normalize("NFC").replace(/\s+/g, " ").trim(), ordner = sichererName(titel);
  if ((await spiele()).some((x) => x !== spiel && norm(x) === norm(ordner))) throw new Error(`Ein SQUIZZZzZ „${ordner}“ gibt es schon.`);
  const info = await gameRead(`${spiel}/_App/squizzzzz.json`);
  if (ordner !== spiel) await mac("gameRename", { von: spiel, nach: ordner });
  if (info) { const s = await gameRead(`${ordner}/_App/squizzzzz.json`); if (s && s.data.name !== titel) await gameWrite(`${ordner}/_App/squizzzzz.json`, { ...s.data, name: titel }, s.sha); }
  for (const n of await dateien(`${NEU}/${ordner}/_App/Decks`)) {
    if (!/\.json$/i.test(n)) continue;
    const p = `${ordner}/_App/Decks/${n.normalize("NFC")}`, r = await gameRead(p); if (r && r.data.squizzzzz !== ordner) await gameWrite(p, { ...r.data, squizzzzz: ordner }, r.sha);
  }
  // Abende: Decks, die es nur in der App gibt, hängen am Pfad („b:<Ordner>/…“); SQUIZZZzZe ohne Note an „X:<Ordner>“
  if (ordner !== spiel) for (const n of await dateien(`${NEU}/_App/Abende`)) {
    if (!/\.json$/i.test(n)) continue;
    const p = `_App/Abende/${n.normalize("NFC")}`, r = await gameRead(p).catch(() => null); if (!r || !Array.isArray(r.data.blocks)) continue;
    let anders = false;
    const blocks = r.data.blocks.map((b) => {
      const x = { ...b };
      if (typeof x.deckKey === "string" && x.deckKey.normalize("NFC").startsWith(`b:${spiel}/`)) { x.deckKey = `b:${ordner}/` + x.deckKey.normalize("NFC").slice(spiel.length + 3); anders = true; }
      if (x.game === "X:" + spiel) { x.game = "X:" + ordner; anders = true; }
      if (b.type === "runde" && b.title === (info?.data.name || spiel) && x.title !== titel) { x.title = titel; anders = true; }
      return x;
    });
    if (anders) await gameWrite(p, { ...r.data, blocks }, r.sha);
  }
  await schreibeVerzeichnis().catch(() => {});
  // Spiel-Note und Verweise darauf
  const id = info?.data.steckbrief;
  if (id && (await kannNotes())) {
    try {
      const notes = await liesNotes(), n = notes.find((x) => x.name.normalize("NFC").startsWith(id + "-"));
      if (n) {
        const alt = n.name.normalize("NFC"), neu = N.notizName(id, titel), altName = String(frontmatter(n.text).name || alt.replace(/^SQ-\d{3}-|\.md$/g, ""));
        if (neu !== alt) await mac("noteRename", { von: n.name, nach: neu });
        await schreibeNote({ ...n, name: neu }, N.benenneNote(n.text, id, titel));
        for (const x of notes) if (x !== n) await schreibeNote(x, N.ersetzeVerweise(x.text, alt, neu, altName, titel));
      }
    } catch (e) { noteMeldungen.push(`Der Ordner ist umbenannt, die Spiel-Note aber nicht: ${e.message || e}`); }
  }
  await etikett(ordner);
  return ordner;
}

/** Liste aller Fragen neu aus den Fragendateien bauen. */
export async function schreibeVerzeichnis() {
  const bl = (await alleBloecke()).liste;
  const fragen = (await alleFragen()).map(({ spiel, f }) => ({ nummer: f.nummer, spiel, art: f.art, text: f.text, film: f.film, freigabe: f.pruefung.freigabe?.am || null, bloecke: bl.filter((x) => x.block.fragen.includes(f.nummer)).map((x) => x.pfad) }))
    .sort((a, b) => a.nummer.localeCompare(b.nummer, "de", { numeric: true }));
  const alt = await gameRead(VERZEICHNIS);
  await gameWrite(VERZEICHNIS, { format: FORMAT, hinweis: "Wird von der App erzeugt. Bitte nicht von Hand ändern.", fragen }, alt?.sha || "");
}

// ---------- Arthur (APP-007, Abschnitt 10) ----------
// Die App legt einen Auftrag in „_Arthur/Aufträge“, Arthur antwortet mit einer Datei gleichen Namens in „_Arthur/Ergebnisse“.
// Arthur schreibt nie in Fragen oder Decks; eingelesen wird nur, was noch zum Stand beim Auftrag passt.
// Automatisch (Mac-App ab 1.0.25, „direkt“) ganz ohne Dateien: Der Auftrag geht mit dem Start an die Mac-App,
// das Ergebnis kommt über den Stand zurück und landet nur an den Fragen (Martin, 13.12.2026).
export const ARTHUR = "_Arthur";
const auftragPfad = (datei) => `${ARTHUR}/Aufträge/${datei}`, ergebnisPfad = (datei) => `${ARTHUR}/Ergebnisse/${datei}`;
/** Inhalt einer Frage als Vergleichswert: ändert sich etwas davon, gilt Arthurs Ergebnis nicht mehr. */
export const arthurStand = (f) => JSON.stringify(INHALT.filter((k) => k !== "braucht" && k !== "film").map((k) => f[k] ?? null));
const ANLEITUNG = [
  "Hallo Arthur, bitte prüfe die Fragen dieses Decks vor, bevor Martin sie freigibt.",
  "Prüfe je Frage: Stimmt die Lösung? Schreibweise von Namen und Begriffen, Fakten, bei Zahl und Nearest Wins Wert und Einheit, bei Multiple Choice genau eine richtige Antwort, keine Mehrdeutigkeit.",
  "Bei „clipStelltFrage“: true stellt ein Film die Frage. Den Film kannst Du nicht sehen; prüfe dann nur die Lösung (der Dateiname des Clips hilft als Hinweis).",
  "Lege Dein Ergebnis als JSON-Datei unter dem Pfad aus „ergebnisDatei“ ab, relativ zum Ordner „00 SQUIZZZzZe“, mit genau diesem Dateinamen. Ändere nie die Auftragsdatei und schreibe nirgends sonst in „00 SQUIZZZzZe“.",
  "Aufbau: { \"format\": 1, \"auftrag\": <Wert von „auftrag“>, \"von\": \"Arthur\", \"am\": <Datum>, \"fragen\": [ { \"nummer\": \"F0001\", \"ergebnis\": \"ok\" } oder { \"nummer\": \"F0002\", \"ergebnis\": \"hinweis\", \"hinweis\": <kurz, auf Deutsch>, \"quelle\": <Link oder Werk>, \"vorschlag\": { \"loesung\": <bessere Lösung> } } ], \"neu\": [ optional weitere Fragen: { \"art\", \"text\", \"loesung\", \"quelle\" } ] }.",
  "Alte Fragen aus Speedquizzing haben oft mehr in der Lösung stehen als die Lösung selbst: Text zum Vorlesen (z. B. was auf der Bühne gezeigt oder gesagt wird) und Wissen zur Auflösung. Trenne das auf: „loesung“ nur die Lösung, „stichworte“ den Hinweis zur Frage (wird vorgelesen), „zusatz“ die Erklärung zur Auflösung. Steht dort schon etwas („hinweis“, „zusatz“ im Auftrag), ergänze nur, was fehlt.",
  "„vorschlag“ ist freiwillig und darf „loesung“, „text“, „stichworte“ oder „zusatz“ enthalten. Jede Frage aus dem Auftrag bekommt genau einen Eintrag.",
];
const auftraege = new Map();   // direkte Aufträge dieser Sitzung, Name → Auftrag
function arthurFragen(w, nrs = w.block.fragen) {
  return nrs.map((nr) => {
    const f = w.fragen.get(nr).f, c = datei(w, nr, "clip");
    return { nummer: nr, art: f.art, frage: f.text, clipStelltFrage: !f.text && !!(c || f.film), antworten: f.antworten, loesung: f.loesung, richtig: f.richtig, zusatz: f.zusatz, hinweis: f.moderation?.stichworte || "", einheit: f.einheit, clip: c ? (f.medien.clip?.original || c.path || "").split("/").pop() : null, stand: arthurStand(f) };
  });
}
const auftragVon = (w, name, fragen) => ({ format: FORMAT, auftrag: name.replace(/\.json$/, ""), erstellt: jetzt(), squizzzzz: w.spiel, steckbrief: w.spielInfo?.steckbrief || null, deck: w.block.name, anleitung: ANLEITUNG, ergebnisDatei: ergebnisPfad(name), fragen });
/** Auftrag für das ganze Deck geben. direkt: ohne Datei (automatischer Lauf), sonst in „_Arthur/Aufträge“. Liefert den Namen. */
export async function anArthur(w, { auto = false, direkt = false } = {}) {
  const d = new Date(), z = (n) => String(n).padStart(2, "0");
  const zeit = `${z(d.getDate())}.${z(d.getMonth() + 1)}.${d.getFullYear()} ${z(d.getHours())}.${z(d.getMinutes())}`;
  const fragen = arthurFragen(w);
  // Zwei Aufträge in derselben Minute: zweiter bekommt „(2)“ angehängt, nie überschreiben
  let name, id;
  for (let k = 1; ; k++) {
    name = `${sichererName(w.spiel)}, ${sichererName(w.block.name)} (${zeit})${k > 1 ? ` (${k})` : ""}.json`; id = name.replace(/\.json$/, "");
    if (!auftraege.has(name) && !(await gameRead(auftragPfad(name)))) break;
    if (k > 50) throw new Error("Zu viele Aufträge in einer Minute.");
  }
  if (direkt) auftraege.set(name, auftragVon(w, name, fragen));
  else await gameWrite(auftragPfad(name), auftragVon(w, name, fragen), "");
  await schreibeBlock(w, (b) => { b.arthur = { datei: name, am: jetzt(), gelesen: null, neu: [], auto, ...(direkt ? { direkt: true } : {}) }; });
  return name;
}
/** Arthurs Ergebnis einlesen. Liefert null, solange es fehlt, sonst eine Übersicht. */
export async function liesArthur(w, st) {
  const a = w.block.arthur; if (!a?.datei) throw new Error("Es gibt noch keinen Auftrag an Arthur.");
  let r, auf;
  if (a.direkt) {
    // Ergebnis und Auftrag kommen von der Mac-App, nicht aus Dateien
    st ||= await arthurLaeuft(w).catch(() => null);
    if (!st?.ergebnisText) return null;
    try { r = { data: JSON.parse(st.ergebnisText) }; auf = JSON.parse(st.auftragText); } catch (e) { throw new Error("Arthurs Ergebnis ist nicht lesbar: " + (e.message || e)); }
  } else {
    try { r = await gameRead(ergebnisPfad(a.datei)); } catch (e) { throw new Error("Arthurs Ergebnis ist nicht lesbar: " + (e.message || e)); }
    if (!r) return null;
    auf = (await gameRead(auftragPfad(a.datei)))?.data;
  }
  const e = r.data;
  if (!auf) throw new Error("Der Auftrag an Arthur fehlt.");
  if (!e || !Array.isArray(e.fragen)) throw new Error("Arthurs Ergebnis hat keine Liste „fragen“.");
  if (e.auftrag && e.auftrag !== auf.auftrag) throw new Error("Arthurs Ergebnis gehört zu einem anderen Auftrag.");
  const stand = new Map(auf.fragen.map((x) => [x.nummer, x.stand])), am = jetzt(), sum = { ok: 0, hinweise: 0, geaendert: [], ohne: [], neu: 0 };
  const text = (x) => (typeof x === "string" ? x.trim().slice(0, 2000) : "");
  const zuEintrag = new Map(e.fragen.filter((x) => x && typeof x.nummer === "string").map((x) => [x.nummer, x]));
  for (const nr of w.block.fragen) {
    const x = zuEintrag.get(nr);
    if (!stand.has(nr) || !x) { sum.ohne.push(nr); continue; }
    if (stand.get(nr) !== arthurStand(w.fragen.get(nr).f)) { sum.geaendert.push(nr); continue; }
    const ok = x.ergebnis === "ok", v = x.vorschlag && typeof x.vorschlag === "object" ? Object.fromEntries(["loesung", "text", "stichworte", "zusatz"].filter((k) => text(x.vorschlag[k])).map((k) => [k, text(x.vorschlag[k])])) : {};
    ok ? sum.ok++ : sum.hinweise++;
    await schreibeFrage(w, nr, (f) => { f.pruefung.arthur = { ergebnis: ok ? "ok" : "hinweis", hinweis: text(x.hinweis), quelle: text(x.quelle), vorschlag: Object.keys(v).length ? v : null, am, auftrag: auf.auftrag }; });
  }
  const neu = (Array.isArray(e.neu) ? e.neu : []).filter((x) => x && (text(x.text) || text(x.loesung))).slice(0, 50).map((x) => ({ art: Object.hasOwn(ART_NAME, x.art) ? x.art : null, text: text(x.text), loesung: text(x.loesung), quelle: text(x.quelle), angelegt: null }));
  sum.neu = neu.length;
  await schreibeBlock(w, (b) => { b.arthur = { ...b.arthur, gelesen: am, neu }; });
  return sum;
}
/** Arthurs Vorschlag in die Frage übernehmen; die Frage gilt danach als von Arthur geprüft. */
export async function uebernimmArthur(w, nr) {
  const a = w.fragen.get(nr).f.pruefung.arthur; if (!a?.vorschlag) return nr;
  const { stichworte, ...rest } = a.vorschlag, f = w.fragen.get(nr).f;
  const neu = await aendereFrage(w, nr, { ...rest, ...(stichworte != null ? { moderation: { ...f.moderation, stichworte } } : {}) });
  await schreibeFrage(w, neu, (f) => { f.pruefung.arthur = { ...a, ergebnis: "ok", uebernommen: jetzt() }; });
  return neu;
}
/** Neue Frage aus Arthurs Vorschlägen ins Deck nehmen. */
export async function neuVonArthur(w, i) {
  const x = w.block.arthur?.neu?.[i]; if (!x || x.angelegt) return null;
  const nr = await ergaenzeFrage(w, { art: x.art || w.block.entwurf?.arten[0] || w.fragen.get(w.block.fragen[0])?.f.art || "buzzin", text: x.text });
  if (x.loesung) await aendereFrage(w, nr, { loesung: x.loesung });
  await schreibeBlock(w, (b) => { b.arthur.neu[i] = { ...b.arthur.neu[i], angelegt: nr }; });
  return nr;
}
// ---------- Arthur zu einer Frage fragen (Martin, 14.12.2026) ----------
// Martin schreibt, was Arthur herausfinden soll („Wer ist auf dem Bild zu sehen?“). Die Mac-App startet Arthur mit dieser einen Frage
// und ihren Bildern (von Clips einige Standbilder); die Antwort landet in Arthurs Kasten an der Frage, nie direkt in den Feldern.
const anleitungFrage = (wunsch) => [
  `Hallo Arthur, Martin prüft gerade diese eine Frage und bittet Dich: „${wunsch}“`,
  "Liegen Bilder bei (Liste „bilder“, die Dateien liegen in Deinem Arbeitsordner), sieh sie Dir mit Read an. Bei Clips sind es Standbilder aus dem Film. Nutze bei Bedarf die Websuche.",
  "Antworte mit genau einem Eintrag in „fragen“ für diese Frage: \"ergebnis\": \"hinweis\", Deine Antwort auf Martins Bitte in „hinweis“ (Deutsch, knapp, ohne Gedankenstriche), die Quelle in „quelle“, wenn es eine gibt. Bist Du Dir nicht sicher, sag es offen.",
  "Passt dabei etwas an der Frage nicht, darfst Du einen „vorschlag“ machen (loesung, text, stichworte, zusatz). „neu“ bleibt leer.",
];
/** Arthur zu einer Frage fragen. bilder: Pfade unter SQUIZZZzZ. Liefert den Namen des Auftrags (für arthurLaeuftFrage). */
export async function fragArthur(w, nr, wunsch, bilder = []) {
  wunsch = String(wunsch || "").trim().slice(0, 1000); if (!wunsch) throw new Error("Bitte schreib, was Arthur herausfinden soll.");
  const d = new Date(), z = (n) => String(n).padStart(2, "0");
  const name = `${sichererName(w.spiel)}, ${nr} (${z(d.getDate())}.${z(d.getMonth() + 1)}.${d.getFullYear()} ${z(d.getHours())}.${z(d.getMinutes())}.${z(d.getSeconds())}).json`;
  const auf = { format: FORMAT, auftrag: name.replace(/\.json$/, ""), erstellt: jetzt(), squizzzzz: w.spiel, steckbrief: w.spielInfo?.steckbrief || null, deck: w.block.name, anleitung: anleitungFrage(wunsch), fragen: arthurFragen(w, [nr]) };
  await mac("arthurStart", { datei: name, auftrag: JSON.stringify(auf), bilder });
  return name;
}
export const arthurLaeuftFrage = (name) => mac("arthurStatus", { datei: name });
/** Arthurs Antwort zu einer Frage an die Frage schreiben (Kasten „Arthur meint“). */
export async function liesArthurFrage(w, nr, st, wunsch) {
  let e; try { e = JSON.parse(st.ergebnisText); } catch (x) { throw new Error("Arthurs Antwort ist nicht lesbar: " + (x.message || x)); }
  const x = (e.fragen || []).find((y) => y?.nummer === nr) || (e.fragen || [])[0];
  if (!x) throw new Error("Arthur hat zu dieser Frage nichts geantwortet.");
  const text = (y) => (typeof y === "string" ? y.trim().slice(0, 4000) : "");
  const v = x.vorschlag && typeof x.vorschlag === "object" ? Object.fromEntries(["loesung", "text", "stichworte", "zusatz"].filter((k) => text(x.vorschlag[k])).map((k) => [k, text(x.vorschlag[k])])) : {};
  if (!w.fragen.has(nr)) return;
  await schreibeFrage(w, nr, (f) => { f.pruefung.arthur = { ergebnis: "hinweis", hinweis: text(x.hinweis), quelle: text(x.quelle), vorschlag: Object.keys(v).length ? v : null, am: jetzt(), auftrag: e.auftrag || null, frage: wunsch }; });
}
/** Arthur im Hintergrund starten (Mac-App mit Claude Code). Liefert den Stand: laeuft, fertig, fehler, unbekannt. */
export async function starteArthur(w) {
  const a = w.block.arthur;
  if (!a.direkt) return mac("arthurStart", { datei: a.datei });
  // Seite neu geladen: Auftrag aus dem jetzigen Stand der Fragen neu bauen
  const auf = auftraege.get(a.datei) || auftragVon(w, a.datei, arthurFragen(w)); auftraege.set(a.datei, auf);
  return mac("arthurStart", { datei: a.datei, auftrag: JSON.stringify(auf) });
}
/** Arthurs Hinweis an einer Frage merken (erledigt, ins Hinweisfeld übernommen). Ändert den Inhalt der Frage nicht. */
export async function merkeArthur(w, nr, felder) { await schreibeFrage(w, nr, (f) => { if (f.pruefung.arthur) f.pruefung.arthur = { ...f.pruefung.arthur, ...felder }; }); }
export async function arthurLaeuft(w) { return mac("arthurStatus", { datei: w.block.arthur.datei }); }
