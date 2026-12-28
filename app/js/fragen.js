// Fragenmanager, Schritt F2: alte Rundendateien in das neue Frageformat übersetzen, prüfen, Doppelte finden.
// Hier wird nichts geschrieben und nichts verändert. Format: APP-007 im Vault, Abschnitt 6.
import { parseSpeedquizzing } from "./sqq.js?v=202612281149";

export const FORMAT = 1;
export const ARTEN = { multi: "multiplechoice", letters: "buchstabe", numbers: "zahl", sequence: "reihenfolge", buzz: "buzzin", nearest: "nearest" };
export const ART_NAME = { multiplechoice: "Multiple Choice", buchstabe: "Anfangsbuchstabe", zahl: "Zahl", reihenfolge: "Sequence", buzzin: "Buzzin", nearest: "Nearest Wins" };
export const RUNDENDATEI = /\.(sqq|sqb|sqn)$/i;

/** Prüfsumme (SHA-256) eines Textes oder von Bytes. */
export async function sha256(x) {
  const bytes = typeof x === "string" ? new TextEncoder().encode(x) : x;
  return [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Eine alte Rundendatei einlesen.
 * @param {string} path z. B. „00 Fragensammlung/Dalli-SQUIZZZzZ/00 Decks/…/x.sqb“
 * @returns {{ path, spiel, titel, repariert, punkte, fragen: Array }}  je Frage ein Entwurf ohne Nummer
 */
export async function leseRunde(xml, path) {
  const teile = path.split("/"), name = teile.at(-1);
  const spiel = teile[0] === "00 Fragensammlung" && teile.length > 2 ? teile[1] : teile.at(-2) || "";
  const r = parseSpeedquizzing(xml, name, new DOMParser(), true);
  const fragen = [];
  for (const [i, q] of r.questions.entries()) {
    const art = ARTEN[q.type] || "unbekannt";
    const bild = q.picture ? await bildDaten(q.picture) : null;
    const f = {
      format: FORMAT, nummer: null, art, text: q.text,
      antworten: art === "multiplechoice" || art === "reihenfolge" ? q.options : [],
      loesung: "", richtig: null, zusatz: "", einheit: "",
      medien: {}, film: null,
      moderation: { vorlesen: "", stichworte: "", aussprache: "", wissen: "" },
      pruefung: { arthur: null, freigabe: null, wiederPruefen: null },
      herkunft: { datei: path, frage: i + 1, id: q.sourceId, bild: bild && { sha256: bild.sha256, art: bild.art, bytes: bild.bytes } },
      verknuepft: null, schlagwoerter: [],
    };
    const { short, long } = q.raw;
    if (art === "multiplechoice") {
      const idx = /^[a-z]$/i.test(short) ? short.toUpperCase().charCodeAt(0) - 65 : -1;
      f.richtig = idx >= 0 && idx < q.options.length ? idx : null;
      f.loesung = f.richtig === null ? "" : q.options[f.richtig];
      f.zusatz = long;
    } else if (art === "buchstabe") { f.richtig = einBuchstabe(short); f.loesung = long || short; }
    else if (art === "zahl" || art === "nearest") { f.richtig = q.key; f.loesung = short; f.zusatz = long; }
    else if (art === "reihenfolge") { f.loesung = q.options.join(" → "); f.zusatz = long; }
    else { f.loesung = long || short; }
    fragen.push({ frage: f, maengel: maengel(f), schluessel: schluessel(f), bild: bild?.url || null });
  }
  return { path, spiel, titel: r.title, repariert: r.repaired, punkte: r.points, fragen };
}

async function bildDaten(url) {
  const [kopf, b64] = url.split(",");
  let bytes;
  try { bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)); } catch { return { sha256: "unlesbar", art: "", bytes: 0, url: null }; }
  return { sha256: await sha256(bytes), art: kopf.match(/image\/\w+/)?.[0] || "", bytes: bytes.length, url };
}

/** Genau ein Buchstabe → A bis Z, sonst null. Auf den Handys gibt es nur A bis Z: Ä wird A, Ö wird O, Ü wird U, É wird E (Martin, 27.12.2026). */
export function einBuchstabe(x) {
  const t = String(x ?? "").trim().normalize("NFC"); if (!/^\p{L}$/u.test(t)) return null;
  const g = t.replace("ß", "S").normalize("NFD")[0].toUpperCase(); return /^[A-Z]$/.test(g) ? g : null;
}
/** Vorschlag für den Anfangsbuchstaben einer Lösung. Der Artikel zählt nicht („Der Pate“ → P). Beginnt sie mit einer Zahl, entscheidet Martin: null. */
export function anfangsbuchstabe(loesung) {
  const t = String(loesung ?? "").normalize("NFC").replace(/^[^\p{L}\p{N}]+/u, ""), ohne = t.replace(/^(der|die|das|den|dem|ein|eine|the|a|an)\s+(?=[^\p{L}\p{N}]*[\p{L}\p{N}])/iu, "").replace(/^[^\p{L}\p{N}]+/u, "");
  return einBuchstabe([...ohne][0]);
}

/** Was an einer Frage fehlt oder nicht stimmen kann. Leere Liste = formal in Ordnung. */
export function maengel(f) {
  const m = [];
  if (f.art === "unbekannt") m.push("Frageart unbekannt");
  // Stellt der Clip, der Ton oder das Bild die Frage, darf der Text fehlen.
  const stellt = f.film || (f.braucht || []).some((r) => r === "clip" || r === "ton" || r === "bild");
  if (!f.text.trim() && !f.herkunft.bild && !stellt) m.push("Fragetext fehlt");
  if (f.herkunft.bild?.sha256 === "unlesbar") m.push("Bild nicht lesbar");
  if (f.art === "multiplechoice" || f.art === "reihenfolge") {
    if (f.antworten.length < 2) m.push("Antworten fehlen");
    if (f.antworten.some((a) => !a.trim())) m.push("Antwort ist leer");
    if (new Set(f.antworten.map(norm)).size < f.antworten.length) m.push("Antwort doppelt");
  }
  if (f.art === "multiplechoice" && f.richtig === null) m.push("richtige Antwort fehlt");
  if (f.art === "buchstabe" && f.richtig === null) m.push("Buchstabe fehlt");
  else if (f.art === "buchstabe" && !/^[A-Z]$/.test(f.richtig)) m.push("Buchstabe muss A bis Z sein");
  if ((f.art === "zahl" || f.art === "nearest") && f.richtig === null) m.push("Zahl fehlt");
  if (!f.loesung.trim()) m.push("Lösung fehlt");
  return m;
}

/** Vergleichsform: Groß/klein, Satzzeichen am Rand und Leerzeichen zählen nicht, Umlaute und Ziffern schon. */
export const norm = (s) => String(s).normalize("NFC").toLocaleLowerCase("de").replace(/[„“”"‚‘’'`´]/g, "").replace(/[–—]/g, "-").replace(/\s+/g, " ").trim().replace(/[\s?!.:…]+$/u, "");

export function schluessel(f) {
  const inhalt = [norm(f.text), norm(f.loesung)].join("\u0001");
  // Reihenfolge der Antworten: bei Multiple Choice egal, bei Sequence ist sie die Lösung.
  const antworten = f.antworten.map(norm); if (f.art === "multiplechoice") antworten.sort();
  return { inhalt, genau: [f.art, inhalt, antworten.join("\u0002")].join("\u0003"), bild: f.herkunft.bild?.sha256 || "" };
}

/**
 * Doppelte finden. Es wird nichts zusammengelegt, die App schlägt nur vor.
 *   gleich  – Frageart, Text, Antworten, Lösung und Bild stimmen überein
 *   bild    – alles gleich, aber ein anderes Bild (oder nur eine hat eines)
 *   aehnlich – Text und Lösung gleich, aber andere Frageart oder andere Antworten
 * Fragen ohne Text werden nur verglichen, wenn beide dasselbe Bild haben.
 */
export function findeDoppelte(eintraege) {
  const gruppen = [], nach = (key, list) => { const m = new Map(); for (const e of list) { const k = key(e); if (k !== null) (m.get(k) || m.set(k, []).get(k)).push(e); } return [...m.values()].filter((g) => g.length > 1); };
  const ohneText = (e) => !norm(e.frage.text);
  for (const g of nach((e) => ohneText(e) && !e.schluessel.bild ? null : e.schluessel.genau + "\u0004" + e.schluessel.bild, eintraege)) gruppen.push({ stufe: "gleich", eintraege: g });
  for (const g of nach((e) => ohneText(e) ? null : e.schluessel.genau, eintraege)) if (new Set(g.map((e) => e.schluessel.bild)).size > 1) gruppen.push({ stufe: "bild", eintraege: g });
  for (const g of nach((e) => ohneText(e) ? null : e.schluessel.inhalt, eintraege)) if (new Set(g.map((e) => e.schluessel.genau)).size > 1) gruppen.push({ stufe: "aehnlich", eintraege: g });
  return gruppen;
}
