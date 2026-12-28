// Spiel am Abend: Rechnen ohne Oberfläche, gleich für Pult und Handy. Daten in der Datenbank unter live/<Spielcode>.
export const ART_KURZ = { multiplechoice: "Multiple Choice", buchstabe: "Anfangsbuchstabe", zahl: "Zahl", reihenfolge: "Sequence", buzzin: "Buzzin", nearest: "Nearest Wins" };
export const KEYPAD = new Set(["multiplechoice", "buchstabe", "zahl", "reihenfolge", "nearest"]);
export const STANDARD = { punkte: 4, schnellste: 4, dauer: 10 };   // Countdown 10 s (Martin, 13.12.2026)
/** Standardwerte einer Frage. Nearest Wins: 15 s, weil man erst schätzt und dann tippt (Martin, 28.12.2026). */
export const standard = (f) => ({ pts: STANDARD.punkte, speed: STANDARD.schnellste, dauer: f?.art === "nearest" ? 15 : STANDARD.dauer });
export const BUCHSTABEN = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");

/** Zahl aus einer Eingabe: „1.234,5“, „1234.5“, „ 12 “. Nichts Lesbares: null. */
export function zahl(v) {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  let s = String(v ?? "").trim().replace(/\s/g, "");
  if (!s) return null;
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, "");
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/** Ist die Antwort richtig? key: was das Pult bei der Auflösung schickt. */
export function richtig(art, key, value) {
  if (value === null || value === undefined || key === null || key === undefined) return false;
  if (art === "multiplechoice") return String(value).toUpperCase().charCodeAt(0) - 65 === Number(key);
  if (art === "buchstabe") return String(value).toUpperCase().trim() === String(key).toUpperCase().trim();
  if (art === "zahl") { const a = zahl(value), b = zahl(key); return a !== null && a === b; }
  if (art === "reihenfolge") return String(value).replace(/\s/g, "") === String(key);
  return false;
}

/** Zufällige Reihenfolge 0…n-1 (für Sequence-Fragen). */
export function mische(n, zufall = Math.random) {
  const p = [...Array(n).keys()];
  for (let i = n - 1; i > 0; i--) { const j = Math.floor(zufall() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; }
  if (n > 1 && p.every((x, i) => x === i)) [p[0], p[1]] = [p[1], p[0]];
  return p;
}

/**
 * Was die Handys von einer Frage sehen dürfen (ohne Lösung), dazu der Schlüssel, den nur das Pult kennt.
 * f: Frage im neuen Format (APP-007, Abschnitt 6).
 */
export function fuerHandy(f, { id, idx, count, zufall } = {}) {
  const q = { id, idx, count, art: f.art, text: f.text || "", antworten: [], einheit: f.einheit || "" };
  let key = f.richtig ?? null;
  if (f.art === "multiplechoice") q.antworten = [...f.antworten];
  if (f.art === "reihenfolge") {
    const p = mische(f.antworten.length, zufall);
    q.antworten = p.map((i) => f.antworten[i]);
    key = f.antworten.map((_, i) => p.indexOf(i)).join(",");
  }
  return { q, key };
}

/** Antwort lesbar machen: „B · Paris“, „Rom → Paris → Wien“. */
export function zeigeAntwort(q, value) {
  if (value === null || value === undefined) return "";
  if (q.art === "multiplechoice") { const i = String(value).charCodeAt(0) - 65; return q.antworten[i] !== undefined ? `${value} · ${q.antworten[i]}` : String(value); }
  if (q.art === "reihenfolge") return String(value).split(",").map((i) => q.antworten[+i] ?? "?").join(" → ");
  return String(value) + (q.einheit && (q.art === "zahl" || q.art === "nearest") ? " " + q.einheit : "");
}

/** Abstand zweier Zahlen oder null. Gerundet, sonst wären bei Kommazahlen gleiche Abstände ungleich (2,49 zu 2,39 und 2,59). */
export function abstand(a, b) { const x = zahl(a), y = zahl(b); return x === null || y === null ? null : Math.round(Math.abs(x - y) * 1e6) / 1e6; }
/**
 * Keypad- und Nearest-Frage werten.
 * answers: { uid: { value, ms } }, pidByUid: { uid: pid }
 * Keypad: jede richtige Antwort bekommt punkte, die schnellste richtige dazu schnellste.
 * Nearest: genau einer gewinnt. Sind mehrere gleich nah dran, der Schnellere (Martin, 28.12.2026); er bekommt punkte und schnellste.
 * Liefert { je: { pid: { value, ms, ok, abstand } }, treffer: [pid…], schnellster: { pid, ms } | null }
 */
export function werte(art, key, answers, pidByUid) {
  const je = {}, liste = [];
  for (const [uid, a] of Object.entries(answers || {})) {
    const pid = pidByUid[uid]; if (!pid || !a) continue;
    const e = { value: a.value, ms: Number(a.ms) || 0, ok: false, abstand: null };
    if (art === "nearest") e.abstand = abstand(a.value, key);
    else e.ok = richtig(art, key, a.value);
    je[pid] = e; liste.push([pid, e]);
  }
  if (art === "nearest") {
    const mit = liste.filter(([, e]) => e.abstand !== null);
    const erster = mit.sort((a, b) => a[1].abstand - b[1].abstand || a[1].ms - b[1].ms)[0];
    if (erster) erster[1].ok = true;
  }
  const treffer = liste.filter(([, e]) => e.ok).sort((a, b) => a[1].ms - b[1].ms).map(([pid]) => pid);
  return { je, treffer, schnellster: treffer.length ? { pid: treffer[0], ms: je[treffer[0]].ms } : null };
}

/**
 * Teamwertung, gewichtet nach Spielerzahl: Summe der Punkte geteilt durch die Zahl der Spieler, die heute da sind.
 * Liefert die Teams absteigend nach Schnitt.
 */
export function teamStand(teams, players, punkte) {
  return teams.map((t) => {
    const da = players.filter((p) => p.team === t.id && !p.fehlt);
    const summe = da.reduce((s, p) => s + (punkte[p.id] || 0), 0);
    return { ...t, n: da.length, summe, schnitt: da.length ? summe / da.length : 0 };
  }).sort((a, b) => b.schnitt - a.schnitt || a.name.localeCompare(b.name, "de"));
}

export const sek = (ms) => (ms / 1000).toFixed(2).replace(".", ",") + " s";
export const runde1 = (x) => (Math.round(x * 10) / 10).toString().replace(".", ",");

/** Schlüssel für die Datenbank: nur Buchstaben und Ziffern. */
export const spielcode = (c) => String(c || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8);
