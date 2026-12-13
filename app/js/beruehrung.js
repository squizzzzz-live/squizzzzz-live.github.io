// Spielerei in der Lounge (Martin, 13.12.2026): Wo der Finger den Bildschirm berührt, entstehen leuchtende Linien
// wie auf der Leinwand (linien.js): weich geschwungen, mit Schein, Kern und langsam wandernden Wellen.
// Jede Linie läuft durch den Druckpunkt und wächst von dort nach beiden Seiten bis über die Bildschirmränder,
// lebt ein paar Sekunden und verblasst. Sie liegen hinter allem Eingeblendeten (#screen hat z-index 1).
// Nur auf dem eigenen Handy, ohne Datenbank. Bei „Bewegung reduzieren“ bleibt es still.
export function startBeruehrung() {
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const c = document.createElement("canvas");
  c.setAttribute("aria-hidden", "true");
  Object.assign(c.style, { position: "fixed", inset: "0", width: "100%", height: "100%", zIndex: "0", pointerEvents: "none" });
  document.body.prepend(c);
  const x = c.getContext("2d"), zufall = (a, b) => a + Math.random() * (b - a);
  const sanft = (k) => (k <= 0 ? 0 : k >= 1 ? 1 : k * k * (3 - 2 * k));
  let w = 0, h = 0, raf = 0, an = false, zuletzt = 0, linien = [];
  const size = () => { const dpr = Math.min(2, devicePixelRatio || 1); w = innerWidth; h = innerHeight; c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); x.setTransform(dpr, 0, 0, dpr, 0, 0); };
  size(); addEventListener("resize", size);

  // Linien eines Drucks: ein lockeres Bündel um eine Grundrichtung, jede mit eigener Welle
  function spross(px, py, n) {
    const jetzt = performance.now(), grund = zufall(0, Math.PI);
    for (let i = 0; i < n; i++) {
      linien.push({ px, py, geb: jetzt + i * 140, wachsen: zufall(900, 1400), leben: zufall(1400, 2600), vergehen: zufall(1200, 1800),
        winkel: grund + zufall(-0.35, 0.35), amp: zufall(0.03, 0.07), frq: zufall(1.2, 3), frq2: zufall(0.4, 1.1),
        ph: zufall(0, 6.3), tempo: zufall(0.0004, 0.0009) * (Math.random() < 0.5 ? -1 : 1),
        breite: Math.random() < 0.35 ? 2.4 : 1.3, hell: zufall(0.45, 0.9) });
    }
    if (linien.length > 40) linien = linien.slice(-40);
    if (!raf) raf = requestAnimationFrame(frame);
  }
  function frame(t) {
    x.clearRect(0, 0, w, h);
    x.globalCompositeOperation = "lighter"; x.lineCap = "round";
    const lang = Math.hypot(w, h) * 2.1;   // reicht vom Druckpunkt aus in jede Richtung über den Rand
    linien = linien.filter((l) => t - l.geb < l.wachsen + l.leben + l.vergehen);
    for (const l of linien) {
      const alter = t - l.geb; if (alter < 0) continue;
      const bis = sanft(alter / l.wachsen), ab = sanft((alter - l.wachsen - l.leben) / l.vergehen);
      const alpha = l.hell * Math.min(sanft(alter / (l.wachsen * 0.5)), 1 - ab);
      if (alpha <= 0.01) continue;
      const cs = Math.cos(l.winkel), sn = Math.sin(l.winkel), A = l.amp * h;
      const welle = (u) => { const q = (u / lang) * Math.PI * 2; return A * Math.sin(q * l.frq + l.ph + t * l.tempo) + A * 0.6 * Math.sin(q * l.frq2 - t * l.tempo * 0.7 + l.ph * 2); };
      const v0 = welle(0), halb = (lang / 2) * (1 - Math.pow(1 - bis, 2));   // wächst vom Druckpunkt nach beiden Seiten
      x.beginPath();
      const schritte = 160;
      for (let s = 0; s <= schritte; s++) {
        const u = -halb + (2 * halb * s) / schritte, v = welle(u) - v0;   // die Linie geht genau durch den Druckpunkt
        const qx = l.px + u * cs - v * sn, qy = l.py + u * sn + v * cs;
        s ? x.lineTo(qx, qy) : x.moveTo(qx, qy);
      }
      const g = 120 + Math.round(l.hell * 55);
      x.strokeStyle = `rgba(255,${g - 40},0,${alpha * 0.14})`; x.lineWidth = l.breite * 9; x.stroke();   // Schein
      x.strokeStyle = `rgba(255,${g - 20},10,${alpha * 0.24})`; x.lineWidth = l.breite * 3.5; x.stroke();
      x.strokeStyle = `rgba(255,${g + 25},50,${alpha * 0.9})`; x.lineWidth = l.breite; x.stroke();      // Kern
    }
    x.globalCompositeOperation = "source-over";
    raf = linien.length ? requestAnimationFrame(frame) : 0;
  }
  // Tippen: ein Bündel aus drei Linien; Wischen: höchstens alle 400 ms eine weitere Linie
  const tipp = (e) => { if (!an || still) return; zuletzt = performance.now(); spross(e.clientX, e.clientY, 3); };
  const wisch = (e) => { if (!an || still || !(e.buttons || e.pointerType === "touch")) return; const j = performance.now(); if (j - zuletzt < 400) return; zuletzt = j; spross(e.clientX, e.clientY, 1); };
  addEventListener("pointerdown", tipp, { passive: true });
  addEventListener("pointermove", wisch, { passive: true });
  return { an: (v) => { an = !!v; if (!an && linien.length) { linien = []; x.clearRect(0, 0, w, h); } } };
}
