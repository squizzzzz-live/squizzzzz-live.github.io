// Neue Plattform, Durchstich: Spieler anlegen, Show im Pult, vier Handys spielen einen Block mit allen sechs Fragearten.
// Nur Platzhalter, keine Quizinhalte. „00 SQUIZZZzZe“ liegt im Wegwerf-Ordner von mac-fake.cjs, die Datenbank ist der Nachbau aus tests/fake.
const { chromium } = require('playwright'), fs = require('fs'), path = require('path'), M = require('./mac-fake.cjs'), { ok, NEU } = M, B = 'http://localhost:8770';
const schreib = (p, d) => { const z = path.join(NEU, p); fs.mkdirSync(path.dirname(z), { recursive: true }); fs.writeFileSync(z, JSON.stringify(d, null, 2)); };
const json = (p) => JSON.parse(fs.readFileSync(path.join(NEU, p), 'utf8'));
const frage = (nummer, art, text, x) => ({ format: 1, nummer, art, text, antworten: [], loesung: '', richtig: null, zusatz: '', einheit: '', medien: {}, film: null, moderation: { vorlesen: '', stichworte: '', aussprache: '', wissen: '' }, pruefung: { arthur: null, freigabe: null, wiederPruefen: null }, herkunft: {}, verknuepft: null, schlagwoerter: [], braucht: [], ...x });

// Ein Testspiel mit einem Deck aus allen sechs Arten und ein Abend mit Film, Runde und Siegerverkündung
const SP = 'Testspiel', DECK = `${SP}/_App/Decks/Deck 1.json`;
const FR = [
  frage('F0001', 'multiplechoice', 'Platzhalter MC', { antworten: ['Ah', 'Be', 'Ce', 'De'], richtig: 1, loesung: 'Be' }),
  frage('F0002', 'buchstabe', 'Platzhalter Buchstabe', { richtig: 'K', loesung: 'Kappa' }),
  frage('F0003', 'zahl', 'Platzhalter Zahl', { richtig: 1234, loesung: '1.234', einheit: 'm' }),
  frage('F0004', 'reihenfolge', 'Platzhalter Sequence', { antworten: ['Eins', 'Zwei', 'Drei', 'Vier'], loesung: 'Eins → Zwei → Drei → Vier', braucht: ['bild'], medien: { bild: { datei: 'F0004 Bild.png', original: '', sha256: '', bestaetigt: '2026-12-07T10:00:00.000Z' } } }),
  frage('F0005', 'nearest', 'Platzhalter Nearest', { richtig: 100, loesung: '100' }),
  frage('F0006', 'buzzin', 'Platzhalter Buzzin', { loesung: 'Buzzlösung', braucht: ['clip', 'aufloesung'], medien: { clip: { datei: 'F0006 Clip.mp4', original: '', sha256: '', bestaetigt: '2026-12-07T10:00:00.000Z' }, aufloesung: { datei: 'F0006 Auflösung.png', original: '', sha256: '', bestaetigt: '2026-12-07T10:00:00.000Z' } } }),
];
for (const f of FR) schreib(`${SP}/_App/Fragen/${f.nummer}.json`, f);
schreib(DECK, { format: 1, name: 'Deck 1', squizzzzz: SP, fragen: FR.map((f) => f.nummer), filme: [], quelle: null, vorschlag: {}, bedarf: {}, filmVorschlag: {}, filmFuer: null, moderation: { anmoderation: '', regeln: '', abmoderation: '' }, arthur: null, freigabe: null });
schreib(`${SP}/_App/squizzzzz.json`, { format: 1, name: SP, steckbrief: null, titelbild: { datei: 'Titelbild.png', original: '', sha256: '', bestaetigt: '2026-12-07T10:00:00.000Z' }, filmJe: true, erklaerfilm: { datei: 'Erklärfilm.mp4', original: '', sha256: '', bestaetigt: '2026-12-07T10:00:00.000Z' }, erklaerfilm_buzzin: { datei: 'Erklärfilm Buzzin.mp4', original: '', sha256: '', bestaetigt: '2026-12-07T10:00:00.000Z' }, erklaerfilm_keypad: { datei: 'Erklärfilm Keypad.mp4', original: '', sha256: '', bestaetigt: '2026-12-07T10:00:00.000Z' } });
// Titelbild: eine kleine PNG-Datei (8×8 orange), wie sie der Fragenmanager ablegt
fs.writeFileSync(path.join(NEU, SP, 'Titelbild.png'), Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEklEQVR4nGP438eAFWEXHbQSAAfRY0FEGaCvAAAAAElFTkSuQmCC', 'base64'));
fs.writeFileSync((fs.mkdirSync(path.join(NEU, SP, 'Medien'), { recursive: true }), path.join(NEU, SP, 'Medien', 'F0004 Bild.png')), Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEklEQVR4nGP438eAFWEXHbQSAAfRY0FEGaCvAAAAAElFTkSuQmCC', 'base64'));
schreib('_App/Abende/Testabend.json', { format: 1, name: 'Testabend', code: 'TEST', doors: 1080, start: 1102, seq: 3, angelegt: '2026-12-01T10:00:00.000Z', geaendert: '2026-12-01T10:00:00.000Z', blocks: [
  { id: 'f0', sec: 'start', type: 'film', title: 'Einlass', sub: 'Leinwand-Schleife bis zum Start', dur: 0, rahmen: true, vorfilm: true },
  { id: 'f1', sec: 'start', type: 'film', title: 'Start the Show', sub: 'Anfangstrailer', dur: 3, rahmen: true, datei: '01 Trailer/10 Intermezzo/Sparkling Blue Background.mp4' },
  { id: 'r1', sec: 'h1', type: 'runde', game: 'X:' + SP, deckKey: 'b:' + DECK, title: SP, deck: 'Deck 1', mech: 'Keypad', dur: 10, settings: { zeit: true } },   // Zeit getrennt (Standard ist seit 13.12.2026 zusammen)
  { id: 'p0', sec: 'pause', type: 'film', title: 'Film Pause: Jovis tanzt', sub: 'Ankündigung der Pause', dur: 1, rahmen: true, datei: '01 Trailer/10 Intermezzo/Sparkling Blue Background.mp4' },
  { id: 'p1', sec: 'pause', type: 'pause', title: 'Pause', sub: 'Pause für alle', dur: 0.1, rahmen: true },
  { id: 's1', sec: 'finale', type: 'sieger', title: 'Siegerverkündung', sub: '', dur: 5, rahmen: true },
] });
const ABEND = '_App/Abende/Testabend.json';
// Teamwappen: Event-Ordner im Wegwerf-Ordner (die Mac-Attrappe liest ihn statt des echten „06 Events“); nur Team Orange hat eins
{ const w = path.join(path.dirname(NEU), '06 Events', '20261231 Testabend', '30 Show', '31 Teams', 'Wappen'); fs.mkdirSync(w, { recursive: true });
  // Wappen als PNG mit durchsichtigem Rand (64 × 64, orange Scheibe in der Mitte): muss auf Handy und Leinwand durchsichtig bleiben
  { const zl = require('zlib'), N = 64, roh = Buffer.alloc(N * (N * 4 + 1)); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const o = y * (N * 4 + 1) + 1 + x * 4, drin = (x - 32) ** 2 + (y - 32) ** 2 < 400; roh[o] = 255; roh[o + 1] = 142; roh[o + 2] = 0; roh[o + 3] = drin ? 255 : 0; }
    const crc = (b) => { let c = ~0; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xEDB88320 & -(c & 1)); } return ~c >>> 0; };
    const stk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]), c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
    const ih = Buffer.alloc(13); ih.writeUInt32BE(N, 0); ih.writeUInt32BE(N, 4); ih[8] = 8; ih[9] = 6;
    fs.writeFileSync(path.join(w, 'team orange.png'), Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), stk('IHDR', ih), stk('IDAT', zl.deflateSync(roh)), stk('IEND', Buffer.alloc(0))])); }
  // Eigene kleine Handy-Bilder statt der echten: der Datenbank-Nachbau im Browser hat nur rund 5 MB Platz
  for (const [u, n] of [['SQUIZZZzZ', 'Logo.png'], ['Staff', 'Moderator.png']]) { const d = path.join(path.dirname(NEU), '05 App/10 Grafik/12 Handy-Bilder', u); fs.mkdirSync(d, { recursive: true }); fs.copyFileSync(path.join(NEU, SP, 'Titelbild.png'), path.join(d, n)); }
    // Staff auf der Bühne: Hochformat, oben durchsichtig, unten ein Boden (wie Elsas Bilder, nur winzig)
    fs.writeFileSync(path.join(path.dirname(NEU), '05 App/10 Grafik/12 Handy-Bilder/Staff/Buehne.png'), process.env.BUEHNE ? fs.readFileSync(process.env.BUEHNE) : pngBuehne(54, 96)); }
// Kleines PNG ohne Hilfsbibliothek: oben durchsichtig, unteres Viertel deckend braun
function pngBuehne(w, h) {
  const zlib = require('zlib'), roh = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = y * (w * 4 + 1) + 1 + x * 4; if (y > h * 0.75) { roh[o] = 90; roh[o + 1] = 50; roh[o + 2] = 30; roh[o + 3] = 255; } }
  const crc = (b) => { let c = ~0; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xEDB88320 & -(c & 1)); } return ~c >>> 0; };
  const teil = (typ, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(typ), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), teil('IHDR', ihdr), teil('IDAT', zlib.deflateSync(roh)), teil('IEND', Buffer.alloc(0))]);
}

(async () => {
  const br = await chromium.launch(), ctx = await br.newContext({ viewport: { width: 1440, height: 1000 } }), errs = [];
  await ctx.exposeFunction('__mac', M.mac); await ctx.addInitScript(() => { window.webkit = { messageHandlers: { sqz: { postMessage: (m) => window.__mac(m) } } }; });
  const pult = await ctx.newPage(); pult.on('pageerror', (e) => errs.push('Pult: ' + e.message)); pult.on('dialog', (d) => d.accept());
  const shot = (pg, x) => pg.screenshot({ path: `${__dirname}/shots/live-${x}.png` });
  const ruhe = (pg = pult) => pg.waitForFunction(() => !document.getElementById('busy'), null, { timeout: 30000 });
  const klick = async (q, pg = pult) => { await pg.click(q); await pg.waitForTimeout(80); await ruhe(pg); };
  const text = (pg = pult) => pg.innerText('body');
  const warte = (pg, t, ms = 8000) => pg.waitForFunction((x) => document.body.innerText.toLowerCase().includes(x.toLowerCase()), t, { timeout: ms }).then(() => true, () => false);
  await pult.goto(B + '/'); await pult.evaluate(() => localStorage.clear());

  // 1 Spieler: zwei Teams mit je zwei Spielern, einer mehr, der heute fehlt; einer wird ins andere Team gezogen
  await pult.goto(B + '/app/#spieler'); await ruhe();
  ok('Spieler-Bereich offen', (await text()).includes('Noch kein Team angelegt'), (await text()).slice(0, 300));
  await klick('[data-a=teamneu]'); await pult.fill('[data-i=tname][data-v=t1]', 'Team Orange'); await klick('[data-a=teamneu]'); await pult.fill('[data-i=tname][data-v=t2]', 'Team Blau');
  ok('Farbwahl zugeklappt', !(await pult.isVisible('[data-a=farbe][data-v=t2][data-c="#0000FF"]')));
  await pult.click('details.farbwahl[data-team=t2] > summary');
  { const f1 = await pult.evaluate(() => document.querySelector('details.farbwahl[data-team=t1] .swpunkt').style.background);
    ok('Farbe von Team 1 ist bei Team 2 gesperrt', await pult.evaluate(() => { const c = [...document.querySelectorAll('details.farbwahl[data-team=t1] [data-a=farbe][aria-pressed=true]')][0]?.dataset.c; return !!c && document.querySelector(`details.farbwahl[data-team=t2] [data-a=farbe][data-c="${c}"]`).disabled; }), f1); }
  await klick('[data-a=farbe][data-v=t2][data-c="#0000FF"]');
  const neu = async (t, n) => { await klick(`[data-a=pneu][data-v=${t}]`); const id = await pult.evaluate(() => document.activeElement.dataset.v); await pult.fill(`[data-i=pname][data-v=${id}]`, n); await pult.press(`[data-i=pname][data-v=${id}]`, 'Tab'); return id; };
  const ANNA = await neu('t1', 'Anna'), BEN = await neu('t1', 'Ben'), CARLA = await neu('t2', 'Carla'), DORA = await neu('t1', 'Dora'), EMIL = await neu('t2', 'Emil');
  await pult.locator(`.spz[data-p=${DORA}]`).dragTo(pult.locator('.tkarte[data-team=t2]')); await pult.waitForTimeout(100);
  ok('Spieler: nicht eingewählt mit ✕ „Spieler entfernen“', (await pult.innerText(`.spz[data-p=${EMIL}]`)).includes('nicht eingewählt') && (await pult.getAttribute(`.spz[data-p=${EMIL}] [data-a=pweg]`, 'title')) === 'Spieler entfernen' && !(await pult.isVisible(`.spz[data-p=${EMIL}] [data-a=pfrei]`)) && !(await pult.locator('[data-a=fehlt]').count()));
  await klick(`[data-a=pweg][data-v=${EMIL}]`);
  await pult.waitForTimeout(1300);
  let sp = json(ABEND).spieler;
  ok('Teams gespeichert', sp.teams.map((t) => t.name).join() === 'Team Orange,Team Blau' && sp.teams[1].farbe === '#0000FF', JSON.stringify(sp.teams));
  ok('Spieler gespeichert', sp.players.map((p) => `${p.name}:${p.team}${p.fehlt ? '-' : ''}`).join() === 'Anna:t1,Ben:t1,Carla:t2,Dora:t2', JSON.stringify(sp.players));
  ok('Wertung mit', (await text()).includes('2 Spieler, Wertung mit 2') && !(await text()).includes('fehlt heute'));
  ok('Kein Begrüßungstext und kein Lauftext mehr', (await pult.locator('[data-i=gruss], [data-i=lauftext]').count()) === 0);
  ok('WLAN nicht mehr unter Spieler', (await pult.locator('[data-i=wlanname]').count()) === 0 && !(await text()).includes('unter Technik'));
  ok('Wappen geprüft', await warte(pult, 'Wappen fehlt: Team Blau') && (await pult.innerText('#ueberblick')).includes('30 Show/31 Teams/Wappen/Team Blau.png') && (await pult.innerText('#bildinfo')).includes('Automatisch: 20261231 Testabend') && (await pult.innerText('#bildinfo')).includes('06 / Abend / 30 Show / 31 Teams / Wappen') && !(await pult.innerText('#bildinfo')).includes('Bilder zwischen den Runden') && !(await pult.innerText('#bildinfo')).includes('Wappen fehlt') && (await pult.locator('#ueberblick [data-a=wappenneu]').count()) === 1 && (await pult.locator('#bildinfo [data-a=wappenneu]').count()) === 0, await pult.innerText('#bildinfo'));
  ok('Noch zu erledigen nur einmal', (await text()).split('Wappen fehlt: Team Blau').length === 2, await text());
  // Team mit Spielern entfernen: Spieler wandern ins kleinste Team
  await klick('[data-a=teamneu]'); const T3 = await pult.evaluate(() => [...document.querySelectorAll('.tkarte')].pop().dataset.team);
  const FRITZ = await neu(T3, 'Fritz'); await klick(`[data-a=teamweg][data-v=${T3}]`); await pult.waitForTimeout(1300);
  sp = json(ABEND).spieler; ok('Team mit Spielern entfernt', sp.teams.length === 2 && sp.players.find((p) => p.id === FRITZ)?.team === 't1', JSON.stringify(sp));
  await klick(`[data-a=pweg][data-v=${FRITZ}]`); await pult.waitForTimeout(1300); ok('Testspieler wieder weg', json(ABEND).spieler.players.length === 4);
  ok('Abend ohne Gruß und Lauftext', json(ABEND).spieler?.foyer?.gruss === undefined && json(ABEND).spieler?.foyer?.lauftext === undefined, JSON.stringify(json(ABEND).spieler?.foyer));
  await shot(pult, '1-spieler');

  // 1b Technik: Bildschirm für die Leinwand, Lautsprecher, WLAN
  await pult.goto(B + '/app/#technik'); await ruhe(); await pult.waitForSelector('details.klapp[data-k=leinwand]');
  // Aufklappbare Kästen in der Reihenfolge Leinwand, Ton, WLAN, Handy-Bilder, Handy-Lauftext; zu zeigen sie nur Titel und Stand
  ok('Technik: Kästen in der richtigen Reihenfolge, zugeklappt', (await pult.$$eval('details.klapp', (l) => l.map((d) => d.dataset.k + (d.open ? '+' : '')).join())) === 'leinwand,ton,wlan,bilder,lauftext', await pult.$$eval('details.klapp', (l) => l.map((d) => d.dataset.k + (d.open ? '+' : '')).join()));
  for (const k of ['leinwand', 'ton', 'wlan', 'bilder', 'lauftext']) await pult.click(`details.klapp[data-k=${k}] > summary`);
  ok('Technik: Klick öffnet den Kasten', await pult.isVisible('.tkwahl'));
  ok('Technik: Bildschirme und Lautsprecher', (await pult.locator('[data-a=leinwand]').count()) === 2 && (await pult.locator('[data-a=ton]').count()) === 2 && (await text()).includes('Bose Testbox') && (await text()).includes('hier steht das Pult'), await text());
  ok('Technik: ohne Bildschirm kein Öffnen', await pult.isDisabled('[data-a=lwauf]'));
  await klick('[data-a=leinwand][data-v="7"]'); await klick('[data-a=ton][data-v=bose]');
  ok('Technik: Ton umgestellt', M.technik.ton === 'bose' && await warte(pult, 'Ton kommt jetzt aus „Bose Testbox“'), M.technik.ton);
  ok('Technik: auf diesem Mac gemerkt', await pult.evaluate(() => { const g = JSON.parse(localStorage.getItem('sqz-technik')); return g.leinwand.id === 7 && g.leinwand.name === 'Testbeamer' && g.ton.uid === 'bose'; }));
  await klick('[data-a=lwauf]'); ok('Technik: Leinwand jetzt öffnen', M.technik.leinwand?.id === 7 && /\/app\/leinwand\/\?g=TEST$/.test(M.technik.leinwand.url) && await warte(pult, 'Leinwand läuft auf „Testbeamer“'), JSON.stringify(M.technik.leinwand));
  await klick('[data-a=lwzu]'); ok('Technik: Leinwand schließen', M.technik.leinwand === null);
  await pult.fill('[data-i=wlanname]', 'TestNetz'); await pult.fill('[data-i=wlanpass]', 'ge;heim'); await pult.waitForTimeout(1300);
  ok('Technik: WLAN im Abend', json(ABEND).technik?.wlan?.name === 'TestNetz' && json(ABEND).technik.wlan.pass === 'ge;heim' && !json(ABEND).spieler.foyer.wlan, JSON.stringify(json(ABEND).technik));
  await shot(pult, '1b-technik');

  // 2 Show öffnen: Einlass, Handys wählen sich ein
  await klick('[data-a=hbordner]'); ok('Technik: Ordner der Handy-Bilder öffnen', /12 Handy-Bilder\/Staff$/.test(M.technik.ordner || ''), M.technik.ordner);
  ok('Technik: kein Knopf „Neue Bilder an die Handys“ mehr', !(await pult.locator('[data-a=hbpush]').count()));
  await pult.reload(); await ruhe(); await pult.waitForSelector('details.klapp[data-k=leinwand]');
  ok('Technik: offene Kästen bleiben offen', await pult.$$eval('details.klapp', (l) => l.every((d) => d.open)));
  await shot(pult, '1c-technik-auf');
  await pult.goto(B + '/app/#show'); await ruhe(); await warte(pult, 'Einlass', 15000);
  for (let i = 0; i < 50 && M.technik.oeffnungen < 2; i++) await pult.waitForTimeout(100);
  ok('Show: Technik angewendet', M.technik.ton === 'bose' && M.technik.leinwand?.id === 7 && M.technik.oeffnungen === 2, JSON.stringify(M.technik));
  ok('Show offen', (await text()).includes('Start the Show') && (await text()).includes('Einlass') && (await text()).includes('TEST'), (await text()).slice(0, 600));
  const db = () => pult.evaluate(() => JSON.parse(localStorage.getItem('fakedb') || '{}').live?.TEST || {});
  ok('Roster ohne Fehlende', Object.values((await db()).roster).map((r) => r.name).sort().join() === 'Anna,Ben,Carla,Dora');
  const handys = {};
  for (const n of ['Anna', 'Ben', 'Carla', 'Dora']) {
    const h = await ctx.newPage(); await h.setViewportSize({ width: 375, height: 812 }); h.on('pageerror', (e) => errs.push(n + ': ' + e.message)); handys[n] = h;
    await h.goto(B + '/app/handy/?g=TEST&intro=0'); await warte(h, 'Wähl Deinen Namen aus');
    await h.click(`.name:has-text("${n}")`); ok(n + ' im Foyer', await warte(h, `Hallo ${n}!`), await text(h));
  }
  ok('Foyer zeigt Wappen', await handys.Dora.waitForSelector('.tk img.twappen', { timeout: 15000 }).then(() => true, () => false) && (await handys.Dora.locator('.tk img.twappen').count()) === 1, await text(handys.Dora));
  ok('Wappen bleibt durchsichtig', await handys.Dora.evaluate(() => new Promise((ok) => { const im = document.querySelector('.tk img.twappen'); const f = () => { const c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight; const g = c.getContext('2d'); g.drawImage(im, 0, 0); ok(/^data:image\/(png|avif)/.test(im.src) && g.getImageData(1, 1, 1, 1).data[3] === 0 && g.getImageData(32, 32, 1, 1).data[3] === 255); }; im.complete ? f() : (im.onload = f); })));
  // Leinwand: Vorfilm mit Willkommen und QR-Codes für WLAN und Spiel; WLAN-Daten nicht in der Foyer-Angabe der Handys
  const lw = await ctx.newPage(); await lw.setViewportSize({ width: 1280, height: 720 }); lw.on('pageerror', (e) => errs.push('Leinwand: ' + e.message));
  await lw.goto(B + '/app/leinwand/?g=TEST');
  ok('Leinwand: Lichtlinien, Goldfäden und Funkeln', (await lw.locator('canvas').count()) === 3);
  ok('Leinwand: Vorfilm mit zwei QR-Codes, WLAN ohne Name und Passwort', await lw.waitForFunction(() => document.querySelectorAll('.qrbild svg').length === 2 && document.querySelector('.szene.wlan .qrbild') && !document.body.innerText.includes('TestNetz') && !document.body.innerText.includes('ge;heim'), null, { timeout: 10000 }).then(() => true, () => false), await lw.innerText('body'));
  ok('Leinwand: fünf Szenen mit Logo, Spielcode, Vollbild-Anleitung und Q', (await lw.locator('.szene').count()) === 7 && (await lw.innerText('.szene.teams')).includes('Team Blau') && !(await lw.innerText('.szene.teams')).includes('Anna') && (await lw.innerText('.szene.handy')).includes('Akku geladen?') && (await lw.innerText('.szene.handy')).includes('Namensliste') && (await lw.innerText('.szene.vollbild')).includes('Zu Home-Bildschirm hinzufügen') && (await lw.innerText('.szene.vollbild')).includes('Installieren und Verknüpfung erstellen') && (await lw.locator('.szene .logo').count()) === 1 && (await lw.locator('.szene.q .goldq').count()) === 1 && (await lw.innerText('.szene.spiel')).includes('TEST') && !(await lw.innerText('.szene.spiel')).includes('Zum Spiel'));
  { const p = (await db()).public; ok('WLAN nur für die Leinwand', p.leinwand?.wlan?.pass === 'ge;heim' && !p.foyer?.wlan && p.leinwand.vorfilm === true, JSON.stringify(p.leinwand)); }
  for (const [n, ms] of [['willkommen', 1000], ['teams', 10000], ['wlan', 22000], ['spiel', 34000], ['vollbild', 49000], ['handy', 69000], ['q', 80000]]) { await lw.evaluate((ms) => { Date.now = () => 86000 * 1000 + ms; }, ms); await lw.waitForTimeout(5000); await lw.screenshot({ path: `${__dirname}/shots/leinwand-${n}.png` }); }
  await lw.evaluate(() => { Date.now = () => Math.round(performance.timeOrigin + performance.now()); });   // echte Uhr wieder (Pausen-Countdown)
  // Handy erkennt iPhone (Safari 26 und 17) und Android (Chrome) und zeigt vor der Namenswahl nur den passenden Weg ins Vollbild
  for (const [wer, ua, muss, nicht] of [
    ['ios26', 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1', ['ein iPhone hast', 'Seitenmenü', 'Als Web-App öffnen'], 'Installieren'],
    ['ios17', 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1', ['ein iPhone hast', 'Teilen-Symbol', 'Zu Home-Bildschirm hinzufügen'], 'Seitenmenü'],
    ['android', 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36', ['ein Android-Handy hast', 'Dreipunkt-Menü', 'Installieren und Verknüpfung erstellen'], 'Home-Bildschirm'],
  ]) {
    const h = await ctx.newPage(); await h.setViewportSize({ width: 390, height: 844 }); await h.addInitScript((ua) => Object.defineProperty(navigator, 'userAgent', { get: () => ua }), ua); h.on('pageerror', (e) => errs.push(wer + ': ' + e.message));
    await h.goto(B + '/app/handy/?g=TEST&intro=0'); await warte(h, 'Wähl Deinen Namen aus');
    if (wer === 'ios26') { await h.screenshot({ path: `${__dirname}/shots/live-2a-namen-schwebt.png` }); await h.waitForTimeout(2500); await h.screenshot({ path: `${__dirname}/shots/live-2a-namen.png` }); }
    if (wer === 'ios26') ok('Einlass: Namen schweben herein', (await h.locator('.namen.rein').count()) === 1 && await h.evaluate(() => getComputedStyle(document.querySelector('.namen .name')).animationName === 'einschweben'), await h.evaluate(() => [document.querySelector('.namen')?.className, document.querySelector('#intro')?.className, document.querySelector('.namen .name') && getComputedStyle(document.querySelector('.namen .name')).animationName].join('|')));
    if (wer === 'ios26') ok('Einlass: Namen nur alphabetisch, Linien sichtbar', JSON.stringify(await h.$$eval('.name span', (l) => l.map((x) => x.textContent))) === JSON.stringify(['Anna', 'Ben', 'Carla', 'Dora']) && (await h.locator('.sc section h2').count()) === 0 && await h.evaluate(() => [...document.querySelectorAll('canvas')].some((c) => c.style.display !== 'none')));
    const t = await h.innerText('.vb').catch(() => '');
    ok(`Vollbild-Anleitung ${wer}`, muss.every((m) => t.includes(m)) && !t.includes(nicht), t);
    await h.screenshot({ path: `${__dirname}/shots/vollbild-${wer}.png`, fullPage: true });
    await h.click('[data-a=vbzu]'); ok(`Vollbild-Anleitung ${wer} zuklappbar`, (await h.locator('.vb').count()) === 0 && (await h.locator('[data-a=vbauf]').count()) === 1);
    await h.close();
  }
  ok('Foyer zeigt Team, ohne Gruß und Lauftext', (await text(handys.Dora)).includes('Team Blau') && (await handys.Dora.locator('.gruss, .lauf').count()) === 0);
  { const D = handys.Dora; ok('Foyer: Linien und „Nicht Du?“ im Einlass', await D.evaluate(() => [...document.querySelectorAll('canvas')].some((c) => c.style.display !== 'none')) && (await D.locator('[data-a=nichtich]').count()) === 1 && (await D.innerText('[data-a=nichtich]')).includes('Nicht Dora?'));
    await D.click('[data-a=nichtich]'); ok('„Nicht Du?“ fragt nach', await D.isVisible('#nichtich') && (await D.innerText('#nichtich')).includes('Namen freigeben'));
    await D.screenshot({ path: `${__dirname}/shots/live-2c-nichtich.png` }); await D.click('[data-ni=nein]'); ok('Abbrechen behält den Namen', !(await D.isVisible('#nichtich')) && (await text(D)).includes('Hallo Dora'));
    await D.screenshot({ path: `${__dirname}/shots/live-2c-foyer.png` }); }
  await shot(handys.Anna, '2-foyer');
  // Handy nach Entwurf: alle Teams mit Logo und Spielern, eigenes Team zuerst; nichts ragt seitlich heraus
  ok('Foyer zeigt alle Teams', (await handys.Anna.locator('.tk').count()) === 2 && (await handys.Anna.innerText('.tk.meins')).includes('Team Orange') && (await text(handys.Anna)).includes('Carla'), await text(handys.Anna));
  const breit = (h) => h.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
  ok('Foyer passt in Handybreite', await breit(handys.Anna));
  // Neue Version: Fenster „Neue Version ist da“ (Home-Bildschirm-App); „Später“ schließt, beim Zurückkehren in die App fragt es wieder
  const VJ = path.join(__dirname, '.work/version.json'), vAlt = fs.readFileSync(VJ, 'utf8');
  const vorn = (h) => h.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  fs.writeFileSync(VJ, '{ "build": "999912312359" }\n'); await vorn(handys.Anna);
  ok('Fenster neue Version', await handys.Anna.waitForSelector('#neuversion', { timeout: 5000 }).then(() => true, () => false) && (await text(handys.Anna)).includes('Neue Version ist da'));
  await shot(handys.Anna, '2b-neuversion');
  await handys.Anna.click('[data-neuv=nein]'); ok('Später schließt', (await handys.Anna.locator('#neuversion').count()) === 0);
  await vorn(handys.Anna); ok('fragt beim Zurückkehren wieder', await handys.Anna.waitForSelector('#neuversion', { timeout: 5000 }).then(() => true, () => false));
  fs.writeFileSync(VJ, vAlt);
  await Promise.all([handys.Anna.waitForNavigation({ timeout: 10000 }), handys.Anna.click('[data-neuv=ja]')]);
  ok('Neu laden aus dem Fenster', await warte(handys.Anna, 'Hallo Anna!') && (await handys.Anna.locator('#neuversion').count()) === 0, await text(handys.Anna));
  ok('Neu laden über neue Adresse', /[?&]v=999912312359/.test(handys.Anna.url()) && /[?&]g=/.test(handys.Anna.url()), handys.Anna.url());
  ok('Einlass zeigt alle', await warte(pult, '4 von 4 da'), await text());
  await shot(pult, '2-einlass');
  { const t = await pult.innerText('.fk'); ok('Rahmenblock: nur Ablauf und Moderation, keine Fragefelder', (t.includes('MODERATION') || t.includes('Noch kein Moderationstext')) && t.includes('ABLAUF') && !t.includes('LÖSUNG') && !t.includes('HINWEIS ZUR FRAGE') && !t.includes('kommen später'), t); }

  const weiter = async () => { await pult.keyboard.press(' '); await pult.waitForTimeout(150); };
  const tippe = async (n, sel) => { await handys[n].click(sel); await handys[n].waitForTimeout(80); };

  // 3 Film, dann Runde: Titel auf den Handys
  ok('Pult: rechts zwei Kästen, oben bündig mit links', (await pult.locator('aside.rsp > .box.handy').count()) === 1 && (await pult.locator('aside.rsp > .box.liste').count()) === 1 && await pult.evaluate(() => Math.abs(document.querySelector('aside.rsp').getBoundingClientRect().top - document.querySelector('.sh main > :first-child').getBoundingClientRect().top) < 2));
  // Start the Show: Leinwand spielt den Film (über die Mac-App), Handys zeigen „Willkommen bei“, nach dem Film geht es von selbst weiter
  M.technik.filme = [];
  await weiter(); ok('Start the Show: Film an die Leinwand', await pult.waitForFunction(() => true).then(() => M.technik.filme.length === 1 && M.technik.filme[0].pfad.endsWith('Sparkling Blue Background.mp4')), JSON.stringify(M.technik.filme));
  ok('Start the Show: Handys zeigen Willkommen', await handys.Anna.waitForSelector('.willkseite', { timeout: 8000 }).then(() => true, () => false) && (await db()).public.willkommen === true && (await db()).public.leinwand.vorfilm === false, await text(handys.Anna));
  ok('Start the Show: Leinwand ohne Einlass-Schleife', await lw.waitForFunction(() => !document.querySelector('.szene.an .qrbild') && document.querySelector('.szene.grund.an'), null, { timeout: 5000 }).then(() => true, () => false), await lw.innerText('body'));
  await shot(handys.Anna, '2d-willkommen');
  // Filmkasten rechts: immer da, gleich hoch wie „Auf den Handys“; Pause, Lautstärke, Stopp (weiter wie Filmende) und Nochmal
  { const h = async (sel) => pult.evaluate((s) => document.querySelector(s).getBoundingClientRect().height, sel);
    const id0 = M.technik.filme[0].id, ev = (d) => pult.evaluate((d) => dispatchEvent(new CustomEvent('sqz-leinwand', { detail: d })), d);
    await ev({ art: 'laeuft', id: id0 }); await ev({ art: 'zeit', id: id0, t: 30, d: 335, pause: false, laut: 1 }); await pult.waitForTimeout(150);
    const k = await pult.innerText('.fkasten');
    ok('Filmkasten: Titel und Restzeit, gleich hoch wie Handy-Kasten', k.includes('Start the Show') && k.includes('noch 5:05') && Math.abs(await h('.rsp > .box.handy') - await h('.rsp > .box.fkasten')) < 1, k);
    await pult.click('.fbalken.zieh'); await pult.waitForTimeout(150);
    ok('Balken anklicken: springen', M.technik.steuer?.includes('springe'), JSON.stringify(M.technik.steuer));
    await klick('[data-a=fleiser]'); await pult.waitForTimeout(150);
    ok('Filmkasten: leiser', (await pult.innerText('.fkasten')).includes('90 %') && M.technik.steuer.includes('leiser'), await pult.innerText('.fkasten'));
    await klick('[data-a=fpause]'); ok('Filmkasten: Pause an die Mac-App', M.technik.steuer.includes('pause'));
    M.technik.filme = []; await klick('[data-a=fstopp]'); await pult.waitForTimeout(400);
    ok('Stopp: Film aus, Pult bleibt beim Film, Nochmal da', M.technik.filme.some((f) => f.aus) && (await db()).private.stand.bi === 1 && !(await db()).public.willkommen && (await pult.locator('[data-a=fnochmal]').count()) === 1, JSON.stringify({ st: (await db()).private.stand, f: M.technik.filme }));
    ok('Stopp: Kasten bleibt gleich hoch', Math.abs(await h('.rsp > .box.handy') - await h('.rsp > .box.fkasten')) < 1);
    M.technik.filme = []; await klick('[data-a=fnochmal]'); await pult.waitForTimeout(400);
    ok('Nochmal: Film von vorn', (await db()).private.stand.bi === 1 && M.technik.filme.filter((f) => f.pfad).length === 1 && (await db()).public.willkommen === true, JSON.stringify({ st: (await db()).private.stand, f: M.technik.filme }));
    M.technik.filme = M.technik.filme.filter((f) => f.pfad); }
  ok('Show: kein Knopf „Leinwand öffnen“ mehr', !(await pult.innerText('body')).includes('Leinwand öffnen'));
  await pult.evaluate((id) => dispatchEvent(new CustomEvent('sqz-leinwand', { detail: { art: 'ende', id } })), M.technik.filme[0].id); await pult.waitForTimeout(400);
  // Nach „Start the Show“ springt das Pult von selbst weiter (Martin 13.12.2026; im Testabend folgt die Runde): Handys aus „Willkommen“
  ok('Nach Start the Show: Pult springt selbst weiter', (await db()).private.stand.bi === 2 && (await db()).private.stand.phase === 'intro' && !(await db()).public.willkommen, JSON.stringify((await db()).private.stand));
  // Rundentitel: Lissis Erklärfilm startet sofort; danach bleibt das Pult beim Titel (Nachfragen), „Nochmal“ spielt ihn erneut
  { const ef = M.technik.filme.filter((f) => f.pfad).pop();
    ok('Rundentitel: Erklärfilm startet', ef && ef.pfad.endsWith(SP + '/Erklärfilm Keypad.mp4'), JSON.stringify(M.technik.filme));
    await pult.evaluate((id) => { dispatchEvent(new CustomEvent('sqz-leinwand', { detail: { art: 'laeuft', id } })); dispatchEvent(new CustomEvent('sqz-leinwand', { detail: { art: 'ende', id } })); }, ef.id); await pult.waitForTimeout(400);
    ok('Nach dem Erklärfilm: Pult bleibt beim Rundentitel, Nochmal da', (await db()).private.stand.phase === 'intro' && (await text()).includes('Nachfragen klären') && (await pult.locator('[data-a=fnochmal]').count()) === 1, await text());
    M.technik.filme = []; await klick('[data-a=fnochmal]'); await pult.waitForTimeout(300);
    ok('Erklärfilm nochmal', (await db()).private.stand.phase === 'intro' && M.technik.filme.filter((f) => f.pfad && f.pfad.endsWith('Erklärfilm Keypad.mp4')).length === 1, JSON.stringify(M.technik.filme));
    M.technik.filme = []; }
  ok('Handys zurück aus der Begrüßung', await handys.Anna.waitForFunction(() => !document.querySelector('.willkseite'), null, { timeout: 8000 }).then(() => true, () => false));
  ok('Runde Intro', (await text()).includes('Runde: ' + SP));
  ok('Leinwand: beim Rundentitel nur das Grundbild, kein „Gleich kommt“', await lw.waitForFunction((t) => document.querySelector('.szene.grund.an') && !document.body.innerText.includes(t) && !document.body.innerText.includes('Gleich kommt') && !document.querySelector('.szene.an .qrbild'), SP, { timeout: 5000 }).then(() => true, () => false), await lw.innerText('body'));
  ok('Titelbild auf dem Handy', await handys.Anna.waitForSelector('img.tvoll', { timeout: 8000 }).then(() => true, () => false), await text(handys.Anna));
  // Versehentlich gestartet: Runde abbrechen führt zurück in den Block davor, danach startet sie normal
  const vorAb = (await db()).private.stand.lauf; await klick('[data-a=abbrechen]'); const ab = (await db()).private.stand;
  ok('Runde abbrechen: neue Kennung', !!ab.lauf && ab.lauf !== vorAb, JSON.stringify([vorAb, ab.lauf]));
  ok('Runde abbrechen', ab.bi === 1 && (await db()).public.phase === 'foyer' && (await text()).includes('Start the Show'), JSON.stringify(ab));
  await weiter(); { const st = (await db()).private.stand; ok('Runde wieder gestartet', st.phase === 'intro' && st.bi === 2 && M.technik.filme.filter((f) => f.pfad).length === 1 && M.technik.filme.find((f) => f.pfad).pfad.endsWith('Erklärfilm Keypad.mp4'), JSON.stringify({ st, filme: M.technik.filme })); }
  // F1 Multiple Choice: Anna und Ben richtig (B), Carla falsch, Dora antwortet nicht
  // Rundenstart: „Jetzt kommt …“ auf der Leinwand (bleibt stehen) und der Jingle; erst WEITER startet Frage 1
  M.technik.toene = []; await weiter(); await pult.waitForTimeout(300);
  ok('Töne beim Laden vorbereitet (Jingles, Namen per Computerstimme)', M.technik.vorbereitet?.pfade?.some((x) => x.endsWith('Runde_Start.mp3')) && ['Anna', 'Ben', 'Carla', 'Dora'].every((n) => M.technik.vorbereitet.sprich.includes(n)), JSON.stringify(M.technik.vorbereitet));
  ok('Rundenstart: Jingle und Jetzt kommt', (await db()).private.stand.phase === 'start' && (await db()).public.leinwand.jetzt === SP && M.technik.toene.some((x) => x.pfad?.endsWith('Soundscheme/Conformed Files/Runde_Start.mp3')), JSON.stringify({ st: (await db()).private.stand, t: M.technik.toene }));
  ok('Leinwand: Jetzt kommt', await lw.waitForFunction((t) => document.querySelector('.szene.jetzt.an')?.innerText.includes(t), SP, { timeout: 5000 }).then(() => true, () => false), await lw.innerText('body'));
  await lw.waitForTimeout(4500); await shot(lw, 'leinwand-jetzt');
  await weiter(); ok('Frage zeigen', (await text()).includes('Wartet auf Freigabe') && await warte(handys.Anna, 'noch gesperrt') && await handys.Anna.isDisabled('[data-wert=B]'));
  ok('Lösung nur im Pult', (await text()).toLowerCase().includes('lösung, nur im pult') && !(await text(handys.Anna)).toLowerCase().includes('lösung'));
  await weiter(); ok('Zeit läuft', await warte(handys.Anna, ' s') && !(await handys.Anna.isDisabled('[data-wert=B]')));
  ok('Zuruf Antworten', (await handys.Anna.innerText('.los')) === 'Antworten!' && await breit(handys.Anna));
  fs.writeFileSync(VJ, '{ "build": "999912312359" }\n'); await vorn(handys.Anna); await handys.Anna.waitForTimeout(800);
  ok('kein Fenster während der Frage', (await handys.Anna.locator('#neuversion').count()) === 0); fs.writeFileSync(VJ, vAlt);
  await shot(handys.Anna, '3-mc');
  { const t = await pult.innerText('.fk'); ok('Frage: Lösung, leere Felder fallen weg', t.includes('LÖSUNG') && !t.includes('HINWEIS ZUR FRAGE') && !t.includes('ERKLÄRUNG ZUR AUFLÖSUNG') && !t.includes('ABLAUF'), t); }
  await tippe('Anna', '[data-wert=B]'); await tippe('Ben', '[data-wert=B]'); await tippe('Carla', '[data-wert=C]');
  ok('Antwort abgeschickt', await warte(handys.Anna, 'Antwort ist abgeschickt'));
  ok('Pult zählt', await warte(pult, '3 von 4 geantwortet'), await text());
  // Antwortliste (Martin, 13.12.2026): Reihenfolge des Drückens, Antwort, Punkt richtig/falsch, grau wer noch fehlt
  { const li = await pult.$$eval('.rang.antworten li', (l) => l.map((x) => [x.innerText.replace(/\s+/g, ' '), x.querySelector('.okp')?.className || '']));
    ok('Antwortliste nach Zeit, mit richtig/falsch', li.length === 4 && li[0][0].includes('Anna') && li.slice(0, 3).map((x) => x[1]).join() === 'okp g,okp g,okp r' && li[3][0].includes('Dora') && li[3][0].includes('noch keine Antwort'), JSON.stringify(li)); }
  // Timer-Ton: endet bei 0; bei 20 s Countdown startet er nach 10 s, hier (Testrunde 10 s) sofort
  ok('Timer-Ton läuft', (M.technik.toene || []).some((x) => x.timer && /Timer_10\.mp3$/.test(x.pfad)), JSON.stringify(M.technik.toene));
  { const vor = M.technik.tonStopp || 0; M.technik.toeneVor = (M.technik.toene || []).length;
  await weiter(); ok('Lösung im Pult', (await text()).includes('2 von 3 richtig'), await text());
  ok('Timer-Ton verstummt bei vorzeitigem WEITER', (M.technik.tonStopp || 0) === vor + 1); }
  ok('Anna richtig', await warte(handys.Anna, 'Richtig!')); ok('Carla falsch', await warte(handys.Carla, 'Leider falsch')); ok('Dora keine', await warte(handys.Dora, 'Keine Antwort'));
  ok('keine Punkte auf dem Handy', !/Punkte/.test(await text(handys.Anna)));
  await shot(handys.Carla, '4-falsch');
  await weiter(); ok('Schnellste', (await pult.innerText('.pill')) === 'Anna' && (await text()).includes('Schnellste Kuh') && await warte(handys.Ben, 'Die schnellste Kuh'), await text());
  ok('Schnellste Kuh: zweiter Schritt nur die Kuh', (await text(handys.Ben)).toLowerCase().includes('die schnellste kuh war') && !(await text(handys.Ben)).includes('war am schnellsten') && !(await text(handys.Ben)).toLowerCase().includes('lösung') && !/\d,\d\d s/.test(await text(handys.Ben)), await text(handys.Ben));
  ok('Name der Kuh wird angesagt', (M.technik.toene || []).slice(M.technik.toeneVor).some((x) => x.sprich === 'Anna' || /Anna/.test(x.pfad || '')), JSON.stringify(M.technik.toene.slice(M.technik.toeneVor)));
  // Vorschau auf Frage 2 (Martin, 13.12.2026): Lösung im WEITER-Feld, Werte als Felder; Zahl eintippen
  ok('Als Nächstes zeigt die nächste Frage mit Lösung', /Lösung: \S/.test(await pult.innerText('.nxt')) && (await pult.innerText('.nxt')).includes('FRAGE 2') && (await pult.$$('.nxt .stp')).length > 0, await pult.innerText('.nxt'));
  await pult.fill('input.zf[data-z=n][data-k=dauer]', '15'); await pult.press('input.zf[data-z=n][data-k=dauer]', 'Enter'); await pult.waitForTimeout(300);
  ok('Zeit für Frage 2 eingetippt, orange markiert', (await db()).private.stand.vorgabe?.dauer === 15 && await pult.isVisible('.stp.anders input[data-k=dauer][data-z=n]'), JSON.stringify((await db()).private.stand));
  await shot(handys.Ben, '4b-schnellste');
  let st = (await db()).private.stand; ok('Punkte MC', st.pp[ANNA] === 8 && st.pp[BEN] === 4 && !st.pp[CARLA], JSON.stringify(st.pp));
  await shot(pult, '3-schnellste');

  // QR-Code jederzeit auf der Leinwand (nicht auf dem Pult): Taste Q oder Knopf, esc oder Knopf blendet aus
  const lwQr = () => lw.evaluate(() => !!document.querySelector('.szene.spiel.an svg') && document.querySelector('.szene.spiel.an').innerText.includes('TEST'));
  await pult.keyboard.press('q'); await pult.waitForTimeout(300);
  ok('QR per Q auf der Leinwand, nicht im Pult', (await db()).public.leinwand.qr === true && await lw.waitForFunction(() => !!document.querySelector('.szene.spiel.an svg'), null, { timeout: 3000 }).then(() => true, () => false) && await lwQr() && !(await pult.isVisible('.qrgross')) && (await pult.innerText('.qrknopf')).includes('Leinwand'));
  await lw.waitForTimeout(4500); await shot(lw, 'leinwand-qr');
  await pult.keyboard.press('Escape'); await pult.waitForTimeout(300); ok('QR weg per esc', !(await db()).public.leinwand.qr && await lw.waitForFunction(() => !document.querySelector('.szene.spiel.an'), null, { timeout: 3000 }).then(() => true, () => false));
  await klick('.qrknopf'); await pult.waitForTimeout(300); ok('QR per Knopf', (await db()).public.leinwand.qr === true); await klick('.qrknopf'); await pult.waitForTimeout(300); ok('QR weg per Knopf', !(await db()).public.leinwand.qr);
  // Maus über dem Handy-Zähler: wer eingewählt ist
  await pult.hover('.code.wer'); await pult.waitForTimeout(200);
  ok('Handy-Zähler zeigt Namen', await pult.isVisible('.werpop') && (await pult.innerText('.werpop')).includes('Anna'), await pult.innerText('.werpop').catch(() => ''));
  await shot(pult, '3b-wer'); await pult.mouse.move(5, 500);
  // F2 Buchstabe, Schalter je Frage im Pult: Zeit gleich mit starten, Auflösung in einem Schritt, Punkte 5
  await klick('[data-a=zeitN]'); ok('Schalter Zeit', (await text()).includes('Frage 2 mit Zeit starten'), await text());
  await weiter(); ok('F2 startet mit Zeit und eingetippter Zeit', (await db()).private.stand.phase === 'time' && (await db()).private.stand.dauer === 15 && !(await db()).private.stand.vorgabe && await warte(handys.Carla, ' s') && !(await handys.Carla.isDisabled('[data-wert=K]')));
  await klick('[data-a=plus][data-v=pts]'); ok('Punkte 5', (await db()).private.stand.pts === 5);
  await klick('[data-a=plus][data-v=dauer]'); ok('Zeit läuft und ist verlängert', (await db()).private.stand.dauer === 20);
  await klick('[data-a=zwei]'); ok('Schalter Auflösung', (await text()).includes('Lösung und Schnellste Kuh zeigen'), await text());
  await tippe('Carla', '[data-wert=K]'); await tippe('Dora', '[data-wert=X]'); await warte(pult, '2 von 4'); await weiter();
  ok('Auflösung in einem Schritt', (await text()).includes('1 von 2 richtig') && (await pult.innerText('.pill')) === 'Carla' && await warte(handys.Carla, 'Die schnellste Kuh'), await text());
  st = (await db()).private.stand; ok('Punkte Buchstabe', st.pp[CARLA] === 9 && !st.pp[DORA] && st.pts === 5, JSON.stringify(st));

  // F3 Zahl mit Tausenderpunkt und Komma: Ben „1234“, Dora „1234,0“, Anna „1235“
  await weiter(); await weiter();
  for (const [n, z] of [['Ben', '1234'], ['Dora', '1234,0'], ['Anna', '1235']]) { for (const k of z) await tippe(n, `[data-taste="${k}"]`); await tippe(n, '[data-senden=zahl]'); }
  await warte(pult, '3 von 4'); await weiter(); ok('Zahl richtig', await warte(handys.Dora, 'Richtig!') && await warte(handys.Anna, 'Leider falsch')); await weiter();
  st = (await db()).private.stand; ok('Punkte Zahl', st.pp[BEN] === 12 && st.pp[DORA] === 4, JSON.stringify(st.pp));

  // F4 Sequence: Anna tippt die richtige Reihenfolge, Ben eine falsche (gemischt angezeigt)
  await weiter(); await weiter();
  { let d = await db(); for (let k = 0; k < 40 && d.public.q?.bild !== true; k++) { await pult.waitForTimeout(150); d = await db(); }
    ok('Bildfrage: Pult meldet Bild erst, wenn es liegt', d.public.q?.bild === true && /^q\d+_3_/.test(d.public.q.id) && !!d.bilder?.[d.public.q.id], JSON.stringify(d.public.q)); }
  for (const n of ['Anna', 'Ben']) { await handys[n].waitForSelector('[data-bildweg] img', { timeout: 8000 }); await tippe(n, '[data-bildweg]'); }
  await pult.waitForTimeout(450);   // so lange sind die Antworten nach der Bildkarte gegen Doppeltipp gesperrt
  await shot(handys.Anna, '5-sequence');
  for (const t of ['Eins', 'Zwei', 'Drei', 'Vier']) await tippe('Anna', `[data-folge]:has-text("${t}")`);
  await tippe('Anna', '[data-senden=folge]');
  for (const t of ['Zwei', 'Eins', 'Drei', 'Vier']) await tippe('Ben', `[data-folge]:has-text("${t}")`);
  await tippe('Ben', '[data-folge]:has-text("Vier")'); await tippe('Ben', '[data-folge]:has-text("Vier")'); await tippe('Ben', '[data-senden=folge]');
  await warte(pult, '2 von 4'); await weiter(); ok('Sequence', await warte(handys.Anna, 'Richtig!') && await warte(handys.Ben, 'Leider falsch'), await text(handys.Ben));
  ok('Antwort lesbar', (await text(handys.Anna)).includes('Eins → Zwei → Drei → Vier'));
  await weiter();

  // F5 Nearest: Lösung 100; Carla 98, Dora 102 (gleich nah, Carla ist schneller und gewinnt allein), Ben 150
  { const w = await pult.evaluate(async () => { const v = document.querySelector('meta[name=sqz-build]').content, L = await import(`/app/js/live.js?v=${v}`), p = { a: 'A', b: 'B', c: 'C' }; return [L.werte('nearest', 100, { a: { value: '90', ms: 3000 }, b: { value: '90', ms: 2000 }, c: { value: '1', ms: 10 } }, p), L.werte('nearest', 100, { a: { value: 'x', ms: 1 } }, p), L.werte('nearest', 2.49, { a: { value: '2,39', ms: 3000 }, b: { value: '2,59', ms: 9000 } }, p)].map((x) => [x.treffer.join(), x.schnellster?.pid || '']); });
    ok('gleicher Betrag: der Schnellere, nicht der Schnellste überhaupt', JSON.stringify(w) === '[["B","B"],["",""],["A","A"]]', JSON.stringify(w)); }
  await weiter(); await weiter(); ok('Nearest: 15 Sekunden Standard, nicht als Abweichung markiert', (await db()).private.stand.dauer === 15 && !(await pult.$('.stp.anders input[data-k=dauer][data-z=j]'))); ok('Knopf heißt Antwort absenden', (await handys.Carla.innerText('[data-senden=zahl]')).trim() === 'Antwort absenden'); ok('Zuruf Zahl eingeben', (await handys.Carla.innerText('.los')) === 'Zahl eingeben');
  for (const [n, z] of [['Carla', '98'], ['Dora', '102'], ['Ben', '150']]) { for (const k of z) await tippe(n, `[data-taste="${k}"]`); await tippe(n, '[data-senden=zahl]'); }
  await warte(pult, '3 von 4'); await weiter(); ok('Nearest Pult', (await text()).includes('Am nächsten: Carla') && !(await text()).includes('Carla, Dora'), await text());
  ok('Nearest Handy', await warte(handys.Carla, 'Du warst am nächsten dran!') && await warte(handys.Dora, 'Gleich nah dran, aber langsamer') && await warte(handys.Ben, 'Leider nicht am nächsten'));
  await weiter(); ok('Nearest schnellste', (await pult.innerText('.pill')) === 'Carla' && (await text()).includes('am nächsten dran'), await text());
  st = (await db()).private.stand; ok('Punkte Nearest', st.pp[CARLA] === 17 && st.pp[DORA] === 4, JSON.stringify(st.pp));

  // F6 Buzzin: Ben buzzt, falsch, gesperrt; dann Carla, richtig
  M.technik.filme = []; M.technik.steuer = [];
  await weiter(); ok('Buzzer frei', (await text()).includes('Buzzer frei') && await warte(handys.Ben, 'BUZZ'));
  // Clip je Frage: startet mit „Buzzer frei“ und bleibt am Ende stehen (halten)
  { const c = M.technik.filme.filter((f) => f.pfad).pop(); ok('Clip startet mit der Frage', c && c.pfad.endsWith('Medien/F0006 Clip.mp4') && c.halten === true, JSON.stringify(M.technik.filme));
    await pult.evaluate((id) => dispatchEvent(new CustomEvent('sqz-leinwand', { detail: { art: 'laeuft', id } })), c.id); await pult.waitForTimeout(150);
    ok('Filmkasten zeigt den Clip', (await pult.innerText('.fkasten')).includes('Frage 6: Clip'), await pult.innerText('.fkasten')); }
  await shot(handys.Ben, '6-buzzer');
  await tippe('Ben', '[data-buzz]'); ok('Buzz im Pult', await warte(pult, 'Ben ist dran'), await text());
  ok('Buzz: genau dieser Clip pausiert', M.technik.steuer.at(-1) === 'pause', JSON.stringify(M.technik.steuer));
  ok('Ben ist dran', await warte(handys.Ben, 'Du bist dran!') && await warte(handys.Anna, 'ist dran'));
  ok('Du bist dran: Bildschirm orange', (await handys.Ben.locator('.sc.dran').count()) === 1 && (await handys.Anna.locator('.sc.dran').count()) === 0);
  await handys.Ben.waitForTimeout(1000); await shot(handys.Ben, '7-dran');
  // Alles zur Frage passt auf einen kleineren Mac-Bildschirm, auch mit langem Hinweis und langer Erklärung (Martin, 14.12.2026)
  { const lang = 'Ein langer Text zum Vorlesen über die ganze Breite. '.repeat(6), erk = Array.from({ length: 4 }, (_, k) => `${k + 1}. Antwort mit Jahr ${1990 + k}`).join('\n');
    for (const [w, h] of [[1440, 820], [1280, 720]]) {
      await pult.setViewportSize({ width: w, height: h }); await pult.waitForTimeout(100);
      const r = await pult.evaluate(([lang, erk]) => { const k = document.querySelector('.fk'); k.querySelectorAll('.ff.passt').forEach((x) => x.remove());
        k.insertAdjacentHTML('beforeend', `<div class="ff passt hin"><span>Hinweis zur Frage, zum Vorlesen</span><p>${lang}</p></div><div class="ff passt erkl"><span>Erklärung zur Auflösung</span><p>${erk}</p></div>`); dispatchEvent(new Event('resize'));
        const ab = (s) => document.querySelector(s).getBoundingClientRect().bottom;
        const ueber = [...k.querySelectorAll('.passt > p, .ftext')].some((el) => el.scrollHeight > el.clientHeight + 1);
        return { seite: document.scrollingElement.scrollHeight <= innerHeight + 1, nav: ab('.nav2') <= innerHeight, weiter: ab('.weiter') <= innerHeight, wtg: ab('.wtg') <= innerHeight, ueber, fs: getComputedStyle(k).getPropertyValue('--fs') }; }, [lang, erk]);
      // 1440×820 ist ein kleiner Mac (MacBook Air 13" mit Menüleiste und Fensterleiste): dort muss alles ganz zu sehen sein;
      // noch kleiner bleiben WEITER und die Sprünge sichtbar, ein sehr langer Text darf dann im Feld scrollen
      ok(`Frage passt ohne Scrollen auf ${w}×${h}`, r.seite && r.nav && r.weiter && r.wtg && (h < 800 || !r.ueber), JSON.stringify(r));
      await shot(pult, `3y-eng-${h}`);
    }
    await pult.setViewportSize({ width: 1440, height: 1000 }); }
  { const t = await handys.Ben.innerText('.sc.dran p'); ok('Spruch aus dem Pool', t.length > 3 && !/Sag laut/.test(t), t); }
  await pult.keyboard.press('f'); await pult.waitForTimeout(200);
  ok('Ben gesperrt', await warte(handys.Ben, 'Gesperrt') && (await text()).includes('1 gesperrt'), await text(handys.Ben));
  ok('Töne: Name beim Buzz (Computerstimme, keine Datei für Ben), Falsch-Ton', M.technik.toene.some((x) => x.sprich === 'Ben') && M.technik.toene.some((x) => x.pfad?.endsWith('Nicht_Korrekt.mp3')), JSON.stringify(M.technik.toene));
  ok('Falsch: Clip läuft weiter', M.technik.steuer.at(-1) === 'spiel' && !M.technik.filme.some((f) => f.aus), JSON.stringify({ s: M.technik.steuer, f: M.technik.filme }));
  await klick('[data-a=ansicht]'); ok('Spieler mit Status', (await pult.locator('.rang li', { hasText: 'Ben' }).innerText()).includes('gesperrt') && (await pult.locator('.rang li', { hasText: 'Carla' }).innerText()).includes('offen'), await text());
  // Martin entscheidet: Klick auf „gesperrt“ entsperrt (Ben darf wieder buzzern); Zurück nimmt es zurück
  await klick('.rang li:has-text("Ben") [data-a=entsperren]'); await pult.waitForTimeout(200);
  ok('Entsperren per Klick', !Object.keys((await db()).private.stand.locks || {}).length && !(await db()).public.locks && (await text()).includes('Alle Buzzer frei') && await handys.Ben.waitForFunction(() => !document.body.innerText.includes('Gesperrt'), null, { timeout: 8000 }).then(() => true, () => false), JSON.stringify((await db()).private.stand.locks));
  await klick('[data-a=zurueck]'); ok('Zurück sperrt wieder', (await text()).includes('1 gesperrt') && await warte(handys.Ben, 'Gesperrt'), await text());
  // Pult neu laden: der Stand bleibt
  await pult.reload(); await ruhe(); await warte(pult, 'Buzzer frei', 15000); ok('Stand nach Neuladen', (await text()).includes('FRAGE 6 VON 6') && (await text()).includes('1 gesperrt'), await text());
  await warte(handys.Carla, 'BUZZ'); await tippe('Carla', '[data-buzz]'); await warte(pult, 'Carla ist dran'); ok('Reihenfolge des Buzzerns', (await text()).includes('Reihenfolge des Buzzerns') && (await pult.locator('.rang li', { hasText: 'Ben' }).innerText()).includes('gesperrt'), await text());
  await pult.keyboard.press('r'); await pult.waitForTimeout(200);
  ok('Carla hat es gewusst', await warte(handys.Anna, 'Carla hat es gewusst') && await warte(handys.Carla, 'Richtig') && M.technik.toene.some((x) => x.pfad?.endsWith('/Korrekt.mp3')));
  ok('Richtig: Auflösung auf die Leinwand', M.technik.filme.filter((f) => f.pfad).pop()?.pfad.endsWith('Medien/F0006 Auflösung.png'), JSON.stringify(M.technik.filme));
  st = (await db()).private.stand; ok('Punkte Buzzin', st.pp[CARLA] === 21 && st.pp[BEN] === 12 && st.pp[ANNA] === 16, JSON.stringify(st.pp));
  // Zurück nimmt R wieder zurück, dann noch einmal R
  await klick('[data-a=zurueck]'); st = (await db()).private.stand; ok('Zurück', st.phase === 'buzzed' && st.pp[CARLA] === 17, JSON.stringify(st));
  // Noch einmal Zurück: Buzzer frei für alle, Carlas alter Buzz zählt nicht mehr; buzzert Anna, ist Anna dran (28.12.2026)
  await klick('[data-a=zurueck]'); await pult.waitForTimeout(400); ok('Zurück: Buzzer wieder frei', (await db()).private.stand.phase === 'open' && await warte(handys.Carla, 'BUZZ') && await warte(handys.Anna, 'BUZZ'), await text());
  await tippe('Anna', '[data-buzz]'); ok('Zurück: neuer Buzz zählt, nicht der alte', await warte(pult, 'Anna ist dran'), await text());
  await klick('[data-a=zurueck]'); await warte(handys.Carla, 'BUZZ'); await tippe('Carla', '[data-buzz]'); ok('Zurück: Carla kann noch einmal buzzern', await warte(pult, 'Carla ist dran'), await text());
  await pult.keyboard.press('r'); await pult.waitForTimeout(150);

  // 4 Runde beenden, Siegerverkündung: Orange (Anna 16, Ben 12) = 14; Blau (Carla 21, Dora 8; Emil fehlt) = 14,5
  M.technik.toene = []; await weiter(); ok('End-Jingle', M.technik.toene.some((x) => x.pfad?.endsWith('Runde_Ende.mp3')), JSON.stringify(M.technik.toene));
  ok('Runde beendet', (await text()).includes('Runde beendet') && await handys.Anna.waitForSelector('.sc.dia img', { timeout: 10000 }).then(() => true, () => false), await text(handys.Anna));
  ok('Pult: Auf den Handys „Lounge“ mit Miniatur', (await pult.innerText('.box.handy')).includes('Lounge') && (await pult.locator('.box.handy .hmini img').count()) === 1, await pult.innerText('.box.handy'));
  // Lauftext (Martin, 13.12.2026): unter Technik senden → zurück in die Show; die Handys zeigen statt der Bilder den Text, das Pult blinkt
  await pult.goto(B + '/app/#technik'); await ruhe(); await pult.waitForSelector('[data-i=lauftext]', { state: 'attached' });
  if (!(await pult.isVisible('[data-i=lauftext]'))) await pult.click('details.klapp[data-k=lauftext] > summary');
  await pult.fill('[data-i=lauftext]', 'Gleich geht es weiter!'); await klick('[data-a=ltsenden]');
  ok('Lauftext: zurück in die Show', await pult.waitForFunction(() => location.hash === '#show', null, { timeout: 5000 }).then(() => true, () => false) && await warte(pult, 'Runde beendet', 15000));
  ok('Lauftext: Handy zeigt den Text statt der Bilder', await handys.Anna.waitForSelector('.lauf span', { timeout: 8000 }).then(() => true, () => false) && (await handys.Anna.innerText('.lauf')).includes('Gleich geht es weiter!') && !(await handys.Anna.locator('.sc.dia img').count()), await text(handys.Anna));
  await handys.Anna.waitForTimeout(1500); await shot(handys.Anna, 'handy-lauftext');
  ok('Lauftext: Pult blinkt unter „Auf den Handys“', await pult.waitForSelector('.box.handy a.hlauf', { timeout: 5000 }).then(() => true, () => false) && (await pult.innerText('.box.handy')).includes('Lounge · Lauftext'), await pult.innerText('.box.handy'));
  await shot(pult, '3x-lauftext');
  await pult.click('.box.handy a.hlauf'); ok('Lauftext: Klick führt zur Technik', await pult.waitForFunction(() => location.hash === '#technik', null, { timeout: 5000 }).then(() => true, () => false));
  await ruhe(); await pult.waitForSelector('[data-a=ltweg]', { state: 'attached' }); if (!(await pult.isVisible('[data-a=ltweg]'))) await pult.click('details.klapp[data-k=lauftext] > summary');
  await klick('[data-a=ltweg]'); ok('Lauftext gelöscht: Bilder kommen wieder', await handys.Anna.waitForSelector('.sc.dia img', { timeout: 15000 }).then(() => true, () => false) && !(await handys.Anna.locator('.lauf').count()));
  await pult.goto(B + '/app/#show'); await ruhe(); await warte(pult, 'Runde beendet', 15000);
  { const d = (await db()).public.dia || []; ok('Diashow: Standardbilder und Wappen', d.length === 4 && d.some((b) => b.team === 'Team Orange') && !d.some((b) => b.team === 'Team Blau'), JSON.stringify(d));
    await handys.Anna.waitForTimeout(500); await shot(handys.Anna, '8-diashow'); }
  { const d = (await db()).public.dia || [], art = (x) => (x.logo ? 'L' : x.team ? 'W' : 'S'), kette = d.map(art).join('');
    ok('Diashow: beginnt mit Logo, gut gemischt', d[0]?.logo && !/LL/.test(kette) && !/WW|SS/.test(kette.replace(/L/g, '').slice(0, 2 * Math.min(...['W', 'S'].map((x) => kette.split(x).length - 1)))) && await handys.Anna.waitForSelector('.sc.dia', { timeout: 10000 }).then(() => true, () => false), kette);
    ok('Diashow: Funkeln sichtbar, Einlass-Linien aus', await handys.Anna.waitForFunction(() => { const c = [...document.querySelectorAll('canvas')]; return c.some((x) => x.style.opacity === '1' && x.style.transition.includes('2.4s ease-in-out') && !x.style.display); }, null, { timeout: 5000 }).then(() => true, () => false));
  ok('Diashow: Staff auf der Bühne durchsichtig über dem Funkeln, Boden unten', await handys.Anna.waitForSelector('.sc.dia.buehne img.tvoll.buehne', { timeout: 45000 }).then(() => true, () => false) && await handys.Anna.evaluate(() => { const s = getComputedStyle(document.querySelector('.sc.dia.buehne')), i = getComputedStyle(document.querySelector('img.tvoll.buehne')); return s.backgroundColor === 'rgba(0, 0, 0, 0)' && i.objectPosition === '50% 100%' && document.querySelector('img.tvoll.buehne').src.startsWith('data:image/avif'); }));
  { const d = await db(); const b = Object.values(d.bilder || {}); ok('Bilder in der Datenbank als AVIF (über die Mac-App)', b.length > 0 && b.every((x) => String(x).startsWith('data:image/avif')) && (d.public.dia || []).some((x) => x.frei) && M.technik.avif > 0, JSON.stringify({ n: b.length, art: b.map((x) => String(x).slice(0, 16)), dia: d.public.dia })); }
  await handys.Anna.waitForTimeout(1800); if (process.env.BUEHNE) await handys.Anna.waitForFunction(() => document.querySelector('img.tvoll.buehne')?.naturalHeight > 500, null, { timeout: 45000 }).catch(() => {}), await handys.Anna.waitForTimeout(1800); await shot(handys.Anna, 'handy-buehne');
    await handys.Anna.waitForTimeout(2500); await shot(handys.Anna, '8b-diashow-funkeln'); }
  // Pause (Martin, 14.12.2026): nach Jovis' Film von selbst zum Pausenblock; Leinwand: Logo hoch, „Wir machen Pause“, Countdown aus dem Abend
  M.technik.filme = []; await weiter(); ok('Pausenfilm an die Leinwand', M.technik.filme.length === 1, JSON.stringify(M.technik.filme));
  await pult.evaluate((id) => { dispatchEvent(new CustomEvent('sqz-leinwand', { detail: { art: 'laeuft', id } })); dispatchEvent(new CustomEvent('sqz-leinwand', { detail: { art: 'ende', id } })); }, M.technik.filme[0].id); await pult.waitForTimeout(400);
  { const p = (await db()).public.leinwand || {}; ok('Pause: nach dem Film von selbst, Countdown aus dem Abend', (await text()).includes('Countdown auf der Leinwand bis') && p.pause?.bis > Date.now() + 3000 && p.pause.bis < Date.now() + 6500, JSON.stringify(p)); }
  ok('Pause: Leinwand zeigt Text und Countdown', await lw.waitForFunction(() => { const g = document.querySelector('.szene.grund.an.pause'); return g && g.querySelector('.ptext').textContent === 'Wir machen Pause' && /^00:0[1-6]$/.test(g.querySelector('.puhr').textContent); }, null, { timeout: 5000 }).then(() => true, () => false), await lw.innerText('body'));
  await lw.waitForTimeout(2600); await shot(lw, '9-pause');
  ok('Pause um: „Gleich geht\'s weiter“, Uhr weg', await lw.waitForFunction(() => { const g = document.querySelector('.szene.grund.pause.um'); return g && g.querySelector('.ptext').textContent === "Gleich geht’s weiter" && g.querySelector('.puhr').textContent === ''; }, null, { timeout: 9000 }).then(() => true, () => false), await lw.innerText('body'));
  await shot(lw, '9b-pause-um');
  // Zurück zum Pausenfilm (Martin, 14.12.2026): der Film steht wieder im Filmkasten und lässt sich nochmal abspielen
  await klick('[data-a=zurueck]'); { const k = await pult.innerText('.fkasten'); ok('Zurück zum Film: Film im Kasten, Nochmal', k.includes('Jovis tanzt') && !!(await pult.$('[data-a=fnochmal]:not([disabled])')), k); }
  M.technik.filme = []; await klick('[data-a=fnochmal]'); ok('Nochmal spielt den Pausenfilm', M.technik.filme.length === 1, JSON.stringify(M.technik.filme));
  await pult.evaluate((id) => { dispatchEvent(new CustomEvent('sqz-leinwand', { detail: { art: 'laeuft', id } })); dispatchEvent(new CustomEvent('sqz-leinwand', { detail: { art: 'ende', id } })); }, M.technik.filme[0].id); await pult.waitForTimeout(400);
  ok('nach dem Nochmal wieder in der Pause, Countdown läuft weiter', (await text()).includes('Countdown auf der Leinwand bis'), await text());
  await weiter(); ok('nach der Pause: Leinwand wieder ohne Pausentext', await lw.waitForFunction(() => !document.querySelector('.szene.grund.pause'), null, { timeout: 5000 }).then(() => true, () => false));
  ok('Sieger im Pult', (await text()).includes('Siegerteam: Team Orange') && /12,5/.test(await text()), await text());
  ok('Handys verraten nichts', !/12,5|Sieger/.test(await text(handys.Anna)), await text(handys.Anna));
  await shot(pult, '4-sieger');
  await weiter(); ok('Ende', await warte(handys.Ben, 'Danke fürs Mitspielen'));

  // 5 Handy freigeben: Name lässt sich neu wählen
  const lauf1 = (await db()).private.stand.lauf, buzz1 = Object.keys((await db()).buzzes || {});
  await klick('.dotmenu summary'); await klick('[data-a=vonvorn]'); ok('von vorn', (await db()).private.stand.bi === 0 && !(await db()).answers);
  // Handys merken sich Buzzes und Bilder unter ihrem Schlüssel; nach „Von vorn“ müssen es andere Schlüssel sein
  const lauf2 = (await db()).private.stand.lauf; ok('von vorn: neue Kennung', !!lauf1 && !!lauf2 && lauf1 !== lauf2 && buzz1.length > 0 && buzz1.every((k) => k.endsWith(lauf1)), JSON.stringify([lauf1, lauf2, buzz1]));
  ok('Show: im Einlass nur noch der Status, kein Freigeben', !(await pult.locator('[data-a=frei]').count()) && (await text()).includes('eingewählt'), await text());
  // Freigeben jetzt auf der Spielerseite (Martin, 13.12.2026): eingewählt mit Pfeil „<Name> freigeben“ statt ✕
  await pult.goto(B + '/app/#spieler'); await ruhe(); await pult.waitForSelector(`.spz[data-p=${ANNA}] [data-a=pfrei]:not([hidden])`, { timeout: 8000 }).catch(() => {});
  ok('Spieler: eingewählt mit Freigeben statt ✕', (await pult.getAttribute(`.spz[data-p=${ANNA}] [data-a=pfrei]`, 'title')) === 'Anna freigeben' && await pult.isVisible(`.spz[data-p=${ANNA}] [data-a=pfrei]`) && !(await pult.isVisible(`.spz[data-p=${ANNA}] [data-a=pweg]`)));
  await shot(pult, '5-spieler-freigeben');
  await klick(`[data-a=pfrei][data-v=${ANNA}]`); ok('freigegeben', await warte(handys.Anna, 'Wähl Deinen Namen aus'));

  ok('keine Fehler auf den Seiten', !errs.length, errs.join('\n'));
  await br.close();
  const { n, bad } = M.stand(); console.log(`${n} Prüfungen, ${bad} Fehler`); console.log('ERRORS', JSON.stringify(errs));
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
