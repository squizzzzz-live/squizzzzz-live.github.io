// Show-Ablauf ohne Browser: Rundenschalter „Zeit getrennt starten“ und „Auflösung in zwei Schritten“.
// Aufruf: node run-werk.mjs (aus tests/e2e)
import * as W from "../../app/js/show-werk.js";

let fehler = 0, n = 0;
const ok = (b, t) => { n++; if (!b) { fehler++; console.log("FEHLER:", t); } };

const frage = { art: "multiplechoice", text: "Testfrage", antworten: ["a", "b", "c"], richtig: 1 };
const runde = (settings) => [{ block: { id: "r1", type: "runde", title: "Test", settings }, fragen: [frage, frage] }];
const pid = { u1: "p1", u2: "p2" };
const antworten = { u1: { value: "B", ms: 900 }, u2: { value: "B", ms: 400 } };

// Durchlauf: vom Rundenstart („Jetzt kommt …“) bis Rundenende, gibt die Phasen zurück
function lauf(plan) {
  let st = { ...W.neuerStand(), phase: "start" }; const phasen = [];
  for (let i = 0; i < 20; i++) {
    const nx = W.naechster(plan, st); if (!nx) break;
    st = W.gehe(plan, st, nx, { antworten, pidByUid: pid, key: 1 });
    phasen.push(st.qi + ":" + st.phase);
    if (st.phase === "end") break;
  }
  return { phasen, st };
}

// Rundentitel führt zum Rundenstart (seit 12.12.2026)
ok(W.naechster(runde(undefined), { ...W.neuerStand(), phase: "intro" }).phase === "start", "Rundentitel → Rundenstart");

// Standard (seit 13.12.2026): Frage startet gleich mit Zeit, Auflösung in zwei Schritten
let r = lauf(runde(undefined));
ok(r.phasen.join(" ") === "0:time 0:sol 0:fast 1:time 1:sol 1:fast 1:end", "Standard: " + r.phasen.join(" "));

// Beide an: Frage zeigen, Zeit, Lösung, Schnellste
r = lauf(runde({ zeit: true }));
ok(r.phasen.join(" ") === "0:show 0:time 0:sol 0:fast 1:show 1:time 1:sol 1:fast 1:end", "Standard: " + r.phasen.join(" "));
ok(r.st.pp.p1 === 8 && r.st.pp.p2 === 16, "Standard Punkte: " + JSON.stringify(r.st.pp));

// Zeit nicht getrennt: Frage startet gleich mit Zeit
r = lauf(runde({ zeit: false }));
ok(r.phasen.join(" ") === "0:time 0:sol 0:fast 1:time 1:sol 1:fast 1:end", "zeit aus: " + r.phasen.join(" "));
ok(r.st.pp.p1 === 8 && r.st.pp.p2 === 16, "zeit aus Punkte: " + JSON.stringify(r.st.pp));

// Auflösung in einem Schritt: Lösung und Schnellste zusammen, Punkte gleich
r = lauf(runde({ zeit: true, zwei: false }));
ok(r.phasen.join(" ") === "0:show 0:time 0:fast 1:show 1:time 1:fast 1:end", "zwei aus: " + r.phasen.join(" "));
ok(r.st.pp.p1 === 8 && r.st.pp.p2 === 16, "zwei aus Punkte: " + JSON.stringify(r.st.pp));
ok(r.st.wertung?.schnellster?.pid === "p2", "zwei aus Schnellster");

// Beides aus
r = lauf(runde({ zeit: false, zwei: false }));
ok(r.phasen.join(" ") === "0:time 0:fast 1:time 1:fast 1:end", "beides aus: " + r.phasen.join(" "));
ok(r.st.pp.p1 === 8 && r.st.pp.p2 === 16, "beides aus Punkte: " + JSON.stringify(r.st.pp));

// frageStart für Springen
ok(W.frageStart(frage, { settings: { zeit: false } }) === "time" && W.frageStart(frage, { settings: { zeit: true } }) === "show" && W.frageStart(frage, {}) === "time" && W.frageStart({ art: "buzzin" }, { settings: { zeit: false } }) === "open", "frageStart");

// Je Frage im Pult geändert: Frage 1 in einem Schritt auflösen, Frage 2 ohne getrennte Zeit starten
{
  const plan = runde({ zeit: true }), weiter = (st, extra = {}) => W.gehe(plan, { ...st, ...extra }, W.naechster(plan, { ...st, ...extra }), { antworten, pidByUid: pid, key: 1 });
  let st = { ...W.neuerStand(), phase: "start" };
  st = weiter(st);                       // 0:show
  ok(st.phase === "show" && st.zwei === null, "je Frage: Start");
  st = weiter(st, { zwei: false });      // Pult schaltet Auflösung für Frage 1 auf einen Schritt
  ok(st.phase === "time" && st.zwei === false, "je Frage: zwei bleibt in der Frage");
  st = weiter(st);
  ok(st.phase === "fast" && st.pp.p2 === 8, "je Frage: Lösung und Schnellste zusammen " + JSON.stringify(st.pp));
  st = weiter(st, { zeitN: false });     // Pult: Frage 2 ohne getrennten Zeitstart
  ok(st.qi === 1 && st.phase === "time" && st.zeitN === null && st.zwei === null, "je Frage: Frage 2 startet mit Zeit, Schalter zurückgesetzt");
  st = weiter(st);
  ok(st.phase === "sol", "je Frage: Frage 2 wieder zwei Schritte wie die Runde");
}
// Runde aus, Frage an: Runde sagt einen Schritt, Pult will für diese Frage zwei
{
  const plan = runde({ zwei: false });
  let st = { ...W.neuerStand(), bi: 0, qi: 0, phase: "time", zwei: true };
  ok(W.naechster(plan, st).phase === "sol", "je Frage überstimmt Runde");
}

// Buzzin: alle Anwesenden falsch, Frage sofort gelöst, nächste Frage alle frei
{
  const plan = [{ block: { typ: "runde" }, fragen: [{ art: "buzzin" }, { art: "buzzin" }] }];
  let st = { ...W.neuerStand(), bi: 0, qi: 0, phase: "buzzed", buzz: { uid: "u1", pid: "p1", t: 1 } };
  st = W.falschGebuzzert(st, ["u1", "u2"]);
  ok(st.phase === "open" && st.locks.u1 && !st.alleGesperrt, "F: einer gesperrt, Buzzer wieder frei");
  st = { ...st, phase: "buzzed", buzz: { uid: "u2", pid: "p2", t: 2 } };
  st = W.falschGebuzzert(st, ["u1", "u2"]);
  ok(st.phase === "solved" && st.buzz === null && st.alleGesperrt && !Object.keys(st.locks).length, "F: alle gesperrt, Frage gelöst " + JSON.stringify(st));
  st = W.gehe(plan, st, W.naechster(plan, st));
  ok(st.qi === 1 && st.phase === "open" && !Object.keys(st.locks).length && !st.alleGesperrt, "nächste Frage: alle frei");
}

console.log(`${n} Prüfungen, ${fehler} Fehler`);
process.exit(fehler ? 1 : 0);
