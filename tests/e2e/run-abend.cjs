// Neue Plattform, Bereich „Abend vorbereiten“. Steckbriefe und Filme werden nur gelesen, „00 SQUIZZZzZe“ liegt in einem Wegwerf-Ordner.
const { chromium } = require('playwright'), fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto');
const ROOT = path.join(os.homedir(), 'Desktop/SQUIZZZzZ'), B = 'http://localhost:8770', TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'sqz-ab-')), NEU = path.join(TMP, '00 SQUIZZZzZe');
const VAULT = path.join(os.homedir(), 'Library/Mobile Documents/iCloud~md~obsidian/Documents/SQUIZZZzZ Operating System'), sha = (x) => crypto.createHash('sha256').update(x).digest('hex');
let n = 0, bad = 0, writes = 0, voll = false; const ok = (name, c, info = '') => { n++; if (!c) { bad++; console.log('FEHLER', name, String(info).slice(0, 400)); } };
const echt = (p) => (p === '00 SQUIZZZzZe' || p.startsWith('00 SQUIZZZzZe/') ? path.join(TMP, p) : path.join(ROOT, p));
const mac = async ({ cmd, args: a }) => {
  if (cmd === 'info') return { version: 'test', games: true, media: true, gamesDir: '00 SQUIZZZzZe', layout: 2, rootFound: true };
  if (cmd === 'sqNotes') return { notes: fs.readdirSync(VAULT).filter((f) => /^SQ-0\d\d-.*\.md$/.test(f)).map((name) => ({ name, text: fs.readFileSync(path.join(VAULT, name), 'utf8') })), pending: [] };
  if (cmd === 'list') { let l = fs.readdirSync(echt(a.path), { withFileTypes: true }); if (a.path === '') l = [...l.filter((e) => e.name !== '00 SQUIZZZzZe'), ...fs.readdirSync(TMP, { withFileTypes: true })]; return l.filter((e) => !e.name.startsWith('.')).map((e) => ({ name: e.name, dir: e.isDirectory(), size: 0 })); }
  if (cmd === 'gameRead') { const z = path.join(NEU, a.path); if (!fs.existsSync(z)) return null; const t = fs.readFileSync(z, 'utf8'); return { text: t, sha: sha(t) }; }
  if (cmd === 'gameWrite') { if (voll) throw new Error('Platte voll (Test)'); const z = path.join(NEU, a.path), have = fs.existsSync(z) ? sha(fs.readFileSync(z)) : ''; if (have !== a.base) return { status: 'konflikt', sha: have }; fs.mkdirSync(path.dirname(z), { recursive: true }); fs.writeFileSync(z, a.text); writes++; return { status: 'geschrieben', sha: sha(a.text) }; }
  if (cmd === 'gameTrash') { for (const p of a.paths) { const t = p.split('/'); if (!(t.length === 3 && t[0] === '_App' && t[1] === 'Abende' && /\.json$/.test(t[2]))) throw new Error('Das darf nicht in den Papierkorb: ' + p); const z = path.join(NEU, p), k = path.join(NEU, '_App/Papierkorb', 'test ' + a.name, p); if (!fs.existsSync(z)) continue; fs.mkdirSync(path.dirname(k), { recursive: true }); fs.renameSync(z, k); } return 'test ' + a.name; }
  throw new Error('nicht erlaubt: ' + cmd);
};
// Taschenangaben nur zur Laufzeit aus dem Steckbrief: für Money Bag sind sie Lösungen
const TASCHE = fs.readFileSync(path.join(VAULT, fs.readdirSync(VAULT).find((f) => f.startsWith('SQ-001'))), 'utf8').split('## Tasche')[1].split('\n').filter((l) => l.startsWith('|'))[2].split('|').slice(2, 6).map((x) => x.trim());
(async () => {
  const br = await chromium.launch(), page = await (await br.newContext({ viewport: { width: 1440, height: 1100 } })).newPage(), errs = [];
  page.on('pageerror', (e) => errs.push(e.message)); await page.exposeFunction('__mac', mac); await page.addInitScript(() => { window.webkit = { messageHandlers: { sqz: { postMessage: (m) => window.__mac(m) } } }; });
  const shot = (x, full) => page.screenshot({ path: `${__dirname}/shots/abend-${x}.png`, fullPage: !!full }), warte = (ms = 60) => page.waitForTimeout(ms), ruhe = () => page.waitForFunction(() => !document.querySelector('.note[role=status]'), null, { timeout: 30000 });
  const klick = async (q) => { await page.click(q); await warte(); await ruhe(); }, text = () => page.innerText('#app'), P = NEU + '/_App/Abende/smakfullt!.json', json = () => JSON.parse(fs.readFileSync(P, 'utf8')), gesp = () => warte(1300);
  const start = async () => { await page.goto('about:blank'); await page.goto(B + '/app/#abend'); await warte(200); await ruhe(); }, zeilen = (sec) => page.$$eval(`.blk[data-sec=${sec}] .tz b`, (l) => l.map((x) => x.textContent));
  const meile = (l) => page.evaluate((l) => [...document.querySelectorAll('.mile li')].find((x) => x.querySelector('b').textContent === l)?.querySelector('.t,input')?.[document.querySelectorAll('.x').length ? '' : 'textContent'] ?? null, l);
  await start(); ok('leer', (await text()).includes('Welcher Abend?') && !fs.existsSync(NEU));
  await page.fill('#neuname', 'smakfullt!'); await page.press('#neuname', 'Enter'); await warte(150); await ruhe();
  ok('angelegt', fs.existsSync(P)); ok('Code', json().code === 'SMAK'); ok('Rahmen', (await zeilen('start')).join() === 'Einlass,Start the Show,Begrüßung,Lissis Auftrittslied'); ok('Finale', (await zeilen('finale')).join() === 'Money Bag,Lissi verabschiedet sich,Siegerverkündung'); await shot('1-neu', true);
  ok('Jovis-Film da', await page.$eval('.blk[data-v=p0]', (e) => e.textContent.includes('bereit'))); ok('Einlass braucht keinen Film', await page.$eval('.blk[data-v=f0]', (e) => !e.textContent.includes('Film zuordnen')));
  // Runden
  await klick('[data-a=katalog][data-v=h1]'); await page.fill('#spielsuche', 'dalli'); ok('Suche behält Cursor', await page.evaluate(() => document.activeElement.id === 'spielsuche')); ok('ein Spiel', (await page.$$('.game')).length === 1); await shot('2-katalog');
  await klick('[data-a=spiel]'); ok('fünf Decks', (await page.$$('[data-a=deck]')).length === 5); await page.click('[data-a=deck]:has-text("Around the World")'); await warte(); await shot('3-runde'); ok('eingefügt', (await zeilen('h1')).join() === 'Dalli-SQUIZZZzZ'); let t = await text();
  ok('Details', t.includes('RUNDE · SQ-001') && t.includes(TASCHE[1]) && t.includes('Frage aufs Handy') && t.includes('im Fragenmanager prüfen')); ok('Buzzin ohne Countdown', !t.includes('Antwortzeit'));
  await klick('[data-a=katalog][data-v=h1]'); await page.fill('#spielsuche', 'kraut'); await klick('[data-a=spiel]'); await page.click('[data-a=deck] >> nth=0'); await warte(); ok('Keypad-Einstellungen', (await text()).includes('Zeit getrennt starten')); await klick('[data-a=flip][data-v=zwei]');
  await klick('[data-a=katalog][data-v=reserve]'); await page.fill('#spielsuche', 'struktur'); await klick('[data-a=spiel]'); await page.click('[data-a=deck] >> nth=0'); await warte(); ok('Reserve', (await zeilen('reserve')).length === 1);
  const vor = await page.$$eval('.mile .t', (l) => l.at(-1).textContent); await klick('[data-a=reserve]'); ok('eingeplant', (await zeilen('reserve')).length === 0 && (await zeilen('h2')).length === 2); const nach = await page.$$eval('.mile .t', (l) => l.at(-1).textContent); ok('Ende später', nach > vor, vor + ' ' + nach); await klick('[data-a=reserve]');
  // Zeiten
  await page.fill('[data-zeit=start]', '19:00'); await page.dispatchEvent('[data-zeit=start]', 'change'); await warte(); ok('Start wirkt', await page.$eval('.blk[data-v=f1] .uhr', (e) => e.textContent === '19:00') && await page.$eval('.blk[data-v=f0]', (e) => e.textContent.includes('bis 19:00'))); ok('Begrüßung', await page.$eval('.blk[data-v=m1] .uhr', (e) => e.textContent === '19:03'));
  // Verschieben
  await klick('.blk[data-v=n2]'); await klick('[data-a=hoch]'); ok('hoch', (await zeilen('h1')).join() === 'Kraut und Rüben,Dalli-SQUIZZZzZ'); await klick('[data-a=runter]'); ok('runter', (await zeilen('h1')).join() === 'Dalli-SQUIZZZzZ,Kraut und Rüben'); await klick('[data-a=runter]'); ok('über Grenze', (await zeilen('pause'))[0] === 'Kraut und Rüben'); await klick('[data-a=hoch]'); ok('zurück', (await zeilen('h1')).length === 2);
  await page.dragAndDrop('.blk[data-v=n2]', '.blk[data-v=n1]'); await warte(); ok('ziehen', (await zeilen('h1')).join() === 'Kraut und Rüben,Dalli-SQUIZZZzZ'); await page.dragAndDrop('.blk[data-v=n1]', '[data-ende=h2]'); await warte(); ok('in andere Hälfte', (await zeilen('h2')).at(-1) === 'Dalli-SQUIZZZzZ'); await page.dragAndDrop('.blk[data-v=n1]', '[data-ende=h1]'); await warte();
  // Film, Moderation, Pause, Sieger
  await klick('[data-a=neuerFilm][data-v=start]'); await page.fill('#title', 'Testfilm'); await page.fill('#dur', '7'); ok('Cursor bleibt', await page.evaluate(() => document.activeElement.id === 'dur')); await page.click('h2 >> nth=0'); await warte(300); ok('Titel', (await zeilen('start')).includes('Testfilm')); await klick('[data-a=art][data-v=mod]'); ok('Moderation ist bereit', await page.$eval('.blk.sel', (e) => e.textContent.includes('bereit')));
  await klick('.blk[data-v=p1]'); await page.fill('#dur', '25'); await klick('.blk[data-v=s1]'); await page.fill('#timecode', '1:35,5'); await klick('.blk[data-v=p2]');
  await klick('[data-a=film]'); await page.waitForSelector('dialog[open]'); await shot('4-film');
  // Startet im Show-Ordner des Abends (oder so weit es ihn gibt); für den Test hoch zur Wurzel und in „01 Trailer“
  const ort = await page.innerText('dialog .row .small'); ok('Filmwahl startet im Show-Ordner des Abends', /^06 Events\/.*Show(\/.*Filme)?$/.test(ort), ort);
  while (await page.locator('dialog [data-d=".."]').count()) { await page.click('dialog [data-d=".."]'); await warte(150); }
  await page.click('dialog [data-d="01 Trailer"]'); await warte(150); await page.click('dialog [data-d="12 Intermezzo"]'); await warte(150); await page.click('dialog [data-f="Sparkling Blue Background.mp4"]'); await warte(300); ok('Film zugeordnet', await page.$eval('.blk[data-v=p2]', (e) => e.textContent.includes('bereit')));
  await gesp(); let j = json(); ok('gespeichert', j.start === 1140 && j.blocks.find((b) => b.id === 'p1').dur === 25 && j.blocks.find((b) => b.id === 's1').timecode === '1:35,5' && j.blocks.find((b) => b.id === 'n2').settings.zwei === false && j.blocks.find((b) => b.id === 'p2').datei.endsWith('Background.mp4') && j.blocks.find((b) => b.title === 'Testfilm').dur === 7, JSON.stringify(j.blocks.map((b) => [b.id, b.dur])));
  await klick('.blk:has-text("Testfilm")'); await klick('[data-a=weg]'); ok('entfernt', !(await zeilen('start')).includes('Testfilm')); await page.fill('#abname', 'smakfullt! 2'); await gesp(); ok('umbenannt', json().name === 'smakfullt! 2' && fs.readdirSync(NEU + '/_App/Abende').length === 1);
  const w1 = writes; for (let i = 0; i < 12; i++) await page.click('[data-a=runter]').catch(() => {}); await gesp(); ok('gesammelt gespeichert', writes - w1 <= 3, writes - w1);
  // Wechsel des Bereichs sichert sofort, danach gleicher Stand
  await klick('.blk[data-v=p1]'); await page.fill('#dur', '15'); await page.click('.dotmenu summary'); await page.click('.dotmenu a[href="#show"]'); await warte(300); ok('beim Verlassen gesichert', json().blocks.find((b) => b.id === 'p1').dur === 15); await start(); ok('wieder da', (await zeilen('h1')).length === 2 && await page.$eval('#abname', (e) => e.value === 'smakfullt! 2'));
  // Konflikt und volle Platte
  const f = json(); f.name = 'fremd'; fs.writeFileSync(P, JSON.stringify(f)); await klick('.blk[data-v=n2]'); await klick('[data-a=flip][data-v=zeit]'); await gesp(); ok('Konflikt', (await text()).includes('anderer Stelle geändert') && json().name === 'fremd' && await page.$eval('#abname', (e) => e.value === 'fremd'));
  voll = true; await klick('.blk[data-v=n2]'); await klick('[data-a=flip][data-v=zeit]'); await gesp(); ok('Fehler gemeldet', (await text()).includes('Nicht gespeichert')); voll = false; await klick('[data-a=flip][data-v=zwei]'); await gesp(); ok('danach gespeichert', json().blocks.find((b) => b.id === 'n2').settings.zeit === false);
  // Freigegebener Block aus dem Fragenmanager
  fs.mkdirSync(NEU + '/Dalli-SQUIZZZzZ/_App/Decks', { recursive: true }); const bl = { format: 1, name: 'Around the World', squizzzzz: 'Dalli-SQUIZZZzZ', fragen: ['F0001', 'F0002'], quelle: { datei: '00 Fragensammlung/Dalli-SQUIZZZzZ/00 Decks/04 Around the World/04 DalliSQUIZZZzZ_AroundTheWorld.sqb', stellen: {} }, freigabe: null };
  const BP = NEU + '/Dalli-SQUIZZZzZ/_App/Decks/Around the World.json'; fs.writeFileSync(BP, JSON.stringify(bl)); await start(); ok('in Prüfung', await page.$eval('.blk[data-v=n1]', (e) => e.textContent.includes('noch nicht freigegeben'))); fs.writeFileSync(BP, JSON.stringify({ ...bl, freigabe: { am: '2026-11-29' } })); await start(); ok('bereit', await page.$eval('.blk[data-v=n1]', (e) => e.textContent.includes('bereit')));
  // Zweiter Abend übernimmt den Rahmen mit Filmen, aber keine Runden
  await klick('[data-a=alle]'); await page.fill('#neuname', 'Zweiter'); await page.press('#neuname', 'Enter'); await warte(200); await ruhe(); ok('Rahmen vom letzten Abend', await page.$eval('.blk[data-v=p2]', (e) => e.textContent.includes('bereit')) && (await zeilen('h1')).length === 0); ok('zwei Abende', fs.readdirSync(NEU + '/_App/Abende').length === 2);
  // Abend löschen (Martin, 13.12.2026): in den Papierkorb, die Liste zeigt ihn nicht mehr
  await klick('[data-a=alle]'); await ruhe(); const zweiter = await page.$eval('.abzeile [data-a=oeffne]:has(b:text-is("Zweiter"))', (b) => b.dataset.v).catch(() => '');
  page.once('dialog', (d) => d.accept()); await klick(`[data-a=abendweg][data-v="${zweiter}"]`); await warte(300); await ruhe();
  ok('Abend gelöscht', !!zweiter && !(await page.locator('.abzeile b:text-is("Zweiter")').count()) && (await page.locator('.abzeile').count()) >= 1, zweiter);
  await shot('6-abende');
  await page.setViewportSize({ width: 820, height: 1000 }); await warte(); await shot('5-schmal'); ok('kein Querrollen', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); ok('keine Seitenfehler', !errs.length, errs.join());
  console.log(n + ' Prüfungen, ' + bad + ' Fehler'); await br.close(); process.exit(bad ? 1 : 0);
})().catch((e) => { console.log('ABBRUCH nach ' + n, e.stack.slice(0, 1200)); process.exit(1); });
