// Fragenmanager: Dateien in „00 Fragensammlung“ finden (nur lesen) und Nummern in „00 SQUIZZZzZe“ vergeben.
import { readText, listDir, gameRead, gameWrite } from "./mac.js?v=202612100017";
import { NEU } from "./ordner.js?v=202612100017";
import { leseRunde, RUNDENDATEI } from "./fragen.js?v=202612100017";

const ALT = "00 Fragensammlung", NUMMERN = "_App/System/Nummern.json";

/** Alle alten Rundendateien (Pfade). Unlesbare Ordner stehen in fehler. */
export async function findeRunden(schritt = () => {}) {
  const dateien = [], fehler = [], offen = [ALT];
  while (offen.length) {
    const dir = offen.shift(); let items;
    try { items = await listDir(dir); } catch (e) { fehler.push({ path: dir, grund: e.message || String(e) }); continue; }
    for (const f of items) {
      if (f.dir) offen.push(dir + "/" + f.name);
      else if (RUNDENDATEI.test(f.name)) dateien.push(dir + "/" + f.name);
    }
    schritt(dateien.length);
  }
  return { dateien: dateien.sort((a, b) => a.localeCompare(b, "de", { numeric: true })), fehler };
}

/** Alle einlesen. Eine kaputte Datei hält die anderen nicht auf. */
export async function leseAlle(dateien, schritt = () => {}) {
  const runden = [], fehler = [];
  for (const [i, path] of dateien.entries()) {
    try { runden.push(await leseRunde(await readText(path), path)); } catch (e) { fehler.push({ path, grund: e.message || String(e) }); }
    schritt(i + 1, dateien.length);
  }
  return { runden, fehler };
}

// ---------- Nummern ----------
export const nummer = (art, n) => art + String(n).padStart(4, "0");

/** Höchste Nummer, die irgendwo in „00 SQUIZZZzZe“ vorkommt, auch in früheren Fassungen. */
export async function hoechsteNummer() {
  const max = { F: 0, M: 0 }, offen = [NEU];
  let wurzel;
  try { wurzel = await listDir(""); } catch (e) { throw new Error("Ordner SQUIZZZzZ ist nicht lesbar, es werden keine Nummern vergeben."); }
  if (!wurzel.some((f) => f.dir && f.name === NEU)) return max;   // noch nichts da
  while (offen.length) {
    const dir = offen.shift();
    // Ein unlesbarer Ordner darf nicht übersehen werden, sonst käme eine Nummer zweimal vor.
    for (const f of await listDir(dir)) {
      const m = f.name.match(/^([FM])(\d{4,})(?=[ .]|$)/);
      if (m) max[m[1]] = Math.max(max[m[1]], Number(m[2]));
      if (f.dir && f.name !== "Vorlagen") offen.push(dir + "/" + f.name);   // dort liegen nur Martins Arbeitsdateien
    }
  }
  return max;
}

/** Vergibt n neue Nummern, art „F“ (Frage) oder „M“ (gemeinsamer Film). Einmal vergeben, nie wieder. */
export async function vergebeNummern(art, n) {
  if (art !== "F" && art !== "M") throw new Error("Unbekannte Nummernart.");
  if (!Number.isInteger(n) || n < 1 || n > 5000) throw new Error("Ungültige Anzahl.");
  const max = await hoechsteNummer();
  for (let versuch = 0; versuch < 20; versuch++) {
    const alt = await gameRead(NUMMERN);
    const stand = alt ? alt.data : { format: 1, letzte: { F: 0, M: 0 } };
    if (stand.format !== 1 || !Number.isInteger(stand.letzte?.F) || !Number.isInteger(stand.letzte?.M)) throw new Error("Die Nummernliste ist nicht lesbar. Es werden keine Nummern vergeben.");
    const erste = Math.max(stand.letzte[art], max[art]) + 1;
    try {
      await gameWrite(NUMMERN, { ...stand, letzte: { ...stand.letzte, [art]: erste + n - 1 } }, alt?.sha || "");
    } catch (e) { if (e.code === "konflikt") continue; throw e; }
    return Array.from({ length: n }, (_, i) => nummer(art, erste + i));
  }
  throw new Error("Die Nummernliste ist gerade belegt. Bitte noch einmal versuchen.");
}
