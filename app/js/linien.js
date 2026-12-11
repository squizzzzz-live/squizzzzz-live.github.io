// Leinwand-Hintergrund: leuchtende Linien in SQUIZZZzZ-Orange, die ständig in Bewegung sind.
// Die Linien laufen als Bündel quer über das Bild, leicht ansteigend (wie die Lichtlinien des Pults).
// Jede Linie wächst von einem Ende her, lebt eine Weile, zieht sich wieder zurück und verblasst; dann entsteht im Bündel eine neue.
// Das Bündel schwenkt langsam hin und her und hebt und senkt sich, jede Linie dreht sich zusätzlich ein wenig für sich.
// Genutzt von Leinwand und Handy (Einlass). Rücksicht: „Bewegung reduzieren“ → stehendes Bild; pausiert, wenn das Fenster nicht sichtbar ist.

// Mit „ruhe“ (ms, [von, bis]) wird es sparsam: Nach jeder Linie bleibt ihr Platz eine Weile leer, so sind mal keine, mal eine, mal zwei zu sehen
// (Grundbild der Leinwand). „streu“: wie weit die Linien um die Bündelmitte verteilt sind (Anteil der Höhe).
// „ruhig“: Linien wandern und drehen kaum, die Welle zieht langsamer. „weich“ (px): Schein als Gaußscher Weichzeichner
// entlang der Linie statt breiter, heller Striche; die Linie selbst ist dann zart (Goldfäden im Grundbild, Martin 11.12.2026).
export function startLinien({ anzahl = 8, schwenk = 0.3, periode = 70000, ruhe = null, streu = 0.12, ruhig = false, weich = 0 } = {}) {
  const c = document.createElement("canvas");
  c.setAttribute("aria-hidden", "true");
  Object.assign(c.style, { position: "fixed", inset: "0", width: "100%", height: "100%", zIndex: "0", pointerEvents: "none" });
  document.body.prepend(c);
  const x = c.getContext("2d");
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const zufall = (a, b) => a + Math.random() * (b - a);
  const sanft = (k) => (k <= 0 ? 0 : k >= 1 ? 1 : k * k * (3 - 2 * k));
  let w = 0, h = 0, dpr = 1, raf = 0, last = 0, t = 0;

  function size() {
    dpr = Math.min(1.5, devicePixelRatio || 1);
    w = innerWidth; h = innerHeight;
    c.width = Math.round(w * dpr); c.height = Math.round(h * dpr);
    x.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  // Eine Linie: Wellenform quer über das Bild, mit eigenem Lebenslauf (wachsen, leben, vergehen).
  function neu(jetzt, versatz = 0) {
    const leben = zufall(16000, 30000);
    return {
      geb: jetzt + versatz, wachsen: zufall(3500, 6000), leben, vergehen: zufall(3500, 6000),
      winkel: zufall(-0.1, 0.1), dreh: zufall(-1, 1) * (ruhig ? 0.0000008 : 0.000004),   // Abweichung vom Bündel, eigene Drehung (rad/ms)
      abstand: zufall(-streu, streu),                                      // Versatz zur Bündelmitte, Anteil der Höhe
      amp: zufall(0.025, 0.07) * (ruhig ? 0.7 : 1), frq: zufall(1.2, 3.2) * (ruhig ? 0.7 : 1), frq2: zufall(0.4, 1.1),
      ph: zufall(0, 6.3), tempo: zufall(0.00015, 0.0004) * (ruhig ? 0.35 : 1) * (Math.random() < 0.5 ? -1 : 1),
      breite: Math.random() < 0.35 ? 2.4 : 1.3, hell: zufall(0.35, 0.85), vonLinks: Math.random() < 0.5,
    };
  }
  let linien = [...Array(anzahl)].map((_, i) => {
    const l = neu(0, 0);
    if (still) { l.geb = -l.wachsen - 1; return l; }
    if (ruhe) { l.geb = zufall(500, 2500) + i * zufall(6000, 14000); return l; }   // sparsam: eine nach der anderen
    l.geb = i === 0 ? 0 : -zufall(0, l.wachsen + l.leben) * 0.8 + i * 900; // beim Start schon verteilt, einige wachsen gerade
    return l;
  });

  function zeichne() {
    x.clearRect(0, 0, w, h);
    x.globalCompositeOperation = "lighter";
    const lang = Math.hypot(w, h) * 1.15;
    const buendel = -0.17 + schwenk * Math.sin((t / periode) * Math.PI * 2), mx = w / 2, my = h * (0.58 + (ruhig ? 0.015 : 0.07) * Math.sin(t / 41000));
    for (let i = 0; i < linien.length; i++) {
      const l = linien[i], alter = t - l.geb;
      if (alter < 0) continue;
      const ende = l.wachsen + l.leben + l.vergehen;
      if (alter > ende && !still) { linien[i] = neu(t, ruhe ? zufall(...ruhe) : zufall(300, 2500)); continue; }
      // Sichtbarer Abschnitt: wächst von 0 bis 1, zieht sich am Ende zur anderen Seite zurück
      const bis = still ? 1 : sanft(alter / l.wachsen);
      const ab = still ? 0 : sanft((alter - l.wachsen - l.leben) / l.vergehen);
      const alpha = l.hell * (still ? 1 : Math.min(sanft(alter / (l.wachsen * 0.6)), 1 - ab * 0.85));
      if (bis - ab < 0.002 || alpha <= 0.01) continue;
      const wi = buendel + l.winkel + l.dreh * alter, cs = Math.cos(wi), sn = Math.sin(wi);
      const A = l.amp * h, v0 = l.abstand * h;
      x.beginPath();
      const schritte = 140;
      for (let s = 0; s <= schritte; s++) {
        let k = ab + (bis - ab) * (s / schritte);
        if (!l.vonLinks) k = 1 - k;
        const u = (k - 0.5) * lang, q = u / lang * Math.PI * 2;
        const v = v0 + A * Math.sin(q * l.frq + l.ph + t * l.tempo) + A * 0.6 * Math.sin(q * l.frq2 - t * l.tempo * 0.7 + l.ph * 2);
        const px = mx + u * cs - v * sn, py = my + u * sn + v * cs;
        s ? x.lineTo(px, py) : x.moveTo(px, py);
      }
      const g = 120 + Math.round(l.hell * 55);
      x.lineCap = "round";
      if (weich) {
        // Weicher Schein: zweimal derselbe zarte Strich, jeweils mit Gaußscher Unschärfe (Schatten ohne Versatz)
        x.shadowOffsetX = x.shadowOffsetY = 0;
        x.shadowColor = `rgba(255,${g - 40},0,${alpha * 0.9})`;
        x.shadowBlur = weich * dpr; x.strokeStyle = `rgba(255,${g - 30},0,${alpha * 0.16})`; x.lineWidth = l.breite * 7; x.stroke();
        x.shadowBlur = weich * dpr * 0.45; x.strokeStyle = `rgba(255,${g - 10},20,${alpha * 0.2})`; x.lineWidth = l.breite * 2.5; x.stroke();
        x.shadowBlur = weich * dpr * 0.15; x.strokeStyle = `rgba(255,${g + 20},70,${alpha * 0.32})`; x.lineWidth = l.breite * 0.8; x.stroke();
        x.shadowBlur = 0; x.shadowColor = "transparent";
        continue;
      }
      x.strokeStyle = `rgba(255,${g - 40},0,${alpha * 0.14})`; x.lineWidth = l.breite * 9; x.stroke();  // Schein
      x.strokeStyle = `rgba(255,${g - 20},10,${alpha * 0.24})`; x.lineWidth = l.breite * 3.5; x.stroke();
      x.strokeStyle = `rgba(255,${g + 25},50,${alpha * 0.9})`; x.lineWidth = l.breite; x.stroke();                   // Kern
    }
    x.globalCompositeOperation = "source-over";
  }

  function frame(now) {
    t += last ? Math.min(100, now - last) : 0; last = now;
    zeichne();
    raf = requestAnimationFrame(frame);
  }
  function start() { if (!raf && !still) { last = 0; raf = requestAnimationFrame(frame); } }
  function stop() { cancelAnimationFrame(raf); raf = 0; }

  size(); zeichne();
  addEventListener("resize", () => { size(); zeichne(); });
  document.addEventListener("visibilitychange", () => (document.hidden || !an ? stop() : start()));
  start();
  // Ein- und ausblenden (Handy: nur auf dem Einlass-Bildschirm); ausgeblendet ruht die Animation
  let an = true;
  // Weich ein- und ausblenden; ausgeblendet ruht das Zeichnen
  c.style.transition = "opacity 2.4s ease-in-out";
  function zeige(v, dauer = 2400) {
    if (v === an) return; an = v; c.style.transition = `opacity ${dauer}ms ease-in-out`;
    if (v) { c.style.display = ""; requestAnimationFrame(() => { if (an) c.style.opacity = "1"; }); if (!document.hidden) start(); }
    else { c.style.opacity = "0"; setTimeout(() => { if (!an) { c.style.display = "none"; stop(); } }, dauer + 100); }
  }
  return { start, stop, zeige };
}
