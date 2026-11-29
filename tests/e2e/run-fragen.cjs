// Fragenmanager F2: liest auf Martins Mac alle echten Rundendateien (nur lesend) und gibt nur Zahlen aus, keine Inhalte.
// Geschrieben wird ausschließlich in einen Nachbau im Arbeitsspeicher.
const { chromium } = require('playwright'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const ROOT = path.join(require('os').homedir(), 'Desktop/SQUIZZZzZ'), B = 'http://localhost:8770';
const sha = (x) => crypto.createHash('sha256').update(x).digest('hex');
let n = 0, bad = 0; const ok = (name, c, info = '') => { n++; if (!c) { bad++; console.log('FEHLER', name, info); } };
const walk = (d, out = []) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p, out); else if (/\.(sqq|sqb|sqn)$/i.test(e.name)) out.push(p); } return out; };
const stand = () => { const m = {}; for (const p of walk(path.join(ROOT, '00 Fragensammlung'))) m[p] = sha(fs.readFileSync(p)) + fs.statSync(p).mtimeMs; return m; };
(async () => {
  const vorher = stand(), anzahl = Object.keys(vorher).length;
  const spiele = {}; let stoer = 0, schreibversuche = 0; const extra = {};
  const br = await chromium.launch(); const page = await br.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  await page.exposeFunction('__mac', async ({ cmd, args: a }) => {
    if (cmd === 'read') return fs.readFileSync(path.join(ROOT, a.path), 'utf8');
    if (cmd === 'list') {
      if (a.path === '') return [{ name: '00 Fragensammlung', dir: true }, ...(Object.keys(spiele).length || Object.keys(extra).length ? [{ name: '00 Spiele', dir: true }] : [])];
      if (a.path.startsWith('00 Spiele')) {
        if (a.path === extra.kaputt) throw new Error('Ordner nicht lesbar');
        const pre = a.path === '00 Spiele' ? '' : a.path.slice(10) + '/', s = new Map();
        for (const p of [...Object.keys(spiele), ...(extra.dateien || [])]) if (p.startsWith(pre)) { const r = p.slice(pre.length).split('/'); s.set(r[0], r.length > 1); }
        return [...s].map(([name, dir]) => ({ name, dir }));
      }
      return fs.readdirSync(path.join(ROOT, a.path), { withFileTypes: true }).filter((e) => !e.name.startsWith('.')).map((e) => ({ name: e.name, dir: e.isDirectory(), size: 0 }));
    }
    if (cmd === 'gameRead') return spiele[a.path] ? { text: spiele[a.path], sha: sha(spiele[a.path]) } : null;
    if (cmd === 'gameWrite') {
      schreibversuche++;
      if (stoer-- > 0) { const t = JSON.parse(spiele[a.path]); t.letzte.F += 3; spiele[a.path] = JSON.stringify(t); }   // jemand war schneller
      const have = spiele[a.path] ? sha(spiele[a.path]) : ''; if (have !== a.base) return { status: 'konflikt', sha: have };
      spiele[a.path] = a.text; return { status: 'geschrieben', sha: sha(a.text) };
    }
    throw new Error('nicht erlaubt: ' + cmd);
  });
  await page.addInitScript(() => { window.webkit = { messageHandlers: { sqz: { postMessage: (m) => window.__mac(m) } } }; });
  await page.goto(B + '/version.json');
  const r = await page.evaluate(async () => {
    const A = await import('/js/fragen-ablage.js'), F = await import('/js/fragen.js');
    const { dateien, fehler } = await A.findeRunden(), g = await A.leseAlle(dateien);
    const alle = g.runden.flatMap((x) => x.fragen), d = F.findeDoppelte(alle), zaehl = (l) => l.reduce((m, k) => (m[k] = (m[k] || 0) + 1, m), {});
    const mehrfach = (s) => d.filter((x) => x.stufe === s).reduce((z, x) => z + x.eintraege.length - 1, 0);
    const form = alle.every(({ frage: f }) => f.format === 1 && f.nummer === null && f.herkunft.datei && f.herkunft.frage > 0 && JSON.stringify(JSON.parse(JSON.stringify(f))) === JSON.stringify(f) && !JSON.stringify(f).includes('base64'));
    const heil = alle.every(({ frage: f }) => !/&(amp|lt|gt);/.test(f.text + f.loesung));
    return { dateien: dateien.length, ordnerfehler: fehler.length, runden: g.runden.length, fehler: g.fehler, fragen: alle.length, form, heil,
      repariert: g.runden.filter((x) => x.repariert).length, stellen: g.runden.reduce((z, x) => z + x.repariert, 0), arten: zaehl(alle.map((e) => e.frage.art)),
      maengel: zaehl(alle.flatMap((e) => e.maengel)), maengelFragen: alle.filter((e) => e.maengel.length).length, bilder: alle.filter((e) => e.bild).length,
      spiele: new Set(g.runden.map((x) => x.spiel)).size, gleich: mehrfach('gleich'), bild: mehrfach('bild'), aehnlich: d.filter((x) => x.stufe === 'aehnlich').length };
  });
  console.log(JSON.stringify(r, null, 1));
  ok('alle Dateien gefunden', r.dateien === anzahl, r.dateien + '/' + anzahl); ok('alle lesbar', r.runden === anzahl, JSON.stringify(r.fehler)); ok('Form', r.form); ok('& heil', r.heil);
  ok('Originale unverändert', JSON.stringify(stand()) === JSON.stringify(vorher)); ok('Einlesen schreibt nichts', schreibversuche === 0);

  // Mängel, Doppelte, Reparatur an erfundenen Fragen
  const k = await page.evaluate(async () => {
    const F = await import('/js/fragen.js');
    const x = (game, body) => `<?xml version="1.0"?><round><game>${game}</game><questions>${body}</questions></round>`;
    const q = (o) => `<question><id>${o.id || ''}</id><q>${o.q || ''}</q><user_view>${o.v || ''}</user_view><short_answer>${o.s || ''}</short_answer><long_answer>${o.l || ''}</long_answer>${o.o ? '<options>' + o.o.map((t) => `<option>${t}</option>`).join('') + '</options>' : ''}${o.p ? `<picture>${o.p}</picture>` : ''}</question>`;
    const P = '00 Fragensammlung/Testspiel/Deck/x.sqq', lies = (g, ...l) => F.leseRunde(x(g, l.map(q).join('')), P);
    const a = await lies('Quizsentials', { q: 'A & B &amp; C?', v: 'multi', s: 'b', l: 'z', o: ['eins', 'zwei', 'drei'] }, { q: 'M', v: 'multi', s: 'D', o: ['a', 'b'] }, { q: 'L', v: 'letters', s: 'ä', l: 'Ähre' }, { q: 'S', v: 'sequence', o: ['x', 'y', 'X'] }, { v: 'numbers', s: 'abc' }, { q: 'komisch', v: 'neu', s: 'x' });
    const b = await lies('Quizsentials', { q: ' a & b & c ', v: 'multi', s: 'A', l: 'z', o: ['Zwei', 'drei', 'EINS'] }, { q: 'S', v: 'sequence', o: ['y', 'x', 'X'] }, { q: 'A & B & C', v: 'multi', s: 'B', o: ['eins', 'zwei', 'drei'], p: 'iVBORw0KGgo=' });
    const c = await lies('Buzzin', { q: 'A & B & C', l: 'zwei' }, { l: 'leer' }, { l: 'leer' });
    let kaputt = ''; try { await F.leseRunde('<round><question>', P); } catch (e) { kaputt = e.message; }
    const d = F.findeDoppelte([...a.fragen, ...b.fragen, ...c.fragen]);
    return { spiel: a.spiel, rep: a.repariert, m: a.fragen.map((e) => e.maengel.join('+')), t: a.fragen[0].frage.text, r: a.fragen.map((e) => e.frage.richtig), l: a.fragen[0].frage.loesung, d: d.map((g) => g.stufe + g.eintraege.length), kaputt };
  });
  ok('Spiel aus Pfad', k.spiel === 'Testspiel'); ok('Reparatur', k.rep === 1 && k.t === 'A & B & C?'); ok('richtig', k.r[0] === 1 && k.r[1] === null && k.r[2] === 'Ä' && k.l === 'zwei', JSON.stringify(k.r));
  ok('Mängel', JSON.stringify(k.m) === JSON.stringify(['', 'richtige Antwort fehlt+Lösung fehlt', '', 'Antwort doppelt', 'Fragetext fehlt+Zahl fehlt', 'Frageart unbekannt']), JSON.stringify(k.m));
  ok('Doppelte', JSON.stringify(k.d) === JSON.stringify(['gleich2', 'bild3', 'aehnlich4']), JSON.stringify(k.d)); ok('kaputte Datei gemeldet', k.kaputt.includes('keine lesbare'));

  // Nummern
  const nr = (a, z) => page.evaluate(async ([a, z]) => { try { return await (await import('/js/fragen-ablage.js')).vergebeNummern(a, z); } catch (e) { return 'FEHLER ' + e.message; } }, [a, z]);
  ok('erste', (await nr('F', 3)).join() === 'F0001,F0002,F0003'); ok('weiter', (await nr('F', 1)).join() === 'F0004'); ok('Filme eigene Zählung', (await nr('M', 1)).join() === 'M0001');
  extra.dateien = ['_Versionen/Dalli/Fragen/F0110.json/2026.json', 'Dalli/Medien/M0007 Film.mp4', 'Dalli/Fragen/F01.json']; ok('auch frühere Fassungen zählen', (await nr('F', 1)).join() === 'F0111'); ok('M nach Datei', (await nr('M', 1)).join() === 'M0008');
  stoer = 2; ok('jemand schneller', (await nr('F', 1)).join() === 'F0118');
  const zugleich = await Promise.all([nr('F', 5), nr('F', 5), nr('F', 5)]); ok('gleichzeitig ohne Doppelte', new Set(zugleich.flat()).size === 15, JSON.stringify(zugleich));
  extra.dateien.push('A/F9999 Clip.mp4'); ok('fünfstellig', (await nr('F', 1)).join() === 'F10000');
  extra.kaputt = '00 Spiele/Dalli'; ok('unlesbarer Ordner: keine Nummer', String(await nr('F', 1)).startsWith('FEHLER')); extra.kaputt = null;
  const gut = spiele['_System/Nummern.json']; spiele['_System/Nummern.json'] = '{"format":2}'; ok('fremdes Format: keine Nummer', String(await nr('F', 1)).startsWith('FEHLER')); spiele['_System/Nummern.json'] = gut;
  for (const [a, z] of [['X', 1], ['F', 0], ['F', 1.5], ['F', 9999]]) ok('ungültig ' + a + z, String(await nr(a, z)).startsWith('FEHLER'));
  // Vorschau im Mac-Test
  const nVor = schreibversuche; await page.route('**/sounds/**', (x) => x.abort());
  await page.goto(B + '/host/mac-test.html'); await page.click('#fi-run'); await page.waitForFunction(() => /Ähnlich/.test(document.getElementById('fi-out').textContent), null, { timeout: 60000 });
  const aus = await page.textContent('#fi-out'); ok('Vorschau', aus.startsWith(`✓ ${anzahl} von ${anzahl} Dateien gelesen, ${r.fragen} Fragen`)); ok('Vorschau schreibt nichts', schreibversuche === nVor);
  ok('keine Seitenfehler', !errs.length, errs.join());
  console.log(n + ' Prüfungen, ' + bad + ' Fehler'); await br.close(); process.exit(bad ? 1 : 0);
})();
