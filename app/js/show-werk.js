// Show am Abend: der Ablauf als reine Zustandsmaschine, ohne Oberfläche und ohne Datenbank, damit er sich testen lässt.
// Ein Schritt nach dem anderen, wie im Entwurf: Runde = Titel, je Frage die Schritte ihrer Art, am Ende „Runde beendet“.
import { KEYPAD, STANDARD, standard, werte, teamStand } from "./live.js?v=202612290105";

/** Erster Schritt eines Blocks. */
export const erster = (b) => (b.type === "runde" ? "intro" : b.type === "sieger" ? "check" : "block");
/**
 * Rundenschalter aus „Abend vorbereiten“ (Block.settings). Standard: zeit aus (Frage und Zeit starten zusammen, Martin 13.12.2026), zwei an.
 * zeit: erst die Frage zeigen, dann mit WEITER die Zeit starten; aus = Frage und Zeit starten zusammen.
 * zwei: erst die Lösung, dann die schnellste Kuh; aus = beides in einem Schritt.
 */
export const schalter = (b) => ({ zeit: b?.settings?.zeit ?? false, zwei: b?.settings?.zwei ?? true });
/** Erster Schritt einer Frage. b: Block der Runde, zeit: Schalter für genau diese Frage (sonst der der Runde). */
export const frageStart = (f, b, zeit = schalter(b).zeit) => (f.art === "buzzin" ? "open" : zeit ? "show" : "time");
/**
 * Schalter je Frage (am Abend im Pult änderbar, sonst gilt die Runde):
 * st.zwei für die laufende Frage, st.zeitN für die Frage, die WEITER als Nächstes startet.
 */
export const zweiJetzt = (plan, st) => st.zwei ?? schalter(plan[st.bi]?.block).zwei;
export const zeitNaechste = (plan, st) => st.zeitN ?? schalter(plan[st.bi]?.block).zeit;

export function neuerStand() { return { v: 1, bi: 0, phase: null, qi: 0, pts: STANDARD.punkte, speed: STANDARD.schnellste, dauer: STANDARD.dauer, pp: {}, locks: {}, buzzN: 0, buzz: null, zu: false, wertung: null, ende: false, zwei: null, zeitN: null }; }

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
  const zeit = zeitNaechste(plan, st);
  // Rundentitel (Erklärfilm, Nachfragen) → Rundenstart („Jetzt kommt …“ und Jingle) → Frage 1
  if (p === "intro") return e.fragen?.length ? { phase: "start" } : blockWeiter();
  if (p === "start") return { phase: frageStart(e.fragen[0], b, zeit), qi: 0 };
  const naechsteFrage = () => (st.qi + 1 < e.fragen.length ? { phase: frageStart(e.fragen[st.qi + 1], b, zeit), qi: st.qi + 1 } : { phase: "end" });
  if (f?.art === "buzzin") {
    if (p === "open") return { phase: "solved", buzz: null };          // keiner wusste es
    if (p === "solved") return naechsteFrage();
    return null;                                                       // buzzed: erst R oder F
  }
  if (p === "show") return { phase: "time", zu: false };
  if (p === "time") return zweiJetzt(plan, st) ? { phase: "sol", zu: true } : { phase: "fast", zu: true };
  if (p === "sol") return { phase: "fast" };
  if (p === "fast") return naechsteFrage();
  return null;
}

/**
 * Neuen Stand bilden. Punkte werden beim Betreten von „sol“ und „fast“ verbucht; geht es ohne „sol“ direkt
 * von „time“ nach „fast“ (Auflösung in einem Schritt), wird dort beides verbucht. antworten: { uid: { value, ms } }.
 */
export function gehe(plan, st, patch, { antworten = {}, pidByUid = {}, key = null } = {}) {
  const n = { ...st, ...patch, pp: { ...st.pp }, locks: { ...(patch.locks ?? st.locks) } };
  const neueFrage = patch.bi !== undefined || (patch.qi !== undefined && patch.qi !== st.qi);
  // Eine Frage beginnt (auch Frage 1 nach dem Rundentitel): Schalter je Frage gelten wieder wie die Runde
  if (patch.qi !== undefined || patch.bi !== undefined) { n.zwei = null; n.zeitN = null; }
  // Werte der neuen Frage: Standard, außer Martin hat sie für genau die nächste Frage schon vorab eingestellt (st.vorgabe)
  if (neueFrage) {
    const v = patch.bi === undefined && patch.qi === st.qi + 1 ? st.vorgabe || {} : {}, std = standard(plan[n.bi]?.fragen?.[n.qi]);
    n.pts = v.pts ?? std.pts; n.speed = v.speed ?? std.speed; n.dauer = v.dauer ?? std.dauer; n.vorgabe = null;
    n.wertung = null; n.buzz = null; n.zu = false; n.alleGesperrt = false;
  }
  // Sperren gelten bis einschließlich der nächsten Frage
  if (neueFrage) for (const [uid, l] of Object.entries(n.locks)) if (patch.bi !== undefined || l.bis < n.qi) delete n.locks[uid];
  if (n.phase === "open" && st.phase !== "open") n.buzzN = naechsterBuzz(st);
  const f = plan[n.bi]?.fragen?.[n.qi];
  const auswerten = n.phase === "sol" || (n.phase === "fast" && st.phase === "time");
  if (auswerten && f && KEYPAD.has(f.art)) {
    const w = werte(f.art, key, antworten, pidByUid);
    n.wertung = { treffer: w.treffer, schnellster: w.schnellster, je: w.je, zahl: Object.keys(w.je).length };
    for (const pid of w.treffer) n.pp[pid] = (n.pp[pid] || 0) + n.pts;
  }
  if (n.phase === "fast" && n.wertung?.schnellster) n.pp[n.wertung.schnellster.pid] = (n.pp[n.wertung.schnellster.pid] || 0) + n.speed;
  return n;
}

/**
 * Buzzin: R gibt die Punkte, F sperrt den Spieler bis einschließlich der nächsten Frage und gibt den Buzzer wieder frei.
 * aktive: uids der Spieler, die gerade da sind. Ist danach keiner mehr frei, ist die Frage sofort gelöst
 * (keiner wusste es) und bei der nächsten Frage sind alle wieder frei.
 */
export function richtigGebuzzert(st) {
  if (st.phase !== "buzzed" || !st.buzz) return null;
  return { ...st, phase: "solved", pp: { ...st.pp, [st.buzz.pid]: (st.pp[st.buzz.pid] || 0) + st.pts } };
}
export function falschGebuzzert(st, aktive = null) {
  if (st.phase !== "buzzed" || !st.buzz) return null;
  const locks = { ...st.locks, [st.buzz.uid]: { bis: st.qi + 1, pid: st.buzz.pid } };
  if (aktive && aktive.length && aktive.every((uid) => locks[uid])) return { ...st, phase: "solved", buzz: null, locks: {}, alleGesperrt: true };
  return { ...st, phase: "open", buzz: null, buzzN: naechsterBuzz(st), locks };
}

/** Nummer der nächsten Buzz-Runde. buzzM ist die höchste schon vergebene: Nach „Zurück“ darf keine Nummer doppelt vorkommen, sonst gelten alte Buzzes weiter. */
function naechsterBuzz(st) { return Math.max(st.buzzN || 0, st.buzzM || 0) + 1; }
/** „Zurück“ zum Stand davor. Ist der Buzzer dort frei, beginnt eine neue Buzz-Runde: Alle dürfen wieder, der alte Buzz zählt nicht mehr. */
export function zurueckZu(st, davor) {
  // Bewusst dasselbe Objekt, keine Kopie: „Nochmal“ beim Film erkennt den Stand daran wieder
  davor.buzzM = Math.max(st.buzzN || 0, st.buzzM || 0, davor.buzzN || 0, davor.buzzM || 0);
  if (davor.phase === "open") davor.buzzN = naechsterBuzz(davor);
  return davor;
}

/** Erster gültiger Buzz: frühester Zeitstempel eines nicht gesperrten, bekannten Spielers. buzzes: { uid: zeit } */
export function ersterBuzz(buzzes, locks, pidByUid) {
  const l = Object.entries(buzzes || {}).filter(([uid, t]) => pidByUid[uid] && !locks[uid] && typeof t === "number").sort((a, b) => a[1] - b[1]);
  return l.length ? { uid: l[0][0], pid: pidByUid[l[0][0]], t: l[0][1], alle: l } : null;
}

export const sieger = (teams, players, pp) => teamStand(teams, players, pp);
