// Bausteine für die Bedienung, die mehrere Ansichten brauchen: Elemente bauen, Meldungen, Auswahl-Knöpfe, Angaben-Felder.
// Sicherheitsregel: Texte immer per textContent/DOM einsetzen, nie per innerHTML (gilt besonders für Eingetipptes).
// Alle Dateien müssen ki.js und speicher.js mit GLEICHEM ?v= laden, sonst lädt der Browser sie doppelt.
import { GROUPS, GROUP_OF, COLORS, MATERIALS, PATTERNS, SLEEVES, LEGS, HAS_SLEEVES, HAS_LEGS } from "./ki.js?v=9";
import { getCustom, setCustom } from "./speicher.js?v=12";

export const $ = id => document.getElementById(id);
// Nachschlage-Listen, in denen eingetippte Wörter gesucht werden, ohne die eingebauten Eigenschaften jedes Objekts
// (seit 0.25, Durchsicht 11.11.2026): Sonst fand z. B. ein Knopf „constructor“ dort eine Funktion statt nichts.
export const tabelle = o => Object.assign(Object.create(null), o);
// Handy oder Tablet (Teilen-Menü statt Herunterladen). Vorher gab es zwei verschiedene Regeln dafür.
export const mobil = () => /iPhone|iPad|Android/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Mac/.test(navigator.userAgent))
  || matchMedia("(pointer: coarse)").matches;
// Datum immer gleich: „07.11.2026“
export const datumText = d => new Date(d).toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" });
// Bildschirm wach halten, solange etwas Längeres läuft (z. B. Sicherung laden). app.js hält die Sperre und fragt nach.
let langeArbeit = 0;
export const laeuftLange = () => langeArbeit > 0;
export async function mitWachSperre(fn) {
  langeArbeit++; document.dispatchEvent(new Event("wach-pruefen"));
  try { return await fn(); }
  finally { langeArbeit--; document.dispatchEvent(new Event("wach-pruefen")); }
}
// Farben: die der KI plus weitere nur zum Antippen. Die KI kennt nur ihre gemessenen Farben und wählt die anderen nie vor
// (viele ähnliche Töne würden ihre Trefferquote senken). Die Vorschlags-Regeln rechnen mit dem Farbwert, verstehen also alle.
const MEHR_FARBEN = [
  ["Roségold", [214, 158, 140]], ["Kupfer", [185, 105, 65]], ["Bronze", [140, 105, 55]],
  ["Elfenbein", [245, 240, 225]], ["Steingrau", [140, 138, 130]], ["Graphit", [55, 55, 60]],
  ["Sand", [220, 205, 175]], ["Nude", [225, 190, 165]], ["Cognac", [150, 85, 40]], ["Schoko", [85, 50, 35]], ["Rost", [170, 75, 40]], ["Terrakotta", [190, 95, 65]], ["Ocker", [190, 140, 40]],
  ["Salbei", [160, 175, 145]], ["Moosgrün", [90, 105, 60]], ["Tannengrün", [20, 60, 45]], ["Smaragd", [0, 130, 90]], ["Lindgrün", [175, 205, 90]], ["Petrol", [20, 90, 105]],
  ["Eisblau", [205, 225, 235]], ["Himmelblau", [125, 180, 225]], ["Taubenblau", [110, 130, 155]], ["Kobaltblau", [0, 70, 170]],
  ["Lavendel", [190, 180, 225]], ["Mauve", [175, 140, 160]], ["Pflaume", [95, 40, 80]], ["Aubergine", [65, 30, 65]],
  ["Puder", [240, 215, 210]], ["Altrosa", [205, 150, 155]], ["Himbeere", [190, 40, 90]], ["Magenta", [190, 20, 110]], ["Beere", [140, 30, 75]], ["Kirschrot", [170, 20, 40]],
  ["Lachs", [245, 160, 130]], ["Apricot", [250, 195, 150]], ["Vanille", [245, 230, 170]], ["Zitronengelb", [250, 235, 90]],
  ["Bunt / mehrfarbig", null]
];
export const FARBEN = [...COLORS.map(([n, , rgb]) => [n, rgb]), ...MEHR_FARBEN];
// Für „Mein Stil“ reichen die Grundfarben: Die Regeln erkennen verwandte Töne selbst (mag Türkis → Petrol passt auch)
export const GRUND_FARBEN = [...COLORS.map(([n]) => n), "Roségold"];
// Für das Auswahlfeld „Andere …“, nach Farbfamilien geordnet
export const FARB_GRUPPEN = [
  ["Schwarz, Grau, Weiß", ["Schwarz", "Graphit", "Anthrazit", "Grau", "Steingrau", "Hellgrau", "Weiß", "Elfenbein", "Creme"]],
  ["Beige und Braun", ["Sand", "Beige", "Nude", "Taupe", "Camel", "Cognac", "Braun", "Schoko", "Dunkelbraun", "Rost", "Terrakotta"]],
  ["Grün", ["Khaki", "Oliv", "Moosgrün", "Salbei", "Mint", "Lindgrün", "Grün", "Smaragd", "Dunkelgrün", "Tannengrün"]],
  ["Blau", ["Eisblau", "Hellblau", "Himmelblau", "Türkis", "Petrol", "Taubenblau", "Jeansblau", "Blau", "Kobaltblau", "Dunkelblau"]],
  ["Lila", ["Lavendel", "Flieder", "Mauve", "Lila", "Pflaume", "Aubergine"]],
  ["Rosa und Rot", ["Puder", "Rosa", "Altrosa", "Pink", "Himbeere", "Magenta", "Beere", "Rot", "Kirschrot", "Bordeaux"]],
  ["Orange und Gelb", ["Koralle", "Lachs", "Apricot", "Orange", "Ocker", "Senfgelb", "Gelb", "Zitronengelb", "Vanille"]],
  ["Metall", ["Gold", "Silber", "Roségold", "Kupfer", "Bronze"]],
  ["Mehrere", ["Bunt / mehrfarbig"]]
];
const COLOR_RGB = new Map(FARBEN);
export const farbeRgb = name => COLOR_RGB.get(name) ?? null;
export function el(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) if (k === "class") e.className = v; else if (k in e) e[k] = v; else e.setAttribute(k, v);
  e.append(...kids.filter(k => k != null)); return e;
}
// Inhalt ersetzen; leere Teile (null) weglassen – replaceChildren würde sonst „null“ als Text anzeigen
export const fill = (node, ...kids) => node.replaceChildren(...kids.filter(k => k != null));
export function toast(text, ms = 2500) {
  const t = $("toast"); t.textContent = text; t.hidden = false;
  clearTimeout(toast.timer); toast.timer = setTimeout(() => { t.hidden = true; }, ms);
}
// Fehler verständlich auf Deutsch (seit 0.21, Durchsicht 04.11.2026): Die Meldungen des Browsers sind englisch und technisch
// („QuotaExceededError …“). Eigene Fehler der App sind schon deutsch und bleiben, wie sie sind.
const SPEICHER_FEHLER = ["AbortError", "UnknownError", "InvalidStateError", "TransactionInactiveError", "DataError", "DataCloneError", "NotFoundError", "ConstraintError", "VersionError"];
export function fehlerText(e) {
  const name = e?.name || "", text = String(e?.message || e || "").trim();
  if (name === "QuotaExceededError" || /quota/i.test(text)) return "Der Speicher auf dem Handy ist voll. Bitte Platz schaffen (z. B. alte Videos oder Apps löschen) und danach eine Sicherung erstellen.";
  if (SPEICHER_FEHLER.includes(name)) return "Der Speicher hat einen Fehler gemeldet. Bitte die App schließen, neu öffnen und nochmal versuchen.";
  if (/load failed|failed to fetch|networkerror/i.test(text)) return "Die Verbindung ist abgebrochen. Bitte nochmal versuchen, am besten im WLAN.";
  // Fehler im Programm selbst: kurz erklären, die technische Meldung in Klammern hilft beim Suchen
  if (e instanceof TypeError || e instanceof ReferenceError || e instanceof RangeError) return `In der App ist etwas schiefgegangen (${text}). Bitte die App schließen, neu öffnen und nochmal versuchen.`;
  return text || "Unbekannter Fehler.";
}
// Fehler als Meldung, länger sichtbar als die kurzen Bestätigungen: „Speichern hat nicht geklappt: …“
export const fehlerToast = (was, e) => toast(`${was}: ${fehlerText(e)}`, 7000);
// Foto bildschirmfüllend zeigen; Tippen irgendwo oder Esc schließt. onClose z. B. zum Freigeben der Bild-Adresse.
export function zeigeGross(url, alt = "", onClose = () => {}) {
  const box = el("div", { class: "gross-ansicht", role: "dialog", "aria-label": "Foto groß" },
    el("img", { src: url, alt }), el("button", { type: "button", class: "btn" }, "✕ Schließen"));
  const onKey = e => { if (e.key === "Escape") close(); };
  function close() { box.remove(); document.body.classList.remove("ohne-scroll"); document.removeEventListener("keydown", onKey); onClose(); }
  box.onclick = close;
  document.addEventListener("keydown", onKey);
  document.body.classList.add("ohne-scroll");
  document.body.append(box);
}
export const swatch = name => name === "Bunt / mehrfarbig" ? el("span", { class: "sw", style: "background:conic-gradient(#d33,#ec3,#3a5,#38c,#a4b,#d33)" })
  : COLOR_RGB.get(name) ? el("span", { class: "sw", style: `background:rgb(${COLOR_RGB.get(name).join(",")})` }) : null;
export const clean = s => s.replace(/\s+/g, " ").trim();
// Wie clean, aber Zeilenumbrüche bleiben (höchstens eine Leerzeile) – für Notizen und „Sonst noch etwas?“
export const cleanText = s => s.split("\n").map(clean).join("\n").replace(/\n{3,}/g, "\n\n").trim();
export const names = list => list.map(([n]) => n);
// Kurzbeschreibung eines Teils: „Bluse, braun / terrakotta“
export const beschreibung = t => `${t.art}${t.farben?.length ? ", " + t.farben.join(" / ").toLowerCase() : ""}`;

/* ---------- Eigene Einträge („Andere …“ → selbst eintippen) ----------
   Pro Merkmal eine Liste, dauerhaft auf dem Gerät gespeichert. Ein neuer eigener Eintrag erscheint sofort als Knopf
   in allen offenen Karten und beim nächsten Mal wieder. Löschen entfernt nur den Knopf; Teile, die den Wert
   schon haben, behalten ihn. Bei Art, Farbe, Muster und Material wird gefragt „Ähnlich wie …?“: Die Vorschlags-Regeln
   rechnen dann mit dem bekannten Wert (wie), angezeigt wird weiter das eigene Wort. Eigene Arten bekommen daraus ihre Gruppe. */
let custom = {};
// Seit 0.6.3 teilen sich „Mein Stil“ und die Teil-Merkmale diese Listen (gleiche Wörter) → alte eigene Einträge umziehen
const LISTEN_UMZUG = { "Stil: Welcher Stil passt zu dir?": "Stil", "Stil: Oberteile": "Weite", "Stil: Bund": "Bund",
  "Stil: Rock- und Kleidlänge": "Länge Rock/Kleid", "Stil: Muster": "Muster" };
async function ladeEigene() {
  const c = await getCustom(); custom = c;
  const alt = Object.keys(LISTEN_UMZUG).filter(k => c[k]);
  if (!alt.length) return;
  const next = { ...c };
  for (const k of alt) {
    const ziel = LISTEN_UMZUG[k], da = new Set((next[ziel] || []).map(x => x.wert.toLowerCase()));
    next[ziel] = [...(next[ziel] || []), ...next[k].filter(x => !da.has(x.wert.toLowerCase()))];
    delete next[k];
  }
  custom = next; await setCustom(next);
}
export const customReady = ladeEigene().catch(e => console.error(e));
const customValues = f => (custom[f] || []).map(c => c.wert);
export const groupOf = a => GROUP_OF.get(a) ?? (custom.Art || []).find(c => c.wert === a)?.gruppe ?? null;
// „Ähnlich wie“ eines eigenen Eintrags (oder null, wenn unbekannt)
export const wieVon = (f, wert) => (custom[f] || []).find(c => c.wert === wert)?.wie ?? null;
const widgets = new Set(); // offene Auswahl-Felder mit eigenen Einträgen
// Änderungen nacheinander ausführen, damit sich zwei Karten nicht gegenseitig überschreiben
let kette = Promise.resolve();
const nacheinander = fn => (kette = kette.then(fn, fn));
const addCustom = (f, wert, wie) => nacheinander(async () => {
  if (!customValues(f).some(v => v.toLowerCase() === wert.toLowerCase())) {
    const gruppe = f === "Art" ? GROUP_OF.get(wie) : null;
    const next = { ...custom, [f]: [...(custom[f] || []), { wert, ...(gruppe ? { gruppe } : {}), ...(wie ? { wie } : {}) }] };
    await setCustom(next); custom = next;
  }
  for (const w of widgets) if (w.field === f) w.addOption(wert);
});
const removeCustom = (f, wert) => nacheinander(async () => {
  const next = { ...custom, [f]: (custom[f] || []).filter(c => c.wert !== wert) };
  await setCustom(next); custom = next;
  for (const w of widgets) if (w.field === f) w.removeOption(wert);
});
const EXAMPLE = { Art: "z. B. Kimono", Farbe: "z. B. Petrol", Muster: "z. B. Paisley", Material: "z. B. Viskose",
  Weite: "z. B. tailliert", "Länge oben": "z. B. hüftlang", "Länge Rock/Kleid": "z. B. bodenlang", Bund: "z. B. mit Gummizug", Stil: "z. B. Y2K",
  "Größe": "z. B. W28/L32", "Schuhgröße": "z. B. 38,5" };

/* ---------- Auswahl-Knöpfe ----------
   options: sichtbare Knöpfe (in dieser Reihenfolge), more: weitere Werte im Auswahlfeld „Andere …“ ([Gruppe, [Werte]] oder [Werte]),
   selected: vorgewählte Werte, max: wie viele gleichzeitig (1 = nur einer, 0 = beliebig viele), onChange: wird nach jeder Änderung gerufen,
   field: Name des Merkmals, wenn man eigene Einträge eintippen darf, beispiel: Platzhalter beim Eintippen,
   allein: Werte, die nur allein gewählt sein können (z. B. „ganzjährig“),
   aehnlich: { liste (wie more), vorschlag(), pflicht } = Frage „Ähnlich wie …?“ beim Eintippen */
export function choice({ field = null, options, more = [], selected = [], max = 1, withSwatch = false, onChange = () => {}, beispiel = null, allein = [], aehnlich = null }) {
  const sel = new Set(selected), wrap = el("div", { class: "chips" }), buttons = new Map();
  const editor = el("div", { class: "eigen-edit" }); editor.hidden = true;
  let picker = null; // Auswahlfeld „Andere …“
  const render = () => { for (const [v, b] of buttons) b.setAttribute("aria-pressed", sel.has(v)); };
  function toggle(value) {
    if (sel.has(value)) sel.delete(value);
    else {
      if (max === 1 || allein.includes(value)) sel.clear();
      else { allein.forEach(a => sel.delete(a)); if (max && sel.size >= max) sel.delete([...sel][0]); }
      sel.add(value);
    }
    render(); onChange([...sel]);
  }
  function addButton(value, eigen = false) {
    if (buttons.has(value)) return;
    const b = el("button", { type: "button", class: eigen ? "chip eigen" : "chip" }, withSwatch ? swatch(value) : null, value);
    b.onclick = () => toggle(value);
    buttons.set(value, b); wrap.insertBefore(b, picker); render();
  }
  const close = () => { editor.hidden = true; editor.replaceChildren(); };
  const known = () => [...buttons.keys(), ...more.flatMap(m => Array.isArray(m) ? m[1] : [m])];
  function openNew() {
    const input = el("input", { type: "text", maxLength: 30, placeholder: beispiel || EXAMPLE[field] || "", "aria-label": "Eigener Eintrag", autocomplete: "off" });
    let wie = null;
    if (aehnlich) {
      wie = el("select", { "aria-label": "Ähnlich wie" }, aehnlich.pflicht ? null : el("option", { value: "" }, "Weiß ich nicht"));
      for (const m of aehnlich.liste) {
        if (Array.isArray(m)) wie.append(el("optgroup", { label: m[0] }, ...m[1].map(v => el("option", { value: v }, v))));
        else wie.append(el("option", { value: m }, m));
      }
      wie.value = aehnlich.vorschlag?.() || "";
      if (!wie.value) wie.selectedIndex = 0;
    }
    const msg = el("div", { class: "note" });
    const ok = el("button", { type: "button", class: "btn primary" }, "Übernehmen");
    ok.onclick = async () => {
      const v = clean(input.value);
      if (!v) { msg.textContent = "Bitte etwas eintippen."; return; }
      // Gibt es das schon (auch anders geschrieben, z. B. klein)? Dann einfach das Vorhandene auswählen.
      const same = known().find(x => x.toLowerCase() === v.toLowerCase());
      if (same) { addButton(same, customValues(field).includes(same)); if (!sel.has(same)) toggle(same); close(); return; }
      ok.disabled = true;
      try { await addCustom(field, v, wie?.value || null); }
      catch (e) { msg.textContent = "Konnte nicht gespeichert werden: " + fehlerText(e); ok.disabled = false; return; }
      if (!sel.has(v)) toggle(v);
      close();
    };
    input.onkeydown = e => { if (e.key === "Enter") ok.click(); };
    editor.replaceChildren(
      el("div", { class: "note" }, "Wird als eigener Knopf gespeichert und ist beim nächsten Mal wieder da."),
      input, wie ? el("label", { class: "gehoert" }, "Ähnlich wie (damit die Vorschläge damit rechnen können; angezeigt wird dein Wort)", wie) : null, msg,
      el("div", { class: "actions" }, el("button", { type: "button", class: "btn", onclick: close }, "Abbrechen"), ok));
    editor.hidden = false; input.focus();
  }
  function openDelete() {
    const list = customValues(field);
    editor.replaceChildren(
      el("div", { class: "note" }, list.length ? "Eigene Einträge löschen. Teile, die den Eintrag schon haben, behalten ihn." : "Hier gibt es noch keine eigenen Einträge."),
      ...list.map(v => {
        const b = el("button", { type: "button", class: "btn" }, "Löschen"), row = el("div", { class: "eigen-row" }, el("span", {}, v), b);
        b.onclick = async () => {
          b.disabled = true;
          try { await removeCustom(field, v); row.remove(); } catch (e) { b.disabled = false; fehlerToast("Löschen hat nicht geklappt", e); }
        };
        return row;
      }),
      el("div", { class: "actions" }, el("button", { type: "button", class: "btn", onclick: close }, "Fertig")));
    editor.hidden = false;
  }
  options.forEach(v => addButton(v));
  if (field) customValues(field).forEach(v => addButton(v, true));
  selected.forEach(v => addButton(v, customValues(field).includes(v))); // falls ein vorgewählter Wert nicht unter den Knöpfen ist
  if (more.length || field) {
    picker = el("select", { "aria-label": "Andere auswählen" }, el("option", { value: "" }, "Andere …"));
    if (field) picker.append(el("option", { value: "__neu" }, "✏️ Selbst eintippen …"));
    for (const m of more) {
      if (Array.isArray(m)) { const g = el("optgroup", { label: m[0] }); m[1].forEach(v => g.append(el("option", { value: v }, v))); picker.append(g); }
      else picker.append(el("option", { value: m }, m));
    }
    if (field) picker.append(el("option", { value: "__weg" }, "🗑 Eigene Einträge löschen …"));
    picker.onchange = () => {
      const v = picker.value; picker.value = "";
      if (v === "__neu") return openNew();
      if (v === "__weg") return openDelete();
      if (!v) return;
      addButton(v); if (!sel.has(v)) toggle(v);
    };
    wrap.append(picker);
  }
  render();
  const w = {
    field, el: el("div", {}, wrap, editor), get: () => [...sel],
    set: values => { sel.clear(); values.forEach(v => { addButton(v); sel.add(v); }); render(); }, // ohne onChange

    addOption: v => addButton(v, true),
    // Knopf nur entfernen, wenn er hier gerade nicht ausgewählt ist
    removeOption: v => { const b = buttons.get(v); if (b?.classList.contains("eigen") && !sel.has(v)) { b.remove(); buttons.delete(v); } },
    dispose: () => widgets.delete(w)
  };
  if (field) widgets.add(w);
  return w;
}
// mehr = Erklärung hinter einem ⓘ neben der Überschrift (Text oder Liste von Texten/Elementen)
export function field(label, note, body, mehr = null) {
  const i = mehr ? info(...[].concat(mehr)) : null;
  return el("div", { class: "field" }, el("div", { class: i ? "k info-zeile" : "k" }, label, i?.knopf), i?.box,
    note ? el("div", { class: "note" }, note) : null, body);
}
// ⓘ hinter einer Überschrift (Wunsch 03.11.2026: weniger Text auf einmal). Antippen klappt den Hinweis direkt
// darunter auf, nochmal antippen schließt ihn. Aufklappen statt schwebendem Fenster: verdeckt nichts und klappt sicher
// auf dem iPhone. Hinter ⓘ gehören Erklärungen, Anleitungen und Tipps. Sichtbar bleiben Warnungen, Fehler, Stand-Anzeigen
// und je ein kurzer Satz, wo Fotos das Handy verlassen (Sicherheitsregel „deutlich hinweisen“).
export function info(...inhalt) {
  const box = el("div", { class: "info-box", hidden: true }, ...inhalt.map(x => typeof x === "string" ? el("p", {}, x) : x));
  const knopf = el("button", { type: "button", class: "info-knopf", "aria-label": "Mehr dazu", "aria-expanded": "false" }, "i");
  // preventDefault: Steht das ⓘ in einer aufklappbaren Überschrift (<summary>), soll nur der Hinweis aufgehen
  knopf.onclick = e => { e.preventDefault(); e.stopPropagation(); box.hidden = !box.hidden; knopf.setAttribute("aria-expanded", String(!box.hidden)); };
  return { knopf, box };
}
// Überschrift (oder eine andere Zeile) mit ⓘ dahinter und dem Hinweis darunter
export function mitInfo(kopf, ...inhalt) {
  const i = info(...inhalt);
  return el("div", { class: "mit-info" }, el("div", { class: "info-zeile" }, kopf, i.knopf), i.box);
}
// Für feste Stellen in index.html: <button class="info-knopf" data-info="id"> klappt <div class="info-box" id="id" hidden> auf
export function infoKnoepfeVerbinden(wurzel = document) {
  for (const knopf of wurzel.querySelectorAll("button.info-knopf[data-info]")) {
    const box = document.getElementById(knopf.dataset.info);
    if (!box) continue;
    knopf.setAttribute("aria-expanded", "false");
    knopf.onclick = e => { e.preventDefault(); box.hidden = !box.hidden; knopf.setAttribute("aria-expanded", String(!box.hidden)); };
  }
}

/* ---------- Angaben eines Teils als Auswahl-Felder ----------
   Beim Hinzufügen mit den Vorschlägen der KI, beim Ändern mit den gespeicherten Werten.
   opt: { art, farbe, muster, material: { options, selected, note? }, aermel, schnitt, weite, laenge, bund, stil, saison: { selected },
          notiz, nichtAnziehen, saisonAuto (Saison folgt Art/Material, bis man sie selbst antippt), mehrOffen,
          für Vinted: marke (Text), groesseKleidung, groesseSchuhe, zustand: { selected } } */
const ALL_ARTS = GROUPS.map(([g, arts]) => [g, arts.map(([n]) => n)]);
// Gleiche Wörter wie in „Mein Stil“ (stil.js), damit die Vorschläge später Vorlieben und Teile direkt vergleichen können
export const STILRICHTUNGEN = ["lässig", "schick-lässig", "sportlich", "klassisch", "elegant", "Business", "minimalistisch", "romantisch", "Boho", "Streetwear", "Vintage", "rockig", "Preppy"];
// „mit Bündchen“ (z. B. Jogger) kennt die KI nicht, sie wählt es nie vor
export const HOSENSCHNITTE = [...names(LEGS), "mit Bündchen"];
// Weitere Merkmale (Etappe 1c). Die KI wählt hier nichts vor: Weite und Länge waren in der Messung unzuverlässig,
// Stil ist Geschmack. Gezeigt wird jedes Merkmal nur, wo es passt.
// feld = Name der Liste für selbst eingetippte Einträge (null = nicht erlaubt)
export const MERKMALE = {
  // Kragen / Ausschnitt (seit 0.41, iPhone-Test: ein Rollkragenpullover ließ sich nur als „Pullover“ merken). Die KI wählt nichts vor.
  kragen: { label: "Kragen / Ausschnitt", feld: "Kragen", werte: ["Rundhals", "V-Ausschnitt", "Rollkragen", "Stehkragen", "Hemdkragen", "Kapuze"], passt: (a, g) => ["Oberteile", "Jacken & Mäntel", "Kleider & Einteiler"].includes(g) },
  weite: { label: "Weite", feld: "Weite", werte: ["figurnah", "normal", "locker", "oversize"], passt: (a, g) => ["Oberteile", "Jacken & Mäntel", "Kleider & Einteiler"].includes(g) },
  laengeOben: { label: "Länge", feld: "Länge oben", werte: ["bauchfrei", "kurz", "normal", "lang"], passt: (a, g) => ["Oberteile", "Jacken & Mäntel"].includes(g) },
  laengeUnten: { label: "Länge", feld: "Länge Rock/Kleid", werte: ["mini", "knielang", "midi", "maxi", "knöchellang"], passt: (a, g) => a === "Rock" || g === "Kleider & Einteiler" },
  bund: { label: "Bund", feld: "Bund", werte: ["hohe Taille", "normale Höhe", "tief sitzend"], passt: (a, g) => g === "Unterteile" },
  stil: { label: "Stil", feld: "Stil", werte: STILRICHTUNGEN, passt: () => true, max: 2 },
  saison: { label: "Saison", feld: null, werte: ["Sommer", "Übergang", "Winter", "ganzjährig"], passt: () => true, max: 0, allein: ["ganzjährig"] }
};
// Für Vinted (seit 0.22, Wunsch 06.11.2026): Größe und Zustand als Knöpfe, die Marke als Textfeld mit Vorschlägen (siehe unten).
// Freiwillig, die KI wählt nichts vor. Größe: Kleidung und Schuhe haben eigene Knöpfe, gespeichert wird beides als „groesse“.
// Die Zustände heißen wie bei Vinted, damit sie dort genauso ausgewählt werden können.
const KLEIDER_GRUPPEN = ["Oberteile", "Jacken & Mäntel", "Unterteile", "Kleider & Einteiler", "Bademode"];
export const ZUSTAENDE = ["Neu mit Etikett", "Neu ohne Etikett", "Sehr gut", "Gut", "Zufriedenstellend"];
export const VINTED_MERKMALE = {
  groesseKleidung: { label: "Größe", feld: "Größe", werte: ["XS", "S", "M", "L", "XL"],
    more: ["XXS", "XXL", "3XL", "32", "34", "36", "38", "40", "42", "44", "46", "48", "Einheitsgröße"], passt: (a, g) => KLEIDER_GRUPPEN.includes(g) },
  groesseSchuhe: { label: "Größe", feld: "Schuhgröße", werte: ["37", "38", "39", "40", "41"], more: ["35", "36", "42", "43", "44", "45", "46"], passt: (a, g) => g === "Schuhe" },
  zustand: { label: "Zustand", feld: null, werte: ZUSTAENDE, passt: () => true }
};
// Marken, die schon an Teilen stehen: Vorschläge beim Eintippen (schrank.js meldet sie bei jedem Zeichnen, hier nur gemerkt)
const bekannteMarken = new Set();
export const merkeMarken = teile => { for (const t of teile) if (t?.marke) bekannteMarken.add(t.marke); };
let markenListeNr = 0;
// Textfeld „Marke“ mit Vorschlägen aus den schon eingetragenen Marken (datalist). wert = vorbelegter Text
export function markenFeld(wert = "") {
  const id = "marken-" + (++markenListeNr);
  const liste = el("datalist", { id }, ...[...bekannteMarken].sort((a, b) => a.localeCompare(b, "de")).map(m => el("option", { value: m })));
  const input = el("input", { type: "text", class: "feld-eingabe", maxLength: 40, value: wert || "", placeholder: "z. B. Zara, H&M, Levi's", autocomplete: "off", "aria-label": "Marke" });
  input.setAttribute("list", id);
  return { el: el("div", {}, input, liste), input, get: () => clean(input.value) || null };
}
// Wörter von vor 0.6.3 auf die gemeinsamen umstellen (läuft beim Start über alle Teile, ändert nur, was nötig ist)
const ALTE_WOERTER = { weite: tabelle({ eng: "figurnah" }), bund: tabelle({ normal: "normale Höhe", tief: "tief sitzend" }) };
export function teilAngleichen(t) {
  let neu = null;
  for (const [k, alt] of Object.entries(ALTE_WOERTER)) if (t[k] && alt[t[k]]) (neu ??= { ...t })[k] = alt[t[k]];
  return neu;
}
// Saison-Vorschlag nach einfachen Regeln aus Art und Material (sie kann ihn jederzeit ändern)
const WARM = ["Strick / Wolle", "Kunstfell / Teddy", "Tweed", "Samt", "Cord", "Wildleder", "Steppstoff / Daunen"], LEICHT = ["Leinen", "Chiffon", "Seide / Satin", "Spitze", "Mesh", "Stroh / Bast"];
export function saisonVorschlag(a, g, material) {
  if (["Shorts", "Top", "Sandalen"].includes(a) || g === "Bademode") return ["Sommer"];
  if (["Mantel", "Parka", "Steppjacke", "Stiefel", "Handschuhe"].includes(a)) return ["Übergang", "Winter"];
  if (WARM.includes(material) || ["Pullover", "Strickjacke"].includes(a)) return ["Übergang", "Winter"];
  if (LEICHT.includes(material)) return ["Sommer"];
  if (a === "Jacke") return ["Übergang"];
  return ["ganzjährig"];
}
export const NICHT_ANZIEHEN = "🚫 Ziehe ich nicht an";
export function angabenFelder(opt, onChange = () => {}) {
  // Vorschlag für „Ähnlich wie“: was gerade angetippt ist, bei einem eigenen Eintrag dessen „Ähnlich wie“
  const artJetzt = () => { const a = art.get()[0]; return GROUP_OF.has(a) ? a : wieVon("Art", a) || "T-Shirt"; };
  const art = choice({ field: "Art", options: opt.art.options, more: ALL_ARTS, selected: opt.art.selected, onChange: () => update(), aehnlich: { liste: ALL_ARTS, pflicht: true, vorschlag: artJetzt } });
  const farbe = choice({ field: "Farbe", options: opt.farbe.options, more: FARB_GRUPPEN, selected: opt.farbe.selected, max: 2, withSwatch: true, onChange: () => update(), aehnlich: { liste: FARB_GRUPPEN, vorschlag: () => farbe.get()[0] } });
  const muster = choice({ field: "Muster", options: opt.muster.options, selected: opt.muster.selected, aehnlich: { liste: names(PATTERNS), vorschlag: () => muster.get()[0] } });
  const material = choice({ field: "Material", options: opt.material.options, more: names(MATERIALS).filter(n => !opt.material.options.includes(n)), selected: opt.material.selected, onChange: () => update(), aehnlich: { liste: names(MATERIALS), vorschlag: () => material.get()[0] } });
  // Ärmel und Hosenschnitt: feste Reihenfolge, nur wo sie passen
  const aermel = choice({ options: names(SLEEVES), selected: opt.aermel.selected });
  const schnitt = choice({ options: HOSENSCHNITTE, selected: opt.schnitt.selected });
  const fArmel = field("Ärmel", null, aermel.el), fSchnitt = field("Hosenschnitt", null, schnitt.el);
  // Muster ist bei Schmuck sinnlos (Uhr „Kariert“, Ohrringe „Animal-Print“), darum dort ausgeblendet
  const fMuster = field("Muster", null, muster.el);
  // Weitere Merkmale: eigene Einträge erlaubt (außer Saison), eingeklappt unter „Mehr Angaben“
  let saisonAuto = !!opt.saisonAuto;
  const extra = Object.fromEntries(Object.entries(MERKMALE).map(([k, m]) => {
    const w = choice({ field: m.feld, options: m.werte, selected: opt[k]?.selected || [], max: m.max ?? 1, allein: m.allein,
      onChange: k === "saison" ? () => { saisonAuto = false; } : () => {} });
    return [k, { w, f: field(m.label, k === "saison" ? "Vorschlag nach Art und Material – antippen zum Ändern" : null, w.el), m }];
  }));
  const notiz = el("textarea", { class: "notiz", maxLength: 200, rows: 2, placeholder: "z. B. sitzt eng, nur mit Gürtel, fällt klein aus", value: opt.notiz || "", "aria-label": "Notiz" });
  const nicht = choice({ options: [NICHT_ANZIEHEN], selected: opt.nichtAnziehen ? [NICHT_ANZIEHEN] : [] });
  // Für Vinted: Marke, Größe (je nach Art Kleidung oder Schuhe), Zustand
  const marke = markenFeld(opt.marke);
  const vinted = Object.fromEntries(Object.entries(VINTED_MERKMALE).map(([k, m]) => {
    const w = choice({ field: m.feld, options: m.werte, more: m.more || [], selected: opt[k]?.selected || [] });
    return [k, { w, f: field(m.label, null, w.el), m }];
  }));
  const mehr = el("details", { class: "mehr", open: !!opt.mehrOffen }, el("summary", {}, "Mehr Angaben (freiwillig): Kragen, Passform, Länge, Stil, Saison, Notiz, für Vinted"),
    ...Object.values(extra).map(x => x.f), field("Notiz", null, notiz),
    field("Vorschläge", null, nicht.el, "Das Teil bleibt im Kleiderschrank, kommt aber nie in Outfit-Vorschläge."),
    el("div", { class: "abschnitt" }, "🏷 Für Vinted (freiwillig)"),
    field("Marke", null, marke.el), ...Object.values(vinted).map(x => x.f));
  const visible = () => {
    const a = art.get()[0], g = groupOf(a);
    fArmel.hidden = !HAS_SLEEVES.has(g); fSchnitt.hidden = !HAS_LEGS.has(a); fMuster.hidden = g === "Schmuck";
    for (const x of [...Object.values(extra), ...Object.values(vinted)]) x.f.hidden = !a || !x.m.passt(a, g);
    if (saisonAuto && a) extra.saison.w.set(saisonVorschlag(a, g, material.get()[0]));
  };
  const update = () => { visible(); onChange(); };
  visible();
  const wert = k => extra[k].f.hidden ? null : extra[k].w.get()[0] || null;
  const vWert = k => vinted[k].f.hidden ? null : vinted[k].w.get()[0] || null;
  return {
    elements: [field("Art", null, art.el), field("Farbe", "bis zu 2", farbe.el), fMuster,
      field("Material", opt.material.note || null, material.el), fArmel, fSchnitt, mehr],
    get: () => {
      const a = art.get()[0];
      return { art: a, gruppe: groupOf(a), farben: farbe.get(), muster: fMuster.hidden ? null : muster.get()[0] || null, material: material.get()[0] || null,
        aermel: fArmel.hidden ? null : aermel.get()[0] || null, schnitt: fSchnitt.hidden ? null : schnitt.get()[0] || null,
        kragen: wert("kragen"), weite: wert("weite"), laenge: wert("laengeOben") ?? wert("laengeUnten"), bund: wert("bund"),
        stil: extra.stil.w.get(), saison: extra.saison.w.get(), notiz: cleanText(notiz.value) || null, nichtAnziehen: nicht.get().length > 0,
        marke: marke.get(), groesse: vWert("groesseKleidung") ?? vWert("groesseSchuhe"), zustand: vWert("zustand") };
    },
    dispose: () => [art, farbe, muster, material, ...Object.values(extra).map(x => x.w), ...Object.values(vinted).map(x => x.w)].forEach(w => w.dispose())
  };
}
// Für „Angaben ändern“: die gespeicherten Werte vorwählen, ähnliche Arten derselben Gruppe als Knöpfe anbieten
export function angabenVon(t) {
  const sameGroup = GROUPS.find(([g]) => g === t.gruppe)?.[1].map(([n]) => n) || [];
  return {
    art: { options: [...new Set([t.art, ...sameGroup])].slice(0, 4), selected: [t.art] },
    farbe: { options: t.farben || [], selected: t.farben || [] },
    muster: { options: names(PATTERNS), selected: t.muster ? [t.muster] : [] },
    material: { options: t.material ? [t.material] : [], selected: t.material ? [t.material] : [] },
    aermel: { selected: t.aermel ? [t.aermel] : [] },
    schnitt: { selected: t.schnitt ? [t.schnitt] : [] },
    kragen: { selected: t.kragen ? [t.kragen] : [] }, weite: { selected: t.weite ? [t.weite] : [] }, bund: { selected: t.bund ? [t.bund] : [] },
    // Länge steht in einem Feld; sie gehört zu Oberteil- oder Rock/Kleid-Länge, je nach Art
    laengeOben: { selected: t.laenge && MERKMALE.laengeOben.passt(t.art, t.gruppe) ? [t.laenge] : [] },
    laengeUnten: { selected: t.laenge && !MERKMALE.laengeOben.passt(t.art, t.gruppe) ? [t.laenge] : [] },
    stil: { selected: t.stil || [] },
    // Teile von vor Version 0.5 haben noch keine Saison → Vorschlag nach Regel
    saison: { selected: t.saison || [] }, saisonAuto: !t.saison?.length,
    notiz: t.notiz || "", nichtAnziehen: !!t.nichtAnziehen, mehrOffen: true,
    // Für Vinted; die Größe gehört zu Schuh- oder Kleidergrößen, je nach Art
    marke: t.marke || "", zustand: { selected: t.zustand ? [t.zustand] : [] },
    groesseSchuhe: { selected: t.groesse && VINTED_MERKMALE.groesseSchuhe.passt(t.art, t.gruppe) ? [t.groesse] : [] },
    groesseKleidung: { selected: t.groesse && !VINTED_MERKMALE.groesseSchuhe.passt(t.art, t.gruppe) ? [t.groesse] : [] }
  };
}
