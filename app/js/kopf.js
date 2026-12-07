// Kopf aller Bereiche: Schriftzug nach CD-001 (auf dunklem Grund ganz in Orange) und das Menü mit den drei Strichen.
export const BEREICHE = [["fragen", "Fragenmanager"], ["abend", "Abend vorbereiten"], ["spieler", "Spieler"], ["show", "Show"], ["technik", "Technik"]];
const WORT = `<span class="word" role="img" aria-label="SQUIZZZzZ"><i>SQU</i><u>IZ</u><b>ZZzZ</b></span>`;
export const name = (id) => BEREICHE.find(([k]) => k === id)?.[1] || "";
export function kopf(id, knoepfe = "", unterWort = "", extra = "") {
  const links = BEREICHE.map(([k, n]) => `<a href="#${k}" ${k === id ? 'aria-current="page"' : ""}>${n}${k === id ? " (hier)" : ""}</a>`).join("");
  return `<header class="head">${unterWort ? `<div class="wordcol">${WORT}${unterWort}</div>` : `${WORT}<span class="wo">${name(id)}</span>`}<span class="sp"></span>${knoepfe}<details class="dotmenu"><summary aria-label="Menü"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" aria-hidden="true"><path d="M5 7h14M5 12h14M5 17h14"/></svg></summary><nav aria-label="Bereiche">${links}${extra}</nav></details></header>`;
}
