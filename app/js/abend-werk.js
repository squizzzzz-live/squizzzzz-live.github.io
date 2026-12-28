// Abend vorbereiten: Daten und Rechnen, ohne Oberfläche. Gespeichert wird in „_App/Abende“.
import { mac, listDir, gameRead, gameWrite } from "./mac.js?v=202612281904";
import { parseGames, deckLabel, dauerRange } from "./games.js?v=202612281904";
import { SPIELARTEN, deckArt, filmKeyFuer, alleBloecke, ausgeblendet, sichererName, gibtEs, spiele as ordnerListe, stand } from "./fragen-werk.js?v=202612281904";
import { NEU } from "./ordner.js?v=202612281904";

export const FORMAT = 1;
export const VIDEO = /\.(mp4|mov|m4v)$/i;
const DIR = "_App/Abende";
const nfc = (x) => String(x ?? "").normalize("NFC");

/** Abschnitte des Abends in fester Reihenfolge. */
export const SECS = [
  { key: "start", rahmen: true, title: "Ankommen und Start" }, { key: "h1", title: "Erste Hälfte" }, { key: "pause", rahmen: true, title: "Pause" },
  { key: "h2", title: "Zweite Hälfte" }, { key: "finale", rahmen: true, title: "Finale" }, { key: "reserve", title: "Reserve" },
];

/** Rahmen eines neuen Abends (Entwurf, abgestimmt mit Martin). */
export const RAHMEN = [
  { id: "f0", sec: "start", type: "film", title: "Einlass", sub: "Leinwand-Schleife bis zum Start", dur: 0, rahmen: true, vorfilm: true }, // „vorfilm“ bleibt als Kennzeichen, damit alte Abende passen
  { id: "f1", sec: "start", type: "film", title: "Start the Show", sub: "Anfangstrailer", dur: 3, rahmen: true },
  { id: "m1", sec: "start", type: "mod", title: "Begrüßung", sub: "Moderation durch misterQ", dur: 5, rahmen: true },
  { id: "f2", sec: "start", type: "film", title: "Lissis Auftrittslied", sub: "Erster Auftritt von Lissi", dur: 3, rahmen: true },
  { id: "p0", sec: "pause", type: "film", title: "Film Pause: Jovis tanzt", sub: "Ankündigung der Pause", dur: 2, rahmen: true, datei: "01 Trailer/14 Jovis tanzt/Jovis tanzt_V1.1.mp4" },
  { id: "p1", sec: "pause", type: "pause", title: "Pause", sub: "Pause für alle", dur: 20, rahmen: true },
  { id: "p2", sec: "pause", type: "film", title: "Film Wiedereinstieg", sub: "Start in die zweite Hälfte", dur: 2, rahmen: true },
  { id: "r6", sec: "h2", type: "runde", game: "SQ-010", title: "Haste Töne", deck: "Spotify-Playlist", mech: "Buzzin", medien: "Spotify", fragen: 40, dur: 30, fixed: "fester Programmpunkt", besonders: "Spotify folgt" },
  { id: "r7", sec: "finale", type: "runde", game: "SQ-017", title: "Money Bag", deck: "Variante: Summe", mech: "Nearest Wins", medien: "keine", fragen: 1, dur: 10, fixed: "immer zuletzt", rahmen: true, besonders: "Money Bag folgt" },
  { id: "f3", sec: "finale", type: "film", title: "Lissi verabschiedet sich", sub: "Abschied Lissi", dur: 2, rahmen: true },
  { id: "s1", sec: "finale", type: "sieger", title: "Siegerverkündung", sub: "Ehrung der Sieger durch misterQ", dur: 5, rahmen: true, schluss: "Bis zum nächsten Mal!\nKommt gut heim.", wappen: "Sieger des heutigen SQUIZZZzZ", timecode: "" },
];

// ---------- Speichern ----------
export async function abende() {
  const liste = [], fehler = [];
  if (!(await gibtEs(`${NEU}/${DIR}`))) return { liste, fehler };
  for (const f of await listDir(`${NEU}/${DIR}`)) {
    if (f.dir || !/\.json$/i.test(f.name)) continue;
    const pfad = `${DIR}/${nfc(f.name)}`;
    try { const r = await gameRead(pfad); if (!r) continue; pruefe(r.data); liste.push({ pfad, sha: r.sha, abend: r.data }); } catch (e) { fehler.push(`${f.name}: ${e.message || e}`); }
  }
  return { liste: liste.sort((a, b) => String(b.abend.geaendert).localeCompare(String(a.abend.geaendert))), fehler };
}
function pruefe(a) {
  if (a.format !== FORMAT || !Array.isArray(a.blocks)) throw new Error("Unbekanntes Format, die Datei bleibt unberührt.");
  // Seit 08.12.2026 heißt der Vorfilm „Einlass“ (kein produzierter Film mehr, sondern die Leinwand-Schleife). Ältere Abende umbenennen.
  for (const b of a.blocks) if (b.vorfilm && b.title === "Vorfilm") Object.assign(b, { title: "Einlass", sub: "Leinwand-Schleife bis zum Start" });
}

export const codeAus = (name) => nfc(name).normalize("NFD").toUpperCase().replace(/[^A-Z]/g, "").slice(0, 4).padEnd(4, "X");

/** Neuer Abend. Rahmen und seine Filme kommen vom letzten Abend, sonst aus der Vorlage. */
export async function neuerAbend(name, vorbild = null) {
  const n = name.trim(), datei = sichererName(n); let pfad = `${DIR}/${datei}.json`;
  for (let k = 2; await gameRead(pfad); k++) pfad = `${DIR}/${datei} ${k}.json`;
  const rahmen = vorbild ? vorbild.blocks.filter((b) => b.rahmen || b.fixed).map((b) => ({ ...b, reserve: false })) : RAHMEN;
  const abend = { format: FORMAT, name: n, code: codeAus(n), doors: vorbild?.doors ?? 18 * 60, start: vorbild?.start ?? 18 * 60 + 22, seq: vorbild?.seq || 0, blocks: JSON.parse(JSON.stringify(rahmen)), angelegt: new Date().toISOString(), geaendert: new Date().toISOString() };
  const sha = await gameWrite(pfad, abend, "");
  return { pfad, sha, abend };
}
/** Der zuletzt gewählte Abend gilt in allen Bereichen (Abend vorbereiten, Spieler, Show). */
export const merke = (pfad) => { try { localStorage.setItem("sqz-abend", pfad); } catch { /* privat */ } };
export function waehle(liste) { let p = null; try { p = localStorage.getItem("sqz-abend"); } catch { /* privat */ } return liste.find((l) => l.pfad === p) || liste[0] || null; }
export async function ladeAbend(pfad) { const r = await gameRead(pfad); if (!r) throw new Error("Abend nicht gefunden."); pruefe(r.data); return { pfad, sha: r.sha, abend: r.data }; }
export async function speichere(x) { const d = { ...x.abend, geaendert: new Date().toISOString() }; x.sha = await gameWrite(x.pfad, d, x.sha); x.abend.geaendert = d.geaendert; }

// ---------- Katalog ----------
/** Geschätzte Minuten für ein Deck: kleinstes Deck = untere, größtes = obere Grenze der Dauer im Steckbrief. */
export function minuten(g, fragen) {
  const r = dauerRange(g.dauer); if (!r) return 15;
  const z = g.decks.map((d) => d.fragen).filter(Boolean), a = Math.min(...z), b = Math.max(...z);
  if (!fragen || !z.length || a === b) return Math.round((r.min + r.max) / 2);
  return Math.round(r.min + (r.max - r.min) * Math.max(0, Math.min(1, (fragen - a) / (b - a))));
}

/** Spiele aus den Steckbriefen, dazu der Stand aus dem Fragenmanager. */
export async function katalog() {
  const r = await mac("sqNotes"), { games, errors } = parseGames(r.notes), { liste } = await alleBloecke();
  const weg = (await ausgeblendet()).map(nfc);
  // Spielart je Deck und der Stand der Erklärfilme (Martin, 27.12.2026: je Spielart ein eigener Film)
  const artVon = new Map(), infoVon = new Map();
  for (const x of liste) { artVon.set(x.pfad, await deckArt(x.block, x.spiel).catch(() => null)); if (!infoVon.has(x.spiel)) infoVon.set(x.spiel, await stand(x.spiel).catch(() => null)); }
  const film = (x) => { const k = filmKeyFuer(infoVon.get(x.spiel), artVon.get(x.pfad)); return { je: k !== "erklaerfilm", ok: !!infoVon.get(x.spiel)?.[k] }; };
  const mechVon = (x) => SPIELARTEN[artVon.get(x.pfad)] || "";
  const spiele = games.map((g) => {
    const meine = liste.filter((x) => nfc(x.block.squizzzzz) === nfc(sichererName(g.name)) || (g.ordner && x.block.quelle && nfc(x.block.quelle.datei).startsWith(nfc(g.ordner) + "/"))), benutzt = new Set();
    const decks = g.decks.filter((d) => d.datei && !weg.some((q) => g.ordner && q.startsWith(nfc(g.ordner) + "/") && q.split("/").pop() === nfc(d.datei))).map((d) => {
      // Decks aus der App stehen in der Note mit Datei „App“ (seit 14.12.2026): Zuordnung über den Decknamen
      const b = meine.find((x) => (x.block.quelle && nfc(x.block.quelle.datei).split("/").pop() === nfc(d.datei)) || (!x.block.quelle && d.datei === "App" && nfc(x.block.name) === nfc(d.deck))); if (b) benutzt.add(b.pfad);
      const fragen = b ? b.block.fragen.length : d.fragen || 0, mech = (b && mechVon(b)) || d.mechanik || g.mechanik[0] || "";
      return { key: "d:" + d.nr, nr: d.nr, label: b?.block.name || deckLabel(g, d) || "Deck " + d.nr, datei: d.datei, block: b?.pfad || null, frei: !!b?.block.freigabe, fragen, mech, arten: d.fragearten || "", dur: minuten(g, fragen), film: b ? film(b) : null };
    });
    for (const x of meine) if (!benutzt.has(x.pfad)) decks.push({ key: "b:" + x.pfad, nr: "", label: x.block.name, datei: null, block: x.pfad, frei: !!x.block.freigabe, fragen: x.block.fragen.length, mech: mechVon(x) || g.mechanik[0] || "", arten: "", dur: minuten(g, x.block.fragen.length), film: film(x) });
    return { id: g.id, name: g.name, mech: [...new Set([...g.mechanik, ...decks.map((d) => d.mech)])].filter(Boolean), medien: g.medien, dauer: g.dauer, ok: g.geprueft, tasche: g.tasche, taschenInfo: g.taschenInfo, erklaerfilm: g.erklaerfilm, decks };
  });
  // SQUIZZZzZe, die es nur in der App gibt (noch ohne Steckbrief)
  const bekannt = new Set(games.map((g) => nfc(sichererName(g.name))));
  for (const o of await ordnerListe()) {
    if (bekannt.has(nfc(o))) continue;
    const meine = liste.filter((x) => nfc(x.block.squizzzzz) === nfc(o)); if (!meine.length) continue;
    const st = await stand(o).catch(() => null), arten = [...new Set(meine.flatMap((x) => x.block.entwurf?.arten || []))];
    const mech = [...new Set(arten.map((a) => (a === "buzzin" ? "Buzzin" : a === "nearest" ? "Nearest Wins" : "Keypad")))], g = { dauer: "", decks: [] };
    spiele.push({ id: "X:" + o, name: st?.name || o, mech, medien: "keine", dauer: "", ok: false, tasche: st?.tasche || null, taschenInfo: null, erklaerfilm: st?.erklaerfilm ? st.erklaerfilm.datei : "",
      decks: meine.map((x) => ({ key: "b:" + x.pfad, nr: "", label: x.block.name, datei: null, block: x.pfad, frei: !!x.block.freigabe, fragen: x.block.fragen.length, mech: mechVon(x) || mech[0] || "", arten: "", dur: Math.max(5, x.block.fragen.length), film: film(x) })) });
  }
  return { spiele, pending: r.pending || [], fehler: errors };
}
export const deckVon = (kat, b) => { const g = kat?.spiele.find((x) => x.id === b.game); return { g, d: g?.decks.find((x) => x.key === b.deckKey) }; };

/** Runden-Block aus Spiel und Deck. */
export function rundenBlock(g, d, id, ziel) {
  return { id, sec: ziel === "reserve" ? "h2" : ziel, ...(ziel === "reserve" ? { reserve: true } : {}), type: "runde", game: g.id, deckKey: d.key, title: g.name, deck: d.label, mech: d.mech, arten: d.arten, medien: g.medien, fragen: d.fragen, dur: d.dur };
}

/** Was an einem Block noch fehlt ("" = bereit). da: Set vorhandener Dateien oder null, solange nicht geprüft. */
export function warnung(b, kat, da) {
  if (b.vorfilm) return "";   // Einlass: die Leinwand baut die Schleife selbst, kein Film nötig
  if (b.type === "film") { if (!b.datei) return "Film zuordnen"; return da && !da.has(b.datei) ? "Film nicht gefunden" : ""; }
  if (b.type !== "runde") return "";
  if (b.besonders) return b.besonders;
  if (!kat) return "";
  const { g, d } = deckVon(kat, b);
  if (!g) return "SQUIZZZzZ nicht gefunden"; if (!d) return "Deck nicht gefunden";
  if (!d.block) return "im Fragenmanager prüfen"; if (!d.frei) return "noch nicht freigegeben";
  if (b.erklaerfilm) return da && !da.has(b.erklaerfilm) ? "Erklärfilm nicht gefunden" : "";
  if (d.film && !d.film.ok) return `Erklärfilm${d.film.je ? " " + d.mech : ""} fehlt`;
  return "";
}

/** Welche Filme gibt es wirklich? */
export async function vorhandeneFilme(blocks) {
  const da = new Set(), dirs = new Map();
  for (const b of blocks) for (const datei of [b.type === "film" ? b.datei : b.type === "runde" ? b.erklaerfilm : null].filter(Boolean)) { const t = datei.split("/"), n = t.pop(), dir = t.join("/"); if (!dirs.has(dir)) dirs.set(dir, await listDir(dir).catch(() => [])); if (dirs.get(dir).some((f) => !f.dir && nfc(f.name) === nfc(n))) da.add(datei); }
  return da;
}

// ---------- Zeitplan ----------
export const hhmm = (m) => { const x = ((Math.round(m) % 1440) + 1440) % 1440; return String(Math.floor(x / 60)).padStart(2, "0") + ":" + String(x % 60).padStart(2, "0"); };
export const ausUhr = (v) => { const m = /^(\d{1,2}):(\d{2})/.exec(v || ""); return m ? +m[1] * 60 + +m[2] : null; };
export const inSec = (blocks, key) => (key === "reserve" ? blocks.filter((b) => b.reserve) : blocks.filter((b) => b.sec === key && !b.reserve));

/** Beginn jedes Blocks in Minuten nach Spielbeginn, dazu Summen. Reserve zählt nicht mit. */
export function zeitplan(abend) {
  let t = 0, runden = 0; const at = {}, secMin = {}, folge = [];
  for (const sec of SECS) { secMin[sec.key] = 0; for (const b of inSec(abend.blocks, sec.key)) { at[b.id] = t; folge.push({ id: b.id, sec: sec.key }); if (!b.reserve) { t += b.dur; secMin[sec.key] += b.dur; if (b.type === "runde") runden++; } } }
  return { at, secMin, folge, gesamt: t, runden };
}

/** Block verschieben: vor einen anderen oder ans Ende eines Abschnitts. Liefert die neue Liste. */
export function verschiebe(blocks, id, vorId, secKey) {
  if (!id || id === vorId) return blocks;
  const cur = blocks.find((x) => x.id === id); if (!cur) return blocks;
  const blk = secKey === "reserve" ? { ...cur, reserve: true, sec: ["pause", "start", "finale"].includes(cur.sec) ? "h2" : cur.sec } : { ...cur, reserve: false, sec: secKey };
  const rest = blocks.filter((x) => x.id !== id), gehoert = (x) => (secKey === "reserve" ? x.reserve : x.sec === secKey && !x.reserve);
  let i = vorId ? rest.findIndex((x) => x.id === vorId) : -1;
  if (i < 0) { i = rest.length; rest.forEach((x, k) => { if (gehoert(x)) i = k + 1; }); }
  rest.splice(i, 0, blk);
  return rest;
}
/** Einen Schritt nach oben (-1) oder unten (+1), über Abschnittsgrenzen hinweg. */
export function schritt(abend, id, richtung) {
  const f = zeitplan(abend).folge, k = f.findIndex((o) => o.id === id), n = f[k + richtung]; if (k < 0 || !n) return abend.blocks;
  const me = f[k];
  if (n.sec === me.sec) return richtung < 0 ? verschiebe(abend.blocks, id, n.id, me.sec) : verschiebe(abend.blocks, n.id, id, me.sec);
  return richtung < 0 ? verschiebe(abend.blocks, id, null, n.sec) : verschiebe(abend.blocks, id, n.id, n.sec);
}
