// Spiel-Notes (SQ-0xx) aus dem Fragenmanager pflegen (Martin, 14.12.2026). Nur Textarbeit, kein DOM, kein Mac:
// so lässt es sich in Node testen. Geschrieben wird in fragen-werk.js über die Mac-App (noteWrite, noteRename).
//
// Geprüft: Ist ein Deck im Fragenmanager freigegeben, steht in der Note in der Deck-Zeile, Spalte „Geprüft“, „✅ Datum“.
// Sind alle Decks der Note geprüft, gilt das ganze SQUIZZZzZ als geprüft: geprueft: true, Steckbrief „ja“,
// offener Punkt abgehakt und ✅ im Verzeichnis SQ-000. Verliert ein Deck die Freigabe, wird alles wieder zurückgenommen.
// Martins Bemerkungen in der Spalte „Prüfen“ bleiben unberührt.

import { cells } from "./games.js?v=202612141032";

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

/** Steckbrief-Zeile „| **Geprüft** | nein |“ setzen. */
export function setzeSteckbrief(text, label, wert) {
  const r = bereich(text, "Steckbrief"); if (!r) return text;
  const re = new RegExp(`^\\|[ \\t]*\\*\\*${label}\\*\\*[ \\t]*\\|.*\\|[ \\t]*$`, "m");
  const teil = text.slice(r.a, r.b);
  return re.test(teil) ? ersetzeBereich(text, r, teil.replace(re, `| **${label}** | ${wert} |`)) : text;
}

/** Wie setzeSteckbrief, legt die Zeile aber an, wenn sie fehlt: hinter „nach“, sonst am Ende der Tabelle. */
export function setzeSteckbriefZeile(text, label, wert, nach = "Geprüft") {
  const t = setzeSteckbrief(text, label, wert); if (t !== text) return t;
  const r = bereich(text, "Steckbrief"); if (!r) return text;
  const zeilen = text.slice(r.a, r.b).split("\n");
  if (zeilen.some((z) => z.includes(`**${label}**`))) return text;
  let i = zeilen.findIndex((z) => z.startsWith("|")); if (i < 0) return text;
  let j = i; while (j < zeilen.length && zeilen[j].startsWith("|")) j++;
  const k = zeilen.slice(i, j).findIndex((z) => z.includes(`**${nach}**`));
  zeilen.splice(k < 0 ? j : i + k + 1, 0, `| **${label}** | ${wert} |`);
  return ersetzeBereich(text, r, zeilen.join("\n"));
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
/** Steckbrief-Wert aus [{ deck, treffer: [Fragestelle 1…] }]: „ja: Deck (Frage 3), …“ oder „nein“. */
export function duerrenmattWert(decks) {
  if (!decks.length) return "noch keine Fragen";
  const mit = decks.filter((d) => d.treffer.length);
  if (!mit.length) return "nein";
  return "ja: " + mit.map((d) => `${d.deck} (Frage ${d.treffer.join(", ")})`).join(", ");
}

/**
 * Deck-Tabelle: Spalte „Geprüft“ führen. decks: [{ datei, deck, frei, am, fragen }] aus dem Fragenmanager.
 * Zuordnung über den Dateinamen (Spalte „Datei“), sonst über den Decknamen. Decks, die nur in der App gebaut
 * wurden, bekommen eine neue Zeile. Liefert { text, alle } (alle = jede Zeile geprüft und mindestens eine).
 */
export function setzeDecks(text, decks) {
  let r = bereich(text, "Decks");
  if (!r) {   // Note ohne Deck-Tabelle: Abschnitt vor „## Medien“ (oder am Ende) anlegen
    if (!decks.length) return { text, alle: false };
    const m = /^## Medien\s*$/m.exec(text), at = m ? m.index : text.length;
    text = text.slice(0, at) + "## Decks\n\n| Nr. | Deck | Datei | Fragen | Prüfen | Geprüft |\n|:--:|---|---|:--:|---|:--:|\n\n" + text.slice(at);
    r = bereich(text, "Decks");
  }
  const teil = text.slice(r.a, r.b), z = teil.split("\n");
  const ti = z.findIndex((l) => l.trim().startsWith("|")); if (ti < 0 || !z[ti + 1]?.trim().startsWith("|")) return { text, alle: false };
  let ende = ti + 2; while (ende < z.length && z[ende].trim().startsWith("|")) ende++;
  const kopf = cells(z[ti]), trenn = cells(z[ti + 1]);
  let g = kopf.findIndex((h) => ohne(h) === "Geprüft");
  if (g < 0) { kopf.push("Geprüft"); trenn.push(":--:"); g = kopf.length - 1; }
  const iDatei = kopf.findIndex((h) => ohne(h) === "Datei"), iDeck = kopf.findIndex((h) => ohne(h) === "Deck"), iNr = kopf.findIndex((h) => ohne(h) === "Nr."), iFragen = kopf.findIndex((h) => ohne(h) === "Fragen");
  const reihen = z.slice(ti + 2, ende).map((l) => { const c = cells(l); while (c.length < kopf.length) c.push(""); return c; });
  const zelle = (d) => (d.frei ? `✅ ${datum(d.am)}`.trim() : "");
  for (const d of decks) {
    let c = d.datei && iDatei >= 0 ? reihen.find((x) => ohne(x[iDatei]) === nfc(d.datei)) : null;
    if (!c && iDeck >= 0) c = reihen.find((x) => ohne(x[iDeck]) === nfc(d.deck));
    if (!c) {   // nur in der App gebautes Deck
      c = kopf.map(() => "–"); c[g] = "";
      if (iNr >= 0) c[iNr] = String(reihen.length + 1);
      if (iDeck >= 0) c[iDeck] = d.deck;
      if (iDatei >= 0) c[iDatei] = "App";
      if (iFragen >= 0) c[iFragen] = String(d.fragen ?? "–");
      const p = kopf.findIndex((h) => ohne(h) === "Prüfen"); if (p >= 0) c[p] = "";
      reihen.push(c);
    }
    c[g] = zelle(d);
  }
  const alle = reihen.length > 0 && reihen.every((c) => c[g].startsWith("✅"));
  const neu = [...z.slice(0, ti), zeile(kopf), zeile(trenn), ...reihen.map(zeile), ...z.slice(ende)].join("\n");
  return { text: ersetzeBereich(text, r, neu), alle };
}

/** Ganzes SQUIZZZzZ geprüft oder nicht: Frontmatter, Steckbrief und offener Punkt. */
export function setzeGeprueft(text, ja) {
  let t = setzeFeld(text, "geprueft", ja);
  t = setzeSteckbrief(t, "Geprüft", ja ? "ja" : "nein");
  t = t.replace(/^- \[[ x]\] (Steckbrief, Decks und Medien prüfen.*)$/m, `- [${ja ? "x" : " "}] $1`);
  return t;
}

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

/** Neue Spiel-Note im Aufbau der bestehenden (Vorlage SQ-006). */
export function neueNote(id, name, { idee = "", heute = new Date().toISOString().slice(0, 10) } = {}) {
  return `---
typ: Spiel
notentyp: Objekt-Note
id: ${id}
name: ${JSON.stringify(name)}
mechanik: []
medien: keine
dauer: ""
ordner: ""
erklaerfilm: ""
tasche: ""
app: "in Arbeit"
format: App
geprueft: false
titelbild: ""
stand: ${heute}
---

# ${id} ${name}

> ${idee.trim() || "Kurzbeschreibung noch eintragen."}

*Angelegt vom Fragenmanager. Die Fragen stehen in der App (00 SQUIZZZzZe/${name}).*

## Steckbrief

| | |
|---|---|
| **Mechanik** | – |
| **Medien** | keine |
| **Leinwand** | Grundbild |
| **Handys** | – |
| **Tasche** | – |
| **Dauer** | – |
| **App** | 🟡 in Arbeit |
| **Format** | App |
| **Geprüft** | nein |
| **Dürrenmatt** | noch keine Fragen |

## Decks

| Nr. | Deck | Datei | Fragen | Prüfen | Geprüft |
|:--:|---|---|:--:|---|:--:|

## Medien

| QLab | Was | Datei |
|---|---|---|
| – | Titelbild | fehlt noch |
| \`n.0\` | Erklärfilm | fehlt noch |

## Tasche

Noch keine Tasche zugeordnet.

*Master ist die Taschensammlung von [[CH-011 Alain|Alain]].*

## Material

**Auf die Bühne**
- *noch eintragen*

**Fehlt noch**
- [ ] Titelbild (Handys und Pult)

## Offene Punkte

- [ ] Tasche zuordnen (Nummer aus der Taschensammlung)
- [ ] Steckbrief, Decks und Medien prüfen, dann \`geprueft: true\`

## Verknüpfungen

- [[SQ-000-SQUIZZZzZ-Verzeichnis]]
- [[Live-SQUIZZZzZ]]
- [[CH-008 Arthur]]
- [[CH-012 Oskar]]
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
