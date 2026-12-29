// Funkelnder Hintergrund für das Grundbild der Leinwand, nachgebaut nach „Sparkling Blue Background“ (01 Trailer/10 Intermezzo):
// tiefes Dunkelblau, ein waagerechtes blaues Lichtband durch die Mitte, viele winzige hellblaue Pünktchen und
// einzelne große, weiche, durchsichtige Lichtflecken. Alles dreht sich ganz langsam um die Bildmitte.
// Gezeichnet statt gefilmt: keine Datei, keine sichtbare Schnittstelle, läuft beliebig lange.

/** Weicher Lichtpunkt als Vorlage, einmal gezeichnet und dann nur noch kopiert (schont den Rechner). */
function vorlage(farbe, art) {
  const c = document.createElement("canvas"); c.width = c.height = 128;
  const g = c.getContext("2d"), r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  if (art === "fleck") {
    // Bokeh: fast gleichmäßig gefüllte Scheibe mit weichem Rand
    r.addColorStop(0, `rgba(${farbe},.55)`); r.addColorStop(0.62, `rgba(${farbe},.5)`); r.addColorStop(0.8, `rgba(${farbe},.28)`); r.addColorStop(1, `rgba(${farbe},0)`);
  } else {
    // Pünktchen: heller Kern, kurzer Schein
    r.addColorStop(0, `rgba(${farbe},1)`); r.addColorStop(0.22, `rgba(${farbe},.75)`); r.addColorStop(0.5, `rgba(${farbe},.12)`); r.addColorStop(1, `rgba(${farbe},0)`);
  }
  g.fillStyle = r; g.fillRect(0, 0, 128, 128); return c;
}

/** Zufall mit Häufung zur Mitte (Summe zweier Gleichverteilungen). */
const mittig = () => (Math.random() + Math.random()) / 2;

export function startFunkeln({ punkte = 420, flecken = 9, umlauf = 300000 } = {}) {
  const c = document.createElement("canvas");
  c.setAttribute("aria-hidden", "true");
  c.style.cssText = "position:fixed;inset:0;width:100%;height:100%;z-index:0;pointer-events:none;opacity:0;transition:opacity 2.4s ease-in-out";
  document.body.prepend(c);
  const g = c.getContext("2d");
  const PUNKT = [vorlage("200,215,255", "punkt"), vorlage("150,180,255", "punkt"), vorlage("235,240,255", "punkt")];
  const FLECK = [vorlage("70,110,235", "fleck"), vorlage("95,140,255", "fleck"), vorlage("215,225,255", "fleck")];
  // Polarkoordinaten um die Mitte; die Pünktchen sammeln sich etwas um die Mitte und rechts davon wie im Vorbild
  const teile = [
    ...Array.from({ length: punkte }, () => ({
      r: Math.min(0.75, Math.abs(mittig() - 0.5) * 1.6 + Math.random() * 0.12), a: Math.random() * Math.PI * 2, eigen: (Math.random() - 0.5) * 0.3,
      s: 0.0011 + Math.random() ** 2.5 * 0.0028, hell: 0.45 + Math.random() * 0.55, f: 0.5 + Math.random() * 2.2, ph: Math.random() * 6.3,
      v: PUNKT[Math.random() < 0.15 ? 2 : Math.random() < 0.6 ? 0 : 1], fleck: false,
    })),
    ...Array.from({ length: flecken }, (_, i) => ({
      r: 0.25 + Math.random() * 0.45, a: Math.random() * Math.PI * 2, eigen: (Math.random() - 0.5) * 0.5,
      s: 0.012 + Math.random() * 0.02, hell: 0.25 + Math.random() * 0.3, f: 0.08 + Math.random() * 0.15, ph: Math.random() * 6.3,
      v: FLECK[i % 4 === 3 ? 2 : i % 2], fleck: true,
    })),
  ];
  let w = 0, h = 0, raf = 0, an = false, blau = false;
  const groesse = () => { const d = Math.min(devicePixelRatio || 1, 1.5); w = c.width = Math.round(innerWidth * d); h = c.height = Math.round(innerHeight * d); };
  groesse(); addEventListener("resize", groesse);

  function grund() {
    const cx = w / 2, cy = h / 2, m = Math.max(w, h);
    g.globalCompositeOperation = "source-over";
    if (blau) {
      // Fragenbild am Handy (29.12.2026): durchgehend Blau, keine schwarzen Ecken
      const b = g.createRadialGradient(cx, cy * 0.7, 0, cx, cy * 0.7, m * 0.75);
      b.addColorStop(0, "#171C92"); b.addColorStop(0.5, "#10146F"); b.addColorStop(1, "#0A0D55");
      g.fillStyle = b; g.fillRect(0, 0, w, h); return;
    }
    g.fillStyle = "#03041f"; g.fillRect(0, 0, w, h);
    // großer blauer Schein, links der Mitte etwas kräftiger
    let r = g.createRadialGradient(cx * 0.8, cy * 0.85, 0, cx * 0.8, cy * 0.85, m * 0.62);
    r.addColorStop(0, "rgba(34,38,170,.75)"); r.addColorStop(0.45, "rgba(18,22,115,.5)"); r.addColorStop(1, "rgba(3,4,31,0)");
    g.fillStyle = r; g.fillRect(0, 0, w, h);
    // waagerechtes Lichtband (gestauchter Kreis)
    g.save(); g.translate(cx * 0.75, cy * 0.9); g.scale(1, 0.2);
    r = g.createRadialGradient(0, 0, 0, 0, 0, m * 0.55);
    r.addColorStop(0, "rgba(60,70,240,.4)"); r.addColorStop(0.5, "rgba(40,45,200,.2)"); r.addColorStop(1, "rgba(40,40,200,0)");
    g.fillStyle = r; g.fillRect(-m, -m * 3, m * 2, m * 6); g.restore();
    // dunkle Ecken
    r = g.createRadialGradient(cx * 0.85, cy, m * 0.22, cx * 0.85, cy, m * 0.7);
    r.addColorStop(0, "rgba(0,0,10,0)"); r.addColorStop(1, "rgba(0,0,10,.85)");
    g.fillStyle = r; g.fillRect(0, 0, w, h);
  }

  function bild(t) {
    grund();
    const cx = w / 2, cy = h / 2, m = Math.max(w, h), dreh = (t / umlauf) * Math.PI * 2;
    g.globalCompositeOperation = "lighter";
    for (const p of teile) {
      const a = p.a + dreh * (1 + p.eigen), x = cx + Math.cos(a) * p.r * m, y = cy + Math.sin(a) * p.r * m * 0.6;
      const fl = 0.5 + 0.5 * Math.sin(t / 1000 * p.f + p.ph);
      const alpha = p.fleck ? p.hell * (0.35 + 0.65 * fl) : p.hell * (0.3 + 0.7 * fl * fl);
      const s = p.s * m * (p.fleck ? 1 : 2.2);
      g.globalAlpha = alpha; g.drawImage(p.v, x - s, y - s, s * 2, s * 2);
    }
    g.globalAlpha = 1;
  }
  const lauf = (t) => { bild(t); raf = requestAnimationFrame(lauf); };
  const start = () => { if (!raf && an) raf = requestAnimationFrame(lauf); };
  const stop = () => { cancelAnimationFrame(raf); raf = 0; };
  document.addEventListener("visibilitychange", () => (document.hidden ? stop() : start()));
  return {
    /** Ein- oder ausblenden (weich); ausgeblendet steht das Zeichnen still. hell: blauer Grund ohne dunkle Ecken. */
    zeige(v, hell = false) {
      if (v) blau = hell;   // beim Ausblenden bleibt der Grund, wie er war
      if (v === an) return; an = v; c.style.opacity = v ? "1" : "0";
      if (v) start(); else setTimeout(() => { if (!an) stop(); }, 2600);
    },
    /** Nur für Tests: ein Standbild zum Zeitpunkt t (ms). */
    bild,
  };
}
