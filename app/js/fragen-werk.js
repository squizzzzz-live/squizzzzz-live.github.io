// Fragenmanager F3: alte Blöcke in „00 Spiele“ übernehmen, Dateien bestätigen, Fragen und Blöcke freigeben.
// Ohne Oberfläche, damit es sich testen lässt. Regeln: APP-007 im Vault, Abschnitte 4 bis 9.
import { listDir, readText, gameRead, gameWrite, gameAdopt, gameImage, gameLabel, mediaHash } from "./mac.js?v=202611292225";
import { FORMAT, leseRunde, maengel, schluessel } from "./fragen.js?v=202611292225";
import { vergebeNummern } from "./fragen-ablage.js?v=202611292225";
import { mapByNumber } from "./clipmap.js?v=202611292225";

export const NEU = "00 Spiele";
export const ROLLEN = { clip: "Clip", aufloesung: "Auflösung", bild: "Bild", ton: "Ton" };
export const ROLLE_ART = { clip: /\.(mp4|mov|m4v)$/i, aufloesung: /\.(mp4|mov|m4v|jpe?g|png|gif|webp|heic)$/i, bild: /\.(jpe?g|png|gif|webp|heic)$/i, ton: /\.(mp3|wav|aiff?|m4a|aac)$/i };
const VERZEICHNIS = "_System/Fragenverzeichnis.json";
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
const fragePfad = (spiel, nr) => `${spiel}/Fragen/${nr}.json`;
export const blockPfad = (spiel, name) => `${spiel}/Blöcke/${sichererName(name)}.json`;

async function dateien(dir) { try { return (await listDir(dir)).filter((f) => !f.dir).map((f) => f.name); } catch (e) { if (await gibtEs(dir)) throw e; return []; } }
async function gibtEs(dir) {
  const teile = dir.split("/");
  for (let i = 0; i < teile.length; i++) if (!(await listDir(teile.slice(0, i).join("/"))).some((f) => f.dir && f.name.normalize("NFC") === teile[i].normalize("NFC"))) return false;
  return true;
}

// ---------- Überblick ----------
/** Alle Spielordner in „00 Spiele“. */
export async function spiele() {
  if (!(await gibtEs(NEU))) return [];
  return (await listDir(NEU)).filter((f) => f.dir && !f.name.startsWith("_")).map((f) => f.name.normalize("NFC"));
}

/** Alle Blöcke: [{ spiel, pfad, sha, block }] · unlesbare in fehler. */
export async function alleBloecke() {
  const liste = [], fehler = [];
  for (const spiel of await spiele()) for (const n of await dateien(`${NEU}/${spiel}/Blöcke`)) {
    if (!/\.json$/i.test(n)) continue;
    const pfad = `${spiel}/Blöcke/${n.normalize("NFC")}`;
    try { const r = await gameRead(pfad); if (r) { pruefeFormat(r.data); liste.push({ spiel, pfad, sha: r.sha, block: r.data }); } } catch (e) { fehler.push({ pfad, grund: e.message || String(e) }); }
  }
  return { liste, fehler };
}
function pruefeFormat(d) { if (d.format !== FORMAT) throw new Error("Unbekanntes Format, die Datei bleibt unberührt."); }

/** Alle Fragen aus „00 Spiele“: [{ spiel, f }]. */
export async function alleFragen() {
  const out = [];
  for (const spiel of await spiele()) for (const n of await dateien(`${NEU}/${spiel}/Fragen`)) {
    if (!/^F\d+\.json$/.test(n)) continue;
    const r = await gameRead(`${spiel}/Fragen/${n}`);
    if (r) out.push({ spiel, f: r.data });
  }
  return out;
}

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
    const r = mapByNumber(namen, art, n), rolle = art === "video" ? "clip" : "ton";
    // Mehrfach vergebene Nummern sind nicht eindeutig: für diese Fragen kein Vorschlag.
    const doppelt = new Set(r.dup.map((x) => parseInt(x, 10)));
    for (let q = 1; q <= n; q++) {
      bedarf[q - 1].push(rolle);
      if (r.clips.has(q) && !doppelt.has(q)) out[q - 1][rolle] = `${dir}/${r.clips.get(q)}`;
      if (r.solves.has(q) && !doppelt.has(q)) { out[q - 1].aufloesung = `${dir}/${r.solves.get(q)}`; bedarf[q - 1].push("aufloesung"); }
    }
    unklar = [...r.dup, ...r.loose, ...r.extra.map((q) => r.clips.get(q))];
  }
  return { vorschlag: out, bedarf, unklar, dir };
}

// ---------- Übernehmen ----------
/**
 * Alten Block in „00 Spiele“ anlegen. Originale bleiben unverändert.
 * gemeinsam: Map Fragenindex → { nummer } einer vorhandenen Frage, die mitbenutzt werden soll.
 * Reihenfolge: erst der Block mit allen Nummern, dann die Fragen. Bricht es ab, holt oeffne() den Rest nach.
 */
export async function uebernehme({ spiel, name, runde, vorschlag, bedarf, gemeinsam = new Map(), spielInfo = {} }) {
  const ordner = sichererName(spiel), pfad = blockPfad(ordner, name);
  if (await gameRead(pfad)) throw new Error("Diesen Block gibt es in „00 Spiele“ schon.");
  const eigene = runde.fragen.map((_, i) => i).filter((i) => !gemeinsam.has(i));
  const neu = eigene.length ? await vergebeNummern("F", eigene.length) : [];
  const nr = runde.fragen.map((_, i) => gemeinsam.get(i)?.nummer ?? neu[eigene.indexOf(i)]);
  const block = {
    format: FORMAT, name, spiel: ordner, fragen: nr,
    quelle: { datei: runde.path, stellen: Object.fromEntries(eigene.map((i) => [nr[i], i + 1])) },
    vorschlag: Object.fromEntries(eigene.map((i) => [nr[i], vorschlag[i]])), bedarf: Object.fromEntries(eigene.map((i) => [nr[i], bedarf[i]])),
    moderation: { anmoderation: "", regeln: "", abmoderation: "" }, arthur: null, freigabe: null, uebernommen: jetzt(),
  };
  if (!(await gameRead(`${ordner}/spiel.json`))) await gameWrite(`${ordner}/spiel.json`, { format: FORMAT, name: spiel, steckbrief: spielInfo.steckbrief || null, titelbild: null, erklaerfilm: null, tasche: spielInfo.tasche || null, vorschlag: { titelbild: spielInfo.titelbild || null, erklaerfilm: spielInfo.erklaerfilm || null } }, "");
  await gameWrite(pfad, block, "");
  for (const i of eigene) await legeFrageAn(ordner, nr[i], runde.fragen[i].frage, bedarf[i]);
  await gameLabel(ordner, "orange").catch(() => {});
  return pfad;
}
async function legeFrageAn(spiel, nummer, f, braucht) { await gameWrite(fragePfad(spiel, nummer), { ...kopie(f), nummer, braucht: [...braucht] }, ""); }

/** Spiel, in dem eine Frage liegt (gemeinsame Fragen können in einem anderen Spielordner liegen). */
async function findeFrage(nummer, zuerst) {
  for (const s of [zuerst, ...(await spiele()).filter((x) => x !== zuerst)]) { const r = await gameRead(fragePfad(s, nummer)); if (r) return { spiel: s, f: r.data, sha: r.sha }; }
  return null;
}

/** Block mit allen Fragen laden. Fehlt eine Frage (Abbruch beim Übernehmen), wird sie aus der alten Datei nachgeholt. */
export async function oeffne(pfad) {
  const b = await gameRead(pfad); if (!b) throw new Error("Block nicht gefunden.");
  pruefeFormat(b.data);
  const w = { pfad, spiel: b.data.spiel, block: b.data, sha: b.sha, fragen: new Map(), spielInfo: null, spielSha: "", alt: null };
  for (const nr of b.data.fragen) {
    let e = await findeFrage(nr, w.spiel);
    if (!e && b.data.quelle?.stellen?.[nr]) {
      const r = await alteRunde(w);
      await legeFrageAn(w.spiel, nr, r.fragen[b.data.quelle.stellen[nr] - 1].frage, b.data.bedarf?.[nr] || []);
      e = await findeFrage(nr, w.spiel);
    }
    if (!e) throw new Error(`Frage ${nr} fehlt.`);
    pruefeFormat(e.f); w.fragen.set(nr, e);
  }
  const s = await gameRead(`${w.spiel}/spiel.json`); if (!s) throw new Error("spiel.json fehlt.");
  w.spielInfo = s.data; w.spielSha = s.sha;
  return w;
}
async function alteRunde(w) { return (w.alt ||= await leseRunde(await readText(w.block.quelle.datei), w.block.quelle.datei)); }

/** Bild aus der alten Rundendatei (Data-URL), solange es noch nicht übernommen ist. */
export async function altesBild(w, nr) {
  const h = w.fragen.get(nr).f.herkunft; if (!h?.bild || !h.datei) return null;
  const r = w.block.quelle?.datei === h.datei ? await alteRunde(w) : await leseRunde(await readText(h.datei), h.datei);
  return r.fragen[h.frage - 1]?.bild || null;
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
/** „Nur hier“: neue Nummer, verknüpft mit dem Original; bestätigte Dateien werden unter der neuen Nummer mitgenommen. */
async function eigeneFassung(w, nr) {
  const e = w.fragen.get(nr), [neu] = await vergebeNummern("F", 1), f = kopie(e.f);
  f.nummer = neu; f.verknuepft = nr; f.pruefung.freigabe = null;
  for (const [rolle, m] of Object.entries(f.medien)) {
    const name = `${neu} ${ROLLEN[rolle]}${endung(m.datei)}`;
    m.sha256 = await uebernimmDatei(`${NEU}/${e.spiel}/Medien/${m.datei}`, `${w.spiel}/Medien/${name}`); m.datei = name;
  }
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
  if (w.block.fragen.length < 2) throw new Error("Die letzte Frage lässt sich nicht herausnehmen.");
  await schreibeBlock(w, (b) => { b.fragen = b.fragen.filter((x) => x !== nr); b.freigabe = null; });
  w.fragen.delete(nr); await etikett(w.spiel);
}

// ---------- Dateien bestätigen ----------
/** Datei, die zu einer Rolle gehört: bestätigte Kopie, sonst Vorschlag. { path, bestaetigt, original } oder null */
export function datei(w, nr, rolle) {
  const e = w.fragen.get(nr), m = e.f.medien[rolle];
  if (m) return { path: `${NEU}/${e.spiel}/Medien/${m.datei}`, name: m.datei, bestaetigt: true };
  const v = w.block.vorschlag?.[nr]?.[rolle];
  if (v) return { path: v, name: v.split("/").pop(), bestaetigt: false };
  if (rolle === "bild" && e.f.herkunft?.bild) return { path: null, name: "Bild aus der alten Datei", bestaetigt: false };
  return null;
}
export const rollen = (f) => Object.keys(ROLLEN).filter((r) => f.braucht?.includes(r) || f.medien[r]);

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

/** Andere Datei wählen: hebt Bestätigung und Freigabe auf, die bisherige Kopie bleibt liegen. */
export async function andereDatei(w, nr, rolle, path) {
  if (!ROLLE_ART[rolle].test(path)) throw new Error(`Diese Datei passt nicht als ${ROLLEN[rolle]}.`);
  await blockFreigabenWeg(w, nr);
  await schreibeBlock(w, (b) => { (b.vorschlag ||= {})[nr] = { ...b.vorschlag[nr], [rolle]: path }; });
  await schreibeFrage(w, nr, (f) => { delete f.medien[rolle]; f.pruefung.freigabe = null; if (!f.braucht.includes(rolle)) f.braucht.push(rolle); });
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
  for (const k of ["titelbild", "erklaerfilm"]) {
    const m = w.spielInfo[k]; if (!m) continue;
    let sha = ""; try { sha = (await mediaHash(`${NEU}/${w.spiel}/Runde/${m.datei}`)).sha; } catch {}
    if (sha === m.sha256) continue;
    weg.push(`${RUNDE[k]}: ${sha ? "Datei wurde ausgetauscht" : "Datei fehlt"}`);
    await spielFreigabenWeg(w); await schreibeSpiel(w, (s) => { s[k] = null; });
  }
  return weg;
}

// ---------- Titelbild, Erklärfilm, Tasche ----------
export const RUNDE = { titelbild: "Titelbild", erklaerfilm: "Erklärfilm" };
async function schreibeSpiel(w, aendern) { const s = kopie(w.spielInfo); aendern(s); if (gleich(s, w.spielInfo)) return; w.spielSha = await gameWrite(`${w.spiel}/spiel.json`, s, w.spielSha); w.spielInfo = s; }
async function spielFreigabenWeg(w) {
  await schreibeBlock(w, (b) => { b.freigabe = null; });
  for (const x of (await alleBloecke()).liste) if (x.spiel === w.spiel && x.pfad !== w.pfad && x.block.freigabe) await gameWrite(x.pfad, { ...x.block, freigabe: null }, x.sha);
  await etikett(w.spiel);
}
export function rundenDatei(w, k) {
  const m = w.spielInfo[k]; if (m) return { path: `${NEU}/${w.spiel}/Runde/${m.datei}`, name: m.datei, bestaetigt: true };
  const v = w.spielInfo.vorschlag?.[k]; return v ? { path: v, name: v.split("/").pop(), bestaetigt: false } : null;
}
export async function bestaetigeRunde(w, k, path) {
  if (!(k === "titelbild" ? ROLLE_ART.bild : ROLLE_ART.clip).test(path)) throw new Error(`Diese Datei passt nicht als ${RUNDE[k]}.`);
  const datei = RUNDE[k] + endung(path), sha = await uebernimmDatei(path, `${w.spiel}/Runde/${datei}`), alt = w.spielInfo[k];
  if (alt && alt.sha256 !== sha) await spielFreigabenWeg(w);
  await schreibeSpiel(w, (s) => { s[k] = { datei, original: path, sha256: sha, bestaetigt: jetzt() }; });
}
export async function andereRundenDatei(w, k, path) { await spielFreigabenWeg(w); await schreibeSpiel(w, (s) => { s[k] = null; s.vorschlag = { ...s.vorschlag, [k]: path }; }); }
export async function setzeTasche(w, t) { const v = String(t ?? "").trim() || null; if (!v) await spielFreigabenWeg(w); await schreibeSpiel(w, (s) => { s.tasche = v; }); }

// ---------- Freigeben ----------
/** Was einer Frage zur Freigabe fehlt. */
export function offen(f) {
  const m = maengel(f);
  for (const r of rollen(f)) if (!f.medien[r]) m.push(`${ROLLEN[r]} noch nicht bestätigt`);
  return m;
}
export async function gibFrageFrei(w, nr) {
  const m = offen(w.fragen.get(nr).f); if (m.length) throw new Error(m.join(", "));
  await schreibeFrage(w, nr, (f) => { f.pruefung.freigabe = { am: jetzt(), von: "Martin" }; });
}
/** Was dem Block zur Freigabe fehlt. */
export function offenBlock(w) {
  const o = [], n = w.block.fragen.filter((nr) => !frei(w.fragen.get(nr).f)).length;
  if (n) o.push(n === 1 ? "eine Frage ist noch nicht freigegeben" : `${n} Fragen sind noch nicht freigegeben`);
  for (const k of ["titelbild", "erklaerfilm"]) if (!w.spielInfo[k]) o.push(`${RUNDE[k]} noch nicht bestätigt`);
  if (!w.spielInfo.tasche) o.push("Tasche fehlt");
  return o;
}
export const frei = (f) => !!f.pruefung.freigabe && !offen(f).length;

export async function gibBlockFrei(w) {
  const weg = await pruefeDateien(w); if (weg.length) throw new Error(weg.join(", "));
  const o = offenBlock(w); if (o.length) throw new Error(o.join(", "));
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
}

/** Liste aller Fragen neu aus den Fragendateien bauen. */
export async function schreibeVerzeichnis() {
  const bl = (await alleBloecke()).liste;
  const fragen = (await alleFragen()).map(({ spiel, f }) => ({ nummer: f.nummer, spiel, art: f.art, text: f.text, film: f.film, freigabe: f.pruefung.freigabe?.am || null, bloecke: bl.filter((x) => x.block.fragen.includes(f.nummer)).map((x) => x.pfad) }))
    .sort((a, b) => a.nummer.localeCompare(b.nummer, "de", { numeric: true }));
  const alt = await gameRead(VERZEICHNIS);
  await gameWrite(VERZEICHNIS, { format: FORMAT, hinweis: "Wird von der App erzeugt. Bitte nicht von Hand ändern.", fragen }, alt?.sha || "");
}
