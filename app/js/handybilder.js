// Bilder, die die Handys zwischen den Runden zeigen: Staff- und SQUIZZZzZ-Bilder (für alle Abende gleich)
// und die Teamwappen des Abends aus „06 Events/<Abend>/30 Show/31 Teams/Wappen/<Teamname>.png“ (Nummern egal; ältere Abende siehe wappenOrdner). Gelesen wird über die Mac-App.
import { listDir } from "./mac.js?v=202612100012";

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

/**
 * Alles, was an einem Abend auf Leinwand und Handys läuft, liegt in einem Ordner (Martin, 08.12.2026):
 *   06 Events/<Abend>/30 Show/31 Teams/Wappen   Wappen, Dateiname = Teamname
 *                              31 Teams/Namensaufsteller
 *                     30 Show/32 Filme          Start the Show, Lissi, Pause, Sieger …
 *                     30 Show/33 Ergebnisse     was die App nach dem Abend ablegt
 * Die Nummern sind egal, es zählt das Wort („30 Die Show“ geht auch).
 */
const dirs = async (pfad) => (await liste(pfad)).filter((x) => x.dir).map((x) => x.name.normalize("NFC"));
const mitWort = (namen, wort) => namen.filter((n) => new RegExp(`^\\d+\\s.*\\b${wort}$`, "i").test(n)).sort()[0];
/** Show-Ordner des Abends: { pfad, da }. Fehlt er, der vorgesehene „30 Show“. */
export async function showOrdner(ordner) {
  const n = mitWort(await dirs(`${EVENTS}/${ordner}`), "show");
  return { pfad: `${EVENTS}/${ordner}/${n || "30 Show"}`, da: !!n };
}
/** Unterordner im Show-Ordner („31 Teams“, „32 Filme“, „33 Ergebnisse“): { pfad, da }. */
export async function showTeil(ordner, wort, vorgabe) {
  const sh = await showOrdner(ordner), n = sh.da ? mitWort(await dirs(sh.pfad), wort) : null;
  return { pfad: `${sh.pfad}/${n || vorgabe}`, da: !!n };
}
/** Ordner der Wappen: „30 Show/31 Teams/Wappen“. Ältere Abende: „<Nr> Teams/Wappen“ bzw. „<Nr> App und Teams/Wappen“
 *  direkt im Event-Ordner, oder ein „Wappen“ direkt darin. Gibt es nichts davon, der vorgesehene neue Ort (für den Hinweis im Pult). */
export async function wappenOrdner(ordner) {
  const t = await showTeil(ordner, "teams", "31 Teams"); if (t.da) return `${t.pfad}/Wappen`;
  const inhalt = await dirs(`${EVENTS}/${ordner}`), alt = mitWort(inhalt, "teams");
  if (alt) return `${EVENTS}/${ordner}/${alt}/Wappen`;
  return inhalt.includes("Wappen") ? `${EVENTS}/${ordner}/Wappen` : t.pfad + "/Wappen";
}
/** Wo die Dateiwahl für Filme startet: „30 Show/32 Filme“, sonst so weit davon, wie es ihn gibt; ohne Event-Ordner „01 Trailer“. */
export async function filmStart(ordner) {
  if (!ordner) return "01 Trailer";
  const f = await showTeil(ordner, "filme", "32 Filme"); if (f.da) return f.pfad;
  const sh = await showOrdner(ordner); return sh.da ? sh.pfad : `${EVENTS}/${ordner}`;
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
