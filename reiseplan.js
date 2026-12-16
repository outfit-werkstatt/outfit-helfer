// Zur Reise gehört mehr als der Koffer (seit 0.41, Wunsch aus dem iPhone-Test):
// - „✅ Zu erledigen“: To-dos vor der Reise und unterwegs, zum Abhaken (todos = [{ text, erledigt, wann: "vorher" | "unterwegs" }]).
// - „📍 Orte & Ideen“ (seit 0.43, iPhone-Test: statt eines Tagesplans eine Merkliste für die Recherche): Restaurants, Sehenswürdigkeiten,
//   Stadtteile, Läden … mit Notiz und Link (Apple Karten, Google Maps oder eine Webseite), zum Abhaken „war ich“.
//   orte = [{ name, art, notiz, link, erledigt }], ziel = Reiseziel als Text (steht bei „Deine Reise“, hilft beim Suchen in Karten).
//   Eine Karte in der App gibt es nicht (dafür bräuchte es einen fremden Dienst, der beim Öffnen alle Orte mitbekäme). „Öffnen“ und
//   „📍 In Karten suchen“ öffnen den Link bzw. die Karten-App erst, wenn sie es antippt.
//   Links nur mit https:// oder http:// (linkPruefen): Getarnte Links wie „javascript:“ werden abgelehnt.
// Alles gehört zur Reise (meta „reisen“, in der Sicherung, beim Laden geprüft: reisenPruefen in koffer.js).
// Texte nur per textContent/value, nie per innerHTML (alles ist eingetippt oder eingefügt).
import { el, fill, toast, field, clean, choice, mitInfo } from "./ui.js?v=22";
import { kopieren, vonHand } from "./chatgpt.js?v=28";

export const MAX_TODOS = 40, MAX_TODO_TEXT = 80, MAX_ORTE = 80, MAX_NAME = 80, MAX_NOTIZ = 160, MAX_LINK = 600, MAX_ZIEL = 60, MAX_EINFUEGEN = 20000;
const WANN = [["vorher", "Vor der Reise", "z. B. Reisepass prüfen"], ["unterwegs", "Unterwegs", "z. B. Postkarten schreiben"]];
// Arten der Orte, in dieser Reihenfolge in der Liste. Eigene Arten tippt sie unter „Andere …“ ein (eigener Knopf „Ort-Art“).
export const ORT_ARTEN = ["🍝 Restaurant", "☕ Café / Bar", "🏛 Sehenswürdigkeit", "🏘 Stadtteil", "🎯 Aktivität", "🛍 Laden"];
const SONST = "Sonstiges";

/* ---------- Klappen der Reise-Ansicht ---------- */
// Seit 0.46 (iPhone-Test 09.12.2026: „alle Punkte bei der gespeicherten Reise auf- und zuklappen, dann spart man sich Scrollen“):
// Packliste, Outfit pro Tag, Außerdem einpacken, To-dos, Orte und Tipps sind Klappen mit Zahl in der Überschrift. Offen oder zu merkt
// sich das Gerät für alle Reisen (localStorage „reiseKlappen“, nur Anzeige, nicht in der Sicherung). schluessel = auch data-anker.
const KLAPPEN = "reiseKlappen";
const klappZustand = (() => {
  try { const v = JSON.parse(localStorage.getItem(KLAPPEN)); return v && typeof v === "object" && !Array.isArray(v) ? v : {}; } catch { return {}; }
})();
export function klappe(schluessel, standardOffen, kopf, zahl, ...inhalt) {
  const d = el("details", { class: "klappe", "data-anker": schluessel, "data-anker-ruhig": "" },
    el("summary", {}, el("span", {}, kopf), zahl ? el("span", { class: "klappe-zahl" }, zahl) : null), ...inhalt);
  d.open = typeof klappZustand[schluessel] === "boolean" ? klappZustand[schluessel] : standardOffen;
  d.ontoggle = () => { klappZustand[schluessel] = d.open; try { localStorage.setItem(KLAPPEN, JSON.stringify(klappZustand)); } catch { /* nur nicht gemerkt */ } };
  return d;
}

/* ---------- Prüfen (beim Laden aus dem Speicher und aus einer Sicherung) ---------- */
const text = (v, max) => typeof v === "string" ? clean(v).slice(0, max).trim() || null : null;
export function todosPruefen(v) {
  return (Array.isArray(v) ? v : []).map(x => ({ text: text(x?.text, MAX_TODO_TEXT), erledigt: x?.erledigt === true, wann: x?.wann === "unterwegs" ? "unterwegs" : "vorher" }))
    .filter(x => x.text).slice(0, MAX_TODOS);
}
// Nur echte Webadressen (https/http), sonst null
export function linkPruefen(v) {
  if (typeof v !== "string") return null;
  const s = v.trim();
  if (!s || s.length > MAX_LINK) return null;
  try { const u = new URL(s); return u.protocol === "https:" || u.protocol === "http:" ? u.href : null; } catch { return null; }
}
export function ortePruefen(v) {
  return (Array.isArray(v) ? v : []).map(o => ({ name: text(o?.name, MAX_NAME), art: text(o?.art, 30), notiz: text(o?.notiz, MAX_NOTIZ), link: linkPruefen(o?.link), erledigt: o?.erledigt === true }))
    .filter(o => o.name).slice(0, MAX_ORTE);
}
export const zielPruefen = v => text(v, MAX_ZIEL);
// Der Tagesplan aus 0.41 (plan = [{ titel, punkte }]) wird zu Orten (Art „Sonstiges“, der Tag als Notiz), damit nichts verloren geht
export function orteAusPlan(plan) {
  if (!Array.isArray(plan)) return [];
  return plan.flatMap(t => (Array.isArray(t?.punkte) ? t.punkte : []).map(p => ({ name: p, art: SONST, notiz: typeof t?.titel === "string" ? t.titel : null })));
}

/* ---------- Text aus Apple Karten, Google Maps oder dem Chat lesen ---------- */
const LINK = /https?:\/\/[^\s<>"'„“]+/i;
// „M&M's World\nLeicester Square 1, London\nhttps://maps.apple.com/…“ → { name, notiz, link }
export function ortAusText(s) {
  const roh = String(s || "").slice(0, 2000), m = roh.match(LINK);
  const zeilen = roh.replace(LINK, " ").split(/\r?\n/).map(z => clean(z).trim()).filter(Boolean);
  return { name: zeilen[0]?.slice(0, MAX_NAME) || null, notiz: zeilen[1]?.slice(0, MAX_NOTIZ) || null, link: m ? linkPruefen(m[0].replace(/[).,;]+$/, "")) : null };
}
// Überschriften aus dem Chat („Restaurants:“, „### Cafés & Bars“, „**Läden**“) → Art
const ART_WOERTER = [[/restaurant|essen|food|lokal/i, 0], [/caf[eé]|bar|kneipe|drinks?/i, 1], [/sehensw|museum|kultur|attraktion/i, 2], [/stadtteil|viertel|gegend|bezirk/i, 3], [/aktivit|erleben|unternehm|ausflug/i, 4], [/laden|läden|shop|einkauf|shopping/i, 5]];
const artVonKopf = z => { for (const [re, i] of ART_WOERTER) if (re.test(z)) return ORT_ARTEN[i]; return null; };
const ohneZeichen = z => z.replace(/[*_#>`|]/g, " ").replace(/^[\s\-–•·●▪︎◦]+/u, "").replace(/^\d{1,2}[.)]\s+/, "").replace(/\s+/g, " ").trim().replace(/^[^\p{L}\p{N}]+/u, "");
export function ideenLesen(eingabe) {
  const orte = [];
  let art = SONST;
  for (const roh of String(eingabe || "").slice(0, MAX_EINFUEGEN).split(/\r?\n/)) {
    const z = ohneZeichen(roh);
    if (!z) continue;
    // Überschrift: Markdown-Kopf, fett oder kurz mit Doppelpunkt am Ende, und ein bekanntes Wort darin
    const istKopf = /^\s*(#{1,6}\s|\*\*)/.test(roh) || (/:\s*\**\s*$/.test(roh) && z.split(" ").length <= 5);
    if (istKopf) { const a = artVonKopf(z); if (a) { art = a; continue; } if (/:$/.test(z)) continue; }
    if (/\?$/.test(z) || (/!$/.test(z) && z.split(" ").length <= 4)) continue; // Rückfragen, „Viel Spaß!“
    const [name, ...rest] = z.split(/\s[–—-]\s|:\s/);
    if (!name || name.length > MAX_NAME) continue; // lange Sätze sind keine Orte
    if (orte.length >= MAX_ORTE) break;
    orte.push({ name: name.trim(), art, notiz: rest.join(" – ").trim().slice(0, MAX_NOTIZ) || null, link: null, erledigt: false });
  }
  return orte;
}
const domain = link => { try { return new URL(link).hostname.replace(/^www\./, ""); } catch { return ""; } };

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
  const fertig = r.todos.filter(x => x.erledigt).length;
  return klappe("todo", false, "✅ Zu erledigen", r.todos.length ? `${fertig} von ${r.todos.length}` : null,
    el("div", { class: "panel" },
      mitInfo(el("p", { class: "hint" }, "Was du vor der Reise oder unterwegs nicht vergessen willst."), "Abhaken, wenn es erledigt ist. Die Zahl oben zählt beides zusammen: erledigt von allen."),
      ...WANN.map(gruppe)));
}

/* ---------- „📍 Orte & Ideen“ ---------- */
let neuArt = ORT_ARTEN[0];
// r = die Reise (Name, Ziel und Tage kommen mit in die Frage an den Chat), speichern(r, merken), neuZeichnen(); entsorgen(f) beim Neuzeichnen
export function orteTeil(r, { speichern, neuZeichnen, entsorgen }) {
  const kopierBox = el("div", {});
  const suchLink = o => "https://maps.apple.com/?q=" + encodeURIComponent(o.name + (r.ziel ? ", " + r.ziel : ""));

  // --- Formular für einen Ort: Name, Art, Notiz, Link. Text aus Apple Karten („Teilen“ → „Kopieren“) darf in Name oder Link eingefügt
  // werden: Die App nimmt den Link heraus und die erste Zeile als Namen. o = vorhandener Ort (ändern, seit 0.49) oder null (neu).
  // fertig(werte) bekommt { name, art, notiz, link } (geprüft); ok = Text des Hauptknopfs, unten = weitere Knöpfe daneben
  const formular = (o, ok, fertig, ...unten) => {
    const name = el("input", { type: "text", class: "feld-eingabe", maxLength: MAX_NAME, value: o?.name || "", placeholder: "z. B. M&M's World", autocomplete: "off", enterKeyHint: "next", "aria-label": "Name des Orts" });
    const notiz = el("input", { type: "text", class: "feld-eingabe", maxLength: MAX_NOTIZ, value: o?.notiz || "", placeholder: "z. B. vorher reservieren", autocomplete: "off", enterKeyHint: "done", "aria-label": "Notiz" });
    const link = el("input", { type: "url", class: "feld-eingabe", maxLength: MAX_LINK, value: o?.link || "", placeholder: "Link aus Karten, Maps oder Safari", autocomplete: "off", enterKeyHint: "done", "aria-label": "Link" });
    const art = choice({ field: "Ort-Art", options: ORT_ARTEN, selected: [o ? o.art || SONST : neuArt], beispiel: "z. B. Strand", onChange: sel => { if (!o) neuArt = sel[0] || neuArt; } });
    entsorgen?.(() => art.dispose());
    const einfuegen = ev => {
      const s = ev.clipboardData?.getData("text") || "";
      if (!LINK.test(s) && !s.includes("\n")) return; // ein einfacher Name: normal einfügen
      ev.preventDefault();
      const x = ortAusText(s);
      if (x.link) link.value = x.link;
      if (x.name && !name.value.trim()) name.value = x.name;
      if (x.notiz && !notiz.value.trim()) notiz.value = x.notiz;
      if (s && LINK.test(s) && !x.link) toast("Dieser Link geht nicht – nur Adressen mit https:// oder http://.");
    };
    name.onpaste = einfuegen; link.onpaste = einfuegen;
    const knopf = el("button", { type: "button", class: "btn primary" }, ok);
    knopf.onclick = () => {
      const n = clean(name.value).slice(0, MAX_NAME);
      if (!n) return toast("Bitte einen Namen eintippen.");
      const l = link.value.trim() ? linkPruefen(link.value) : null;
      if (link.value.trim() && !l) return toast("Dieser Link geht nicht – nur Adressen mit https:// oder http://.");
      fertig({ name: n, art: art.get()[0] || SONST, notiz: clean(notiz.value).slice(0, MAX_NOTIZ) || null, link: l });
    };
    name.onkeydown = ev => { if (ev.key === "Enter") notiz.focus(); };
    notiz.onkeydown = link.onkeydown = ev => { if (ev.key === "Enter") knopf.click(); };
    return { name, teile: [field("Name", "oder Text aus Apple Karten einfügen", name), field("Art", null, art.el), field("Notiz", "freiwillig", notiz),
      field("Link", "freiwillig: Apple Karten, Google Maps oder eine Webseite", link), el("div", { class: "actions wrap" }, ...unten, knopf)] };
  };
  const neuForm = formular(null, "＋ Merken", w => {
    if (r.orte.length >= MAX_ORTE) return toast(`Höchstens ${MAX_ORTE} Orte.`);
    r.orte = [...r.orte, { ...w, erledigt: false }];
    speichern(r); toast(`„${w.name}“ gemerkt`); neuZeichnen();
  });
  const neu = el("div", { class: "reise-abschnitt ort-neu" }, el("strong", {}, "Neuer Ort oder neue Idee"), ...neuForm.teile);

  // --- Die Liste, nach Art sortiert
  // Seit 0.49 (iPhone-Test 12.12.2026: „Wenn man Locations einfügt, kann man sie nicht mehr ändern, sondern muss sie löschen und neu
  // anlegen. Ich habe ohne Link gespeichert und konnte ihn nicht nachträglich einfügen“): „✏️“ macht aus der Zeile das Formular,
  // gleich an ihrer Stelle (ohne Neuzeichnen, damit das iPhone die Tastatur öffnet). Entfernen steht jetzt dort (vorher „✕“ in der Zeile).
  const zeile = o => {
    const box = el("input", { type: "checkbox", checked: o.erledigt, "aria-label": `${o.name}: war ich` });
    box.onchange = () => { o.erledigt = box.checked; speichern(r, false); neuZeichnen(); };
    const aendern = el("button", { type: "button", class: "link ort-aendern", title: "Ändern", "aria-label": `„${o.name}“ ändern` }, "✏️");
    const oeffnen = o.link
      ? el("a", { class: "btn klein ort-oeffnen", href: o.link, target: "_blank", rel: "noopener noreferrer" }, "Öffnen")
      : el("a", { class: "btn klein ort-oeffnen", href: suchLink(o), target: "_blank", rel: "noopener noreferrer", title: "In Karten suchen", "aria-label": `${o.name} in Karten suchen` }, "📍 Suchen");
    const z = el("div", { class: "ort-zeile" + (o.erledigt ? " erledigt" : "") },
      el("label", {}, box, el("span", { class: "ort-text" }, el("span", { class: "ort-name" }, o.name),
        o.notiz ? el("span", { class: "ort-notiz" }, o.notiz) : null, o.link ? el("span", { class: "ort-link" }, "🔗 " + domain(o.link)) : null)),
      oeffnen, aendern);
    aendern.onclick = () => {
      const zurueck = el("button", { type: "button", class: "btn" }, "Abbrechen"), weg = el("button", { type: "button", class: "btn" }, "🗑 Entfernen");
      const f = formular(o, "✓ Speichern", w => {
        // Ein anderer Name, den es schon gibt, kommt nicht doppelt
        if (w.name.toLowerCase() !== o.name.toLowerCase() && r.orte.some(x => x !== o && x.name.toLowerCase() === w.name.toLowerCase())) return toast(`„${w.name}“ steht schon auf der Liste.`);
        r.orte = r.orte.map(x => x === o ? { ...w, erledigt: o.erledigt } : x);
        speichern(r); toast("Gespeichert"); neuZeichnen();
      }, weg, zurueck);
      const form = el("div", { class: "ort-aendern-form" }, el("strong", {}, "Ort ändern"), ...f.teile);
      zurueck.onclick = () => form.replaceWith(z);
      weg.onclick = () => {
        if (!confirm(`„${o.name}“ entfernen?`)) return;
        r.orte = r.orte.filter(x => x !== o); speichern(r); toast(`„${o.name}“ entfernt`); neuZeichnen();
      };
      z.replaceWith(form); f.name.focus();
    };
    return z;
  };
  const arten = [...new Set([...ORT_ARTEN, ...r.orte.map(o => o.art || SONST)])];
  const gruppen = arten.map(a => { const hier = r.orte.filter(o => (o.art || SONST) === a); return hier.length ? el("div", { class: "todo-gruppe" },
    el("div", { class: "koffer-gruppe-kopf" }, a, el("span", { class: "klappe-zahl" }, `${hier.filter(o => o.erledigt).length} von ${hier.length}`)), el("div", {}, ...hier.map(zeile))) : null; });

  // --- Tipps vom Chat: Frage kopieren, Antwort einfügen → nach Art sortiert dazu
  const frage = el("button", { type: "button", class: "btn" }, "📋 Frage für den Chat kopieren");
  frage.onclick = async () => {
    const t = `Ich plane meine Reise${r.name ? ` „${r.name}“` : ""}${r.ziel ? ` nach ${r.ziel}` : ""}${r.eingaben.tage ? ` (${r.eingaben.tage} ${r.eingaben.tage === 1 ? "Tag" : "Tage"})` : ""}. Gib mir bitte Tipps, ` +
      "sortiert unter den Überschriften „Restaurants:“, „Cafés & Bars:“, „Sehenswürdigkeiten:“, „Stadtteile:“, „Aktivitäten:“ und „Läden:“.\n" +
      "Pro Zeile genau ein Ort: zuerst der Name, dann nach einem Gedankenstrich ein kurzer Satz, warum er sich lohnt. Keine Tabellen und keine Links.";
    if (await kopieren(t)) { fill(kopierBox); toast("Kopiert – im Chat einfügen, dann die Antwort hier unten einfügen"); } else vonHand(kopierBox, t);
  };
  const antwort = el("textarea", { class: "notiz", rows: 3, maxLength: MAX_EINFUEGEN, placeholder: "Antwort aus dem Chat hier einfügen", "aria-label": "Tipps vom Chat einfügen" });
  const uebernehmen = el("button", { type: "button", class: "btn" }, "📍 Als Orte übernehmen");
  uebernehmen.onclick = () => {
    const da = new Set(r.orte.map(o => o.name.toLowerCase()));
    const neue = ideenLesen(antwort.value).filter(o => !da.has(o.name.toLowerCase()));
    if (!neue.length) return toast(antwort.value.trim() ? "Darin habe ich keine neuen Orte gefunden." : "Da steht noch nichts drin.");
    const platz = MAX_ORTE - r.orte.length;
    r.orte = [...r.orte, ...neue.slice(0, platz)]; speichern(r);
    toast(`${Math.min(neue.length, platz)} ${Math.min(neue.length, platz) === 1 ? "Ort" : "Orte"} dazu`); neuZeichnen();
  };

  // Seit 0.46 alles in einem Kasten (iPhone-Test 09.12.2026: Liste, „Neuer Ort“ und „Tipps vom Chat“ standen als drei getrennte Kästen da)
  return klappe("orte", false, "📍 Orte & Ideen", r.orte.length ? String(r.orte.length) : null,
    el("div", { class: "panel" },
      mitInfo(el("p", { class: "hint" }, "Was du bei der Recherche findest: Restaurants, Sehenswürdigkeiten, Stadtteile, Läden …"),
        "In Apple Karten bei einem Ort „Teilen“ → „Kopieren“ und hier bei Name oder Link einfügen: Die App nimmt Name und Link heraus. Google Maps gibt meist nur den Link, den Namen tippst du dazu.",
        "„Öffnen“ öffnet deinen Link (Karten-App, Google Maps oder Safari). Ohne Link sucht „📍 Suchen“ den Namen in Apple Karten, zusammen mit dem Reiseziel. Erst beim Antippen geht der Name an Apple bzw. die Seite.",
        "Unterwegs hakst du ab, wo du schon warst."),
      r.orte.length ? null : el("p", { class: "hint" }, "Noch nichts gemerkt."),
      ...gruppen,
      neu,
      el("div", { class: "reise-abschnitt" }, mitInfo(el("strong", {}, "Tipps vom Chat"), "Deine Frage geht an OpenAI bzw. Google, so wie bei den Outfits. Orte, die schon auf der Liste stehen, kommen nicht doppelt."),
        el("div", { class: "actions" }, frage), kopierBox, field("Antwort einfügen", "Die App sortiert die Orte nach den Überschriften.", antwort), el("div", { class: "actions" }, uebernehmen))));
}
