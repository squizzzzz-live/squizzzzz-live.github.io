// Name des Ordners, in den die App schreibt. Die Mac-App nennt ihn (info.gamesDir); ältere Versionen kennen nur „00 Spiele“.
export let NEU = "00 Spiele";
export const setzeOrdner = (info) => { NEU = info.gamesDir || "00 Spiele"; };
