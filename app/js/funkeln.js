// Funkelnder Hintergrund für das Grundbild der Leinwand (Versuch, Martin 08.12.2026):
// weiche, unscharfe Lichtpunkte in Gold, Orange und hellem Blau, die funkeln und sich langsam um die Bildmitte drehen.
// Gezeichnet statt gefilmt: keine Datei, keine sichtbare Schnittstelle, läuft beliebig lange.

/** Weicher Lichtpunkt als Vorlage, einmal gezeichnet und dann nur noch kopiert (schont den Rechner). */
function punkt(farbe, hart) {
  const c = document.createElement("canvas"); c.width = c.height = 128;
  const g = c.getContext("2d"), r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, `rgba(${farbe},1)`); r.addColorStop(hart ? 0.18 : 0.35, `rgba(${farbe},${hart ? 0.55 : 0.45})`); r.addColorStop(1, `rgba(${farbe},0)`);
  g.fillStyle = r; g.fillRect(0, 0, 128, 128); return c;
}

export function startFunkeln({ anzahl = 150, umlauf = 240000 } = {}) {
  const c = document.createElement("canvas");
  c.setAttribute("aria-hidden", "true");
  c.style.cssText = "position:fixed;inset:0;width:100%;height:100%;z-index:0;pointer-events:none;opacity:0;transition:opacity 2.4s ease-in-out";
  document.body.prepend(c);
  const g = c.getContext("2d");
  const FARBEN = ["255,178,85", "255,142,0", "255,214,140", "170,190,255"];
  const vorlagen = FARBEN.map((f) => [punkt(f, false), punkt(f, true)]);
  // Lichtpunkte in Polarkoordinaten um die Mitte: große, sehr weiche „Bokeh“-Flecken und kleine, hellere Funken
  const teile = Array.from({ length: anzahl }, (_, i) => {
    const gross = i % 4 === 0;
    return {
      r: Math.sqrt(Math.random()) * 0.62, a: Math.random() * Math.PI * 2, eigen: (Math.random() - 0.5) * 0.25,
      s: gross ? 0.05 + Math.random() * 0.09 : 0.006 + Math.random() * 0.022, hell: gross ? 0.10 + Math.random() * 0.14 : 0.35 + Math.random() * 0.5,
      f: 0.4 + Math.random() * 1.6, ph: Math.random() * Math.PI * 2, farbe: Math.random() < 0.75 ? Math.floor(Math.random() * 3) : 3, hart: !gross,
    };
  });
  let w = 0, h = 0, raf = 0, an = false;
  const groesse = () => { const d = Math.min(devicePixelRatio || 1, 1.5); w = c.width = Math.round(innerWidth * d); h = c.height = Math.round(innerHeight * d); };
  groesse(); addEventListener("resize", groesse);

  function bild(t) {
    const cx = w / 2, cy = h / 2, m = Math.max(w, h), dreh = (t / umlauf) * Math.PI * 2;
    // Grund: tiefes Blau, zur Mitte etwas heller
    const bg = g.createRadialGradient(cx, cy, 0, cx, cy, m * 0.7);
    bg.addColorStop(0, "#121a8a"); bg.addColorStop(0.55, "#0a0f5c"); bg.addColorStop(1, "#060945");
    g.globalCompositeOperation = "source-over"; g.fillStyle = bg; g.fillRect(0, 0, w, h);
    g.globalCompositeOperation = "lighter";
    for (const p of teile) {
      const a = p.a + dreh * (1 + p.eigen), x = cx + Math.cos(a) * p.r * m, y = cy + Math.sin(a) * p.r * m * 0.75;
      const fl = 0.5 + 0.5 * Math.sin(t / 1000 * p.f + p.ph), alpha = p.hell * (0.25 + 0.75 * fl * fl);
      const s = p.s * m * (p.hart ? 0.8 + 0.4 * fl : 1);
      g.globalAlpha = alpha; g.drawImage(vorlagen[p.farbe][p.hart ? 1 : 0], x - s, y - s, s * 2, s * 2);
    }
    g.globalAlpha = 1;
  }
  const lauf = (t) => { bild(t); raf = requestAnimationFrame(lauf); };
  const start = () => { if (!raf && an) raf = requestAnimationFrame(lauf); };
  const stop = () => { cancelAnimationFrame(raf); raf = 0; };
  document.addEventListener("visibilitychange", () => (document.hidden ? stop() : start()));
  return {
    /** Ein- oder ausblenden (weich); ausgeblendet steht das Zeichnen still. */
    zeige(v) {
      if (v === an) return; an = v; c.style.opacity = v ? "1" : "0";
      if (v) start(); else setTimeout(() => { if (!an) stop(); }, 2600);
    },
  };
}
