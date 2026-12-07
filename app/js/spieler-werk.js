// Spieler und Teams eines Abends. Sie stehen in der Abend-Datei („_App/Abende“) unter „spieler“.
export const FARBEN = [["#FF0000", "Rot"], ["#0000FF", "Blau"], ["#00FF00", "Grün"], ["#FFFF00", "Gelb"], ["#FF8000", "Orange"], ["#8000FF", "Lila"],
  ["#00FFFF", "Türkis"], ["#FF00FF", "Pink"], ["#804000", "Braun"], ["#000000", "Schwarz"], ["#FFFFFF", "Weiß"], ["#808080", "Grau"]];
export const DUNKLE_SCHRIFT = new Set(["#00FF00", "#FFFF00", "#FF8000", "#00FFFF", "#FFFFFF", "#808080"]);
export const GRUSS = "Schön, dass Ihr da seid. Gleich geht es los!";
/** Früherer Standardgruß: passt nicht mehr, weil das Foyer erst nach der Namenswahl kommt; wird durch den neuen ersetzt. */
const GRUSS_ALT = "Willkommen zu SQUIZZZzZ! Sucht Euch Euren Namen aus, gleich geht es los.";

/** Spieler-Teil eines Abends, bei alten Abenden leer angelegt. */
export function spielerVon(abend) {
  const s = abend.spieler || {};
  return { seq: s.seq || 0, teams: s.teams || [], players: s.players || [], foyer: { gruss: GRUSS, lauftext: "", ...(s.foyer || {}), ...(s.foyer?.gruss === GRUSS_ALT ? { gruss: GRUSS } : {}) } };
}
const name = (s) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, 40);

export function neuesTeam(sp) {
  const frei = FARBEN.find(([c]) => !sp.teams.some((t) => t.farbe === c))?.[0] || FARBEN[0][0];
  const id = "t" + ++sp.seq; sp.teams.push({ id, name: "Team " + (sp.teams.length + 1), farbe: frei }); return id;
}
export function neuerSpieler(sp, team, n = "") {
  const id = "p" + ++sp.seq; sp.players.push({ id, name: name(n), team, fehlt: false }); return id;
}
export const setzeTeam = (sp, id, patch) => { sp.teams = sp.teams.map((t) => (t.id === id ? { ...t, ...patch, ...(patch.name !== undefined ? { name: name(patch.name) } : {}) } : t)); };
export const setzeSpieler = (sp, id, patch) => { sp.players = sp.players.map((p) => (p.id === id ? { ...p, ...patch, ...(patch.name !== undefined ? { name: name(patch.name) } : {}) } : p)); };
export const entferneSpieler = (sp, id) => { sp.players = sp.players.filter((p) => p.id !== id); };
/** Nur leere Teams lassen sich entfernen. */
export function entferneTeam(sp, id) { if (sp.players.some((p) => p.team === id)) return false; sp.teams = sp.teams.filter((t) => t.id !== id); return true; }

/** Was vor dem Abend noch fehlt. */
export function offen(sp) {
  const o = [];
  if (!sp.teams.length) o.push("Noch kein Team angelegt");
  for (const t of sp.teams) if (!sp.players.some((p) => p.team === t.id)) o.push(`${t.name || "Ein Team"} hat noch keine Spieler`);
  for (const p of sp.players) if (!p.name) o.push("Ein Spieler hat noch keinen Namen");
  const doppelt = new Set(), gesehen = new Set();
  for (const p of sp.players) { const k = p.name.toLocaleLowerCase("de"); if (k && gesehen.has(k)) doppelt.add(p.name); gesehen.add(k); }
  for (const n of doppelt) o.push(`Name doppelt: ${n}`);
  const tn = new Set(); for (const t of sp.teams) { const k = t.name.toLocaleLowerCase("de"); if (tn.has(k)) o.push(`Teamname doppelt: ${t.name}`); tn.add(k); }
  return o;
}
