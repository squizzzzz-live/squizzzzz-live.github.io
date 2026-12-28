// Spiel-Notes (SQ-0xx) aus dem Fragenmanager pflegen (Martin, 14.12.2026). Nur Textarbeit, kein DOM, kein Mac:
// so lässt es sich in Node testen. Geschrieben wird in fragen-werk.js über die Mac-App (noteWrite, noteRename).
//
// Geprüft: Ist ein Deck im Fragenmanager freigegeben, steht in der Note in der Deck-Zeile, Spalte „Geprüft“, „✅ Datum“.
// Sind alle Decks der Note geprüft, gilt das ganze SQUIZZZzZ als geprüft: geprueft: true, Steckbrief „ja“,
// offener Punkt abgehakt und ✅ im Verzeichnis SQ-000. Verliert ein Deck die Freigabe, wird alles wieder zurückgenommen.
// Neuer Aufbau (APP-010): „Auf einen Blick“ statt Steckbrief, Dateien der Decks im Kasten „Technik“.

import { cells, technik } from "./games.js?v=202612281904";

export const VERZEICHNIS_NOTE = "SQ-000-SQUIZZZzZ-Verzeichnis.md";
const nfc = (s) => String(s ?? "").normalize("NFC");
const ohne = (s) => nfc(s).replace(/\*\*|\*|`/g, "").trim();
const zeile = (c) => `| ${c.join(" | ")} |`;
export const datum = (iso) => { const d = new Date(iso); return isNaN(d) ? "" : `${String(d.getDate()).padStart(2, "0")}.${String(d.getMonth() + 1).padStart(2, "0")}.${d.getFullYear()}`; };

/** Kopfdaten-Zeile „key: …“ ersetzen (nur im Frontmatter). Wert: true/false oder Text. */
export function setzeFeld(text, key, wert) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text); if (!m) return text;
  const v = typeof wert === "boolean" ? String(wert) : JSON.stringify(String(wert));
  const re = new RegExp(`^${key}:.*$`, "m");
  const kopf = re.test(m[1]) ? m[1].replace(re, `${key}: ${v}`) : `${m[1]}\n${key}: ${v}`;
  return text.slice(0, m.index) + `---\n${kopf}\n---` + text.slice(m.index + m[0].length);
}

/** Bereich „## Titel“ (Start und Ende im Text), sonst null. */
function bereich(text, titel) {
  const m = new RegExp(`^## ${titel}\\s*$`, "m").exec(text); if (!m) return null;
  const rest = text.slice(m.index + m[0].length), n = /^## /m.exec(rest);
  return { a: m.index + m[0].length, b: m.index + m[0].length + (n ? n.index : rest.length) };
}
const ersetzeBereich = (text, r, neu) => text.slice(0, r.a) + neu + text.slice(r.b);

/** Zeile „| **Geprüft** | nein |“ in „Auf einen Blick“ (neuer Aufbau) oder im Steckbrief (alter) setzen. */
export function setzeSteckbrief(text, label, wert) {
  const r = bereich(text, "Auf einen Blick") || bereich(text, "Steckbrief"); if (!r) return text;
  const re = new RegExp(`^\\|[ \\t]*\\*\\*${label}\\*\\*[ \\t]*\\|.*\\|[ \\t]*$`, "m");
  const teil = text.slice(r.a, r.b);
  return re.test(teil) ? ersetzeBereich(text, r, teil.replace(re, `| **${label}** | ${wert} |`)) : text;
}

/**
 * Text einer Spiel-Note für eine Spielart (Martin, 27.12.2026): Haben Decks verschiedene Spielarten, stehen sie unter
 * „**Buzzin:** …“ (bis zur Leerzeile) oder „**Keypad-Decks**“ (bis zur nächsten Spielart). Alles andere gilt für alle.
 */
export function nurSpielart(text, name) {
  let teil = null, absatz = false; const out = [];
  for (const l of String(text || "").split("\n")) {
    const m = /^\*\*(Buzzin|Keypad|Nearest Wins)(?:-Decks?)?:?\*\*:?\s*(.*)$/.exec(l.trim());
    if (m) { teil = m[1]; absatz = !!m[2]; } else if (absatz && !l.trim()) { teil = null; absatz = false; }
    if (!teil || teil === name) out.push(l);
  }
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

// ---------- Dürrenmatt (Running Gag, Martin 14.12.2026) ----------
const DUERRENMATT = /d(ü|ue|u)rrenmatt/i;
/** Geht es in dieser Frage um Friedrich Dürrenmatt? Sucht in Frage, Lösung, Antworten, Zusatz und Mediennamen. */
export function istDuerrenmatt(f) {
  if (!f) return false;
  const medien = Object.values(f.medien || {}).flatMap((m) => (m ? [m.datei, m.original] : []));
  const s = [f.text, f.loesung, f.zusatz, JSON.stringify(f.antworten ?? ""), ...medien].filter(Boolean).join(" ").normalize("NFC");
  return DUERRENMATT.test(s);
}
/** Zelle der Spalte „Dürrenmatt“: „ja (Frage 3)“ oder „nein“. */
export const AUSSORTIERT = "aussortiert";
export function duerrenmattZelle(treffer) { return treffer.length ? `ja (Frage ${treffer.join(", ")})` : "nein"; }

/**
 * Deck-Tabelle: Spalte „Geprüft“ führen. decks: [{ datei, deck, frei, am, fragen }] aus dem Fragenmanager.
 * Zuordnung über den Dateinamen (Spalte „Datei“), sonst über den Decknamen. Decks, die nur in der App gebaut
 * wurden, bekommen eine neue Zeile. weg: Dateinamen aussortierter Decks, ihre Zeile zählt nicht mit. Liefert { text, alle } (alle = jede Zeile geprüft und mindestens eine).
 */
export function setzeDecks(text, decks, weg = []) {
  let r = bereich(text, "Decks");
  if (!r) {   // Note ohne Deck-Tabelle: Abschnitt vor „## Medien“ (oder am Ende) anlegen
    if (!decks.length) return { text, alle: false };
    const m = /^## (Ablauf am Abend|Medien)\s*$/m.exec(text), at = m ? m.index : text.length;
    text = text.slice(0, at) + "## Decks\n\n" + DECK_KOPF + "\n\n" + text.slice(at);
    r = bereich(text, "Decks");
  }
  const teil = text.slice(r.a, r.b), z = teil.split("\n");
  const ti = z.findIndex((l) => l.trim().startsWith("|")); if (ti < 0 || !z[ti + 1]?.trim().startsWith("|")) return { text, alle: false };
  let ende = ti + 2; while (ende < z.length && z[ende].trim().startsWith("|")) ende++;
  const kopf = cells(z[ti]), trenn = cells(z[ti + 1]);
  let g = kopf.findIndex((h) => ohne(h) === "Geprüft");
  if (g < 0) { kopf.push("Geprüft"); trenn.push(":--:"); g = kopf.length - 1; }
  // Spalte „Dürrenmatt“ (Running Gag, Martin 14.12.2026) direkt hinter „Geprüft“
  let dz = kopf.findIndex((h) => ohne(h) === "Dürrenmatt");
  const neuSpalte = dz < 0 && decks.some((d) => d.treffer);
  if (neuSpalte) { dz = g + 1; kopf.splice(dz, 0, "Dürrenmatt"); trenn.splice(dz, 0, ":--:"); }
  const sp = (n) => kopf.findIndex((h) => ohne(h) === n);
  const iDatei = sp("Datei"), iDeck = sp("Deck"), iNr = sp("Nr."), iFragen = sp("Fragen"), iClips = sp("Clips"), iAufl = sp("Auflösung");
  // neuer Aufbau: Dateinamen der Decks im Technik-Kasten („1 `a.sqb` · 2 `b.sqb`“)
  const nrVon = {}; for (const x of String(technik(text)["Dateien der Decks"] || "").matchAll(/(\d+)\s*`([^`]+)`/g)) nrVon[nfc(x[2])] = x[1];
  const reihen = z.slice(ti + 2, ende).map((l) => { const c = cells(l); if (neuSpalte && c.length >= dz) c.splice(dz, 0, ""); while (c.length < kopf.length) c.push(""); return c; });
  const zelle = (d) => (d.frei ? `✅ ${datum(d.am)}`.trim() : "");
  const belegt = new Set();
  for (const d of decks) {
    let c = d.datei && iDatei >= 0 ? reihen.find((x) => ohne(x[iDatei]) === nfc(d.datei)) : null;
    if (!c && d.datei && iNr >= 0 && nrVon[nfc(d.datei)]) c = reihen.find((x) => ohne(x[iNr]) === nrVon[nfc(d.datei)]);
    if (!c && iDeck >= 0) c = reihen.find((x) => ohne(x[iDeck]) === nfc(d.altName || d.deck));
    if (c && d.altName && iDeck >= 0) c[iDeck] = d.deck;   // gerade umbenannt
    if (!c) {   // nur in der App gebautes Deck
      c = kopf.map(() => "–"); c[g] = "";
      if (iNr >= 0) c[iNr] = String(reihen.length + 1);
      if (iDeck >= 0) c[iDeck] = d.deck;
      if (iDatei >= 0) c[iDatei] = "App";
      if (iFragen >= 0) c[iFragen] = String(d.fragen ?? "–");
      if (sp("Mechanik") >= 0 && d.mechanik) c[sp("Mechanik")] = d.mechanik;
      const p = kopf.findIndex((h) => ohne(h) === "Prüfen"); if (p >= 0) c[p] = "";
      reihen.push(c);
    }
    c[g] = zelle(d); belegt.add(c);
    if (dz >= 0 && d.treffer) c[dz] = duerrenmattZelle(d.treffer);
    // Zahlen aus der App (neuer Aufbau): Fragen, Clips, Auflösungsbilder
    if (iFragen >= 0 && d.fragen != null && iDatei < 0) c[iFragen] = String(d.fragen);
    if (iClips >= 0 && d.clips != null) c[iClips] = String(d.clips);
    if (iAufl >= 0 && d.aufl != null) c[iAufl] = d.aufl ? String(d.aufl) : "–";
    // geprüft: Prüfhinweise aus der Speedquizzing-Zeit sind erledigt
    const p = kopf.findIndex((h) => ohne(h) === "Prüfen"); if (p >= 0 && d.frei) c[p] = "";
  }
  const wegNr = new Set(weg.map((f) => nrVon[nfc(f)]).filter(Boolean)), wegDatei = new Set(weg.map(nfc));
  for (const c of reihen) {
    if (belegt.has(c)) continue;
    if ((iDatei >= 0 && wegDatei.has(ohne(c[iDatei]))) || (iNr >= 0 && wegNr.has(ohne(c[iNr])))) c[g] = AUSSORTIERT; else if (c[g] === AUSSORTIERT) c[g] = "";
  }
  const zaehlt = reihen.filter((c) => c[g] !== AUSSORTIERT);
  const alle = zaehlt.length > 0 && zaehlt.every((c) => c[g].startsWith("✅")), k = zaehlt.filter((c) => c[g].startsWith("✅")).length;
  const neu = [...z.slice(0, ti), zeile(kopf), zeile(trenn), ...reihen.map(zeile), ...z.slice(ende)].join("\n");
  const t = ersetzeBereich(text, r, neu);
  return { text: bereich(t, "Auf einen Blick") ? setzeSteckbrief(t, "Decks", deckZahl(zaehlt.length, k)) : t, alle };
}

/** Ganzes SQUIZZZzZ geprüft oder nicht: Frontmatter, „Auf einen Blick“ (oder Steckbrief) und offener Punkt. */
export function setzeGeprueft(text, ja) {
  let t = setzeFeld(text, "geprueft", ja);
  const neu = !!bereich(t, "Auf einen Blick");
  t = setzeSteckbrief(t, "Geprüft", ja ? (neu ? "✅ ja" : "ja") : "nein");
  t = t.replace(/^- \[[ x]\] ((Steckbrief, Decks und Medien prüfen|Alle Decks im Fragenmanager prüfen).*)$/m, `- [${ja ? "x" : " "}] $1`);
  return t;
}
/** Zeile „Decks“ in „Auf einen Blick“: „5, alle geprüft“. */
export function deckZahl(n, k) { return !n ? "noch keine" : `${n}, ${k === n ? (n === 1 ? "geprüft" : "alle geprüft") : k ? `${k} geprüft` : n === 1 ? "noch nicht geprüft" : "noch keins geprüft"}`; }
export const DECK_KOPF = "| Nr. | Deck | Fragen | Clips | Auflösung | Geprüft | Dürrenmatt |\n|:--:|---|:--:|:--:|:--:|:--:|:--:|";

/** Verzeichnis SQ-000: letzte Spalte (Geprüft) der Zeile „| SQ-0xx |“. */
export function verzeichnisGeprueft(text, id, ja) {
  return text.replace(new RegExp(`^(\\|[ \\t]*${id}[ \\t]*\\|.*\\|)[^|\\n]*\\|[ \\t]*$`, "m"), `$1 ${ja ? "✅" : "⬜"} |`);
}
/** Verzeichnis SQ-000: neue Zeile hinter der letzten SQ-Zeile. */
export function verzeichnisNeu(text, id, notiz, name) {
  if (new RegExp(`^\\|\\s*${id}\\s*\\|`, "m").test(text)) return text;
  const z = text.split("\n"); let last = -1; z.forEach((l, i) => { if (/^\|\s*SQ-\d{3}\s*\|/.test(l)) last = i; });
  if (last < 0) return text;
  z.splice(last + 1, 0, `| ${id} | [[${notiz.replace(/\.md$/, "")}\\|${name}]] | – | keine | 1 | – | – | 🟡 | ⬜ |`);
  return z.join("\n");
}

/** Nächste freie Nummer SQ-0xx aus den Dateinamen der Notes. */
export function naechsteId(namen) {
  const n = Math.max(0, ...namen.map((x) => +((/^SQ-(\d{3})-/.exec(x) || [])[1] || 0)));
  return `SQ-${String(n + 1).padStart(3, "0")}`;
}
/** Dateiname der Note: „SQ-046-Name.md“; Zeichen, die in Dateinamen stören, fallen weg. */
export const notizName = (id, name) => `${id}-${nfc(name).replace(/[\/\\:*?"<>|#^[\]]/g, "").replace(/\s+/g, " ").trim()}.md`;

/** Neue Spiel-Note im Aufbau von APP-010 (Martin, 14.12.2026). */
export function neueNote(id, name, { idee = "", heute = new Date().toISOString().slice(0, 10) } = {}) {
  return `---
typ: Spiel
notentyp: Objekt-Note
id: ${id}
name: ${JSON.stringify(name)}
geprueft: false
stand: ${heute}
---

# ${id} ${name}

> ${idee.trim() || "Kurzbeschreibung noch eintragen."}

## So wird gespielt

*Noch beschreiben: was auf der Leinwand und auf den Handys passiert, wer antwortet und wie gewertet wird.*

## Auf einen Blick

| | |
|---|---|
| **Mechanik** | – |
| **Medien** | keine |
| **Dauer** | – |
| **Decks** | noch keine |
| **Tasche** | – |
| **Geprüft** | nein |

## Decks

${DECK_KOPF}

## Ablauf am Abend

*Noch beschreiben.*

## Für die Bühne

- *noch eintragen*

## Offene Punkte

- [ ] Titelbild und Erklärfilm im Fragenmanager zuordnen
- [ ] Tasche zuordnen (Nummer aus der Taschensammlung)
- [ ] Alle Decks im Fragenmanager prüfen

> [!info]- Technik (aufklappen)
> - **Ordner in der App:** \`00 SQUIZZZzZe/${name}\`
> - **Herkunft:** im Fragenmanager neu angelegt

## Verknüpfungen

- [[SQ-000-SQUIZZZzZ-Verzeichnis]] · [[Live-SQUIZZZzZ]] · [[CH-008 Arthur]] · [[CH-011 Alain]] · [[CH-012 Oskar]]
`;
}

/** Eigene Note beim Umbenennen: name-Feld und Überschrift. */
export function benenneNote(text, id, neuName) {
  let t = setzeFeld(text, "name", neuName);
  return t.replace(new RegExp(`^# ${id} .*$`, "m"), `# ${id} ${neuName}`);
}
/** Verweise in anderen Notes: [[SQ-006-Alt]] / [[SQ-006-Alt|Alt]] / [[SQ-006-Alt\|Alt]] → neue Note, Anzeigename mit. */
export function ersetzeVerweise(text, altNotiz, neuNotiz, altName, neuName) {
  const a = altNotiz.replace(/\.md$/, ""), n = neuNotiz.replace(/\.md$/, ""), esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return text.replace(new RegExp(`\\[\\[${esc(a)}(#[^\\]|\\\\]*)?(\\\\?\\|([^\\]]*))?\\]\\]`, "g"), (_, anker = "", trenn = "", alias) =>
    `[[${n}${anker}${trenn ? trenn.replace(/[^\\|]/g, "") + (nfc(alias) === nfc(altName) ? neuName : alias) : ""}]]`);
}

// ---------- Spielerklärung ändern (Fragenmanager, Seite „SQUIZZZzZ“, Martin 14.12.2026) ----------
/** Kurzbeschreibung: die erste Zitatzeile unter der Überschrift (kein Kasten). Zeilenumbrüche werden zu Leerzeichen. */
export function setzeKurz(text, kurz) {
  const k = String(kurz ?? "").replace(/\s+/g, " ").trim(), re = /^>\s*(?!\[!)(.+)$/m;
  if (re.test(text)) return text.replace(re, () => `> ${k}`);
  return k ? text.replace(/^(# .+\n)/m, (h) => `${h}\n> ${k}\n`) : text;
}
/** Inhalt eines Abschnitts „## Titel“ ersetzen. Fehlt er, kommt er vor „## Verknüpfungen“ bzw. ans Ende. */
export function setzeAbschnitt(text, titel, inhalt) {
  const body = String(inhalt ?? "").replace(/\r/g, "").trim(), neu = `## ${titel}\n\n${body}\n\n`;
  const re = new RegExp(`^## ${titel}[ \\t]*\\n[\\s\\S]*?(?=^## |^> \\[!|(?![\\s\\S]))`, "m");
  if (re.test(text)) return text.replace(re, () => neu);
  const v = /^## Verknüpfungen/m.exec(text);
  return v ? text.slice(0, v.index) + neu + text.slice(v.index) : text.replace(/\s*$/, "\n\n") + neu;
}
