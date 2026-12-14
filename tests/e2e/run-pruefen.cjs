// Fragenmanager F3: Dalli Deck 4 komplett prüfen und freigeben. Originale werden nur gelesen, „00 SQUIZZZzZe“ liegt in einem Wegwerf-Ordner.
const V_ = require('fs').readFileSync(__dirname + '/.work/app/index.html', 'utf8').match(/sqz-build" content="(\d+)/)[1];
const { chromium } = require('playwright'), fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto');
const ROOT = path.join(os.homedir(), 'Desktop/SQUIZZZzZ'), B = 'http://localhost:8770', TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'sqz-f3-')), NEU = path.join(TMP, '00 SQUIZZZzZe');
const VAULT = path.join(os.homedir(), 'Library/Mobile Documents/iCloud~md~obsidian/Documents/SQUIZZZzZ Operating System');
const sha = (x) => crypto.createHash('sha256').update(x).digest('hex'), fsha = (p) => sha(fs.readFileSync(p));
let n = 0, bad = 0; const ok = (name, c, info = '') => { n++; if (!c) { bad++; console.log('FEHLER', name, String(info).slice(0, 300)); } };
const echt = (p) => (p === '00 SQUIZZZzZe' || p.startsWith('00 SQUIZZZzZe/') ? path.join(TMP, p) : path.join(ROOT, p));
const labels = {}, pick = []; let verweigern = 0, schreiben = 0, zaehl = 0;
const keep = (p, ext) => { const d = path.join(NEU, '_App/Versionen', path.relative(NEU, p)); fs.mkdirSync(d, { recursive: true }); fs.copyFileSync(p, path.join(d, String(++zaehl).padStart(6, '0') + ext)); };
const put = (p, base, make, s) => { const z = path.join(NEU, p), have = fs.existsSync(z) ? fsha(z) : ''; if (have === s) return { status: 'unverändert', sha: s }; if (have !== base) return { status: 'konflikt', sha: have }; fs.mkdirSync(path.dirname(z), { recursive: true }); if (have) keep(z, path.extname(z)); make(z); schreiben++; return { status: 'geschrieben', sha: s }; };
const mac = async ({ cmd, args: a }) => {
  if (cmd === 'info') return { version: 'test', games: true, media: true, gamesDir: '00 SQUIZZZzZe', layout: 2, rootFound: true, root: ROOT, clipBild: true, clipStelle: true };
  if (cmd === 'clipBild') { if (a.zeit != null) pick.push(a); return { data: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==' }; }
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
const TASCHE = fs.readFileSync(path.join(VAULT, fs.readdirSync(VAULT).find((f) => f.startsWith('SQ-001'))), 'utf8').match(/^\| \*\*Tasche\*\* \| (.*) \|$/m)[1].split(' · ').slice(1).map((x) => x.replace(/^(Farbe|Form): /, ''));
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
  // Clips und Ton der Frage gelten als gesehen (im Test laufen sie nicht wirklich)
  const angesehen = async () => { await page.evaluate(() => document.querySelectorAll('.fp [data-media]').forEach((m) => { if (m.tagName !== 'IMG') m.dispatchEvent(new Event('playing')); })); await page.waitForTimeout(30); };
  const waehleBlock = async (name) => { await klick('[data-a=pruefen]'); await page.fill('#suche', name); await page.click(`[data-a=wahl][data-titel="${name}"]`); await klick('[data-a=weiter]'); };
  const DW = 'Dalli-SQUIZZZzZ, Around the World';

  await start(); await shot('1-start'); ok('leer', !(await text()).includes('Weitermachen') && !fs.existsSync(NEU));
  await page.click('.dotmenu summary'); await shot('0-menue'); await page.click('.dotmenu a[href="#show"]'); await page.waitForTimeout(200); ok('anderer Bereich', await page.evaluate(() => location.hash) === '#show' && (await text()).includes('Show')); await page.click('.dotmenu summary'); await page.click('.dotmenu a[href="#fragen"]'); await ruhe();
  await klick('[data-a=pruefen]'); ok('92 Blöcke', (await page.$$('[data-a=wahl]')).length === 92); ok('Titel eindeutig', new Set(await page.$$eval('[data-a=wahl]', (l) => l.map((x) => x.dataset.titel))).size === 92); await shot('2-waehlen'); await klick('[data-a=zurueck]');
  await waehleBlock(DW); let t = await text(); ok('Kopf', /SQUIZZZzZ\s+Dalli-SQUIZZZzZ\s+Deck\s+Around the World/.test(t), t.slice(0, 300)); { const k = t.toLowerCase(); ok('Seite SQUIZZZzZ zuerst', ['so wird gespielt', 'ablauf am abend', 'für die bühne', 'gilt für alle decks', 'spielerklärung noch nicht freigegeben'].every((x) => k.includes(x)), t.slice(0, 900)); }; ok('Tasche mit Angaben', t.includes(TASCHE.join(' · ')), t); await shot('2b-squizzzzz');
  await klick('[data-a=fenster][data-v=erklaerfilm]'); ok('Fenster mit ✕', await page.isVisible('.fenster video') && await page.isDisabled('[data-a=rundeok]'));
  // Falscher Erklärfilm (14.12.2026): auch vor dem Bestätigen austauschen, in der Zeile und im Fenster
  ok('Erklärfilm austauschbar', await page.isVisible('.fenster [data-a=rundewahl][data-v=erklaerfilm]') && (await page.$$('[data-a=rundewahl][data-v=erklaerfilm]')).length === 2); await page.keyboard.press('Escape'); await page.waitForTimeout(60); ok('Esc schließt Fenster', !(await page.$('.fenster')));
  await klick('[data-a=weiter]'); t = await text(); ok('eingelesen', t.includes('10 eingelesen') && !t.includes('Block') && t.includes('10 gefunden'), t.slice(0, 900)); ok('sechs Zeilen mit Schalter', (await page.$$('[data-a=schalter]')).length === 5 && t.includes('nicht erforderlich')); ok('noch nichts geschrieben', !fs.existsSync(NEU)); await shot('3-vollstaendigkeit');

  // Abbruch mitten im Übernehmen: Nummern, _App/squizzzzz.json, Block und zwei Fragen sind da, dann „Platte voll“
  verweigern = 6; await klick('[data-a=weiter]'); ok('Abbruch gemeldet', (await text()).includes('Platte voll'));
  ok('Teilstand', fs.readdirSync(NEU + '/Dalli-SQUIZZZzZ/_App/Fragen').length < 10); verweigern = 0;
  await start(); ok('zum Weitermachen', (await text()).includes('Weitermachen')); await klick('[data-a=oeffne]');
  const F = NEU + '/Dalli-SQUIZZZzZ/_App/Fragen'; ok('nachgeholt', fs.readdirSync(F).length === 10, fs.readdirSync(F)); ok('Nummern', fs.readdirSync(F).sort().join() === Array.from({ length: 10 }, (_, i) => `F${String(i + 1).padStart(4, '0')}.json`).join());
  // Weitermachen (Martin, 14.12.2026): ist auf der Seite SQUIZZZzZ noch etwas offen, beginnt es dort; die Schritte sind anklickbar
  t = await text(); ok('Weitermachen zeigt offenes SQUIZZZzZ', t.includes('Spielerklärung noch nicht freigegeben') && (await page.innerText('.steps [aria-current=step]')) === 'SQUIZZZzZ', t.slice(0, 500));
  ok('Schritte zum Springen', (await page.$$('.steps [data-a=springe]')).length === 4 && !(await page.$('.steps [data-a=springe][data-v=pick]')));
  await klick('[data-a=springe][data-v=material]'); t = await text(); ok('Vollständigkeit: Auflösung nötig', (await page.innerText('.steps [aria-current=step]')) === 'Vollständigkeit' && /Auflösung\s*0 von 10/.test(t), t.slice(0, 1500));
  // Abgebrochenes Übernehmen: die Vorschläge aus den Clips fehlen noch, also hier holen
  await klick('[data-a=ausclip]'); ok('letztes Bild der Clips', fs.readdirSync(NEU + '/Dalli-SQUIZZZzZ/Medien').filter((x) => / Auflösung\.jpg$/.test(x)).length === 10); await klick('[data-a=springe][data-v=check]');
  await shot('4-frage');
  // Fragen prüfen (Martin, 14.12.2026): alles auf einer Seite, Clip sofort da; großer Knopf erst nach dem Ansehen, dann Leertaste
  const haupt = () => page.$eval('#haupt', (b) => [b.dataset.a, b.textContent.trim(), b.disabled]);
  let g1 = await haupt(); ok('1. erst ansehen', g1[2] === true && g1[1].includes('ERST ANSEHEN') && (await page.$$('.fp .mfeld video[data-media]')).length === 1, g1.join());
  ok('Felder sofort änderbar', !!(await page.$('.fp textarea[data-e=text]')) && !!(await page.$('.fp [data-e=loesung]')) && !!(await page.$('.fp [data-e=stichworte]')) && !!(await page.$('.fp [data-e=zusatz]')) && !(await page.$('[data-a=edit]')));
  await angesehen(); let g2 = await haupt(); ok('2. Stimmt', g2[0] === 'stimmt' && !g2[2] && g2[1].includes('STIMMT, LEERTASTE') && g2[1].includes('weiter zu Frage 2'), g2.join()); await shot('5-film');
  await page.click('.fp .lab2'); await page.keyboard.press('Space'); await page.waitForTimeout(60); await ruhe();
  ok('kopiert', fsha(NEU + '/Dalli-SQUIZZZzZ/Medien/F0001 Clip.mp4') === fsha(path.join(deck, clip('01')))); ok('vermerkt', json('Dalli-SQUIZZZzZ/_App/Fragen/F0001.json').medien.clip.sha256.length === 64);
  ok('freigegeben', !!json('Dalli-SQUIZZZzZ/_App/Fragen/F0001.json').pruefung.freigabe); ok('nächste Frage', (await text()).includes('F0002'));
  for (let i = 2; i <= 10; i++) { await angesehen(); await klick('#haupt'); }
  ok('alle zehn', (await text()).includes('10 von 10 freigegeben') && (await text()).includes('Alle Fragen sind freigegeben'));
  // Hinweis und Moderation lassen die Freigabe, die Frage selbst nicht; gespeichert wird beim Wechsel
  await klick('[data-a=frage][data-v=F0003]'); await page.fill('[data-e=stichworte]', 'Zum Vorlesen'); await page.click('summary:has-text("Weiteres")'); await page.fill('[data-e=vorlesen]', 'Test'); await shot('6-aendern'); await klick('[data-a=frage][data-v=F0004]');
  const f3 = () => json('Dalli-SQUIZZZzZ/_App/Fragen/F0003.json'); ok('Moderation lässt Freigabe', !!f3().pruefung.freigabe && f3().moderation.vorlesen === 'Test' && f3().moderation.stichworte === 'Zum Vorlesen', JSON.stringify(f3().moderation));
  await klick('[data-a=frage][data-v=F0003]'); ok('Felder behalten', (await page.inputValue('[data-e=stichworte]')) === 'Zum Vorlesen'); await page.fill('[data-e=text]', 'Geändert?'); await klick('[data-a=frage][data-v=F0004]'); ok('Text hebt Freigabe auf', !f3().pruefung.freigabe && f3().text === 'Geändert?'); ok('frühere Fassung da', fs.readdirSync(NEU + '/_App/Versionen/Dalli-SQUIZZZzZ/_App/Fragen/F0003.json').length >= 3);
  await klick('[data-a=frage][data-v=F0003]'); await klick('#haupt'); ok('wieder frei', !!f3().pruefung.freigabe);
  // Freigabe des Blocks
  // Freigabe des Blocks
  // Freigabe (Martin, 14.12.2026): nur, was zum Deck gehört, gezählt; das SQUIZZZzZ in einer Zeile mit dem, was dort noch offen ist
  await klick('[data-a=weiter]'); t = await text(); ok('Deck gezählt', t.includes('10 von 10 freigegeben') && /Clips\s*10 von 10 bestätigt/.test(t) && /Auflösungen\s*10 von 10 bestätigt/.test(t) && !t.includes('Moderation der Runde\nErklärfilm'), t.slice(0, 1500));
  ok('SQUIZZZzZ offen', t.includes('noch offen: Spielerklärung, Erklärfilm, Titelbild') && !(await page.$('[data-a=zeige][data-v=erklaerfilm]')) && await page.isDisabled('[data-a=weiter]'), t); await shot('7-freigeben');
  const imFenster = async () => { await page.waitForSelector('.fenster [data-media]'); await page.evaluate(() => { const m = document.querySelector('.fenster [data-media]'); if (m.tagName !== 'IMG') m.dispatchEvent(new Event('playing')); }); await page.waitForFunction(() => !document.querySelector('.fenster [data-a=rundeok]').disabled); await klick('.fenster [data-a=rundeok]'); };
  await klick('[data-a=zuspiel]'); ok('Seite SQUIZZZzZ', (await text()).toLowerCase().includes('so wird gespielt') && (await text()).includes('Spielerklärung noch nicht freigegeben'));
  await klick('[data-a=fenster][data-v=erklaerfilm]'); await imFenster(); ok('Erklärfilm', fs.existsSync(NEU + '/Dalli-SQUIZZZzZ/Erklärfilm.mp4'));
  const bild = path.join(TMP, '00 SQUIZZZzZe/_Testbild.png'); fs.writeFileSync(bild, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'));
  await klick('[data-a=rundewahl][data-v=titelbild]'); await page.waitForSelector('dialog[open]'); for (let i = 0; i < 4; i++) { const up = await page.$('dialog [data-d=".."]'); if (!up) break; await up.click(); await page.waitForTimeout(80); } await page.click('dialog [data-d="00 SQUIZZZzZe"]'); await page.waitForTimeout(80); await page.click('dialog [data-f="_Testbild.png"]'); await page.waitForTimeout(60); await ruhe();
  await imFenster(); ok('Titelbild', fs.existsSync(NEU + '/Dalli-SQUIZZZzZ/Titelbild.png')); ok('Tasche aus Steckbrief', json('Dalli-SQUIZZZzZ/_App/squizzzzz.json').tasche === '19');
  // Spielerklärung: beim abgebrochenen Übernehmen nicht gespeichert, also hier freigeben
  await klick('[data-a=erklfrei]'); ok('Spielerklärung frei', !!json('Dalli-SQUIZZZzZ/_App/squizzzzz.json').erklaerung?.stand && (await text()).includes('✓ Spielerklärung freigegeben'));
  for (let i = 0; i < 4; i++) await klick('[data-a=weiter]');
  ok('vorher orange', labels['Dalli-SQUIZZZzZ'] === 'orange'); await klick('[data-a=weiter]'); const BL = 'Dalli-SQUIZZZzZ/_App/Decks/Around the World.json';
  ok('Block frei', !!json(BL).freigabe, await text()); ok('grün', labels['Dalli-SQUIZZZzZ'] === 'gruen'); ok('Verzeichnis', json('_App/System/Fragenverzeichnis.json').fragen.length === 10); await shot('8-freigegeben');

  // Reihenfolge eines freigegebenen Decks: Freigabe bleibt
  await klick('[data-a=zurueck]'); await klick('[data-a=folge]'); ok('Liste aller Fragen', (await page.$$('.zieh')).length === 10); await shot('15-reihenfolge'); const fv = json(BL).fragen.join(); await klick('[data-a=mischen]'); ok('gemischt, weiter frei', json(BL).fragen.join() !== fv && !!json(BL).freigabe); await klick('[data-a=folgezurueck]'); ok('wie vorher', json(BL).fragen.join() === fv); await klick('[data-a=folgefertig]'); ok('zurück zur Frage', (await text()).includes('Frage 1 von 10') || (await text()).includes('von 10')); 
  // Weiteres Deck desselben SQUIZZZzZes: Titelbild, Erklärfilm und Tasche sind schon da
  await klick('[data-a=home]'); await waehleBlock('Dalli-SQUIZZZzZ, Geschmackvoll'); t = await text(); ok('Titelbild gilt für alle Decks', (t.match(/bestätigt · /g) || []).length === 2 && !t.includes('fehlt') && t.includes('✓ Spielerklärung freigegeben'), t); await shot('14-zweites-deck'); for (let i = 0; i < 4; i++) await klick('[data-a=weiter]'); t = await text(); ok('nichts mehr zuzuordnen', !t.includes('Titelbild noch') && !t.includes('Erklärfilm noch') && !t.includes('Tasche fehlt') && !t.includes('Spielerklärung noch') && t.includes('12 Fragen sind noch nicht freigegeben'), t); ok('erstes Deck bleibt frei', !!json(BL).freigabe); const mehr = 12;
  // Zweites Übernehmen öffnet denselben Block; ausgetauschte Datei fällt auf
  await klick('[data-a=home]'); await waehleBlock(DW); ok('kein zweites Mal', json('_App/System/Nummern.json').letzte.F === 10 + mehr);
  fs.appendFileSync(NEU + '/Dalli-SQUIZZZzZ/Medien/F0005 Clip.mp4', 'x'); await start(); await klick('[data-a=oeffne]:has-text("Around the World")');
  ok('Austausch bemerkt', (await text()).includes('F0005 Clip: Datei wurde ausgetauscht')); ok('Freigaben weg', !json(BL).freigabe && !json('Dalli-SQUIZZZzZ/_App/Fragen/F0005.json').pruefung.freigabe && labels['Dalli-SQUIZZZzZ'] === 'orange');
  ok('gleich bei F0005', (await page.getAttribute('.fp', 'data-fnr')) === 'F0005'); await angesehen(); await klick('#haupt'); ok('wieder verbunden', fsha(NEU + '/Dalli-SQUIZZZzZ/Medien/F0005 Clip.mp4') === fsha(path.join(deck, clip('05'))) && !!json('Dalli-SQUIZZZzZ/_App/Fragen/F0005.json').pruefung.freigabe);
  // Andere Datei
  await klick('[data-a=frage][data-v=F0002]'); await page.click('.mfeld [data-a=suche][data-v=clip]'); await page.waitForSelector('dialog[open]'); await page.click(`dialog [data-f="${clip('07')}"]`); await page.waitForTimeout(60); await ruhe();
  ok('andere Datei', !json('Dalli-SQUIZZZzZ/_App/Fragen/F0002.json').medien.clip && !json('Dalli-SQUIZZZzZ/_App/Fragen/F0002.json').pruefung.freigabe && await page.isDisabled('#haupt')); await angesehen(); await klick('#haupt'); ok('ersetzt', fsha(NEU + '/Dalli-SQUIZZZzZ/Medien/F0002 Clip.mp4') === fsha(path.join(deck, clip('07'))));
  // Auflösungsbild an einer Stelle des Clips wählen (Martin, 14.12.2026), Esc schließt die Bildwahl, „Keine Auflösung“
  await klick('[data-a=frage][data-v=F0006]'); const fr6 = () => json('Dalli-SQUIZZZzZ/_App/Fragen/F0006.json'); ok('F0006 frei', !!fr6().pruefung.freigabe);
  await klick('[data-a=pick]'); ok('Bildwahl offen', await page.isVisible('.wahl #wahlvideo') && (await page.textContent('.wahl')).includes('Clip dieser Frage')); await shot('16-bildwahl');
  await page.keyboard.press('Escape'); await page.waitForTimeout(60); ok('Esc schließt', !(await page.$('.wahl')));
  await klick('[data-a=pick]'); await klick('[data-a=grab]'); ok('Bild aus dem Clip', fr6().medien.aufloesung?.ausClip === true && fs.existsSync(NEU + '/Dalli-SQUIZZZzZ/Medien/F0006 Auflösung.jpg') && !fr6().pruefung.freigabe && pick.length === 1 && pick[0].zeit === 0 && pick[0].path.endsWith('.mp4'), JSON.stringify([fr6().medien, pick]));
  ok('steht im Feld', (await text()).toLowerCase().includes('aus dem clip gewählt') && !(await page.$('.wahl'))); await page.click('body', { position: { x: 5, y: 5 } }); await page.keyboard.press('Space'); await page.waitForTimeout(60); await ruhe(); ok('Leertaste gibt frei', !!fr6().pruefung.freigabe);
  await klick('[data-a=frage][data-v=F0006]'); await klick('[data-a=weglassen][data-v=aufloesung]'); ok('Keine Auflösung', !fr6().medien.aufloesung && fr6().weg?.includes('aufloesung') && !fr6().braucht.includes('aufloesung') && (await text()).includes('keine Auflösung'), JSON.stringify(fr6())); await klick('#haupt');
  // Gleichzeitig geändert: nichts überschreiben
  const p3 = path.join(NEU, 'Dalli-SQUIZZZzZ/_App/Fragen/F0004.json'), fremd = { ...json('Dalli-SQUIZZZzZ/_App/Fragen/F0004.json'), zusatz: 'fremd' }; fs.writeFileSync(p3, JSON.stringify(fremd));
  await klick('[data-a=frage][data-v=F0004]'); await page.fill('[data-e=text]', 'meins'); await klick('[data-a=frage][data-v=F0005]'); ok('Konflikt', (await text()).includes('anderer Stelle geändert') && json('Dalli-SQUIZZZzZ/_App/Fragen/F0004.json').zusatz === 'fremd');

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
  await start(); await waehleBlock('Kraut und Rüben, Deck 1').catch(() => {}); await klick('[data-a=weiter]'); t = await text(); ok('Kraut eingelesen', t.includes('18 eingelesen') && (t.includes('18 in der alten Datei') || t.includes('18 von 18 gefunden')), t.slice(0, 600)); await klick('[data-a=weiter]'); await klick('[data-a=weiter]');
  await page.waitForSelector('.fp img[data-media]'); await page.waitForFunction(() => document.querySelector('.fp img[data-media]').naturalWidth > 0); await shot('9-bild');
  ok('Bild ganz zu sehen', await page.$eval('.fp .mbuehne img', (i) => { const b = i.parentElement.getBoundingClientRect(), r = i.getBoundingClientRect(); return r.height <= b.height + 1 && r.width <= b.width + 1 && r.height > 50; }));
  await klick('.fp .mbuehne img[data-a=gross]'); ok('Bild groß', await page.isVisible('.fenster img')); await shot('9b-gross'); await page.keyboard.press('Escape'); await page.waitForTimeout(60); ok('Esc schließt', !(await page.$('.fenster'))); ok('Bild sofort da', (await page.textContent('#haupt')).includes('Freigeben')); await klick('#haupt');
  const kb = fs.readdirSync(NEU + '/Kraut und Rüben/Medien'); ok('Bild abgelegt', kb.length === 1 && /^F\d+ Bild\.jpg$/.test(kb[0]), kb);
  // Clip je Deck: Muhviestar (Film vor den Fragen)
  await start(); await waehleBlock('Muhviestar, Tour Eiffel'); await klick('[data-a=weiter]'); t = await text(); const sch = (v) => page.getAttribute(`[data-a=schalter][data-v=${v}]`, 'aria-checked');
  ok('Clip je Deck erkannt', t.includes('Clip je Deck') && await sch('deck') === 'true' && await sch('clip') === 'false', t.slice(0, 600)); await shot('11-deckclip');
  await klick('[data-a=schalter][data-v=deck]'); ok('abwählbar', await sch('deck') === 'false'); await klick('[data-a=schalter][data-v=deck]'); await klick('[data-a=weiter]'); await klick('[data-a=weiter]');
  const MF = NEU + '/Muhviestar/_App/Fragen', mq = () => fs.readdirSync(MF).map((f) => JSON.parse(fs.readFileSync(MF + '/' + f))), MD = 'Muhviestar/_App/Decks/Tour Eiffel.json'; ok('alle Fragen am Clip', mq().length === 17 && mq().every((q) => q.film === 'M0001') && json(MD).filme.join() === 'M0001');
  ok('erst Clip ansehen', await page.isDisabled('#haupt') && (await page.textContent('#haupt')).includes('Clip des Decks einmal starten'), await page.textContent('#haupt'));
  ok('gilt für alle', (await text()).includes('gilt für 17 Fragen')); await angesehen(); await shot('12-muhviestar');
  ok('Auflösung aus dem Clip des Decks', (await page.textContent('#haupt')).includes('Bild aus dem Clip wählen')); await klick('#haupt'); ok('Quelle: Clip des Decks', (await page.textContent('.wahl')).includes('Clip des Decks')); await klick('[data-a=grab]'); await klick('#haupt'); ok('Clip kopiert', fs.readdirSync(NEU + '/Muhviestar/Medien').filter((x) => !/ Auflösung\.jpg$/.test(x)).join() === 'M0001 Film.mp4' && !!json('Muhviestar/_App/Filme/M0001.json').bestaetigt);
  await klick('#haupt'); await klick('[data-a=grab]'); await klick('#haupt'); ok('zwei freigegeben, Film nur einmal', (await text()).includes('2 von 17 freigegeben'));
  fs.appendFileSync(NEU + '/Muhviestar/Medien/M0001 Film.mp4', 'x'); await start(); await klick('[data-a=oeffne]:has-text("Muhviestar")'); ok('Austausch am Clip', (await text()).includes('Clip M0001: Datei wurde ausgetauscht') && mq().every((q) => !q.pruefung.freigabe)); if (!(await page.$('.fp'))) await klick('[data-a=springe][data-v=check]'); await angesehen(); await klick('#haupt'); ok('wieder verbunden', (await text()).includes('1 von 17 freigegeben'));
  const oet = await page.evaluate(async () => { const W = await import('/app/js/fragen-werk.js?v=' + V), P = await import('/app/js/fragen.js?v=' + V), M = await import('/app/js/mac.js?v=' + V), out = {}; const lies = async (d) => { const r = await P.leseRunde(await M.readText(d), d); return [r, await W.dateiVorschlag(r, 'Film')]; };
    const [r, v] = await lies('00 Fragensammlung/Muhviestar/09 Dr. Oetker/00_Muhviehstar_Oetker.sqb'); out.zwei = v.deckClips.length; const w = await W.oeffne(await W.uebernehme({ spiel: 'Muhviestar', name: 'Oe', runde: r, ...v })); out.filme = w.block.filme.length; const [m1, m2] = w.block.filme, nr = w.block.fragen[0];
    await W.aendereFrage(w, nr, { film: m2 }); out.zweiter = w.fragen.get(nr).f.film === m2; await W.bestaetigeFilm(w, m2, W.filmDatei(w, m2).path); out.ohneAufl = await W.gibFrageFrei(w, nr).then(() => false, () => true); await W.weglassen(w, nr, 'aufloesung'); await W.gibFrageFrei(w, nr); out.frei = W.frei(w.fragen.get(nr).f, w); try { await W.gibFrageFrei(w, w.block.fragen[1]); out.gesperrt = false; } catch { out.gesperrt = true; }
    await W.andererFilm(w, m2, W.filmDatei(w, m1).path); out.weg = !w.fragen.get(nr).f.pruefung.freigabe; await W.entferneFilm(w, m2); out.ohne = w.fragen.get(nr).f.film === null && w.block.filme.length === 1; const m3 = await W.neuerFilm(w, W.filmDatei(w, m1).path); out.neu = w.fragen.get(nr).f.film === m3; let x = 0; try { await W.neuerFilm(w, 'a.png'); } catch { x = 1; } out.art = x;
    const [, z] = await lies('00 Fragensammlung/Zehnerkarte/Deck 4/00_Zehnerkarte_4.sqb'); { const nrs = w.block.fragen; for (const k of [3, 7, 11]) w.fragen.get(nrs[k]).f.film = 'M9999'; let gut = true, anders = new Set(); for (let i = 0; i < 40; i++) { const g = W.gemischt(w); gut &&= g.every((nr, k) => w.fragen.get(nr).f.film === w.fragen.get(nrs[k]).f.film) && new Set(g).size === nrs.length && g.join() !== nrs.join(); anders.add(g.join()); } out.misch = gut && anders.size > 30; let e = 0; try { await W.ordne(w, nrs.slice(1)); } catch { e = 1; } out.ordne = e; } out.zehner = z.deckClips.length; const [, dl] = await lies('00 Fragensammlung/Dalli-SQUIZZZzZ/00 Decks/04 Around the World/04 DalliSQUIZZZzZ_AroundTheWorld.sqb'); out.dalli = dl.deckClips ? 1 : 0; return out; });
  ok('zwei Clips je Deck', oet.ohneAufl && oet.zwei === 2 && oet.filme === 2 && oet.zweiter && oet.frei && oet.gesperrt, JSON.stringify(oet)); ok('Mischen bleibt beim Clip', oet.misch && oet.ordne === 1, JSON.stringify(oet)); ok('Clip ändern', oet.weg && oet.ohne && oet.neu && oet.art === 1, JSON.stringify(oet)); ok('Zehnerkarte ja, Dalli nein', oet.zehner === 1 && oet.dalli === 0, JSON.stringify(oet));
  await page.setViewportSize({ width: 2000, height: 1000 }); await start(); await klick('[data-a=oeffne]:has-text("Muhviestar")'); await shot('13-breit');
  // Titelbild im Ordner ausgetauscht (Martin, 13.12.2026: .jpg statt .png): „Neu einlesen“ zeigt die neue Datei als Vorschlag
  await start(); await klick('[data-a=oeffne]:has-text("Around the World")'); await klick('[data-a=weiter]');
  fs.copyFileSync(NEU + '/Dalli-SQUIZZZzZ/Titelbild.png', NEU + '/Dalli-SQUIZZZzZ/Titelbild.jpg'); fs.utimesSync(NEU + '/Dalli-SQUIZZZzZ/Titelbild.jpg', new Date(), new Date(Date.now() + 5000));
  ok('Knopf Neu einlesen', await page.isVisible('[data-a=neulesen]')); await klick('[data-a=neulesen]');
  ok('Neu eingelesen: Freigabe meldet es', (await text()).includes('noch offen: Titelbild'), await text()); await klick('[data-a=zuspiel]');
  ok('Neu eingelesen: neues Titelbild aus dem Ordner', /gefunden, noch nicht bestätigt\s*· Titelbild\.jpg/.test(await text()), await text());
  fs.unlinkSync(NEU + '/Dalli-SQUIZZZzZ/Titelbild.jpg');
  await page.setViewportSize({ width: 800, height: 900 }); await shot('10-schmal'); ok('kein Querrollen', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  ok('Originale unverändert', stand() === vorher); ok('keine Seitenfehler', !errs.length, errs.join());
  console.log(n + ' Prüfungen, ' + bad + ' Fehler'); console.log('Wegwerf-Ordner bleibt liegen: ' + TMP); await br.close(); process.exit(bad ? 1 : 0);
})().catch((e) => { console.log('ABBRUCH nach ' + n + ' Prüfungen', e.stack.slice(0, 1200)); process.exit(1); });
