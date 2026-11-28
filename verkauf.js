// „💰 Verkaufen“ (seit 0.26, Wunsch 18.11.2026): ein Teil auf dem Weg zum Verkauf begleiten, mit Übersicht.
// Am Teil (und seit 0.32 am Ding im Haushalt): verkauf = "zumVerkauf" (will ich verkaufen) | "eingestellt" (liegt auf einer Plattform)
// | "verkauft"; sonst fehlt das Feld oder ist null.
// Dazu freiwillig: preis (Preis auf der Plattform, in €), erloes (wofür es verkauft wurde), eingestelltAm und verkauftAm (Zeitpunkte),
// seit 0.32 plattform (Wunsch 19.11.2026: Vinted, Kleinanzeigen, eBay als Knöpfe oder selbst eingetippt; vorher gab es nur Vinted,
// darum gilt „eingestellt“ ohne Plattform als Vinted) und kaufpreis (wofür sie es gekauft hat, für die Verkaufs-Übersicht).
// Ein Teil mit Verkaufs-Stand kommt in keine Vorschläge (App und Chat), wie „🚫 Ziehe ich nicht an“: Wer etwas loswerden will,
// soll es nicht wieder vorgeschlagen bekommen. Verkaufte Teile sind nicht mehr im Kleiderschrank, nur noch unter „✅ Verkauft“.
// Sie bleiben mit Nummer gespeichert (Nummern werden ohnehin nie neu vergeben) und kommen mit kleinem Foto in die Sicherung,
// damit die Übersicht erhalten bleibt. Die App schickt nichts an eine Plattform; Einstellen und Verkaufen macht sie selbst dort.
// Texte nur als Text (textContent/value), nie per innerHTML.
import { el, fill, toast, fehlerToast, field, choice, datumText, clean } from "./ui.js?v=21";
import { updateItem, nrText } from "./speicher.js?v=12";

export const ZUM_VERKAUF = "zumVerkauf", EINGESTELLT = "eingestellt", VERKAUFT = "verkauft";
export const VERKAUF_STUFEN = [ZUM_VERKAUF, EINGESTELLT, VERKAUFT];
export const VERKAUF_NAME = "💰 Zum Verkaufen", VERKAUFT_NAME = "✅ Verkauft";
// Plattformen als Knöpfe (seit 0.32); andere tippt sie unter „Andere …“ selbst ein (eigener Knopf „Plattform“, wie bei den Merkmalen)
export const PLATTFORMEN = ["Vinted", "Kleinanzeigen", "eBay"];
export const MAX_PLATTFORM = 30;
export const plattformVon = t => t?.plattform || "Vinted";
// Seit 0.39: ohne Plattform verkauft (Flohmarkt, Bekannte). Zählt nicht für die Meldegrenze der Plattformen (verkaeufe.js).
export const PRIVAT = "Privat";
// Ab so vielen Tagen online schlägt die App vor, den Preis zu senken (nur als Hinweis beim Öffnen, keine Mitteilung)
export const LANGE_TAGE = 30;
export const MAX_PREIS = 99999;
const TAG = 24 * 3600 * 1000;

export const istVerkauft = t => t?.verkauf === VERKAUFT;
export const imVerkauf = t => t?.verkauf === ZUM_VERKAUF || t?.verkauf === EINGESTELLT;
// Im Kleiderschrank: nicht im Papierkorb und nicht verkauft (zum Verkaufen gehört es ihr ja noch)
export const imSchrank = t => !t.geloescht && !istVerkauft(t);

// Ganze Tage seit einem Zeitpunkt, nach Kalendertagen (gestern Abend = 1 Tag)
const tagAnfang = d => new Date(d).setHours(0, 0, 0, 0);
export const tageSeit = iso => iso ? Math.max(0, Math.round((tagAnfang(Date.now()) - tagAnfang(iso)) / TAG)) : 0;
const tageText = n => n === 0 ? "heute" : n === 1 ? "seit gestern" : `seit ${n} Tagen`;
export const langeOnline = t => t.verkauf === EINGESTELLT && tageSeit(t.eingestelltAm) >= LANGE_TAGE;

// „12“, „12,50“, „12.5 €“ → 12 / 12.5; leer → null; unbrauchbar → undefined
export function preisLesen(s) {
  const roh = String(s ?? "").replace(/€|eur(o)?/gi, "").replace(/\s/g, "");
  if (!roh) return null;
  if (!/^\d{1,5}([.,]\d{1,2})?$/.test(roh)) return undefined;
  const n = Math.round(Number(roh.replace(",", ".")) * 100) / 100;
  return n >= 0 && n <= MAX_PREIS ? n : undefined;
}
// 12 → „12 €“, 12.5 → „12,50 €“ (seit 0.32 mit festem Leerzeichen: sonst brach „192 €“ zwischen Zahl und € um)
export const preisText = n => typeof n === "number" && isFinite(n)
  ? n.toLocaleString("de-DE", { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 }) + " €" : "";
// Für die Sicherung: nur Zahlen in vernünftigen Grenzen, auf Cent gerundet
export const preisPruefen = v => typeof v === "number" && isFinite(v) && v >= 0 && v <= MAX_PREIS ? Math.round(v * 100) / 100 : null;
// Für die Sicherung: Plattform als kurzer Text (eigene Einträge erlaubt)
export const plattformPruefen = v => typeof v === "string" ? clean(v).slice(0, MAX_PLATTFORM) || null : null;

// Kurzer Stand unter einer Kachel: „💰 will ich verkaufen“, „📦 seit 6 Tagen bei Kleinanzeigen · 15 €“, „✅ 18.11.2026 · 12 €“
export function verkaufKurz(t) {
  if (t.verkauf === ZUM_VERKAUF) return "💰 will ich verkaufen";
  if (t.verkauf === EINGESTELLT) return [`📦 ${tageText(tageSeit(t.eingestelltAm))} bei ${plattformVon(t)}`, preisText(t.preis)].filter(Boolean).join(" · ");
  if (t.verkauf === VERKAUFT) return [`✅ ${t.verkauftAm ? datumText(t.verkauftAm) : "verkauft"}`, preisText(t.erloes)].filter(Boolean).join(" · ");
  return "";
}
// Zeichen auf dem Foto im Kleiderschrank
export const verkaufZeichen = t => t.verkauf === ZUM_VERKAUF ? "💰" : t.verkauf === EINGESTELLT ? "📦" : t.verkauf === VERKAUFT ? "✅" : null;

// Alles zurück auf „nicht verkaufen“ (die Felder bleiben im Teil, aber leer). Der Kaufpreis bleibt: Er gehört zum Teil, nicht zum Verkauf.
// Seit 0.39 nur noch für „Auswählen“ im Kleiderschrank; die Knöpfe beim Teil lassen Preis und Plattform beim Zurückgehen stehen.
export const KEIN_VERKAUF = { verkauf: null, preis: null, erloes: null, eingestelltAm: null, verkauftAm: null, plattform: null };

// Feld „Verkaufen“ in der Teil-Ansicht, unter „🏷 Für Vinted“ und seit 0.32 beim Ding im Haushalt. Speichert sofort.
// nachher(teil) nach jeder Änderung (z. B. die ganze Ansicht neu zeichnen); ohne nachher zeichnet sich nur das Feld selbst neu.
// opt: speichern(nr, felder) (Standard: Teil im Kleiderschrank), name(nr) („Nr. 012“ / „H012“), ding (Texte für den Haushalt)
export function verkaufFeld(t, nachher = null, opt = {}) {
  const speichernIn = opt.speichern || updateItem, nameVon = opt.name || (n => `Nr. ${nrText(n)}`), ding = !!opt.ding;
  // Texte, die sich zwischen Kleiderschrank und Haushalt unterscheiden
  const W = ding
    ? { ordner: "Bei 💰 und 📦 steht es im Haushalt unter „💰 Zum Verkaufen“, bei ✅ nur noch unter „✅ Verkauft“.", stand: "💰 Will ich verkaufen.",
        zurueck: "bleibt im Haushalt", wieder: "ist wieder im Haushalt" }
    : { ordner: "Bei 💰 und 📦 kommt das Teil in den Ordner „💰 Zum Verkaufen“ und nicht mehr in Outfit-Vorschläge, bei ✅ ist es nicht mehr im Kleiderschrank.",
        stand: "💰 Will ich verkaufen. Kommt nicht in Vorschläge.", zurueck: "kommt wieder in Vorschläge", wieder: "ist wieder im Kleiderschrank" };
  let teil = { ...t };
  const box = el("div", { class: "verkauf-box" });
  let beschaeftigt = false, wahl = null;
  // neu = false: nur speichern, nichts neu zeichnen (beim Preis: das Feld zeigt ihn schon, und ein Neuzeichnen direkt nach dem
  // Verlassen des Felds würde den Knopf wegnehmen, den sie gerade antippt)
  async function setzen(felder, meldung, neu = true) {
    if (neu && beschaeftigt) return; // zweimal schnell getippt
    if (neu) beschaeftigt = true;
    try {
      await speichernIn(teil.nr, felder);
      teil = { ...teil, ...felder };
      toast(meldung);
      if (neu) { if (nachher) nachher(teil); else zeichnen(); }
      return true;
    } catch (e) { fehlerToast("Speichern hat nicht geklappt", e); return false; }
    finally { if (neu) beschaeftigt = false; }
  }
  // Eingabefeld für einen Preis; speichern(n) beim Verlassen des Felds oder mit der Eingabetaste
  function preisFeld(wert, beschriftung, speichern) {
    const alsText = n => n == null ? "" : Number.isInteger(n) ? String(n) : n.toFixed(2).replace(".", ","); // 12,5 → „12,50“
    let aktuell = wert ?? null;
    const input = el("input", { type: "text", class: "feld-eingabe preis-eingabe", inputMode: "decimal", maxLength: 10, autocomplete: "off",
      enterKeyHint: "done", placeholder: "z. B. 12", value: alsText(aktuell), "aria-label": beschriftung });
    input.onkeydown = e => { if (e.key === "Enter") input.blur(); };
    input.onchange = async () => {
      const n = preisLesen(input.value);
      if (n === undefined) { toast("Bitte nur einen Betrag eintippen, z. B. 12 oder 12,50"); input.value = alsText(aktuell); return; }
      if (n === aktuell) return;
      const vorher = aktuell; aktuell = n;
      if (await speichern(n) === false) { aktuell = vorher; input.value = alsText(vorher); }
    };
    return el("label", { class: "preis-zeile" }, el("span", {}, beschriftung), el("span", { class: "preis-feld" }, input, el("span", {}, "€")));
  }
  // Plattform-Knöpfe (Vinted, Kleinanzeigen, eBay, beim Verkauften auch „Privat“, dazu „Andere …“ zum Eintippen).
  // gewaehlt(name) beim Antippen; die gewählte noch einmal antippen nimmt sie nicht weg (ohne Plattform gäbe es keinen Stand).
  const plattformWahl = (optionen, aktuell, gewaehlt) => {
    wahl?.dispose();
    const w = choice({ field: "Plattform", options: optionen, selected: aktuell ? [aktuell] : [], beispiel: "z. B. Momox",
      onChange: sel => { if (sel[0]) gewaehlt(sel[0]); else if (aktuell) w.set([aktuell]); } });
    wahl = w;
    return w.el;
  };
  const nr = () => nameVon(teil.nr);
  // „Gekauft für“ bei Kleidung in jedem Schritt (seit 0.33.2, Durchsicht 19.11.2026: vorher erst nach dem Verkauf). Im Haushalt steht
  // es schon bei den Angaben, darum dort nur beim Verkauften.
  const gekauftFeld = () => preisFeld(teil.kaufpreis, "Gekauft für (freiwillig)", n => setzen({ kaufpreis: n }, n == null ? "Kaufpreis entfernt" : `Gespeichert: ${preisText(n)}`, false));

  // Seit 0.39 (iPhone-Test 28.11.2026: Schritt für Schritt vor und zurück war verwirrend) vier feste Knöpfe für den Stand, wie die
  // großen Knöpfe auf der Startseite. Jeder Stand ist mit einem Tippen erreichbar, auch zurück; darunter stehen nur die Angaben zum
  // gewählten Stand. Zurück löscht nichts mehr (Preis, Plattform und Daten bleiben gespeichert, gezählt wird nur „✅ Verkauft“),
  // darum keine Rückfragen mehr.
  const STUFEN = [[null, ding ? "🏠" : "👗", "Behalten"], [ZUM_VERKAUF, "💰", "Will ich verkaufen"], [EINGESTELLT, "📦", "Eingestellt"], [VERKAUFT, "✅", "Verkauft"]];
  function stufeWaehlen(ziel) {
    const s = teil.verkauf || null;
    if (ziel === s) return;
    const jetzt = new Date().toISOString();
    const herausnehmen = s === EINGESTELLT ? ` Nimm es auch bei ${plattformVon(teil)} heraus.` : "";
    if (!ziel) return setzen({ verkauf: null }, s === VERKAUFT ? `${nr()} ${W.wieder}.` : `${nr()} ${W.zurueck}.${herausnehmen}`);
    if (ziel === ZUM_VERKAUF) return setzen({ verkauf: ZUM_VERKAUF },
      s === VERKAUFT ? `${nr()} ${W.wieder} (unter „${VERKAUF_NAME}“).` : `${nr()} liegt jetzt in „${VERKAUF_NAME}“.${herausnehmen}`);
    if (ziel === EINGESTELLT) {
      // Ohne bekannte Plattform erst einmal Vinted (wie bisher); darunter lässt sie sich mit einem Tippen ändern.
      // Zurück vom Verkauften („Doch nicht verkauft“) bleibt der alte Tag des Einstellens.
      const p = teil.plattform && teil.plattform !== PRIVAT ? teil.plattform : PLATTFORMEN[0];
      return setzen({ verkauf: EINGESTELLT, plattform: p, eingestelltAm: s === VERKAUFT && teil.eingestelltAm ? teil.eingestelltAm : jetzt },
        s === VERKAUFT ? `${nr()} ${W.wieder} (bei ${p} eingestellt).` : `Bei ${p} eingestellt – viel Erfolg beim Verkaufen!`);
    }
    // Verkauft: vom Eingestellten mit dessen Plattform, sonst „Privat“ (z. B. Flohmarkt); Betrag vorbelegt mit dem Preis
    const p = s === EINGESTELLT ? plattformVon(teil) : PRIVAT;
    return setzen({ verkauf: VERKAUFT, verkauftAm: jetzt, plattform: p, erloes: teil.erloes ?? teil.preis ?? null },
      `${nr()} ist verkauft 🎉 Du findest es unter „${VERKAUFT_NAME}“.`);
  }
  const INFO = [W.ordner,
    "Tipp an, wie weit du bist: 💰 wenn du es verkaufen willst, 📦 wenn es auf einer Plattform steht, ✅ wenn es weg ist. Du kannst jederzeit zurück, Preis und Plattform bleiben gespeichert.",
    "„Privat“ heißt: ohne Plattform verkauft, z. B. auf dem Flohmarkt oder an Bekannte.",
    "„Gekauft für“ zeigt dir in der Verkaufs-Übersicht, wie viel du zurückbekommen hast."];

  function zeichnen() {
    const s = teil.verkauf || null, bei = plattformVon(teil);
    wahl?.dispose(); wahl = null;
    const stufen = el("div", { class: "stufen", role: "group", "aria-label": "Wie weit ist der Verkauf?" }, ...STUFEN.map(([wert, sym, text]) => {
      const b = el("button", { type: "button", class: "stufe", "aria-pressed": String(s === wert) }, el("span", { class: "sym", "aria-hidden": "true" }, sym), el("span", {}, text));
      b.onclick = () => stufeWaehlen(wert);
      return b;
    }));
    let stand = null, angaben;
    if (s === ZUM_VERKAUF) { stand = W.stand; angaben = [ding ? null : gekauftFeld()]; }
    else if (s === EINGESTELLT) {
      const tage = tageSeit(teil.eingestelltAm), am = teil.eingestelltAm && tage > 0 ? ` (eingestellt am ${datumText(teil.eingestelltAm)})` : "";
      stand = tage === 0 ? `📦 Heute bei ${bei} eingestellt.` : `📦 ${tage === 1 ? "Seit gestern" : `Seit ${tage} Tagen`} bei ${bei}${am}.`;
      angaben = [
        langeOnline(teil) ? el("p", { class: "hint" }, `⏰ Schon über ${LANGE_TAGE} Tage online. Vielleicht den Preis bei ${bei} etwas senken?`) : null,
        el("div", { class: "note" }, "Wo eingestellt?"),
        plattformWahl(PLATTFORMEN, bei, p => { if (p !== bei) setzen({ plattform: p }, `Gespeichert: bei ${p}`); }),
        preisFeld(teil.preis, "Preis (freiwillig)", n => setzen({ preis: n }, n == null ? "Preis entfernt" : `Preis: ${preisText(n)}`, false)),
        ding ? null : gekauftFeld()];
    } else if (s === VERKAUFT) {
      // Verkauft: wo, Betrag und (seit 0.32) wofür gekauft, alles für die Verkaufs-Übersicht
      stand = `✅ Verkauft${teil.verkauftAm ? " am " + datumText(teil.verkauftAm) : ""}${bei === PRIVAT ? " (privat)" : ` über ${bei}`}.`;
      angaben = [
        el("div", { class: "note" }, "Wo verkauft?"),
        plattformWahl([...PLATTFORMEN, PRIVAT], bei, p => { if (p !== bei) setzen({ plattform: p }, p === PRIVAT ? "Gespeichert: privat verkauft" : `Gespeichert: über ${p}`); }),
        preisFeld(teil.erloes, "Verkauft für (freiwillig)", n => setzen({ erloes: n }, n == null ? "Betrag entfernt" : `Gespeichert: ${preisText(n)}`, false)),
        gekauftFeld()];
    } else angaben = [ding ? null : gekauftFeld()];
    fill(box, field("Verkaufen", null, el("div", {}, stufen, stand ? el("p", { class: "verkauf-stand" }, stand) : null, ...angaben), INFO));
  }
  zeichnen();
  return box;
}
