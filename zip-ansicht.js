// Etappe 1e: Sicherung als ZIP-Datei speichern und laden („Sicherung vom TT.MM.JJJJ Outfit Helfer.zip“).
// Inhalt: Fotos als „012 - T-Shirt braun.jpg“, Vorschaubilder, Fotos der fertigen Outfits unter „Outfits/“, angaben.json
// (Teile, Ordner, Mein Stil, eigene Knöpfe, fertige Outfits, nächste Nummer, seit 0.21 was der Chat kennt) und „Lies mich.txt“.
// Teile im Papierkorb kommen nicht mit. Verkaufte Teile (seit 0.26) kommen mit, 30 Tage nach dem Verkauf nur noch mit der kleinen Vorschau als Foto.
// Laden ERSETZT alles. Die Datei kann von irgendwoher stammen, darum wird sie misstrauisch gelesen: nur erwartete Dateien,
// Grenzen für Größe und Anzahl, jede Angabe geprüft (nur bekannte Felder, Längen gekürzt), Fotos neu gezeichnet.
// Erst wenn alles geprüft ist, kommt die Rückfrage – mit dem, was wirklich übernommen wird und was verloren ginge.
// Dateiname bewusst ohne „sicherung“ (die private Sperrliste würde die Datei sonst nicht hochladen).
import { zipErstellen, zipLesen } from "./zip-format.js?v=2";
import { allItems, getPhoto, getFolders, getStil, getCustom, getMeta, setMeta, getOutfits, getLookFoto, getReiseFoto, replaceAll, askPersist, nrText, allDinge, getDingFoto, dingNrText } from "./speicher.js?v=13";
import { el, fill, toast, fehlerToast, fehlerText, clean, cleanText, teilAngleichen, mitInfo, ZUSTAENDE, mobil, datumText, mitWachSperre } from "./ui.js?v=23";
import { stilAktuell, STIL_ABSCHNITTE, MODI } from "./stil.js?v=24";
import { GROUPS, GROUP_OF, loadImage, alsJpg } from "./ki.js?v=9";
import { kleiderschrankSchritt } from "./chatgpt.js?v=29";
import { VERKAUF_STUFEN, preisPruefen, plattformPruefen, tageSeit } from "./verkauf.js?v=10";
import { reisenPruefen } from "./koffer.js?v=19";
import { dingPruefen } from "./haushalt.js?v=15";
import { kistenPruefen } from "./umzug.js?v=15";
import { wunschPruefen } from "./wunsch.js?v=3";
import { verliehenPruefen, verlaufPruefen } from "./verleihen.js?v=7";

const APP = "Outfit-Helfer", FORMAT = 1, TAG = 24 * 3600 * 1000, ERINNERN_TAGE = 14, ERINNERN_NEU = 6;
// Verkaufte Teile kommen erst nach so vielen Tagen nur noch mit kleinem Foto in die Sicherung (vorher kann noch etwas zurückkommen)
const KLEIN_NACH_TAGEN = 30;
// Die ZIP wird Stück für Stück gelesen, darum darf sie groß sein; gehalten werden nur die neu gezeichneten Fotos
// Pro Teil Foto + Vorschau, pro Outfit ein Foto; ein Mac legt je Datei noch eine „._“-Datei dazu
// Seit 0.32 dazu pro Ding im Haushalt Foto + Vorschau
// Seit 0.50 dazu pro Reise ein Foto (höchstens 30 Reisen)
const MAX_ZIP = 2e9, MAX_TEILE = 3000, MAX_OUTFITS = 1000, MAX_DINGE = 3000, MAX_REISE_FOTOS = 30;
const MAX_EINTRAEGE = 4 * MAX_TEILE + 2 * MAX_OUTFITS + 4 * MAX_DINGE + 2 * MAX_REISE_FOTOS + 100;
const utf8 = s => new TextEncoder().encode(s);
const mb = n => (n / 1e6).toFixed(n < 10e6 ? 1 : 0).replace(".", ",") + " MB";
const anzahl = n => `${n} ${n === 1 ? "Teil" : "Teile"}`;
// „Nr. 003, 004 und 3 weitere“
const nummern = (nrs, max = 12) => nrs.slice(0, max).map(nrText).join(", ") + (nrs.length > max ? ` und ${nrs.length - max} weitere` : "");
// Dateiname eines Fotos: Nummer vorn, nur Buchstaben, Ziffern und wenige Zeichen, die iPhone-Dateinamen vertragen
const ohneSonderzeichen = s => s.replace(/[^\p{L}\p{N} .,+&()'-]/gu, " ").replace(/\s+/g, " ").trim();
const fotoName = t => `${nrText(t.nr)} - ${ohneSonderzeichen(`${t.art} ${(t.farben || []).join(" ").toLowerCase()}`).slice(0, 60).trim() || "Teil"}.jpg`;
const vorschauName = nr => `Vorschaubilder/${nrText(nr)}.jpg`;
// Sachen im Haushalt (seit 0.32) im eigenen Ordner: „Haushalt/H012 - Wasserkocher.jpg“
const dingFotoName = d => `Haushalt/${dingNrText(d.nr)} - ${ohneSonderzeichen(d.name || d.kategorie || "").slice(0, 60).trim() || "Ding"}.jpg`;
const dingVorschauName = nr => `Haushalt/Vorschaubilder/${dingNrText(nr)}.jpg`;
const dingAnzahl = n => `${n} ${n === 1 ? "Ding" : "Dinge"} im Haushalt`;
const dingNummern = (nrs, max = 12) => nrs.slice(0, max).map(dingNrText).join(", ") + (nrs.length > max ? ` und ${nrs.length - max} weitere` : "");
// „Outfits/03 - Modern Smart Casual.jpg“ (Zähler vorn, damit gleiche Namen sich nicht überschreiben)
const lookName = (o, i) => `Outfits/${String(i + 1).padStart(2, "0")} - ${ohneSonderzeichen(o.name).slice(0, 50).trim() || "Outfit"}.jpg`;
// Fotos der Reisen (seit 0.50): „Reisen/01 - Kreta Sommer 2026.jpg“
const reiseFotoName = (r, i) => `Reisen/${String(i + 1).padStart(2, "0")} - ${ohneSonderzeichen(r.name || "").slice(0, 50).trim() || "Reise"}.jpg`;
const LIES_MICH = "Sicherung des Outfit-Helfers\r\n\r\n" +
  "Zum Wiederherstellen: App öffnen, auf der Startseite unten „💾 Sicherung“ antippen, dann „Sicherung auswählen …“ und diese ZIP-Datei wählen. Entpacken ist nicht nötig.\r\n\r\n" +
  "Die Fotos heißen nach ihrer Nummer (z. B. „012 - T-Shirt braun.jpg“). Im Ordner „Outfits“ liegen die Fotos deiner fertigen Outfits, im Ordner „Reisen“ die Fotos deiner Reisen, im Ordner „Haushalt“ die Fotos deiner Sachen im Haushalt (z. B. „H012 - Wasserkocher.jpg“). In angaben.json stehen alle Angaben, Ordner, „Mein Stil“, fertige Outfits, Reisen (Koffer, To-dos, Orte), Umzugskisten, die Wunschliste und eigene Knöpfe.\r\n\r\n" +
  "Verkaufte Teile sind auch dabei, damit deine Übersicht „Verkauft“ erhalten bleibt. 30 Tage nach dem Verkauf nur noch mit einem kleinen Foto.\r\n\r\n" +
  "Die Datei enthält persönliche Fotos und Angaben. Nur an Menschen weitergeben, die das sehen dürfen.\r\n";

// Bild-Vektor (Float32Array) ↔ Text für angaben.json
const zuB64 = f => { const u = new Uint8Array(f.buffer, f.byteOffset, f.byteLength); let s = ""; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s); };
function vonB64(s) {
  if (typeof s !== "string" || s.length > 20000) return null;
  try {
    const u = Uint8Array.from(atob(s), c => c.charCodeAt(0));
    if (u.length % 4) return null;
    const f = new Float32Array(u.buffer);
    if (f.length < 64 || f.length > 4096 || !f.every(Number.isFinite)) return null;
    const l = Math.hypot(...f); return l ? f.map(x => x / l) : null;
  } catch { return null; }
}

/* ---------- Stand: Was ist seit der letzten Sicherung anders? ---------- */
// letzte = meta "letzteSicherung" = { zeit, nrs, dingNrs } (welche Teile und seit 0.32 welche Dinge in der letzten ZIP waren),
// sonst = meta "sonstGeaendert" (wann zuletzt Ordner, Outfits, eigene Knöpfe oder seit 0.31 Reisen geändert wurden),
// dinge = Sachen im Haushalt (seit 0.32; eine Sicherung von vorher kennt keine, dann zählen alle als neu)
export function zipStand(items, letzte, stil, sonst, dinge = []) {
  const da = items.filter(t => !t.geloescht), dingDa = dinge.filter(d => !d.geloescht);
  if (!letzte) return { nie: true, leer: !items.length && !dinge.length, aenderungen: [] };
  const drin = new Set(letzte.nrs), jetzt = new Set(da.map(t => t.nr));
  const neu = da.filter(t => !drin.has(t.nr)).length, weg = letzte.nrs.filter(n => !jetzt.has(n)).length;
  // Seit 0.26: Verkaufte Teile kommen mit in die Sicherung und heißen hier „verkauft“ statt „geändert“
  const seitdemVerkauft = t => t.verkauf === "verkauft" && t.verkauftAm > letzte.zeit;
  const dAlt = Array.isArray(letzte.dingNrs) ? letzte.dingNrs : [], dDrin = new Set(dAlt), dJetzt = new Set(dingDa.map(d => d.nr));
  const verkauft = da.filter(t => drin.has(t.nr) && seitdemVerkauft(t)).length + dingDa.filter(d => dDrin.has(d.nr) && seitdemVerkauft(d)).length;
  const geaendert = da.filter(t => drin.has(t.nr) && t.geaendert > letzte.zeit && !seitdemVerkauft(t)).length;
  const dNeu = dingDa.filter(d => !dDrin.has(d.nr)).length, dWeg = dAlt.filter(n => !dJetzt.has(n)).length;
  const dGeaendert = dingDa.filter(d => dDrin.has(d.nr) && d.geaendert > letzte.zeit && !seitdemVerkauft(d)).length;
  const aenderungen = [neu && `${neu} ${neu === 1 ? "neues Teil" : "neue Teile"}`, weg && `${weg} gelöscht`, verkauft && `${verkauft} verkauft`, geaendert && `${geaendert} geändert`,
    dNeu && `${dNeu} ${dNeu === 1 ? "neues Ding" : "neue Dinge"} im Haushalt`, dWeg && `${dWeg} ${dWeg === 1 ? "Ding" : "Dinge"} im Haushalt gelöscht`,
    dGeaendert && `${dGeaendert} ${dGeaendert === 1 ? "Ding" : "Dinge"} im Haushalt geändert`,
    stil?.geaendert > letzte.zeit && "„Mein Stil“ geändert", sonst > letzte.zeit && "Ordner, Outfits, Reisen, Listen oder eigene Knöpfe geändert"].filter(Boolean);
  // Nach Kalendertagen zählen: Eine Sicherung von gestern Abend ist heute früh „gestern“, auch wenn keine 24 Stunden vergangen sind
  const tagAnfang = d => new Date(d).setHours(0, 0, 0, 0);
  const tage = Math.max(0, Math.round((tagAnfang(Date.now()) - tagAnfang(letzte.zeit)) / TAG));
  return { nie: false, tage, neu: neu + dNeu, datum: datumText(new Date(letzte.zeit)), aenderungen };
}
const tageText = n => n === 0 ? "heute" : n === 1 ? "gestern" : `vor ${n} Tagen`;
// Fällig: noch nie gesichert (und es gibt Teile), die letzte Sicherung ist über 14 Tage alt und seitdem hat sich etwas geändert,
// oder (seit 0.27, Wunsch 18.11.2026) seitdem sind schon 6 neue Teile dazugekommen – egal, wie lange die Sicherung her ist
const faellig = s => !s.leer && (s.nie || (s.aenderungen.length > 0 && s.tage >= ERINNERN_TAGE) || s.neu >= ERINNERN_NEU);
// Startseite oben, nur wenn etwas zu tun ist: Sicherung fällig, oder leerer Kleiderschrank („Sicherung laden?“). Sonst null.
// leerZeigen = false (seit 0.45): „Sicherung laden?“ bei leerer App bietet dann der Willkommens-Kasten an (tour.js)
export function zipHinweis(items, letzte, stil, sonst, oeffnen, dinge = [], leerZeigen = true) {
  const s = zipStand(items, letzte, stil, sonst, dinge);
  if (s.nie && s.leer && leerZeigen) return el("div", { class: "panel hinweis" }, el("strong", {}, "Neues Handy oder App neu eingerichtet?"),
    el("p", {}, "Wenn du eine Sicherung hast, holst du damit deinen ganzen Kleiderschrank zurück."),
    el("button", { type: "button", class: "btn", onclick: oeffnen }, "Sicherung laden"));
  if (!faellig(s)) return null;
  const text = s.nie ? "Noch keine Sicherung. Geht das Handy kaputt oder räumt Safari den Speicher auf, wären sonst alle Teile weg."
    : `Letzte Sicherung ${tageText(s.tage)} (${s.datum}). Seitdem: ${s.aenderungen.join(", ")}.`;
  return el("div", { class: "panel hinweis" }, el("strong", {}, "💾 Zeit für eine Sicherung"), el("p", {}, text),
    el("div", { class: "actions" }, el("button", { type: "button", class: "btn primary", onclick: oeffnen }, "Jetzt sichern")));
}
// Kurzer Stand für die kleine Kachel „Sicherung“: { text, faellig }
export function zipKurz(items, letzte, stil, sonst, dinge = []) {
  const s = zipStand(items, letzte, stil, sonst, dinge);
  const text = s.nie ? "noch keine" : s.aenderungen.length ? tageText(s.tage) : `${tageText(s.tage)} ✓`;
  return { text, faellig: faellig(s) };
}

/* ---------- Sicherung erstellen ---------- */
async function erstellen(fortschritt) {
  const [alle, ordner, stil, eigene, naechste, outfits, chat, reisen] = await Promise.all([allItems(), getFolders(), getStil(), getCustom(), getMeta("naechsteNr"), getOutfits(),
    getMeta("chatgptStand").catch(() => null), getMeta("reisen").catch(() => null)]);
  const teile = alle.filter(t => !t.geloescht).sort((a, b) => a.nr - b.nr), dateien = [], angaben = [];
  for (const [i, t] of teile.entries()) {
    fortschritt(`Fotos sammeln: ${i + 1} von ${teile.length} …`);
    // Fehlt das große Foto (sollte nie passieren), wenigstens die Vorschau mitnehmen, damit das Teil nicht verloren geht.
    // Verkaufte Teile (seit 0.26) nur mit der kleinen Vorschau: Für die Übersicht reicht sie, und die Sicherung wächst nicht mit jedem Verkauf.
    // Seit 0.27 erst 30 Tage nach dem Verkauf: Kommt ein Teil zurück („Doch nicht verkauft“), hat es nach dem Laden sonst nur noch das kleine Foto.
    const klein = t.verkauf === "verkauft" && tageSeit(t.verkauftAm) >= KLEIN_NACH_TAGEN;
    const foto = (klein ? null : await getPhoto(t.nr)) || t.vorschau, name = fotoName(t);
    dateien.push({ name, data: foto }, { name: vorschauName(t.nr), data: t.vorschau });
    const { vorschau, vektor, geloescht, ...rest } = t;
    angaben.push({ ...rest, foto: name, vorschau: vorschauName(t.nr), vektor: vektor ? zuB64(vektor) : null });
  }
  // Fertige Outfits mit ihrem Foto vom Look (nur das große; die Vorschau entsteht beim Laden neu)
  const outfitAngaben = [];
  for (const [i, o] of outfits.entries()) {
    const { foto, ...rest } = o, bild = foto ? await getLookFoto(o.id) : null;
    if (bild) dateien.push({ name: lookName(o, i), data: bild });
    outfitAngaben.push({ ...rest, foto: bild ? lookName(o, i) : null });
  }
  const jetzt = new Date();
  const json = { app: APP, format: FORMAT, erstellt: jetzt.toISOString(), naechsteNr: Math.max(naechste || 1, ...alle.map(t => t.nr + 1)), // auch Nummern aus dem Papierkorb nie wieder vergeben
    teile: angaben, ordner, meinStil: stilAktuell(stil), eigeneWerte: eigene, outfits: outfitAngaben,
    // Was der Chat zuletzt vom Kleiderschrank bekommen hat (seit 0.21): Der Chat liegt in ihrem Konto, nicht auf dem Handy,
    // und kennt nach dem Wiederherstellen (auch auf einem neuen Handy) noch denselben Stand. Ältere Versionen lesen das Feld nicht.
    chatStand: chat?.zeit && chat?.teile ? { zeit: chat.zeit, teile: chat.teile, verliehen: Array.isArray(chat.verliehen) ? chat.verliehen : [] } : null,
    // Reisen aus „Koffer packen“ (seit 0.28, mit Namen und Packliste). Ältere Versionen lesen das Feld nicht.
    reisen: reisenPruefen(reisen) };
  // Foto der Reise (seit 0.50) im Ordner „Reisen“, der Dateiname steht an der Reise (fotoDatei). Fehlt das Foto: Reise ohne Foto.
  for (const [i, r] of json.reisen.entries()) {
    const bild = r.foto ? await getReiseFoto(r.id).catch(() => null) : null;
    if (bild) { dateien.push({ name: reiseFotoName(r, i), data: bild }); r.fotoDatei = reiseFotoName(r, i); } else r.foto = false;
  }
  // Sachen im Haushalt (seit 0.32): ohne Papierkorb, mit Foto und Vorschau im Ordner „Haushalt“. Verkaufte wie bei der Kleidung
  // 30 Tage nach dem Verkauf nur noch mit der Vorschau.
  const [dingeAlle, naechsteDing] = await Promise.all([allDinge(), getMeta("naechsteDingNr")]);
  const dinge = dingeAlle.filter(d => !d.geloescht).sort((a, b) => a.nr - b.nr), dingAngaben = [];
  for (const [i, d] of dinge.entries()) {
    fortschritt(`Haushalt sammeln: ${i + 1} von ${dinge.length} …`);
    const klein = d.verkauf === "verkauft" && tageSeit(d.verkauftAm) >= KLEIN_NACH_TAGEN;
    const foto = (klein ? null : await getDingFoto(d.nr)) || d.vorschau, name = dingFotoName(d);
    dateien.push({ name, data: foto }, { name: dingVorschauName(d.nr), data: d.vorschau });
    const { vorschau, geloescht, ...rest } = d;
    dingAngaben.push({ ...rest, foto: name, vorschau: dingVorschauName(d.nr) });
  }
  json.dinge = dingAngaben;
  // Umzugskisten und Wunschliste (seit 0.32)
  const [kistenRoh, wunschRoh] = await Promise.all([getMeta("kisten").catch(() => null), getMeta("wunschliste").catch(() => null)]);
  json.kisten = kistenPruefen(kistenRoh, new Set(dinge.map(d => d.nr)));
  json.wunschliste = wunschPruefen(wunschRoh);
  json.naechsteDingNr = Math.max(naechsteDing || 1, ...dingeAlle.map(d => d.nr + 1));
  dateien.unshift({ name: "angaben.json", data: utf8(JSON.stringify(json)) }, { name: "Lies mich.txt", data: utf8(LIES_MICH) });
  const blob = await zipErstellen(dateien, jetzt, (i, n) => fortschritt(`Sicherung packen: ${Math.round(100 * i / n)} % …`));
  return { blob, name: `Sicherung vom ${datumText(jetzt)} Outfit Helfer.zip`, zeit: jetzt.toISOString(), nrs: teile.map(t => t.nr), anzahl: teile.length,
    dingNrs: dinge.map(d => d.nr) };
}
// Auf dem Handy über „Teilen“ (dort „In Dateien sichern“), am PC als Download.
// Gibt null zurück, wenn im Teilen-Menü abgebrochen wurde. Klappt Teilen nicht, wird die Datei stattdessen heruntergeladen.
async function weitergeben(z) {
  const datei = new File([z.blob], z.name, { type: "application/zip" });
  if (mobil() && navigator.canShare?.({ files: [datei] })) {
    try { await navigator.share({ files: [datei] }); return "geteilt"; }
    catch (e) { if (e?.name === "AbortError") return null; console.error(e); }
  }
  const a = el("a", { href: URL.createObjectURL(z.blob), download: z.name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  return "geladen";
}

/* ---------- Sicherung laden: prüfen ---------- */
const GRUPPEN = new Set(GROUPS.map(([g]) => g)), SAISONS = ["Sommer", "Übergang", "Winter", "ganzjährig"];
const STIL_KEYS = STIL_ABSCHNITTE.flatMap(a => a.fragen.map(f => f.k));
const text = (v, max) => typeof v === "string" ? clean(v).slice(0, max).trim() || null : null;
const liste = (v, max, n) => Array.isArray(v) ? [...new Set(v.map(x => text(x, max)).filter(Boolean))].slice(0, n) : [];
const zeit = v => typeof v === "string" && v.length < 40 && !isNaN(Date.parse(v)) ? new Date(v).toISOString() : null;
const VERBOTEN = new Set(["__proto__", "constructor", "prototype"]);
// Baut aus angaben.json einen sauberen Stand: nur bekannte Felder, Texte gekürzt, unbrauchbare Teile ausgelassen
function pruefen(j) {
  if (!j || typeof j !== "object" || j.app !== APP || typeof j.format !== "number") throw new Error("Das ist keine Sicherung des Outfit-Helfers.");
  if (j.format > FORMAT) throw new Error("Diese Sicherung stammt aus einer neueren Version der App. Bitte die App schließen, neu öffnen und nochmal versuchen.");
  if (!Array.isArray(j.teile) || j.teile.length > MAX_TEILE) throw new Error("Die Liste der Teile in der Sicherung ist beschädigt.");
  const ordner = [], namen = new Set();
  for (const o of Array.isArray(j.ordner) ? j.ordner.slice(0, 200) : []) {
    const id = typeof o?.id === "string" && /^o[a-z0-9]{1,40}$/.test(o.id) ? o.id : null, name = text(o?.name, 30);
    if (id && name && !namen.has(name.toLowerCase()) && !ordner.some(x => x.id === id)) { ordner.push({ id, name }); namen.add(name.toLowerCase()); }
  }
  const ids = new Set(ordner.map(o => o.id)), nrs = new Set(), teile = [];
  let ausgelassen = 0;
  for (const t of j.teile) {
    const nr = t?.nr, art = text(t?.art, 30);
    if (!Number.isInteger(nr) || nr < 1 || nr > 999999 || nrs.has(nr) || !art) { ausgelassen++; continue; }
    nrs.add(nr);
    const k = t.ki && typeof t.ki === "object" ? t.ki : {};
    // Bekannte Arten bekommen ihre Gruppe aus der App (auch wenn sie in der Datei fehlt), eigene Arten die aus der Datei
    const teil = { nr, art, gruppe: GROUP_OF.get(art) ?? (GRUPPEN.has(t.gruppe) ? t.gruppe : null), farben: liste(t.farben, 30, 2),
      muster: text(t.muster, 30), material: text(t.material, 30), aermel: text(t.aermel, 30), schnitt: text(t.schnitt, 30),
      kragen: text(t.kragen, 30), weite: text(t.weite, 30), laenge: text(t.laenge, 30), bund: text(t.bund, 30), stil: liste(t.stil, 30, 5),
      saison: liste(t.saison, 30, 4).filter(s => SAISONS.includes(s)),
      notiz: typeof t.notiz === "string" ? cleanText(t.notiz).slice(0, 200) || null : null, nichtAnziehen: t.nichtAnziehen === true,
      // Für Vinted (seit 0.22): Marke, Größe, Zustand (nur die Stufen, die es bei Vinted gibt)
      marke: text(t.marke, 40), groesse: text(t.groesse, 30), zustand: ZUSTAENDE.includes(t.zustand) ? t.zustand : null,
      // Verkaufen (seit 0.26): nur die drei Stufen, Beträge als Zahl in Grenzen, Zeitpunkte als Datum
      verkauf: VERKAUF_STUFEN.includes(t.verkauf) ? t.verkauf : null, preis: preisPruefen(t.preis), erloes: preisPruefen(t.erloes),
      eingestelltAm: zeit(t.eingestelltAm), verkauftAm: zeit(t.verkauftAm),
      // Seit 0.32: Plattform (auch selbst eingetippt) und Kaufpreis für die Verkaufs-Übersicht
      plattform: plattformPruefen(t.plattform), kaufpreis: preisPruefen(t.kaufpreis),
      // Seit 0.34: verliehen an … (mit „Zurück bis“) und „Früher verliehen“ (verleihen.js prüft)
      verliehen: verliehenPruefen(t.verliehen), verleihVerlauf: verlaufPruefen(t.verleihVerlauf),
      ordner: liste(t.ordner, 50, 50).filter(id => ids.has(id)), erstellt: zeit(t.erstellt) || new Date().toISOString(),
      ki: Object.fromEntries(["art", "farbe", "muster", "material", "aermel", "schnitt"].map(f => [f, text(k[f], 30)])),
      _foto: typeof t.foto === "string" ? t.foto : null, _vorschau: typeof t.vorschau === "string" ? t.vorschau : null };
    if (zeit(t.geaendert)) teil.geaendert = zeit(t.geaendert);
    if (typeof t.hash === "string" && /^[0-9a-f]{64}$/.test(t.hash)) teil.hash = t.hash;
    const v = vonB64(t.vektor); if (v) teil.vektor = v;
    teile.push(teilAngleichen(teil) || teil);
  }
  // „Mein Stil“: nur bekannte Fragen; ältere Sicherungen werden wie in der App umgeschrieben
  const s = j.meinStil && typeof j.meinStil === "object" ? j.meinStil : {}, stil = {};
  const werte = v => liste(Array.isArray(v) ? v : [v], 40, 40);
  for (const key of [...STIL_KEYS, "absatz"]) if (s[key] != null) stil[key] = werte(s[key]);
  if (MODI.includes(s.mode)) stil.mode = s.mode;
  for (const key of ["lieblingsfarben", "nichtFarben"]) if (s[key] != null) stil[key] = werte(s[key]);
  if (typeof s.text === "string") stil.text = cleanText(s.text).slice(0, 300) || null;
  if (zeit(s.geaendert)) stil.geaendert = zeit(s.geaendert);
  if (Array.isArray(stil.absatz)) stil.absatz = stil.absatz[0];
  // Eigene Knöpfe: { Liste: [{ wert, gruppe?, wie? }] }
  const e = j.eigeneWerte && typeof j.eigeneWerte === "object" ? j.eigeneWerte : {}, eigene = {};
  for (const [key, list] of Object.entries(e).slice(0, 60)) {
    const name = text(key, 60);
    if (!name || VERBOTEN.has(name) || !Array.isArray(list)) continue;
    const gesehen = new Set();
    eigene[name] = list.slice(0, 300).map(x => ({ wert: text(x?.wert, 30), gruppe: GRUPPEN.has(x?.gruppe) ? x.gruppe : null, wie: text(x?.wie, 30) }))
      .filter(x => x.wert && !gesehen.has(x.wert.toLowerCase()) && gesehen.add(x.wert.toLowerCase()))
      .map(x => ({ wert: x.wert, ...(x.gruppe ? { gruppe: x.gruppe } : {}), ...(x.wie ? { wie: x.wie } : {}) }));
  }
  // Fertige Outfits: nur Nummern, die es in der Sicherung gibt; ohne ein einziges Teil fällt das Outfit weg
  const outfits = [];
  for (const o of Array.isArray(j.outfits) ? j.outfits.slice(0, MAX_OUTFITS) : []) {
    const id = typeof o?.id === "string" && /^f[a-z0-9]{1,40}$/.test(o.id) ? o.id : null, name = text(o?.name, 40);
    const onrs = Array.isArray(o?.nrs) ? [...new Set(o.nrs.filter(n => Number.isInteger(n) && nrs.has(n)))].slice(0, 12) : [];
    if (!id || !name || !onrs.length || outfits.some(x => x.id === id)) continue;
    outfits.push({ id, name, nrs: onrs, text: typeof o.text === "string" ? cleanText(o.text).slice(0, 4000) || null : null,
      quelle: o.quelle === "app" || o.quelle === "eigen" ? o.quelle : "chat", erstellt: zeit(o.erstellt) || new Date().toISOString(),
      ...(zeit(o.geaendert) ? { geaendert: zeit(o.geaendert) } : {}), _foto: typeof o.foto === "string" ? o.foto : null });
  }
  const naechsteNr = Number.isInteger(j.naechsteNr) && j.naechsteNr > 0 && j.naechsteNr <= 1e6 ? j.naechsteNr : 1;
  // Stand des Chats: { zeit, teile: { Nummer: kurzer Fingerabdruck } }, nur Nummern und kurze Buchstaben-/Ziffernfolgen
  let chatStand = null;
  const cs = j.chatStand && typeof j.chatStand === "object" ? j.chatStand : null;
  if (cs && zeit(cs.zeit) && cs.teile && typeof cs.teile === "object" && !Array.isArray(cs.teile)) {
    const st = {};
    for (const [k, v] of Object.entries(cs.teile).slice(0, MAX_TEILE)) if (/^\d{1,6}$/.test(k) && typeof v === "string" && /^[0-9a-z]{1,8}$/.test(v)) st[k] = v;
    // Seit 0.34: Nummern, die damals verliehen waren (nur Nummern aus dieser Liste)
    const verliehen = Array.isArray(cs.verliehen) ? [...new Set(cs.verliehen.slice(0, MAX_TEILE).filter(n => Number.isInteger(n) && String(n) in st))] : [];
    chatStand = { zeit: zeit(cs.zeit), teile: st, verliehen };
  }
  // Sachen im Haushalt (seit 0.32): eigene Nummern, Angaben prüft haushalt.js (nur bekannte Felder). Ältere Sicherungen haben keine.
  const dinge = [], dingNrs = new Set();
  let dingeAusgelassen = 0;
  for (const d of Array.isArray(j.dinge) ? j.dinge.slice(0, MAX_DINGE) : []) {
    const nr = d?.nr;
    if (!Number.isInteger(nr) || nr < 1 || nr > 999999 || dingNrs.has(nr)) { dingeAusgelassen++; continue; }
    dingNrs.add(nr);
    dinge.push({ ...dingPruefen(d), _foto: typeof d.foto === "string" ? d.foto : null, _vorschau: typeof d.vorschau === "string" ? d.vorschau : null });
  }
  const naechsteDingNr = Number.isInteger(j.naechsteDingNr) && j.naechsteDingNr > 0 && j.naechsteDingNr <= 1e6 ? j.naechsteDingNr : 1;
  // Reisen (seit 0.28): erst in laden() geprüft, wenn feststeht, welche Teile wirklich übernommen werden
  return { erstellt: zeit(j.erstellt), teile, ordner, meinStil: stilAktuell(stil), eigeneWerte: eigene, outfits, naechsteNr, chatStand, ausgelassen,
    reisenRoh: Array.isArray(j.reisen) ? j.reisen.slice(0, 100) : [], dinge, naechsteDingNr, dingeAusgelassen,
    kistenRoh: Array.isArray(j.kisten) ? j.kisten.slice(0, 300) : [], wunschliste: wunschPruefen(j.wunschliste) };
}
// Nur echte JPG-Bilder mit vernünftiger Größe annehmen (Größe steht im Kopf der Datei, vor dem Entschlüsseln prüfbar).
// Fotos der App haben höchstens etwa 1,5 Megapixel; 16 sind großzügig und für das Handy noch gut zu entpacken.
function jpgPruefen(b) {
  if (b[0] !== 0xFF || b[1] !== 0xD8) throw new Error("kein JPG");
  let i = 2;
  while (i + 9 < b.length) {
    if (b[i] !== 0xFF) { i++; continue; }
    const m = b[i + 1];
    if (m === 0xFF || m === 0x01 || (m >= 0xD0 && m <= 0xD8)) { i++; continue; }
    if (m >= 0xC0 && m <= 0xCF && m !== 0xC4 && m !== 0xC8 && m !== 0xCC) {
      const h = (b[i + 5] << 8) | b[i + 6], w = (b[i + 7] << 8) | b[i + 8];
      if (!w || !h || w * h > 16e6) throw new Error("Bild zu groß");
      return;
    }
    if (m === 0xDA) break;
    i += 2 + ((b[i + 2] << 8) | b[i + 3]);
  }
  throw new Error("JPG ohne Größenangabe");
}
// Foto neu zeichnen (statt die Datei ungeprüft zu übernehmen) → neues JPG als ArrayBuffer
async function fotoNeuZeichnen(bytes, max) {
  jpgPruefen(bytes);
  const img = await loadImage(new Blob([bytes], { type: "image/jpeg" }));
  try { return await (await alsJpg(img, max)).arrayBuffer(); }
  finally { URL.revokeObjectURL(img.src); }
}
// Wurde die ZIP entpackt und neu gepackt (Dateien-App, Windows, Mac), liegt alles oft in einem Unterordner,
// und ein Mac legt „__MACOSX“-Dateien dazu. angaben.json bestimmt, wo die Sicherung liegt.
// Fotos werden notfalls über die Nummer vorn im Namen gefunden (z. B. nach dem Umbenennen).
function inhalt(alle) {
  const echt = alle.filter(x => !x.name.startsWith("__MACOSX/") && !x.name.split("/").pop().startsWith("._"));
  const a = echt.filter(x => x.name === "angaben.json" || x.name.endsWith("/angaben.json"))
    .sort((x, y) => x.name.split("/").length - y.name.split("/").length)[0];
  if (!a) throw new Error("In der ZIP fehlt angaben.json. Ist das eine Sicherung dieser App?");
  const basis = a.name.slice(0, -"angaben.json".length);
  const dateien = new Map(echt.filter(x => x.name.startsWith(basis)).map(x => [x.name.slice(basis.length), x]));
  const nachNummer = new Map(); // Nummer → Datei (null, wenn mehrere Dateien mit derselben Nummer beginnen: dann nicht raten)
  const dingNachNummer = new Map(); // dasselbe für „Haushalt/H012 - ….jpg“ (seit 0.32)
  for (const [name, x] of dateien) {
    const m = /^(\d{1,6})\b[^/]*\.jpe?g$/i.exec(name);
    if (m) nachNummer.set(Number(m[1]), nachNummer.has(Number(m[1])) ? null : x);
    const h = /^Haushalt\/H(\d{1,6})\b[^/]*\.jpe?g$/i.exec(name);
    if (h) dingNachNummer.set(Number(h[1]), dingNachNummer.has(Number(h[1])) ? null : x);
  }
  return { angaben: a, datei: name => (typeof name === "string" && dateien.get(name)) || null,
    foto: (name, nr) => dateien.get(name) || nachNummer.get(nr) || null,
    vorschau: (name, nr) => dateien.get(name) || dateien.get(vorschauName(nr)) || null,
    dingFoto: (name, nr) => (typeof name === "string" && name.startsWith("Haushalt/") && dateien.get(name)) || dingNachNummer.get(nr) || null,
    dingVorschau: (name, nr) => (typeof name === "string" && name.startsWith("Haushalt/") && dateien.get(name)) || dateien.get(dingVorschauName(nr)) || null };
}
// Bildschirm „Bitte warten“: Während des Ladens darf nichts anderes gespeichert werden, sonst würde es überschrieben
function sperre(start) {
  const zeile = el("div", { class: "status" }, start);
  const box = el("div", { class: "sperre", role: "alertdialog", "aria-label": "Sicherung wird geladen" },
    el("div", { class: "panel" }, el("strong", {}, "Sicherung wird geladen"), zeile,
      el("p", { class: "hint" }, "Bitte die App geöffnet lassen und den Bildschirm nicht sperren.")));
  document.body.append(box); document.body.classList.add("ohne-scroll");
  return { text: t => { zeile.textContent = t; }, weg: () => { box.remove(); document.body.classList.remove("ohne-scroll"); } };
}

// Gibt eine Meldung zurück, wenn nichts geändert wurde (abgebrochen); nach Erfolg startet die Seite neu
async function laden(datei) {
  if (document.querySelector("#pruefen .check")) throw new Error("Bitte zuerst die offenen Fotos auf der Startseite speichern oder verwerfen.");
  if (datei.size > MAX_ZIP) throw new Error(`Die Datei ist zu groß (${mb(datei.size)}).`);
  const sp = sperre("Sicherung wird geöffnet …");
  try {
    const z = inhalt(await zipLesen(datei, { maxEintraege: MAX_EINTRAEGE }));
    let json;
    try { json = JSON.parse(new TextDecoder().decode(await z.angaben.lesen())); } catch { throw new Error("angaben.json ist beschädigt."); }
    const s = pruefen(json);
    // 1. Alle Fotos prüfen und neu zeichnen, BEVOR irgendetwas gefragt oder geändert wird
    const fotos = new Map(), teile = [], fehlen = [];
    for (const [i, t] of s.teile.entries()) {
      sp.text(`Fotos prüfen: ${i + 1} von ${s.teile.length} …`);
      const { _foto, _vorschau, ...teil } = t;
      try {
        const f = z.foto(_foto, teil.nr);
        if (!f) throw new Error("Foto fehlt");
        const roh = await f.lesen(), foto = await fotoNeuZeichnen(roh, 1200), v = z.vorschau(_vorschau, teil.nr);
        const vorschau = (v && await v.lesen().then(b => fotoNeuZeichnen(b, 400)).catch(() => null)) || await fotoNeuZeichnen(roh, 400);
        fotos.set(teil.nr, foto); teile.push({ ...teil, vorschau });
      } catch (e) { console.error(e); fehlen.push(teil.nr); }
    }
    if (s.teile.length && !teile.length) throw new Error("Keins der Fotos in der Sicherung ließ sich lesen. Es wurde nichts geändert.");
    // Fertige Outfits: nur mit Teilen, die übernommen werden; ihr Foto vom Look ebenfalls neu gezeichnet (fehlt es, bleibt das Outfit ohne Foto)
    const kommtNr = new Set(teile.map(t => t.nr)), outfits = [];
    for (const [i, o] of s.outfits.entries()) {
      sp.text(`Outfits prüfen: ${i + 1} von ${s.outfits.length} …`);
      const { _foto, ...outfit } = o, onrs = outfit.nrs.filter(n => kommtNr.has(n));
      if (!onrs.length) continue;
      let foto = false;
      const f = z.datei(_foto);
      if (f) try {
        const roh = await f.lesen();
        fotos.set("outfit:" + outfit.id, await fotoNeuZeichnen(roh, 1200)); fotos.set("outfit-klein:" + outfit.id, await fotoNeuZeichnen(roh, 400));
        foto = true;
      } catch (e) { console.error(e); }
      outfits.push({ ...outfit, nrs: onrs, foto });
    }
    // Reisen (seit 0.28): nur bekannte Felder, Nummern nur von Teilen, die übernommen werden
    const reisen = reisenPruefen(s.reisenRoh, kommtNr);
    // Fotos der Reisen (seit 0.50): nur aus dem Ordner „Reisen“, neu gezeichnet wie alle Fotos. Die Reise findet ihr Foto über ihre id
    // (reisenPruefen behält gültige ids). Fehlt es oder ist es kaputt, bleibt die Reise ohne Foto.
    const reiseDatei = new Map(s.reisenRoh.filter(r => typeof r?.id === "string" && typeof r.fotoDatei === "string" && r.fotoDatei.startsWith("Reisen/"))
      .map(r => [r.id, r.fotoDatei]));
    for (const [i, r] of reisen.entries()) {
      if (!r.foto) continue;
      sp.text(`Fotos der Reisen prüfen: ${i + 1} von ${reisen.length} …`);
      r.foto = false;
      const f = z.datei(reiseDatei.get(r.id));
      if (f) try {
        const roh = await f.lesen();
        fotos.set("reise:" + r.id, await fotoNeuZeichnen(roh, 1200)); fotos.set("reise-klein:" + r.id, await fotoNeuZeichnen(roh, 400));
        r.foto = true;
      } catch (e) { console.error(e); }
    }
    // Sachen im Haushalt (seit 0.32): Fotos wie bei den Teilen neu zeichnen; ohne lesbares Foto wird ein Ding nicht übernommen
    const dinge = [], dingFotos = new Map(), dingFehlen = [];
    for (const [i, d] of s.dinge.entries()) {
      sp.text(`Haushalt prüfen: ${i + 1} von ${s.dinge.length} …`);
      const { _foto, _vorschau, ...ding } = d;
      try {
        const f = z.dingFoto(_foto, ding.nr);
        if (!f) throw new Error("Foto fehlt");
        const roh = await f.lesen(), foto = await fotoNeuZeichnen(roh, 1200), v = z.dingVorschau(_vorschau, ding.nr);
        const vorschau = (v && await v.lesen().then(b => fotoNeuZeichnen(b, 400)).catch(() => null)) || await fotoNeuZeichnen(roh, 400);
        dingFotos.set(ding.nr, foto); dinge.push({ ...ding, vorschau });
      } catch (e) { console.error(e); dingFehlen.push(ding.nr); }
    }
    // Umzugskisten: nur mit Dingen, die übernommen werden (seit 0.32)
    const kisten = kistenPruefen(s.kistenRoh, new Set(dinge.map(d => d.nr)));
    // 2. Ehrlich fragen: was kommt, was fehlt, was ginge verloren
    const jetzt = await allItems(), kommt = new Set(teile.map(t => t.nr));
    const verloren = jetzt.filter(t => !t.geloescht && !kommt.has(t.nr)).map(t => t.nr).sort((a, b) => a - b);
    const imKorb = jetzt.filter(t => t.geloescht).length, unlesbar = fehlen.length + s.ausgelassen;
    const verkauft = teile.filter(t => t.verkauf === "verkauft").length;
    const dingeJetzt = await allDinge(), kommtDing = new Set(dinge.map(d => d.nr));
    const dingVerloren = dingeJetzt.filter(d => !d.geloescht && !kommtDing.has(d.nr)).map(d => d.nr).sort((a, b) => a - b);
    const dingImKorb = dingeJetzt.filter(d => d.geloescht).length, dingUnlesbar = dingFehlen.length + s.dingeAusgelassen;
    const frage = [
      `Sicherung${s.erstellt ? " vom " + datumText(new Date(s.erstellt)) : ""}: ${anzahl(teile.length)}${verkauft ? ` (davon ${verkauft} verkauft)` : ""}, ${s.ordner.length} Ordner` +
        `${dinge.length ? `, ${dingAnzahl(dinge.length)}` : ""}` +
        `${outfits.length ? `, ${outfits.length} ${outfits.length === 1 ? "fertiges Outfit" : "fertige Outfits"}` : ""}` +
        `${reisen.length ? `, ${reisen.length} ${reisen.length === 1 ? "Reise" : "Reisen"}` : ""}` +
        `${kisten.length ? `, ${kisten.length} ${kisten.length === 1 ? "Umzugskiste" : "Umzugskisten"}` : ""}` +
        `${s.wunschliste.length ? `, Wunschliste (${s.wunschliste.length})` : ""}` +
        `${Object.keys(s.meinStil).some(k => k !== "geaendert") ? ", „Mein Stil“" : ""}.`,
      unlesbar ? `⚠️ ${unlesbar === 1 ? "1 Teil" : unlesbar + " Teile"} aus der Sicherung ${unlesbar === 1 ? "lässt" : "lassen"} sich nicht lesen und ${unlesbar === 1 ? "wird" : "werden"} nicht übernommen` +
        (fehlen.length ? `: Nr. ${nummern(fehlen)}` : "") + (s.ausgelassen ? `${fehlen.length ? " und " : ": "}${s.ausgelassen} ohne gültige Nummer oder Art` : "") + "." : null,
      dingUnlesbar ? `⚠️ ${dingUnlesbar === 1 ? "1 Ding" : dingUnlesbar + " Dinge"} aus dem Haushalt ${dingUnlesbar === 1 ? "lässt" : "lassen"} sich nicht lesen und ${dingUnlesbar === 1 ? "wird" : "werden"} nicht übernommen` +
        (dingFehlen.length ? `: ${dingNummern(dingFehlen)}` : "") + "." : null,
      verloren.length ? `⚠️ ${verloren.length === 1 ? "Dieses Teil ist" : `Diese ${verloren.length} Teile sind`} jetzt in der App, aber nicht in der Sicherung und ${verloren.length === 1 ? "wäre" : "wären"} danach weg: Nr. ${nummern(verloren)}.` : null,
      dingVerloren.length ? `⚠️ ${dingVerloren.length === 1 ? "Dieses Ding" : `Diese ${dingVerloren.length} Dinge`} im Haushalt ${dingVerloren.length === 1 ? "ist" : "sind"} jetzt in der App, aber nicht in der Sicherung und ${dingVerloren.length === 1 ? "wäre" : "wären"} danach weg: ${dingNummern(dingVerloren)}.` : null,
      imKorb || dingImKorb ? `Der Papierkorb (${[imKorb && anzahl(imKorb), dingImKorb && dingAnzahl(dingImKorb)].filter(Boolean).join(", ")}) wird geleert.` : null,
      "Das ERSETZT alles, was jetzt in der App ist (Teile, Sachen im Haushalt, Ordner, „Mein Stil“, fertige Outfits, Reisen, Umzugskisten, Wunschliste, eigene Knöpfe).",
      verloren.length || dingVerloren.length ? "Tipp: Willst du den jetzigen Stand behalten, tippe auf „Abbrechen“ und erstelle zuerst eine Sicherung davon." : null,
      "Wiederherstellen?"].filter(Boolean).join("\n\n");
    if (!confirm(frage)) return "Abgebrochen – es wurde nichts geändert.";
    // 3. Alles in EINEM Schritt ersetzen. Nummern nie doppelt: weiter nach der höchsten aus Sicherung, App und bisherigem Zähler
    sp.text("Wird gespeichert …");
    const naechsteNr = Math.max(s.naechsteNr, ...s.teile.map(t => t.nr + 1), ...jetzt.map(t => t.nr + 1), (await getMeta("naechsteNr")) || 1);
    // Was der Chat kennt, bleibt erhalten (vorher fiel es weg, und die App bat, alles neu hochzuladen): der neuere Stand von
    // diesem Handy oder aus der Sicherung. Danach vergleicht die App ihn wie immer mit den Teilen.
    const chatJetzt = await getMeta("chatgptStand").catch(() => null);
    const chat = [chatJetzt, s.chatStand].filter(x => typeof x?.zeit === "string" && x.teile).sort((a, b) => b.zeit.localeCompare(a.zeit))[0] || null;
    // Nummern im Haushalt ebenso nie doppelt
    const naechsteDingNr = Math.max(s.naechsteDingNr, ...s.dinge.map(d => d.nr + 1), ...dingeJetzt.map(d => d.nr + 1), (await getMeta("naechsteDingNr")) || 1);
    // Scheitert das Schreiben, bricht replaceAll alles ab: Dann ist wirklich nichts geändert, und das soll auch dastehen
    try {
      await replaceAll({ teile, fotos, dinge, dingFotos, meta: { naechsteNr, naechsteDingNr, ordner: s.ordner, meinStil: s.meinStil, eigeneWerte: s.eigeneWerte, outfits, reisen, kisten, wunschliste: s.wunschliste, chatgptStand: chat,
        letzteSicherung: { zeit: s.erstellt || new Date().toISOString(), nrs: teile.map(t => t.nr), dingNrs: dinge.map(d => d.nr) } } });
    } catch (e) { console.error(e); throw new Error(`Die Sicherung ließ sich nicht speichern. Es wurde nichts geändert, dein Kleiderschrank ist wie vorher. (${fehlerText(e)})`); }
    await askPersist(); // auf einem neuen Handy gleich um dauerhaften Speicher bitten
    sp.weg();
    alert(`Wiederhergestellt: ${anzahl(teile.length)}${dinge.length ? `, ${dingAnzahl(dinge.length)}` : ""}.` + (unlesbar ? `\n\nNicht übernommen (Foto fehlt oder beschädigt): ${fehlen.length ? "Nr. " + nummern(fehlen, 50) : ""}` +
      `${fehlen.length && s.ausgelassen ? " und " : ""}${s.ausgelassen ? s.ausgelassen + " ohne gültige Nummer oder Art" : ""}` : "") +
      (dingFehlen.length ? `\n\nAus dem Haushalt nicht übernommen (Foto fehlt oder beschädigt): ${dingNummern(dingFehlen, 50)}` : ""));
    // Neu starten, damit alle Teile der App den neuen Stand lesen (z. B. die eigenen Knöpfe)
    history.replaceState({ v: "start", d: 0 }, "");
    location.reload();
    return null;
  } finally { sp.weg(); }
}

/* ---------- Ansicht „Sicherung“ ---------- */
export function renderZip(box, kopf, items, letzte, stil, sonst, aktualisieren, dinge = []) {
  const s = zipStand(items, letzte, stil, sonst, dinge), offen = document.querySelectorAll("#pruefen .check").length;
  const stand = s.nie ? "Noch keine Sicherung gespeichert." : `Letzte Sicherung: ${s.datum} (${tageText(s.tage)}).` +
    (s.aenderungen.length ? ` Seitdem: ${s.aenderungen.join(", ")}.` : " Seitdem nichts geändert ✓");
  const meldung = el("div", { class: "status" }), schritte = el("div", {}), nochmal = el("p", { class: "hint", hidden: true },
    "Nicht in der Dateien-App gelandet (z. B. abgebrochen oder nur verschickt)? Dann tippe nochmal auf ② und wähle im Teilen-Menü „In Dateien sichern“.");
  const gesichert = async z => {
    await setMeta("letzteSicherung", { zeit: z.zeit, nrs: z.nrs, dingNrs: z.dingNrs });
    toast("Sicherung gespeichert ✓"); aktualisieren();
  };
  // Sicherung speichern als feste Schritte (seit 0.40, Durchsicht 28.11.2026: vorher tauchten die Knöpfe nacheinander auf):
  // ① erstellen → ② In Dateien sichern (am PC: herunterladen) → ③ nur auf dem Handy „Ja, ist in der Dateien-App“. Alle stehen von Anfang
  // an da, der Schritt, der dran ist, ist rosé, erledigte bekommen ✓. Getrennt bleiben müssen sie trotzdem: „Teilen“ braucht auf dem
  // iPhone ein frisches Antippen (nicht erst nach dem Packen), und ob die Datei wirklich in der Dateien-App liegt, sieht die App nicht
  // (auch „nur verschickt“ meldet Erfolg) – darum fragt ③ nach, bevor die Erinnerung verstummt.
  let z = null, geteilt = false, fertig = false;
  const erstellenKnopf = el("button", { type: "button" }, "Sicherung erstellen");
  const sichernKnopf = el("button", { type: "button" }, mobil() ? "In Dateien sichern …" : "Herunterladen");
  const jaKnopf = el("button", { type: "button" }, "Ja, ist in der Dateien-App");
  const zeile = (nr, knopf, erledigt, dran) => {
    knopf.className = dran ? "btn primary" : "btn";
    return el("div", { class: "ablauf-zeile" }, el("span", { class: erledigt ? "ablauf-nr fertig" : "ablauf-nr" }, erledigt ? "✓" : nr), knopf);
  };
  const schritteZeichnen = () => {
    fill(schritte, zeile("1", erstellenKnopf, !!z, !z), zeile("2", sichernKnopf, geteilt || fertig, !!z && !geteilt && !fertig),
      mobil() ? zeile("3", jaKnopf, fertig, geteilt && !fertig) : null);
    nochmal.hidden = !geteilt || fertig;
  };
  erstellenKnopf.onclick = async () => {
    erstellenKnopf.disabled = true; z = null; geteilt = fertig = false; schritteZeichnen();
    try {
      z = await mitWachSperre(() => erstellen(t => { meldung.textContent = t; }));
      meldung.textContent = `Fertig: „${z.name}“ (${anzahl(z.anzahl)}${z.dingNrs.length ? `, ${dingAnzahl(z.dingNrs.length)}` : ""}, ${mb(z.blob.size)}).`;
      toast(mobil() ? "Jetzt „② In Dateien sichern …“" : "Jetzt „② Herunterladen“");
    } catch (e) { meldung.textContent = "❌ Sicherung hat nicht geklappt: " + fehlerText(e); console.error(e); }
    erstellenKnopf.disabled = false; schritteZeichnen();
  };
  sichernKnopf.onclick = async () => {
    if (!z) return toast("Erst „① Sicherung erstellen“ antippen.");
    try {
      if (!await weitergeben(z)) return; // im Teilen-Menü abgebrochen
      // Am PC landet die Datei sicher im Download-Ordner
      if (!mobil()) { fertig = true; schritteZeichnen(); return await gesichert(z); }
      geteilt = true; schritteZeichnen();
    } catch (e) { fehlerToast("Hat nicht geklappt", e); console.error(e); }
  };
  jaKnopf.onclick = () => {
    if (!geteilt) return toast(z ? "Erst „② In Dateien sichern …“ antippen." : "Erst „① Sicherung erstellen“ antippen.");
    fertig = true; schritteZeichnen();
    gesichert(z).catch(e => fehlerToast("Hat nicht geklappt", e));
  };
  schritteZeichnen();
  const sichernHilfe = mobil()
    ? mitInfo(el("p", { class: "hint" }, "Bei ② im Teilen-Menü „In Dateien sichern“ wählen und einen Ort aussuchen. iCloud Drive liegt auch bei Apple."),
        el("ul", {}, el("li", {}, el("strong", {}, "iCloud Drive:"), " bleibt erhalten, auch wenn das Handy verloren geht oder kaputtgeht. Die Datei liegt dann aber auch auf Apples Servern (in deinem iCloud-Konto)."),
          el("li", {}, el("strong", {}, "Auf meinem iPhone:"), " bleibt nur auf dem Handy. Ist das Handy weg, ist auch die Sicherung weg.")),
        "Die ZIP in der Dateien-App nicht antippen – sonst packt das iPhone sie aus (schadet nicht, die ZIP bleibt).")
    : el("p", { class: "hint" }, "Die Datei landet im Download-Ordner. Am besten danach an einen sicheren zweiten Ort kopieren (z. B. USB-Stick).");
  const ladenStatus = el("div", { class: "status" });
  const eingabe = el("input", { type: "file", accept: ".zip,application/zip", hidden: true });
  eingabe.onchange = async () => {
    const datei = eingabe.files[0]; eingabe.value = "";
    if (!datei) return;
    ladenStatus.textContent = "";
    // Bildschirm wach halten: Bei vielen Teilen dauert das Laden einige Minuten (seit 0.25)
    try { const m = await mitWachSperre(() => laden(datei)); if (m) ladenStatus.textContent = m; }
    catch (e) { ladenStatus.textContent = "❌ " + fehlerText(e); console.error(e); }
  };
  fill(box, kopf,
    el("div", { class: "panel" },
      mitInfo(el("strong", {}, "Sicherung speichern"),
        "Packt alle Teile mit Fotos, deine Sachen im Haushalt mit Fotos, Ordner, „Mein Stil“, fertige Outfits, deine Reisen (Koffer, To-dos, Orte) und deine eigenen Knöpfe in eine ZIP-Datei. Was im Papierkorb liegt, kommt nicht mit.",
        "Verkaufte Teile kommen mit, damit deine Übersicht „✅ Verkauft“ erhalten bleibt. 30 Tage nach dem Verkauf nur noch mit kleinem Foto (bis dahin kann noch etwas zurückkommen), so wird die Datei nicht mit jedem Verkauf größer.",
        `Tipp: ${mobil() ? "In der Dateien-App" : "Im Ordner"} nach „Datum“ sortieren, nicht nach „Name“ (nach Name käme der 01.11. vor dem 25.10.).`),
      el("p", { class: "hint" }, stand),
      offen ? el("p", { class: "hint" }, `Noch ${offen} ${offen === 1 ? "Foto" : "Fotos"} auf der Startseite nicht gespeichert – die kommen nicht mit.`) : null,
      schritte, meldung, nochmal, sichernHilfe,
      el("p", { class: "hint" }, "Die Datei enthält deine Fotos und „Mein Stil“ – nur an Menschen weitergeben, die das sehen dürfen.")),
    // Für ChatGPT/Gemini keine ZIP: ChatGPT sieht Fotos darin nicht an. Darum hier dieselben Sammelbilder wie bei „Outfit finden“.
    el("div", { class: "panel" },
      mitInfo(el("strong", {}, "💬 Kleiderschrank für ChatGPT oder Gemini"),
        "Die ZIP-Datei kann ChatGPT nicht ansehen. Dafür macht die App Sammelbilder mit Nummern und einen Text dazu."),
      el("p", { class: "hint" }, "Geht an OpenAI bzw. Google, sobald du es im Chat hochlädst."),
      kleiderschrankSchritt(items, stil).el),
    el("div", { class: "panel" },
      mitInfo(el("strong", {}, "Sicherung laden"),
        "Holt den Stand aus einer Sicherung zurück, z. B. auf einem neuen Handy.",
        "Vorher prüft die App die Datei und sagt dir genau, was übernommen wird und was verloren ginge."),
      el("p", { class: "hint" }, el("strong", {}, "Achtung:"), " Ersetzt alles, was jetzt in der App ist (Teile, Sachen im Haushalt, Ordner, „Mein Stil“, fertige Outfits, Reisen, Papierkorb)."),
      el("label", { class: "btn datei" }, "Sicherung auswählen …", eingabe), ladenStatus));
}
