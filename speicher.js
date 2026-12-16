// Speicher auf dem Gerät (IndexedDB). Nichts verlässt das Handy.
// teile: Angaben + kleine Vorschau, Schlüssel = feste Nummer (1, 2, 3 …). Bleibt klein, damit die Übersicht schnell lädt.
// fotos: das große Foto (ca. 1200 px) getrennt davon, wird nur bei Bedarf geladen (Bild-Paket, Sicherung).
// meta:  "naechsteNr" = nächste freie Nummer. Wird von selbst nie zurückgezählt, auch nicht nach dem Löschen
//        (nur auf ausdrücklichen Wunsch, wenn es gar keine Teile mehr gibt: nummernZuruecksetzen).
//        "eigeneWerte" = selbst eingetippte Einträge, "ordner" = eigene Ordner [{ id, name }], "meinStil" = Vorlieben.
// Am Teil: ordner = [ids] (ein Teil kann in mehreren Ordnern sein, „Mein Kleiderschrank“ = alle Teile, kein Eintrag),
//          geloescht = Zeitpunkt, wenn es im Papierkorb liegt (sonst fehlt das Feld oder ist null).
//        "outfits" = fertige Outfits [{ id, name, nrs, text, quelle: "chat"|"app"|"eigen", erstellt, geaendert, foto: true|false }].
//        Ein Foto vom fertigen Look liegt in „fotos“ unter "outfit:<id>" (groß) und "outfit-klein:<id>" (Vorschau). Die Schlüssel
//        sind Text, die der Teile Zahlen: So braucht es keinen neuen Speicherbereich und keinen Umbau der Datenbank.
//        Seit 0.50 ebenso das Foto einer Reise unter "reise:<id>" und "reise-klein:<id>".
// entwuerfe (ab DB_VERSION 2): ausgewählte Fotos, die noch nicht gespeichert sind (wartend oder erkannt), Schlüssel = id.
//        Damit nichts verloren geht, wenn das iPhone die App beim Hinzufügen vieler Fotos schließt. Kommt nicht in die Sicherung.
// Bilder liegen als ArrayBuffer statt als Blob: ältere Safari-Versionen hatten Fehler mit Blobs in IndexedDB.
// Umzug 1 → 2: nur der neue Bereich „entwuerfe“ kommt dazu, die anderen bleiben unverändert.
// dinge (ab DB_VERSION 3, seit 0.32, Wunsch 19.11.2026): Sachen aus dem Haushalt, Angaben + kleine Vorschau, Schlüssel = eigene Nummer
//        (angezeigt als H001 …, Zähler meta "naechsteDingNr", wird wie bei der Kleidung nie neu vergeben). Bewusst getrennt von „teile“:
//        So kommt ein Ding nie in Outfit-Vorschläge, in den Chat-Kleiderschrank oder in den Koffer.
// dingFotos: das große Foto eines Dings, Schlüssel = Nummer.
// Umzug 2 → 3: nur die zwei neuen Bereiche kommen dazu, die anderen bleiben unverändert.
const DB_NAME = "outfit-helfer", DB_VERSION = 3;
let dbPromise = null;
function db() {
  if (!dbPromise) dbPromise = new Promise((res, rej) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const d = req.result;
      if (!d.objectStoreNames.contains("teile")) d.createObjectStore("teile", { keyPath: "nr" });
      if (!d.objectStoreNames.contains("fotos")) d.createObjectStore("fotos");
      if (!d.objectStoreNames.contains("meta")) d.createObjectStore("meta");
      if (!d.objectStoreNames.contains("entwuerfe")) d.createObjectStore("entwuerfe", { keyPath: "id" });
      if (!d.objectStoreNames.contains("dinge")) d.createObjectStore("dinge", { keyPath: "nr" });
      if (!d.objectStoreNames.contains("dingFotos")) d.createObjectStore("dingFotos");
    };
    req.onsuccess = () => {
      const d = req.result;
      // Will eine neuere Version der App umziehen, gibt diese hier die Datenbank frei (sonst wartet die neue ewig).
      // Schließt das iPhone die Verbindung (z. B. lange im Hintergrund), wird beim nächsten Zugriff neu geöffnet (seit 0.25).
      d.onversionchange = () => { d.close(); if (dbPromise === offen) dbPromise = null; };
      d.onclose = () => { if (dbPromise === offen) dbPromise = null; };
      res(d);
    };
    req.onerror = () => { if (dbPromise === offen) dbPromise = null; rej(req.error); };
  });
  const offen = dbPromise;
  return dbPromise;
}
// Lese- oder Schreibvorgang beginnen. Ist die Verbindung inzwischen zu (das meldet Safari nicht immer), einmal neu öffnen.
// Jeder Schreibvorgang zählt „stand“ hoch: Damit weiß allItems, ob die gemerkte Liste noch stimmt.
let stand = 0;
async function bereich(namen, art = "readonly") {
  let tx;
  try { tx = (await db()).transaction(namen, art); }
  catch (e) {
    if (e?.name !== "InvalidStateError") throw e;
    dbPromise = null; tx = (await db()).transaction(namen, art);
  }
  if (art === "readwrite") { stand++; const fertig = () => { stand++; }; tx.addEventListener("complete", fertig); tx.addEventListener("abort", fertig); tx.addEventListener("error", fertig); }
  return tx;
}
// Fehler einer einzelnen Anfrage stehen in e.target.error, tx.error ist in dem Moment oft noch leer
const done = tx => new Promise((res, rej) => {
  const fail = e => rej(e?.target?.error || tx.error || new Error("Speichern abgebrochen"));
  tx.oncomplete = () => res(); tx.onerror = fail; tx.onabort = fail;
});
const request = req => new Promise((res, rej) => { req.onsuccess = () => res(req.result); req.onerror = () => rej(req.error); });
const toBlob = buf => new Blob([buf], { type: "image/jpeg" });

// Neues Teil speichern: Nummer vergeben, Angaben und Foto in EINEM Schritt schreiben, dabei den Entwurf (falls angegeben) löschen.
// Klappt etwas nicht, wird nichts gespeichert und die Nummer nicht verbraucht.
export async function addItem({ foto, vorschau, ...angaben }, entwurfId = null) {
  // Erst umwandeln, dann schreiben: während einer Transaktion darf nicht auf anderes gewartet werden
  const [fotoBuf, vorschauBuf] = await Promise.all([foto.arrayBuffer(), vorschau.arrayBuffer()]);
  const tx = await bereich(["teile", "fotos", "meta", "entwuerfe"], "readwrite");
  const meta = tx.objectStore("meta");
  let nr;
  meta.get("naechsteNr").onsuccess = e => {
    nr = e.target.result || 1;
    meta.put(nr + 1, "naechsteNr");
    tx.objectStore("teile").add({ ...angaben, vorschau: vorschauBuf, nr, erstellt: new Date().toISOString() });
    tx.objectStore("fotos").add(fotoBuf, nr);
  };
  if (entwurfId != null) tx.objectStore("entwuerfe").delete(entwurfId);
  await done(tx);
  return nr;
}
// Entwürfe: { id, datei?, dateiTyp?, hash?, foto?, vorschau?, r?, wahl?, ordner?, doppeltOk? }
// datei = Original-Foto, solange es noch nicht erkannt ist; danach foto/vorschau (verkleinert) und r = Ergebnis der KI.
// Bilder kommen als Blob herein und gehen als Blob heraus, gespeichert werden ArrayBuffer (siehe oben).
const BILDER = ["datei", "foto", "vorschau"];
export async function entwurfSpeichern(e) {
  const bufs = await Promise.all(BILDER.map(k => e[k] ? e[k].arrayBuffer() : null));
  const rec = { ...e };
  BILDER.forEach((k, i) => { if (bufs[i]) rec[k] = bufs[i]; else delete rec[k]; });
  const tx = await bereich("entwuerfe", "readwrite");
  tx.objectStore("entwuerfe").put(rec);
  await done(tx);
}
// Kleine Änderungen (Auswahl, Ordner …) ohne die Bilder neu zu schicken; gibt es den Entwurf nicht mehr, passiert nichts
export async function entwurfAendern(id, felder) {
  const tx = await bereich("entwuerfe", "readwrite"), E = tx.objectStore("entwuerfe");
  E.get(id).onsuccess = ev => { if (ev.target.result) E.put({ ...ev.target.result, ...felder }); };
  await done(tx);
}
export async function entwurfLoeschen(id) {
  const tx = await bereich("entwuerfe", "readwrite");
  tx.objectStore("entwuerfe").delete(id);
  await done(tx);
}
// Nur die Nummern (ids) der Entwürfe, in der Reihenfolge, in der die Fotos ausgewählt wurden. Seit 0.25 (Durchsicht 11.11.2026):
// Vorher kamen beim Start alle Originalfotos auf einmal in den Speicher, und das iPhone konnte die App gleich wieder schließen.
export async function entwurfIds() {
  return request((await bereich("entwuerfe")).objectStore("entwuerfe").getAllKeys());
}
// Einen Entwurf mit seinen Bildern (als Blob) oder null, erst wenn er an der Reihe ist
export async function entwurfLaden(id) {
  const e = await request((await bereich("entwuerfe")).objectStore("entwuerfe").get(id));
  return e ? { ...e, datei: e.datei ? new Blob([e.datei], { type: e.dateiTyp || "image/jpeg" }) : null,
    foto: e.foto ? toBlob(e.foto) : null, vorschau: e.vorschau ? toBlob(e.vorschau) : null } : null;
}
// Alle Teile mit Vorschau (als Blob), ohne die großen Fotos.
// Seit 0.25 gemerkt, bis etwas gespeichert wird: Jede Ansicht fragt danach, bei 300 Teilen dauerte das jedes Mal spürbar.
// Die Teile sind dann bei mehreren Anzeigen dieselben Objekte – sie dürfen darum nirgends verändert werden.
let gemerkt = null;
export async function allItems() {
  if (gemerkt && gemerkt.stand === stand) return [...gemerkt.items];
  const beginn = stand;
  const items = (await request((await bereich("teile")).objectStore("teile").getAll())).map(t => ({ ...t, vorschau: toBlob(t.vorschau) }));
  if (beginn === stand) gemerkt = { stand: beginn, items };
  return [...items];
}
// Ein Teil mit Vorschau (als Blob) oder null
export async function getItem(nr) {
  const t = await request((await bereich("teile")).objectStore("teile").get(nr));
  return t ? { ...t, vorschau: toBlob(t.vorschau) } : null;
}
// Angaben von Teilen ändern: [{ nr, ...geänderte Felder }], alles in EINEM Schritt. Vorschau und Nummer bleiben.
// „geaendert“ = Zeitpunkt, damit die App sagen kann, was seit der letzten Sicherung anders ist.
export async function updateItems(changes) {
  const tx = await bereich("teile", "readwrite"), teile = tx.objectStore("teile"), jetzt = new Date().toISOString();
  for (const { nr, ...felder } of changes) {
    teile.get(nr).onsuccess = e => { if (e.target.result) teile.put({ ...e.target.result, ...felder, geaendert: jetzt }); };
  }
  await done(tx);
}
export const updateItem = (nr, felder) => updateItems([{ nr, ...felder }]);
// Alle Teile in EINEM Schritt durchgehen: fn(teil) gibt das geänderte Teil zurück oder null (dann bleibt es, wie es ist)
export async function updateAll(fn) {
  const tx = await bereich("teile", "readwrite"), teile = tx.objectStore("teile");
  teile.getAll().onsuccess = e => { for (const t of e.target.result) { const neu = fn(t); if (neu) teile.put(neu); } };
  await done(tx);
}
// Papierkorb: Teil bleibt mit Nummer, Angaben und Ordnern gespeichert und kann zurückgeholt werden
export const trashItem = nr => updateItem(nr, { geloescht: new Date().toISOString() });
export const restoreItem = nr => updateItem(nr, { geloescht: null });
// Endgültig löschen (Papierkorb leeren oder nach 30 Tagen). Die Nummer wird trotzdem nie wieder vergeben.
export async function purgeItems(nrs) {
  if (!nrs.length) return;
  const tx = await bereich(["teile", "fotos"], "readwrite");
  for (const nr of nrs) { tx.objectStore("teile").delete(nr); tx.objectStore("fotos").delete(nr); }
  await done(tx);
}
/* ---------- Sachen im Haushalt (seit 0.32) ----------
   Wie bei den Teilen: Angaben + Vorschau in „dinge“, das große Foto in „dingFotos“, beides in EINEM Schritt geschrieben.
   Am Ding: nr, erstellt, geaendert, vorschau, geloescht (Papierkorb) und die Angaben (haushalt.js). */
export async function addDing({ foto, vorschau, ...angaben }) {
  const [fotoBuf, vorschauBuf] = await Promise.all([foto.arrayBuffer(), vorschau.arrayBuffer()]);
  const tx = await bereich(["dinge", "dingFotos", "meta"], "readwrite");
  const meta = tx.objectStore("meta");
  let nr;
  meta.get("naechsteDingNr").onsuccess = e => {
    nr = e.target.result || 1;
    meta.put(nr + 1, "naechsteDingNr");
    const jetzt = new Date().toISOString();
    tx.objectStore("dinge").add({ ...angaben, vorschau: vorschauBuf, nr, erstellt: jetzt, geaendert: jetzt });
    tx.objectStore("dingFotos").add(fotoBuf, nr);
  };
  await done(tx);
  return nr;
}
// Alle Dinge mit Vorschau (als Blob), gemerkt bis zum nächsten Schreiben (wie allItems: die Objekte nie verändern, immer kopieren)
let dingeGemerkt = null;
export async function allDinge() {
  if (dingeGemerkt && dingeGemerkt.stand === stand) return [...dingeGemerkt.dinge];
  const beginn = stand;
  const dinge = (await request((await bereich("dinge")).objectStore("dinge").getAll())).map(d => ({ ...d, vorschau: toBlob(d.vorschau) }));
  if (beginn === stand) dingeGemerkt = { stand: beginn, dinge };
  return [...dinge];
}
export async function getDing(nr) {
  const d = await request((await bereich("dinge")).objectStore("dinge").get(nr));
  return d ? { ...d, vorschau: toBlob(d.vorschau) } : null;
}
export async function getDingFoto(nr) {
  const buf = await request((await bereich("dingFotos")).objectStore("dingFotos").get(nr));
  return buf ? toBlob(buf) : null;
}
// [{ nr, ...geänderte Felder }] in EINEM Schritt; „geaendert“ für „Seit deiner letzten Sicherung …“
export async function updateDinge(changes) {
  const tx = await bereich("dinge", "readwrite"), D = tx.objectStore("dinge"), jetzt = new Date().toISOString();
  for (const { nr, ...felder } of changes) {
    D.get(nr).onsuccess = e => { if (e.target.result) D.put({ ...e.target.result, ...felder, geaendert: jetzt }); };
  }
  await done(tx);
}
export const updateDing = (nr, felder) => updateDinge([{ nr, ...felder }]);
// Endgültig löschen (Papierkorb leeren oder nach 30 Tagen). Die Nummer wird nie wieder vergeben.
export async function purgeDinge(nrs) {
  if (!nrs.length) return;
  const tx = await bereich(["dinge", "dingFotos"], "readwrite");
  for (const nr of nrs) { tx.objectStore("dinge").delete(nr); tx.objectStore("dingFotos").delete(nr); }
  await done(tx);
}
// „H012“
export const dingNrText = nr => "H" + nrText(nr);

// „Mein Stil“: was sie gern trägt (sehr persönlich, bleibt nur auf dem Gerät und in ihrer eigenen Sicherung)
export async function getStil() {
  return (await request((await bereich("meta")).objectStore("meta").get("meinStil"))) || {};
}
export async function setStil(stil) {
  const tx = await bereich("meta", "readwrite");
  tx.objectStore("meta").put(stil, "meinStil");
  await done(tx);
}
// Eigene Ordner [{ id, name }]
export async function getFolders() {
  return (await request((await bereich("meta")).objectStore("meta").get("ordner"))) || [];
}
// „sonstGeaendert“ = wann zuletzt Ordner oder eigene Knöpfe geändert wurden (für „Seit deiner letzten Sicherung …“)
const merken = meta => meta.put(new Date().toISOString(), "sonstGeaendert");
export async function setFolders(folders) {
  const tx = await bereich("meta", "readwrite");
  tx.objectStore("meta").put(folders, "ordner"); merken(tx.objectStore("meta"));
  await done(tx);
}
// Ordner löschen: nur der Ordner verschwindet, die Teile bleiben (auch im Papierkorb wird er bei ihnen ausgetragen)
export async function deleteFolder(id) {
  const tx = await bereich(["teile", "meta"], "readwrite"), teile = tx.objectStore("teile"), meta = tx.objectStore("meta");
  teile.getAll().onsuccess = e => {
    for (const t of e.target.result) if (t.ordner?.includes(id)) teile.put({ ...t, ordner: t.ordner.filter(o => o !== id) });
  };
  meta.get("ordner").onsuccess = e => meta.put((e.target.result || []).filter(f => f.id !== id), "ordner");
  merken(meta);
  await done(tx);
}
// Welche Teile in einem Ordner liegen (Auswahl „Teile auswählen“): nrs = alle Nummern, die drin sein sollen.
// Teile im Papierkorb bleiben, wie sie sind: Sie stehen nicht zur Auswahl und kommen beim Wiederherstellen mit ihren Ordnern zurück.
export async function setFolderItems(id, nrs) {
  const tx = await bereich("teile", "readwrite"), teile = tx.objectStore("teile");
  teile.getAll().onsuccess = e => {
    for (const t of e.target.result) {
      if (t.geloescht) continue;
      const drin = !!t.ordner?.includes(id), soll = nrs.has(t.nr);
      if (drin !== soll) teile.put({ ...t, ordner: soll ? [...(t.ordner || []), id] : t.ordner.filter(o => o !== id), geaendert: new Date().toISOString() });
    }
  };
  await done(tx);
}
// Nummern wieder bei 001 beginnen. Geht nur, wenn es gar keine Teile mehr gibt, auch nicht im Papierkorb: Das wird im selben
// Schritt geprüft, in dem die Nummer zurückgesetzt wird. Gibt true zurück, wenn es geklappt hat.
// „letzteSicherung“ und die fertigen Outfits fallen weg, weil ihre Nummern sonst mit den neuen Teilen verwechselt würden.
export async function nummernZuruecksetzen() {
  const tx = await bereich(["teile", "fotos", "meta"], "readwrite");
  let ok = false;
  tx.objectStore("teile").count().onsuccess = e => {
    if (e.target.result !== 0) return;
    // Auch die Fotos der fertigen Outfits. Die Fotos der Reisen (seit 0.50) bleiben, die Reisen selbst bleiben ja auch.
    const F = tx.objectStore("fotos");
    F.getAllKeys().onsuccess = k => { for (const key of k.target.result) if (!(typeof key === "string" && key.startsWith("reise"))) F.delete(key); };
    tx.objectStore("meta").put(1, "naechsteNr");
    tx.objectStore("meta").delete("letzteSicherung");
    tx.objectStore("meta").delete("outfits");
    ok = true;
  };
  await done(tx);
  return ok;
}
// Großes Foto eines Teils (als Blob) oder null
export async function getPhoto(nr) {
  const buf = await request((await bereich("fotos")).objectStore("fotos").get(nr));
  return buf ? toBlob(buf) : null;
}
// Fertige Outfits (neueste zuerst)
export async function getOutfits() {
  return (await request((await bereich("meta")).objectStore("meta").get("outfits"))) || [];
}
const lookSchluessel = (id, klein = false) => (klein ? "outfit-klein:" : "outfit:") + id;
// Outfit neu anlegen oder ändern (gleiche id), in EINEM Schritt mit seinem Foto.
// foto: { gross, klein } (ArrayBuffer) = Foto setzen, null = Foto entfernen, weglassen = Foto bleibt, wie es ist
export async function saveOutfit(o, foto) {
  const tx = await bereich(["meta", "fotos"], "readwrite"), M = tx.objectStore("meta"), F = tx.objectStore("fotos");
  const neu = { ...o, geaendert: new Date().toISOString() };
  if (foto) { F.put(foto.gross, lookSchluessel(o.id)); F.put(foto.klein, lookSchluessel(o.id, true)); neu.foto = true; }
  else if (foto === null) { F.delete(lookSchluessel(o.id)); F.delete(lookSchluessel(o.id, true)); neu.foto = false; }
  M.get("outfits").onsuccess = e => {
    const alle = e.target.result || [];
    M.put(alle.some(x => x.id === o.id) ? alle.map(x => x.id === o.id ? neu : x) : [neu, ...alle], "outfits");
  };
  merken(M);
  await done(tx);
  return neu;
}
export async function deleteOutfit(id) {
  const tx = await bereich(["meta", "fotos"], "readwrite"), M = tx.objectStore("meta");
  M.get("outfits").onsuccess = e => M.put((e.target.result || []).filter(x => x.id !== id), "outfits");
  tx.objectStore("fotos").delete(lookSchluessel(id)); tx.objectStore("fotos").delete(lookSchluessel(id, true));
  merken(M);
  await done(tx);
}
// Foto vom Look (als Blob) oder null
export async function getLookFoto(id, klein = false) {
  const buf = await request((await bereich("fotos")).objectStore("fotos").get(lookSchluessel(id, klein)));
  return buf ? toBlob(buf) : null;
}
// Foto einer Reise (seit 0.50, Idee vom 16.12.2026): wie beim Look unter "reise:<id>" (groß) und "reise-klein:<id>" (Vorschau) in „fotos“.
// Ob eine Reise ein Foto hat, steht an der Reise selbst (foto: true), die liegt in meta „reisen“ (koffer.js).
const reiseSchluessel = (id, klein = false) => (klein ? "reise-klein:" : "reise:") + id;
// foto: { gross, klein } (ArrayBuffer) = setzen, null = entfernen
export async function setReiseFoto(id, foto) {
  const tx = await bereich("fotos", "readwrite"), F = tx.objectStore("fotos");
  if (foto) { F.put(foto.gross, reiseSchluessel(id)); F.put(foto.klein, reiseSchluessel(id, true)); }
  else { F.delete(reiseSchluessel(id)); F.delete(reiseSchluessel(id, true)); }
  await done(tx);
}
export async function getReiseFoto(id, klein = false) {
  const buf = await request((await bereich("fotos")).objectStore("fotos").get(reiseSchluessel(id, klein)));
  return buf ? toBlob(buf) : null;
}
// „Als neue Reise kopieren“: das Foto kommt mit
export async function reiseFotoKopieren(von, nach) {
  const tx = await bereich("fotos", "readwrite"), F = tx.objectStore("fotos");
  for (const klein of [false, true]) F.get(reiseSchluessel(von, klein)).onsuccess = e => { if (e.target.result) F.put(e.target.result, reiseSchluessel(nach, klein)); };
  await done(tx);
}
// Selbst eingetippte Einträge („Andere …“), pro Merkmal eine Liste: { Art: [{ wert, gruppe }], Farbe: [{ wert }], … }
// Liegen am selben Ort wie die Teile und kommen später mit in die Sicherung.
export async function getCustom() {
  return (await request((await bereich("meta")).objectStore("meta").get("eigeneWerte"))) || {};
}
export async function setCustom(custom) {
  const tx = await bereich("meta", "readwrite");
  tx.objectStore("meta").put(custom, "eigeneWerte"); merken(tx.objectStore("meta"));
  await done(tx);
}
// Einzelne Einträge in meta, z. B. "naechsteNr", "letzteSicherung" = { zeit, nrs } (was in der letzten ZIP war), "sonstGeaendert"
export async function getMeta(key) {
  return request((await bereich("meta")).objectStore("meta").get(key));
}
export async function setMeta(key, value) {
  const tx = await bereich("meta", "readwrite");
  tx.objectStore("meta").put(value, key);
  await done(tx);
}
// „Sicherung laden“: alles durch den Stand der Sicherung ersetzen, in EINEM Schritt.
// Klappt etwas nicht, bleibt der bisherige Stand komplett erhalten.
// teile: fertige Einträge (mit vorschau als ArrayBuffer), fotos: Map nr → ArrayBuffer (dazu die Fotos der Outfits unter
// "outfit:<id>" / "outfit-klein:<id>"), meta: { Schlüssel: Wert }. Seit 0.32 auch dinge (mit vorschau als ArrayBuffer) und
// dingFotos (Map nr → ArrayBuffer): Der Haushalt wird mit ersetzt (eine Sicherung ohne Haushalt leert ihn).
export async function replaceAll({ teile, fotos, meta, dinge = [], dingFotos = new Map() }) {
  const tx = await bereich(["teile", "fotos", "meta", "dinge", "dingFotos"], "readwrite");
  const T = tx.objectStore("teile"), F = tx.objectStore("fotos"), M = tx.objectStore("meta"), fertig = done(tx);
  const D = tx.objectStore("dinge"), DF = tx.objectStore("dingFotos");
  // Scheitert ein Eintrag sofort (z. B. ein Wert, den der Speicher nicht annimmt), muss der ganze Schritt abgebrochen werden.
  // Sonst wäre schon alles geleert und nur zum Teil neu geschrieben (Durchsicht 11.11.2026: aus 300 Teilen wurde 1).
  try {
    T.clear(); F.clear(); M.clear(); D.clear(); DF.clear();
    for (const t of teile) T.put(t);
    for (const [nr, buf] of fotos) F.put(buf, nr);
    for (const d of dinge) D.put(d);
    for (const [nr, buf] of dingFotos) DF.put(buf, nr);
    for (const [k, v] of Object.entries(meta)) if (v != null) M.put(v, k);
  } catch (e) {
    try { tx.abort(); } catch {}
    await fertig.catch(() => {});
    throw e;
  }
  await fertig;
}
// Browser bitten, die Daten nicht beim Aufräumen zu löschen (Safari entscheidet selbst, ob er zustimmt)
export async function askPersist() {
  try { return navigator.storage?.persist ? await navigator.storage.persist() : false; } catch { return false; }
}
// Dreistellig mit führenden Nullen: 1 → "001"
export const nrText = nr => String(nr).padStart(3, "0");
