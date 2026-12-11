// Technik: Leinwand-Bildschirm und Lautsprecher gehören zu diesem Mac (gespeichert im Pult),
// das WLAN zum Abend (Abend-Datei unter „technik.wlan“; früher „spieler.foyer.wlan“).
import { mac } from "./mac.js?v=202612112246";
import { HANDY_URL } from "./fb.js?v=202612112246";

const KEY = "sqz-technik";
export const leinwandUrl = (code) => HANDY_URL.replace("/handy/", "/leinwand/") + "?g=" + encodeURIComponent(code || "");

/** Gewählter Bildschirm und Lautsprecher: { leinwand: { id, name } | null, ton: { uid, name } | null } */
export function geraete() { try { return { leinwand: null, ton: null, ...JSON.parse(localStorage.getItem(KEY) || "{}") }; } catch { return { leinwand: null, ton: null }; } }
export function merkeGeraete(g) { try { localStorage.setItem(KEY, JSON.stringify(g)); } catch { /* privat */ } }

export const wlanVon = (abend) => abend?.technik?.wlan || abend?.spieler?.foyer?.wlan || { name: "", pass: "" };

/** Bildschirm aus der Liste zur Auswahl: erst nach Kennung, sonst nach Name. */
export const passend = (liste, w) => w && (liste.find((x) => x.id === w.id) || liste.find((x) => x.name === w.name)) || null;

/** Mac-App kann Technik (ab 1.0.7)? */
export const kannTechnik = async () => { try { return !!(await mac("info")).technik; } catch { return false; } };

export const oeffneLeinwand = (w, code) => mac("leinwand", { open: true, id: w.id, name: w.name, url: leinwandUrl(code) });
export const schliesseLeinwand = () => mac("leinwand", { open: false });
export const setzeTon = (t) => mac("audioSet", { uid: t.uid });

/** Beim Start der Show: Ton umstellen, Leinwand öffnen. Gibt Meldungen zurück, was nicht ging. */
export async function anwenden(code) {
  const g = geraete(), fehler = [];
  if (!(g.leinwand || g.ton) || !(await kannTechnik())) return fehler;
  if (g.ton) try { await setzeTon(g.ton); } catch (e) { fehler.push(`Lautsprecher „${g.ton.name}“: ${e.message || e}`); }
  if (g.leinwand) try { await oeffneLeinwand(g.leinwand, code); } catch (e) { fehler.push(`Leinwand „${g.leinwand.name}“: ${e.message || e}`); }
  return fehler;
}

/** Kurzer Gong zum Prüfen des Lautsprechers. */
export function probeton() {
  const C = globalThis.AudioContext || globalThis.webkitAudioContext; if (!C) return;
  const c = new C(), t = c.currentTime;
  for (const [f, d] of [[660, 0], [880, 0.22]]) {
    const o = c.createOscillator(), v = c.createGain(); o.type = "sine"; o.frequency.value = f;
    v.gain.setValueAtTime(0.0001, t + d); v.gain.exponentialRampToValueAtTime(0.4, t + d + 0.02); v.gain.exponentialRampToValueAtTime(0.0001, t + d + 0.6);
    o.connect(v).connect(c.destination); o.start(t + d); o.stop(t + d + 0.65);
  }
  setTimeout(() => c.close(), 1200);
}
