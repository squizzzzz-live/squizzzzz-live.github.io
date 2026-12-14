// Spiel-Steckbriefe (Vault-Notes SQ-0xx-….md) auslesen.
// Die Mac-App liefert die Notes als Text (Befehl „sqNotes“), hier wird daraus ein Spiel-Objekt.
// Kein DOM, damit es auch in Node testbar ist.

/** Kopfdaten (YAML-Frontmatter) – nur das, was die Steckbriefe benutzen: key: wert, Listen als [..] oder „- …“. */
export function frontmatter(text) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text);
  const out = {};
  if (!m) return out;
  let key = null;
  for (const line of m[1].split(/\r?\n/)) {
    const kv = /^([A-Za-z_][\w-]*):\s*(.*)$/.exec(line);
    if (kv) {
      key = kv[1];
      out[key] = value(kv[2]);
    } else if (key && /^\s*-\s+/.test(line)) {
      const v = value(line.replace(/^\s*-\s+/, ""));
      out[key] = Array.isArray(out[key]) ? [...out[key], v] : (out[key] === "" || out[key] == null ? [v] : [out[key], v]);
    }
  }
  return out;
}

function value(raw) {
  const s = raw.trim();
  if (s === "") return "";
  if (s === "true") return true;
  if (s === "false") return false;
  if (s.startsWith("[") && s.endsWith("]")) {
    const inner = s.slice(1, -1).trim();
    return inner ? inner.split(",").map((x) => unquote(x.trim())) : [];
  }
  return unquote(s);
}
const unquote = (s) => (/^(["']).*\1$/.test(s) ? s.slice(1, -1) : s);

/** Abschnitt „## Titel“ bis zum nächsten „## “. */
export function section(text, title) {
  const re = new RegExp(`^## ${title}\\s*$([\\s\\S]*?)(?=^## |(?![\\s\\S]))`, "m");
  const m = re.exec(text);
  return m ? m[1] : "";
}

/** Zellen einer Markdown-Tabellenzeile; „\|“ (z. B. in [[Link\|Name]]) trennt nicht. */
export function cells(line) {
  const s = line.trim().replace(/^\|/, "").replace(/\|$/, "");
  return s.split(/(?<!\\)\|/).map((c) => c.trim());
}

/** Erste Markdown-Tabelle in einem Text → Zeilen als Objekte mit den Spaltennamen. */
export function table(text) {
  const lines = text.split(/\r?\n/).filter((l) => l.trim().startsWith("|"));
  if (lines.length < 2) return [];
  const head = cells(lines[0]);
  return lines.slice(2).map((l) => {
    const c = cells(l), row = {};
    head.forEach((h, i) => { row[h || `#${i}`] = c[i] ?? ""; });
    return row;
  });
}

const plain = (s) => String(s ?? "").replace(/\*\*|\*|`/g, "").trim();
const num = (s) => { const n = parseInt(String(s).replace(/\D/g, ""), 10); return Number.isFinite(n) ? n : null; };
const asList = (v) => (Array.isArray(v) ? v : v ? [v] : []).map(String).filter(Boolean);

/** Kasten „> [!info]- Technik“ (neuer Aufbau, Martin 14.12.2026): Zeilen „> - **Label:** Wert“ → { Label: Wert }. */
export function technik(text) {
  const out = {}, m = /^>\s*\[!info\][-+]?\s*Technik.*$/m.exec(text); if (!m) return out;
  for (const l of text.slice(m.index + m[0].length).split(/\r?\n/).slice(1)) {
    if (!l.startsWith(">")) break;
    const kv = /^>\s*-\s*\*\*(.+?):?\*\*:?\s*(.*)$/.exec(l); if (kv) out[kv[1].replace(/:$/, "").trim()] = kv[2].trim();
  }
  return out;
}
const pfadIn = (s) => (/`([^`]+)`/.exec(String(s || "")) || [])[1] || "";
const MECH = ["Buzzin", "Keypad", "Nearest Wins"];
const MEDIEN = ["Film", "Ton", "Bild", "keine"];

/** Eine Note → Spiel. Versteht den neuen Aufbau („Auf einen Blick“, Kasten „Technik“) und den alten (Steckbrief, Kopfdaten). */
export function parseGame(name, text) {
  const fm = frontmatter(text), tech = technik(text);
  const steck = {};
  for (const r of [...table(section(text, "Steckbrief")), ...table(section(text, "Auf einen Blick"))]) {
    const keys = Object.keys(r);
    if (keys.length >= 2) steck[plain(r[keys[0]])] = plain(r[keys[1]]);
  }
  const hat = (k) => Object.prototype.hasOwnProperty.call(fm, k);
  const mechZeile = steck.Mechanik || "";
  const mech = hat("mechanik") ? asList(fm.mechanik) : MECH.map((m) => [m, mechZeile.indexOf(m)]).filter((x) => x[1] >= 0).sort((a, b) => a[1] - b[1]).map((x) => x[0]);
  const arten = (/Keypad\s*\(([^)]*)\)/.exec(mechZeile) || [])[1];
  // Dateien der Decks stehen im neuen Aufbau im Technik-Kasten: „1 `a.sqb` · 2 `b.sqb`“; Decks ohne Eintrag gibt es nur in der App
  const dateiNr = {};
  for (const x of String(tech["Dateien der Decks"] || "").matchAll(/(\d+)\s*`([^`]+)`/g)) dateiNr[x[1]] = x[2];
  const neuAufbau = !!section(text, "Auf einen Blick");
  const decks = table(section(text, "Decks")).map((r) => {
    const nr = plain(r["Nr."]), m = plain(r.Mechanik) || null, keypad = (m || (mech.length === 1 ? mech[0] : "")) === "Keypad";
    return {
      nr,
      deck: plain(r.Deck),
      datei: plain(r.Datei) || dateiNr[nr] || (neuAufbau ? "App" : ""),
      mechanik: m,
      fragearten: plain(r.Fragearten) || (neuAufbau && keypad && arten ? arten : null),
      fragen: num(r.Fragen),
      clips: num(r.Clips),
      pruefen: plain(r["Prüfen"]),
    };
  }).filter((d) => d.datei || d.deck);
  const id = String(fm.id || (/^(SQ-\d{3})/.exec(name) || [])[1] || "");
  const mechanikText = mech.length ? mech.map((m) => (m === "Keypad" && arten ? `Keypad (${arten})` : m)).join(", ") : "keine Rundendatei";
  const medienZeile = steck.Medien || "", medienWort = MEDIEN.find((x) => medienZeile.startsWith(x));
  // Tasche: alter Aufbau eigener Abschnitt, neuer Aufbau „Nr. 19 · Hermès · Kelly Bag 28 · Farbe: Pink“, Preis im Technik-Kasten
  const tZeile = steck.Tasche || "", tNr = /^Nr\.\s*(\d+)/.exec(tZeile)?.[1];
  const taschenInfo = (() => {
    const r = table(section(text, "Tasche"))[0];
    if (r && plain(r.Name)) return { designer: plain(r.Designer), name: plain(r.Name), farbe: plain(r.Farbe ?? r["Farbe/Form"]), preis: plain(r.Preis) };
    const t = tZeile.split(/\s*·\s*/); if (!tNr || t.length < 3) return null;
    return { designer: t[1], name: t[2], farbe: t.slice(3).join(" · ").replace(/^(Farbe|Form):\s*/, ""), preis: plain(tech["Preis der Tasche"]).replace(/\s*\(.*$/, "") };
  })();
  return {
    id,
    typ: String(fm.typ || ""),
    note: name,
    name: String(fm.name || name.replace(/^SQ-\d{3}-/, "").replace(/\.md$/, "")),
    mechanik: mech,
    mechanikText,
    medien: String(fm.medien || medienWort || "keine"),
    dauer: String(fm.dauer || (steck.Dauer || "").replace(/^ca\.\s*/, "").replace(/\s*\(.*$/, "").replace(/^[–-]$/, "")),
    ordner: String(fm.ordner || pfadIn(tech.Fragensammlung)),
    erklaerfilm: String(fm.erklaerfilm || pfadIn(tech["Erklärfilm in der Fragensammlung"])),
    titelbild: String(fm.titelbild || pfadIn(tech["Titelbild in der Fragensammlung"])),
    tasche: hat("tasche") ? (fm.tasche === "" || fm.tasche == null ? null : String(fm.tasche)) : tNr || null,
    app: String(fm.app || ""),
    format: String(fm.format || ""),
    geprueft: fm.geprueft === true,
    taschenInfo,
    kurz: (/^>\s*(?!\[!)(.+)$/m.exec(text) || [])[1]?.trim() || "",
    // Spielerklärung für den Fragenmanager (Seite „SQUIZZZzZ“): Abschnitte wie in der Note, Markdown
    gespielt: section(text, "So wird gespielt").trim(),
    ablauf: section(text, "Ablauf am Abend").trim(),
    buehne: section(text, "Für die Bühne").trim(),
    steckbrief: steck,
    decks,
  };
}

/** Alle Notes → Spiele, sortiert nach ID. Ungültige Notes landen in „errors“. */
export function parseGames(notes) {
  const games = [], errors = [];
  for (const n of notes || []) {
    try { const g = parseGame(n.name, n.text); if (g.typ === "Spiel") games.push(g); }
    catch (e) { errors.push(`${n.name}: ${e.message}`); }
  }
  games.sort((a, b) => a.id.localeCompare(b.id, "de", { numeric: true }));
  return { games, errors };
}

/** Dauer „13–17 min“ → { min: 13, max: 17 } (für die Summe im Regieplan). */
export function dauerRange(s) {
  const m = /(\d+)\s*(?:[–-]\s*(\d+))?/.exec(String(s || ""));
  if (!m) return null;
  const min = +m[1], max = m[2] ? +m[2] : min;
  return { min, max };
}

/** Taschen aus allen Steckbriefen: Nummer → { designer, name, farbe, preis }. Master ist Alains Taschensammlung. */
export const taschen = (games) => new Map(games.filter((g) => g.taschenInfo && g.tasche).map((g) => [parseInt(g.tasche, 10), g.taschenInfo]));

/** Deck-Name für den Rundentitel – weggelassen, wenn er nur der Spielname als Dateiname ist („00 KrautUndRueben“). */
const simple = (s) => s.normalize("NFC").toLowerCase().replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss").replace(/[^a-z0-9]/g, "");
export function deckLabel(g, d) {
  const label = String(d.deck || "").replace(/^\d+[_ ]*/, "").replace(/_/g, " ").trim();
  if (!label || g.decks.length < 2 && simple(label).includes(simple(g.name))) return "";
  return simple(label) === simple(g.name) ? `Deck ${d.nr}` : label;
}
