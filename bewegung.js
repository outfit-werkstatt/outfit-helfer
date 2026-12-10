// Kleine Bewegungen, damit sich die App beim Tippen „echter“ anfühlt (seit 0.37, Wunsch 23.11.2026: „Haptik schöner gestalten“).
// 1. Drück-Effekt: Knöpfe, Kacheln und Fotos werden beim Antippen kurz etwas kleiner (app.css :active). Safari auf dem iPhone
//    zeigt :active nur, wenn die Seite auf Berührungen hört – darum ein leerer touchstart-Zuhörer.
// 2. Gleiten: Umschalter wie „♻️ Aussortiert“ und im Haushalt bekommen einen rosa Hintergrund, der zur gewählten Seite gleitet
//    (gleiten()). Die Ansicht wird beim Umschalten neu gezeichnet; darum startet der Hintergrund an der alten Stelle und gleitet
//    dann zur neuen.
// 4. Klappen: Tippt man eine Überschrift zum Aufklappen an, blendet der Inhalt weich ein (nur beim Antippen, nicht bei jedem
//    Neuzeichnen einer schon offenen Klappe).
// 5. Pop: Ein angetippter Auswahl-Knopf ploppt kurz auf (app.css .pop).
// 6. Ruhig neu zeichnen (seit 0.38, iPhone-Test 23.11.2026): „💰 Will ich verkaufen“ räumte die Teil-Ansicht sofort um
//    (Verkaufen nach oben, Angaben eingeklappt), die Seite wurde kürzer und sprang – das wirkte wie ein Fehler. Seitdem:
//    - festeAnordnung(): Eine Ansicht behält ihre Anordnung, bis man sie verlässt. Beim nächsten Öffnen steht alles am neuen Platz.
//    - ankerMerken()/ankerHalten(): Der Bereich, in dem getippt wurde (data-anker, z. B. Verkaufen, Verleihen), steht nach dem
//      Neuzeichnen an derselben Stelle auf dem Bildschirm, geht weich auf seine neue Höhe und leuchtet kurz rosé auf.
//    - weichAendern(): Ändert sich nur ein Bereich selbst (z. B. „🤝 Verleihen …“ → Formular), geht seine Höhe weich mit.
// Wer im iPhone „Bewegung reduzieren“ eingeschaltet hat, bekommt das alles ohne Animation (app.css, ruhig()).

const vorher = new Map(); // Umschalter → zuletzt gewählter Schlüssel (data-k des Knopfs)
const ruhig = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
let letzterTipp = null; // { el, zeit }: wo zuletzt getippt wurde (für ankerMerken)

// box = Umschalter (.chips.umschalter) mit Knöpfen, die aria-pressed und data-k tragen; schluessel = welcher Umschalter
export function gleiten(box, schluessel) {
  if (!box) return box;
  const knoepfe = [...box.children].filter(k => k.tagName === "BUTTON");
  const jetzt = knoepfe.findIndex(k => k.getAttribute("aria-pressed") === "true");
  if (jetzt < 0) return box;
  const alt = vorher.get(schluessel), altIndex = alt == null ? -1 : knoepfe.findIndex(k => k.dataset.k === alt);
  const g = document.createElement("span");
  g.className = "gleiter"; g.setAttribute("aria-hidden", "true");
  g.style.setProperty("--i", altIndex >= 0 ? altIndex : jetzt);
  box.classList.add("gleitend"); box.style.setProperty("--n", knoepfe.length); box.prepend(g);
  vorher.set(schluessel, knoepfe[jetzt].dataset.k);
  // Erst nach dem Zeichnen an der alten Stelle zur neuen gleiten (sonst springt er)
  if (altIndex >= 0 && altIndex !== jetzt) setTimeout(() => { void g.getBoundingClientRect(); g.style.setProperty("--i", jetzt); }, 30);
  return box;
}

export function bewegungEinrichten() {
  document.addEventListener("touchstart", () => {}, { passive: true });
  document.addEventListener("click", e => {
    letzterTipp = { el: e.target, zeit: Date.now() };
    // Klappe wird gleich aufgehen → Inhalt weich einblenden
    const summary = e.target.closest?.("summary");
    if (summary && summary.parentElement?.tagName === "DETAILS" && !e.target.closest(".info-knopf")) {
      const d = summary.parentElement;
      if (!d.open) { d.classList.add("klappt-auf"); setTimeout(() => d.classList.remove("klappt-auf"), 450); }
      klappeHalten(summary);
    }
    // Auswahl-Knopf kurz aufploppen lassen
    const chip = e.target.closest?.(".chip");
    if (chip && !chip.closest(".umschalter")) { poppen(chip); letzterChip = { el: chip, text: chip.textContent, bis: Date.now() + 500 }; }
  }, true);
  // Viele Ansichten zeichnen sich nach dem Antippen neu (z. B. „Outfit finden“): Dann ist der angetippte Knopf ersetzt.
  // Kurz danach ploppt darum der neue Knopf mit demselben Text auf.
  new MutationObserver(() => {
    if (!letzterChip) return;
    if (Date.now() > letzterChip.bis) { letzterChip = null; return; }
    if (letzterChip.el.isConnected) return;
    const neu = [...document.querySelectorAll(".chip")].find(c => c.textContent === letzterChip.text && !c.closest(".umschalter"));
    if (neu) { poppen(neu); letzterChip = null; }
  }).observe(document.body, { childList: true, subtree: true });
}
let letzterChip = null; // { el, text, bis }: zuletzt angetippter Auswahl-Knopf (für das Neuzeichnen)

// 8. Klappen ohne Springen (seit 0.46, iPhone-Test 09.12.2026: „Klappe öffnen, ein bisschen scrollen, schließen – dann springt es“).
// Schließt man eine Klappe weit unten, wird die Seite kürzer als der Platz bis zum unteren Rand, und die Seite rückte auf einen Schlag
// nach (die Überschrift sprang nach unten). Jetzt behält die Ansicht beim Antippen ihre Höhe (leerer Platz unten), die angetippte
// Überschrift bleibt genau an ihrer Stelle, und der leere Platz verschwindet erst nach und nach, wenn man nach oben scrollt – nie so,
// dass sich etwas auf dem Bildschirm bewegt. Wechselt man die Ansicht oder zeichnet sie neu, gibt schrank.js die Höhe frei.
let halt = null; // { box, rahmen }
function klappeHalten(summary) {
  const rahmen = document.getElementById("rahmen"), box = summary.closest("#ansicht, #ansichtStart");
  if (!rahmen || !box) return;
  // Die Höhe allein reicht: Über der Überschrift ändert sich nichts. (Kein Zurückschieben per scrollTop: Scrollt man gleich nach dem
  // Antippen weiter, hätte das die eigene Bewegung wieder rückgängig gemacht, gesehen im Test.)
  box.style.minHeight = Math.max(box.offsetHeight, parseFloat(box.style.minHeight) || 0) + "px";
  requestAnimationFrame(() => mindestHoeheFrei(box));
}
// Leeren Platz unten nur so weit wegnehmen, wie er gerade nicht zu sehen ist (unterhalb des Bildschirms)
function hoeheNachlassen() {
  if (!halt) return;
  const { box, rahmen } = halt, alt = parseFloat(box.style.minHeight);
  const ende = () => { rahmen.removeEventListener("scroll", hoeheNachlassen); halt = null; };
  if (!alt) return ende();
  const letztes = box.lastElementChild;
  const inhalt = letztes ? Math.ceil(letztes.getBoundingClientRect().bottom - box.getBoundingClientRect().top) : 0;
  const unsichtbar = Math.max(0, rahmen.scrollHeight - rahmen.clientHeight - rahmen.scrollTop);
  const neu = Math.max(inhalt, alt - unsichtbar);
  if (neu <= inhalt + 1 || rahmen.scrollTop <= 0) { box.style.minHeight = ""; return ende(); } // ganz oben bewegt das Freigeben nichts
  if (neu < alt - 0.5) box.style.minHeight = neu + "px";
}
function poppen(k) {
  k.classList.remove("pop"); void k.offsetWidth; k.classList.add("pop");
  k.addEventListener("animationend", () => k.classList.remove("pop"), { once: true });
}

/* ---------- 6. Ruhig neu zeichnen ---------- */
// s = Zustand der Ansicht (beim Neuzeichnen derselbe, beim nächsten Öffnen ein neuer); jetzt = wie es nach dem Stand gerade wäre,
// z. B. { verkauf: true, verliehen: false }. Gilt das erste Mal, bis man die Ansicht verlässt.
export function festeAnordnung(s, jetzt) {
  if (!s.anordnung) s.anordnung = jetzt;
  return s.anordnung;
}
// Vor dem Neuzeichnen: Wo steht der Bereich (data-anker), in dem zuletzt getippt wurde? frisch = gerade eben getippt
// (bis 15 s, wegen Rückfragen wie „Doch behalten?“) → dann auch weich aufklappen und aufleuchten.
export function ankerMerken(box) {
  const t = letzterTipp;
  if (!t || Date.now() - t.zeit > 60000 || !box.contains(t.el)) return null;
  const a = t.el.closest?.("[data-anker]");
  if (!a) return null;
  const r = a.getBoundingClientRect();
  return { name: a.dataset.anker, oben: r.top, hoehe: r.height, frisch: Date.now() - t.zeit < 15000 };
}
// Nach dem Neuzeichnen: den Bereich wieder an dieselbe Stelle schieben (rahmen = der Bereich, der scrollt)
export function ankerHalten(box, anker, rahmen) {
  if (!anker) return;
  const neu = box.querySelector(`[data-anker="${anker.name}"]`);
  if (!neu) return;
  rahmen.scrollTop += neu.getBoundingClientRect().top - anker.oben;
  // data-anker-ruhig (seit 0.41, z. B. Koffer, To-dos): nur an der Stelle halten, ohne Aufklappen und Leuchten bei jedem Häkchen
  if (!anker.frisch || ruhig() || neu.hasAttribute("data-anker-ruhig")) return;
  hoeheGleiten(neu, anker.hoehe);
  neu.classList.remove("leuchtet"); void neu.offsetWidth; neu.classList.add("leuchtet");
  const weg = e => { if (e.target === neu && e.animationName === "leuchten") { neu.classList.remove("leuchtet"); neu.removeEventListener("animationend", weg); } };
  neu.addEventListener("animationend", weg);
}
// Höhe weich von „von“ auf die jetzige bringen; der Inhalt wird so lange am Rand abgeschnitten
function hoeheGleiten(e, von) {
  const bis = e.getBoundingClientRect().height;
  if (!von || Math.abs(bis - von) < 2) return;
  e.style.overflow = "hidden";
  const a = e.animate([{ height: von + "px" }, { height: bis + "px" }], { duration: 300, easing: "cubic-bezier(.3,.75,.25,1)" });
  a.onfinish = a.oncancel = () => { e.style.overflow = ""; };
}
// Die beim Neuzeichnen gehaltene Mindesthöhe der Ansicht freigeben. Ist die Seite kürzer geworden (z. B. „Doch behalten“ ganz unten),
// rückte sie sonst auf einen Schlag nach. Seit 0.46 wie beim Klappen (hoeheNachlassen): Der leere Platz unten verschwindet erst beim
// Hochscrollen, nichts auf dem Bildschirm bewegt sich (vorher schrumpfte die Seite weich, und der Inhalt rutschte trotzdem nach unten).
export function mindestHoeheFrei(box) {
  const rahmen = document.getElementById("rahmen");
  if (!parseFloat(box.style.minHeight)) return;
  if (!rahmen) { box.style.minHeight = ""; return; }
  if (halt?.box !== box || halt?.rahmen !== rahmen) { halt?.rahmen.removeEventListener("scroll", hoeheNachlassen); halt = { box, rahmen }; rahmen.addEventListener("scroll", hoeheNachlassen, { passive: true }); }
  hoeheNachlassen();
}
/* ---------- 7. Nach unten ziehen zum Aktualisieren (seit 0.41, Wunsch iPhone-Test: „einfach fürs Gefühl“) ----------
   Ganz oben weiter nach unten ziehen: Ein Kreis mit ↻ erscheint und dreht sich mit; ab ZIEHEN_GENUG Pixeln wird er rosé, und Loslassen
   heißt „aktualisieren“ (aktualisieren() von schrank.js: auf der Startseite die App neu laden, sonst die Ansicht neu zeichnen).
   Seit 0.42 (iPhone-Test: der Kreis lag über „Outfit-Helfer“): Er sitzt nur im freien Platz, den das iPhone beim Ziehen über dem Inhalt
   aufmacht (der Inhalt rutscht dabei nach unten, scrollTop wird negativ), erst wenn er dort hineinpasst, und beim Loslassen gleitet er
   sofort nach oben weg, statt stehen zu bleiben, während die Seite zurückspringt.
   Nicht beim Tippen in ein Feld und nicht, solange die Seite gesperrt ist (z. B. großes Foto, Tour). Passive Zuhörer: Das Scrollen
   selbst bleibt unberührt. */
const ZIEHEN_GENUG = 70, KREIS = 38;
export function ziehenEinrichten(rahmen, aktualisieren) {
  const kreis = el0("div", "zieh-kreis"), zeichen = el0("span", "zieh-zeichen");
  zeichen.textContent = "↻"; kreis.append(zeichen); kreis.setAttribute("aria-hidden", "true");
  document.body.append(kreis);
  let start = null, weit = 0, laeuft = false, oben = 0;
  // oben = Abstand vom Rand des Rahmens bis zum Inhalt in Ruhe (Platz unter der Uhrzeit), beim Antippen gemessen
  const randOben = () => { const m = rahmen.firstElementChild; return m ? Math.max(0, m.getBoundingClientRect().top - rahmen.getBoundingClientRect().top + rahmen.scrollTop) : 0; };
  const uhr = () => parseFloat(getComputedStyle(document.body, "::before").height) || 0;
  const zeigen = w => {
    // Freier Platz: was das iPhone aufzieht; ohne dieses Nachfedern (z. B. andere Handys) ein ruhiger Ersatz aus dem Fingerweg
    const frei = Math.max(0, -rahmen.scrollTop) || (w > 0 ? w * 0.5 : 0);
    const band = oben - uhr() + frei; // Höhe zwischen Uhrzeit-Streifen und Inhalt
    const passt = Math.max(0, Math.min(1, (band - KREIS - 6) / 14));
    kreis.style.transform = `translateY(${Math.max(0, (band - KREIS) / 2)}px)`; kreis.style.opacity = String(passt);
    zeichen.style.transform = `rotate(${Math.round(w * 3)}deg)`; kreis.classList.toggle("genug", w >= ZIEHEN_GENUG);
  };
  const weg = () => { kreis.classList.remove("zieht"); kreis.style.transform = "translateY(-20px)"; kreis.style.opacity = "0"; setTimeout(() => kreis.classList.remove("genug"), 250); };
  const gesperrt = () => laeuft || document.body.classList.contains("ohne-scroll") || document.querySelector(".tour")
    || !!document.activeElement?.matches?.("input:not([type=checkbox]):not([type=radio]), textarea, select");
  rahmen.addEventListener("touchstart", e => {
    start = rahmen.scrollTop <= 0 && e.touches.length === 1 && !gesperrt() ? e.touches[0].clientY : null; weit = 0;
    if (start !== null) oben = randOben();
  }, { passive: true });
  rahmen.addEventListener("touchmove", e => {
    if (start === null) return;
    weit = e.touches[0].clientY - start;
    if (weit <= 0 || rahmen.scrollTop > 0) { if (weit < -5) start = null; zeigen(0); return; }
    kreis.classList.add("zieht"); zeigen(weit);
  }, { passive: true });
  rahmen.addEventListener("touchend", async () => {
    if (start === null) return;
    start = null;
    const genug = weit >= ZIEHEN_GENUG;
    weg(); // gleitet sofort mit der Seite nach oben weg
    if (!genug) return;
    laeuft = true;
    try { await aktualisieren(); } catch (e) { console.error(e); }
    laeuft = false;
  }, { passive: true });
}const el0 = (tag, klasse) => { const e = document.createElement(tag); e.className = klasse; return e; };
// Inhalt eines Bereichs austauschen und die Höhe weich mitgehen lassen
export function weichAendern(e, aendern) {
  const von = e.isConnected ? e.getBoundingClientRect().height : 0;
  aendern();
  if (von && e.isConnected && !ruhig()) hoeheGleiten(e, von);
}
