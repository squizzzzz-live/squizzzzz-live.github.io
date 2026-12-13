// Fragenmanager F3: Dalli Deck 4 komplett prüfen und freigeben. Originale werden nur gelesen, „00 SQUIZZZzZe“ liegt in einem Wegwerf-Ordner.
const V_ = require('fs').readFileSync(__dirname + '/.work/app/index.html', 'utf8').match(/sqz-build" content="(\d+)/)[1];
const { chromium } = require('playwright'), fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto');
const ROOT = path.join(os.homedir(), 'Desktop/SQUIZZZzZ'), B = 'http://localhost:8770', TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'sqz-f3-')), NEU = path.join(TMP, '00 SQUIZZZzZe');
const VAULT = path.join(os.homedir(), 'Library/Mobile Documents/iCloud~md~obsidian/Documents/SQUIZZZzZ Operating System');
const sha = (x) => crypto.createHash('sha256').update(x).digest('hex'), fsha = (p) => sha(fs.readFileSync(p));
let n = 0, bad = 0; const ok = (name, c, info = '') => { n++; if (!c) { bad++; console.log('FEHLER', name, String(info).slice(0, 300)); } };
const echt = (p) => (p === '00 SQUIZZZzZe' || p.startsWith('00 SQUIZZZzZe/') ? path.join(TMP, p) : path.join(ROOT, p));
const labels = {}; let verweigern = 0, schreiben = 0, zaehl = 0;
const keep = (p, ext) => { const d = path.join(NEU, '_App/Versionen', path.relative(NEU, p)); fs.mkdirSync(d, { recursive: true }); fs.copyFileSync(p, path.join(d, String(++zaehl).padStart(6, '0') + ext)); };
const put = (p, base, make, s) => { const z = path.join(NEU, p), have = fs.existsSync(z) ? fsha(z) : ''; if (have === s) return { status: 'unverändert', sha: s }; if (have !== base) return { status: 'konflikt', sha: have }; fs.mkdirSync(path.dirname(z), { recursive: true }); if (have) keep(z, path.extname(z)); make(z); schreiben++; return { status: 'geschrieben', sha: s }; };
const mac = async ({ cmd, args: a }) => {
  if (cmd === 'info') return { version: 'test', games: true, media: true, gamesDir: '00 SQUIZZZzZe', layout: 2, rootFound: true, root: ROOT };
  if (cmd === 'sqNotes') return { notes: fs.readdirSync(VAULT).filter((f) => /^SQ-0\d\d-.*\.md$/.test(f)).map((name) => ({ name, text: fs.readFileSync(path.join(VAULT, name), 'utf8') })), pending: [] };
  if (cmd === 'read') return fs.readFileSync(echt(a.path), 'utf8');
  if (cmd === 'list') { let l = fs.readdirSync(echt(a.path), { withFileTypes: true }); if (a.path === '') l = [...l.filter((e) => e.name !== '00 SQUIZZZzZe'), ...fs.readdirSync(TMP, { withFileTypes: true })]; return l.filter((e) => !e.name.startsWith('.')).map((e) => ({ name: e.name, dir: e.isDirectory(), size: 0 })); }
  if (cmd === 'gameRead') { const z = path.join(NEU, a.path); if (!fs.existsSync(z)) return null; const t = fs.readFileSync(z, 'utf8'); return { text: t, sha: sha(t) }; }
  if (cmd === 'gameWrite') { if (verweigern && --verweigern === 0) throw new Error('Platte voll (Test)'); return put(a.path, a.base, (z) => fs.writeFileSync(z, a.text), sha(a.text)); }
  if (cmd === 'mediaHash') return { sha: fsha(echt(a.path)), size: 1 };
  if (cmd === 'gameAdopt') { if (path.extname(a.from).toLowerCase() !== path.extname(a.path).toLowerCase()) throw new Error('Dateiart'); return put(a.path, a.base, (z) => fs.copyFileSync(echt(a.from), z, fs.constants.COPYFILE_FICLONE), fsha(echt(a.from))); }
  if (cmd === 'gameImage') { const d = Buffer.from(a.base64, 'base64'); return put(a.path, a.base, (z) => fs.writeFileSync(z, d), sha(d)); }
  if (cmd === 'gameFolders') { fs.mkdirSync(path.join(NEU, a.folder, 'Vorlagen/Clip'), { recursive: true }); return true; }
  if (cmd === 'gameLabel') { labels[a.folder] = a.color; return true; }
  throw new Error('nicht erlaubt: ' + cmd);
};
// Taschenangaben nur zur Laufzeit aus dem Steckbrief: für Money Bag sind sie Lösungen
const TASCHE = fs.readFileSync(path.join(VAULT, fs.readdirSync(VAULT).find((f) => f.startsWith('SQ-001'))), 'utf8').split('## Tasche')[1].split('\n').filter((l) => l.startsWith('|'))[2].split('|').slice(2, 6).map((x) => x.trim());
(async () => {
  const deck = path.join(ROOT, '00 Fragensammlung/Dalli-SQUIZZZzZ/00 Decks/04 Around the World'), stand = () => JSON.stringify(fs.readdirSync(deck).filter((f) => fs.statSync(path.join(deck, f)).isFile()).map((f) => [f, fsha(path.join(deck, f)), fs.statSync(path.join(deck, f)).mtimeMs]));
  const clip = (nr) => fs.readdirSync(deck).find((f) => f.startsWith(nr + ' ') && f.endsWith('.mp4'));   // keine Clip-Namen hier: sie verraten Lösungen
  const vorher = stand(); fs.mkdirSync(TMP, { recursive: true });
  // Testseite: eigene Media-Adresse, weil Chromium das Schema der Mac-App nicht kennt
  const mj = __dirname + '/.work/app/js/mac.js'; fs.writeFileSync(mj, fs.readFileSync(mj, 'utf8').replace('"sqz-media://datei/"', '"/__media/"'));
  const br = await chromium.launch(), ctx = await br.newContext({ viewport: { width: 1440, height: 1000 } }), page = await ctx.newPage(), errs = [];
  page.on('pageerror', (e) => errs.push(e.message)); page.on('dialog', (d) => d.accept());
  await page.exposeFunction('__mac', mac); await page.addInitScript((v) => { window.V = v; }, V_); await page.addInitScript(() => { window.webkit = { messageHandlers: { sqz: { postMessage: (m) => window.__mac(m) } } }; });
  await page.route('**/__media/**', (r) => { const p = echt(decodeURIComponent(new URL(r.request().url()).pathname.slice(9))); if (!fs.existsSync(p)) return r.abort(); if (p.endsWith('.png') || p.endsWith('.jpg')) return r.fulfill({ path: p }); return r.fulfill({ status: 200, contentType: 'video/mp4', body: '' }); });
  fs.mkdirSync(__dirname + '/shots', { recursive: true });
  const shot = (x) => page.screenshot({ path: `${__dirname}/shots/fragen-${x}.png` }), ruhe = () => page.waitForFunction(() => !document.getElementById('busy'), null, { timeout: 60000 });
  const klick = async (sel) => { await page.click(sel); await page.waitForTimeout(40); await ruhe(); }, text = () => page.innerText('#app'), json = (p) => JSON.parse(fs.readFileSync(path.join(NEU, p), 'utf8'));
  const start = async () => { await page.goto('about:blank'); await page.goto(B + '/app/#fragen'); await page.waitForTimeout(100); await ruhe(); };
  const gesehen = async () => { await page.waitForSelector('[data-media]'); await page.evaluate(() => { const m = document.querySelector('[data-media]'); if (m.tagName !== 'IMG') m.dispatchEvent(new Event('playing')); }); if (await page.$('img[data-media]')) await page.waitForFunction(() => !document.querySelector('[data-a=passt]').disabled); };
  const waehleBlock = async (name) => { await klick('[data-a=pruefen]'); await page.fill('#suche', name); await page.click(`[data-a=wahl][data-titel="${name}"]`); await klick('[data-a=weiter]'); };
  const DW = 'Dalli-SQUIZZZzZ, Around the World';

  await start(); await shot('1-start'); ok('leer', !(await text()).includes('Weitermachen') && !fs.existsSync(NEU));
  await page.click('.dotmenu summary'); await shot('0-menue'); await page.click('.dotmenu a[href="#show"]'); await page.waitForTimeout(200); ok('anderer Bereich', await page.evaluate(() => location.hash) === '#show' && (await text()).includes('Show')); await page.click('.dotmenu summary'); await page.click('.dotmenu a[href="#fragen"]'); await ruhe();
  await klick('[data-a=pruefen]'); ok('92 Blöcke', (await page.$$('[data-a=wahl]')).length === 92); ok('Titel eindeutig', new Set(await page.$$eval('[data-a=wahl]', (l) => l.map((x) => x.dataset.titel))).size === 92); await shot('2-waehlen'); await klick('[data-a=zurueck]');
  await waehleBlock(DW); let t = await text(); ok('Kopf', /SQUIZZZzZ\s+Dalli-SQUIZZZzZ\s+Deck\s+Around the World/.test(t), t.slice(0, 300)); ok('eingelesen', t.includes('10 eingelesen') && !t.includes('Block') && t.includes('10 gefunden')); ok('Tasche mit Angaben', t.includes(TASCHE.join(' · ')), t); ok('noch nichts geschrieben', !fs.existsSync(NEU)); await shot('3-vollstaendigkeit');

  // Abbruch mitten im Übernehmen: Nummern, _App/squizzzzz.json, Block und zwei Fragen sind da, dann „Platte voll“
  verweigern = 6; await klick('[data-a=weiter]'); ok('Abbruch gemeldet', (await text()).includes('Platte voll'));
  ok('Teilstand', fs.readdirSync(NEU + '/Dalli-SQUIZZZzZ/_App/Fragen').length < 10); verweigern = 0;
  await start(); ok('zum Weitermachen', (await text()).includes('Weitermachen')); await klick('[data-a=oeffne]');
  const F = NEU + '/Dalli-SQUIZZZzZ/_App/Fragen'; ok('nachgeholt', fs.readdirSync(F).length === 10, fs.readdirSync(F)); ok('Nummern', fs.readdirSync(F).sort().join() === Array.from({ length: 10 }, (_, i) => `F${String(i + 1).padStart(4, '0')}.json`).join());
  await shot('4-frage');
  // Großer Knopf in drei Schritten (Martin, 13.12.2026): ansehen, gehört zur Frage, passt; die Bühne hält den Knopf an seinem Platz
  const gross = () => page.$eval('button.big.prim', (b) => [b.dataset.a, b.textContent.trim(), b.disabled, Math.round(b.getBoundingClientRect().top + scrollY), Math.round(document.querySelector('.media').getBoundingClientRect().height), Math.round(document.querySelector('.card').getBoundingClientRect().height)]);
  let g1 = await gross(); ok('1. Clip ansehen', g1[0] === 'zeige' && g1[1] === 'Clip ansehen', g1.join());
  await klick('button.big.prim'); let g2 = await gross(); ok('2. Gehört zur Frage, erst nach Ansehen', g2[0] === 'passt' && g2[1] === 'Gehört zur Frage' && g2[2] === true, g2.join());
  ok('Knopf springt nicht', g1[3] === g2[3], g1[3] + ' ' + g2[3]); ok('Andere Datei unter dem Bild', !!(await page.$('.buehne + #mfehler + .row [data-a=suche]')));
  await gesehen(); await shot('5-film'); await klick('button.big.prim'); let g3 = await gross(); ok('3. Passt', g3[0] === 'ok' && g3[1] === 'Passt' && !g3[2] && g3[3] === g1[3], g3.join());
  ok('kopiert', fsha(NEU + '/Dalli-SQUIZZZzZ/Medien/F0001 Clip.mp4') === fsha(path.join(deck, clip('01')))); ok('vermerkt', json('Dalli-SQUIZZZzZ/_App/Fragen/F0001.json').medien.clip.sha256.length === 64); await klick('[data-a=ok]');
  ok('freigegeben', !!json('Dalli-SQUIZZZzZ/_App/Fragen/F0001.json').pruefung.freigabe); ok('nächste Frage', (await text()).includes('F0002'));
  for (let i = 2; i <= 10; i++) { await klick('[data-a=zeige][data-v=clip]'); await gesehen(); await klick('[data-a=passt]'); await klick('[data-a=ok]'); }
  ok('alle zehn', (await text()).includes('10 von 10 freigegeben') && (await text()).includes('Alle Fragen sind freigegeben'));
  // Ändern hebt die Freigabe auf, Moderation nicht
  await klick('[data-a=frage][data-v=F0003]'); await klick('[data-a=edit]'); await page.click('summary:has-text("Moderation")'); await page.fill('[data-e=vorlesen]', 'Test'); await shot('6-aendern'); await klick('[data-a=sichern]');
  ok('Moderation lässt Freigabe', !!json('Dalli-SQUIZZZzZ/_App/Fragen/F0003.json').pruefung.freigabe && json('Dalli-SQUIZZZzZ/_App/Fragen/F0003.json').moderation.vorlesen === 'Test');
  await klick('[data-a=edit]'); await page.fill('[data-e=text]', 'Geändert?'); await klick('[data-a=sichern]'); ok('Text hebt Freigabe auf', !json('Dalli-SQUIZZZzZ/_App/Fragen/F0003.json').pruefung.freigabe); ok('frühere Fassung da', fs.readdirSync(NEU + '/_App/Versionen/Dalli-SQUIZZZzZ/_App/Fragen/F0003.json').length >= 3); await klick('[data-a=ok]');
  // Freigabe des Blocks
  await klick('[data-a=weiter]'); ok('Titelbild fehlt', (await text()).includes('Titelbild noch nicht bestätigt') && await page.isDisabled('[data-a=weiter]')); await shot('7-freigeben');
  await klick('[data-a=zeige][data-v=erklaerfilm]'); await gesehen(); await klick('[data-a=passt]'); ok('Erklärfilm', fs.existsSync(NEU + '/Dalli-SQUIZZZzZ/Erklärfilm.mp4'));
  const bild = path.join(TMP, '00 SQUIZZZzZe/_Testbild.png'); fs.writeFileSync(bild, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'));
  await klick('[data-a=suche][data-v=titelbild]'); await page.waitForSelector('dialog[open]'); for (let i = 0; i < 4; i++) { await page.click('dialog [data-d=".."]'); await page.waitForTimeout(80); } await page.click('dialog [data-d="00 SQUIZZZzZe"]'); await page.waitForTimeout(80); await page.click('dialog [data-f="_Testbild.png"]'); await page.waitForTimeout(60); await ruhe();
  await gesehen(); await klick('[data-a=passt]'); ok('Titelbild', fs.existsSync(NEU + '/Dalli-SQUIZZZzZ/Titelbild.png')); ok('Tasche aus Steckbrief', json('Dalli-SQUIZZZzZ/_App/squizzzzz.json').tasche === '19');
  ok('vorher orange', labels['Dalli-SQUIZZZzZ'] === 'orange'); await klick('[data-a=weiter]'); const BL = 'Dalli-SQUIZZZzZ/_App/Decks/Around the World.json';
  ok('Block frei', !!json(BL).freigabe, await text()); ok('grün', labels['Dalli-SQUIZZZzZ'] === 'gruen'); ok('Verzeichnis', json('_App/System/Fragenverzeichnis.json').fragen.length === 10); await shot('8-freigegeben');

  // Reihenfolge eines freigegebenen Decks: Freigabe bleibt
  await klick('[data-a=zurueck]'); await klick('[data-a=folge]'); ok('Liste aller Fragen', (await page.$$('.zieh')).length === 10); await shot('15-reihenfolge'); const fv = json(BL).fragen.join(); await klick('[data-a=mischen]'); ok('gemischt, weiter frei', json(BL).fragen.join() !== fv && !!json(BL).freigabe); await klick('[data-a=folgezurueck]'); ok('wie vorher', json(BL).fragen.join() === fv); await klick('[data-a=folgefertig]'); ok('zurück zur Frage', (await text()).includes('Frage 1 von 10') || (await text()).includes('von 10')); 
  // Weiteres Deck desselben SQUIZZZzZes: Titelbild, Erklärfilm und Tasche sind schon da
  await klick('[data-a=home]'); await waehleBlock('Dalli-SQUIZZZzZ, Geschmackvoll'); t = await text(); ok('Titelbild gilt für alle Decks', (t.match(/schon bestätigt, gilt für alle Decks/g) || []).length === 2 && !t.includes('nicht gefunden'), t); await shot('14-zweites-deck'); await klick('[data-a=weiter]'); await klick('[data-a=weiter]'); await klick('[data-a=weiter]'); t = await text(); ok('nichts mehr zuzuordnen', !t.includes('Titelbild noch') && !t.includes('Erklärfilm noch') && !t.includes('Tasche fehlt') && t.includes('12 Fragen sind noch nicht freigegeben'), t); ok('erstes Deck bleibt frei', !!json(BL).freigabe); const mehr = 12;
  // Zweites Übernehmen öffnet denselben Block; ausgetauschte Datei fällt auf
  await klick('[data-a=home]'); await waehleBlock(DW); ok('kein zweites Mal', json('_App/System/Nummern.json').letzte.F === 10 + mehr);
  fs.appendFileSync(NEU + '/Dalli-SQUIZZZzZ/Medien/F0005 Clip.mp4', 'x'); await start(); await klick('[data-a=oeffne]:has-text("Around the World")');
  ok('Austausch bemerkt', (await text()).includes('F0005 Clip: Datei wurde ausgetauscht')); ok('Freigaben weg', !json(BL).freigabe && !json('Dalli-SQUIZZZzZ/_App/Fragen/F0005.json').pruefung.freigabe && labels['Dalli-SQUIZZZzZ'] === 'orange');
  await klick('[data-a=zeige][data-v=clip]'); await gesehen(); await klick('[data-a=passt]'); ok('wieder verbunden', fsha(NEU + '/Dalli-SQUIZZZzZ/Medien/F0005 Clip.mp4') === fsha(path.join(deck, clip('05')))); await klick('[data-a=ok]');
  // Andere Datei
  await klick('[data-a=frage][data-v=F0002]'); await klick('[data-a=zeige][data-v=clip]'); await klick('.player [data-a=suche]').catch(() => {}); await page.waitForSelector('dialog[open]'); await page.click(`dialog [data-f="${clip('07')}"]`); await page.waitForTimeout(60); await ruhe();
  ok('andere Datei', !json('Dalli-SQUIZZZzZ/_App/Fragen/F0002.json').medien.clip && !json('Dalli-SQUIZZZzZ/_App/Fragen/F0002.json').pruefung.freigabe); await gesehen(); await klick('[data-a=passt]'); ok('ersetzt', fsha(NEU + '/Dalli-SQUIZZZzZ/Medien/F0002 Clip.mp4') === fsha(path.join(deck, clip('07'))));
  // Gleichzeitig geändert: nichts überschreiben
  const p3 = path.join(NEU, 'Dalli-SQUIZZZzZ/_App/Fragen/F0004.json'), fremd = { ...json('Dalli-SQUIZZZzZ/_App/Fragen/F0004.json'), zusatz: 'fremd' }; fs.writeFileSync(p3, JSON.stringify(fremd));
  await klick('[data-a=frage][data-v=F0004]'); await klick('[data-a=edit]'); await page.fill('[data-e=text]', 'meins'); await klick('[data-a=sichern]'); ok('Konflikt', (await text()).includes('anderer Stelle geändert') && json('Dalli-SQUIZZZzZ/_App/Fragen/F0004.json').zusatz === 'fremd');

  // Gemeinsame Frage: zweiter Block mit denselben Fragen
  const r = await page.evaluate(async () => {
    const W = await import('/app/js/fragen-werk.js?v=' + V), A = await import('/app/js/fragen-ablage.js?v=' + V), P = await import('/app/js/fragen.js?v=' + V), M = await import('/app/js/mac.js?v=' + V), D = '00 Fragensammlung/Dalli-SQUIZZZzZ/00 Decks/04 Around the World/04 DalliSQUIZZZzZ_AroundTheWorld.sqb';
    const runde = await P.leseRunde(await M.readText(D), D), v = await W.dateiVorschlag(runde, 'Film'), da = await W.vorhandene(), g = new Map(); runde.fragen.forEach((e, i) => { const h = da.get(W.vergleich(e)); if (h) g.set(i, h); });
    const zahl = g.size, w2 = await W.oeffne(await W.uebernehme({ spiel: 'Dalli-SQUIZZZzZ', name: 'Zwei/te', runde, ...v, gemeinsam: g })), gem = [...g.values()][0].nummer;
    const usage = (await W.verwendet(gem)).length, hier = await W.aendereFrage(w2, gem, { text: 'nur hier' }, 'hier'), w1 = await W.oeffne('Dalli-SQUIZZZzZ/_App/Decks/Around the World.json');
    const out = { zahl, usage, pfad: w2.pfad, hier, gem, verkn: w2.fragen.get(hier).f.verknuepft, clip: w2.fragen.get(hier).f.medien.clip?.datei, alt: w1.fragen.get(gem).f.text };
    const g2 = [...g.values()][1].nummer; await W.aendereFrage(w2, g2, { text: 'überall' }, 'ueberall'); out.ueberall = (await W.oeffne(w1.pfad)).fragen.get(g2).f.text;
    let f = []; for (const x of ['..', ' ', '/', '']) try { W.sichererName(x); if (x === '/') f.push('ok'); } catch { f.push('nein'); } out.namen = f;
    return out;
  });
  ok('gemeinsam erkannt', r.zahl >= 8, r.zahl); ok('in zwei Blöcken', r.usage === 2); ok('Name sicher', r.pfad === 'Dalli-SQUIZZZzZ/_App/Decks/Zwei-te.json', r.pfad); ok('nur hier', r.hier !== r.gem && r.verkn === r.gem && r.alt !== 'nur hier' && r.clip === `${r.hier} Clip.mp4`, JSON.stringify(r)); ok('überall', r.ueberall === 'überall'); ok('Namen', r.namen.join() === 'nein,nein,ok,nein', r.namen);

  // Keypad mit eingebetteten Bildern
  await start(); await waehleBlock('Kraut und Rüben, Deck 1').catch(() => {}); t = await text(); ok('Kraut eingelesen', t.includes('18 eingelesen') && t.includes('18 in der alten Datei'), t.slice(0, 400)); await klick('[data-a=weiter]'); await klick('[data-a=weiter]'); await klick('[data-a=zeige][data-v=bild]'); await gesehen(); await shot('9-bild'); await klick('[data-a=passt]'); await klick('[data-a=ok]');
  const kb = fs.readdirSync(NEU + '/Kraut und Rüben/Medien'); ok('Bild abgelegt', kb.length === 1 && /^F\d+ Bild\.jpg$/.test(kb[0]), kb);
  // Clip je Deck: Muhviestar (Film vor den Fragen)
  await start(); await waehleBlock('Muhviestar, Tour Eiffel'); t = await text(); ok('Clip je Deck erkannt', t.includes('Clip je Deck') && await page.getAttribute('[data-a=deckclip]', 'aria-pressed') === 'true' && await page.getAttribute('[data-a=bedarf][data-v=clip]', 'aria-pressed') === 'false'); await shot('11-deckclip');
  await klick('[data-a=deckclip]'); ok('abwählbar', await page.getAttribute('[data-a=deckclip]', 'aria-pressed') === 'false'); await klick('[data-a=deckclip]'); await klick('[data-a=weiter]'); await klick('[data-a=weiter]');
  const MF = NEU + '/Muhviestar/_App/Fragen', mq = () => fs.readdirSync(MF).map((f) => JSON.parse(fs.readFileSync(MF + '/' + f))), MD = 'Muhviestar/_App/Decks/Tour Eiffel.json'; ok('alle Fragen am Clip', mq().length === 17 && mq().every((q) => q.film === 'M0001') && json(MD).filme.join() === 'M0001'); ok('erst Clip ansehen', !(await page.$('button.big[data-a=ok]')) && !!(await page.$('button.big[data-a=zeige][data-v=M0001]')) && (await text()).includes('Clip des Decks (M0001) noch nicht bestätigt'));
  await klick('[data-a=zeige][data-v=M0001]'); ok('gilt für alle', (await text()).includes('Gilt für 17 Fragen')); await gesehen(); await shot('12-muhviestar'); await klick('[data-a=passt]'); ok('Clip kopiert', fs.readdirSync(NEU + '/Muhviestar/Medien').join() === 'M0001 Film.mp4' && !!json('Muhviestar/_App/Filme/M0001.json').bestaetigt);
  await klick('[data-a=ok]'); await klick('[data-a=ok]'); ok('zwei freigegeben, Film nur einmal', (await text()).includes('2 von 17 freigegeben'));
  fs.appendFileSync(NEU + '/Muhviestar/Medien/M0001 Film.mp4', 'x'); await start(); await klick('[data-a=oeffne]:has-text("Muhviestar")'); ok('Austausch am Clip', (await text()).includes('Clip M0001: Datei wurde ausgetauscht') && mq().every((q) => !q.pruefung.freigabe)); await klick('[data-a=zeige][data-v=M0001]'); await gesehen(); await klick('[data-a=passt]'); await klick('[data-a=ok]'); ok('wieder verbunden', (await text()).includes('1 von 17 freigegeben'));
  const oet = await page.evaluate(async () => { const W = await import('/app/js/fragen-werk.js?v=' + V), P = await import('/app/js/fragen.js?v=' + V), M = await import('/app/js/mac.js?v=' + V), out = {}; const lies = async (d) => { const r = await P.leseRunde(await M.readText(d), d); return [r, await W.dateiVorschlag(r, 'Film')]; };
    const [r, v] = await lies('00 Fragensammlung/Muhviestar/09 Dr. Oetker/00_Muhviehstar_Oetker.sqb'); out.zwei = v.deckClips.length; const w = await W.oeffne(await W.uebernehme({ spiel: 'Muhviestar', name: 'Oe', runde: r, ...v })); out.filme = w.block.filme.length; const [m1, m2] = w.block.filme, nr = w.block.fragen[0];
    await W.aendereFrage(w, nr, { film: m2 }); out.zweiter = w.fragen.get(nr).f.film === m2; await W.bestaetigeFilm(w, m2, W.filmDatei(w, m2).path); await W.gibFrageFrei(w, nr); out.frei = W.frei(w.fragen.get(nr).f, w); try { await W.gibFrageFrei(w, w.block.fragen[1]); out.gesperrt = false; } catch { out.gesperrt = true; }
    await W.andererFilm(w, m2, W.filmDatei(w, m1).path); out.weg = !w.fragen.get(nr).f.pruefung.freigabe; await W.entferneFilm(w, m2); out.ohne = w.fragen.get(nr).f.film === null && w.block.filme.length === 1; const m3 = await W.neuerFilm(w, W.filmDatei(w, m1).path); out.neu = w.fragen.get(nr).f.film === m3; let x = 0; try { await W.neuerFilm(w, 'a.png'); } catch { x = 1; } out.art = x;
    const [, z] = await lies('00 Fragensammlung/Zehnerkarte/Deck 4/00_Zehnerkarte_4.sqb'); { const nrs = w.block.fragen; for (const k of [3, 7, 11]) w.fragen.get(nrs[k]).f.film = 'M9999'; let gut = true, anders = new Set(); for (let i = 0; i < 40; i++) { const g = W.gemischt(w); gut &&= g.every((nr, k) => w.fragen.get(nr).f.film === w.fragen.get(nrs[k]).f.film) && new Set(g).size === nrs.length && g.join() !== nrs.join(); anders.add(g.join()); } out.misch = gut && anders.size > 30; let e = 0; try { await W.ordne(w, nrs.slice(1)); } catch { e = 1; } out.ordne = e; } out.zehner = z.deckClips.length; const [, dl] = await lies('00 Fragensammlung/Dalli-SQUIZZZzZ/00 Decks/04 Around the World/04 DalliSQUIZZZzZ_AroundTheWorld.sqb'); out.dalli = dl.deckClips ? 1 : 0; return out; });
  ok('zwei Clips je Deck', oet.zwei === 2 && oet.filme === 2 && oet.zweiter && oet.frei && oet.gesperrt, JSON.stringify(oet)); ok('Mischen bleibt beim Clip', oet.misch && oet.ordne === 1, JSON.stringify(oet)); ok('Clip ändern', oet.weg && oet.ohne && oet.neu && oet.art === 1, JSON.stringify(oet)); ok('Zehnerkarte ja, Dalli nein', oet.zehner === 1 && oet.dalli === 0, JSON.stringify(oet));
  await page.setViewportSize({ width: 2000, height: 1000 }); await start(); await klick('[data-a=oeffne]:has-text("Muhviestar")'); await shot('13-breit');
  // Titelbild im Ordner ausgetauscht (Martin, 13.12.2026: .jpg statt .png): „Neu einlesen“ zeigt die neue Datei als Vorschlag
  await start(); await klick('[data-a=oeffne]:has-text("Around the World")'); await klick('[data-a=weiter]');
  fs.copyFileSync(NEU + '/Dalli-SQUIZZZzZ/Titelbild.png', NEU + '/Dalli-SQUIZZZzZ/Titelbild.jpg'); fs.utimesSync(NEU + '/Dalli-SQUIZZZzZ/Titelbild.jpg', new Date(), new Date(Date.now() + 5000));
  ok('Knopf Neu einlesen', await page.isVisible('[data-a=neulesen]')); await klick('[data-a=neulesen]');
  ok('Neu eingelesen: neues Titelbild aus dem Ordner', (await text()).includes('Titelbild.jpg, noch nicht bestätigt'), await text());
  fs.unlinkSync(NEU + '/Dalli-SQUIZZZzZ/Titelbild.jpg');
  await page.setViewportSize({ width: 800, height: 900 }); await shot('10-schmal'); ok('kein Querrollen', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  ok('Originale unverändert', stand() === vorher); ok('keine Seitenfehler', !errs.length, errs.join());
  console.log(n + ' Prüfungen, ' + bad + ' Fehler'); console.log('Wegwerf-Ordner bleibt liegen: ' + TMP); await br.close(); process.exit(bad ? 1 : 0);
})().catch((e) => { console.log('ABBRUCH nach ' + n + ' Prüfungen', e.stack.slice(0, 1200)); process.exit(1); });
