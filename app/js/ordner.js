// Name des Ordners, in den die App schreibt, und sein Aufbau. Die Mac-App nennt beides (info.gamesDir, info.layout).
export let NEU = "00 SQUIZZZzZe";
export function setzeOrdner(info) {
  if (info.layout !== 2) throw new Error("Bitte die App einmal beenden (⌘Q) und neu öffnen. Die neue Version ist schon installiert.");
  NEU = info.gamesDir;
}
