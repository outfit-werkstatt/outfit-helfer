// ChatGPT (Entscheidung 4, unterer Teil). Ablauf seit 0.12 (Wunsch 03.11.2026): ChatGPT soll den GANZEN
// Kleiderschrank sehen, nicht nur Text. Seit 0.12.1 heißt es in der App „ChatGPT oder Gemini“: Ist ChatGPT am Limit,
// soll sie ausweichen können (Wunsch 03.11.2026). Texte darum ohne Eigenheiten einer bestimmten KI.
// Das Bild vom Outfit ist eine eigene zweite Nachricht: Mit dem Bild-Wunsch in der Anfrage lieferte Gemini NUR ein Bild, keinen Text.
// 1. Einmal den Kleiderschrank an einen eigenen ChatGPT-Chat geben: Sammelbilder (JPG, je bis 28 Teile mit großer Nummer) plus
//    Text mit Nummer und Angaben. Warum Bilder und keine PDF oder ZIP: ChatGPT liest in PDFs (außer „Enterprise“) nur den Text und
//    sieht Fotos in einer ZIP nicht an; die kostenlose Version erlaubt nur etwa 3 Uploads pro Tag (Quellen in CLAUDE.md).
// 2. Später nur die Änderungen geben (neue oder geänderte Teile als Bild, entfernte als Text). Das spart Uploads.
// 3. Pro Situation oder Teil eine ausführliche Anfrage: worum es geht, alle angetippten Angaben, „Mein Stil“, der Auftrag
//    (Outfits nur aus ihren Teilen, Farben, Layering, Trends, Styling-Tipps, Kaufideen als eigene Zeile beim Outfit, nur als Text).
// 4. Antwort einfügen → die App zeigt die Outfits mit den eigenen Fotos.
// 5. Auf Wunsch Bild vom Outfit: Bild-Paket (die Teile groß) + Bild-Wunsch als eigene Nachricht.
// Die App schickt selbst nichts: Die Nutzerin lädt Bilder und Text selbst im Chat hoch (Hinweis auf OpenAI/Google steht dabei).
// Die eingefügte Antwort ist fremder Text: nur per textContent anzeigen, nur Nummern daraus übernehmen.
import { el, fill, choice, field, mitInfo, toast, fehlerToast, beschreibung, cleanText, saisonVorschlag, wieVon, groupOf, tabelle, mobil, datumText } from "./ui.js?v=23";
import { nrText, getMeta, setMeta, getPhoto } from "./speicher.js?v=13";
import { stilAktuell, stilZeilen } from "./stil.js?v=24";
import { imChat } from "./regeln.js?v=25";
import { GROUPS, GROUP_OF } from "./ki.js?v=9";
import { speichernKnopf } from "./fertig.js?v=15";

const MAX_ANTWORT = 20000, MAX_ZUSATZ = 500; // Zusatz: beim Koffer bis 500 Zeichen (Reise beschreiben), sonst 300
// Pro Sitzung gemerkt (Ansichten werden bei jedem Tippen neu gezeichnet). Antwort und Zusatz getrennt je Frage,
// damit nichts in die falsche Ansicht wandert.
// „Meinen Stil mitschicken“ ist seit 0.22 standardmäßig aus (Wunsch 06.11.2026): Sie hakt es an, wenn sie es will
let stilMit = false, vorbereitet = null, vorschauUrls = [];
// offen = welche Schritte 2–4 aufgeklappt sind, anfrageFuer = wofür die Anfrage zuletzt kopiert wurde, bildKopiert = Schritt 4 erledigt
const merk = new Map(); // Schlüssel → { zusatz, antwort, angezeigt, bildOutfit, offen, anfrageFuer, bildKopiert }
// Beim Koffer je Reise eine eigene Antwort (seit 0.28: mehrere Reisen mit Namen)
const merkSchluessel = frage => frage.koffer ? "koffer:" + (frage.koffer.id || "neu") : frage.teil ? "teil:" + frage.teil.nr : "situation";
const merker = frage => {
  const k = merkSchluessel(frage);
  if (!merk.has(k)) merk.set(k, { zusatz: "", antwort: "", angezeigt: "", bildOutfit: "Outfit 1", offen: { 2: true, 3: false, 4: false }, anfrageFuer: null, mitEins: false, bildKopiert: false, jetzt: null });
  return merk.get(k);
};
// Merken über einen Neustart (seit 0.27, Wunsch 18.11.2026): schrank.js legt das beim Verlassen der App in meta „sitzung“ ab
// und gibt es beim nächsten Start zurück. Nur einfache Daten; beim Zurückholen geprüft (Texte gekürzt, nur bekannte Felder).
const MAX_MERK = 30;
export const chatMerkStand = () => Object.fromEntries([...merk].slice(-MAX_MERK).map(([k, m]) => [k,
  { zusatz: m.zusatz, antwort: m.antwort, angezeigt: m.angezeigt, bildOutfit: m.bildOutfit, offen: m.offen, anfrageFuer: m.anfrageFuer, mitEins: m.mitEins, bildKopiert: m.bildKopiert, jetzt: m.jetzt }]));
export function chatMerkLaden(o) {
  if (!o || typeof o !== "object") return;
  const txt = (v, max) => typeof v === "string" ? v.slice(0, max) : "";
  for (const [k, m] of Object.entries(o).slice(0, MAX_MERK)) {
    if (!/^(situation|koffer:r[a-z0-9]{1,40}|teil:\d{1,6})$/.test(k) || !m || typeof m !== "object" || merk.has(k)) continue;
    const offen = m.offen && typeof m.offen === "object" ? m.offen : {};
    merk.set(k, { zusatz: txt(m.zusatz, MAX_ZUSATZ), antwort: txt(m.antwort, MAX_ANTWORT), angezeigt: txt(m.angezeigt, MAX_ANTWORT), bildOutfit: txt(m.bildOutfit, 40) || "Outfit 1",
      offen: { 2: offen[2] === true, 3: offen[3] === true, 4: offen[4] === true }, anfrageFuer: typeof m.anfrageFuer === "string" ? m.anfrageFuer.slice(0, 2000) : null,
      bildKopiert: m.bildKopiert === true, mitEins: m.mitEins === true,
      // „Jetzt im Chat“ (seit 0.36): nur bekannte Arten, Anzahl der Bilder als kleine Zahl
      jetzt: m.jetzt && typeof m.jetzt === "object" && JETZT_ARTEN.includes(m.jetzt.art)
        ? { art: m.jetzt.art, bilder: Number.isInteger(m.jetzt.bilder) && m.jetzt.bilder >= 0 && m.jetzt.bilder <= 50 ? m.jetzt.bilder : 0, frage: m.jetzt.frage === true } : null });
  }
}
// „↺ Neu anfangen“: Zusatz, Antwort und Schritte dieser Frage vergessen (frage wie bei chatgptPanel)
export const chatMerkLeeren = frage => { merk.delete(merkSchluessel(frage)); };
export const chatHatAntwort = frage => !!merk.get(merkSchluessel(frage))?.angezeigt?.trim() || !!merk.get(merkSchluessel(frage))?.antwort?.trim();
// Die Anfrage ist im Chat, die Antwort noch nicht eingefügt (Karte „Jetzt im Chat“, seit 0.36). Für die Kachel der Reise (seit 0.50).
// Wie jetztZeichnen unten: Steht schon eine Antwort im Feld, wartet nichts mehr.
export const chatWartet = frage => { const m = merk.get(merkSchluessel(frage)); return !!m?.jetzt && !m.angezeigt?.trim(); };

/* ---------- Texte ---------- */
const datum = datumText;
const ohneUmbruch = s => s.replace(/\s*\n\s*/g, " / ");
const MODE_TEXT = tabelle({ Damen: "Damenmode", Herren: "Herrenmode", beides: "Damen- und Herrenmode" });
// Eine Zeile pro Teil, z. B. „Nr. 012 – T-Shirt, braun; Material: Baumwolle; Ärmel: kurz; Saison: Sommer“.
// mitSaison = false für die Anweisung fürs Bild (dort zählen Material und Schnitt, die Saison nicht)
export function teilZeile(t, mitSaison = true) {
  const z = [`Nr. ${nrText(t.nr)} – ${beschreibung(t)}`];
  if (t.muster && t.muster !== "Einfarbig") z.push("Muster: " + t.muster);
  if (t.material) z.push("Material: " + t.material);
  for (const [k, n] of [["kragen", "Kragen"], ["aermel", "Ärmel"], ["schnitt", "Hosenschnitt"], ["weite", "Weite"], ["laenge", "Länge"], ["bund", "Bund"]]) if (t[k]) z.push(`${n}: ${t[k]}`);
  if (t.stil?.length) z.push("Stil: " + t.stil.join(", "));
  if (mitSaison) z.push("Saison: " + (t.saison?.length ? t.saison : saisonVorschlag(t.art, t.gruppe, t.material)).join(", "));
  if (t.notiz) z.push("Notiz: " + ohneUmbruch(t.notiz));
  return z.join("; ");
}
// Reihenfolge wie in der App: nach Oberkategorie (Oberteile, Jacken, Unterteile …), darin nach Nummer
const GRUPPEN_REIHE = new Map(GROUPS.map(([g], i) => [g, i]));
const sortiert = teile => [...teile].sort((a, b) => ((GRUPPEN_REIHE.get(a.gruppe ?? groupOf(a.art)) ?? 99) - (GRUPPEN_REIHE.get(b.gruppe ?? groupOf(b.art)) ?? 99)) || a.nr - b.nr);
// Kurzer Fingerabdruck (FNV-1a) je Teil, um zu sehen, was sich seit dem letzten Mal geändert hat
const fingerabdruck = s => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); } return (h >>> 0).toString(36); };
const standVon = teile => Object.fromEntries(teile.map(t => [t.nr, fingerabdruck(teilZeile(t))]));
// Was ist seit dem letzten Mal anders? (stand.teile = { Nr: Fingerabdruck }; Teile von vor 0.12 haben keinen Stand → „nie“)
// Seit 0.34 auch, was seitdem verliehen wurde oder wieder da ist (stand.verliehen = Nummern, die damals verliehen waren;
// ältere Stände haben das Feld nicht = nichts verliehen). Dafür braucht es kein neues Foto, nur eine Zeile Text.
const verliehenNrs = teile => teile.filter(t => t.verliehen).map(t => t.nr);
function vergleich(teile, stand) {
  if (!stand?.teile) return { nie: true };
  const alt = stand.teile, jetzt = standVon(teile), war = new Set(Array.isArray(stand.verliehen) ? stand.verliehen : []);
  const neu = teile.filter(t => alt[t.nr] !== jetzt[t.nr]); // neue und geänderte (z. B. Farbe korrigiert, oder Nummer neu vergeben)
  const weg = Object.keys(alt).map(Number).filter(n => !(n in jetzt)).sort((a, b) => a - b);
  const verliehen = teile.filter(t => t.verliehen && !war.has(t.nr)).map(t => t.nr), zurueck = teile.filter(t => !t.verliehen && war.has(t.nr)).map(t => t.nr);
  return { neu, weg, verliehen, zurueck, zeit: stand.zeit, gleich: !neu.length && !weg.length && !verliehen.length && !zurueck.length };
}
const VERLIEHEN_ZUSATZ = " – gerade verliehen, bitte vorerst nicht vorschlagen";
const listenZeile = t => teilZeile(t) + (t.verliehen ? VERLIEHEN_ZUSATZ : "");
const nummern = l => [...l].sort((a, b) => a - b).map(n => "Nr. " + nrText(n)).join(", ");
// frage = die Anfrage, die gleich mit in diese Nachricht soll (seit 0.36: beim ersten Mal und bei Änderungen ein Text statt zwei,
// Wunsch 23.11.2026 „sehr verwirrend für die Erstnutzung“), sonst null → der Chat soll nur „Verstanden“ antworten
function schrankText(teile, stil, anzahlBilder, frage = null) {
  const s = stilAktuell(stil);
  return [
    "Hallo! In diesem Chat sollst du mir helfen, Outfits aus meinem eigenen Kleiderschrank zusammenzustellen – wie eine persönliche Stylistin.", "",
    `Auf den ${anzahlBilder === 1 ? "angehängten Bild" : `angehängten Bildern (${anzahlBilder} Stück)`} siehst du meine Kleidung, meinen Schmuck und meine Accessoires. Jedes Teil hat oben links eine feste Nummer. Unten steht dieselbe Liste als Text, mit den Angaben, die ich selbst eingetragen habe.`,
    anzahlBilder > 3 ? "Die kostenlose Version erlaubt mir nur wenige Uploads am Tag. Fehlen noch Bilder, schicke ich sie später nach." : null, "",
    "So machen wir es:",
    "- Ich schicke dir später einen Anlass mit Wetter oder ein Teil, das ich tragen möchte.",
    "- Dann stellst du Outfits nur aus diesen Teilen zusammen und nennst jedes Teil mit seiner Nummer.",
    "- Erfinde keine Nummern. Wenn du ein Teil auf den Bildern nicht gut erkennst, frag nach.",
    "- Schicke ich dir eine Änderung (neue Teile oder Teile, die weg sind), gilt ab dann der neue Stand.",
    "- Steht bei einem Teil „gerade verliehen“, ist es nicht da: Schlag es erst wieder vor, wenn ich schreibe, dass es wieder da ist.",
    MODE_TEXT[s.mode] ? `\nMode: ${MODE_TEXT[s.mode]}` : null, "",
    `Mein Kleiderschrank (Stand ${datum(new Date())}, ${teile.length} Teile):`, ...sortiert(teile).map(listenZeile), "",
    ...(frage ? ["Und gleich meine erste Frage:", "", frage.replaceAll(OBEN_IM_CHAT, "die Bilder und die Liste oben").replace(/^Hallo! /, "")]
      : [`Antworte jetzt bitte nur kurz mit „Verstanden, ${teile.length} Teile“.`])
  ].filter(z => z !== null).join("\n");
}
const OBEN_IM_CHAT = "die Bilder und die Liste weiter oben in diesem Chat";
function aenderungText(neu, weg, verliehen = [], zurueck = [], frage = null) {
  return [`Änderung an meinem Kleiderschrank (Stand ${datum(new Date())}). Ab jetzt gilt:`,
    neu.length ? `\nNeu oder geändert (${neu.length > PRO_BILD ? "auf den angehängten Bildern" : "auf dem angehängten Bild"}):` : null, ...sortiert(neu).map(listenZeile),
    verliehen.length ? `\nGerade verliehen, bitte vorerst nicht vorschlagen: ${nummern(verliehen)}` : null,
    zurueck.length ? `\nWieder da, darfst du wieder vorschlagen: ${nummern(zurueck)}` : null,
    weg.length ? `\nNicht mehr da, bitte nicht mehr vorschlagen: ${weg.map(n => "Nr. " + nrText(n)).join(", ")}` : null,
    ...(frage ? ["", "Und gleich meine Frage:", "", frage.replace(/^Hallo! /, "")] : ["", "Antworte bitte nur kurz mit „Verstanden“."])].filter(z => z !== null).join("\n");
}
const temperaturText = t => t ? t.replace("°", " °C") : null;
// Koffer packen (seit 0.28): Packliste nur aus ihren Teilen, dazu Outfits („Outfit 1: …“, die App liest das wie Outfits).
// Bis 0.49 ein Outfit pro Tag („Tag 1: …“); seit 0.50 (Idee vom 16.12.2026) so viele Outfits wie Tage, aber an keinen Tag gebunden.
function kofferText(k, freitext, stil) {
  const s = stilAktuell(stil), zeilen = stilMit ? stilZeilen(s) : [];
  const angaben = [["Reise", k.name ? ohneUmbruch(k.name) : null], ["Dauer", k.tage ? `${k.tage} ${k.tage === 1 ? "Tag" : "Tage"}` : null], ["Temperatur", temperaturText(k.temperatur)], ["Wetter", k.wetter?.join(", ")],
    ["Was ich vorhabe", k.anlaesse?.join(", ")], ["Waschen möglich", k.waschen ? "ja" : null], ["Gepäck", k.handgepaeck ? "nur Handgepäck, bitte wenig und leicht" : null]].filter(([, v]) => v);
  return [
    "Hallo! Ich packe meinen Koffer und möchte nur Sachen aus meinem Kleiderschrank mitnehmen (die Bilder und die Liste weiter oben in diesem Chat).", "",
    "Meine Reise:",
    ...angaben.map(([a, v]) => `- ${a}: ${v}`),
    freitext ? `- Dazu: ${ohneUmbruch(freitext)}` : null,
    MODE_TEXT[s.mode] ? `- Mode: ${MODE_TEXT[s.mode]}` : null,
    zeilen.length ? "\nMein Stil (Vorlieben, keine Verbote):" : null, ...zeilen.map(z => "- " + z),
    // Seit 0.47: selbst zusammengestellte Outfits (koffer.js); der Chat übernimmt sie und plant nur den Rest
    k.eigene?.length ? "\nDiese Outfits habe ich schon selbst zusammengestellt. Nimm ihre Teile bitte in die Packliste auf. Diese Outfits brauchst du nicht noch einmal aufzuschreiben, plane nur die übrigen:" : null,
    ...(k.eigene || []).map(o => `- ${ohneUmbruch(o.titel)}: ${o.nrs.map(n => "Nr. " + nrText(n)).join(" + ")}`), "",
    "Bitte:",
    "1. Stell mir eine Packliste nur aus meinen Teilen zusammen, die sich gut untereinander kombinieren lässt, so wenig wie möglich und so viel wie nötig. Schreib sie unter „Packliste:“ und nenne jedes Teil mit Nummer und kurzer Beschreibung (z. B. „Nr. 012 – T-Shirt, braun“).",
    // Seit 0.30 (iPhone-Test 18.11.2026): Tipps und Kaufideen VOR den Tagen. Standen sie am Ende, las die App sie als Teil des letzten Tages.
    "2. Gleich unter der Packliste (noch vor den Outfits): ein paar kurze Tipps zum Packen. Fehlt etwas Wichtiges für die ganze Reise, schreib dort auch eine Zeile „Kaufidee: …“ (höchstens 3, ohne Nummer, ohne Shops und ohne Links). Schreib Kaufideen nie in die Packliste.",
    // Die Zahl der Outfits: so viele wie Tage, abzüglich der eigenen (die hat sie schon)
    (() => {
      const n = k.tage ? Math.max(1, k.tage - (k.eigene?.length || 0)) : null;
      return `3. Dann ${n ? `${n} ${n === 1 ? "Outfit" : "Outfits"}` : "ein paar Outfits"} nur aus dieser Packliste. ${n === 1 ? "Es ist" : "Sie sind"} an keinen Tag gebunden, ich entscheide unterwegs, was ich wann anziehe. Fang jedes Outfit mit einer eigenen Zeile an, z. B. „Outfit 1 (Stadtbummel): Nr. 012 + Nr. 031 + Nr. 007“. Schreib direkt darunter, also noch vor dem nächsten Outfit, 1–2 konkrete Styling-Tipps für genau dieses Outfit (z. B. reinstecken, Ärmel krempeln, was darüber, welcher Schmuck) und kurz, wofür es passt. Gehört eine Kaufidee nur zu einem Outfit, schreib sie dort als Zeile „Kaufidee: …“.`;
    })(),
    "4. Schreib nach dem letzten Outfit nichts mehr.", "",
    "Antworte bitte nur mit Text und erstelle noch kein Bild. Um ein Bild bitte ich dich danach extra."
  ].filter(z => z !== null).join("\n");
}
function anfrageText(frage, freitext, stil) {
  if (frage.koffer) return kofferText(frage.koffer, freitext, stil);
  const s = stilAktuell(stil), zeilen = stilMit ? stilZeilen(s) : [], q = frage.situation || {};
  // Seit 0.23 auch bei „Was passt dazu?“ (dort gibt es jetzt dieselben Knöpfe für die Situation)
  const angaben = [["Anlass", q.anlass], ["Wie schick", q.schickWahl], ["Temperatur", temperaturText(q.temperatur)], ["Wetter", q.wetter?.join(", ")]].filter(([, v]) => v);
  const teil = frage.teil && `Nr. ${nrText(frage.teil.nr)} – ${beschreibung(frage.teil)}`;
  return [
    frage.teil ? `Hallo! Ich möchte ${teil} tragen und suche passende Kombinationen aus meinem Kleiderschrank (die Bilder und die Liste weiter oben in diesem Chat).`
      : "Hallo! Ich brauche ein Outfit aus meinem Kleiderschrank (die Bilder und die Liste weiter oben in diesem Chat).", "",
    "Worum es geht:",
    ...angaben.map(([k, v]) => `- ${k}: ${v}`),
    freitext ? `- Dazu: ${ohneUmbruch(freitext)}` : null,
    !frage.teil && !angaben.length && !freitext ? "- Ich habe nichts Besonderes angegeben: Schlag mir etwas Schönes für den Alltag vor." : null,
    frage.teil && !freitext && !angaben.length ? "- Sonst nichts Besonderes, gern alltagstauglich." : null,
    MODE_TEXT[s.mode] ? `- Mode: ${MODE_TEXT[s.mode]}` : null,
    // Der Moment geht vor (seit 0.18): Mit Anlass oder „Wie schick“ sagt die Anfrage, dass „Mein Stil“ nur allgemeine Vorlieben sind
    zeilen.length ? (q.anlass || q.schickWahl
      ? "\nMein Stil (was ich allgemein mag – Anlass und „Wie schick“ oben gehen vor; Vorlieben, keine Verbote, schlag gern auch mal eine Alternative vor):"
      : "\nMein Stil (Vorlieben, keine Verbote – schlag gern auch mal eine Alternative vor):") : null, ...zeilen.map(z => "- " + z), "",
    "Bitte:",
    `1. ${frage.teil ? `Zeig mir bis zu 3 Kombinationen mit ${teil}` : "Stell mir bis zu 3 Outfits zusammen"}, nur aus meinen Teilen, so dass ich jedes Outfit genau so aus meinem Kleiderschrank anziehen kann. Nenne jedes Teil mit Nummer und kurzer Beschreibung (z. B. „Nr. 012 – T-Shirt, braun“) und schreib jedes als „Outfit 1“, „Outfit 2“ …`,
    "2. Nimm nur dazu, was wirklich passt: lieber keine Tasche und kein Schmuck als etwas Unpassendes.",
    "3. Erklär kurz, warum es passt: Farbkombination, Schnitte, Layering und was davon gerade im Trend ist.",
    "4. Gib konkrete Styling-Tipps (z. B. reinstecken, Ärmel krempeln, welcher Schmuck und welche Tasche aus meinem Kleiderschrank, Haare).",
    // Seit 0.19 (Wunsch 04.11.2026): Kaufideen beim jeweiligen Outfit statt gesammelt am Ende, aber nie in der Liste der Teile
    `5. Kaufideen gehören zum jeweiligen ${frage.teil ? "Vorschlag" : "Outfit"}: Schreib bei jedem ganz unten eine eigene Zeile „Kaufidee: …“, wenn etwas Wichtiges fehlt oder ein Teil es noch besser machen würde (höchstens 2 pro ${frage.teil ? "Vorschlag" : "Outfit"}, ohne Nummer, ohne Shops und ohne Links), z. B. „Kaufidee: ein camelfarbener Gürtel, der die Taille betont“. Schreib Kaufideen nie in die Liste der Teile: Dort steht nur, was ich wirklich habe.`, "",
    "Antworte bitte nur mit Text und erstelle noch kein Bild. Um ein Bild bitte ich dich danach extra."
  ].filter(z => z !== null).join("\n");
}
// Zweite Nachricht, erst nach der Antwort mit den Outfits. wovon = „Outfit 2 aus deiner Antwort“ o. Ä.;
// teile = die Teile auf dem Bild-Paket (ohne Paket verweist der Text auf die Sammelbilder). Der Text nennt die Teile selbst,
// damit er auch in einem neuen Chat funktioniert. traegt = „Ich“ (Foto der Person hängt dran) oder „Model“, pro Sitzung gemerkt.
const TRAEGT = { ich: "Ich (Foto anhängen)", model: "Ein Model" };
let traegt = TRAEGT.model;
// Die Teile mit Material und Schnitt (Gemini machte am 03.11.2026 aus der Lederhose eine Stoffhose und aus der eckigen
// Tasche einen Beutel, als nur „Hose, schwarz“ dastand).
const bildText = (wovon, teile = null) => [
  `Erstelle bitte ein realistisches Foto von ${wovon}${teile ? ":" : "."}`,
  ...(teile || []).map(t => "• " + teilZeile(t, false)),
  teile ? "- Angehängt ist das Bild-Paket: Darauf siehst du genau diese Teile groß, mit Nummer. Übernimm sie so genau wie möglich (Farbe, Schnitt, Länge, Muster, Material und Details wie Knöpfe, Aufdruck, Schnallen oder Zifferblatt). Material und Form nicht verändern: Leder bleibt Leder, eine eckige Tasche bleibt eckig, eine schmale Hose bleibt schmal und eine weite weit."
    : "- Zeig genau die Teile aus diesem Outfit, so wie sie auf meinen Sammelbildern aussehen (Farbe, Schnitt, Länge, Muster, Material).",
  // Gemini machte am 06.11.2026 aus einem rötlich-braunen Poloshirt („Poloshirt, braun“) ein schokobraunes, fast wie die Strickjacke darüber.
  `- Die Farbwörter sind nur grob. Es zählt der genaue Farbton auf ${teile ? "dem Bild-Paket" : "meinen Sammelbildern"}, z. B. bleibt ein rötliches Braun rötlich. Ähnliche Farben nicht aneinander angleichen: Die Teile sollen so verschieden aussehen wie auf den Fotos.`,
  // Gemini machte am 06.11.2026 aus einem rötlich-braunen Hemd („Muster: Gestreift“) ein weiß-braun gestreiftes.
  `- Auch die Musterwörter sind nur grob. Es zählt, wie das Muster auf ${teile ? "dem Bild-Paket" : "meinen Sammelbildern"} aussieht: Ganz feine Streifen bleiben fein und in den Farben des Teils, aus einem einfarbig wirkenden Stoff wird kein auffälliges Muster.`,
  traegt === TRAEGT.ich
    ? `- Angehängt ist außerdem ein Foto von mir${teile ? " (das andere Bild)" : ""}. Zeig genau diese Person in dem Outfit: gleiches Gesicht, gleiche Haare, gleiche Figur und Hautfarbe. Nichts an der Person verschönern oder verändern.`
    : "- Zeig das Outfit an einem Model.",
  "- Ganzer Körper von Kopf bis Fuß, natürliche Haltung, ruhiger Hintergrund, Tageslicht.",
  "- Zeig nur Teile aus meinem Kleiderschrank. Füg nichts dazu, was nicht im Outfit steht, auch keinen Schmuck, keine Tasche und keine Kaufidee.",
  "- Fehlt etwas (z. B. eine Jacke), lass es im Bild weg und schreib es nur als Text darunter: „Mit … würde es noch besser aussehen“.",
  // Gemini malte die Nummern am 06.11.2026 ins Bild, dabei eine doppelt.
  "- Schreib nur in deiner Antwort unter das Bild, welche Nummern darauf zu sehen sind. Ins Bild selbst kommen keine Nummern und kein Text."
].join("\n");
// Knöpfe „Wer soll es tragen?“ (in Schritt 4 und bei den Vorschlägen der App)
const traegtWahl = () => field("Wer soll das Outfit tragen?", null,
  choice({ options: Object.values(TRAEGT), selected: [traegt], onChange: sel => { traegt = sel[0] || TRAEGT.model; } }).el,
  ["Bei „Ich“: Häng im Chat zusätzlich ein Foto von dir an, am besten ganzer Körper und gutes Licht. Das Foto geht an den Anbieter.",
    "Gratis sind nur wenige Bilder pro Tag möglich, und das Bild ist eine Vorschau, kein Spiegel: Farben, Muster und Details können abweichen."]);

/* ---------- Sammelbilder ---------- */
// Je Bild bis zu 28 Teile (4 Spalten × 7 Reihen). Weniger pro Bild wäre schärfer, bräuchte aber mehr der wenigen Uploads.
const PRO_BILD = 28, SPALTEN = 4, KACHEL = 400, TEXT_H = 64, KOPF_H = 84;
const kuerzen = (x, text, breite) => { if (x.measureText(text).width <= breite) return text; while (text.length > 1 && x.measureText(text + "…").width > breite) text = text.slice(0, -1); return text + "…"; };
async function sammelbilder(teile, titel) {
  const liste = sortiert(teile), anzahl = Math.max(1, Math.ceil(liste.length / PRO_BILD)), je = Math.ceil(liste.length / anzahl), dateien = [];
  for (let b = 0; b < anzahl; b++) {
    const stueck = liste.slice(b * je, (b + 1) * je), reihen = Math.ceil(stueck.length / SPALTEN);
    const c = document.createElement("canvas"); c.width = SPALTEN * KACHEL; c.height = KOPF_H + reihen * (KACHEL + TEXT_H);
    const x = c.getContext("2d");
    x.fillStyle = "#ffffff"; x.fillRect(0, 0, c.width, c.height);
    x.fillStyle = "#222222"; x.font = "bold 40px system-ui, -apple-system, sans-serif"; x.textBaseline = "alphabetic";
    x.fillText(kuerzen(x, `${titel} · Bild ${b + 1} von ${anzahl} · ${stueck.length} Teile`, c.width - 48), 24, 56);
    for (let i = 0; i < stueck.length; i++) {
      const t = stueck[i], cx = (i % SPALTEN) * KACHEL, cy = KOPF_H + Math.floor(i / SPALTEN) * (KACHEL + TEXT_H);
      x.fillStyle = "#ebebeb"; x.fillRect(cx + 8, cy + 8, KACHEL - 16, KACHEL - 16);
      try {
        const bm = await createImageBitmap(t.vorschau instanceof Blob ? t.vorschau : new Blob([t.vorschau], { type: "image/jpeg" }));
        const s = Math.min((KACHEL - 32) / bm.width, (KACHEL - 32) / bm.height), w = bm.width * s, h = bm.height * s;
        x.drawImage(bm, cx + (KACHEL - w) / 2, cy + (KACHEL - h) / 2, w, h); bm.close();
      } catch (e) { console.error(e); }
      // Große Nummer oben links, damit ChatGPT und sie dieselbe Nummer sehen (Entscheidung 7)
      x.fillStyle = "#111111";
      if (x.roundRect) { x.beginPath(); x.roundRect(cx + 16, cy + 16, 132, 66, 14); x.fill(); } else x.fillRect(cx + 16, cy + 16, 132, 66);
      x.fillStyle = "#ffffff"; x.font = "bold 48px system-ui, -apple-system, sans-serif"; x.fillText(nrText(t.nr), cx + 28, cy + 66);
      x.fillStyle = "#222222"; x.font = "28px system-ui, -apple-system, sans-serif";
      x.fillText(kuerzen(x, beschreibung(t), KACHEL - 32), cx + 16, cy + KACHEL + 40);
    }
    const blob = await new Promise(r => c.toBlob(r, "image/jpeg", 0.85));
    c.width = c.height = 0; // Zeichenfläche freigeben (iOS begrenzt ihren Speicher)
    if (!blob) throw new Error("Das Bild konnte nicht erstellt werden.");
    dateien.push(new File([blob], `${titel} ${b + 1} von ${anzahl}.jpg`, { type: "image/jpeg" }));
  }
  return dateien;
}
/* ---------- Bild-Paket (Entscheidung 5) ---------- */
// Die Teile EINES Outfits groß, als ein JPG mit Nummern, zum Anhängen an den Bild-Wunsch. Aus den Originalfotos (1200 px,
// nicht ausgeschnitten: echte Farben und Details, Idee vom 03.11.2026). Die Sammelbilder reichen dafür nicht: Die KI
// verkleinert jedes Bild, bei 28 Teilen bleiben pro Teil nur wenige Pixel (Gemini erfand eine Jacke, die Uhr sah anders aus).
const PAKET_MAX = 9, PAKET_BREITE = 1600, SCHRIFT = "system-ui, -apple-system, sans-serif";
async function bildPaket(teile) {
  const liste = teile.slice(0, PAKET_MAX), n = liste.length;
  const spalten = n <= 1 ? 1 : n <= 4 ? 2 : 3, kw = Math.round(PAKET_BREITE / spalten), kh = Math.round(kw * 4 / 3);
  const fs = Math.min(72, Math.round(kw * 0.08)), ts = Math.max(26, Math.round(fs * 0.6)), th = ts * 2, kopf = 90;
  const c = document.createElement("canvas"); c.width = spalten * kw; c.height = kopf + Math.ceil(n / spalten) * (kh + th);
  const x = c.getContext("2d");
  x.fillStyle = "#ffffff"; x.fillRect(0, 0, c.width, c.height);
  x.fillStyle = "#222222"; x.font = `bold 44px ${SCHRIFT}`; x.textBaseline = "alphabetic";
  x.fillText(kuerzen(x, "Outfit: " + liste.map(t => "Nr. " + nrText(t.nr)).join(" + "), c.width - 48), 24, 60);
  for (let i = 0; i < n; i++) {
    const t = liste[i], cx = (i % spalten) * kw, cy = kopf + Math.floor(i / spalten) * (kh + th);
    x.fillStyle = "#ebebeb"; x.fillRect(cx + 10, cy + 10, kw - 20, kh - 20);
    // Großes Foto; fehlt es (z. B. nicht lesbar), notfalls die Vorschau
    let quelle = null;
    try { quelle = await getPhoto(t.nr); } catch (e) { console.error(e); }
    if (!quelle && t.vorschau) quelle = t.vorschau instanceof Blob ? t.vorschau : new Blob([t.vorschau], { type: "image/jpeg" });
    if (quelle) try {
      const bm = await createImageBitmap(quelle);
      const s = Math.min((kw - 28) / bm.width, (kh - 28) / bm.height), w = bm.width * s, h = bm.height * s;
      x.imageSmoothingQuality = "high"; x.drawImage(bm, cx + (kw - w) / 2, cy + (kh - h) / 2, w, h); bm.close();
    } catch (e) { console.error(e); }
    // Nummer als Plakette oben links (Entscheidung 7)
    x.font = `bold ${fs}px ${SCHRIFT}`;
    const nr = nrText(t.nr), bw = x.measureText(nr).width + fs * 0.6, bh = fs * 1.35;
    x.fillStyle = "#111111";
    if (x.roundRect) { x.beginPath(); x.roundRect(cx + 20, cy + 20, bw, bh, fs * 0.25); x.fill(); } else x.fillRect(cx + 20, cy + 20, bw, bh);
    x.fillStyle = "#ffffff"; x.fillText(nr, cx + 20 + fs * 0.3, cy + 20 + bh * 0.74);
    x.fillStyle = "#222222"; x.font = `${ts}px ${SCHRIFT}`;
    x.fillText(kuerzen(x, `Nr. ${nr} – ${beschreibung(t)}`, kw - 32), cx + 16, cy + kh + Math.round(ts * 1.2));
  }
  const blob = await new Promise(r => c.toBlob(r, "image/jpeg", 0.88));
  c.width = c.height = 0; // Zeichenfläche freigeben (iOS begrenzt ihren Speicher)
  if (!blob) throw new Error("Das Bild konnte nicht erstellt werden.");
  return new File([blob], `Bild-Paket ${liste.map(t => nrText(t.nr)).join(" + ")}.jpg`, { type: "image/jpeg" });
}
// Nur ein Bild-Paket gleichzeitig offen: Beim nächsten wird das vorige geschlossen und seine Bild-Adresse freigegeben.
// lauf zählt mit: Wird während des Erstellens schon das nächste angefordert (schnell zwei Outfits angetippt), verfällt das ältere.
let paketOffen = null, lauf = 0;
// Bild-Paket + Bild-Wunsch für ein Outfit (Schritt 4 und die Vorschläge der App). erstellen() muss nicht im Antippen
// laufen; „sichern / teilen“ und „kopieren“ sind eigene Knöpfe, weil Teilen und Zwischenablage ein frisches Tippen brauchen.
// kopiert() = nach dem Kopieren der Anweisung (Schritt 4 klappt dann zu)
export function bildPaketBereich(alle, wovon, kopiert = () => {}) {
  const teile = sortiert(alle); // Oberteile, Jacken, Unterteile, Schuhe … wie im Kleiderschrank
  const box = el("div", { class: "bildpaket-box" }), knopf = el("button", { type: "button", class: "btn primary" });
  const bereit = () => { knopf.disabled = false; knopf.textContent = "🖼 Bild-Paket erstellen"; fill(box, knopf); };
  async function erstellen() {
    paketOffen?.zu();
    const meins = ++lauf;
    knopf.disabled = true; knopf.textContent = "Bild-Paket wird erstellt …";
    let datei;
    try { datei = await bildPaket(teile); } catch (e) { if (meins === lauf) fehlerToast("Hat nicht geklappt", e); console.error(e); bereit(); return; }
    if (meins !== lauf) { bereit(); return; }
    const url = URL.createObjectURL(datei);
    const zu = () => { URL.revokeObjectURL(url); bereit(); if (paketOffen?.zu === zu) paketOffen = null; };
    paketOffen = { zu };
    const kopierBox = el("div", {});
    const teilen = el("button", { type: "button", class: "btn" }, mobil() ? "🖼 Bild-Paket sichern / teilen" : "🖼 Bild-Paket herunterladen");
    teilen.onclick = async () => { if (await bilderWeitergeben([datei])) toast("Jetzt die Anweisung fürs Bild kopieren"); };
    const wunsch = el("button", { type: "button", class: "btn primary" }, "📋 Anweisung fürs Bild kopieren");
    wunsch.onclick = async () => {
      const text = bildText(wovon, teile.slice(0, PAKET_MAX));
      if (!await kopieren(text)) { vonHand(kopierBox, text); return; }
      fill(kopierBox); toast("Anweisung kopiert – mit den Bildern im Chat senden"); kopiert();
    };
    fill(box, el("img", { src: url, alt: "Bild-Paket: " + teile.map(t => "Nr. " + nrText(t.nr)).join(" + "), class: "bildpaket" }),
      teile.length > PAKET_MAX ? el("p", { class: "hint" }, `Im Bild-Paket sind die ersten ${PAKET_MAX} Teile.`) : null,
      traegtWahl(),
      mitInfo(el("p", { class: "hint" }, `① ${mobil() ? "Bild-Paket sichern" : "Bild-Paket herunterladen"} ② Anweisung kopieren ③ im Chat beides senden. Die Fotos gehen dabei an den Anbieter.`),
        `${mobil() ? "„Bild-Paket sichern“ tippen und im Menü „Bild sichern“ wählen, dann liegt es in deinen Fotos." : "Das Bild-Paket landet im Download-Ordner."} Danach „Anweisung fürs Bild kopieren“. In ChatGPT oder Gemini mit ＋ das Bild-Paket anhängen (und bei „Ich“ ein Foto von dir), die Anweisung einfügen und senden.`,
        "Das Bild-Paket zeigt deine Originalfotos, also auch den Hintergrund (Boden, Zimmer). Schau kurz drüber, bevor du es hochlädst.",
        "In den Gratis-Versionen zählt jedes angehängte Bild zu den wenigen Uploads pro Tag."),
      el("div", { class: "actions" }, teilen, wunsch), kopierBox);
  }
  knopf.onclick = erstellen;
  bereit();
  return { el: box, erstellen };
}

// Handy: Teilen-Menü („Bilder sichern“ legt sie in die Fotos, oder direkt an die ChatGPT-App). PC: herunterladen.
// Muss direkt im Antippen laufen (navigator.share braucht ein frisches Tippen), darum werden die Bilder vorher erstellt.
export async function bilderWeitergeben(dateien) {
  if (navigator.canShare?.({ files: dateien })) {
    try { await navigator.share({ files: dateien }); return true; } catch (e) { if (e?.name === "AbortError") return false; console.error(e); }
  }
  for (const f of dateien) {
    const a = el("a", { href: URL.createObjectURL(f), download: f.name }); document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }
  return true;
}

/* ---------- Kopieren ---------- */
// navigator.clipboard braucht ein frisches Antippen: darum direkt im Klick aufrufen, ohne vorher auf etwas zu warten
// letzteKopie: was die App zuletzt kopiert hat (seit 0.36). Fügt sie beim „Antwort einfügen“ genau das wieder ein, hat sie die
// Antwort im Chat noch nicht kopiert.
let letzteKopie = "";
export async function kopieren(text) {
  try { await navigator.clipboard.writeText(text); letzteKopie = text; return true; } catch {}
  const ta = el("textarea", { readOnly: true, value: text, style: "position:fixed;top:0;left:0;opacity:0" });
  document.body.append(ta); ta.select(); ta.setSelectionRange(0, text.length);
  let ok = false; try { ok = document.execCommand("copy"); } catch {}
  ta.remove(); if (ok) letzteKopie = text; return ok;
}

/* ---------- „Jetzt im Chat“ (seit 0.36, Wunsch 23.11.2026) ----------
   Nach dem Kopieren eine kurze nummerierte Liste, was im Chat zu tun ist, statt eines langen „So geht's“-Textes.
   j = { art: "neu" (neuer Chat) | "aenderung" | "anfrage" (beides im Kleiderschrank-Chat), bilder: Anzahl, frage: kommt eine Antwort mit Outfits? } */
function imChatKarte(j) {
  const n = j.bilder || 0;
  const zeilen = [
    j.art === "neu" ? "ChatGPT oder Gemini öffnen und einen neuen Chat beginnen." : "ChatGPT oder Gemini öffnen, und zwar den Chat, in dem dein Kleiderschrank schon ist.",
    n ? `Auf ＋ tippen und ${n === 1 ? "das Bild" : `die ${n} Bilder`} anhängen (${mobil() ? "sie sind gerade in deinen Fotos gelandet" : "sie sind in deinem Download-Ordner"}).` : null,
    "Ins Textfeld tippen, „Einfügen“ wählen und senden.",
    j.frage ? "Warten, bis die Antwort fertig ist. Dann unter der Antwort auf „Kopieren“ tippen (Symbol mit zwei Quadraten, bei Gemini evtl. hinter ⋮)." : "Der Chat antwortet kurz mit „Verstanden“. Fertig!",
    j.frage ? "Hierher zurückkommen und auf „📋 Antwort einfügen“ tippen." : null
  ].filter(Boolean);
  return el("div", { class: "panel hinweis im-chat" }, el("strong", {}, "✓ Kopiert! Jetzt im Chat:"), el("ol", {}, ...zeilen.map(z => el("li", {}, z))));
}
const JETZT_ARTEN = ["neu", "aenderung", "anfrage"];
// Zurück in der App (aus dem Chat): der nächste Schritt geht von selbst auf (siehe chatgptPanel). Nur ein Zuhörer für die ganze App.
let zurueckInDerApp = null, nachStartGezeigt = false;
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") zurueckInDerApp?.(); });
// Klappt Kopieren gar nicht: Text zum Markieren zeigen
export const vonHand = (box, text) => fill(box, el("div", { class: "hint" }, "Kopieren hat nicht geklappt. Tippe in das Feld, markiere alles und kopiere es selbst:"),
  el("textarea", { class: "notiz", readOnly: true, rows: 6, value: text, "aria-label": "Text zum Kopieren" }));

/* ---------- Antwort lesen ---------- */
// Neue Gruppe bei Zeilen wie „Outfit 2“, „**Kombination 1:**“, „### Option 3“, „👗 Outfit 1“, „1. Outfit“, „1️⃣ Look“, „| Outfit 2 |“, „### Kaufideen“.
// Vor dem Wort darf alles stehen, was kein Buchstabe ist (Zeichen, Emojis, Tabellenstriche). Eine Nummer muss dabei sein,
// sonst würde z. B. „Look: lässig“ mitten im Outfit eine neue Gruppe anfangen. „Kaufideen“ nur als reine Überschrift:
// Eine Zeile „Kaufidee: ein Gürtel …“ gehört seit 0.19 zum Outfit darüber.
// Seit 0.21 (Durchsicht 04.11.2026) auch „Outfit #2“, „Outfit Nummer 2“, „Option zwei“, „Outfit B:“ und „Zweites Outfit“: Vorher
// landeten solche Outfits alle in EINER Karte, und Bild-Paket und „Outfit speichern“ mischten ihre Teile.
// Ein Buchstabe zählt nur allein („Outfit A“, „Look B –“), nicht als Wortanfang („Outfit am Abend“, „Look an“).
// „Tag 1: …“ seit 0.28 (Koffer packen: ein Outfit pro Tag)
const WORT = "outfit|kombination|kombi|option|look|vorschlag|variante|idee|tag";
const ZAHLWORT = "eins|zwei|drei|vier|fünf", ORDNUNG = "erste[nrs]?|zweite[nrs]?|dritte[nrs]?|vierte[nrs]?|fünfte[nrs]?";
const KOPF = new RegExp(`^[^\\p{L}]*(\\d+[^\\p{L}\\d]*(${WORT})\\b|(${WORT})\\s*(nr\\.?|nummer|#)?\\s*(\\d+|(${ZAHLWORT})\\b|[a-c](?![\\p{L}\\d]))|(${ORDNUNG})\\s+(${WORT})\\b|kaufideen?[^\\p{L}\\d]*$)`, "iu");
// Kaufidee beim Outfit: „Kaufidee: …“, „**Kaufideen:** …“, „🛍 Kaufidee (optional): …“ → der Text nach dem Doppelpunkt
const KAUFIDEE = /^[^\p{L}]*kaufideen?\b[^:\n]{0,20}:[^\p{L}\d]*(.+)$/iu;
// „Outfit Nr. 2“, „Outfit #2“, „Outfit Nummer 2“ ist die Nummer des Outfits, nicht die eines Teils
const OUTFIT_NR = new RegExp(`\\b(${WORT})\\s*(?:Nr\\.?|Nummer|No\\.?|#)\\s*\\d+`, "gi");
const NUMMER = /\bNr\.?\s*0*(\d{1,6})\b([^\n]*?)(?=\bNr\.?\s*\d|$)/gi;
// Andere Schreibweisen einer Teil-Nummer werden zu „Nr. 012“ (seit 0.25, Durchsicht 11.11.2026): „#012“, „Nummer 12“, „No. 12“,
// eine Zeile „- 012 – Hemd“ und Listen wie „Nr. 005, 015 und 025“ (vorher kam davon nur das erste Teil an). In einer Liste
// zählen weitere Nummern nur genau dreistellig wie in der App, damit „Nr. 012 mit 2 Knöpfen“ oder „Nr. 012, 2026 im Trend“
// kein weiteres Teil ergibt.
const ANDERE_NR = /(?:\bNummer\s+|\bNo\.?\s*|#)(?=0*\d{1,6}\b)/gi;
const NR_AM_ANFANG = /^([^\p{L}\d]*)(\d{3})(?=\s*[–—:-]\s*\p{L})/u;
const NR_LISTE = /\bNr\.?\s*0*\d{1,6}\b(?:\s*(?:,|\+|&|\/|\bund\b|\bsowie\b|\bmit\b)\s*\d{3}\b)+/gi;
const nummernZeile = zeile => zeile.replace(OUTFIT_NR, "").replace(ANDERE_NR, "Nr. ").replace(NR_AM_ANFANG, "$1Nr. $2")
  .replace(NR_LISTE, liste => liste.match(/\d+/g).map(n => "Nr. " + n).join(", "));
// Teile eines Outfits stehen in eigenen Zeilen („- Nr. 009 – Hemd“, „Oberteil: Nr. 040“, „1. Nr. 009“, „| Nr. 009 |“,
// „Outfit 1: Nr. 009 + Nr. 008“). Nummern mitten im Text gehören nicht dazu (Styling-Tipp „mit einer Haarklammer,
// z. B. Nr. 062“, Gemini 03.11.2026) – außer die Gruppe hat gar keine solche Zeile („Kombiniere das Hemd (Nr. 009) mit …“).
// Klammern im Wort vor dem Doppelpunkt sind erlaubt („Oberteil (Basis): Nr. 004“, „Jacke (für draußen): Nr. 018“); ohne das
// fehlten diese Teile im Bild-Paket (Gemini 04.11.2026).
const TEIL_ZEILE = /^[^\p{L}\d]*(\d+[.)]\s*)?([\p{L}][\p{L}\d &/+(),.-]{0,30}:[^\p{L}\d]*)?Nr\.?\s*\d/iu;
const lesbar = s => s.replace(/\*\*|__|`/g, "").replace(/^#+\s*/gm, "");
// Arten in einfacher Form („Ohrringe“ → „ohrring“), um zu sehen, ob ChatGPT bei einer Nummer ein ganz anderes Teil beschreibt
const stamm = w => w.toLowerCase().replace(/(en|e|n|s)$/, "");
const artStaemme = a => a.split(" / ").map(stamm).filter(w => w.length >= 4);
const ALLE_ARTEN = [...GROUP_OF.keys()].flatMap(artStaemme);
function passtNicht(t, beschr) {
  const s = beschr.toLowerCase(), eigen = [t.art, wieVon("Art", t.art)].filter(Boolean).flatMap(artStaemme);
  if (!s || eigen.some(w => s.includes(w))) return false;
  return ALLE_ARTEN.some(w => s.includes(w));
}
export function antwortLesen(text, items) {
  const gruppen = [];
  let akt = null;
  for (const zeile of text.split(/\r?\n/)) {
    if (!akt || KOPF.test(zeile)) { akt = { zeilen: [], nrs: [], imText: [], beschr: new Map(), kaufideen: [] }; gruppen.push(akt); }
    // Kaufidee-Zeilen getrennt merken (die App zeigt sie hervorgehoben beim Outfit); Nummern darin zählen nie als Teil
    const idee = lesbar(zeile).match(KAUFIDEE);
    if (idee) { akt.kaufideen.push(idee[1].trim().slice(0, 200)); akt.zeilen.push(zeile); continue; }
    akt.zeilen.push(zeile);
    const ohne = nummernZeile(zeile), liste = TEIL_ZEILE.test(ohne) ? akt.nrs : akt.imText;
    for (const m of ohne.matchAll(NUMMER)) {
      const n = +m[1], b = m[2].replace(/^[\s–—\-:,(]+/, "").replace(/[\s+,;)]+$/, "").slice(0, 60);
      if (n <= 0) continue;
      if (!liste.includes(n)) liste.push(n);
      if (b && !akt.beschr.has(n)) akt.beschr.set(n, b);
    }
  }
  for (const g of gruppen) if (!g.nrs.length) g.nrs = g.imText;
  const nachNr = new Map(items.map(t => [t.nr, t])), unbekannt = new Set();
  const out = gruppen.map(g => {
    const teile = [], hinweise = [], fremd = []; // fremd = Nummern dieser Gruppe, die es bei ihr nicht gibt
    for (const n of g.nrs) {
      const t = nachNr.get(n);
      if (!t) { unbekannt.add(n); fremd.push(n); continue; }
      if (t.geloescht) hinweise.push(`Nr. ${nrText(n)} liegt im Papierkorb.`);
      // Seit 0.26: Der Chat kennt dann meist einen alten Stand (Verkaufen meldet erst „Nur die Änderungen“ in Schritt 1)
      else if (t.verkauf === "verkauft") hinweise.push(`Nr. ${nrText(n)} ist verkauft. Gib deinem Chat die Änderungen (Schritt 1).`);
      else if (t.verkauf) hinweise.push(`Nr. ${nrText(n)} liegt bei „💰 Zum Verkaufen“. Gib deinem Chat die Änderungen (Schritt 1).`);
      else if (t.nichtAnziehen) hinweise.push(`Nr. ${nrText(n)} ist als „🚫 Ziehe ich nicht an“ markiert.`);
      else if (t.verliehen) hinweise.push(`🤝 Nr. ${nrText(n)} ist gerade an ${t.verliehen.an} verliehen. Kennt dein Chat das noch nicht, gib ihm die Änderungen (Schritt 1).`);
      if (passtNicht(t, g.beschr.get(n) || "")) hinweise.push(`⚠️ In der Antwort steht bei Nr. ${nrText(n)} „${g.beschr.get(n)}“, bei dir ist es „${beschreibung(t)}“. Vielleicht kennt der Chat einen alten Stand: Gib ihm die Änderungen (Schritt 1).`);
      teile.push(t);
    }
    // Einzelne unbekannte Nummern direkt an der Karte nennen (seit 0.21), sonst sieht man nicht, dass dort ein Teil fehlt
    if (fremd.length && teile.length) hinweise.push(`⚠️ ${fremd.map(n => "Nr. " + nrText(n)).join(", ")} gibt es bei dir nicht.`);
    // ohneIdeen = der Text ohne die Kaufidee-Zeilen (die stehen in der Anzeige eigens darunter); text = alles, z. B. zum Speichern
    return { text: lesbar(g.zeilen.join("\n")).trim(), ohneIdeen: lesbar(g.zeilen.filter(z => !KAUFIDEE.test(lesbar(z))).join("\n")).trim(), teile, fremd, hinweise, kaufideen: g.kaufideen };
  }).filter(g => g.text || g.teile.length);
  return { gruppen: out, unbekannt: [...unbekannt].sort((a, b) => a - b) };
}

// Outfits aus der gelesenen Antwort für Schritt 4: Gruppen mit Teilen, ohne Kaufideen. Name = Überschrift der Gruppe bis
// zum Doppelpunkt („Outfit 2“, „Look 1“), sonst „Vorschlag 1“ … Die Namen sind fremder Text und werden nur als Text gezeigt.
// Hat die Antwort Überschriften, zählen nur Gruppen mit Überschrift: Die Einleitung („Zu deiner Nr. 012 passt …“) ist kein Outfit.
// Seit 0.21 zählt ein Outfit mit Überschrift auch, wenn es nur Nummern nennt, die es bei ihr nicht gibt (alter Stand im Chat):
// Vorher stand „✓ 1 Outfit“ über den Karten „Outfit 1“ und „Outfit 2“. Solche Outfits haben keine Teile (kein Bild-Paket, kein Speichern).
// anker = bei „Was passt dazu?“ das Teil, um das es geht: Es gehört in jedes Outfit, auch wenn der Chat es nicht noch einmal nennt
// (sonst fehlte es im Bild-Paket und im gespeicherten Outfit, Durchsicht 04.11.2026).
const OUTFITS = ["Outfit 1", "Outfit 2", "Outfit 3"];
// Überschrift ohne die Teil-Nummern dahinter (seit 0.30): „Tag 1 (Ankunft): Nr. 054, Nr. 026“ → „Tag 1 (Ankunft)“.
// Die Nummern stehen in der Karte ohnehin gleich darunter. Steht vor der ersten Nummer nichts, bleibt die Zeile, wie sie ist.
function ohneNummern(z) {
  const i = z.search(/\bNr\.?\s*\d/i);
  return i > 0 ? z.slice(0, i).replace(/[\s:–—|,+(-]+$/u, "") || z : z;
}
// Kürzen am Wortende mit „…“ statt mitten im Wort
function amWortKuerzen(s, max) {
  if (s.length <= max) return s;
  const schnitt = s.slice(0, max - 1), leer = schnitt.lastIndexOf(" ");
  return (leer > max / 2 ? schnitt.slice(0, leer) : schnitt).replace(/[\s,;:(–—-]+$/u, "") + " …";
}
function outfitsAus(gruppen, anker = null) {
  const namen = new Set(), kopf = g => g.text.split("\n")[0].trim();
  let liste = gruppen.filter(g => (g.teile.length || g.fremd.length) && !/^[^\p{L}]*kaufidee/iu.test(g.text));
  if (liste.some(g => KOPF.test(kopf(g)))) liste = liste.filter(g => KOPF.test(kopf(g)));
  else liste = liste.filter(g => g.teile.length);
  const ohneZeichen = s => s.replace(/^[^\p{L}\d]+/u, "").replace(/[\s–—|-]+$/u, "");
  return liste.map(g => {
    // Erster nicht leerer Teil vor „:“ oder „|“ (bei einer Tabellenzeile „| Outfit 3 | …“ ist der erste Teil leer).
    // voll = derselbe Teil ungekürzt (seit 0.30 für die Tage im Koffer: „Tag 3 (Sightseeing & Abend im“ war nach 30 Zeichen abgeschnitten)
    const voll = KOPF.test(kopf(g)) ? ohneNummern(kopf(g)).split(/[:|]/).map(ohneZeichen).find(Boolean) || "" : "";
    let name = amWortKuerzen(voll, 40);
    for (let k = 1; !name || namen.has(name); k++) name = `Vorschlag ${k}`; // Namen müssen eindeutig sein (Auswahl-Knöpfe)
    namen.add(name);
    // Name beim Speichern: was nach dem Doppelpunkt steht („Outfit 1: Modern Smart Casual“ → „Modern Smart Casual“),
    // aber nicht, wenn dort nur die Nummern stehen („Tag 1: Nr. 054 + Nr. 026“)
    const danach = KOPF.test(kopf(g)) && kopf(g).includes(":") ? ohneZeichen(kopf(g).slice(kopf(g).indexOf(":") + 1)) : "";
    const teile = anker && g.teile.length && !g.teile.some(t => t.nr === anker.nr) ? [anker, ...g.teile] : g.teile;
    return { name, voll: voll || name, titel: danach && !/\bNr\.?\s*\d/i.test(danach) ? danach : name, teile, gruppe: g };
  });
}

/* ---------- Schritt 1: Kleiderschrank an ChatGPT geben ---------- */
// Auch in der Ansicht „Sicherung“ (zip-ansicht.js). nachher() = nach dem Kopieren des Textes (Stand neu anzeigen).
// opt (seit 0.36, nur bei „Outfit finden“, „Was passt dazu?“ und „Koffer packen“): anfrage() = die Frage, die gleich mit in den Text
// kommt; nachKopieren(info) = statt der Karte hier zeigt die Ansicht selbst, was im Chat zu tun ist; stand(v) = nach jeder Prüfung.
// Ein Knopf nach dem anderen (seit 0.36): erst „① Bilder sichern“ hervorgehoben, danach „② Text kopieren“.
export function kleiderschrankSchritt(items, stil, nachher = () => {}, opt = {}) {
  const teile = imChat(items), status = el("div", { class: "hint" }, "…"), felderPlatz = el("div", {}), knoepfe = el("div", { class: "actions" }), box = el("div", {});
  let v = { nie: true };
  const vorbereiten = async (art, knopf) => {
    knopf.disabled = true; const alt = knopf.textContent; knopf.textContent = "Bilder werden erstellt …";
    try {
      const nur = art === "alles" ? teile : v.neu, w = v;
      const dateien = nur.length ? await sammelbilder(nur, art === "alles" ? "Mein Kleiderschrank" : "Neu im Kleiderschrank") : [];
      // Der Text entsteht erst beim Kopieren, damit die Frage (Feld „Noch etwas dazu?“) auf dem neuesten Stand ist
      vorbereitet = { art, dateien, bilderOk: false, stand: standVon(teile), verliehen: verliehenNrs(teile),
        text: frage => art === "alles" ? schrankText(teile, stil, dateien.length, frage) : aenderungText(w.neu, w.weg, w.verliehen, w.zurueck, frage) };
      fill(knoepfe); zeigen();
    } catch (e) { fehlerToast("Hat nicht geklappt", e); console.error(e); }
    finally { knopf.disabled = false; knopf.textContent = alt; }
  };
  // Alte Vorschau-Adressen erst freigeben, wenn ihre Bilder nicht mehr auf der Seite stehen (sonst Ladefehler in der Konsole)
  const freigeben = () => { const alte = vorschauUrls; vorschauUrls = []; requestAnimationFrame(() => alte.forEach(u => URL.revokeObjectURL(u))); };
  function zeigen() {
    if (!vorbereitet) return;
    freigeben();
    const { art, dateien } = vorbereitet, n = dateien.length, kopierBox = el("div", {});
    const bilderKnopf = el("button", { type: "button", class: vorbereitet.bilderOk ? "btn" : "btn primary" }, mobil() ? `🖼 ${n === 1 ? "Bild" : n + " Bilder"} sichern` : `🖼 ${n === 1 ? "Bild" : n + " Bilder"} herunterladen`);
    bilderKnopf.onclick = async () => {
      if (!await bilderWeitergeben(dateien) || !vorbereitet) return;
      vorbereitet.bilderOk = true; zeigen(); toast(mobil() ? "Jetzt „② Text kopieren“" : "Heruntergeladen – jetzt „② Text kopieren“");
    };
    const textKnopf = el("button", { type: "button", class: !n || vorbereitet.bilderOk ? "btn primary" : "btn" }, "📋 Text kopieren");
    textKnopf.onclick = async () => {
      const frage = opt.anfrage?.() || null, text = vorbereitet.text(frage);
      if (!await kopieren(text)) { vonHand(kopierBox, text); return; }
      try { await setMeta("chatgptStand", { zeit: new Date().toISOString(), teile: vorbereitet.stand, verliehen: vorbereitet.verliehen }); } catch (e) { console.error(e); }
      const info = { art: art === "alles" ? "neu" : "aenderung", bilder: n, frage: !!frage };
      vorbereitet = null;
      if (opt.nachKopieren) { fill(box); opt.nachKopieren(info); } else fill(box, imChatKarte(info));
      freigeben();
      toast("Kopiert – jetzt im Chat einfügen");
      nachher(); pruefen();
    };
    const bilder = dateien.map(f => { const u = URL.createObjectURL(f); vorschauUrls.push(u); return el("img", { src: u, alt: f.name, class: "sammelbild" }); });
    const zeile = (nr, knopf, fertig) => el("div", { class: "ablauf-zeile" }, el("span", { class: fertig ? "ablauf-nr fertig" : "ablauf-nr" }, fertig ? "✓" : nr), knopf);
    fill(box, el("div", { class: "sammelbilder" }, ...bilder),
      n ? zeile("1", bilderKnopf, vorbereitet.bilderOk) : null,
      zeile(n ? "2" : "1", textKnopf, false),
      n && mobil() ? el("p", { class: "hint" }, "Bei ① im Menü „Bilder sichern“ wählen – sie landen in deinen Fotos. Danach zeigt dir die App, was im Chat zu tun ist.")
        : el("p", { class: "hint" }, "Danach zeigt dir die App, was im Chat zu tun ist."),
      n > 3 ? el("p", { class: "hint" }, `Die kostenlosen Versionen erlauben nur wenige Uploads pro Tag (ChatGPT etwa 3). Schick heute 3 Bilder und die übrigen ${n - 3} morgen nach (einfach mit „Hier sind die weiteren Bilder“).`) : null,
      kopierBox);
  }
  async function pruefen() {
    const stand = await getMeta("chatgptStand").catch(() => null);
    v = vergleich(teile, stand);
    const alles = el("button", { type: "button", class: v.nie ? "btn primary" : "btn" }, v.nie ? "🖼 Kleiderschrank-Bilder erstellen" : "Alles neu (für einen neuen Chat)");
    alles.onclick = () => vorbereiten("alles", alles);
    const aenderung = el("button", { type: "button", class: "btn primary" }, "🖼 Nur die Änderungen vorbereiten");
    aenderung.onclick = () => vorbereiten("aenderung", aenderung);
    if (v.nie) status.textContent = `Noch nicht weitergegeben. Die App macht aus deinen ${teile.length} Teilen ${Math.max(1, Math.ceil(teile.length / PRO_BILD))} Sammelbild${teile.length > PRO_BILD ? "er" : ""} mit Nummern – so sieht ChatGPT oder Gemini deine echten Sachen.`;
    else if (v.gleich) status.textContent = `✅ Dein Chat kennt deinen aktuellen Kleiderschrank (gegeben am ${datum(new Date(v.zeit))}). Nutzt du einen anderen Chat (z. B. Gemini statt ChatGPT), gib ihn dort mit „Alles neu“.`;
    else status.textContent = `⚠️ Seit dem ${datum(new Date(v.zeit))}: ${[v.neu.length ? `${v.neu.length} neu oder geändert` : null, v.weg.length ? `${v.weg.length} nicht mehr da` : null,
      v.verliehen.length ? `${v.verliehen.length} verliehen` : null, v.zurueck.length ? `${v.zurueck.length} wieder da` : null].filter(Boolean).join(", ")}. Gib deinem Chat die Änderungen, damit er den aktuellen Stand kennt.`;
    fill(knoepfe, v.nie || v.gleich ? alles : aenderung, v.nie || v.gleich ? null : alles);
    if (!teile.length) fill(knoepfe);
    if (vorbereitet) fill(knoepfe); // Bilder sind schon erstellt: dann zählen nur ① und ② (ein Knopf nach dem anderen)
    opt.stand?.(v);
  }
  pruefen(); zeigen();
  // felderPlatz: dort zeigt „Outfit finden“ das Feld „Noch etwas dazu?“, wenn die Frage gleich mit in diesen Text kommt
  return { el: el("div", {}, status, felderPlatz, knoepfe, box), zustand: () => v, felderPlatz };
}

/* ---------- Anzeige unter „Outfit finden“ und „Was passt dazu?“ ---------- */
// frage = { situation: { anlass, schickWahl, temperatur, wetter } } oder { teil }; kachel(t) = kleine Kachel eines Teils
// Geführte Schritte (seit 0.19, Wunsch 04.11.2026): Jeder Schritt klappt auf und zu wie Schritt 1. Erledigt → zu mit ✓,
// der nächste geht auf. Klappt etwas nicht (Kopieren, Chat kennt den Kleiderschrank nicht), bleibt der Schritt offen.
export function chatgptPanel(items, stil, frage, kachel) {
  const m = merker(frage), ergebnis = el("div", {}), kopierBox = el("div", {});
  // m.offen merkt sich, was auf ist (auch von Hand auf- oder zugeklappt), damit es das Neuzeichnen bei jedem Tippen übersteht
  const schritt = (nr, titel, ...inhalt) => {
    const stand = el("span", { class: "schritt-stand" });
    const d = el("details", { class: "mehr schritt" }, el("summary", {}, titel, stand), ...inhalt);
    d.open = !!m.offen[nr];
    d.ontoggle = () => { m.offen[nr] = d.open; };
    return { d, stand, auf: offen => { m.offen[nr] = offen; d.open = offen; } };
  };

  // Schritt 1: Kleiderschrank (auch in „Sicherung“). Aufklappen, solange der Chat den aktuellen Stand nicht kennt.
  // Seit 0.36 (Wunsch 23.11.2026): Kennt der Chat den Kleiderschrank noch nicht (oder nicht den neuesten Stand), kommt die Frage gleich
  // mit in diesen Text: „1. Kleiderschrank und Frage an den Chat geben“, Schritt 2 entfällt dann. Ein Wechsel in den Chat weniger.
  const stand1 = el("span", { class: "schritt-stand" }), titel1 = el("span", {}, "1. Kleiderschrank an den Chat geben");
  let zusammenVorher = null;
  const schritt1 = kleiderschrankSchritt(items, stil, () => { schrank.open = false; stand1.textContent = "✓ aktuell"; }, {
    anfrage: () => anfrageText(frage, cleanText(freitext.value), stil),
    nachKopieren: info => { m.anfrageFuer = schluessel(); m.mitEins = true; stand2(); m.jetzt = info; jetztZeichnen(); s2.auf(false); s3.auf(true); s3.d.scrollIntoView({ block: "start" }); },
    stand: v => {
      const zusammen = v.nie || !v.gleich;
      if (zusammen) { schritt1.felderPlatz.append(felder); titel1.textContent = "1. Kleiderschrank und Frage an den Chat geben"; stand1.textContent = ""; if (zusammenVorher !== true) schrank.open = true; }
      else { felderHeim.append(felder); titel1.textContent = "1. Kleiderschrank an den Chat geben"; stand1.textContent = "✓ aktuell"; }
      s2.d.hidden = zusammen; zusammenVorher = zusammen;
    } });
  const schrank = el("details", { class: "mehr schritt" }, el("summary", {}, titel1, stand1), schritt1.el);

  // Schritt 2: Anfrage. Was gerade gefragt würde; ändert es sich nach dem Kopieren (z. B. anderes Wetter oben), ist die
  // kopierte Anfrage veraltet und Schritt 2 geht wieder auf.
  const q = frage.situation || {}, k = frage.koffer || null;
  const nichtsAngetippt = k ? !k.tage && !k.temperatur && !k.wetter?.length && !k.anlaesse?.length : !frage.teil && !q.anlass && !q.schickWahl && !q.temperatur && !q.wetter?.length;
  const schluessel = () => JSON.stringify([frage.teil?.nr ?? null, q.anlass, q.schickWahl, q.temperatur, q.wetter, k, cleanText(m.zusatz), stilMit]);
  if (m.anfrageFuer && m.anfrageFuer !== schluessel()) m.offen[2] = true;
  // Beim Koffer (seit 0.28, Wunsch 18.11.2026) ist das Textfeld größer: Dort beschreibt sie ihre Reise mit eigenen Worten
  const freitext = el("textarea", { class: "notiz", maxLength: k ? MAX_ZUSATZ : 300, rows: k ? 3 : 2, value: m.zusatz,
    placeholder: k ? "z. B. Städtetrip nach Rom, viel zu Fuß, abends schick essen, ein Tag am Meer" : frage.teil ? "z. B. fürs Büro, eher locker" : "z. B. Italiener, Freitagabend, will nicht frieren",
    "aria-label": k ? "Was soll die KI noch wissen?" : "Noch etwas dazu" });
  const STIL = "Meinen Stil mitschicken";
  const optionen = choice({ options: [STIL], selected: stilMit ? [STIL] : [], max: 0, onChange: sel => { stilMit = sel.includes(STIL); stand2(); } });
  const knopfAnfrage = el("button", { type: "button", class: "btn primary" }, "📋 Anfrage kopieren");
  // Die Felder stehen in Schritt 2, oder in Schritt 1, wenn die Frage dort gleich mit in den Kleiderschrank-Text kommt (felderHeim = ihr Platz in Schritt 2)
  const felder = el("div", {},
    k ? field("Was soll die KI noch wissen?", "freiwillig, in deinen Worten", freitext, "Alles, was oben nicht steht: Wohin es geht, was du vorhast, was du auf keinen Fall vergessen willst. Das kommt mit in die Anfrage.")
      : field("Noch etwas dazu?", "freiwillig", freitext),
    nichtsAngetippt ? el("p", { class: "hint" }, k ? "Tipp: Oben ist noch nichts angetippt. Tipp Tage, Temperatur und was du vorhast an, dann packt der Chat passender."
      : "Tipp: Oben ist noch nichts angetippt. Tipp Anlass, Temperatur und Wetter an, dann weiß der Chat, wofür das Outfit ist.") : null,
    optionen.el);
  const felderHeim = el("div", {}, felder);
  const s2 = schritt(2, k ? "2. Nach einer Packliste fragen" : frage.teil ? "2. Fragen: Was passt dazu?" : "2. Nach Outfits fragen",
    felderHeim, el("div", { class: "actions" }, knopfAnfrage), kopierBox);
  // Ging die Frage schon mit Schritt 1 an den Chat (seit 0.41, iPhone-Test: „✓ kopiert“ sah aus, als hätte sie Schritt 2 schon gemacht),
  // sagt Schritt 2 das ausdrücklich; neu fragen braucht es erst, wenn sich oben etwas ändert
  const mitEinsHinweis = el("p", { class: "hint", hidden: true }, "Deine Frage ist schon mit Schritt 1 an den Chat gegangen. Hier fragst du nur neu, wenn du oben etwas änderst.");
  const stand2 = () => { const aktuell = m.anfrageFuer === schluessel();
    s2.stand.textContent = aktuell ? (m.mitEins ? "✓ ging mit Schritt 1 mit" : "✓ kopiert") : m.anfrageFuer ? "neu kopieren" : "";
    mitEinsHinweis.hidden = !(aktuell && m.mitEins); };
  s2.d.querySelector("summary")?.after(mitEinsHinweis);
  freitext.oninput = () => { m.zusatz = freitext.value; stand2(); };
  knopfAnfrage.onclick = async () => {
    const text = anfrageText(frage, cleanText(freitext.value), stil);
    if (!await kopieren(text)) { vonHand(kopierBox, text); return; }
    fill(kopierBox); m.anfrageFuer = schluessel(); m.mitEins = false; stand2();
    // Ohne aktuellen Kleiderschrank im Chat rät die KI oder nennt alte Nummern. Dann bleibt Schritt 2 offen, damit der Hinweis zu sehen ist.
    const v = schritt1.zustand();
    if (v.nie) { fill(kopierBox, el("p", { class: "hint" }, "⚠️ Anfrage kopiert. Dein Chat kennt deinen Kleiderschrank aber noch nicht: Gib ihn zuerst (Schritt 1), dann die Anfrage in denselben Chat.")); schrank.open = true; return; }
    if (!v.gleich) { fill(kopierBox, el("p", { class: "hint" }, "⚠️ Anfrage kopiert. Dein Kleiderschrank hat sich aber geändert: Am besten erst die Änderungen geben (Schritt 1).")); schrank.open = true; return; }
    toast("Anfrage kopiert – jetzt in deinem Kleiderschrank-Chat einfügen");
    m.jetzt = { art: "anfrage", bilder: 0, frage: true }; jetztZeichnen();
    s2.auf(false); s3.auf(true);
  };
  // Kein Knopf „ChatGPT öffnen“: Aus der Home-Bildschirm-App öffnete er nur die Web-Seite, nicht die ChatGPT-App (iPhone-Test 03.11.2026)

  // Schritt 3: Antwort einfügen. Die Outfits stehen darunter außerhalb des Schritts, damit sie zugeklappt sichtbar bleiben.
  const feld = el("textarea", { class: "notiz", maxLength: MAX_ANTWORT, rows: 4, value: m.antwort, placeholder: "Antwort aus dem Chat hier einfügen", "aria-label": "Antwort aus dem Chat" });
  feld.oninput = () => { m.antwort = feld.value; };
  const knopfZeigen = el("button", { type: "button", class: "btn" }, "Outfits anzeigen");
  const leeren = el("button", { type: "button", class: "btn" }, "Leeren");
  // Seit 0.36: „Jetzt im Chat“-Liste nach dem Kopieren und ein Knopf, der die Antwort direkt aus der Zwischenablage holt
  // (das iPhone fragt dabei kurz „Einfügen“). Klappt das nicht, bleibt das Feld zum Selbst-Einfügen.
  const jetztBox = el("div", {});
  const einfuegen = el("button", { type: "button", class: "btn primary" }, "📋 Antwort einfügen");
  einfuegen.onclick = async () => {
    let text = "";
    try { text = (await navigator.clipboard.readText()) || ""; } catch (e) { console.warn("Zwischenablage nicht lesbar", e); }
    if (!text.trim()) { feld.focus(); toast("Tippe ins Feld darunter und wähle „Einfügen“."); return; }
    if (letzteKopie && text.trim() === letzteKopie.trim()) { toast("Das ist noch deine Anfrage. Kopiere zuerst im Chat die Antwort.", 5000); return; }
    feld.value = text.slice(0, MAX_ANTWORT); m.antwort = feld.value; anzeigen(feld.value, true); ergebnis.scrollIntoView({ block: "start" });
  };
  const s3 = schritt(3, "3. Antwort einfügen", jetztBox, el("div", { class: "actions" }, einfuegen),
    field("Oder selbst einfügen", null, feld, "Kopiere die ganze Antwort aus dem Chat und füge sie hier ein. Die App zeigt die Outfits dann mit deinen Fotos. Übernommen werden nur die Nummern, der Text bleibt nur hier zum Lesen."),
    el("div", { class: "actions" }, leeren, knopfZeigen));
  // Liste „Jetzt im Chat“, solange auf die Antwort gewartet wird; Schritt 3 dann hervorgehoben
  const jetztZeichnen = () => { const offen = !!m.jetzt && !m.angezeigt.trim(); fill(jetztBox, offen ? imChatKarte(m.jetzt) : null); s3.d.classList.toggle("dran", offen); };

  // Schritt 4: Bild als eigene Nachricht, wenn die Antwort mit den Outfits da ist. Ist sie eingefügt, wählt sie ein Outfit
  // daraus und bekommt ein Bild-Paket mit genau diesen Teilen; sonst nur den Bild-Wunsch (Outfit 1/2/3, Sammelbilder).
  const schritt4 = el("div", {});
  // Beim Koffer seit 0.30 auch (Wunsch iPhone-Test 18.11.2026): ein Tag aus der Antwort als Bild
  const s4 = schritt(4, k ? "4. Bild von einem Tag (freiwillig)" : "4. Bild vom Outfit (freiwillig)", schritt4);
  const stand4 = () => { s4.stand.textContent = m.bildKopiert ? "✓ kopiert" : ""; };
  const bildFertig = () => { m.bildKopiert = true; stand4(); s4.auf(false); };
  function bildSchritt(gruppen) {
    const outfits = gruppen ? outfitsAus(gruppen, frage.teil).filter(o => o.teile.length) : [];
    // Beim Koffer gibt es kein „Outfit 1“ ohne eingefügte Antwort: Die Tage stehen erst in der Antwort
    if (!outfits.length && k) { fill(schritt4, el("p", { class: "hint" }, "Füg zuerst die Antwort bei Schritt 3 ein. Dann wählst du hier einen Tag, und die App macht ein Bild-Paket mit genau diesen Teilen.")); return; }
    if (!outfits.length) {
      const bildBox = el("div", {});
      const wahl = choice({ options: ["Outfit 1", "Outfit 2", "Outfit 3"], selected: [m.bildOutfit], onChange: sel => { m.bildOutfit = sel[0] || "Outfit 1"; } });
      const knopfBild = el("button", { type: "button", class: "btn" }, "📋 Anweisung fürs Bild kopieren");
      knopfBild.onclick = async () => {
        const text = bildText(`${OUTFITS.includes(m.bildOutfit) ? m.bildOutfit : "Outfit 1"} aus deiner Antwort`);
        if (!await kopieren(text)) { vonHand(bildBox, text); return; }
        fill(bildBox); toast("Anweisung kopiert – im selben Chat einfügen"); bildFertig();
      };
      fill(schritt4, field("Welches Outfit?", null, wahl.el,
          "Erst, wenn die Antwort mit den Outfits da ist. Tipp: Füg die Antwort zuerst bei Schritt 3 ein. Dann macht die App ein Bild-Paket mit genau diesen Teilen in groß, und das Bild wird deinen echten Sachen ähnlicher."),
        traegtWahl(),
        el("div", { class: "actions" }, knopfBild), bildBox);
      return;
    }
    const paketBox = el("div", {});
    const zeigen = (o, sofort) => { const b = bildPaketBereich(o.teile, `„${o.name}“ aus deiner Antwort`, bildFertig); fill(paketBox, b.el); if (sofort) b.erstellen(); };
    const wahl = choice({ options: outfits.map(o => o.name), selected: outfits.some(o => o.name === m.bildOutfit) ? [m.bildOutfit] : [],
      onChange: sel => { m.bildOutfit = sel[0] || ""; const o = outfits.find(o => o.name === sel[0]); if (o) zeigen(o, true); else fill(paketBox); } });
    const gewaehlt = outfits.find(o => o.name === m.bildOutfit);
    if (gewaehlt) zeigen(gewaehlt, false);
    fill(schritt4, field(k ? "Welcher Tag?" : "Welches Outfit?", null, wahl.el,
      "Die App legt die Teile des Outfits groß in ein Bild-Paket. Das hängst du im Chat zusammen mit der Anweisung an, dann bleibt das Bild näher an deinen echten Sachen."), paketBox);
  }

  // Eingeklappter Text einer Antwort-Karte; was aufgeklappt ist, merkt sich m.textAuf (übersteht das Neuzeichnen)
  const textKlappe = (i, titel, text) => {
    const d = el("details", { class: "mehr antwort-text" }, el("summary", {}, titel), el("div", { class: "chatgpt-text" }, text));
    d.open = !!m.textAuf?.[i];
    d.ontoggle = () => { (m.textAuf ||= {})[i] = d.open; };
    return d;
  };
  // weiter = gerade eingefügt oder „Outfits anzeigen“ getippt: Schritt 3 zu, Schritt 4 auf
  const anzeigen = (text, weiter = false) => {
    const neu = text.slice(0, MAX_ANTWORT);
    if (neu !== m.angezeigt) { m.bildKopiert = false; m.textAuf = {}; stand4(); } // andere Antwort → Bild noch nicht gemacht, Texte zu
    m.angezeigt = neu;
    if (!m.angezeigt.trim()) { fill(ergebnis); bildSchritt(null); s3.stand.textContent = ""; return; }
    if (m.jetzt) { m.jetzt = null; jetztZeichnen(); } // Antwort ist da: die Liste „Jetzt im Chat“ ist erledigt
    const { gruppen, unbekannt } = antwortLesen(m.angezeigt, items);
    bildSchritt(gruppen);
    const outfits = outfitsAus(gruppen, frage.teil), outfitVon = new Map(outfits.map(o => [o.gruppe, o]));
    s3.stand.textContent = outfits.length ? `✓ ${outfits.length} ${outfits.length === 1 ? "Outfit" : "Outfits"}` : "✓ eingefügt";
    // Koffer packen (seit 0.28): alle Teile aus der Antwort mit einem Tippen als Packliste übernehmen (nur, was noch im Kleiderschrank ist),
    // dazu die Tage („Tag 1: …“). Was schon abgehakt war und wieder dabei ist, bleibt abgehakt (koffer.js).
    let uebernahme = null, uebernahmeLeiste = null;
    if (k && frage.uebernehmen) {
      // Seit 0.31 (Durchsicht 19.11.2026) auch ohne Teile, die sie verkaufen will oder als 🚫 markiert hat: Die kommen sonst in keinen
      // Vorschlag, also auch nicht in den Koffer. Der Chat kennt sie evtl. noch aus einem alten Stand. Die Tage verlieren sie in koffer.js.
      const alle = [...new Set(gruppen.flatMap(g => g.teile).filter(t => !t.geloescht && t.verkauf !== "verkauft"))];
      // Seit 0.34 auch ohne verliehene Teile (die sind nicht da)
      const nrs = alle.filter(t => !t.verkauf && !t.nichtAnziehen && !t.verliehen).map(t => t.nr), draussen = alle.filter(t => t.verkauf || t.nichtAnziehen || t.verliehen);
      // Seit 0.50 „Outfit 1 (…)“ statt „Tag 1 (…)“; alte Antworten mit „Tag“ und Chats, die „Look 1“ schreiben, gelten weiter
      const tage = outfits.filter(o => /^[^\p{L}]*(tag|outfit|look)\b/iu.test(o.name) && o.teile.length).map(o => ({ titel: amWortKuerzen(o.voll, 60), nrs: o.teile.map(t => t.nr) }));
      if (nrs.length) {
        const knopf = el("button", { type: "button", class: "btn primary" }, `🧳 ${nrs.length === 1 ? "1 Teil" : nrs.length + " Teile"} als Packliste übernehmen`);
        knopf.onclick = () => frage.uebernehmen(nrs, tage);
        // Der Knopf steht seit 0.41 in einer festen Leiste unten am Bildschirm (iPhone-Test: zwischen dem langen Text schwer zu finden),
        // solange die Antwort zu sehen ist; oben bleibt nur der Hinweis
        uebernahme = el("div", { class: "panel hinweis" }, el("p", {}, "Die Antwort als deine Packliste übernehmen? Deine bisherige Liste wird ersetzt, abgehakte Teile bleiben abgehakt. Der Knopf dafür steht unten."),
          draussen.length ? el("p", { class: "hint" }, `${draussen.map(t => "Nr. " + nrText(t.nr)).join(", ")} ${draussen.length === 1 ? "kommt" : "kommen"} nicht mit (beim Verkaufen, verliehen oder als „🚫 Ziehe ich nicht an“ markiert).`) : null);
        uebernahmeLeiste = el("div", { class: "actions fest-unten fest-uebernehmen" }, knopf);
      }
    }
    fill(ergebnis, uebernahme,
      unbekannt.length ? el("p", { class: "hint" }, `${unbekannt.map(n => "Nr. " + nrText(n)).join(", ")} gibt es in deinem Kleiderschrank nicht. Vielleicht kennt der Chat noch einen alten Stand: Gib ihm die Änderungen (Schritt 1).`) : null,
      !gruppen.some(g => g.teile.length) ? el("p", { class: "hint" }, "In der Antwort stehen keine Nummern von deinen Teilen. Bitte im Chat: „Nenne bitte jedes Teil mit seiner Nummer.“") : null,
      ...gruppen.map((g, i) => {
        // Der lange Text aus dem Chat steht eingeklappt (seit 0.20, Wunsch 04.11.2026); sichtbar bleiben Titel, Fotos,
        // Kaufideen und „Outfit speichern“. Ein Sammelblock „Kaufideen“ bleibt offen sichtbar.
        const o = outfitVon.get(g), zeilen = g.ohneIdeen.split("\n"), mitKopf = !!o && KOPF.test(zeilen[0]);
        const titel = o ? (mitKopf ? ohneNummern(zeilen[0].replace(/^[^\p{L}\d]+/u, "").trim()) : o.name) : null;
        const rest = (mitKopf ? zeilen.slice(1).join("\n") : g.ohneIdeen).trim();
        if (!o && /^[^\p{L}]*kaufideen?/iu.test(g.ohneIdeen)) return el("div", { class: "kaufidee" }, el("p", {}, "🛍 " + g.ohneIdeen));
        // Bei einem Outfit seine Teile (bei „Was passt dazu?“ samt dem Teil, um das es geht), sonst die Teile der Gruppe
        const teile = o ? o.teile : g.teile;
        return el("div", { class: "panel kombi" },
          titel ? el("div", { class: "kombi-titel" }, titel) : null,
          teile.length ? el("div", { class: "kombi-nummern" }, teile.map(t => `Nr. ${nrText(t.nr)}`).join(" + ")) : null,
          teile.length ? el("div", { class: "kombi-teile" }, ...teile.map(kachel)) : null,
          o && !teile.length ? el("p", { class: "hint" }, `⚠️ Keins dieser Teile gibt es in deinem Kleiderschrank (${g.fremd.map(n => "Nr. " + nrText(n)).join(", ")}). Vielleicht kennt der Chat noch einen alten Stand: Gib ihm die Änderungen (Schritt 1).`) : null,
          ...g.hinweise.map(h => el("p", { class: "hint" }, h)),
          // Kaufideen gehören zum Outfit (seit 0.19), hervorgehoben; gespeichert wird der ganze Text samt Kaufideen
          g.kaufideen.length ? el("div", { class: "kaufidee" }, ...g.kaufideen.map(k => el("p", {}, "🛍 Kaufidee: " + k))) : null,
          rest ? textKlappe(i, o ? "Erklärung und Styling-Tipps" : zeilen[0].replace(/^[^\p{L}\d]+/u, "").slice(0, 50) + (zeilen[0].length > 50 ? " …" : ""), rest) : null,
          o && teile.length ? el("div", { class: "actions" }, speichernKnopf(teile, o.titel, g.text, "chat")) : null);
      }), uebernahmeLeiste);
    // Beim Koffer bleibt Schritt 4 zu: Dort kommt erst „als Packliste übernehmen“, das Bild ist ein Extra
    if (weiter) { s3.auf(false); if (!k && outfits.some(o => o.teile.length)) s4.auf(true); }
  };
  // Eingefügt → gleich anzeigen (der Knopf „Outfits anzeigen“ bleibt für selbst getippte Änderungen)
  feld.onpaste = () => setTimeout(() => { m.antwort = feld.value; anzeigen(feld.value, true); }, 0);
  knopfZeigen.onclick = () => { anzeigen(feld.value, true); ergebnis.scrollIntoView({ behavior: "smooth" }); };
  leeren.onclick = () => { feld.value = m.antwort = ""; anzeigen(""); s4.auf(false); s3.auf(true); };
  anzeigen(m.angezeigt); stand2(); stand4(); jetztZeichnen(); // nach dem Neuzeichnen (z. B. Zurück von einem Teil) wieder da
  // Zurück aus dem Chat (seit 0.36): Wartet die App auf die Antwort, geht Schritt 3 auf und kommt ins Bild. Auch nach einem Neustart
  // der App (das iPhone schließt sie oft im Hintergrund) einmal, wenn die Ansicht wieder aufgeht.
  zurueckInDerApp = () => {
    if (!s3.d.isConnected || !m.jetzt || m.angezeigt.trim()) return;
    s3.auf(true); s3.d.scrollIntoView({ block: "start" }); toast("Willkommen zurück – jetzt „📋 Antwort einfügen“ tippen");
  };
  if (!nachStartGezeigt) { nachStartGezeigt = true; if (m.jetzt && !m.angezeigt.trim()) setTimeout(() => zurueckInDerApp?.(), 400); }

  return el("div", { class: "panel chatgpt" },
    mitInfo(el("strong", {}, "💬 Mit ChatGPT oder Gemini"),
      "Eine Chat-KI wie ChatGPT oder Gemini sieht deine echten Sachen auf Fotos, kennt Trends und macht kreativere Vorschläge als die festen Regeln der App. Du lädst die Bilder und den Text selbst im Chat hoch – die App schickt nichts. Ist eine KI für heute am Limit, nimm die andere.",
      "Was an den Anbieter geht: die Fotos deiner Teile, ihre Angaben (auch Notizen), „Mein Stil“ (wenn angehakt) und ein Foto von dir, falls du eins anhängst.",
      "In den Einstellungen kannst du ausschalten, dass deine Chats zum Verbessern der KI genutzt werden. ChatGPT: „Datenkontrollen“, der Chat bleibt erhalten. Gemini: „Gemini-Apps-Aktivität“ bzw. „Aktivität speichern“; ist sie aus, bleibt ein Chat dort aber nur wenige Tage, danach den Kleiderschrank neu geben."),
    el("div", { class: "hint" }, "Was du dort hochlädst, geht an OpenAI (ChatGPT) bzw. Google (Gemini)."),
    schrank, s2.d, s3.d, ergebnis, s4.d);
}
