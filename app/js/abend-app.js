// Bereich „Abend vorbereiten“ nach dem abgestimmten Entwurf. Rechnen und Speichern: abend-werk.js.
import { isMac, mac, mediaUrl } from "./mac.js?v=202612281836";
import { kopf } from "./kopf.js?v=202612281836";
import { setzeOrdner } from "./ordner.js?v=202612281836";
import { waehleDatei } from "./dateiwahl.js?v=202612281836";
import * as H from "./handybilder.js?v=202612281836";
import * as A from "./abend-werk.js?v=202612281836";
import { sichererName } from "./fragen-werk.js?v=202612281836";

let app = document.createElement("div");
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const s = { x: null, liste: null, kat: null, da: null, sel: null, mode: "detail", target: "h2", q: "", chip: "Alle", offen: null, fehler: "", hinweis: "", busy: "", alle: false };
const ICON = {
  film: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M10 9l5 3-5 3z"/>', mod: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',
  runde: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/><circle cx="12" cy="12" r="1"/>', pause: '<path d="M5 9h12v5a5 5 0 0 1-5 5h-2a5 5 0 0 1-5-5z"/><path d="M17 10h1a2 2 0 0 1 0 4h-1M8 3v3M12 3v3"/>',
  sieger: '<path d="M8 4h8v5a4 4 0 0 1-8 0z"/><path d="M8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M8 21h8"/>',
};
const svg = (p, n = 22, w = 2) => `<svg width="${n}" height="${n}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
const OK = svg('<path d="M5 12l5 5 9-10"/>', 18, 2.5), WARN = svg('<path d="M12 4l9 16H3z"/><path d="M12 10v4M12 17v.5"/>', 18, 2.5), PLUS = svg('<path d="M12 5v14M5 12h14"/>', 18, 2.5);
/** Neue Filme sucht man zuerst im Show-Ordner des Abends: 06 Events/<Abend>/30 Show/32 Filme. */
async function filmStart() { try { return await H.filmStart(await H.ordnerFuer(s.x.abend.name, s.x.abend.spieler?.foyer?.ordner)); } catch { return "01 Trailer"; } }
const blk = (id) => s.x?.abend.blocks.find((b) => b.id === id);
const warn = (b) => A.warnung(b, s.kat, s.da);

// ---------- Speichern: gesammelt kurz nach der letzten Änderung ----------
let timer = null, laeuft = Promise.resolve(), schmutzig = null;
function geaendert(zeichnen = true) { schmutzig = s.x; clearTimeout(timer); timer = setTimeout(sichern, 900); if (zeichnen) zeichne(); }
function sichern() {
  clearTimeout(timer);
  laeuft = laeuft.then(async () => {
    const x = schmutzig; if (!x) return; schmutzig = null;
    try { await A.speichere(x); stand("gespeichert"); } catch (e) {
      if (e.code === "konflikt") { s.fehler = "Dieser Abend wurde inzwischen an anderer Stelle geändert. Ich habe den aktuellen Stand geladen, bitte die letzte Änderung wiederholen."; try { const n = await A.ladeAbend(x.pfad); if (s.x === x) s.x = n; } catch (f) { s.fehler += " " + (f.message || f); } }
      else { schmutzig = schmutzig || x; s.fehler = "Nicht gespeichert: " + (e.message || e); }
      zeichne();
    }
  });
  return laeuft;
}
function stand(t) { const el = app.querySelector("#stand"); if (el) el.textContent = t; }
/** Block ändern. zeichnen = false beim Tippen, damit der Cursor bleibt. */
function setze(id, patch, zeichnen = true) { s.x.abend.blocks = s.x.abend.blocks.map((b) => (b.id === id ? { ...b, ...patch } : b)); geaendert(zeichnen); }

// ---------- Laden ----------
async function tue(text, work) { s.busy = text; s.fehler = ""; s.hinweis = ""; zeichne(); try { await work(); } catch (e) { s.fehler = e.message || String(e); } s.busy = ""; zeichne(); }
async function lade() {
  const info = await mac("info"); if (!info.games) throw new Error("Diese Mac-App ist zu alt."); setzeOrdner(info);
  const [r, kat] = [await A.abende(), await A.katalog().catch((e) => { s.fehler = "Steckbriefe nicht lesbar: " + (e.message || e); return null; })];
  s.liste = r.liste; s.kat = kat; if (r.fehler.length) s.fehler = "Nicht lesbar: " + r.fehler.join(", ");
  if (s.x) { const neu = r.liste.find((l) => l.pfad === s.x.pfad); if (neu && !schmutzig) s.x = neu; }
  else if (!s.alle && r.liste.length) s.x = A.waehle(r.liste);
  await filme();
}
async function filme() {
  s.da = s.x ? await A.vorhandeneFilme(s.x.abend.blocks) : null;
  // Filme, die schon zugeordnet sind, aber noch keine genaue Länge haben: einmal nachlesen
  for (const b of s.x?.abend.blocks || []) if (b.type === "film" && b.datei && !b.sek && !b.vorfilm && s.da?.has(b.datei)) laenge(b.datei).then((sek) => { if (sek && blk(b.id)?.datei === b.datei && !blk(b.id).sek) { setze(b.id, { dur: sek / 60, sek: Math.round(sek) }); } });
}

// ---------- Zeichnen ----------
function zeichne() {
  const y = scrollY, asideY = app.querySelector("aside")?.scrollTop || 0;
  const oben = (s.fehler ? `<div class="err" role="alert">${esc(s.fehler)}</div>` : "") + (s.busy ? `<div class="note" role="status">${esc(s.busy)}</div>` : "");
  app.innerHTML = !isMac() ? `<div class="page">${kopf("abend")}<main class="mid"><h1>Nur in der Mac-App</h1><p class="help">Bitte in der Mac-App „SQUIZZZzZ“ öffnen.</p></main></div>` : s.x ? seite(oben) : auswahl(oben);
  scrollTo(0, y); const a = app.querySelector("aside"); if (a) a.scrollTop = asideY;
}
function auswahl(oben) {
  return `<div class="page">${kopf("abend")}<main class="mid"><h1>Welcher Abend?</h1>${oben}${s.liste ? `
    <form class="row" data-form="neu"><input class="inp" style="max-width:360px" id="neuname" placeholder="Name des neuen Abends" aria-label="Name des neuen Abends"><button class="prim">Neuen Abend anlegen</button></form>
    <div>${s.liste.map((l) => `<div class="abzeile"><button type="button" class="line" style="grid-template-columns:minmax(0,1fr) auto" data-a="oeffne" data-v="${esc(l.pfad)}"><b>${esc(l.abend.name)}</b><span class="muted">geändert ${new Date(l.abend.geaendert).toLocaleDateString("de-DE")}</span></button><button type="button" class="quiet abweg" data-a="abendweg" data-v="${esc(l.pfad)}" title="Abend löschen" aria-label="Abend ${esc(l.abend.name)} löschen"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/></svg></button></div>`).join("")}</div>
    <p class="help">Gelöschte Abende kommen in den Papierkorb (_App/Papierkorb) und lassen sich von dort zurückholen.</p>` : ""}</main></div>`;
}
function seite(oben) {
  const a = s.x.abend, z = A.zeitplan(a), todos = a.blocks.map((b) => [b, warn(b)]).filter(([, w]) => w), res = a.blocks.filter((b) => b.type === "runde" && b.reserve).length;
  const gm = rund(z.gesamt), std = gm >= 60 ? `ca. ${Math.floor(gm / 60)} h ${gm % 60 ? (gm % 60) + " min" : ""}` : `ca. ${gm} min`;
  const name = `<input class="abname" id="abname" aria-label="Name des Abends" value="${esc(a.name)}">`;
  const rechts = `<span class="small muted" id="stand" role="status"></span><button type="button" class="quiet c" data-a="alle">Alle Abende</button><span class="code"><span>Spielcode</span><b>${esc(a.code)}</b></span>`;
  return `<div class="page ab">${kopf("abend", rechts, name)}${oben}
    <section class="ab4" aria-label="Überblick"><div class="box s3"><div class="bhead"><h2>Der Abend auf einen Blick</h2><span class="small">Spiel ${std}, ${z.runden} ${z.runden === 1 ? "Runde" : "Runden"}${res ? `<span class="muted">, + ${res} ${res === 1 ? "Reserverunde" : "Reserverunden"}, nicht im Zeitplan</span>` : ""}</span></div><ol class="mile">${meilen(a, z)}</ol></div>
      <div class="box"><h2>Noch zu erledigen</h2>${todos.length ? `<ul class="todo">${todos.map(([b, w]) => `<li><button type="button" data-a="sel" data-v="${b.id}"><span aria-hidden="true">!</span><span><b>${esc(b.title)}</b><span class="muted">, ${esc(w)}${b.reserve ? " (Reserve)" : ""}</span></span></button></li>`).join("")}</ul>` : `<p class="okt">Alles bereit.</p>`}</div></section>
    <div class="ab4 start"><main class="s3 secs">${A.SECS.map((sec) => abschnitt(sec, a, z)).join("")}</main><aside aria-label="Details" class="${s.mode === "katalog" || blk(s.sel) ? "box" : "leer"}">${s.mode === "katalog" ? katalog() : blk(s.sel) ? detail(blk(s.sel)) : ""}</aside></div></div>`;
}
function meilen(a, z) {
  const live = (k) => a.blocks.filter((b) => k.includes(b.sec) && !b.reserve), nr = (l) => l.filter((b) => b.type === "runde"), uhr = (m) => A.hhmm(a.start + m);
  const punkt = (zeit, label, sub, farbe, feld) => `<li style="border-color:${farbe}">${feld ? `<input type="time" data-zeit="${feld}" value="${zeit}" aria-label="${label}">` : `<span class="t">${zeit}</span>`}<b>${label}</b><span class="sub">${esc(sub)}</span></li>`;
  const teil = (l) => { const r = nr(l); return `${r.length} ${r.length === 1 ? "Runde" : "Runden"}${r.length ? ": " + r.map((b) => b.title).join(", ") : ""}`; };
  const h1 = live(["h1"]), p = live(["pause"]), h2 = A.inSec(a.blocks, "h2").concat(A.inSec(a.blocks, "finale"));
  return punkt(A.hhmm(a.doors), "Beginn der Veranstaltung", "Einlass, Leinwand-Schleife läuft", "#FFB255", "doors") + punkt(A.hhmm(a.start), "Beginn des Spiels", "", "#FF8E00", "start")
    + (h1.length ? punkt(uhr(z.at[A.inSec(a.blocks, "h1")[0].id]), "Erste Hälfte", teil(h1), "#FF8E00") : "") + (p.length ? punkt(uhr(z.at[A.inSec(a.blocks, "pause")[0].id]), "Pause", `ca. ${rund(z.secMin.pause)} min`, "rgba(244,245,255,.5)") : "")
    + (h2.length ? punkt(uhr(z.at[h2[0].id]), "Zweite Hälfte", teil(h2), "#FF8E00") : "") + punkt(uhr(z.gesamt), "Ende (ca.)", "", "#3DDC8F");
}
function abschnitt(sec, a, z) {
  const l = A.inSec(a.blocks, sec.key), nR = l.filter((b) => b.type === "runde").length, ziel = s.mode === "katalog" && s.target === sec.key;
  const info = sec.key === "reserve" ? "nicht im Zeitplan, bei Bedarf einschieben" : `${nR ? `${nR} ${nR === 1 ? "Runde" : "Runden"}, ` : ""}ca. ${rund(z.secMin[sec.key])} min`;
  return `<section class="sec"><div class="sech"><h2>${sec.title}</h2><span class="small muted">${info}</span></div>${l.map((b) => zeile(b, a, z)).join("")}
    <button type="button" class="add ${ziel ? "an" : ""}" data-a="${sec.rahmen ? "neuerFilm" : "katalog"}" data-v="${sec.key}" data-ende="${sec.key}">${PLUS}${sec.rahmen ? "Film oder Moderation einfügen" : "Runde hinzufügen"}</button></section>`;
}
const unter = (b) => (b.type === "runde" ? [b.deck, b.mech + (b.arten ? ", " + b.arten : ""), b.medien && b.medien !== "keine" ? b.medien : "", b.fragen > 1 ? b.fragen + " Fragen" : "", b.fixed || ""].filter(Boolean).join(" · ") : b.sub);
/** Filmlänge genau, aus der Datei gelesen: „1:47 min“. */
const mmss = (sek) => `${Math.floor(sek / 60)}:${String(Math.round(sek % 60)).padStart(2, "0")} min`;
const rund = (m) => Math.round(m);
const dauer = (b, a) => (b.vorfilm ? "bis " + A.hhmm(a.start) : b.sek ? mmss(b.sek) : b.reserve ? `ca. ${b.dur} min` : `${b.dur} min`);
function zeile(b, a, z) {
  const w = warn(b), sel = s.sel === b.id && s.mode === "detail";
  const uhr = b.vorfilm ? A.hhmm(a.doors) : !b.dur || b.reserve ? "" : A.hhmm(a.start + z.at[b.id]);
  return `<div role="button" tabindex="0" draggable="true" class="blk ${b.type} ${sel ? "sel" : ""} ${b.reserve ? "res" : ""}" data-a="sel" data-v="${b.id}" data-sec="${b.reserve ? "reserve" : b.sec}" aria-pressed="${sel}" title="Ziehen zum Verschieben"><span class="uhr">${uhr}</span><span class="ic">${svg(ICON[b.type])}</span><span class="mitte"><span class="tz"><b>${esc(b.title)}</b>${b.rahmen && b.type !== "runde" ? '<i class="tg">RAHMEN</i>' : ""}${b.fixed ? '<i class="tg o">VORBELEGT</i>' : ""}${b.reserve ? '<i class="tg r">RESERVE</i>' : ""}</span><span class="small muted">${esc(unter(b))}</span></span><span class="re"><span class="small muted">${dauer(b, a)}</span>${w ? `<span class="wa">${WARN}${esc(w)}</span>` : `<span class="gut">${OK}bereit</span>`}</span></div>`;
}
const feld = (id, label, wert, typ = "text", extra = "") => `<label for="${id}">${label}</label><input id="${id}" type="${typ}" data-f="${id}" value="${esc(wert)}" ${extra}>`;
/** Welcher Erklärfilm läuft in dieser Runde: [Text, Farbe] für die Liste. */
function erklaerStand(b, d, gg) {
  if (b.erklaerfilm) return [`nur an diesem Abend: ${esc(b.erklaerfilm.split("/").pop())}`, s.da && !s.da.has(b.erklaerfilm) ? "w" : "g"];
  if (d?.film) return d.film.ok ? ["bestätigt", "g"] : ["noch nicht bestätigt (Fragenmanager)", "w"];
  return gg?.erklaerfilm ? ["gefunden", "g"] : ["fehlt", "w"];
}
function detail(b) {
  const w = warn(b), f = (label, wert, art = "") => `<dt>${label}</dt><dd class="${art}">${wert}</dd>`, hin = f("Hinweis", esc(w || "alles bereit"), w ? "w" : "g");
  let kind, facts, extra = "";
  if (b.type === "runde") {
    const { g, d } = A.deckVon(s.kat, b), gg = g || s.kat?.spiele.find((x) => x.id === b.game), t = gg?.taschenInfo;
    kind = b.game.startsWith("X:") ? "RUNDE" : `RUNDE · ${esc(b.game)}`;
    const tasche = t ? `<span class="tip" tabindex="0">${esc(t.name)}<span class="tipbox" role="tooltip"><span>Name</span><b>${esc(t.name)}</b><span>Designer</span><b>${esc(t.designer)}</b><span>Farbe/Form</span><b>${esc(t.farbe)}</b><span>Preis</span><b>${esc(t.preis)}</b></span></span>` : gg?.tasche ? "Nr. " + esc(gg.tasche) : "noch nicht zugeordnet";
    facts = f("Fragen", d?.fragen || b.fragen) + f("Dauer", `ca. ${b.dur} min`) + f(d?.film?.je ? "Erklärfilm " + esc(d.mech) : "Erklärfilm", ...erklaerStand(b, d, gg)) + f("Medien", b.medien === "keine" ? "keine, Leinwand zeigt Grundbild" : esc(b.medien)) + f("Tasche", tasche, t || gg?.tasche ? "" : "w") + hin;
    const key = b.mech === "Keypad" || b.mech === "Nearest Wins", set = b.settings || {};
    const tg = (k, label, an, aus, def) => { const on = set[k] ?? def; return `<button type="button" class="tog" data-a="flip" data-v="${k}" data-def="${def ? 1 : ""}" aria-pressed="${on}"><span class="track"><span></span></span><span><b>${label}</b><span class="small muted">${on ? an : aus}</span></span></button>`; };
    const val = (l, v) => `<div class="val"><span><small>Standardeinstellung</small><b>${l}</b></span><b>${v}</b></div>`;
    // Der Erklärfilm kommt vom Deck; nur für Sonderfälle an diesem Abend ein anderer (Martin, 27.12.2026)
    extra = `<div class="row"><button type="button" class="quiet rim" data-a="erklfilm">Anderer Erklärfilm</button>${b.erklaerfilm ? `<button type="button" class="quiet rim" data-a="erklweg">Wieder der übliche</button>` : ""}</div><div class="set"><h3>Einstellungen für diese Runde</h3><p class="small muted">Am Abend je Frage änderbar.</p>${key ? tg("zeit", "Zeit getrennt starten", "Erst die Frage zeigen, dann mit WEITER die Zeit starten", "Frage und Zeit starten zusammen", false) + tg("zwei", "Auflösung in zwei Schritten", "Erst die Lösung, dann „die schnellste Kuh war …“", "Lösung und schnellster Spieler erscheinen zusammen", true) : tg("frage", "Frage aufs Handy", "Die Frage steht auch auf den Handys", "Nur Buzzer, die Frage liest misterQ vor", b.medien !== "Film")}
      ${key ? val("Punkte für richtig", "4 Punkte") + (b.mech === "Keypad" ? val("Speed-Bonus", "4 Punkte") : "") + val("Antwortzeit (Countdown)", "10 s") : val("Punkte für richtig", "4 Punkte") + val("Sperre bei falsch", "Spieler, diese und nächste Frage") + val("Clip beim Buzz", b.medien === "keine" ? "kein Clip" : "pausiert, falsch läuft weiter")}</div>`;
  } else {
    kind = (b.vorfilm ? "EINLASS" : { film: "FILM", mod: "MODERATION", pause: "PAUSE", sieger: "SIEGERVERKÜNDUNG" }[b.type]) + (b.rahmen ? " · RAHMEN" : "");
    facts = f("Dauer", b.vorfilm ? "vor Beginn" : b.sek ? mmss(b.sek) : `ca. ${b.dur} min`) + f("Leinwand", b.type === "mod" ? "Grundbild" : b.type === "pause" ? "Countdown auf dem Loop" : b.type === "sieger" ? "Siegerfilm des Teams, danach Vorhang zu mit Schlusstext" : b.vorfilm ? "Einlass-Schleife: Willkommen, Teams, QR-Codes, Vollbild, Handy bereit?" : "Film, danach automatisch Grundbild") + f("Handys", b.type === "pause" ? "Countdown, Wappen und Staff" : b.type === "sieger" ? "Siegerwappen ab Timecode, sonst nach dem Film" : b.vorfilm ? "Foyer" : "Wappen und Staff im Wechsel")
      + (b.type === "film" ? f("Film", b.datei ? esc(b.datei.split("/").pop()) : "noch nicht zugeordnet", b.datei ? "" : "w") : "") + hin;
    if (b.custom) extra += `<div class="feld"><div class="chips">${[["film", "Film"], ["mod", "Moderation"]].map(([k, l]) => `<button type="button" class="chip2" data-a="art" data-v="${k}" aria-pressed="${b.type === k}">${l}</button>`).join("")}</div>${feld("title", "Titel", b.title)}${feld("sub", "Beschreibung", b.sub)}${b.sek ? "" : feld("dur", "Dauer in Minuten", b.dur, "number", 'min="0" step="1"')}</div>`;
    if (b.type === "film" && !b.vorfilm) extra += `<div class="row"><button type="button" class="quiet rim" data-a="film">${b.datei ? "Anderer Film" : "Film zuordnen"}</button>${b.datei && s.da?.has(b.datei) ? `<button type="button" class="quiet rim" data-a="ansehen">Ansehen</button>` : ""}</div>${s.ansehen === b.id ? `<video class="vor" controls autoplay playsinline src="${esc(mediaUrl(b.datei))}"></video>` : ""}`;
    if (b.type === "sieger") extra += `<div class="feld"><label for="schluss">Schlusstext auf der Leinwand</label><textarea id="schluss" rows="3" data-f="schluss">${esc(b.schluss)}</textarea>${feld("wappen", "Text unter dem Siegerwappen (Handys)", b.wappen)}${feld("timecode", "Siegerwappen auf den Handys ab Timecode", b.timecode, "text", 'placeholder="leer = nach dem Film"')}</div>`;
    if (b.type === "pause") extra += `<div class="feld">${feld("dur", "Countdown in Minuten", b.dur, "number", 'min="0" step="1"')}</div>`;
    extra += `<div class="feld"><label for="moderation">Moderation, steht im Pult</label><textarea id="moderation" rows="5" data-f="moderation" placeholder="Was misterQ hier sagt">${esc(b.moderation || "")}</textarea></div>`;
  }
  return `<div class="dkopf"><span class="kind">${kind}</span><h2>${esc(b.title)}</h2><span class="muted">${esc(unter(b))}</span></div>${extra.startsWith('<div class="feld"') ? extra : ""}<dl>${facts}</dl>${extra.startsWith('<div class="feld"') ? "" : extra}
    <div class="row"><button type="button" class="quiet rim" data-a="hoch">↑ Nach oben</button><button type="button" class="quiet rim" data-a="runter">↓ Nach unten</button><button type="button" class="quiet rim" data-a="reserve">${b.reserve ? "Fest einplanen" : "Als Reserve"}</button><button type="button" class="quiet rim rot" data-a="weg">Entfernen</button></div>`;
}
const CHIPS = ["Alle", "Keypad", "Buzzin", "Nearest Wins", "Film", "Ton"];
function katListe() {
  const q = s.q.trim().toLowerCase();
  return (s.kat?.spiele || []).filter((g) => g.decks.length && !A.RAHMEN.some((r) => r.game === g.id && r.besonders === "Money Bag folgt")).filter((g) => s.chip === "Alle" || g.mech.includes(s.chip) || g.medien === s.chip).filter((g) => !q || `${g.name} ${g.mech.join(" ")} ${g.medien}`.toLowerCase().includes(q)).map((g) => {
    const auf = s.offen === g.id, frei = g.decks.filter((d) => d.frei).length;
    return `<div class="game"><button type="button" data-a="spiel" data-v="${g.id}" aria-expanded="${auf}"><span><b>${esc(g.name)}</b><span class="small muted">${esc([g.mech.join(", "), g.medien !== "keine" ? g.medien : "", g.dauer].filter(Boolean).join(" · "))}</span></span><span class="small ${frei ? "okt" : "muted"}">${frei ? `${frei} geprüft` : "ungeprüft"}</span></button>${auf ? `<div class="gd">${g.decks.map((d) => `<button type="button" data-a="deck" data-v="${esc(d.key)}"><b>+ ${esc(d.label)}</b><span class="small muted">${esc([d.fragen ? d.fragen + " Fragen" : "", d.arten || d.mech, `ca. ${d.dur} min`, d.frei ? "geprüft" : d.block ? "in Prüfung" : "ungeprüft"].filter(Boolean).join(" · "))}</span></button>`).join("")}</div>` : ""}</div>`;
  }).join("") || `<span class="muted">Nichts gefunden.</span>`;
}
function katalog() {
  return `<div class="katk"><div><span class="kind">RUNDE HINZUFÜGEN</span><h2>${{ h1: "in die Erste Hälfte", h2: "in die Zweite Hälfte", reserve: "als Reserve" }[s.target]}</h2></div><button type="button" class="zu" data-a="katzu" aria-label="Katalog schließen">${svg('<path d="M6 6l12 12M18 6L6 18"/>', 18, 2.5)}</button></div>
    <label class="lab" for="spielsuche">SQUIZZZzZ suchen</label><input class="inp dunkel" id="spielsuche" type="search" value="${esc(s.q)}" placeholder="Name, Buzzin, Film …"><div class="chips">${CHIPS.map((c) => `<button type="button" class="chip2" data-a="chip" data-v="${c}" aria-pressed="${s.chip === c}">${c}</button>`).join("")}</div><div class="kat" id="katliste">${katListe()}</div>`;
}

// ---------- Bedienung ----------
const neueId = () => "n" + (s.x.abend.seq = (s.x.abend.seq || 0) + 1);
const X = {
  oeffne: (v) => tue("Öffne …", async () => { s.x = s.liste.find((l) => l.pfad === v); A.merke(v); s.sel = null; s.mode = "detail"; s.alle = false; await filme(); }),
  // Abend löschen (Martin, 13.12.2026): nichts geht verloren, die Datei wandert in den Papierkorb
  abendweg: (v) => { const l = s.liste?.find((x) => x.pfad === v); if (!l || !confirm(`Abend „${l.abend.name}“ löschen?\n\nEr kommt in den Papierkorb (_App/Papierkorb) und lässt sich von dort zurückholen.`)) return;
    tue("Lösche …", async () => { try { await mac("gameTrash", { name: sichererName("Abend " + l.abend.name), paths: [v] }); } catch (e) { throw new Error(/darf nicht in den Papierkorb/.test(String(e.message || e)) ? "Abende löschen geht erst mit der neuen Mac-App (ab 1.0.21). Bitte mit ⌘Q beenden und neu öffnen." : e.message || String(e)); } await lade(); }); },
  alle: () => tue("Lade …", async () => { await sichern(); s.x = null; s.alle = true; await lade(); }),
  sel: (v) => { s.sel = v; s.mode = "detail"; s.ansehen = null; zeichne(); },
  katalog: (v) => { Object.assign(s, { mode: "katalog", target: v, offen: null }); zeichne(); }, katzu: () => { s.mode = "detail"; zeichne(); },
  chip: (v) => { s.chip = v; zeichne(); }, spiel: (v) => { s.offen = s.offen === v ? null : v; zeichne(); },
  deck: (v) => { const g = s.kat.spiele.find((x) => x.id === s.offen), d = g.decks.find((x) => x.key === v), b = A.rundenBlock(g, d, neueId(), s.target); s.x.abend.blocks = A.verschiebe([...s.x.abend.blocks, b], b.id, null, s.target); Object.assign(s, { sel: b.id, mode: "detail", offen: null }); geaendert(); },
  neuerFilm: (v) => { const b = { id: neueId(), sec: v, type: "film", title: "Neuer Film", sub: "Inhalt noch beschreiben", dur: 2, rahmen: true, custom: true }; s.x.abend.blocks = A.verschiebe([...s.x.abend.blocks, b], b.id, null, v); Object.assign(s, { sel: b.id, mode: "detail" }); geaendert(); },
  art: (v) => setze(s.sel, { type: v }), flip: (v, el) => { const b = blk(s.sel), def = !!el.dataset.def, on = b.settings?.[v] ?? def; setze(s.sel, { settings: { ...b.settings, [v]: !on } }); },
  hoch: () => { s.x.abend.blocks = A.schritt(s.x.abend, s.sel, -1); geaendert(); }, runter: () => { s.x.abend.blocks = A.schritt(s.x.abend, s.sel, 1); geaendert(); },
  reserve: () => setze(s.sel, { reserve: !blk(s.sel).reserve }),
  weg: () => { const l = s.x.abend.blocks, i = l.findIndex((b) => b.id === s.sel); s.x.abend.blocks = l.filter((b) => b.id !== s.sel); s.sel = s.x.abend.blocks[Math.min(i, l.length - 2)]?.id || null; geaendert(); },
  ansehen: () => { s.ansehen = s.ansehen === s.sel ? null : s.sel; zeichne(); },
  erklfilm: async () => {
    const id = s.sel, b = blk(id), p = await waehleDatei({ titel: "Erklärfilm für diese Runde: " + b.title, start: b.erklaerfilm ? b.erklaerfilm.split("/").slice(0, -1).join("/") : "00 SQUIZZZzZe", re: A.VIDEO }); if (!p || !blk(id)) return;
    setze(id, { erklaerfilm: p }); await filme(); zeichne();
  },
  erklweg: () => setze(s.sel, { erklaerfilm: undefined }),
  film: async () => {
    const id = s.sel, b = blk(id), p = await waehleDatei({ titel: "Film wählen: " + b.title, start: b.datei ? b.datei.split("/").slice(0, -1).join("/") : await filmStart(), re: A.VIDEO }); if (!p || !blk(id)) return;
    s.ansehen = null; setze(id, { datei: p }); await filme(); zeichne();
    const sek = await laenge(p); if (sek && blk(id)?.datei === p && !blk(id).vorfilm) setze(id, { dur: sek / 60, sek: Math.round(sek) });
  },
};
/** Länge eines Films in Sekunden, null wenn nicht lesbar. */
const laenge = (p) => new Promise((ok) => { const v = document.createElement("video"), t = setTimeout(() => ok(null), 8000); v.preload = "metadata"; v.onloadedmetadata = () => { clearTimeout(t); ok(Number.isFinite(v.duration) ? v.duration : null); }; v.onerror = () => { clearTimeout(t); ok(null); }; v.src = mediaUrl(p); });

function klick(ev) { const el = ev.target.closest("[data-a]"); if (!el || s.busy) return; X[el.dataset.a]?.(el.dataset.v, el); }
function taste(ev) { const el = ev.target.closest('[role="button"][data-a]'); if (el && (ev.key === "Enter" || ev.key === " ")) { ev.preventDefault(); X[el.dataset.a](el.dataset.v, el); } }
function tippen(ev) {
  const t = ev.target;
  if (t.id === "spielsuche") { s.q = t.value; app.querySelector("#katliste").innerHTML = katListe(); return; }
  if (t.id === "abname" && t.value.trim()) { s.x.abend.name = t.value.trim(); geaendert(false); return; }
  if (t.dataset.f && blk(s.sel)) { if (t.dataset.f === "dur") { const v = parseInt(t.value, 10); setze(s.sel, { dur: Number.isFinite(v) && v > 0 ? Math.min(v, 600) : 0, sek: undefined }, false); } else setze(s.sel, { [t.dataset.f]: t.value }, false); }
}
function fertig(ev) {
  const t = ev.target;
  if (t.dataset.zeit) { const v = A.ausUhr(t.value); if (v !== null) { s.x.abend[t.dataset.zeit] = v; geaendert(); } else zeichne(); return; }
  // Nach dem Tippen einmal neu zeichnen, aber erst, wenn der nächste Klick durch ist
  if (t.dataset.f || t.id === "abname") setTimeout(() => { if (!app.contains(document.activeElement) || !document.activeElement.matches("input,textarea")) zeichne(); }, 200);
}
function absenden(ev) { ev.preventDefault(); const n = app.querySelector("#neuname").value.trim(); if (!n) return; tue("Lege an …", async () => { s.x = await A.neuerAbend(n, s.liste[0]?.abend || null); A.merke(s.x.pfad); s.alle = false; s.sel = null; await filme(); }); }
let zieh = null;
function dragstart(ev) { const el = ev.target.closest?.(".blk"); if (!el) return; zieh = el.dataset.v; ev.dataTransfer.effectAllowed = "move"; ev.dataTransfer.setData("text/plain", zieh); }
function dragover(ev) { if (zieh && ev.target.closest(".blk,[data-ende]")) ev.preventDefault(); }
function drop(ev) {
  const ziel = ev.target.closest(".blk"), ende = ev.target.closest("[data-ende]"), id = zieh; zieh = null; if (!id || (!ziel && !ende)) return; ev.preventDefault();
  s.x.abend.blocks = ziel ? A.verschiebe(s.x.abend.blocks, id, ziel.dataset.v, ziel.dataset.sec) : A.verschiebe(s.x.abend.blocks, id, null, ende.dataset.ende);
  s.sel = id; s.mode = "detail"; geaendert();
}
const HOERT = [["click", klick], ["keydown", taste], ["input", tippen], ["change", fertig], ["submit", absenden], ["dragstart", dragstart], ["dragover", dragover], ["drop", drop], ["dragend", () => { zieh = null; }]];
/** Bereich anzeigen. Liefert eine Funktion zum Aufräumen beim Verlassen. */
export function start(el) {
  app = el; for (const [n, f] of HOERT) app.addEventListener(n, f);
  const weg = (ev) => { if (schmutzig) { sichern(); ev.preventDefault(); } }; addEventListener("beforeunload", weg);
  zeichne(); if (isMac()) tue("Lade …", lade);
  return () => { sichern(); removeEventListener("beforeunload", weg); for (const [n, f] of HOERT) el.removeEventListener(n, f); app = document.createElement("div"); s.ansehen = null; };
}
