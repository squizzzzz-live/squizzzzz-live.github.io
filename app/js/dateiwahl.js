// Fenster zum Auswählen einer Datei aus ~/Desktop/SQUIZZZzZ.
import { listDir } from "./mac.js?v=202611302249";
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

/** Liefert den Pfad relativ zu SQUIZZZzZ oder null. Startordner, den es nicht gibt: eine Ebene höher. */
export async function waehleDatei({ titel, start = "", re }) {
  let dir = start;
  const dlg = document.createElement("dialog"); document.body.append(dlg);
  const zeige = async () => {
    let items = [], f = "";
    try { items = await listDir(dir); } catch (e) { f = e.message || String(e); }
    dlg.innerHTML = `<h2>${esc(titel)}</h2><span class="small muted">${esc(dir || "SQUIZZZzZ")}</span><div class="list">${dir ? `<button type="button" class="line" data-d=".."><b>↑ eine Ebene hoch</b></button>` : ""}${f ? `<span class="warn">${esc(f)}</span>` : ""}${items.filter((x) => x.dir || re.test(x.name)).map((x) => `<button type="button" class="line" data-${x.dir ? "d" : "f"}="${esc(x.name)}"><b class="cut">${x.dir ? "📁 " : ""}${esc(x.name)}</b></button>`).join("")}</div><button type="button" class="quiet f" data-zu>Abbrechen</button>`;
  };
  return new Promise((fertig) => {
    let wahl = null;
    dlg.addEventListener("click", (ev) => {
      const b = ev.target.closest("button"); if (!b) return;
      if ("zu" in b.dataset) return dlg.close();
      if (b.dataset.d) { dir = b.dataset.d === ".." ? dir.split("/").slice(0, -1).join("/") : [dir, b.dataset.d].filter(Boolean).join("/"); zeige(); return; }
      wahl = [dir, b.dataset.f].filter(Boolean).join("/"); dlg.close();
    });
    dlg.addEventListener("close", () => { dlg.remove(); fertig(wahl); });
    zeige().then(() => dlg.showModal());
  });
}
