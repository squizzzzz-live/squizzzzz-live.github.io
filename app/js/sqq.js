// Liest Speedquizzing-Rundendateien (.sqq Keypad, .sqb Buzzin, .sqn Nearest Wins) direkt ein.
// Ergebnis ist das SQUIZZZzZ-Rundenmodell, das Host- und Spielerseite verwenden.
// Die Datei wird nur im Browser des Hosts gelesen – sie wird nirgends hochgeladen außer in die geschützte Datenbank.

const TYPES = { multi: "multi", letters: "letters", numbers: "numbers", sequence: "sequence" };

function text(el, tag) {
  const n = el.getElementsByTagName(tag)[0];
  return n && n.textContent != null ? n.textContent.trim() : "";
}

function pictureUrl(b64) {
  if (!b64) return null;
  const clean = b64.replace(/\s+/g, "");
  const mime = clean.startsWith("iVBOR") ? "image/png" : clean.startsWith("R0lGOD") ? "image/gif" : "image/jpeg";
  return `data:${mime};base64,${clean}`;
}

/**
 * XML lesen. Manche alten Dateien enthalten ein einfaches „&“ im Text; das wird nur beim Einlesen repariert,
 * die Datei selbst bleibt unverändert. repaired = Anzahl der reparierten Stellen.
 */
export function readXml(xmlText, parser = new DOMParser()) {
  const parse = (s) => parser.parseFromString(s, "text/xml");
  const readable = (d) => !d.getElementsByTagName("parsererror").length && d.getElementsByTagName("round").length > 0;
  let doc = parse(xmlText), repaired = 0;
  if (!readable(doc)) {
    const fixed = xmlText.replace(/&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[0-9a-f]+);)/gi, () => { repaired++; return "&amp;"; });
    if (repaired) doc = parse(fixed);
  }
  if (!readable(doc)) throw new Error("Die Datei ist keine lesbare Speedquizzing-Runde (XML fehlerhaft).");
  return { doc, repaired };
}

/** @param {string} xmlText  Inhalt der Datei  @param {Document Parser} parser  (Browser: new DOMParser()) */
export function parseSpeedquizzing(xmlText, fileName = "", parser = new DOMParser(), withRaw = false) {
  const { doc, repaired } = readXml(xmlText, parser);
  const round = doc.getElementsByTagName("round")[0];
  const game = text(round, "game");               // "Quizsentials" (Keypad), "Buzzin", "Nearest Wins"
  const mode = /buzz/i.test(game) ? "buzzin" : /nearest/i.test(game) ? "nearest" : "keypad";
  const points = parseInt(text(round, "points_per_question"), 10) || 4;
  const speedBonus = text(round, "speed_bonus") === "true";
  const title = fileName.replace(/\.(sqq|sqb|sqn)$/i, "").replace(/^\d+[_ ]*/, "").replace(/_/g, " ").trim() || "Runde";

  const questions = [...round.getElementsByTagName("question")].map((q, i) => {
    const view = text(q, "user_view") || (mode === "nearest" ? "numbers" : mode === "buzzin" ? "buzz" : "");
    const options = [...q.getElementsByTagName("option")].map((o) => o.textContent.trim());
    const short = text(q, "short_answer"), long = text(q, "long_answer");
    const base = {
      id: "q" + String(i + 1).padStart(2, "0"),
      text: text(q, "q"),
      picture: pictureUrl(text(q, "picture")),
      sourceId: text(q, "id") || null,
      ...(withRaw ? { raw: { short, long } } : {}),   // nur für den Fragenmanager
    };
    if (mode === "buzzin") return { ...base, type: "buzz", options: [], key: null, solution: long || short };
    if (mode === "nearest") return { ...base, type: "nearest", options: [], key: toNumber(short), solution: short + (long ? " · " + long : "") };
    switch (view) {
      case TYPES.multi: {
        const letter = short.toUpperCase().charAt(0);
        const idx = letter.charCodeAt(0) - 65;
        return { ...base, type: "multi", options, key: letter, solution: `${letter} · ${options[idx] || long}` };
      }
      case TYPES.letters:
        return { ...base, type: "letters", options: [], key: short.toUpperCase().charAt(0), solution: `${long || short} (${short.toUpperCase().charAt(0)})` };
      case TYPES.numbers:
        return { ...base, type: "numbers", options: [], key: toNumber(short), solution: short + (long ? " · " + long : "") };
      case TYPES.sequence:
        // In Speedquizzing-Dateien stehen die Optionen in der richtigen Reihenfolge.
        return { ...base, type: "sequence", options, key: options.map((_, k) => k).join(","), solution: options.join(" → ") + (long ? `  (${long})` : "") };
      default:
        return { ...base, type: "unknown", options, key: null, solution: long || short };
    }
  });

  // Speed-Bonus: Standard 4 Punkte nur für den schnellsten Richtigen (Entscheidung Martin, 22.10.2026)
  return { title, mode, points, speedBonus, bonus: speedBonus ? [4] : [], questions, source: fileName, repaired };
}

export function toNumber(v) {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(String(v).replace(/\s/g, "").replace(",", "."));
  return Number.isFinite(n) ? n : null;
}
