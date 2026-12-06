// Show am Abend: der Ablauf als reine Zustandsmaschine, ohne Oberfläche und ohne Datenbank, damit er sich testen lässt.
// Ein Schritt nach dem anderen, wie im Entwurf: Runde = Titel, je Frage die Schritte ihrer Art, am Ende „Runde beendet“.
import { KEYPAD, STANDARD, werte, teamStand } from "./live.js?v=202612062039";

/** Erster Schritt eines Blocks. */
export const erster = (b) => (b.type === "runde" ? "intro" : b.type === "sieger" ? "check" : "block");
/** Erster Schritt einer Frage. */
export const frageStart = (f) => (f.art === "buzzin" ? "open" : "show");

export function neuerStand() { return { v: 1, bi: 0, phase: null, qi: 0, pts: STANDARD.punkte, speed: STANDARD.schnellste, dauer: STANDARD.dauer, pp: {}, locks: {}, buzzN: 0, buzz: null, zu: false, wertung: null, ende: false }; }

/**
 * Nächster Schritt oder null, wenn WEITER gerade nichts tut.
 * plan: [{ block, fragen: [f…] | null }], st: Stand.
 */
export function naechster(plan, st) {
  const e = plan[st.bi]; if (!e) return null;
  const b = e.block, p = st.phase, f = e.fragen?.[st.qi];
  const blockWeiter = () => (st.bi + 1 < plan.length ? { bi: st.bi + 1, phase: erster(plan[st.bi + 1].block), qi: 0, locks: {} } : { phase: "aus", ende: true });
  if (p === "aus") return null;
  if (p === "block" || p === "check" || p === "end") return blockWeiter();
  if (p === "intro") return e.fragen?.length ? { phase: frageStart(e.fragen[0]), qi: 0 } : blockWeiter();
  const naechsteFrage = () => (st.qi + 1 < e.fragen.length ? { phase: frageStart(e.fragen[st.qi + 1]), qi: st.qi + 1 } : { phase: "end" });
  if (f?.art === "buzzin") {
    if (p === "open") return { phase: "solved", buzz: null };          // keiner wusste es
    if (p === "solved") return naechsteFrage();
    return null;                                                       // buzzed: erst R oder F
  }
  if (p === "show") return { phase: "time", zu: false };
  if (p === "time") return { phase: "sol", zu: true };
  if (p === "sol") return { phase: "fast" };
  if (p === "fast") return naechsteFrage();
  return null;
}

/** Neuen Stand bilden. Punkte werden beim Betreten von „sol“ und „fast“ verbucht. antworten: { uid: { value, ms } }. */
export function gehe(plan, st, patch, { antworten = {}, pidByUid = {}, key = null } = {}) {
  const n = { ...st, ...patch, pp: { ...st.pp }, locks: { ...(patch.locks ?? st.locks) } };
  const neueFrage = patch.bi !== undefined || (patch.qi !== undefined && patch.qi !== st.qi);
  if (neueFrage) { n.pts = STANDARD.punkte; n.speed = STANDARD.schnellste; n.dauer = STANDARD.dauer; n.wertung = null; n.buzz = null; n.zu = false; }
  // Sperren gelten bis einschließlich der nächsten Frage
  if (neueFrage) for (const [uid, l] of Object.entries(n.locks)) if (patch.bi !== undefined || l.bis < n.qi) delete n.locks[uid];
  if (n.phase === "open" && st.phase !== "open") n.buzzN = (st.buzzN || 0) + 1;
  const f = plan[n.bi]?.fragen?.[n.qi];
  if (n.phase === "sol" && f && KEYPAD.has(f.art)) {
    const w = werte(f.art, key, antworten, pidByUid);
    n.wertung = { treffer: w.treffer, schnellster: w.schnellster, je: w.je, zahl: Object.keys(w.je).length };
    for (const pid of w.treffer) n.pp[pid] = (n.pp[pid] || 0) + n.pts;
  }
  if (n.phase === "fast" && n.wertung?.schnellster) n.pp[n.wertung.schnellster.pid] = (n.pp[n.wertung.schnellster.pid] || 0) + n.speed;
  return n;
}

/** Buzzin: R gibt die Punkte, F sperrt den Spieler bis einschließlich der nächsten Frage und gibt den Buzzer wieder frei. */
export function richtigGebuzzert(st) {
  if (st.phase !== "buzzed" || !st.buzz) return null;
  return { ...st, phase: "solved", pp: { ...st.pp, [st.buzz.pid]: (st.pp[st.buzz.pid] || 0) + st.pts } };
}
export function falschGebuzzert(st) {
  if (st.phase !== "buzzed" || !st.buzz) return null;
  return { ...st, phase: "open", buzz: null, buzzN: (st.buzzN || 0) + 1, locks: { ...st.locks, [st.buzz.uid]: { bis: st.qi + 1, pid: st.buzz.pid } } };
}

/** Erster gültiger Buzz: frühester Zeitstempel eines nicht gesperrten, bekannten Spielers. buzzes: { uid: zeit } */
export function ersterBuzz(buzzes, locks, pidByUid) {
  const l = Object.entries(buzzes || {}).filter(([uid, t]) => pidByUid[uid] && !locks[uid] && typeof t === "number").sort((a, b) => a[1] - b[1]);
  return l.length ? { uid: l[0][0], pid: pidByUid[l[0][0]], t: l[0][1], alle: l } : null;
}

export const sieger = (teams, players, pp) => teamStand(teams, players, pp);
