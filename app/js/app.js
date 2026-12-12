// Neue Plattform: wählt den Bereich nach der Adresse (#fragen …) und meldet neue Versionen.
// Nutzt nichts aus der alten App (/host/); beide laufen getrennt nebeneinander.
import { kopf, name, BEREICHE } from "./kopf.js?v=202612120126";
import { start as abend } from "./abend-app.js?v=202612120126";
import { start as fragen } from "./fragen-app.js?v=202612120126";
import { start as spieler } from "./spieler-app.js?v=202612120126";
import { start as technik } from "./technik-app.js?v=202612120126";

const app = document.getElementById("app");
const FERTIG = { abend, fragen, spieler, technik };
// Die Show braucht die Datenbank; sie wird erst geladen, wenn man sie öffnet.
const SPAETER = { show: () => import("./show-app.js?v=202612120126") };
let aufraeumen = null, jetzt = null;

function zeige() {
  const id = BEREICHE.some(([k]) => "#" + k === location.hash) ? location.hash.slice(1) : "abend";
  if (id === jetzt) return;
  aufraeumen?.(); aufraeumen = null; jetzt = id;
  document.title = "SQUIZZZzZ, " + name(id);
  if (FERTIG[id]) aufraeumen = FERTIG[id](app);
  else if (SPAETER[id]) {
    let weg = null, vorbei = false; aufraeumen = () => { vorbei = true; weg?.(); };
    app.innerHTML = `<div class="page">${kopf(id)}<main class="mid"><p class="help">Lade …</p></main></div>`;
    SPAETER[id]().then((m) => { if (!vorbei) weg = m.start(app); }).catch((e) => { if (!vorbei) app.innerHTML = `<div class="page">${kopf(id)}<main class="mid"><div class="err" role="alert">Die Show ließ sich nicht laden. Ist das Internet da? (${String(e.message || e).replace(/</g, "&lt;")})</div></main></div>`; });
  }
  else app.innerHTML = `<div class="page">${kopf(id)}<main class="mid"><h1>${name(id)}</h1><p class="help">Dieser Bereich wird noch gebaut. Das Vorbild ist der Entwurf.</p></main></div>`;
}
addEventListener("hashchange", zeige);
// Menü schließen, wenn daneben geklickt oder ein Bereich gewählt wird
document.addEventListener("click", (e) => document.querySelectorAll(".dotmenu[open]").forEach((d) => { if (!d.contains(e.target) || e.target.closest("nav a")) d.open = false; }));
document.addEventListener("keydown", (e) => { if (e.key === "Escape") document.querySelectorAll(".dotmenu[open]").forEach((d) => { d.open = false; }); });
zeige();

// Neue Version: nur melden, nie von selbst neu laden
const meins = document.querySelector('meta[name="sqz-build"]').content;
async function pruefe() {
  if (document.querySelector(".neu")) return;
  try {
    const { build } = await (await fetch(new URL("../../version.json", import.meta.url), { cache: "no-store" })).json();
    if (!(build > meins)) return;
    const b = document.createElement("div"); b.className = "neu"; b.innerHTML = `<span>Neue Version ist da.</span><button type="button" class="prim">Neu laden</button>`;
    b.querySelector("button").onclick = async () => { try { await fetch(location.href, { cache: "reload" }); } catch {} location.reload(); };
    document.body.append(b);
  } catch { /* offline, später erneut */ }
}
pruefe(); setInterval(pruefe, 60000);
document.addEventListener("visibilitychange", () => { if (!document.hidden) pruefe(); });
