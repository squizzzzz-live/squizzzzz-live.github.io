// Spielerei in der Lounge (Martin, 13.12.2026): wo der Finger den Bildschirm berührt oder wischt, wachsen
// ein paar orange Fäden aus dem Punkt und verblassen nach etwa zwei Sekunden. Nur auf dem eigenen Handy,
// ohne Datenbank. Bei „Bewegung reduzieren“ bleibt es still.
export function startBeruehrung() {
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const c = document.createElement("canvas");
  c.setAttribute("aria-hidden", "true");
  Object.assign(c.style, { position: "fixed", inset: "0", width: "100%", height: "100%", zIndex: "1", pointerEvents: "none" });
  document.body.append(c);
  const x = c.getContext("2d"), zufall = (a, b) => a + Math.random() * (b - a);
  let w = 0, h = 0, raf = 0, an = false, zuletzt = 0, faeden = [];
  const size = () => { const dpr = Math.min(2, devicePixelRatio || 1); w = innerWidth; h = innerHeight; c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); x.setTransform(dpr, 0, 0, dpr, 0, 0); };
  size(); addEventListener("resize", size);

  function spross(px, py, n) {
    const jetzt = performance.now();
    for (let i = 0; i < n; i++) {
      faeden.push({ px, py, geb: jetzt + i * 60, dauer: zufall(1600, 2400), winkel: zufall(0, Math.PI * 2), lang: zufall(70, 170),
        biege: zufall(-1.6, 1.6), wellen: zufall(1.5, 3.5), amp: zufall(4, 12), breite: Math.random() < 0.3 ? 2.2 : 1.2 });
    }
    if (faeden.length > 90) faeden = faeden.slice(-90);
    if (!raf) raf = requestAnimationFrame(frame);
  }
  function frame(t) {
    x.clearRect(0, 0, w, h);
    x.globalCompositeOperation = "lighter"; x.lineCap = "round";
    faeden = faeden.filter((f) => t - f.geb < f.dauer);
    for (const f of faeden) {
      const k = (t - f.geb) / f.dauer; if (k < 0) continue;
      const wachs = Math.min(1, k / 0.35), alpha = k < 0.35 ? 1 : 1 - (k - 0.35) / 0.65;
      const L = f.lang * (1 - Math.pow(1 - wachs, 3));
      x.beginPath();
      for (let s = 0; s <= 30; s++) {
        const u = (s / 30) * L, a = f.winkel + f.biege * (u / 200);
        const quer = f.amp * Math.sin((u / f.lang) * Math.PI * f.wellen) * (u / (f.lang || 1));
        const px = f.px + Math.cos(a) * u - Math.sin(a) * quer, py = f.py + Math.sin(a) * u + Math.cos(a) * quer;
        s ? x.lineTo(px, py) : x.moveTo(px, py);
      }
      x.strokeStyle = `rgba(255,120,0,${alpha * 0.16})`; x.lineWidth = f.breite * 8; x.stroke();
      x.strokeStyle = `rgba(255,150,20,${alpha * 0.9})`; x.lineWidth = f.breite; x.stroke();
    }
    x.globalCompositeOperation = "source-over";
    raf = faeden.length ? requestAnimationFrame(frame) : 0;
  }
  const tipp = (e) => { if (!an || still) return; zuletzt = performance.now(); spross(e.clientX, e.clientY, 4); };
  const wisch = (e) => { if (!an || still || !(e.buttons || e.pointerType === "touch")) return; const j = performance.now(); if (j - zuletzt < 70) return; zuletzt = j; spross(e.clientX, e.clientY, 1); };
  addEventListener("pointerdown", tipp, { passive: true });
  addEventListener("pointermove", wisch, { passive: true });
  return { an: (v) => { an = !!v; if (!an && faeden.length) { faeden = []; x.clearRect(0, 0, w, h); } } };
}
