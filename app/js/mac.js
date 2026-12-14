// Brücke zur Mac-App „SQUIZZZzZ“ (app-mac/Sources/main.swift).
// Im normalen Browser gibt es sie nicht – dann liefern alle Aufrufe einen verständlichen Fehler.

const handler = () => globalThis.webkit?.messageHandlers?.sqz;

export const isMac = () => !!handler();

export function mac(cmd, args = {}) {
  const h = handler();
  if (!h) return Promise.reject(new Error("Das geht nur in der Mac-App „SQUIZZZzZ“."));
  return h.postMessage({ cmd, args });
}

/** Textdatei (z. B. .sqq) relativ zum Ordner SQUIZZZzZ lesen. */
export const readText = (path) => mac("read", { path });

const MIME = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", gif: "image/gif", webp: "image/webp", heic: "image/heic" };

/** Binärdatei (z. B. Titelbild) als Blob lesen. */
export async function readBlob(path) {
  const b64 = await mac("read", { path, base64: true });
  const bin = atob(b64), bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const ext = (path.split(".").pop() || "").toLowerCase();
  return new Blob([bytes], { type: MIME[ext] || "application/octet-stream" });
}

/** Ordnerinhalt: [{ name, dir, size }] */
export const listDir = (path) => mac("list", { path });

// ---------- Spieleordner „00 SQUIZZZzZe“ (Pfade relativ dazu, nur .json) ----------
// Ab Mac-App mit info.games === true. Gelöscht wird nie; frühere Fassungen liegen in „_Versionen“.

/** { data, sha } oder null, wenn es die Datei noch nicht gibt. */
export async function gameRead(path) {
  const r = await mac("gameRead", { path });
  return r ? { data: JSON.parse(r.text), sha: r.sha } : null;
}

/**
 * Speichern. base = sha aus gameRead, "" für eine neue Datei.
 * Liefert die neue sha. Wurde die Datei inzwischen anderswo geändert, kommt ein Fehler mit code "konflikt".
 */
export async function gameWrite(path, data, base) {
  return settled(await mac("gameWrite", { path, text: JSON.stringify(data, null, 2) + "\n", base }));
}

/** Frühere Fassungen, neueste zuerst: [{ id, size, date }] */
export async function gameVersions(path) {
  return (await mac("gameVersions", { path })).map((v) => {
    const m = v.id.match(/^(\d{4}-\d\d-\d\d)T(\d\d)-(\d\d)-(\d\d)-(\d{3})/);
    return { ...v, date: m ? new Date(`${m[1]}T${m[2]}:${m[3]}:${m[4]}.${m[5]}Z`) : null };
  });
}

/** Inhalt einer früheren Fassung. */
export const gameVersion = async (path, id) => JSON.parse(await mac("gameVersion", { path, id }));

/** Frühere Fassung zurückholen; die jetzige bleibt selbst als Fassung erhalten. */
export const gameRestore = async (path, id, base) => settled(await mac("gameRestore", { path, id, base }));

// ---------- Medien ----------
/** Adresse, unter der die Seite einen Film, Ton oder ein Bild zeigen kann (Pfad relativ zu SQUIZZZzZ). */
/** Adresse einer Datei unter SQUIZZZzZ. v (z. B. Prüfsumme): neue Adresse, wenn eine Datei unter gleichem Namen ersetzt wurde,
 *  sonst zeigt das Fenster das alte Bild aus seinem Speicher (Martin, 14.12.2026: Auflösungsbild austauschen). Die Mac-App liest nur den Pfad. */
export const mediaUrl = (path, v) => "sqz-media://datei/" + path.split("/").map(encodeURIComponent).join("/") + (v ? "?v=" + encodeURIComponent(String(v).slice(0, 16)) : "");
/** { sha, size } einer Mediendatei. */
export const mediaHash = (path) => mac("mediaHash", { path });
/** Kopie nach „00 SQUIZZZzZe“; das Original wird nur gelesen. Liefert die Prüfsumme. */
export const gameAdopt = async (from, path, base) => settled(await mac("gameAdopt", { from, path, base }));
/** Bild (Data-URL) nach „00 SQUIZZZzZe“. */
export const gameImage = async (dataUrl, path, base) => settled(await mac("gameImage", { base64: dataUrl.split(",")[1], path, base }));
/** Finder-Etikett eines Spielordners: "orange", "gruen" oder "". */
export const gameLabel = (folder, color) => mac("gameLabel", { folder, color });

function settled(r) {
  if (r.status !== "konflikt") return r.sha;
  throw Object.assign(new Error("Die Datei wurde inzwischen an anderer Stelle geändert. Bitte neu laden."), { code: "konflikt", sha: r.sha });
}
