// Einheitliche Symbole für die großen Knöpfe auf der Startseite (seit 0.45, Nutzertest 09.12.2026: vorher Strich-Zeichen und bunte
// Emojis gemischt, z. B. ＋ ✦ 🔍 ✈ und ＋ ✎ 📦 €). Alle gleich gezeichnet: Linien in der Schriftfarbe des Knopfs (currentColor),
// 24 × 24, runde Enden. Selbst gezeichnet, keine fremde Symbol-Sammlung. Seit 0.51 auch auf der Seite der Reise (koffer.js).
const NS = "http://www.w3.org/2000/svg";
// Je Symbol: Linien (d) und gefüllte Punkte ([x, y, r])
const ZEICHEN = {
  plus: { d: ["M12 5v14", "M5 12h14"] },
  funkeln: { d: ["M12 3.5l1.9 5.6 5.6 1.9-5.6 1.9L12 18.5l-1.9-5.6L4.5 11l5.6-1.9z", "M18.5 16.5l.7 2 2 .7-2 .7-.7 2-.7-2-2-.7 2-.7z"] },
  lupe: { d: ["M10.5 4.5a6 6 0 1 1 0 12a6 6 0 0 1 0-12z", "M15 15l5 5"] },
  flugzeug: { d: ["M12 2.5c.8 0 1.4 1.1 1.4 2.4V9l7.1 4.2v2l-7.1-2.1v4.3l2.1 1.6v1.6L12 19.8l-3.5.8V19l2.1-1.6v-4.3l-7.1 2.1v-2L10.6 9V4.9c0-1.3.6-2.4 1.4-2.4z"] },
  tasche: { d: ["M5.5 8h13l-1 12h-11z", "M9 8V6.5a3 3 0 0 1 6 0V8"] },
  kiste: { d: ["M3.5 7.5L12 3.5l8.5 4v9L12 20.5l-8.5-4z", "M3.5 7.5L12 11.5l8.5-4", "M12 11.5v9"] },
  euro: { d: ["M17.5 7.2A6 6 0 1 0 17.5 16.8", "M4.5 10.2h8.5", "M4.5 13.8h8.5"] },
  // Seit 0.51 für die Seite der Reise (iPhone-Test 16.12.2026: „Die Seite sieht irgendwie hässlich aus“ – vorher bunte Emojis
  // 🧳 👗 🧴 ✅ 📍 💬 ⚙️ in großen leeren Kacheln). Punkte sind kurze Linien (h.01), die runden Enden machen sie rund.
  koffer: { d: ["M5.5 8h13a1.5 1.5 0 0 1 1.5 1.5V18a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18V9.5A1.5 1.5 0 0 1 5.5 8z", "M9.5 8V5.5a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1V8", "M8.5 8v11.5", "M15.5 8v11.5"] },
  buegel: { d: ["M10.2 5.6a1.8 1.8 0 1 1 2.6 1.6c-.5.3-.8.7-.8 1.2V9", "M12 9l-8.4 6.2a1 1 0 0 0 .6 1.8h15.6a1 1 0 0 0 .6-1.8z"] },
  flasche: { d: ["M8.5 11a2.5 2.5 0 0 1 2.5-2.5h2a2.5 2.5 0 0 1 2.5 2.5v8a1.5 1.5 0 0 1-1.5 1.5h-4A1.5 1.5 0 0 1 8.5 19z", "M10.5 8.5v-2h3v2", "M12 6.5V3.5h3.5"] },
  haken: { d: ["M6 4.5h12a1.5 1.5 0 0 1 1.5 1.5v12a1.5 1.5 0 0 1-1.5 1.5H6A1.5 1.5 0 0 1 4.5 18V6A1.5 1.5 0 0 1 6 4.5z", "M8.5 12.2l2.4 2.4 4.6-5"] },
  nadel: { d: ["M12 21c-.4 0-6.5-5.6-6.5-10.5a6.5 6.5 0 0 1 13 0C18.5 15.4 12.4 21 12 21z", "M12 8a2.5 2.5 0 1 1 0 5a2.5 2.5 0 0 1 0-5z"] },
  blase: { d: ["M6 5h12a2 2 0 0 1 2 2v7.5a2 2 0 0 1-2 2h-6.5L7.5 20v-3.5H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z", "M8.5 10.8h.01", "M12 10.8h.01", "M15.5 10.8h.01"] },
  wolke: { d: ["M7.5 18.5a4 4 0 0 1-.6-7.95A5.5 5.5 0 0 1 17.4 9.6a4.5 4.5 0 0 1-.4 8.9z"] },
  kamera: { d: ["M4.5 8.5a1.5 1.5 0 0 1 1.5-1.5h2.2l1.3-2h5l1.3 2H18a1.5 1.5 0 0 1 1.5 1.5V17a1.5 1.5 0 0 1-1.5 1.5H6A1.5 1.5 0 0 1 4.5 17z", "M12 9.5a3 3 0 1 1 0 6a3 3 0 0 1 0-6z"] }
};
export function zeichen(name) {
  const z = ZEICHEN[name], s = document.createElementNS(NS, "svg");
  for (const [k, v] of [["viewBox", "0 0 24 24"], ["fill", "none"], ["stroke", "currentColor"], ["stroke-width", "1.8"], ["stroke-linecap", "round"], ["stroke-linejoin", "round"], ["aria-hidden", "true"], ["class", "zeichen"]]) s.setAttribute(k, v);
  for (const d of z?.d || []) { const p = document.createElementNS(NS, "path"); p.setAttribute("d", d); s.append(p); }
  return s;
}
// Knöpfe aus index.html: <span class="sym" data-zeichen="lupe">🔍</span> → das Zeichen ersetzt den Ersatz-Text
export function zeichenEinsetzen(wurzel = document) {
  for (const s of wurzel.querySelectorAll(".sym[data-zeichen]")) if (ZEICHEN[s.dataset.zeichen]) s.replaceChildren(zeichen(s.dataset.zeichen));
}
