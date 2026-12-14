// Fenster zum Auswählen einer Datei aus ~/Desktop/SQUIZZZzZ.
import { listDir, mac } from "./mac.js?v=202612142327";
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

/** Liefert den Pfad relativ zu SQUIZZZzZ oder null. Startordner, den es nicht gibt: eine Ebene höher.
 *  mehrere: Dateien eines Ordners abhaken, liefert dann eine Liste von Pfaden oder null. */
// Dateiarten, die die Mac-App lesen kann (wie MediaFile.types)
const ENDUNGEN = ["mp4", "m4v", "mov", "mp3", "m4a", "aac", "wav", "aif", "aiff", "jpg", "jpeg", "png", "gif", "webp", "heic", "heif", "avif", "tif", "tiff", "bmp"];

/** Datei wählen. Mit neuer Mac-App im echten Finder des Mac (Martin, 14.12.2026): überall hin navigieren;
 *  Dateien außerhalb von SQUIZZZzZ kopiert die Mac-App nach 00 SQUIZZZzZe/_Eingang. Sonst das eigene Fenster. */
export async function waehleDatei(o) {
  let finder = false; try { finder = !!(await mac("info")).finder; } catch { /* ohne Mac-App: eigenes Fenster */ }
  if (!finder) return eigenesFenster(o);
  const r = await mac("finder", { titel: o.titel, start: o.start || "", endungen: ENDUNGEN.filter((e) => o.re.test("x." + e)), mehrere: !!o.mehrere });
  if (!r?.length) return null;
  return o.mehrere ? r : r[0];
}

async function eigenesFenster({ titel, start = "", re, mehrere = false }) {
  let dir = start, dateien = [], gewaehlt = new Set();
  const dlg = document.createElement("dialog"); document.body.append(dlg);
  const fuss = () => mehrere ? `<div class="row"><button type="button" class="prim" data-nehmen ${gewaehlt.size ? "" : "disabled"}>Übernehmen${gewaehlt.size ? ` (${gewaehlt.size})` : ""}</button><button type="button" class="quiet f" data-zu>Abbrechen</button></div>` : `<button type="button" class="quiet f" data-zu>Abbrechen</button>`;
  const zeile = (x) => x.dir ? `<button type="button" class="line" data-d="${esc(x.name)}"><b class="cut">📁 ${esc(x.name)}</b></button>`
    : `<button type="button" class="line" data-f="${esc(x.name)}" ${mehrere ? `aria-pressed="${gewaehlt.has(x.name)}"` : ""}><b class="cut">${mehrere ? (gewaehlt.has(x.name) ? "☑ " : "☐ ") : ""}${esc(x.name)}</b></button>`;
  const male = (items, f, halten = false) => {
    const oben = halten ? dlg.querySelector(".list")?.scrollTop || 0 : 0;
    const alle = mehrere && dateien.length ? `<button type="button" class="quiet c" data-alle>${gewaehlt.size === dateien.length ? "Keine" : "Alle"} auswählen</button>` : "";
    dlg.innerHTML = `<h2>${esc(titel)}</h2><div class="row"><span class="small muted">${esc(dir || "SQUIZZZzZ")}</span><span style="flex:1"></span>${alle}</div><div class="list">${dir ? `<button type="button" class="line" data-d=".."><b>↑ eine Ebene hoch</b></button>` : ""}${f ? `<span class="warn">${esc(f)}</span>` : ""}${items.map(zeile).join("")}</div>${fuss()}`;
    if (oben) dlg.querySelector(".list").scrollTop = oben;
  };
  let items = [];
  const zeige = async () => {
    let f = ""; items = []; gewaehlt = new Set();
    try { items = (await listDir(dir)).filter((x) => x.dir || re.test(x.name)); } catch (e) { f = e.message || String(e); }
    dateien = items.filter((x) => !x.dir).map((x) => x.name);
    male(items, f);
  };
  const pfad = (n) => [dir, n].filter(Boolean).join("/");
  return new Promise((fertig) => {
    let wahl = null;
    dlg.addEventListener("click", (ev) => {
      const b = ev.target.closest("button"); if (!b || b.disabled) return;
      if ("zu" in b.dataset) return dlg.close();
      if ("nehmen" in b.dataset) { wahl = dateien.filter((n) => gewaehlt.has(n)).map(pfad); return dlg.close(); }
      if ("alle" in b.dataset) { gewaehlt = gewaehlt.size === dateien.length ? new Set() : new Set(dateien); return male(items, "", true); }
      if (b.dataset.d) { dir = b.dataset.d === ".." ? dir.split("/").slice(0, -1).join("/") : pfad(b.dataset.d); zeige(); return; }
      if (mehrere) { const n = b.dataset.f; gewaehlt.has(n) ? gewaehlt.delete(n) : gewaehlt.add(n); return male(items, "", true); }
      wahl = pfad(b.dataset.f); dlg.close();
    });
    dlg.addEventListener("close", () => { dlg.remove(); fertig(wahl); });
    zeige().then(() => dlg.showModal());
  });
}
