// Einheitliche Symbole für die großen Knöpfe auf der Startseite (seit 0.45, Nutzertest 09.12.2026: vorher Strich-Zeichen und bunte
// Emojis gemischt, z. B. ＋ ✦ 🔍 ✈ und ＋ ✎ 📦 €). Alle gleich gezeichnet: Linien in der Schriftfarbe des Knopfs (currentColor),
// 24 × 24, runde Enden. Selbst gezeichnet, keine fremde Symbol-Sammlung.
const NS = "http://www.w3.org/2000/svg";
// Je Symbol: Linien (d) und gefüllte Punkte ([x, y, r])
const ZEICHEN = {
  plus: { d: ["M12 5v14", "M5 12h14"] },
  funkeln: { d: ["M12 3.5l1.9 5.6 5.6 1.9-5.6 1.9L12 18.5l-1.9-5.6L4.5 11l5.6-1.9z", "M18.5 16.5l.7 2 2 .7-2 .7-.7 2-.7-2-2-.7 2-.7z"] },
  lupe: { d: ["M10.5 4.5a6 6 0 1 1 0 12a6 6 0 0 1 0-12z", "M15 15l5 5"] },
  flugzeug: { d: ["M12 2.5c.8 0 1.4 1.1 1.4 2.4V9l7.1 4.2v2l-7.1-2.1v4.3l2.1 1.6v1.6L12 19.8l-3.5.8V19l2.1-1.6v-4.3l-7.1 2.1v-2L10.6 9V4.9c0-1.3.6-2.4 1.4-2.4z"] },
  tasche: { d: ["M5.5 8h13l-1 12h-11z", "M9 8V6.5a3 3 0 0 1 6 0V8"] },
  kiste: { d: ["M3.5 7.5L12 3.5l8.5 4v9L12 20.5l-8.5-4z", "M3.5 7.5L12 11.5l8.5-4", "M12 11.5v9"] },
  euro: { d: ["M17.5 7.2A6 6 0 1 0 17.5 16.8", "M4.5 10.2h8.5", "M4.5 13.8h8.5"] }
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
