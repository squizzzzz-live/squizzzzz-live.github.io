// Handy allein, ohne Pult: der öffentliche Stand wird direkt in die nachgebaute Datenbank geschrieben.
// Prüft Bildfragen (Titel mit Fragenummer, Bildkarte mit Kopfzeile und Countdown, Antippen führt zu den Antworten, kein Zurück)
// und die Auflösung. Nur Platzhalter, keine Quizinhalte.
const { chromium } = require('playwright'), B = process.env.SQZ_BASIS || 'http://localhost:8770';
let n = 0, bad = 0; const ok = (name, c, info = '') => { n++; if (!c) { bad++; console.log('FEHLER', name, String(info).slice(0, 300)); } };
// Ein kleines Platzhalterbild (2×2 Pixel, PNG)
const BILD = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFklEQVR42mP8z8DwnwEIGBkYGBgYAAAvRAP9cVaCzQAAAABJRU5ErkJggg==';

(async () => {
  const br = await chromium.launch(), ctx = await br.newContext(), errs = [];
  const regie = await ctx.newPage(); await regie.goto(B + '/version.json');
  const h = await ctx.newPage(); await h.setViewportSize({ width: 375, height: 812 }); h.on('pageerror', (e) => errs.push(e.message));
  // Datenbank schreiben: Stand wird mit dem bisherigen zusammengeführt
  const schreib = (patch) => regie.evaluate((pt) => { const db = JSON.parse(localStorage.getItem('fakedb') || '{}'); db.live = db.live || {}; db.live.HAND = { ...(db.live.HAND || {}), ...pt }; localStorage.setItem('fakedb', JSON.stringify(db)); }, patch);
  const pub = (p) => schreib({ public: { v: 1, abend: 'Test', foyer: { gruss: '', lauftext: '' }, ...p } });
  const text = () => h.innerText('body');
  const warte = (t, ms = 6000) => h.waitForFunction((x) => document.body.innerText.includes(x), t, { timeout: ms }).then(() => true, () => false);
  await regie.evaluate(() => localStorage.clear());
  await schreib({ roster: { p1: { name: 'Anna', team: 't1' }, p2: { name: 'Ben', team: 't1' } }, teams: { t1: { name: 'Team Orange', farbe: '#FF8000' } }, claims: {} });
  await pub({ phase: 'foyer', state: null });
  // Begrüßung beim Öffnen: Linien entstehen, nach 5 s „Willkommen bei SQUIZZZzZ“, nach 10 s blendet sie in 4 s zur Namenswahl über
  await h.goto(B + '/app/handy/?g=HAND');
  ok('Begrüßung: Linien zuerst', (await h.locator('#intro canvas').count()) === 1 && !(await h.locator('#intro.text').count()));
  await h.waitForTimeout(3000); await h.screenshot({ path: `${__dirname}/shots/handy-0a-linien.png` }); ok('Begrüßung: nach 3 s noch Linien', !(await h.locator('#intro.text').count()));
  ok('Begrüßung: dann Willkommen', await h.waitForSelector('#intro.text', { timeout: 4000 }).then(() => true, () => false));
  await h.waitForTimeout(1500); await h.screenshot({ path: `${__dirname}/shots/handy-0b-willkommen.png` });
  { const b = await h.locator('#intro .iw').boundingBox(); ok('Begrüßung: Schriftzug in der Mitte', b && Math.abs(b.y + b.height / 2 - 406) < 30, JSON.stringify(b)); }
  ok('Begrüßung: danach Namenswahl', await h.waitForSelector('#intro', { state: 'detached', timeout: 9000 }).then(() => true, () => false) && await warte('Wähl Deinen Namen aus'));
  ok('Namenswahl: misterQ statt Host', (await text()).includes('Sag es misterQ.') && !(await text()).includes('Host'), await text());
  await h.click('.name:has-text("Anna")'); ok('Foyer', await warte('Hallo Anna!'));

  // Bildfrage, gesperrt: Titel der Runde und Fragenummer, kein Bild, keine Antworten
  const q = { id: 'r1-q1', idx: 0, count: 5, art: 'multiplechoice', text: 'Platzhalter Bildfrage', antworten: ['Ah', 'Be', 'Ce', 'De'], einheit: '', bild: true };
  await schreib({ bilder: { 'r1-q1': BILD } });
  await pub({ phase: 'frage', runde: { titel: 'Bildrunde' }, q, dauer: 20, state: 'show' });
  ok('gesperrt: Titel mit Fragenummer', await warte('Frage 1 von 5') && (await text()).includes('Bildrunde') && (await h.locator('.fnr').count()) === 1 && (await h.locator('[data-wert]').count()) === 0, await text());
  await h.screenshot({ path: `${__dirname}/shots/handy-1-bildtitel.png` });
  // Mit Titelbild der Runde: statt des Titels steht das Bild da, die Fragenummer bleibt
  await schreib({ bilder: { 'r1-q1': BILD, t1: BILD } });
  await pub({ phase: 'frage', runde: { titel: 'Bildrunde', titelbild: 't1' }, q, dauer: 20, state: 'show' });
  ok('gesperrt: Titelbild statt Titel', await h.waitForSelector('img.tvoll', { timeout: 5000 }).then(() => true, () => false) && (await h.locator('.fnr').count()) === 1, await text());
  await h.screenshot({ path: `${__dirname}/shots/handy-1b-titelbild.png` });
  { const r = await h.locator('img.tvoll').boundingBox(); ok('Titelbild füllt den Bildschirm', r && r.x === 0 && r.y === 0 && r.width === 375 && r.height === 812, JSON.stringify(r)); }

  // Freigegeben: Bildkarte mit Kopfzeile, Spielname, Fragenummer, Zeit und Knopf, dahinter das Funkeln, nichts Schwarzes; keine Antworten
  await pub({ phase: 'frage', runde: { titel: 'Bildrunde' }, q, dauer: 20, state: 'open' });
  ok('Bildkarte', await h.waitForSelector('.bildkarte .vbild img', { timeout: 6000 }).then(() => true, () => false) && (await h.locator('[data-wert]').count()) === 0);
  ok('Bildkarte: Kopfzeile, Name, Nummer, Knopf', (await h.locator('.hk .klogo, .hk .logo').count()) >= 1 && (await h.innerText('.bkopf h1')) === 'Bildrunde' && (await h.innerText('.bkopf .pos')) === 'Frage 1 von 5' && (await h.innerText('.bildkarte > .prim')) === 'Antippen für die Antworten', await text());
  ok('Bildkarte: nichts Schwarzes', await h.evaluate(() => [document.body, ...document.querySelectorAll('.bildkarte, .bildkarte *')].every((e) => getComputedStyle(e).backgroundColor !== 'rgb(0, 0, 0)')));
  ok('Countdown in der Bildkarte', (await h.locator('.zeit #balken').count()) === 1 && /\d+ s/.test(await h.innerText('#sek')));
  const box = await h.locator('.vbild img').boundingBox(); ok('Bild füllt die Breite', box && box.width >= 338, JSON.stringify(box));
  ok('Bildkarte passt auf den Bildschirm', await h.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.documentElement.scrollHeight <= innerHeight));
  await h.setViewportSize({ width: 375, height: 553 });
  ok('Bildkarte auf kurzem Handy: Knopf sichtbar, kein Rollen', await h.evaluate(() => { const k = document.querySelector('.bildkarte > .prim').getBoundingClientRect(), b = document.querySelector('.vbild').getBoundingClientRect(); return k.bottom <= innerHeight && b.height > 200 && b.bottom <= k.top && document.documentElement.scrollHeight <= innerHeight; }));
  await h.screenshot({ path: `${__dirname}/shots/handy-2b-kurz.png` });
  await h.setViewportSize({ width: 740, height: 330 });
  ok('Bildkarte quer: Bild groß, Knopf sichtbar', await h.evaluate(() => { const k = document.querySelector('.bildkarte > .prim').getBoundingClientRect(), b = document.querySelector('.vbild').getBoundingClientRect(); return b.height > 240 && k.bottom <= innerHeight && k.left >= b.right && document.documentElement.scrollHeight <= innerHeight; }));
  await h.screenshot({ path: `${__dirname}/shots/handy-2c-quer.png` }); await h.setViewportSize({ width: 375, height: 812 });
  await h.screenshot({ path: `${__dirname}/shots/handy-2-bildkarte.png` });

  // Antippen: Antworten mit Fragetext, ohne Bild; nach Neuladen kein Zurück zum Bild
  ok('Doppeltipp schickt keine Antwort ab', await h.evaluate(() => { document.querySelector('.bildkarte > .prim').click(); const a = document.querySelector('[data-wert]'); a.click(); return !a.disabled; })); ok('Antworten nach Antippen', await warte('Platzhalter Bildfrage') && (await h.locator('[data-wert]').count()) === 4 && (await h.locator('.qb, .vbild').count()) === 0);
  await h.reload(); await warte('Antworten!'); ok('kein Zurück zum Bild', (await h.locator('.vbild').count()) === 0 && (await h.locator('[data-wert]').count()) === 4);
  await h.screenshot({ path: `${__dirname}/shots/handy-3-antworten.png` });
  await h.click('[data-wert=B]'); ok('Antwort abgeschickt, neutrales Symbol', await warte('Antwort ist abgeschickt') && !(await h.locator('.bigi.gut').count()));
  ok('Antwort nicht änderbar', (await h.locator('[data-wert]').count()) === 0);

  // Auflösung luftig: Ergebnis als Gruppe, deutlich Abstand zur Lösung
  await pub({ phase: 'frage', runde: { titel: 'Bildrunde' }, q, dauer: 20, state: 'reveal', reveal: { key: 1, loesung: 'Be', zusatz: '' } });
  ok('Richtig', await warte('Richtig!'));
  const abst = await h.evaluate(() => document.querySelector('.loes').getBoundingClientRect().top - document.querySelector('.ergebnis').getBoundingClientRect().bottom);
  ok('Abstand Ergebnis zu Lösung', abst >= 36, abst);
  await h.screenshot({ path: `${__dirname}/shots/handy-4-aufloesung.png` });

  // Frage ohne Bild bleibt wie bisher: gesperrt mit Text und Feldern
  const q2 = { ...q, id: 'r1-q2', idx: 1, bild: false, text: 'Platzhalter ohne Bild' };
  await pub({ phase: 'frage', runde: { titel: 'Bildrunde' }, q: q2, dauer: 20, state: 'show' });
  ok('ohne Bild wie bisher', await warte('noch gesperrt') && (await h.locator('[data-wert]').count()) === 4 && (await h.locator('.fnr').count()) === 0);

  // Bild noch unterwegs („kommt“): Handy wartet und fragt nicht zu früh; sobald das Pult „true“ meldet, steht es da
  const q4 = { ...q, id: 'r1-q4', idx: 3, bild: 'kommt' };
  await pub({ phase: 'frage', runde: { titel: 'Bildrunde' }, q: q4, dauer: 20, state: 'open' });
  ok('Bild kommt: lädt', await warte('Bild lädt') && (await h.locator('[data-wert]').count()) === 0, await text());
  await schreib({ bilder: { 'r1-q1': BILD, t1: BILD, 'r1-q4': BILD } });
  await pub({ phase: 'frage', runde: { titel: 'Bildrunde' }, q: { ...q4, bild: true }, dauer: 20, state: 'open' });
  ok('Bild kommt: danach da', await h.waitForSelector('.vbild img', { timeout: 5000 }).then(() => true, () => false), await text());

  // Bildfrage, deren Bild fehlt: Antworten wie ohne Bild statt leerer Karte
  const q3 = { ...q, id: 'r1-q3', idx: 2 };
  await pub({ phase: 'frage', runde: { titel: 'Bildrunde' }, q: q3, dauer: 20, state: 'open' });
  ok('Bild fehlt: Antworten', await warte('Antworten!') && (await h.locator('[data-wert]').count()) === 4 && (await h.locator('.vbild').count()) === 0, await text());

  // Buzzin: „Keiner wusste es“ mit Abstand zur Lösung
  await pub({ phase: 'frage', runde: { titel: 'Dalli' }, q: { id: 'r2-q1', idx: 0, count: 3, art: 'buzzin', text: '', antworten: [], einheit: '', bild: false }, state: 'solved', buzzId: 'b1', locks: {}, reveal: { loesung: 'Platzhalterlösung', zusatz: '' } });
  ok('Keiner wusste es', await warte('Keiner wusste es'));
  const abst2 = await h.evaluate(() => document.querySelector('.loes').getBoundingClientRect().top - document.querySelector('.ergebnis').getBoundingClientRect().bottom);
  ok('Abstand bei Buzzin', abst2 >= 36, abst2);
  await h.screenshot({ path: `${__dirname}/shots/handy-5-keiner.png` });

  // AVIF (13.12.2026): Fragebild als AVIF; ein Handy ohne AVIF (iOS 15 und älter) zeigt einen Hinweis statt des Bildes
  const AVIF = 'data:image/avif;base64,AAAAIGZ0eXBhdmlmAAAAAE1pUHJhdmlmbWlhZm1pZjEAAAEhbWV0YQAAAAAAAAAhaGRscgAAAAAAAAAAcGljdAAAAAAAAAAAAAAAAAAAAAAkZGluZgAAABxkcmVmAAAAAAAAAAEAAAAMdXJsIAAAAAEAAAAOcGl0bQAAAAAAAQAAACNpaW5mAAAAAAABAAAAFWluZmUCAAAAAAEAAGF2MDEAAAAAgWlwcnAAAABgaXBjbwAAABNjb2xybmNseAACAAIABoAAAAAMY2xsaQDLAEAAAAAUaXNwZQAAAAAAAAACAAAAAgAAAAlpcm90AAAAABBwaXhpAAAAAAMICAgAAAAMYXYxQ4EADAAAAAAZaXBtYQAAAAAAAAABAAEGgQIDBYaEAAAAHmlsb2MAAAAARAAAAQABAAAAAQAAAVEAAAAmAAAAAW1kYXQAAAAAAAAANhIACgwAAAAABn/8CBAQNCAyFBABkgAIIIIgAGjSH5I140XtbUeA';
  await schreib({ bilder: { 'r3-q1': AVIF } });
  const qa = { id: 'r3-q1', idx: 0, count: 3, art: 'buzzin', text: 'Platzhalter AVIF', antworten: [], einheit: '', bild: true };
  await pub({ phase: 'frage', runde: { titel: 'Dalli' }, q: qa, state: 'buzz', buzzId: 'b9', locks: {} });
  ok('AVIF: Bild auf neuem Handy', await h.waitForSelector('.buzz.mitbild img[src^="data:image/avif"]', { timeout: 6000 }).then(() => true, () => false) && await h.evaluate(() => document.querySelector('.buzz.mitbild img').naturalWidth === 2), await text());
  const alt = await ctx.newPage(); await alt.setViewportSize({ width: 375, height: 812 }); alt.on('pageerror', (e) => errs.push('alt: ' + e.message));
  await alt.addInitScript(() => { const d = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src');
    Object.defineProperty(HTMLImageElement.prototype, 'src', { configurable: true, get() { return d.get.call(this); }, set(v) { if (String(v).startsWith('data:image/avif')) { setTimeout(() => this.onerror?.(new Event('error')), 0); return; } d.set.call(this, v); } }); });
  await alt.goto(B + '/app/handy/?g=HAND&intro=0'); await alt.waitForFunction(() => document.body.innerText.includes('Wähl Deinen Namen aus') || document.querySelector('.name'), null, { timeout: 8000 }).catch(() => {});
  await alt.click('.name:has-text("Ben")').catch(() => {});
  ok('AVIF: altes Handy zeigt Hinweis statt Bild', await alt.waitForFunction(() => document.body.innerText.includes('Bild nur auf neueren Handys'), null, { timeout: 8000 }).then(() => true, () => false) && (await alt.locator('img.qb, .mitbild').count()) === 0 && (await alt.locator('.buzz').innerText()) === 'BUZZ', await alt.innerText('body'));
  await alt.screenshot({ path: `${__dirname}/shots/handy-6-ohne-avif.png` }); await alt.close();

  // Bild auf dem Buzzer (28.12.2026): vier Farbfelder im Hochformat 3:4 mit durchsichtigen Lücken; Tippen aufs Bild buzzert
  const vier = await h.evaluate(() => { const c = document.createElement('canvas'); c.width = 675; c.height = 900; const g = c.getContext('2d'); ['#246', '#642', '#264', '#624'].forEach((f, i) => { g.fillStyle = f; g.fillRect((i % 2) * 345, (i >> 1) * 458, 330, 442); }); return c.toDataURL('image/png'); });
  await schreib({ bilder: { 'r4-q1': vier } });
  const qBild = { id: 'r4-q1', idx: 0, count: 10, art: 'buzzin', text: 'Platzhalter Fragetext', antworten: [], einheit: '', bild: true };
  await pub({ phase: 'frage', runde: { titel: 'Testspiel' }, q: qBild, state: 'buzz', buzzId: 'b10', locks: {} });
  await h.waitForSelector('.buzz.mitbild img', { timeout: 6000 });
  ok('Bildbuzzer: Zähler da, Fragetext und BUZZ weg', (await text()).includes('Frage 1 von 10') && !(await text()).includes('Platzhalter Fragetext') && !(await text()).includes('BUZZ'), await text());
  for (const [name, height] of [['hoch', 812], ['browser', 620], ['klein', 548]]) {
    await h.setViewportSize({ width: height === 548 ? 320 : 375, height });
    const m = await h.evaluate(() => { const b = document.querySelector('.buzz').getBoundingClientRect(), i = document.querySelector('.buzz img').getBoundingClientRect(); return { passt: b.bottom <= innerHeight && document.documentElement.scrollHeight <= innerHeight, drin: i.left >= b.left && i.right <= b.right && i.top >= b.top && i.bottom <= b.bottom, gross: Math.min(i.width / b.width, 1) }; });
    ok('Bildbuzzer passt: ' + name, m.passt && m.drin && m.gross > 0.9, JSON.stringify(m));
    await h.screenshot({ path: `${__dirname}/shots/handy-7-bildbuzzer-${name}.png` });
  }
  await h.setViewportSize({ width: 375, height: 812 });
  await h.dispatchEvent('.buzz.mitbild img', 'pointerdown', { button: 0, bubbles: true }); ok('Bildbuzzer: zählt beim Aufsetzen des Fingers', await h.waitForFunction(() => document.body.innerText.includes('Gebuzzert!'), null, { timeout: 4000 }).then(() => true, () => false), await text());
  await pub({ phase: 'frage', runde: { titel: 'Testspiel' }, q: qBild, state: 'buzzed', buzzId: 'b10', buzz: { uid: 'jemand', name: 'Anna' }, locks: {} });
  ok('Bildbuzzer: Bild bleibt sichtbar, wenn jemand dran ist', await h.waitForSelector('img.qb.karte', { timeout: 4000 }).then(() => true, () => false) && (await text()).includes('Anna'), await text());

  // Diashow: beim Bildwechsel blendet das alte Bild weich aus (nicht schlagartig), Fäden sind testweise aus
  await schreib({ bilder: { da: BILD, db: AVIF } });
  await pub({ phase: 'foyer', state: null, dia: [{ k: 'da' }, { k: 'db' }] });
  await h.waitForSelector('.sc.dia', { timeout: 8000 });
  await h.waitForSelector('.sc.dia.raus', { timeout: 10000 });
  // mehrmals messen: unter Last kommt ein einzelner Messpunkt zu früh oder zu spät
  const deck = await h.evaluate(async () => { const w = []; for (let i = 0; i < 60; i++) { const e = document.querySelector('.sc.dia.raus'); if (e) w.push(+getComputedStyle(e).opacity); await new Promise((r) => setTimeout(r, 50)); } return w; });
  ok('Diashow: altes Bild blendet weich aus', deck.some((x) => x > 0.1 && x < 0.9), deck.join(' '));

  ok('keine Fehler auf der Seite', !errs.length, errs.join('\n'));
  await br.close();
  console.log(`${n} Prüfungen, ${bad} Fehler`); console.log('ERRORS', JSON.stringify(errs));
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
