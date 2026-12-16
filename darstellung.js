// Hell oder dunkel (seit 0.50, iPhone-Test 13.12.2026: „Die App ist so dunkel und düster und sieht dadurch eher altmodisch aus“).
// Vorher folgte die App immer dem Dunkelmodus des iPhones. Jetzt wählt man unten auf der Startseite: „Hell“ (Standard), „Dunkel“
// oder „Wie iPhone“. Gemerkt auf diesem Gerät (localStorage „darstellung“, nur Anzeige, nicht in der Sicherung).
// Ein normales Skript im Kopf der Seite (kein Modul): So steht die Farbe fest, bevor die Seite zum ersten Mal gezeichnet wird,
// sonst blitzte sie kurz in der falschen Farbe auf. Die Farben selbst stehen in app.css (data-theme an <html>).
(() => {
  const SCHLUESSEL = "darstellung", WERTE = [["hell", "☀️ Hell"], ["dunkel", "🌙 Dunkel"], ["auto", "📱 Wie iPhone"]];
  const GRUND = { hell: "#f7e4e3", dunkel: "#1c1514" }; // wie --bg in app.css, für die Leiste oben (theme-color)
  const systemDunkel = matchMedia("(prefers-color-scheme: dark)");
  const lesen = () => { try { const v = localStorage.getItem(SCHLUESSEL); return WERTE.some(([w]) => w === v) ? v : "hell"; } catch { return "hell"; } };
  function anwenden(v) {
    document.documentElement.dataset.theme = v === "dunkel" ? "dark" : v === "auto" ? "auto" : "light";
    const farbe = GRUND[v === "auto" ? (systemDunkel.matches ? "dunkel" : "hell") : v];
    for (const m of document.querySelectorAll('meta[name="theme-color"]')) m.content = farbe;
  }
  anwenden(lesen());
  systemDunkel.addEventListener?.("change", () => anwenden(lesen()));

  // Drei Knöpfe ganz unten auf der Startseite (#darstellung)
  function knoepfe() {
    const box = document.getElementById("darstellung");
    if (!box) return;
    const titel = document.createElement("span");
    titel.className = "darstellung-titel"; titel.textContent = "Darstellung";
    const reihe = document.createElement("div");
    reihe.className = "chips"; reihe.setAttribute("role", "group"); reihe.setAttribute("aria-label", "Darstellung");
    const knopf = new Map();
    const zeigen = () => { const jetzt = lesen(); for (const [w, b] of knopf) b.setAttribute("aria-pressed", String(w === jetzt)); };
    for (const [w, text] of WERTE) {
      const b = document.createElement("button");
      b.type = "button"; b.className = "chip"; b.textContent = text;
      b.onclick = () => { try { localStorage.setItem(SCHLUESSEL, w); } catch { /* nur nicht gemerkt */ } anwenden(w); zeigen(); };
      knopf.set(w, b); reihe.append(b);
    }
    box.replaceChildren(titel, reihe);
    zeigen();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", knoepfe); else knoepfe();
})();
