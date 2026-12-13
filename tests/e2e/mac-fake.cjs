// Nachbau der Mac-App für Tests: liest echte Dateien, schreibt nur in einen Wegwerf-Ordner. Prüft die Schreiborte wie Store.swift.
const fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto');
let n = 0, bad = 0;
const ROOT = path.join(os.homedir(), 'Desktop/SQUIZZZzZ'), TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'sqz-f3-')), NEU = path.join(TMP, '00 SQUIZZZzZe');
const VAULT = path.join(os.homedir(), 'Library/Mobile Documents/iCloud~md~obsidian/Documents/SQUIZZZzZ Operating System');
// Spiel-Notes nur als Kopie: die Tests schreiben nie in den echten Vault
const VK = path.join(TMP, 'Vault'); fs.mkdirSync(VK, { recursive: true }); for (const f of fs.readdirSync(VAULT)) if (/^SQ-0\d\d-.*\.md$/.test(f)) fs.copyFileSync(path.join(VAULT, f), path.join(VK, f));
const sha = (x) => crypto.createHash('sha256').update(x).digest('hex'), fsha = (p) => sha(fs.readFileSync(p));
const ok = (name, c, info = '') => { n++; if (!c) { bad++; console.log('FEHLER', name, String(info).slice(0, 300)); } };
// Testdaten außerhalb von „00 SQUIZZZzZe“ (z. B. „06 Events/…“) liegen auch im Wegwerf-Ordner und gehen dort vor
const echt = (p) => (p === '00 SQUIZZZzZe' || p.startsWith('00 SQUIZZZzZe/') || (p && fs.existsSync(path.join(TMP, p))) ? path.join(TMP, p) : path.join(ROOT, p));
const technik = { ton: null, leinwand: null, oeffnungen: 0 }, labels = {}, arthur = { auto: false, modus: 'gut', laeufe: {}, starts: 0 }; let verweigern = 0, schreiben = 0, zaehl = 0;
const keep = (p, ext) => { const d = path.join(NEU, '_App/Versionen', path.relative(NEU, p)); fs.mkdirSync(d, { recursive: true }); fs.copyFileSync(p, path.join(d, String(++zaehl).padStart(6, '0') + ext)); };
const put = (p, base, make, s) => { const z = path.join(NEU, p), have = fs.existsSync(z) ? fsha(z) : ''; if (have === s) return { status: 'unverändert', sha: s }; if (have !== base) return { status: 'konflikt', sha: have }; fs.mkdirSync(path.dirname(z), { recursive: true }); if (have) keep(z, path.extname(z)); make(z); schreiben++; return { status: 'geschrieben', sha: s }; };
const mac = async ({ cmd, args: a }) => {
  // Arthur im Hintergrund: nach kurzer Zeit liegt ein Ergebnis da (erste Frage mit Hinweis), oder ein Fehler
  if (cmd === 'arthurStart') { arthur.starts++; const auf = a.auftrag ? JSON.parse(a.auftrag) : JSON.parse(fs.readFileSync(path.join(NEU, '_Arthur/Aufträge', a.datei), 'utf8')), seit = Date.now(); arthur.laeufe[a.datei] = { stand: 'laeuft', seit };
    setTimeout(() => { if (arthur.modus === 'fehler') { arthur.laeufe[a.datei] = { stand: 'fehler', fehler: 'Arthur konnte nicht arbeiten: Testfehler', seit }; return; } const erg = ({ format: 1, auftrag: auf.auftrag, von: 'Arthur', fragen: auf.fragen.map((x, i) => (i ? { nummer: x.nummer, ergebnis: 'ok' } : { nummer: x.nummer, ergebnis: 'hinweis', hinweis: 'Automatischer Testhinweis', quelle: 'Q' })), neu: [] }); if (a.auftrag) { arthur.laeufe[a.datei] = { stand: 'fertig', seit, ergebnisText: JSON.stringify(erg), auftragText: a.auftrag }; return; } const z = path.join(NEU, '_Arthur/Ergebnisse', a.datei); fs.mkdirSync(path.dirname(z), { recursive: true }); fs.writeFileSync(z, JSON.stringify(erg)); arthur.laeufe[a.datei] = { stand: 'fertig', seit }; }, 1500);
    return arthur.laeufe[a.datei]; }
  if (cmd === 'arthurStatus') return arthur.laeufe[a.datei] || { stand: 'unbekannt' };
  if (cmd === 'info') return { version: 'test', games: true, media: true, gamesDir: '00 SQUIZZZzZe', layout: 2, trash: true, arthur: true, arthurDirekt: true, notes: true, umbenennen: true, arthurAuto: arthur.auto, rootFound: true, root: ROOT, technik: true };
  // Technik: zwei Bildschirme, drei Lautsprecher (einer davon Bluetooth); gemerkt wird, was die Seite einstellt
  if (cmd === 'screens') return [{ id: 2, name: 'Testmonitor', haupt: true, pult: true, breite: 3440, hoehe: 1440 }, { id: 7, name: 'Testbeamer', haupt: false, pult: false, breite: 1920, hoehe: 1080 }];
  if (cmd === 'audioOutputs') return [{ uid: 'eingebaut', name: 'Mac-Lautsprecher', art: 'eingebaut', aktiv: technik.ton !== 'bose' }, { uid: 'bose', name: 'Bose Testbox', art: 'Bluetooth', aktiv: technik.ton === 'bose' }, { uid: 'virt', name: 'Virtuell', art: 'virtuell', aktiv: false }];
  if (cmd === 'audioSet') { if (!['eingebaut', 'bose'].includes(a.uid)) throw new Error('nicht verbunden'); technik.ton = a.uid; return { name: a.uid }; }
  if (cmd === 'ordnerZeigen') { technik.ordner = a.path; return { ok: true }; }
  if (cmd === 'avif') { technik.avif = (technik.avif || 0) + 1; return { data: 'data:image/avif;base64,' + String(a.data).split(',')[1] }; }
  if (cmd === 'toeneVorbereiten') { technik.vorbereitet = a; return { ok: true }; }
  if (cmd === 'ton') { (technik.toene = technik.toene || []).push(a); return { ok: true }; }
  if (cmd === 'tonStopp') { technik.tonStopp = (technik.tonStopp || 0) + 1; return { ok: true }; }
  if (cmd === 'leinwandSteuer') { (technik.steuer = technik.steuer || []).push(a.was); if (technik.laut === undefined) technik.laut = 1; if (technik.tonLaut === undefined) technik.tonLaut = 1; if (a.was === 'tonLeiser') technik.tonLaut = Math.round(technik.tonLaut * 10 - 1) / 10; if (a.was === 'leiser') technik.laut = Math.round(technik.laut * 10 - 1) / 10; if (a.was === 'lauter') technik.laut = Math.min(1, Math.round(technik.laut * 10 + 1) / 10); return { art: 'zeit', laut: technik.laut, tonLaut: technik.tonLaut }; }
  if (cmd === 'leinwandFilm') { if (!technik.leinwand) throw new Error('Die Leinwand ist nicht offen.'); (technik.filme = technik.filme || []).push(a); return { ok: true }; }
  if (cmd === 'leinwand') { technik.leinwand = a.open ? a : null; technik.oeffnungen += a.open ? 1 : 0; if (a.open && !/^https:\/\/squizzzzz-live\.github\.io\/app\/leinwand\/\?g=/.test(a.url)) throw new Error('Adresse'); return a.open ? { offen: true, name: a.id === 7 ? 'Testbeamer' : 'Testmonitor', eigen: a.id === 7 } : { offen: false }; }
  if (cmd === 'sqNotes') return { notes: fs.readdirSync(VK).filter((f) => /^SQ-0\d\d-.*\.md$/.test(f)).map((name) => { const text = fs.readFileSync(path.join(VK, name), 'utf8'); return { name, text, sha: sha(text) }; }), pending: [] };
  if (cmd === 'noteWrite') { if (!/^SQ-0\d\d-[^/]*\.md$/.test(a.name)) throw new Error('Nur Spiel-Notes'); const z = path.join(VK, a.name), da = fs.existsSync(z); if (da ? sha(fs.readFileSync(z, 'utf8')) !== a.base : a.base) throw new Error('Note geändert'); fs.writeFileSync(z, a.text); return { sha: sha(a.text) }; }
  if (cmd === 'noteRename') { for (const x of [a.von, a.nach]) if (!/^SQ-0\d\d-[^/]*\.md$/.test(x)) throw new Error('Nur Spiel-Notes'); if (fs.existsSync(path.join(VK, a.nach))) throw new Error('gibt es schon'); fs.renameSync(path.join(VK, a.von), path.join(VK, a.nach)); return true; }
  if (cmd === 'gameRename') { if (/[/]|^[_.]/.test(a.von + a.nach) || fs.existsSync(path.join(NEU, a.nach))) throw new Error('Umbenennen verboten'); fs.renameSync(path.join(NEU, a.von), path.join(NEU, a.nach)); return true; }
  if (cmd === 'read') return fs.readFileSync(echt(a.path), a.base64 ? 'base64' : 'utf8');
  if (cmd === 'list') { let l = fs.readdirSync(echt(a.path), { withFileTypes: true }); if (a.path === '') l = [...l.filter((e) => e.name !== '00 SQUIZZZzZe'), ...fs.readdirSync(TMP, { withFileTypes: true })]; return l.filter((e) => !e.name.startsWith('.')).map((e) => ({ name: e.name, dir: e.isDirectory(), size: 0 })); }
  if (cmd === 'gameRead') { const z = path.join(NEU, a.path); if (!fs.existsSync(z)) return null; const t = fs.readFileSync(z, 'utf8'); return { text: t, sha: sha(t) }; }
  if (cmd === 'gameWrite') { if (verweigern && --verweigern === 0) throw new Error('Platte voll (Test)'); return put(a.path, a.base, (z) => fs.writeFileSync(z, a.text), sha(a.text)); }
  if (cmd === 'mediaHash') return { sha: fsha(echt(a.path)), size: 1 };
  if (cmd === 'gameAdopt') { if (path.extname(a.from).toLowerCase() !== path.extname(a.path).toLowerCase()) throw new Error('Dateiart'); return put(a.path, a.base, (z) => fs.copyFileSync(echt(a.from), z, fs.constants.COPYFILE_FICLONE), fsha(echt(a.from))); }
  if (cmd === 'gameImage') { const d = Buffer.from(a.base64, 'base64'); return put(a.path, a.base, (z) => fs.writeFileSync(z, d), sha(d)); }
  if (cmd === 'gameTrash') { const f = new Date().toISOString().replace(/[:.]/g, '-').replace('Z', '') + ' ' + a.name; for (const p of a.paths) { const t = p.split('/'); if (!(t.length === 4 && t[1] === '_App' && ['Fragen', 'Decks', 'Filme'].includes(t[2]) || t.length === 3 && t[1] === 'Medien' || t.length === 3 && t[0] === '_App' && t[1] === 'Abende' && /\.json$/.test(t[2]))) throw new Error('nicht erlaubt ' + p); const z = path.join(NEU, p), k = path.join(NEU, '_App/Papierkorb', f, p); if (!fs.existsSync(z)) continue; fs.mkdirSync(path.dirname(k), { recursive: true }); fs.renameSync(z, k); } return f; }
  if (cmd === 'gameUntrash') { const b = path.join(NEU, '_App/Papierkorb', a.folder), out = []; const geh = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) e.isDirectory() ? geh(path.join(d, e.name)) : out.push(path.relative(b, path.join(d, e.name))); }; geh(b); if (out.some((x) => fs.existsSync(path.join(NEU, x)))) throw new Error('gibt es schon wieder'); for (const x of out) { fs.mkdirSync(path.dirname(path.join(NEU, x)), { recursive: true }); fs.renameSync(path.join(b, x), path.join(NEU, x)); } return out; }
  if (cmd === 'gameFolders') { fs.mkdirSync(path.join(NEU, a.folder, 'Vorlagen/Clip'), { recursive: true }); return true; }
  if (cmd === 'gameLabel') { labels[a.folder] = a.color; return true; }
  throw new Error('nicht erlaubt: ' + cmd);
};

const ortOk = (cmd, p) => { const t = p.split('/'); if (cmd === 'gameWrite') return /\.json$/.test(p) && (t[0] === '_Arthur' ? t.length === 3 && t[1] === 'Aufträge' : t[0] === '_App' ? t.length === 3 && ['Abende', 'System'].includes(t[1]) : t.length >= 3 && t[1] === '_App'); return !t[0].startsWith('_') && (t.length === 3 ? t[1] === 'Medien' : t.length === 2 && /^(Titelbild|Erklärfilm)\./.test(t[1])); };
const streng = async (m) => { if (['gameWrite', 'gameAdopt', 'gameImage'].includes(m.cmd) && !ortOk(m.cmd, m.args.path)) throw new Error('Schreibort verboten: ' + m.args.path); return mac(m); };
module.exports = { mac: streng, ok, NEU, ROOT, VAULT, VK, echt, fsha, labels, stand: () => ({ n, bad }), verweigere: (k) => { verweigern = k; }, arthur, technik };
