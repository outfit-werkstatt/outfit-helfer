// „🧳 Koffer packen“ (seit 0.28, Wunsch 18.11.2026): Reise antippen → die App packt eine kleine Auswahl, die sich gut kombinieren
// lässt (regeln.js kofferPacken), oder der Chat (Anfrage mit eigenem Text, Antwort als Packliste übernehmen). Dann eine Liste zum
// Abhaken, auch über mehrere Tage, dazu ein Outfit-Vorschlag pro Tag und Dinge, die nicht im Kleiderschrank sind (Ladekabel …).
// Seit 0.28 (Wunsch 18.11.2026, „Kreta Sommer 2026“): mehrere Reisen mit Namen, jede mit eigener Packliste, eigenen Haken und eigener
// Chat-Antwort. Gespeichert in meta „reisen“ und in der Sicherung (mit Namen sind sie etwas zum Behalten, z. B. als Vorlage fürs nächste Jahr).
// Seit 0.50 (Ideen vom 16.12.2026): Die Reise ist eine Seite mit Kacheln, jeder Bereich hat sein eigenes Fenster; Outfits ohne Tage;
// ein Foto für die Reise. Seit 0.51 (iPhone-Test 16.12.2026): oben zwei Foto-Kacheln, darunter eine Liste; Foto, Name, Kopieren und
// Löschen im Fenster „Bearbeiten“.
// Texte nur per textContent/DOM, nie per innerHTML (Name und eigene Einträge sind eingetippter Text).
import { el, fill, toast, fehlerToast, field, choice, clean, mitInfo, info, beschreibung, zeigeGross } from "./ui.js?v=23";
import { getMeta, setMeta, nrText, getReiseFoto, setReiseFoto, reiseFotoKopieren } from "./speicher.js?v=13";
import { kandidaten, kofferPacken, kofferTage, kofferVorschlaege, kofferExtras, kofferMenge, platzVon, KOFFER_ANLAESSE, KOFFER_TAGE, KOFFER_PLATZ_NAME, TEMPERATUREN, WETTER } from "./regeln.js?v=25";
import { chatgptPanel, chatMerkLeeren, chatHatAntwort, chatWartet } from "./chatgpt.js?v=29";
import { miniKachel } from "./passt.js?v=36";
import { stilAktuell } from "./stil.js?v=24";
import { todoTeil, orteTeil, todosPruefen, ortePruefen, orteAusPlan, zielPruefen } from "./reiseplan.js?v=6";
import { loadImage, alsJpg } from "./ki.js?v=9";
import { zeichen } from "./zeichen.js?v=2";

const WASCHEN = "Ich kann waschen", HAND = "Nur Handgepäck";
let popNr = null; // Nummer des gerade abgehakten Teils (ploppt beim nächsten Zeichnen kurz auf, seit 0.37)
const REIHE = ["oben", "unten", "ganz", "lage", "schuh", "tasche", "zubehoer", "bade", "schmuck", "guertel"];
const MAX_EXTRAS = 40, MAX_EXTRA_TEXT = 60, MAX_TEILE = 80, MAX_REISEN = 30, MAX_NAME = 40, MAX_MENGE = 99;
// Einträge bei „Außerdem einpacken“: { text, gepackt, menge (1–99 oder null), selbst (Anzahl selbst eingestellt), eigen (selbst eingetragen) }
const neueExtras = e => kofferExtras(e).map(text => ({ text, gepackt: false, menge: kofferMenge(text, e), selbst: false, eigen: false }));
// Seit 0.31 (Durchsicht 19.11.2026): Ändert sich die Reise, passen sich die Einträge der App an. Vorher blieb z. B. „Unterwäsche 6×“
// stehen, auch nach dem Wechsel auf 10 Tage ohne Waschen und neuem Packen. Jetzt: Die Anzahl bei Unterwäsche und Socken folgt der
// Reise (außer sie hat sie selbst eingestellt), neue Standard-Einträge kommen dazu (z. B. Regenschirm bei Regen), Standard-Einträge,
// die nicht mehr passen, gehen weg, solange sie nicht abgehakt sind. Selbst eingetragene bleiben immer.
function extrasAnpassen(liste, vorher, nachher) {
  const alt = new Set(kofferExtras(vorher)), neu = kofferExtras(nachher), bleibt = new Set(neu), da = new Set(liste.map(x => x.text));
  const out = liste.filter(x => x.eigen || x.gepackt || !alt.has(x.text) || bleibt.has(x.text))
    .map(x => { const n = kofferMenge(x.text, nachher); return !x.selbst && n !== null ? { ...x, menge: n } : x; });
  for (const text of neu) if (!alt.has(text) && !da.has(text) && out.length < MAX_EXTRAS) out.push({ text, gepackt: false, menge: kofferMenge(text, nachher), selbst: false, eigen: false });
  return out;
}
const leer = () => ({ eingaben: { tage: null, temperatur: null, wetter: [], anlaesse: [], waschen: false, handgepaeck: false },
  nrs: null, gepackt: [], tage: null, luecken: [], tipps: [], extras: null, quelle: null, gepacktFuer: null,
  todos: [], orte: [], ziel: null, // seit 0.41 To-dos und Reiseziel, seit 0.43 „Orte & Ideen“ statt Tagesplan (reiseplan.js)
  eigene: [], // seit 0.47 eigene Outfits (seit 0.50 ohne Tag)
  wegTage: [], keineVorschlaege: false, // seit 0.48 entfernte Vorschläge (ihre Nummern) bzw. alle Vorschläge aus, bis neu gepackt wird
  foto: false }); // seit 0.50: Foto für die Reise (liegt in „fotos“ unter "reise:<id>", speicher.js)
let reisen = null;           // [{ id, name, erstellt, geaendert, ...wie leer() }] aus meta „reisen“, beim ersten Öffnen geladen
let aendern = false;         // „✏️ Teile ändern“ ist an (pro Sitzung)
// Eigene Outfits (seit 0.47, Wunsch 10.12.2026: „wie bei gespeicherten Outfits selber welche zusammenstellen für die Tage der Reise.
// Aktuell ist es ja nur die Idee der KI“). eigene = [{ titel (freiwillig), nrs }]. Seine Teile kommen in die Packliste und bleiben dort,
// auch wenn App oder Chat neu packen. bearbeite = das Outfit, das gerade zusammengestellt wird (pro Sitzung, nur für diese Reise).
// Seit 0.50 ohne Tage (Idee vom 16.12.2026: Unterwegs entscheidet sie selbst, was sie wann anzieht). Vorher ersetzte ein eigenes
// Outfit den Vorschlag für seinen Tag; jetzt stehen beide da, und „Übernehmen und ändern“ blendet den Vorschlag aus, aus dem es entsteht.
const MAX_EIGENE = 30, MAX_EIGEN_TEILE = 12, MAX_EIGEN_TITEL = 40, MAX_TAG = 30;
let bearbeite = null; // { id (Reise), index (-1 = neu), titel, nrs, von (der Vorschlag, aus dem es entsteht: { titel, chat }) }
// „Teile ändern“ (seit 0.49, iPhone-Test 12.12.2026: „manchmal springen sie wieder rein“ und „ich hab nicht die Möglichkeit, mehrere
// anzutippen und gleichzeitig zu löschen“): Teile antippen = auswählen (nichts verschiebt sich), unten „🗑 Herausnehmen“ für alle auf
// einmal, danach „↺ Zurücklegen“. 0.48 zeigte herausgenommene Teile in „Gerade herausgenommen“ direkt unter der letzten Gruppe, das sah
// aus, als wären sie wieder drin. nrs = ausgewählt, weg = in dieser Runde herausgenommen (nicht unter „Dazu nehmen“),
// rueck = Stand vor dem letzten Herausnehmen (für „Zurücklegen“, bis sich sonst etwas ändert). Gilt, solange „Teile ändern“ an ist.
let auswahl = { id: null, nrs: new Set(), weg: new Set(), rueck: null };
// Nummer eines Vorschlags: „Outfit 3 · Strand“ (App, seit 0.50), „Outfit 2 (Stadtbummel)“ (Chat, seit 0.50), „Tag 1 (Ankunft)“ (bis 0.49)
const nummerVon = titel => { const m = /^\s*(?:Tag|Outfit|Look)\s+(\d{1,2})\b/i.exec(titel || ""); const n = m ? Number(m[1]) : 0; return n >= 1 && n <= MAX_TAG ? n : null; };
const eigenTitel = (o, i) => o.titel || `Eigenes Outfit ${i + 1}`;
const neueId = () => "r" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const ID = /^r[a-z0-9]{1,40}$/;
// Eine Reise ohne Namen, ohne Angaben und ohne Packliste (z. B. „＋ Neue Reise“ angetippt und gleich wieder zurück) zählt nicht
const leerReise = r => !r.name && r.nrs === null && !r.extras && !r.eingaben.tage && !r.eingaben.temperatur && !r.eingaben.wetter.length && !r.eingaben.anlaesse.length &&
  !r.todos?.length && !r.orte?.length && !r.ziel && !r.eigene?.length && !r.foto;

/* ---------- Speichern und Laden ---------- */
const zahlen = (v, max) => Array.isArray(v) ? [...new Set(v.filter(n => Number.isInteger(n) && n > 0 && n <= 999999))].slice(0, max) : [];
const texte = (v, erlaubt) => Array.isArray(v) ? v.filter(x => erlaubt.includes(x)) : [];
// Nur bekannte Felder (der Speicher gehört zwar der App, aber lieber vorsichtig: Was kaputt ist, fällt weg)
function pruefen(o) {
  const k = leer();
  if (!o || typeof o !== "object") return k;
  const e = o.eingaben && typeof o.eingaben === "object" ? o.eingaben : {};
  k.eingaben = { tage: KOFFER_TAGE.includes(e.tage) ? e.tage : null, temperatur: Object.hasOwn(TEMPERATUREN, e.temperatur) ? e.temperatur : null,
    wetter: texte(e.wetter, WETTER), anlaesse: texte(e.anlaesse, KOFFER_ANLAESSE), waschen: e.waschen === true, handgepaeck: e.handgepaeck === true };
  if (Array.isArray(o.nrs)) k.nrs = zahlen(o.nrs, MAX_TEILE);
  k.gepackt = zahlen(o.gepackt, MAX_TEILE);
  // Titel bis 60 Zeichen (seit 0.30, vorher 30: „Tag 3 (Sightseeing & Abend im“ war abgeschnitten)
  if (Array.isArray(o.tage)) k.tage = o.tage.slice(0, 30).map(t => ({ titel: typeof t?.titel === "string" ? clean(t.titel).slice(0, 60) : null, nrs: zahlen(t?.nrs, 12) })).filter(t => t.titel && t.nrs.length);
  k.luecken = Array.isArray(o.luecken) ? o.luecken.filter(x => typeof x === "string").slice(0, 10).map(x => x.slice(0, 200)) : [];
  k.tipps = Array.isArray(o.tipps) ? o.tipps.filter(x => typeof x === "string").slice(0, 6).map(x => x.slice(0, 200)) : [];
  // menge seit 0.30: Zahl 1–99 oder null (keine Anzahl). Ältere Reisen kennen das Feld nicht: Dort bekommen Unterwäsche und Socken den Vorschlag.
  if (Array.isArray(o.extras)) k.extras = o.extras.filter(x => typeof x?.text === "string" && clean(x.text)).slice(0, MAX_EXTRAS)
    .map(x => { const text = clean(x.text).slice(0, MAX_EXTRA_TEXT);
      return { text, gepackt: x.gepackt === true, menge: Number.isInteger(x.menge) && x.menge >= 1 && x.menge <= MAX_MENGE ? x.menge : x.menge === undefined ? kofferMenge(text, k.eingaben) : null,
        selbst: x.selbst === true, eigen: x.eigen === true }; });
  k.quelle = o.quelle === "chat" ? "chat" : o.quelle === "app" ? "app" : null;
  k.gepacktFuer = typeof o.gepacktFuer === "string" ? o.gepacktFuer.slice(0, 1000) : null;
  // Der Tagesplan aus 0.41 wird zu Orten (nichts geht verloren)
  k.todos = todosPruefen(o.todos); k.orte = ortePruefen(Array.isArray(o.orte) ? o.orte : orteAusPlan(o.plan)); k.ziel = zielPruefen(o.ziel);
  // Bis 0.49 hatte ein eigenes Outfit einen Tag und ersetzte den Vorschlag für diesen Tag. Seit 0.50 gibt es keine Tage mehr:
  // Der Tag kommt vorn in den Namen („Tag 2 · Abendessen“), und der Vorschlag mit dieser Nummer bleibt ausgeblendet wie vorher.
  const eigene = Array.isArray(o.eigene) ? o.eigene.slice(0, MAX_EIGENE).map(x => {
    const tag = Number.isInteger(x?.tag) && x.tag >= 1 && x.tag <= MAX_TAG ? x.tag : null;
    const titel = typeof x?.titel === "string" ? clean(x.titel).slice(0, MAX_EIGEN_TITEL) || null : null;
    return { tag, titel: tag ? [`Tag ${tag}`, titel].filter(Boolean).join(" · ").slice(0, MAX_EIGEN_TITEL) : titel, nrs: zahlen(x?.nrs, MAX_EIGEN_TEILE) };
  }).filter(x => x.nrs.length) : [];
  k.eigene = eigene.map(({ titel, nrs }) => ({ titel, nrs }));
  k.wegTage = [...new Set([...zahlen(o.wegTage, MAX_TAG), ...eigene.map(x => x.tag).filter(Boolean)])].filter(n => n <= MAX_TAG);
  k.keineVorschlaege = o.keineVorschlaege === true;
  k.foto = o.foto === true;
  return k;
}
const zeit = v => typeof v === "string" && v.length < 40 && !isNaN(Date.parse(v)) ? new Date(v).toISOString() : null;
// Liste der Reisen prüfen, auch beim Laden einer Sicherung (zip-ansicht.js). gibtEs = Set der Nummern, die es gibt (sonst alle lassen)
export function reisenPruefen(liste, gibtEs = null) {
  const ids = new Set(), jetzt = new Date().toISOString();
  return (Array.isArray(liste) ? liste : []).slice(0, MAX_REISEN).map(o => {
    const r = pruefen(o);
    let id = typeof o?.id === "string" && ID.test(o.id) ? o.id : neueId();
    while (ids.has(id)) id = neueId();
    ids.add(id);
    const da = n => !gibtEs || gibtEs.has(n);
    if (r.nrs) r.nrs = r.nrs.filter(da);
    r.gepackt = r.gepackt.filter(n => da(n) && (!r.nrs || r.nrs.includes(n))); // Haken nur für Teile auf der Liste
    if (r.tage) r.tage = r.tage.map(t => ({ ...t, nrs: t.nrs.filter(da) })).filter(t => t.nrs.length);
    r.eigene = r.eigene.map(x => ({ ...x, nrs: x.nrs.filter(da) })).filter(x => x.nrs.length);
    return { id, name: typeof o?.name === "string" ? clean(o.name).slice(0, MAX_NAME) || null : null, erstellt: zeit(o?.erstellt) || jetzt, geaendert: zeit(o?.geaendert) || jetzt, ...r };
  }).filter(r => !leerReise(r));
}
async function laden() {
  if (reisen) return reisen;
  try {
    let roh = await getMeta("reisen");
    // Vor den Namen gab es (nur in der Testkopie) einen einzigen Koffer in meta „koffer“: wird zur ersten Reise
    if (!Array.isArray(roh)) { const alt = await getMeta("koffer"); roh = alt && typeof alt === "object" ? [alt] : []; }
    reisen = reisenPruefen(roh);
  } catch (e) { console.error(e); reisen = []; }
  return reisen;
}
// r = die geänderte Reise (bekommt den Zeitpunkt, die Liste „Deine Reisen“ sortiert danach).
// merken = zählt für „Seit deiner letzten Sicherung …“ (meta „sonstGeaendert“, seit 0.31, Durchsicht 19.11.2026: Reisen stehen in der
// Sicherung, aber Änderungen daran meldete die App nicht). Nur Abhaken zählt nicht, sonst wäre nach jedem Häkchen eine Sicherung „fällig“.
const speichern = (r = null, merken = true) => {
  const jetzt = new Date().toISOString();
  if (r) r.geaendert = jetzt;
  return Promise.all([setMeta("reisen", reisen.filter(x => !leerReise(x))), merken ? setMeta("sonstGeaendert", jetzt) : null])
    .catch(e => fehlerToast("Speichern hat nicht geklappt", e));
};
const eingabenSchluessel = e => JSON.stringify([e.tage, e.temperatur, e.wetter, e.anlaesse, e.waschen, e.handgepaeck]);
const fuerText = e => [e.tage && `${e.tage} ${e.tage === 1 ? "Tag" : "Tage"}`, e.temperatur, ...e.wetter, ...e.anlaesse].filter(Boolean).join(" · ");
const kurzText = e => [e.tage && `${e.tage} ${e.tage === 1 ? "Tag" : "Tage"}`, e.temperatur].filter(Boolean).join(" · ");
function neueReise() {
  if (reisen.filter(r => !leerReise(r)).length >= MAX_REISEN) { toast(`Höchstens ${MAX_REISEN} Reisen. Lösch zuerst eine alte.`); return null; }
  const jetzt = new Date().toISOString(), r = { id: neueId(), name: null, erstellt: jetzt, geaendert: jetzt, ...leer() };
  reisen.unshift(r);
  aendern = false;
  return r;
}

// „Outfit pro Tag“ der App nur neu rechnen, wenn sich Packliste, Teile oder Reise ändern (seit 0.31, Durchsicht 19.11.2026: vorher bei
// jedem Häkchen; bei sehr langen Listen dauerte das am PC fast 2 Sekunden)
let tageMerk = { schluessel: null, plan: [] };
function tageVon(teile, e, mitStil) {
  const s = JSON.stringify([teile.map(t => [t.nr, t.geaendert || ""]), eingabenSchluessel(e), mitStil.mode]);
  if (tageMerk.schluessel !== s) tageMerk = { schluessel: s, plan: kofferTage(teile, e, mitStil) };
  return tageMerk.plan;
}

/* ---------- Ansicht ---------- */
// Seit 0.50 (Idee vom 16.12.2026, nach dem iPhone-Test 12.–15.12.2026: die Seite der Reise war mit allen Klappen untereinander sehr lang):
// Die Reise ist eine Seite mit Kacheln wie die Startseite. Jede Kachel öffnet ihren Bereich in einem eigenen Fenster. fenster = welches
// Fenster offen ist (null = die Seite der Reise), steht im Verlauf („‹ Zurück“ führt zur Reise) und wird über einen Neustart gemerkt
// (schrank.js sitzungMerken, geprüft mit dieser Liste).
// Seit 0.51 dazu „bearbeiten“ (Foto, Name, Kopieren, Löschen).
export const REISE_FENSTER = ["angaben", "packliste", "outfits", "extras", "todo", "orte", "chat", "bearbeiten"];
// Foto für die Reise (seit 0.50): wie das Foto vom Look neu gezeichnet (groß und Vorschau), damit nur ein sauberes JPG gespeichert wird
async function fotoAusDatei(datei) {
  const img = await loadImage(datei);
  try {
    const [gross, klein] = await Promise.all([alsJpg(img, 1200), alsJpg(img, 400)]);
    return { gross: await gross.arrayBuffer(), klein: await klein.arrayBuffer() };
  } finally { URL.revokeObjectURL(img.src); }
}
// Kachel auf der Seite der Reise (seit 0.51 nur noch Packliste bzw. Koffer packen und Outfits): Fotos der Teile (ab 4 als Mosaik,
// sonst eins) oder ein Strich-Symbol (zeichen.js), darunter Name und Stand. hervor = etwas wartet (z. B. die Antwort vom Chat)
function reiseKachel(name, stand, teile, symbol, bild, onclick, hervor = false) {
  const fotos = teile.length >= 4 ? teile.slice(0, 4) : teile.slice(0, 1);
  return el("button", { type: "button", class: "kachel reise-kachel" + (hervor ? " hervor" : ""), onclick },
    fotos.length ? el("span", { class: fotos.length === 1 ? "mosaik eins" : "mosaik" }, ...fotos.map(t => el("img", { src: bild(t.vorschau), alt: "", loading: "lazy" })))
      : el("span", { class: "mosaik leer", "aria-hidden": "true" }, zeichen(symbol)),
    el("span", { class: "name" }, name), stand ? el("span", { class: "anzahl" }, stand) : null);
}
// Zeile in der Liste unter den Kacheln (seit 0.51, iPhone-Test 16.12.2026: „Die Seite sieht irgendwie hässlich aus“ – vorher war jeder
// Bereich eine große Kachel mit kleinem Emoji, das wirkte wie Platzhalter, und es passten nur vier auf den Bildschirm). Wie in den
// iPhone-Einstellungen: Symbol, Name, rechts der Stand, ›
function reiseZeile(name, stand, symbol, onclick, hervor = false) {
  return el("button", { type: "button", class: "reise-zeile" + (hervor ? " hervor" : ""), onclick },
    el("span", { class: "reise-zeile-sym", "aria-hidden": "true" }, zeichen(symbol)), el("span", { class: "reise-zeile-name" }, name),
    stand ? el("span", { class: "reise-zeile-stand" }, stand) : null, el("span", { class: "reise-zeile-pfeil", "aria-hidden": "true" }, "›"));
}

// id = die geöffnete Reise (ohne id: Liste „Deine Reisen“). kopf(titel, unter, rechts) baut den Kopf mit „‹ Zurück“ (schrank.js).
// bild(blob) = Bild-Adresse (schrank.js gibt sie beim nächsten Zeichnen frei), oeffnen(nr) = Teil ansehen, nav = { go, ersetze, back },
// fenster = siehe REISE_FENSTER
export async function renderKoffer(box, kopf, id, items, stil, bild, oeffnen, neuZeichnen, nav, fenster = null) {
  await laden();
  if (!id) return renderUebersicht(box, kopf, items, bild, nav);
  const koffer = reisen.find(r => r.id === id);
  if (!koffer) return nav.ersetze({ v: "koffer" });
  const e = koffer.eingaben, pool = kandidaten(items), nachNr = new Map(items.map(t => [t.nr, t]));
  const mitStil = { mode: stilAktuell(stil).mode };
  const gepackt = koffer.nrs !== null;
  // Ein Fenster, das es gerade nicht gibt (z. B. die Packliste nach „Koffer leeren“ oder nach einem Neustart): zur Seite der Reise
  if (fenster && (!REISE_FENSTER.includes(fenster) || (fenster === "packliste" && !gepackt) || (fenster === "extras" && !koffer.extras)))
    return nav.ersetze({ v: "koffer", id: koffer.id });
  const zuFenster = f => nav.go({ v: "koffer", id: koffer.id, fenster: f });
  const reiseName = koffer.name || "Neue Reise";
  const aenderung = felder => {
    const vorher = { ...e };
    Object.assign(e, felder);
    if (koffer.extras) koffer.extras = extrasAnpassen(koffer.extras, vorher, e);
    speichern(koffer); neuZeichnen();
  };
  // Beim Packen (App oder Chat): vorhandene Einträge behalten, Anzahlen zur jetzigen Reise (ältere Reisen aus 0.30 hatten evtl. alte Zahlen)
  const extrasJetzt = () => koffer.extras ? extrasAnpassen(koffer.extras, e, e) : neueExtras(e);
  if (bearbeite && bearbeite.id !== koffer.id) bearbeite = null;
  // Neu zeichnen und ganz nach oben (seit 0.49, iPhone-Test 12.12.2026: „springt auf eine leere Seite, die ist ganz unten“): Beim
  // Neuzeichnen bliebe sonst die alte Stelle samt gehaltener Höhe der alten Seite. Seit 0.50 beim Öffnen und Schließen von „Outfit zusammenstellen“.
  const nachOben = () => Promise.resolve(neuZeichnen()).then(() => { const r = document.getElementById("rahmen"); if (r) r.scrollTop = 0; box.style.minHeight = ""; });
  const gibtEs = n => { const t = nachNr.get(n); return !!t && !t.geloescht && t.verkauf !== "verkauft"; };
  const mitEigenen = nrs => [...new Set([...nrs, ...koffer.eigene.flatMap(o => o.nrs).filter(gibtEs)])].slice(0, MAX_TEILE);
  const knopf = (text, f, klasse = "btn") => { const k = el("button", { type: "button", class: klasse }, text); k.onclick = f; return k; };
  const entsorgen = f => { const alt = box.dispose; box.dispose = () => { alt?.(); f(); }; };

  // --- Was in der Packliste ist (für die Kacheln und die Fenster) ---
  const drin = (koffer.nrs || []).map(n => nachNr.get(n));
  const fehlt = (koffer.nrs || []).filter((n, i) => !drin[i] || drin[i].geloescht || drin[i].verkauf === "verkauft");
  const teile = drin.filter(t => t && !t.geloescht && t.verkauf !== "verkauft");
  const hak = new Set(koffer.gepackt), extras = koffer.extras || [];
  // Nur die Kleidung (seit 0.49, iPhone-Test 15.12.2026: „Wo sind die anderen aus der Packliste? Die Zahl passt nicht“): Vorher zählte
  // „Außerdem einpacken“ mit, das eine eigene Zahl hat.
  const zahl = teile.filter(t => hak.has(t.nr)).length, gesamt = teile.length;

  // --- Vorschläge für Outfits (aus der Chat-Antwort, sonst von der App aus genau diesen Teilen) ---
  // Aus dem Chat: Teile, die nicht mehr im Koffer sind (z. B. inzwischen im Papierkorb), fallen nur aus ihrem Outfit heraus (seit 0.31;
  // vorher ersetzte die App dann alle Chat-Outfits still durch ihre eigenen). Von der App nur, wenn App oder Chat gepackt haben (seit 0.47:
  // Besteht die Packliste nur aus eigenen Outfits, wären es Vorschläge aus genau diesen wenigen Teilen).
  // Seit 0.50 heißen sie „Outfit 1 · Strand“ statt „Tag 1 · Strand“: so viele wie Tage, aber an keinen Tag gebunden.
  const imKoffer = new Set(teile.map(t => t.nr));
  const ausChat = (koffer.tage || []).map(d => ({ titel: d.titel, nrs: d.nrs.filter(n => imKoffer.has(n)), chat: true })).filter(d => d.nrs.length);
  const plan = !gepackt ? [] : ausChat.length ? ausChat : koffer.quelle ? tageVon(teile, e, mitStil).map(d => ({ titel: `Outfit ${d.tag} · ${d.anlass}`, nrs: d.nrs })) : [];
  const weg = new Set(koffer.wegTage);
  const vorschlaege = koffer.keineVorschlaege ? [] : plan.filter(d => !weg.has(nummerVon(d.titel)));
  // Seit 0.48 (iPhone-Test 10.12.2026: „einzelne Outfits entfernen geht gar nicht“): Entfernte Vorschläge merkt sich die Reise (wegTage =
  // ihre Nummern), bis App oder Chat neu packen; „wieder zeigen“ holt sie zurück
  const vorschlagVerstecken = d => {
    const n = nummerVon(d.titel);
    if (n) koffer.wegTage = [...new Set([...koffer.wegTage, n])];
    // Chat-Outfit ohne Nummer: aus der Antwort streichen; ist dann keins mehr übrig, keine Vorschläge der App an seiner Stelle
    else if (d.chat) { koffer.tage = (koffer.tage || []).filter(t => t.titel !== d.titel); if (!koffer.tage.length) koffer.keineVorschlaege = true; }
  };

  // --- Packen lassen (App) ---
  const packen = () => {
    if (!e.tage) return toast("Tippe zuerst an, wie viele Tage du unterwegs bist.");
    if (!pool.length) return toast("Sobald du Kleidung gespeichert hast, geht es hier los.");
    if (gepackt && !confirm("Neu packen?\n\nDie Packliste wird neu zusammengestellt. Teile, die wieder dabei sind, bleiben abgehakt.")) return;
    const r = kofferPacken(e, pool, mitStil);
    if (!r.nrs.length) return toast("Dafür passt noch nichts aus deinem Kleiderschrank.");
    const nrs = mitEigenen(r.nrs); // Teile der eigenen Outfits bleiben im Koffer
    Object.assign(koffer, { nrs, gepackt: koffer.gepackt.filter(n => nrs.includes(n)), tage: null, luecken: r.luecken, tipps: r.tipps,
      extras: extrasJetzt(), quelle: "app", gepacktFuer: eingabenSchluessel(e), wegTage: [], keineVorschlaege: false });
    aendern = false; speichern(koffer);
    toast(`${nrs.length} Teile eingepackt – jetzt abhaken, was im Koffer ist`);
    nav.ersetze({ v: "koffer", id: koffer.id, fenster: "packliste" }); // gleich die Packliste, „‹ Zurück“ führt zur Reise
  };

  // --- Mit ChatGPT oder Gemini ---
  // id: Jede Reise hat ihre eigene Chat-Antwort; name kommt mit in die Anfrage („Reise: Kreta Sommer 2026“)
  // eigene (seit 0.47): Die selbst zusammengestellten Outfits stehen in der Anfrage, damit der Chat sie übernimmt und nur den Rest plant
  const eigeneFuerChat = koffer.eigene.map((o, i) => ({ titel: eigenTitel(o, i), nrs: o.nrs.filter(n => nachNr.has(n)) })).filter(o => o.nrs.length);
  const frage = { koffer: { ...e, id: koffer.id, name: koffer.name, eigene: eigeneFuerChat }, uebernehmen: (nrs, tage) => {
    const neu = mitEigenen(nrs.filter(n => nachNr.has(n))), da = new Set(neu);
    // Outfits nur mit Teilen, die auch in der Packliste sind (seit 0.31: Stand in einem Outfit ein Teil aus dem Papierkorb, ersetzte die App
    // vorher alle Outfits aus dem Chat still durch ihre eigenen)
    const tageDa = tage.map(t => ({ ...t, nrs: t.nrs.filter(n => da.has(n)) })).filter(t => t.nrs.length);
    Object.assign(koffer, { nrs: neu, gepackt: koffer.gepackt.filter(n => da.has(n)), tage: tageDa.length ? tageDa : null, luecken: [], tipps: [],
      extras: extrasJetzt(), quelle: "chat", gepacktFuer: eingabenSchluessel(e), wegTage: [], keineVorschlaege: false });
    aendern = false; speichern(koffer);
    toast(`${neu.length} Teile aus der Antwort eingepackt`);
    nav.ersetze({ v: "koffer", id: koffer.id, fenster: "packliste" });
  } };

  const hilfe = { speichern, neuZeichnen, entsorgen };
  const fensterKopf = titel => kopf(titel, reiseName);
  // „Tage und Wetter“ statt „Reise ändern“ (seit 0.51: neben „Bearbeiten“ wäre sonst unklar, was wo geändert wird)
  if (fenster === "angaben") return fill(box, fensterKopf(gepackt ? "🌤 Tage und Wetter" : "🧳 Koffer packen"), angabenTeil());
  if (fenster === "bearbeiten") return fill(box, fensterKopf("✏️ Reise bearbeiten"), ...bearbeitenTeil());
  if (fenster === "packliste") return packlisteZeigen();
  if (fenster === "outfits") return bearbeite ? fill(box, fensterKopf(bearbeite.index >= 0 ? "👗 Outfit ändern" : "👗 Outfit zusammenstellen"), editorTeil(bearbeite))
    : fill(box, fensterKopf("👗 Outfits"), ...outfitsTeil());
  if (fenster === "extras") return fill(box, fensterKopf("🧴 Außerdem einpacken"), extrasTeil());
  if (fenster === "todo") return fill(box, fensterKopf("✅ Zu erledigen"), todoTeil(koffer, hilfe));
  if (fenster === "orte") return fill(box, fensterKopf("📍 Orte & Ideen"), orteTeil(koffer, hilfe));
  if (fenster === "chat") return fill(box, fensterKopf("💬 Mit ChatGPT oder Gemini"), chatgptPanel(items, stil, frage, t => miniKachel(t, bild, oeffnen)));
  return seiteZeigen();

  /* ----- Die Seite der Reise: Kopf mit „Bearbeiten“, Foto, zwei Kacheln, darunter die Liste ----- */
  function seiteZeigen() {
    // Wer zur Reise zurückgeht, beendet „Teile ändern“ und ein halb zusammengestelltes Outfit
    aendern = false; bearbeite = null;
    // „Bearbeiten“ oben rechts (seit 0.51, iPhone-Test 16.12.2026: „Foto für die Reise da unten macht keinen Sinn, unter Umbenennen macht
    // es mehr Sinn, und statt Umbenennen kann man was anderes nehmen“): öffnet ein Fenster mit Foto, Name, Kopieren und Löschen.
    // Vorher (0.49/0.50) „✏️ Umbenennen“ mit Feld direkt auf der Seite, Foto/Kopieren/Löschen als Knöpfe ganz unten.
    const bearbeitenKnopf = el("button", { type: "button", class: "kopf-knopf" }, "Bearbeiten");
    bearbeitenKnopf.onclick = () => zuFenster("bearbeiten");
    const unter = [koffer.ziel, kurzText(e)].filter(Boolean).join(" · ") || "Tippe an, was du brauchst: Koffer packen, To-dos, Orte.";

    // Oben zwei Kacheln mit Fotos (vor dem Packen „Koffer packen“ statt der Packliste), darunter alles andere als Liste (seit 0.51)
    const lang = (n, von, wort) => von ? (n === von ? `✓ alles ${wort}` : `${n} von ${von} ${wort}`) : null;
    const kurz = (n, von) => von ? (n === von ? "✓ alles" : `${n} von ${von}`) : null;
    const todosFertig = koffer.todos.filter(x => x.erledigt).length;
    const wartet = chatWartet(frage), antwortDa = !gepackt && chatHatAntwort(frage);
    // Kurz, damit „Mit dem Chat packen“ in eine Zeile passt (seit 0.51)
    const chatStand = wartet ? "wartet" : antwortDa ? "Antwort da" : koffer.quelle === "chat" ? "✓ gepackt" : null;
    const outfitZahl = koffer.eigene.length + vorschlaege.length;
    const outfitFotos = (koffer.eigene[0]?.nrs || vorschlaege[0]?.nrs || []).filter(gibtEs).map(n => nachNr.get(n));
    const kacheln = [
      gepackt ? reiseKachel("Packliste", lang(zahl, gesamt, "eingepackt") || "leer", teile, "koffer", bild, () => zuFenster("packliste"))
        : reiseKachel("Koffer packen", kurzText(e) || "Tage, Wetter, Pläne", [], "koffer", bild, () => zuFenster("angaben")),
      reiseKachel("Outfits", outfitZahl ? `${outfitZahl} ${outfitZahl === 1 ? "Outfit" : "Outfits"}` : "selbst zusammenstellen", outfitFotos, "buegel", bild, () => zuFenster("outfits"))];
    const z = {
      extras: koffer.extras ? reiseZeile("Außerdem einpacken", kurz(extras.filter(x => x.gepackt).length, extras.length), "flasche", () => zuFenster("extras")) : null,
      todo: reiseZeile("Zu erledigen", kurz(todosFertig, koffer.todos.length), "haken", () => zuFenster("todo")),
      orte: reiseZeile("Orte & Ideen", koffer.orte.length ? String(koffer.orte.length) : null, "nadel", () => zuFenster("orte")),
      chat: reiseZeile("Mit dem Chat packen", chatStand, "blase", () => zuFenster("chat"), wartet || antwortDa),
      angaben: gepackt ? reiseZeile("Tage und Wetter", kurzText(e) || null, "wolke", () => zuFenster("angaben")) : null };
    const zeilen = gepackt ? [z.extras, z.todo, z.orte, z.chat, z.angaben] : [z.chat, z.todo, z.orte, z.extras];
    fill(box, kopf(reiseName, unter, bearbeitenKnopf), koffer.foto ? reiseFotoBox() : null,
      el("div", { class: "kacheln reise-kacheln" }, ...kacheln), el("div", { class: "reise-liste" }, ...zeilen.filter(Boolean)));
  }

  // Foto der Reise (seit 0.50) als breites Bild; die Höhe steht schon vor dem Laden fest, damit nichts springt. Antippen = groß ansehen
  function reiseFotoBox() {
    const fotoBox = el("div", { class: "reise-foto" });
    getReiseFoto(koffer.id).then(b => {
      if (!b) { fotoBox.remove(); return; }
      const u = bild(b), img = el("img", { src: u, alt: "Foto der Reise" });
      img.onclick = () => zeigeGross(u, "Foto der Reise");
      fotoBox.append(img);
    }).catch(err => console.error(err));
    return fotoBox;
  }

  /* ----- Fenster „Bearbeiten“ (seit 0.51): Foto, Name, Kopieren und Löschen an einer Stelle ----- */
  function bearbeitenTeil() {
    const fotoEingabe = el("input", { type: "file", accept: "image/*", hidden: true });
    fotoEingabe.onchange = async () => {
      const datei = fotoEingabe.files[0]; fotoEingabe.value = "";
      if (!datei) return;
      try { await setReiseFoto(koffer.id, await fotoAusDatei(datei)); koffer.foto = true; await speichern(koffer); toast("Foto gespeichert"); neuZeichnen(); }
      catch (err) { fehlerToast("Foto ging nicht", err); console.error(err); }
    };
    // Ohne Foto: ein gestrichelter Platz zum Antippen; mit Foto: das Foto, darunter ändern und entfernen
    const fotoTeil = koffer.foto
      ? el("div", { class: "reise-foto-teil" }, reiseFotoBox(), el("div", { class: "actions" }, el("label", { class: "btn datei" }, "📷 Foto ändern", fotoEingabe),
          knopf("Foto entfernen", async () => {
            if (!confirm("Foto der Reise entfernen?")) return;
            try { await setReiseFoto(koffer.id, null); koffer.foto = false; await speichern(koffer); neuZeichnen(); } catch (err) { fehlerToast("Hat nicht geklappt", err); }
          })))
      : el("label", { class: "reise-foto leer" }, zeichen("kamera"), el("span", { class: "reise-foto-text" }, "Foto für die Reise"),
          el("span", { class: "hint" }, "z. B. vom Reiseziel – es steht dann oben auf der Reise"), fotoEingabe);

    // Name: gespeichert beim Tippen (kurz verzögert) und spätestens beim Verlassen, ohne Neuzeichnen (sonst ginge die Tastatur zu)
    const name = el("input", { type: "text", class: "feld-eingabe", maxLength: MAX_NAME, value: koffer.name || "", placeholder: "z. B. Kreta Sommer 2026",
      autocomplete: "off", enterKeyHint: "done", "aria-label": "Name der Reise" });
    let warten = null;
    const nameSpeichern = () => {
      clearTimeout(warten); warten = null;
      const neu = clean(name.value).slice(0, MAX_NAME) || null;
      if (neu !== koffer.name) { koffer.name = neu; speichern(koffer); }
    };
    name.oninput = () => { clearTimeout(warten); warten = setTimeout(nameSpeichern, 600); };
    name.onchange = nameSpeichern;
    name.onkeydown = ev => { if (ev.key === "Enter") name.blur(); };
    entsorgen(() => { if (warten) nameSpeichern(); });

    // Kopie für eine neue Reise (z. B. nächstes Jahr wieder Kreta) und Löschen; bei einer leeren Reise gibt es beides nicht
    const kopieren = knopf("📋 Als neue Reise kopieren", async () => {
      nameSpeichern();
      const neu = neueReise();
      if (!neu) return;
      const kopie = JSON.parse(JSON.stringify({ eingaben: e, nrs: koffer.nrs, tage: koffer.tage, luecken: koffer.luecken, tipps: koffer.tipps, quelle: koffer.quelle, gepacktFuer: koffer.gepacktFuer,
        ziel: koffer.ziel, orte: koffer.orte.map(x => ({ ...x, erledigt: false })), todos: koffer.todos.map(x => ({ ...x, erledigt: false })), eigene: koffer.eigene,
        wegTage: koffer.wegTage, keineVorschlaege: koffer.keineVorschlaege }));
      Object.assign(neu, kopie, { name: koffer.name ? `${koffer.name} (Kopie)`.slice(0, MAX_NAME) : null, gepackt: [],
        extras: koffer.extras ? koffer.extras.map(x => ({ text: x.text, gepackt: false, menge: x.menge ?? null, selbst: !!x.selbst, eigen: !!x.eigen })) : null });
      // Das Foto kommt mit (seit 0.50); klappt das nicht, bleibt die Kopie ohne Foto
      if (koffer.foto) neu.foto = await reiseFotoKopieren(koffer.id, neu.id).then(() => true, err => { console.error(err); return false; });
      speichern(neu); toast("Kopie angelegt, alle Haken sind wieder offen. Den Namen änderst du oben mit „Bearbeiten“.");
      nav.ersetze({ v: "koffer", id: neu.id }); // „‹ Zurück“ führt dann zur alten Reise
    });
    const loeschen = knopf("🗑 Reise löschen", () => {
      if (!confirm(`${koffer.name ? `„${koffer.name}“` : "Diese Reise"} löschen?\n\nPackliste, Haken, To-dos, Orte, Foto und die Chat-Antwort dazu sind dann weg. Deine Kleidung bleibt, wie sie ist.`)) return;
      clearTimeout(warten); warten = null;
      reisen = reisen.filter(r => r !== koffer); chatMerkLeeren({ koffer: { id: koffer.id } }); speichern();
      if (koffer.foto) setReiseFoto(koffer.id, null).catch(err => console.error(err));
      // Zwei Schritte zurück (dieses Fenster und die Seite der Reise), sonst stünde die Liste „Deine Reisen“ zweimal im Verlauf
      toast("Reise gelöscht"); nav.zurueck(2);
    });
    const istLeer = leerReise(koffer);
    return [fotoTeil, el("div", { class: "panel" }, field("Name der Reise", "freiwillig", name)),
      istLeer ? null : el("div", { class: "reise-abschnitt" }, el("div", { class: "actions wrap" }, kopieren, loeschen),
        el("p", { class: "hint" }, "Kopieren z. B. für nächstes Jahr: Packliste, To-dos, Orte und Foto kommen mit, alle Haken sind wieder offen."))];
  }

  /* ----- Fenster „Koffer packen“ bzw. „Reise & neu packen“: Angaben zur Reise ----- */
  function angabenTeil() {
    const einer = (werte, wert, setzen) => choice({ options: werte, selected: wert ? [wert] : [], onChange: sel => setzen(sel[0] || null) }).el;
    const sonst = choice({ options: [WASCHEN, HAND], selected: [e.waschen && WASCHEN, e.handgepaeck && HAND].filter(Boolean), max: 0,
      onChange: sel => aenderung({ waschen: sel.includes(WASCHEN), handgepaeck: sel.includes(HAND) }) });
    return el("div", { class: "panel" },
      field("Wie viele Tage?", null, einer(KOFFER_TAGE.map(String), e.tage ? String(e.tage) : null, x => aenderung({ tage: x ? Number(x) : null }))),
      field("Temperatur", "ungefähr, am Reiseziel", einer(Object.keys(TEMPERATUREN), e.temperatur, x => aenderung({ temperatur: x }))),
      field("Wetter", "Mehrere möglich.", choice({ options: WETTER, selected: e.wetter, max: 0, onChange: sel => aenderung({ wetter: sel }) }).el),
      field("Was hast du vor?", "Mehrere möglich.", choice({ options: KOFFER_ANLAESSE, selected: e.anlaesse, max: 0, onChange: sel => aenderung({ anlaesse: sel }) }).el,
        "Jede Unternehmung bekommt mindestens ein passendes Outfit. Ohne Angabe packt die App für den Alltag."),
      field("Sonst noch", "freiwillig", sonst.el, ["Mit Waschen packt die App höchstens Sachen für 4 Tage.", "Mit Handgepäck packt sie weniger: weniger Oberteile, höchstens 2 Paar Schuhe."]),
      el("div", { class: "actions wrap" }, knopf(gepackt ? "🧳 Neu von der App packen lassen" : "🧳 Von der App packen lassen", packen, "btn primary"),
        knopf("💬 Lieber mit dem Chat packen", () => zuFenster("chat"))),
      mitInfo(el("p", { class: "hint" }, "Die App kennt nur deine Angaben, nicht die Fotos."),
        "Darum packt sie solide, aber schlicht: Teile, die farblich und von der Schick-Stufe gut zusammenpassen, zum Wetter und zu dem, was du vorhast.",
        "Kreativere Ideen (und eigene Wünsche in deinen Worten) bekommst du über ChatGPT oder Gemini („💬 Lieber mit dem Chat packen“)."));
  }

  /* ----- Fenster „Packliste“ ----- */
  function packlisteZeigen() {
    const kachel = (t, an, zeichen, onclick, titel) => {
      // Seit 0.37: das gerade abgehakte Teil ploppt nach dem Neuzeichnen kurz auf (app.css .pop)
      const pop = popNr === t.nr; if (pop) popNr = null;
      const b = el("button", { type: "button", class: "teil mini" + (an ? " markiert" : "") + (pop ? " pop" : ""), title: titel },
        el("span", { class: "bild" }, el("img", { src: bild(t.vorschau), alt: beschreibung(t), loading: "lazy" }), el("span", { class: "plakette" }, nrText(t.nr)),
          el("span", { class: "haken" }, zeichen)),
        el("span", { class: "text" }, `Nr. ${nrText(t.nr)} – ${beschreibung(t)}`));
      b.setAttribute("aria-pressed", an ? "true" : "false");
      b.onclick = onclick;
      return b;
    };
    const umschalten = t => { hak.has(t.nr) ? hak.delete(t.nr) : hak.add(t.nr); koffer.gepackt = [...hak]; speichern(koffer, false); popNr = t.nr; neuZeichnen(); };
    if (!aendern || auswahl.id !== koffer.id) auswahl = { id: koffer.id, nrs: new Set(), weg: new Set(), rueck: null };
    const nrListe = nrs => nrs.map(n => "Nr. " + nrText(n)).join(", ");
    const teileText = n => `${n} ${n === 1 ? "Teil" : "Teile"}`;
    // Alle ausgewählten auf einmal heraus. Sie fallen auch aus den eigenen Outfits (seit 0.47, ein leeres Outfit geht weg).
    // Die Outfits aus dem Chat bleiben (seit 0.48), ein Teil fällt nur aus seinem Outfit heraus (ausChat oben).
    const herausnehmen = () => {
      const nrs = teile.map(t => t.nr).filter(n => auswahl.nrs.has(n));
      if (!nrs.length) return toast("Tippe zuerst die Teile an, die raus sollen.");
      const inOutfits = nrs.filter(n => koffer.eigene.some(o => o.nrs.includes(n)));
      if (inOutfits.length && !confirm(`${nrListe(inOutfits)} ${inOutfits.length === 1 ? "steckt" : "stecken"} in deinen Outfits. Trotzdem herausnehmen?\n\n${inOutfits.length === 1 ? "Es fällt" : "Sie fallen"} dann auch aus den Outfits.`)) return;
      const raus = new Set(nrs), vorher = JSON.stringify(koffer.eigene);
      const rueck = { nrs, reihe: [...koffer.nrs], gepackt: koffer.gepackt.filter(n => raus.has(n)), eigene: JSON.parse(vorher) };
      koffer.nrs = koffer.nrs.filter(n => !raus.has(n)); koffer.gepackt = koffer.gepackt.filter(n => !raus.has(n));
      koffer.eigene = koffer.eigene.map(o => ({ ...o, nrs: o.nrs.filter(n => !raus.has(n)) })).filter(o => o.nrs.length);
      rueck.eigeneNachher = JSON.stringify(koffer.eigene); auswahl.rueck = rueck;
      nrs.forEach(n => auswahl.weg.add(n)); auswahl.nrs.clear();
      speichern(koffer); toast(`${teileText(nrs.length)} aus dem Koffer genommen`); neuZeichnen();
    };
    // Legt nur die eben herausgenommenen Teile zurück (mit Haken); die Outfits nur, wenn sie seitdem niemand geändert hat
    const zuruecklegen = () => {
      const r = auswahl.rueck;
      if (!r) return;
      const da = new Set(koffer.nrs), neu = r.nrs.filter(n => !da.has(n) && gibtEs(n));
      if (koffer.nrs.length + neu.length > MAX_TEILE) return toast(`Höchstens ${MAX_TEILE} Teile.`);
      // An ihre alte Stelle (dieselbe Reihenfolge wie vorher), was inzwischen dazukam, dahinter
      const zurueck = new Set([...koffer.nrs, ...neu]), alt = new Set(r.reihe);
      koffer.nrs = [...r.reihe.filter(n => zurueck.has(n)), ...koffer.nrs.filter(n => !alt.has(n))];
      koffer.gepackt = [...new Set([...koffer.gepackt, ...r.gepackt.filter(n => neu.includes(n))])];
      if (JSON.stringify(koffer.eigene) === r.eigeneNachher) koffer.eigene = r.eigene;
      r.nrs.forEach(n => auswahl.weg.delete(n)); auswahl.rueck = null;
      speichern(koffer); toast(`${teileText(neu.length)} wieder eingepackt`); neuZeichnen();
    };
    const dazu = t => {
      if (koffer.nrs.length >= MAX_TEILE) return toast(`Höchstens ${MAX_TEILE} Teile.`);
      koffer.nrs = [...koffer.nrs, t.nr]; auswahl.weg.delete(t.nr); auswahl.rueck = null; // „Zurücklegen“ gilt nur direkt danach
      speichern(koffer); toast(`Nr. ${nrText(t.nr)} eingepackt`); neuZeichnen();
    };
    // „Koffer leeren“ (seit 0.48, iPhone-Test 10.12.2026): alle Teile und Outfits raus, die Reise ist wieder ungepackt.
    // Außerdem einpacken, To-dos und Orte bleiben. Danach zurück zur Seite der Reise (die Packliste gibt es dann nicht mehr).
    const leeren = () => {
      if (!confirm("Koffer leeren?\n\nAlle Teile, Haken und Outfits kommen aus dem Koffer. „Außerdem einpacken“, To-dos und Orte bleiben.")) return;
      Object.assign(koffer, { nrs: null, gepackt: [], tage: null, luecken: [], tipps: [], quelle: null, gepacktFuer: null, eigene: [], wegTage: [], keineVorschlaege: false });
      aendern = false; auswahl = { id: null, nrs: new Set(), weg: new Set(), rueck: null }; bearbeite = null; speichern(koffer);
      // Zurück statt Ersetzen: sonst stünde die Seite der Reise zweimal im Verlauf („‹ Zurück“ müsste man zweimal tippen)
      toast("Koffer geleert"); nav.back();
    };
    // Auswählen ohne Neuzeichnen: Die Kachel bekommt nur ihren Haken, nichts rutscht
    let leisteAktualisieren = () => {};
    const waehlKachel = t => {
      const an = auswahl.nrs.has(t.nr), k = kachel(t, an, an ? "✓" : "", null, "Zum Herausnehmen antippen");
      k.onclick = () => {
        const jetzt = !auswahl.nrs.has(t.nr);
        jetzt ? auswahl.nrs.add(t.nr) : auswahl.nrs.delete(t.nr);
        k.classList.toggle("markiert", jetzt); k.setAttribute("aria-pressed", jetzt ? "true" : "false"); k.querySelector(".haken").textContent = jetzt ? "✓" : "";
        leisteAktualisieren();
      };
      return k;
    };
    const plaetze = [...new Set([...REIHE, ...teile.map(platzVon)])];
    const zeigen = aendern ? plaetze.filter(p => teile.some(t => platzVon(t) === p) || pool.some(t => platzVon(t) === p && ["oben", "unten", "ganz", "lage", "schuh", "tasche", "bade"].includes(p)))
      : plaetze.filter(p => teile.some(t => platzVon(t) === p));
    const gruppen = zeigen.map(p => {
      const hier = teile.filter(t => platzVon(t) === p);
      const vorschlaege = aendern ? kofferVorschlaege(p, teile, pool.filter(t => !auswahl.weg.has(t.nr)), e, mitStil) : [];
      return el("div", { class: "koffer-gruppe" },
        el("div", { class: "koffer-gruppe-kopf" }, KOFFER_PLATZ_NAME[p] || "Sonstiges", el("span", { class: "klappe-zahl" }, String(hier.length))),
        hier.length ? el("div", { class: "kombi-teile" }, ...hier.map(t => aendern ? waehlKachel(t) : kachel(t, hak.has(t.nr), hak.has(t.nr) ? "✓" : "", () => umschalten(t), "Abhaken"))) : null,
        vorschlaege.length ? el("div", { class: "note" }, "Dazu nehmen:") : null,
        vorschlaege.length ? el("div", { class: "kombi-teile" }, ...vorschlaege.map(t => kachel(t, false, "＋", () => dazu(t), "Einpacken"))) : null);
    });
    // Leiste unten (klebt am Bildschirmrand, solange die Packliste zu sehen ist), wie „Auswählen“ im Kleiderschrank
    let leiste = null;
    if (aendern) {
      const zahlEl = el("span", {}), alleKnopf = el("button", { type: "button", class: "link" });
      const rausKnopf = knopf("", herausnehmen, "btn klein primary");
      const rueckKnopf = auswahl.rueck ? knopf(`↺ Zurücklegen (${auswahl.rueck.nrs.length})`, zuruecklegen, "btn klein") : null;
      const fertigKnopf = knopf("Fertig", () => { aendern = false; neuZeichnen(); }, "btn klein");
      const alleDrin = () => teile.length > 0 && teile.every(t => auswahl.nrs.has(t.nr));
      alleKnopf.onclick = () => {
        const an = !alleDrin();
        teile.forEach(t => an ? auswahl.nrs.add(t.nr) : auswahl.nrs.delete(t.nr));
        neuZeichnen();
      };
      leisteAktualisieren = () => {
        const n = teile.filter(t => auswahl.nrs.has(t.nr)).length;
        zahlEl.textContent = n ? `${teileText(n)} ausgewählt` : "Tippe an, was raus soll";
        rausKnopf.textContent = n ? `🗑 ${teileText(n)} herausnehmen` : "🗑 Herausnehmen"; rausKnopf.disabled = !n;
        alleKnopf.textContent = alleDrin() ? "Keine auswählen" : "Alle auswählen";
      };
      leisteAktualisieren();
      leiste = el("div", { class: "leiste" }, el("div", { class: "leiste-kopf" }, zahlEl, teile.length ? alleKnopf : null),
        el("div", { class: "actions wrap" }, rausKnopf, rueckKnopf, fertigKnopf));
    }
    const reiseGeaendert = koffer.gepacktFuer && koffer.gepacktFuer !== eingabenSchluessel(e);
    const fuellung = el("div", {}); fuellung.style.width = `${gesamt ? Math.round(100 * zahl / gesamt) : 0}%`;
    const tipps = koffer.tipps.length ? el("div", { class: "panel" }, el("strong", {}, "💡 Tipps"), el("ul", { class: "tipps" }, ...koffer.tipps.map(x => el("li", {}, x)))) : null;
    fill(box, fensterKopf("🧳 Packliste"), el("div", { class: "panel" },
      el("div", { class: "koffer-stand" }, el("strong", {}, gesamt ? stand2(zahl, gesamt) : "Noch nichts in der Packliste")),
      el("div", { class: "bar" }, fuellung),
      el("p", { class: "hint" }, aendern ? "Tippe die Teile an, die raus sollen, dann unten „Herausnehmen“. Ein Teil bei „Dazu nehmen“ packt ein Tippen gleich ein."
        : `Tippe ein Teil an, wenn es im Koffer ist.${koffer.quelle === "chat" ? " Diese Liste stammt aus deiner Chat-Antwort." : ""}`),
      // Mit Knopf gleich hier (seit 0.31, Durchsicht 19.11.2026)
      reiseGeaendert ? el("div", {}, el("p", { class: "hint" }, koffer.quelle === "chat"
          ? "Du hast die Angaben zur Reise geändert, die Packliste ist noch die alte aus dem Chat. Lass die App neu packen oder frag den Chat noch einmal."
          : "Du hast die Angaben zur Reise geändert, die Packliste ist noch die alte."),
        el("div", { class: "actions wrap" }, knopf("🧳 Von der App neu packen lassen", packen), koffer.quelle === "chat" ? knopf("💬 Chat fragen", () => zuFenster("chat")) : null)) : null,
      fehlt.length ? el("p", { class: "hint" }, `${fehlt.map(n => "Nr. " + nrText(n)).join(", ")} ${fehlt.length === 1 ? "ist" : "sind"} nicht mehr im Kleiderschrank.`) : null,
      // Seit 0.34: Verliehenes bleibt auf der Liste (kommt ja zurück), aber mit Hinweis
      teile.some(t => t.verliehen) ? el("p", { class: "hint" }, `🤝 ${teile.filter(t => t.verliehen).map(t => `Nr. ${nrText(t.nr)} (an ${t.verliehen.an})`).join(", ")} ${teile.filter(t => t.verliehen).length === 1 ? "ist" : "sind"} gerade verliehen.`) : null,
      ...koffer.luecken.map(x => el("p", { class: "hint" }, "⚠️ " + x)),
      ...gruppen,
      el("div", { class: "actions wrap" }, aendern ? knopf("🗑 Koffer leeren", leeren) : knopf("✏️ Teile ändern", () => { aendern = true; neuZeichnen(); })), leiste),
      tipps);
  }
  function stand2(n, von) { return n === von ? "✓ alles eingepackt" : `${n} von ${von} eingepackt`; }

  /* ----- Fenster „Outfits“: eigene oben, darunter die Vorschläge von Chat bzw. App (seit 0.47) ----- */
  function outfitsTeil() {
    const oeffne = vorlage => { bearbeite = { id: koffer.id, index: -1, titel: "", nrs: [], von: null, ...vorlage }; nachOben(); };
    const kombi = (titel, nrs, ...unten) => {
      const ts = nrs.filter(gibtEs).map(n => nachNr.get(n));
      return el("div", { class: "panel kombi" }, el("div", { class: "kombi-titel" }, titel),
        el("div", { class: "kombi-nummern" }, ts.map(t => `Nr. ${nrText(t.nr)}`).join(" + ")),
        el("div", { class: "kombi-teile" }, ...ts.map(t => miniKachel(t, bild, oeffnen))), ...unten);
    };
    const eigeneEls = koffer.eigene.map((o, i) => kombi("⭐ " + eigenTitel(o, i), o.nrs, el("div", { class: "actions wrap" },
      // Eigene Outfits mit Rückfrage (lassen sich nicht wiederholen), Vorschläge mit einem Tippen (kommen über „wieder zeigen“ zurück)
      knopf("🗑 Entfernen", () => {
        if (!confirm(`„${eigenTitel(o, i)}“ entfernen?\n\nDie Teile bleiben in der Packliste.`)) return;
        koffer.eigene = koffer.eigene.filter((_, j) => j !== i); speichern(koffer); toast("Outfit entfernt"); neuZeichnen();
      }),
      knopf("✏️ Ändern", () => oeffne({ index: i, titel: o.titel || "", nrs: o.nrs.filter(gibtEs) })))));
    const versteckt = plan.length > 0 && (koffer.keineVorschlaege || plan.some(d => weg.has(nummerVon(d.titel))));
    const vorschlagEls = vorschlaege.map(d => kombi(d.titel, d.nrs, el("div", { class: "actions wrap" },
      knopf("🗑 Entfernen", () => { vorschlagVerstecken(d); speichern(koffer); toast(`„${d.titel}“ entfernt`); neuZeichnen(); }),
      // Der Vorschlag verschwindet erst beim Speichern (Abbrechen lässt ihn stehen)
      knopf("✏️ Übernehmen und ändern", () => oeffne({
        titel: d.titel.replace(/^\s*(?:Tag|Outfit|Look)\s+\d+\s*[·:(–-]?\s*/i, "").replace(/\)\s*$/, "").slice(0, MAX_EIGEN_TITEL),
        nrs: d.nrs.filter(gibtEs).slice(0, MAX_EIGEN_TEILE), von: { titel: d.titel, chat: !!d.chat } })))));
    const anzahl = koffer.eigene.length + vorschlaege.length;
    const alleWeg = anzahl >= 2 ? el("div", { class: "actions" }, knopf("🗑 Alle Outfits entfernen", () => {
      if (koffer.eigene.length && !confirm(`Alle Outfits entfernen?\n\nAuch ${koffer.eigene.length === 1 ? "dein eigenes Outfit ist" : `deine ${koffer.eigene.length} eigenen Outfits sind`} dann weg. Die Teile bleiben in der Packliste.`)) return;
      koffer.eigene = []; koffer.keineVorschlaege = true; speichern(koffer); toast("Alle Outfits entfernt"); neuZeichnen();
    })) : null;
    const wiederZeigen = versteckt ? el("div", { class: "actions" }, knopf("↺ Entfernte Vorschläge wieder zeigen", () => {
      koffer.wegTage = []; koffer.keineVorschlaege = false; speichern(koffer); neuZeichnen();
    })) : null;
    return [
      mitInfo(el("p", { class: "hint" }, gepackt ? "Stell eigene Outfits zusammen oder übernimm einen Vorschlag und ändere ihn."
        : "Stell deine Outfits selbst zusammen. Ihre Teile kommen dann in die Packliste."),
        "Die Outfits sind an keinen Tag gebunden: Unterwegs entscheidest du, was du wann anziehst.",
        "Packen App oder Chat neu, bleiben deine Outfits und ihre Teile.",
        "Fragst du den Chat, stehen deine Outfits mit in der Anfrage."),
      el("div", { class: "actions" }, knopf("＋ Eigenes Outfit zusammenstellen", () => oeffne({}), "btn primary")),
      ...eigeneEls,
      vorschlagEls.length ? el("div", { class: "note eigen-trenner" }, plan[0]?.chat ? "Vorschläge vom Chat" : "Vorschläge der App") : null,
      ...vorschlagEls, alleWeg, wiederZeigen,
      // Vor dem Packen gibt es noch keine Vorschläge
      !gepackt ? el("div", { class: "panel" }, el("p", { class: "hint" }, "Lässt du den Koffer packen, schlagen App bzw. Chat dir auch Outfits vor."),
        el("div", { class: "actions wrap" }, knopf("🧳 Koffer packen", () => zuFenster("angaben")), knopf("💬 Mit dem Chat packen", () => zuFenster("chat")))) : null];
  }

  /* ----- „Outfit zusammenstellen“: Name (freiwillig), Teile antippen ----- */
  function editorTeil(b) {
    const titel = el("input", { type: "text", class: "feld-eingabe", maxLength: MAX_EIGEN_TITEL, value: b.titel, placeholder: "z. B. Abendessen", autocomplete: "off", enterKeyHint: "done", "aria-label": "Name des Outfits" });
    titel.oninput = () => { b.titel = titel.value; };
    titel.onkeydown = ev => { if (ev.key === "Enter") titel.blur(); };
    // Seit 0.49 gleich der ganze Kleiderschrank, nach Art sortiert (iPhone-Test 12.12.2026: „Ich dachte eher, man tippt Outfit erstellen
    // und bekommt seinen ganzen Kleiderschrank. Daraus wählt man alles und sichert“). Teile im Koffer stehen in jeder Gruppe vorn und haben
    // ein 🧳. Antippen ohne Neuzeichnen (nur Haken und Zahl im Knopf ändern sich), damit bei einem großen Kleiderschrank nichts springt.
    let speichernKnopf = null;
    const zahlZeigen = () => { speichernKnopf.textContent = `✓ Outfit speichern${b.nrs.length ? ` (${b.nrs.length})` : ""}`; };
    const waehlKachel = t => {
      const an = b.nrs.includes(t.nr), haken = el("span", { class: "haken" }, an ? "✓" : "");
      const k = el("button", { type: "button", class: "teil mini" + (an ? " markiert" : ""), title: "Auswählen", "aria-pressed": an ? "true" : "false" },
        el("span", { class: "bild" }, el("img", { src: bild(t.vorschau), alt: beschreibung(t), loading: "lazy" }), el("span", { class: "plakette" }, nrText(t.nr)), haken,
          imKoffer.has(t.nr) ? el("span", { class: "nicht", title: "Schon in der Packliste" }, "🧳") : null),
        el("span", { class: "text" }, `Nr. ${nrText(t.nr)} – ${beschreibung(t)}`));
      k.onclick = () => {
        const jetzt = !b.nrs.includes(t.nr);
        if (jetzt && b.nrs.length >= MAX_EIGEN_TEILE) return toast(`Höchstens ${MAX_EIGEN_TEILE} Teile pro Outfit.`);
        b.nrs = jetzt ? [...b.nrs, t.nr] : b.nrs.filter(n => n !== t.nr);
        k.classList.toggle("markiert", jetzt); k.setAttribute("aria-pressed", jetzt ? "true" : "false"); haken.textContent = jetzt ? "✓" : "";
        zahlZeigen();
      };
      return k;
    };
    const alleTeile = [...teile, ...pool.filter(t => !imKoffer.has(t.nr))];
    const gruppen = [...new Set([...REIHE, ...alleTeile.map(platzVon)])].map(p => {
      const hier = alleTeile.filter(t => platzVon(t) === p);
      return hier.length ? el("div", { class: "koffer-gruppe" }, el("div", { class: "koffer-gruppe-kopf" }, KOFFER_PLATZ_NAME[p] || "Sonstiges", el("span", { class: "klappe-zahl" }, String(hier.length))),
        el("div", { class: "kombi-teile" }, ...hier.map(waehlKachel))) : null;
    });
    speichernKnopf = knopf("", () => {
      const nrs = b.nrs.filter(gibtEs);
      if (!nrs.length) return toast("Tippe mindestens ein Teil an.");
      const neuIm = nrs.filter(n => !(koffer.nrs || []).includes(n));
      if ((koffer.nrs || []).length + neuIm.length > MAX_TEILE) return toast(`Höchstens ${MAX_TEILE} Teile im Koffer.`);
      if (b.index < 0 && koffer.eigene.length >= MAX_EIGENE) return toast(`Höchstens ${MAX_EIGENE} eigene Outfits.`);
      const o = { titel: clean(b.titel).slice(0, MAX_EIGEN_TITEL) || null, nrs };
      koffer.eigene = b.index >= 0 ? koffer.eigene.map((x, j) => j === b.index ? o : x) : [...koffer.eigene, o];
      if (b.von) vorschlagVerstecken(b.von); // „Übernehmen und ändern“: der Vorschlag steht jetzt als eigenes Outfit da
      // Teile kommen in die Packliste (vor dem Packen beginnt damit die Packliste)
      if (koffer.nrs === null) Object.assign(koffer, { nrs: [], extras: extrasJetzt(), gepacktFuer: eingabenSchluessel(e) });
      koffer.nrs = [...koffer.nrs, ...neuIm];
      bearbeite = null; speichern(koffer);
      toast(neuIm.length ? `Outfit gespeichert – ${neuIm.length} ${neuIm.length === 1 ? "Teil" : "Teile"} neu in der Packliste` : "Outfit gespeichert");
      nachOben();
    }, "btn primary");
    zahlZeigen();
    return el("div", { class: "panel eigen-outfit" },
      field("Name", "freiwillig", titel),
      field("Teile antippen", teile.length ? "Aus deinem ganzen Kleiderschrank. 🧳 = schon in der Packliste, alles andere kommt beim Speichern dazu."
        : "Aus deinem ganzen Kleiderschrank. Was du wählst, kommt in die Packliste.", el("div", {}, ...gruppen)),
      el("div", { class: "actions fest-unten" }, knopf("Abbrechen", () => { bearbeite = null; nachOben(); }), speichernKnopf));
  }

  /* ----- Fenster „Außerdem einpacken“ (nicht im Kleiderschrank) ----- */
  function extrasTeil() {
    const extraListe = el("div", { class: "extra-liste" }, ...extras.map((x, i) => {
      const box2 = el("input", { type: "checkbox", checked: x.gepackt, "aria-label": x.text });
      box2.onchange = () => { x.gepackt = box2.checked; speichern(koffer, false); neuZeichnen(); };
      const wegKnopf = el("button", { type: "button", class: "link", "aria-label": `„${x.text}“ entfernen` }, "✕");
      wegKnopf.onclick = () => { koffer.extras = extras.filter((_, j) => j !== i); speichern(koffer); neuZeichnen(); };
      // Anzahl (seit 0.30): − / ＋, bei 1 nimmt „−“ die Zahl ganz weg. Ohne Zahl ein kleines „＋ Anzahl“.
      // selbst: Diese Anzahl hat sie eingestellt, die App ändert sie nicht mehr, wenn sich die Reise ändert
      const setze = n => { x.menge = n; x.selbst = true; speichern(koffer); neuZeichnen(); };
      const mengeKnopf = (zeichen, label, f) => { const b = el("button", { type: "button", class: "menge-knopf", "aria-label": `${label}: ${x.text}` }, zeichen); b.onclick = f; return b; };
      const menge = x.menge
        ? el("span", { class: "menge" }, mengeKnopf("−", x.menge === 1 ? "Anzahl entfernen" : "Weniger", () => setze(x.menge > 1 ? x.menge - 1 : null)),
            el("span", { class: "menge-zahl", "aria-label": `Anzahl ${x.menge}` }, `${x.menge}×`), mengeKnopf("＋", "Mehr", () => setze(Math.min(MAX_MENGE, x.menge + 1))))
        : mengeKnopf("＋ Anzahl", "Anzahl angeben", () => setze(1));
      if (!x.menge) menge.classList.add("ohne");
      // ⓘ bei Unterwäsche und Socken: wie die App die Anzahl rechnet (Wunsch 19.11.2026, „Unter einem Info Button“; iPhone-Test:
      // bei 14 Tagen mit Waschen blieb es bei 5× und man sah nicht, warum)
      const hilfeInfo = kofferMenge(x.text, e) !== null ? info(
        `Vorschlag der App: eine pro Tag und eine Reserve${e.waschen ? ". Mit „Ich kann waschen“ rechnet sie höchstens 4 Tage plus 1 Reserve, egal wie lange die Reise ist" : ""}.`,
        "Mit − und ＋ stellst du die Zahl selbst ein. Dann ändert die App sie nicht mehr, auch wenn du die Reise änderst.") : null;
      const zeile = el("div", { class: "extra-zeile" + (x.gepackt ? " erledigt" : "") }, el("label", {}, box2, el("span", {}, x.text)), hilfeInfo?.knopf, menge, wegKnopf);
      return hilfeInfo ? el("div", {}, zeile, hilfeInfo.box) : zeile;
    }));
    const neuText = el("input", { type: "text", class: "feld-eingabe", maxLength: MAX_EXTRA_TEXT, placeholder: "z. B. Reiseadapter", autocomplete: "off", enterKeyHint: "done", "aria-label": "Eigener Eintrag" });
    const neuKnopf = knopf("Hinzufügen", () => {
      const text = clean(neuText.value).slice(0, MAX_EXTRA_TEXT);
      if (!text) return toast("Bitte etwas eintippen.");
      if (extras.length >= MAX_EXTRAS) return toast(`Höchstens ${MAX_EXTRAS} Einträge.`);
      koffer.extras = [...extras, { text, gepackt: false, menge: null, selbst: false, eigen: true }]; speichern(koffer); neuZeichnen();
    });
    neuText.onkeydown = ev => { if (ev.key === "Enter") neuKnopf.click(); };
    const fertig = extras.filter(x => x.gepackt).length;
    return el("div", { class: "panel" },
      extras.length ? el("div", { class: "koffer-stand" }, el("strong", {}, stand2(fertig, extras.length))) : null,
      el("p", { class: "hint" }, "Was nicht im Kleiderschrank ist. Eigene Einträge kannst du dazuschreiben."),
      extraListe, el("div", { class: "extra-neu" }, neuText, neuKnopf));
  }
}

/* ---------- „Deine Reisen“ ---------- */
function renderUebersicht(box, kopf, items, bild, nav) {
  reisen = reisen.filter(r => !leerReise(r)); // „＋ Neue Reise“ angetippt und ohne Angabe zurück: weg damit
  if (!reisen.length) { const r = neueReise(); return nav.ersetze({ v: "koffer", id: r.id }); } // noch keine Reise: gleich eine neue
  const nachNr = new Map(items.map(t => [t.nr, t]));
  const neu = el("button", { type: "button", class: "btn primary" }, "＋ Neue Reise");
  neu.onclick = () => { const r = neueReise(); if (r) nav.go({ v: "koffer", id: r.id }); };
  const karte = r => {
    const teile = (r.nrs || []).map(n => nachNr.get(n)).filter(t => t && !t.geloescht && t.verkauf !== "verkauft");
    const hak = new Set(r.gepackt);
    // Nur die Kleidung wie in der Packliste (seit 0.50; „Außerdem einpacken“ hat seine eigene Zahl)
    const zahl = teile.filter(t => hak.has(t.nr)).length, gesamt = teile.length;
    const stand = r.nrs === null ? "noch nicht gepackt" : zahl === gesamt && gesamt ? "✓ alles eingepackt" : `${zahl} von ${gesamt} eingepackt`;
    const look = el("span", { class: "look" }, teile[0] ? el("img", { src: bild(teile[0].vorschau), alt: "" }) : el("span", { class: "koffer-zeichen" }, "✈︎"));
    // Mit Foto der Reise (seit 0.50) steht das Foto vorn
    if (r.foto) getReiseFoto(r.id, true).then(b => { if (b) look.replaceChildren(el("img", { src: bild(b), alt: "" })); }).catch(err => console.error(err));
    return el("button", { type: "button", class: "outfit-karte", onclick: () => nav.go({ v: "koffer", id: r.id }) },
      look,
      el("span", { class: "outfit-info" },
        el("span", { class: "name" }, r.name || "Reise ohne Namen"),
        // Kurz (seit 0.41, iPhone-Test: die lange Aufzählung aller Wetter und Unternehmungen sah unschön aus): Ziel, Tage und
        // Temperatur, der Stand in einer eigenen Zeile. Alles andere steht in der Reise selbst.
        el("span", { class: "anzahl" }, [r.ziel, kurzText(r.eingaben)].filter(Boolean).join(" · ") || "Noch keine Angaben"),
        el("span", { class: "anzahl reise-stand" }, stand),
        // Seit 0.45 (Nutzertest 09.12.2026): auch offene To-dos und gemerkte Orte
        (() => { const offen = (r.todos || []).filter(x => !x.erledigt).length, orte = (r.orte || []).length;
          const z = [offen && `${offen} ${offen === 1 ? "To-do" : "To-dos"} offen`, orte && `${orte} ${orte === 1 ? "Ort" : "Orte"} gemerkt`].filter(Boolean).join(" · ");
          return z ? el("span", { class: "anzahl reise-stand" }, z) : null; })(),
        el("span", { class: "outfit-mini" }, ...teile.slice(1, 7).map(t => el("img", { src: bild(t.vorschau), alt: `Nr. ${nrText(t.nr)}`, loading: "lazy" })))));
  };
  fill(box, kopf("🧳 Reisen", "Tippe eine Reise an: Koffer packen, To-dos und Orte, die du dir merkst."), el("div", { class: "actions" }, neu),
    ...[...reisen].sort((a, b) => b.geaendert.localeCompare(a.geaendert)).map(karte));
}
