// Bilder, die die Handys zwischen den Runden zeigen: Staff- und SQUIZZZzZ-Bilder (für alle Abende gleich)
// und die Teamwappen des Abends aus „06 Events/<Abend>/23 Teams/Wappen/<Teamname>.png“ (Nummer egal; alte Abende: „… App und Teams/Wappen“ oder „<Abend>/Wappen“). Gelesen wird über die Mac-App.
import { listDir } from "./mac.js?v=202612082055";

export const HANDYBILDER = "05 App/10 Grafik/12 Handy-Bilder";
export const EVENTS = "06 Events";
const BILD = /\.(png|jpe?g|webp|gif)$/i;
const norm = (t) => String(t || "").normalize("NFC").toLowerCase().replace(/^\d{8}\s+/, "").replace(/[^\p{L}\p{N}]+/gu, "");
const liste = (dir) => listDir(dir).catch(() => []);

/** Ordner unter „06 Events“: alle Namen, für die Auswahl im Pult. */
export async function eventOrdner() { return (await liste(EVENTS)).filter((x) => x.dir && !x.name.startsWith(".")).map((x) => x.name).sort().reverse(); }

/** Event-Ordner des Abends: der gewählte, sonst einer, der nach dem Datum so heißt wie der Abend. null, wenn keiner passt. */
export async function ordnerFuer(abendName, gewaehlt) {
  if (gewaehlt) return gewaehlt;
  const n = norm(abendName); if (!n) return null;
  return (await eventOrdner()).find((o) => norm(o) === n) || null;
}

/** Ordner der Wappen: „<Nr> Teams/Wappen“ im Event-Ordner (auch „<Nr> App und Teams“), sonst ein altes „Wappen“ direkt darin.
 *  Gibt es beides nicht, der vorgesehene Ort „23 Teams/Wappen“ (für den Hinweis im Pult). */
export async function wappenOrdner(ordner) {
  const inhalt = (await liste(`${EVENTS}/${ordner}`)).filter((x) => x.dir).map((x) => x.name);
  const teams = inhalt.filter((n) => /^\d+\s.*\bteams$/i.test(n.normalize("NFC"))).sort();
  if (teams.length) return `${EVENTS}/${ordner}/${teams[0]}/Wappen`;
  return inhalt.includes("Wappen") ? `${EVENTS}/${ordner}/Wappen` : `${EVENTS}/${ordner}/23 Teams/Wappen`;
}
/** Wappen je Team: { teamId: Pfad | null }. Dateiname = Teamname (Groß/klein, Leer- und Sonderzeichen egal). */
export async function wappen(ordner, teams) {
  const dir = ordner ? await wappenOrdner(ordner) : null;
  const da = dir ? (await liste(dir)).filter((x) => !x.dir && BILD.test(x.name)) : [];
  const out = {};
  for (const t of teams) { const f = da.find((x) => norm(x.name.replace(BILD, "")) === norm(t.name)); out[t.id] = f ? `${dir}/${f.name}` : null; }
  return out;
}

/** Staff- und SQUIZZZzZ-Bilder als Pfade, je Unterordner sortiert. */
export async function standardBilder() {
  const out = {};
  for (const u of ["SQUIZZZzZ", "Staff"]) out[u] = (await liste(`${HANDYBILDER}/${u}`)).filter((x) => !x.dir && BILD.test(x.name) && !x.name.startsWith(".")).map((x) => `${HANDYBILDER}/${u}/${x.name}`).sort();
  return out;
}

/**
 * Reihenfolge der Diashow: SQUIZZZzZ-Bilder, Staff und Wappen im Wechsel.
 * Ergebnis: [{ path, team? }] (team = Teamname bei Wappen).
 */
export function folge(std, wap, teams) {
  const w = teams.filter((t) => wap[t.id]).map((t) => ({ path: wap[t.id], team: t.name })), st = std.Staff.map((path) => ({ path }));
  const out = std.SQUIZZZzZ.map((path) => ({ path }));
  for (let i = 0; i < Math.max(w.length, st.length); i++) { if (st[i]) out.push(st[i]); if (w[i]) out.push(w[i]); }
  return out;
}
