// Zur Reise gehört mehr als der Koffer (seit 0.41, Wunsch aus dem iPhone-Test):
// - „✅ Zu erledigen“: To-dos vor der Reise und unterwegs, zum Abhaken (todos = [{ text, erledigt, wann: "vorher" | "unterwegs" }]).
// - „🗺 Reiseplan“: pro Tag Orte und Programmpunkte (plan = [{ titel, punkte: [text] }], ziel = Reiseziel als Text). Den Plan tippt sie
//   selbst ein oder fügt eine Antwort aus ChatGPT/Gemini ein; die App ordnet die Zeilen den Tagen zu („Tag 1: …“). Eine Karte in der App
//   gibt es nicht (dafür bräuchte es einen fremden Kartendienst, der beim Öffnen alle Orte mitbekäme). Stattdessen öffnet 📍 die
//   Karten-App des iPhones mit genau diesem Ort, erst wenn sie es antippt.
// Alles gehört zur Reise (meta „reisen“, in der Sicherung, beim Laden geprüft: reisenPruefen in koffer.js).
// Texte nur per textContent/value, nie per innerHTML (alles ist eingetippt oder eingefügt).
import { el, fill, toast, field, clean, mitInfo } from "./ui.js?v=22";
import { kopieren, vonHand } from "./chatgpt.js?v=27";

export const MAX_TODOS = 40, MAX_TODO_TEXT = 80, MAX_PLAN_TAGE = 30, MAX_PUNKTE = 20, MAX_PUNKT_TEXT = 120, MAX_TITEL = 60, MAX_ZIEL = 60, MAX_EINFUEGEN = 20000;
const WANN = [["vorher", "Vor der Reise", "z. B. Reisepass prüfen"], ["unterwegs", "Unterwegs", "z. B. Postkarten schreiben"]];

/* ---------- Prüfen (beim Laden aus dem Speicher und aus einer Sicherung) ---------- */
const text = (v, max) => typeof v === "string" ? clean(v).slice(0, max).trim() || null : null;
export function todosPruefen(v) {
  return (Array.isArray(v) ? v : []).map(x => ({ text: text(x?.text, MAX_TODO_TEXT), erledigt: x?.erledigt === true, wann: x?.wann === "unterwegs" ? "unterwegs" : "vorher" }))
    .filter(x => x.text).slice(0, MAX_TODOS);
}
export function planPruefen(v) {
  return (Array.isArray(v) ? v : []).slice(0, MAX_PLAN_TAGE)
    .map(t => ({ titel: text(t?.titel, MAX_TITEL), punkte: (Array.isArray(t?.punkte) ? t.punkte : []).map(p => text(p, MAX_PUNKT_TEXT)).filter(Boolean).slice(0, MAX_PUNKTE) }))
    .filter(t => t.titel);
}
export const zielPruefen = v => text(v, MAX_ZIEL);

/* ---------- Plan aus einer Chat-Antwort lesen ----------
   Ein neuer Tag beginnt bei Zeilen wie „Tag 1“, „**Tag 2: Altstadt**“, „### Day 3“, „Montag:“. Alle anderen Zeilen sind Programmpunkte
   (ohne Aufzählungszeichen und Markdown). Einleitung vor dem ersten Tag fällt weg, wenn es Tage gibt; ohne Tage wird alles ein Tag „Plan“. */
const TAG_KOPF = /^(tag|day)\s*\d{1,2}\b|^(montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonntag)\b/i;
const ohneZeichen = z => z.replace(/[*_#>`|]/g, " ").replace(/^[\s\-–•·●▪︎◦]+/u, "").replace(/^\d{1,2}[.)]\s+/, "").replace(/\s+/g, " ").trim();
export function planLesen(eingabe) {
  const tage = [], vorher = [];
  let aktuell = null;
  for (const roh of String(eingabe || "").slice(0, MAX_EINFUEGEN).split(/\r?\n/)) {
    const z = ohneZeichen(roh).replace(/^[^\p{L}\p{N}]+/u, ""); // auch Emojis vorn („📍 Kolosseum“, „🗓 Tag 1“)
    if (!z) continue;
    // Rückfragen und kurze Schlusssätze des Chats („Möchtest du noch …?“, „Viel Spaß!“) sind keine Programmpunkte
    if (/\?$/.test(z) || (/!$/.test(z) && z.split(" ").length <= 4)) continue;
    if (TAG_KOPF.test(z)) {
      if (tage.length >= MAX_PLAN_TAGE) break;
      aktuell = { titel: z.replace(/[:\s]+$/, "").slice(0, MAX_TITEL), punkte: [] };
      tage.push(aktuell);
    } else if (aktuell) { if (aktuell.punkte.length < MAX_PUNKTE) aktuell.punkte.push(z.slice(0, MAX_PUNKT_TEXT)); }
    else if (vorher.length < MAX_PUNKTE) vorher.push(z.slice(0, MAX_PUNKT_TEXT));
  }
  return tage.length ? tage : vorher.length ? [{ titel: "Plan", punkte: vorher }] : [];
}
// Was aus einem Programmpunkt in die Kartensuche kommt: ohne Uhrzeit vorn und ohne Erklärung hinten
// („10:00 Kolosseum – Tickets vorher buchen“ → „Kolosseum“)
export function ortAus(punkt) {
  let o = String(punkt).replace(/^(ca\.?\s*|ab\s+|gegen\s+)?\d{1,2}([:.]\d{2})?\s*(uhr|h)?\s*([-–]\s*\d{1,2}([:.]\d{2})?\s*(uhr|h)?)?\s*[:\-–]?\s*/i, "")
    .replace(/^(morgens|vormittags|mittags|nachmittags|abends|nachts|früh|danach|anschließend|später)\s*[:\-–]?\s*/i, ""); // „Abends: Trastevere“
  o = o.split(/\s[–—-]\s|[(:]/)[0].trim();
  return o || String(punkt).trim();
}

/* ---------- „✅ Zu erledigen“ ---------- */
// r = die Reise, speichern(r, merken), neuZeichnen()
export function todoTeil(r, { speichern, neuZeichnen }) {
  const gruppe = ([wann, titel, beispiel]) => {
    const hier = r.todos.filter(x => x.wann === wann);
    const zeilen = hier.map(x => {
      const box = el("input", { type: "checkbox", checked: x.erledigt, "aria-label": x.text });
      // Abhaken zählt nicht als Änderung für die Sicherungs-Erinnerung (wie beim Koffer)
      box.onchange = () => { x.erledigt = box.checked; speichern(r, false); neuZeichnen(); };
      const weg = el("button", { type: "button", class: "link", "aria-label": `„${x.text}“ entfernen` }, "✕");
      weg.onclick = () => { r.todos = r.todos.filter(y => y !== x); speichern(r); neuZeichnen(); };
      return el("div", { class: "extra-zeile" + (x.erledigt ? " erledigt" : "") }, el("label", {}, box, el("span", {}, x.text)), weg);
    });
    const eingabe = el("input", { type: "text", class: "feld-eingabe", maxLength: MAX_TODO_TEXT, placeholder: beispiel, autocomplete: "off", enterKeyHint: "done", "aria-label": `${titel}: neuer Eintrag` });
    const knopf = el("button", { type: "button", class: "btn" }, "Hinzufügen");
    knopf.onclick = () => {
      const t = clean(eingabe.value).slice(0, MAX_TODO_TEXT);
      if (!t) return toast("Bitte etwas eintippen.");
      if (r.todos.length >= MAX_TODOS) return toast(`Höchstens ${MAX_TODOS} Einträge.`);
      r.todos = [...r.todos, { text: t, erledigt: false, wann }]; speichern(r); neuZeichnen();
    };
    eingabe.onkeydown = ev => { if (ev.key === "Enter") knopf.click(); };
    const fertig = hier.filter(x => x.erledigt).length;
    return el("div", { class: "todo-gruppe" },
      el("div", { class: "koffer-gruppe-kopf" }, titel, hier.length ? el("span", { class: "klappe-zahl" }, `${fertig} von ${hier.length}`) : null),
      hier.length ? el("div", { class: "extra-liste" }, ...zeilen) : null,
      el("div", { class: "extra-neu" }, eingabe, knopf));
  };
  return el("div", { class: "panel", "data-anker": "todo", "data-anker-ruhig": "" },
    mitInfo(el("strong", {}, "✅ Zu erledigen"), "Was du vor der Reise oder unterwegs nicht vergessen willst. Abhaken, wenn es erledigt ist."),
    ...WANN.map(gruppe));
}

/* ---------- „🗺 Reiseplan“ ---------- */
// r = die Reise (Name und Tage kommen mit in die Frage an den Chat), speichern(r, merken), neuZeichnen()
export function planTeil(r, { speichern, neuZeichnen }) {
  const kopierBox = el("div", {}), einfuegenBox = el("div", {});
  // Reiseziel: kommt in die Frage an den Chat und hinter jeden Ort bei 📍 (damit „Kolosseum“ in Rom gesucht wird)
  const ziel = el("input", { type: "text", class: "feld-eingabe", maxLength: MAX_ZIEL, value: r.ziel || "", placeholder: "z. B. Rom", autocomplete: "off", enterKeyHint: "done", "aria-label": "Reiseziel" });
  ziel.onkeydown = ev => { if (ev.key === "Enter") ziel.blur(); };
  ziel.onchange = () => { r.ziel = zielPruefen(ziel.value); speichern(r); neuZeichnen(); };
  const karte = punkt => el("a", { class: "karte-link", href: "https://maps.apple.com/?q=" + encodeURIComponent(ortAus(punkt) + (r.ziel ? ", " + r.ziel : "")),
    target: "_blank", rel: "noopener noreferrer", title: "In Karten öffnen", "aria-label": `${ortAus(punkt)} in Karten öffnen` }, "📍");

  const tag = (t, i) => {
    const zeilen = t.punkte.map((p, j) => {
      const weg = el("button", { type: "button", class: "link", "aria-label": `„${p}“ entfernen` }, "✕");
      weg.onclick = () => { t.punkte = t.punkte.filter((_, k) => k !== j); speichern(r); neuZeichnen(); };
      return el("div", { class: "extra-zeile plan-punkt" }, karte(p), el("span", {}, p), weg);
    });
    const eingabe = el("input", { type: "text", class: "feld-eingabe", maxLength: MAX_PUNKT_TEXT, placeholder: "z. B. 10:00 Kolosseum", autocomplete: "off", enterKeyHint: "done", "aria-label": `${t.titel}: Ort oder Programmpunkt` });
    const knopf = el("button", { type: "button", class: "btn" }, "Hinzufügen");
    knopf.onclick = () => {
      const p = clean(eingabe.value).slice(0, MAX_PUNKT_TEXT);
      if (!p) return toast("Bitte einen Ort oder Programmpunkt eintippen.");
      if (t.punkte.length >= MAX_PUNKTE) return toast(`Höchstens ${MAX_PUNKTE} Einträge pro Tag.`);
      t.punkte = [...t.punkte, p]; speichern(r); neuZeichnen();
    };
    eingabe.onkeydown = ev => { if (ev.key === "Enter") knopf.click(); };
    const tagWeg = el("button", { type: "button", class: "link plan-tag-weg" }, "Tag löschen");
    tagWeg.onclick = () => {
      if (t.punkte.length && !confirm(`„${t.titel}“ mit ${t.punkte.length} ${t.punkte.length === 1 ? "Eintrag" : "Einträgen"} löschen?`)) return;
      r.plan = r.plan.filter((_, k) => k !== i); speichern(r); neuZeichnen();
    };
    return el("div", { class: "plan-tag" }, el("div", { class: "koffer-gruppe-kopf" }, t.titel, tagWeg),
      t.punkte.length ? el("div", { class: "extra-liste" }, ...zeilen) : null, el("div", { class: "extra-neu" }, eingabe, knopf));
  };
  const neuerTag = el("button", { type: "button", class: "btn" }, "＋ Tag");
  neuerTag.onclick = () => {
    if (r.plan.length >= MAX_PLAN_TAGE) return toast(`Höchstens ${MAX_PLAN_TAGE} Tage.`);
    r.plan = [...r.plan, { titel: `Tag ${r.plan.length + 1}`, punkte: [] }]; speichern(r); neuZeichnen();
  };

  // Frage an den Chat und Antwort einfügen
  const frage = el("button", { type: "button", class: "btn" }, "📋 Frage für den Chat kopieren");
  frage.onclick = async () => {
    const t = `Mach mir bitte einen Tagesplan für meine Reise${r.name ? ` „${r.name}“` : ""}${r.ziel ? ` nach ${r.ziel}` : ""}${r.eingaben.tage ? ` (${r.eingaben.tage} ${r.eingaben.tage === 1 ? "Tag" : "Tage"})` : ""}.\n` +
      "Schreib jeden Tag als eigene Zeile, die mit „Tag 1:“, „Tag 2:“ usw. anfängt. Darunter pro Zeile genau einen Ort oder Programmpunkt, gern mit Uhrzeit vorn, z. B. „10:00 Kolosseum“. " +
      "Keine Tabellen und keine Links. Eine kurze Erklärung zu einem Ort kannst du nach einem Gedankenstrich dazuschreiben.";
    if (await kopieren(t)) { fill(kopierBox); toast("Kopiert – im Chat einfügen, dann die Antwort hier unten einfügen"); } else vonHand(kopierBox, t);
  };
  const antwort = el("textarea", { class: "notiz", rows: 3, maxLength: MAX_EINFUEGEN, placeholder: "Antwort aus dem Chat oder eigenen Plan hier einfügen", "aria-label": "Plan einfügen" });
  const uebernehmen = el("button", { type: "button", class: "btn primary" }, "🗺 Als Reiseplan übernehmen");
  uebernehmen.onclick = () => {
    const tage = planLesen(antwort.value);
    if (!tage.length) return toast("Da steht noch nichts drin.");
    if (r.plan.some(t => t.punkte.length) && !confirm("Deinen bisherigen Reiseplan ersetzen?")) return;
    r.plan = tage; speichern(r);
    toast(`${tage.length} ${tage.length === 1 ? "Tag" : "Tage"} übernommen`); neuZeichnen();
  };
  fill(einfuegenBox, field("Plan einfügen", "Die App erkennt Zeilen wie „Tag 1:“ und ordnet alles darunter diesem Tag zu.", antwort), el("div", { class: "actions" }, uebernehmen));

  const d = el("details", { class: "klappe", "data-anker": "plan", "data-anker-ruhig": "" },
    el("summary", {}, el("span", {}, "🗺 Reiseplan"), r.plan.length ? el("span", { class: "klappe-zahl" }, `${r.plan.length} ${r.plan.length === 1 ? "Tag" : "Tage"}`) : null),
    el("div", { class: "panel" },
      mitInfo(el("p", { class: "hint" }, "Wohin du an welchem Tag willst. 📍 öffnet den Ort in der Karten-App."),
        "Tippst du 📍 an, öffnet sich die Karten-App deines iPhones mit diesem Ort. Erst dann geht der Name des Orts (und das Reiseziel) an Apple Karten.",
        "Fragst du den Chat nach einem Plan, geht deine Frage an OpenAI bzw. Google, so wie bei den Outfits."),
      field("Reiseziel", "freiwillig, z. B. eine Stadt", ziel),
      ...r.plan.map(tag),
      el("div", { class: "actions wrap" }, neuerTag)),
    el("div", { class: "panel" }, el("strong", {}, "Plan vom Chat"),
      el("div", { class: "actions" }, frage), kopierBox, einfuegenBox));
  d.open = planOffen; d.ontoggle = () => { planOffen = d.open; };
  return d;
}
let planOffen = false;
