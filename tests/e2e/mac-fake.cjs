// Nachbau der Mac-App für Tests: liest echte Dateien, schreibt nur in einen Wegwerf-Ordner. Prüft die Schreiborte wie Store.swift.
const fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto');
let n = 0, bad = 0;
const ROOT = path.join(os.homedir(), 'Desktop/SQUIZZZzZ'), TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'sqz-f3-')), NEU = path.join(TMP, '00 SQUIZZZzZe');
const VAULT = path.join(os.homedir(), 'Library/Mobile Documents/iCloud~md~obsidian/Documents/SQUIZZZzZ Operating System');
const sha = (x) => crypto.createHash('sha256').update(x).digest('hex'), fsha = (p) => sha(fs.readFileSync(p));
const ok = (name, c, info = '') => { n++; if (!c) { bad++; console.log('FEHLER', name, String(info).slice(0, 300)); } };
// Testdaten außerhalb von „00 SQUIZZZzZe“ (z. B. „06 Events/…“) liegen auch im Wegwerf-Ordner und gehen dort vor
const echt = (p) => (p === '00 SQUIZZZzZe' || p.startsWith('00 SQUIZZZzZe/') || (p && fs.existsSync(path.join(TMP, p))) ? path.join(TMP, p) : path.join(ROOT, p));
const labels = {}, arthur = { auto: false, modus: 'gut', laeufe: {}, starts: 0 }; let verweigern = 0, schreiben = 0, zaehl = 0;
const keep = (p, ext) => { const d = path.join(NEU, '_App/Versionen', path.relative(NEU, p)); fs.mkdirSync(d, { recursive: true }); fs.copyFileSync(p, path.join(d, String(++zaehl).padStart(6, '0') + ext)); };
const put = (p, base, make, s) => { const z = path.join(NEU, p), have = fs.existsSync(z) ? fsha(z) : ''; if (have === s) return { status: 'unverändert', sha: s }; if (have !== base) return { status: 'konflikt', sha: have }; fs.mkdirSync(path.dirname(z), { recursive: true }); if (have) keep(z, path.extname(z)); make(z); schreiben++; return { status: 'geschrieben', sha: s }; };
const mac = async ({ cmd, args: a }) => {
  // Arthur im Hintergrund: nach kurzer Zeit liegt ein Ergebnis da (erste Frage mit Hinweis), oder ein Fehler
  if (cmd === 'arthurStart') { arthur.starts++; const auf = JSON.parse(fs.readFileSync(path.join(NEU, '_Arthur/Aufträge', a.datei), 'utf8')), seit = Date.now(); arthur.laeufe[a.datei] = { stand: 'laeuft', seit };
    setTimeout(() => { if (arthur.modus === 'fehler') { arthur.laeufe[a.datei] = { stand: 'fehler', fehler: 'Arthur konnte nicht arbeiten: Testfehler', seit }; return; } const z = path.join(NEU, '_Arthur/Ergebnisse', a.datei); fs.mkdirSync(path.dirname(z), { recursive: true }); fs.writeFileSync(z, JSON.stringify({ format: 1, auftrag: auf.auftrag, von: 'Arthur', fragen: auf.fragen.map((x, i) => (i ? { nummer: x.nummer, ergebnis: 'ok' } : { nummer: x.nummer, ergebnis: 'hinweis', hinweis: 'Automatischer Testhinweis', quelle: 'Q' })), neu: [] })); arthur.laeufe[a.datei] = { stand: 'fertig', seit }; }, 1500);
    return arthur.laeufe[a.datei]; }
  if (cmd === 'arthurStatus') return arthur.laeufe[a.datei] || { stand: 'unbekannt' };
  if (cmd === 'info') return { version: 'test', games: true, media: true, gamesDir: '00 SQUIZZZzZe', layout: 2, trash: true, arthur: true, arthurAuto: arthur.auto, rootFound: true, root: ROOT };
  if (cmd === 'sqNotes') return { notes: fs.readdirSync(VAULT).filter((f) => /^SQ-0\d\d-.*\.md$/.test(f)).map((name) => ({ name, text: fs.readFileSync(path.join(VAULT, name), 'utf8') })), pending: [] };
  if (cmd === 'read') return fs.readFileSync(echt(a.path), a.base64 ? 'base64' : 'utf8');
  if (cmd === 'list') { let l = fs.readdirSync(echt(a.path), { withFileTypes: true }); if (a.path === '') l = [...l.filter((e) => e.name !== '00 SQUIZZZzZe'), ...fs.readdirSync(TMP, { withFileTypes: true })]; return l.filter((e) => !e.name.startsWith('.')).map((e) => ({ name: e.name, dir: e.isDirectory(), size: 0 })); }
  if (cmd === 'gameRead') { const z = path.join(NEU, a.path); if (!fs.existsSync(z)) return null; const t = fs.readFileSync(z, 'utf8'); return { text: t, sha: sha(t) }; }
  if (cmd === 'gameWrite') { if (verweigern && --verweigern === 0) throw new Error('Platte voll (Test)'); return put(a.path, a.base, (z) => fs.writeFileSync(z, a.text), sha(a.text)); }
  if (cmd === 'mediaHash') return { sha: fsha(echt(a.path)), size: 1 };
  if (cmd === 'gameAdopt') { if (path.extname(a.from).toLowerCase() !== path.extname(a.path).toLowerCase()) throw new Error('Dateiart'); return put(a.path, a.base, (z) => fs.copyFileSync(echt(a.from), z, fs.constants.COPYFILE_FICLONE), fsha(echt(a.from))); }
  if (cmd === 'gameImage') { const d = Buffer.from(a.base64, 'base64'); return put(a.path, a.base, (z) => fs.writeFileSync(z, d), sha(d)); }
  if (cmd === 'gameTrash') { const f = new Date().toISOString().replace(/[:.]/g, '-').replace('Z', '') + ' ' + a.name; for (const p of a.paths) { const t = p.split('/'); if (!(t.length === 4 && t[1] === '_App' && ['Fragen', 'Decks', 'Filme'].includes(t[2]) || t.length === 3 && t[1] === 'Medien')) throw new Error('nicht erlaubt ' + p); const z = path.join(NEU, p), k = path.join(NEU, '_App/Papierkorb', f, p); if (!fs.existsSync(z)) continue; fs.mkdirSync(path.dirname(k), { recursive: true }); fs.renameSync(z, k); } return f; }
  if (cmd === 'gameUntrash') { const b = path.join(NEU, '_App/Papierkorb', a.folder), out = []; const geh = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) e.isDirectory() ? geh(path.join(d, e.name)) : out.push(path.relative(b, path.join(d, e.name))); }; geh(b); if (out.some((x) => fs.existsSync(path.join(NEU, x)))) throw new Error('gibt es schon wieder'); for (const x of out) { fs.mkdirSync(path.dirname(path.join(NEU, x)), { recursive: true }); fs.renameSync(path.join(b, x), path.join(NEU, x)); } return out; }
  if (cmd === 'gameFolders') { fs.mkdirSync(path.join(NEU, a.folder, 'Vorlagen/Clip'), { recursive: true }); return true; }
  if (cmd === 'gameLabel') { labels[a.folder] = a.color; return true; }
  throw new Error('nicht erlaubt: ' + cmd);
};

const ortOk = (cmd, p) => { const t = p.split('/'); if (cmd === 'gameWrite') return /\.json$/.test(p) && (t[0] === '_Arthur' ? t.length === 3 && t[1] === 'Aufträge' : t[0] === '_App' ? t.length === 3 && ['Abende', 'System'].includes(t[1]) : t.length >= 3 && t[1] === '_App'); return !t[0].startsWith('_') && (t.length === 3 ? t[1] === 'Medien' : t.length === 2 && /^(Titelbild|Erklärfilm)\./.test(t[1])); };
const streng = async (m) => { if (['gameWrite', 'gameAdopt', 'gameImage'].includes(m.cmd) && !ortOk(m.cmd, m.args.path)) throw new Error('Schreibort verboten: ' + m.args.path); return mac(m); };
module.exports = { mac: streng, ok, NEU, ROOT, VAULT, echt, fsha, labels, stand: () => ({ n, bad }), verweigere: (k) => { verweigern = k; }, arthur };
