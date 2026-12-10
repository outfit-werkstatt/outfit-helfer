// Kleidung hinzufügen → KI erkennt → mit einem Tippen korrigieren → mit fester Nummer speichern (Etappe 1a).
// Ansehen und Ordnen des Kleiderschranks steht in schrank.js (Etappe 1b), gemeinsame Bausteine in ui.js.
// Sicherheitsregel: Texte immer per textContent/DOM einsetzen, nie per innerHTML (gilt besonders für Eingetipptes).
// ?v= bei jeder Änderung von ki.js/speicher.js/ui.js hochzählen – in ALLEN Dateien gleich (und in index.html den von app.js/app.css),
// sonst nimmt das Handy die alte Datei aus seinem Zwischenspeicher
import { loadAI, recognize, loadImage, alsJpg, AERMEL_FEST } from "./ki.js?v=9";
import { addItem, allItems, askPersist, nrText, getFolders, getStil, entwurfSpeichern, entwurfAendern, entwurfLoeschen, entwurfIds, entwurfLaden } from "./speicher.js?v=12";
import { $, el, fill, toast, fehlerToast, fehlerText, choice, field, angabenFelder, angabenVon, beschreibung, customReady, zeigeGross, infoKnoepfeVerbinden, mobil, laeuftLange, saisonVorschlag } from "./ui.js?v=22";
import { refresh, initSchrank, zeigeBereich } from "./schrank.js?v=66";
import { kiStartRegistrieren, kiMelden } from "./ki-start.js?v=2";
import { bewegungEinrichten } from "./bewegung.js?v=5";
import { zeichenEinsetzen } from "./zeichen.js?v=1";

// Nicht in fremde Seiten einbetten lassen (frame-ancestors geht per Meta-Tag nicht)
if (window.top !== window.self) { document.body.textContent = ""; throw new Error("eingebettet"); }
// Drück-Effekt, weiches Aufklappen, Pop beim Antippen (seit 0.37, bewegung.js)
bewegungEinrichten();
zeichenEinsetzen(); // einheitliche Symbole auf den großen Knöpfen (seit 0.45)

/* ---------- Fortschritt „Fotos erkannt: 3 von 10“ und „Alle speichern“ ---------- */
let total = 0, finished = 0;
const karten = new Map(); // fertig erkannte Karten → { bereit(), speichern() }
function updateProgress() {
  const open = $("pruefen").querySelectorAll(".check").length;
  // „Alle speichern“ lohnt sich ab 2 Karten, die gespeichert werden können (Art gewählt, nicht schon beim Speichern)
  const bereit = [...karten.values()].filter(k => k.bereit()).length, doppelt = [...karten.values()].filter(k => k.doppelt()).length;
  $("alleBox").hidden = bereit < 2;
  $("alleSpeichern").textContent = finished < total ? `Die ${bereit} fertigen speichern` : `Alle ${bereit} speichern`;
  $("alleDoppelt").hidden = !doppelt;
  $("alleDoppelt").textContent = `${doppelt === 1 ? "1 Foto" : doppelt + " Fotos"} mit „Vielleicht doppelt“ ${doppelt === 1 ? "wird" : "werden"} ausgelassen – bitte einzeln ansehen.`;
  if (total && finished >= total && !open) total = finished = 0;
  wachPruefen(); warteBox();
  $("fortschritt").hidden = !total;
  // Alles erkannt: Der Kasten klebt nicht mehr oben (Nutzertest 09.12.2026: er verdeckte Foto und Titel der Karte darunter)
  $("fortschritt").classList.toggle("fertig", !!total && finished >= total);
  $("fortschrittHinweis").hidden = total < 2;
  if (!total) return;
  $("fortschrittBar").style.width = (100 * finished / total).toFixed(0) + "%";
  $("fortschrittText").textContent = finished < total ? `Fotos erkannt: ${finished} von ${total} …`
    : total === 1 ? "Foto erkannt. Bitte prüfen und speichern."
    : `Alle ${total} Fotos erkannt. Noch ${open} zum Prüfen und Speichern.`;
}

/* ---------- Doppelte Fotos ----------
   Zwei Prüfungen: genau dieselbe Datei (Fingerabdruck SHA-256 der Original-Datei, sicher) oder ein sehr ähnliches Foto
   (Bild-Vektor der KI, Ähnlichkeit ab GRENZE). Verglichen wird mit allen gespeicherten Teilen (auch im Papierkorb) und mit
   den Karten, die schon offen sind. Die App entscheidet nie selbst, sie weist nur darauf hin. */
// Gemessen 29.10.2026 (47 Fotos): verschiedene Teile höchstens 0,959 (zwei schwarze Schlaghosen), dasselbe Foto neu gespeichert,
// zugeschnitten oder leicht verändert mindestens 0,970. Ein NEUES Foto vom selben Teil lässt sich davon nicht sicher unterscheiden.
const GRENZE = 0.965;
const offene = new Map(); // Karte → { vektor, hash, titel(), url }
const dot = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };
async function fingerabdruck(file) {
  try { return [...new Uint8Array(await crypto.subtle.digest("SHA-256", await file.arrayBuffer()))].map(b => b.toString(16).padStart(2, "0")).join(""); }
  catch { return null; }
}
// Liefert das ähnlichste Teil oder die ähnlichste offene Karte über der Grenze (oder null). selbst = diese Karte nicht mitzählen
async function findeDoppelt(vektor, hash, selbst = null) {
  let best = null;
  const pruefe = (v, h, quelle) => {
    if (!v && !h) return; // Teile von vor Version 0.7 haben keine Prüfdaten
    const gleich = !!hash && h === hash, sim = gleich ? 1 : v?.length === vektor.length ? dot(v, vektor) : 0;
    if ((gleich || sim >= GRENZE) && (!best || sim > best.sim)) best = { ...quelle, gleich, sim };
  };
  for (const t of await allItems()) pruefe(t.vektor, t.hash, { teil: t });
  for (const [k, x] of offene) if (k !== selbst) pruefe(x.vektor, x.hash, { karte: x });
  return best;
}

/* ---------- Entwürfe ----------
   Jedes ausgewählte Foto wird sofort als Entwurf gespeichert (erst das Original, nach der Erkennung verkleinert mit dem
   Ergebnis der KI und dem, was angetippt ist). Schließt das iPhone die App, z. B. weil der Speicher knapp wird, kommen
   beim nächsten Öffnen alle Karten wieder: erkannte sofort, wartende werden weiter erkannt. Fehler beim Zwischenspeichern
   halten nichts auf, dann fehlt eben nur der Schutz. */
let naechsteId = Date.now() * 1000, ablagen = 0;
const ablegen = (() => { let kette = Promise.resolve(); // Originale nacheinander schreiben, sonst liegen 40 Fotos gleichzeitig im Speicher
  return (id, file) => { ablagen++;
    return kette = kette.then(() => entwurfSpeichern({ id, datei: file, dateiTyp: file.type }))
      .catch(e => console.error("Entwurf nicht gespeichert", e)).finally(() => { ablagen--; }); };
})();

/* ---------- Bildschirm wach halten ----------
   Solange die KI lädt oder Fotos erkannt werden, soll das iPhone nicht von selbst sperren (gesperrt pausiert alles).
   Geht in Safari ab iOS 16.4, in der Home-Bildschirm-App erst ab iOS 18.4; sonst passiert einfach nichts.
   Das Handy gibt die Sperre beim Verlassen der App selbst frei, beim Zurückkommen wird sie neu angefordert. */
let wachSperre = null, wachAnfrage = false, wachAbgelehnt = false; // abgelehnt: erst nach dem Zurückkommen in die App neu fragen
// Seit 0.25 auch, während eine Sicherung erstellt oder geladen wird (laeuftLange, siehe ui.js)
const wachNoetig = () => aiState === "lädt" || finished < total || laeuftLange();
async function wachPruefen() {
  if (wachAnfrage) return;
  if (wachNoetig() && !wachSperre && !wachAbgelehnt && document.visibilityState === "visible" && navigator.wakeLock) {
    wachAnfrage = true;
    try { const s = await navigator.wakeLock.request("screen"); wachSperre = s; s.addEventListener("release", () => { if (wachSperre === s) wachSperre = null; }); }
    catch (e) { wachAbgelehnt = true; console.warn("Bildschirm wach halten geht nicht:", e?.message || e); }
    wachAnfrage = false;
    if (!wachNoetig()) wachPruefen(); // inzwischen fertig geworden → gleich wieder freigeben
  } else if (!wachNoetig() && wachSperre) { const s = wachSperre; wachSperre = null; s.release().catch(() => {}); }
}
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") wachAbgelehnt = false; wachPruefen(); });
document.addEventListener("wach-pruefen", () => wachPruefen());

/* ---------- Prüfen-Karte für ein Foto ----------
   e = Entwurf: { id, datei } zum Erkennen, oder ein schon erkannter Entwurf { id, hash, foto, vorschau, r, wahl, ordner, doppeltOk } */
async function addPhoto(e, card) {
  await customReady;
  // Änderungen und Löschen erst, wenn der Entwurf selbst fertig geschrieben ist (sonst käme er hinterher wieder)
  let erstSicherung = Promise.resolve(e.gesichert);
  try {
    // Entwurf vom letzten Mal: erst jetzt aus dem Speicher holen, einer nach dem anderen (seit 0.25, siehe entwurfIds)
    if (e.laden) {
      const geladen = await entwurfLaden(e.id);
      if (!geladen) { card.remove(); return; } // inzwischen weg
      e = geladen;
    }
    if (!e.r) {
      card.replaceChildren(el("div", { class: "wait" }, aiState === "bereit" ? "wird erkannt …" : "wartet, bis die KI bereit ist …"));
      await kiBereit;
      card.replaceChildren(el("div", { class: "wait" }, "wird erkannt …"));
      const file = e.datei, hash = await fingerabdruck(file);
      const img = await loadImage(file);
      let r, foto, vorschau;
      try {
        r = await recognize(img);
        // Gespeichert wird das Foto verkleinert (ca. 1200 px) und eine kleine Vorschau (freigestellt, wenn das geklappt hat)
        foto = await alsJpg(img, 1200);
        vorschau = await alsJpg(r.cut || img, 400);
      } finally { r?.cut?.close(); URL.revokeObjectURL(img.src); }
      const { cut, ...ergebnis } = r; // das ausgeschnittene Bild steckt schon in der Vorschau
      // Erkannt: Original im Entwurf durch das verkleinerte Foto ersetzen (erst wenn das Original fertig geschrieben ist)
      const neu = { id: e.id, hash, foto, vorschau, r: ergebnis, wahl: null, ordner: [], doppeltOk: false };
      erstSicherung = erstSicherung.then(() => entwurfSpeichern(neu)).catch(x => console.error("Entwurf nicht gespeichert", x));
      e = neu;
    }
    const { r, hash, foto, vorschau } = e;
    const vorschauUrl = URL.createObjectURL(vorschau);
    const doppelt = e.doppeltOk ? null : await findeDoppelt(r.vektor, hash);

    // Mit „Kombinationen für: Herren“ (Mein Stil) heißt eine erkannte „Bluse“ gleich „Hemd“ (Nutzertest 09.12.2026: gestreiftes Herrenhemd als Bluse)
    const herren = (await getStil().catch(() => null))?.mode === "Herren";
    const artName = l => herren && l === "Bluse" ? "Hemd" : l;
    const top = (list, n) => list.slice(0, n).map(c => c.label);
    const vorschlag = {
      art: { options: [...new Set(top(r.art, 3).map(artName))], selected: [artName(r.art[0].label)] },
      // Farbe: bis zu 2; die zweite nur vorwählen, wenn die KI sie für ähnlich wahrscheinlich hält (wie in der Testseite)
      farbe: { options: top(r.farbe, 5), selected: [r.farbe[0].label, ...r.farbe.slice(1, 2).filter(c => c.score >= 0.2).map(c => c.label)] },
      muster: { options: r.muster.map(c => c.label), selected: [r.muster[0].label] },
      // Material: KI wählt nichts vor (zu unsicher), wahrscheinlichste zuerst
      material: { options: top(r.material, 5), selected: [], note: "Bitte selbst antippen – die KI ist hier unsicher. Das Wahrscheinlichste steht vorn." },
      // Ärmel und Hosenschnitt: gemessen zuverlässig → vorwählen. Bei Arten mit immer gleichen Ärmeln (T-Shirt kurz, Weste ärmellos)
      // gilt das statt der Schätzung (seit 18.11.2026: eine Weste auf dem Bügel hielt die KI sonst für langärmlig).
      aermel: { selected: [Object.hasOwn(AERMEL_FEST, r.art[0].label) ? AERMEL_FEST[r.art[0].label] : r.aermel[0].label] }, schnitt: { selected: [r.schnitt[0].label] },
      // Weitere Merkmale ohne KI-Vorwahl; nur die Saison wird nach Art und Material vorgeschlagen
      saisonAuto: true
    };
    // Wiederhergestellte Karte: dieselben Knöpfe wie nach der Erkennung, angetippt ist, was sie schon gewählt hatte
    const w = e.wahl, gewesen = w && angabenVon(w), mitAuswahl = (k, sel) => ({ ...vorschlag[k], selected: sel });
    // Saison folgt weiter Art und Material, solange sie noch der Vorschlag ist (seit 0.33, Durchsicht 04.11.2026: angabenVon hielt eine
    // vorgeschlagene Saison für selbst gewählt, und nach dem Wiederherstellen änderte sie sich beim Wechsel der Art nicht mehr)
    const saisonNochVorschlag = w && (!w.saison?.length || JSON.stringify(w.saison) === JSON.stringify(saisonVorschlag(w.art, w.gruppe, w.material)));
    const form = angabenFelder(w ? { ...gewesen, mehrOffen: false, saisonAuto: saisonNochVorschlag,
      art: mitAuswahl("art", w.art ? [w.art] : []), farbe: mitAuswahl("farbe", gewesen.farbe.selected),
      muster: mitAuswahl("muster", gewesen.muster.selected), material: mitAuswahl("material", gewesen.material.selected),
      // ausgeblendet (z. B. Ärmel bei einer Hose) war nichts gewählt → wieder der Vorschlag der KI, falls die Art noch wechselt
      aermel: w.aermel ? gewesen.aermel : vorschlag.aermel, schnitt: w.schnitt ? gewesen.schnitt : vorschlag.schnitt
    } : vorschlag, () => update());
    // Eigene Ordner gleich mit auswählen (freiwillig); in „Mein Kleiderschrank“ ist jedes Teil sowieso.
    // Werden Ordner angelegt, umbenannt oder gelöscht, während die Karte offen ist, baut sich die Auswahl neu auf (Gewähltes bleibt).
    let folders = [], ordner = null;
    const ordnerBox = el("div");
    const gewaehlteOrdner = () => ordner ? folders.filter(f => ordner.get().includes(f.name)).map(f => f.id) : [];
    async function baueOrdner() {
      const vorher = gewaehlteOrdner();
      folders = await getFolders();
      ordner = folders.length ? choice({ options: folders.map(f => f.name), selected: folders.filter(f => vorher.includes(f.id)).map(f => f.name), max: 0 }) : null;
      fill(ordnerBox, ordner ? field("Ordner", "freiwillig – in „Mein Kleiderschrank“ ist es sowieso", ordner.el) : null);
    }
    await baueOrdner();
    if (ordner && e.ordner?.length) ordner.set(folders.filter(f => e.ordner.includes(f.id)).map(f => f.name));
    const onOrdner = () => baueOrdner().catch(e => console.error(e));
    document.addEventListener("ordner-geaendert", onOrdner);
    const titel = el("div", { class: "titel" });

    let speichert = false;
    const save = el("button", { type: "button", class: "btn primary" }, "Speichern");
    // Zweiter Knopf oben neben dem Foto (seit 0.45, Nutzertest 09.12.2026: eine Karte ist 1,5 Bildschirme lang, „Speichern“ stand nur unten)
    const saveOben = el("button", { type: "button", class: "btn primary klein speichern-oben" }, "✓ Speichern");
    saveOben.onclick = () => save.click();
    const drop = el("button", { type: "button", class: "btn" }, "Verwerfen");
    function update() {
      const { art, farben } = form.get();
      titel.textContent = art ? `${art}${farben.length ? ", " + farben.join(" / ").toLowerCase() : ""}` : "Bitte Art wählen";
      save.disabled = saveOben.disabled = !art || speichert;
      updateProgress();
    }
    // „Vielleicht doppelt“: Hinweis mit dem Foto des anderen Teils. „Alle speichern“ lässt die Karte aus,
    // bis sie verworfen oder mit „Ist ein anderes Teil“ bestätigt wird.
    // Wird die andere Karte gespeichert oder verworfen, prüft diese Karte neu (seit 0.21, Durchsicht 04.11.2026): Sonst stand
    // noch „siehe … weiter oben“ da, obwohl es die Karte nicht mehr gab. Gespeichert → „schon gespeichert: Nr. …“, verworfen → weg.
    let doppeltOffen = false, doppeltUrl = null, doppeltKarte = null, bestaetigt = false, merkTimer = null, weg = false;
    const doppeltPlatz = el("div");
    function zeigeDoppelt(d) {
      if (doppeltUrl) { URL.revokeObjectURL(doppeltUrl); doppeltUrl = null; }
      doppeltOffen = !!d; doppeltKarte = d?.karte || null;
      if (!d) { doppeltPlatz.replaceChildren(); return; }
      doppeltUrl = d.teil ? URL.createObjectURL(d.teil.vorschau) : null;
      const wer = d.teil ? `Nr. ${nrText(d.teil.nr)} – ${beschreibung(d.teil)}${d.teil.geloescht ? " (liegt im Papierkorb)" : d.teil.verkauf === "verkauft" ? " (schon verkauft)" : ""}`
        : `„${d.karte.titel()}“ weiter oben`;
      const text = d.gleich ? (d.teil ? `Dieses Foto ist schon gespeichert: ${wer}.` : `Dieses Foto ist zweimal ausgewählt, siehe ${wer}.`)
        : `Sieht aus wie ${wer}. Ist es dasselbe Teil?`;
      const behalten = el("button", { type: "button", class: "btn klein" }, "Ist ein anderes Teil – behalten");
      behalten.onclick = () => { bestaetigt = true; zeigeDoppelt(null); updateProgress(); merken(); };
      doppeltPlatz.replaceChildren(el("div", { class: "doppelt" }, el("img", { src: doppeltUrl || d.karte.url, alt: "" }),
        el("div", {}, el("strong", {}, "⚠️ Vielleicht doppelt"), el("div", {}, text),
          el("div", { class: "note" }, "Wenn ja: unten „Verwerfen“."), behalten)));
    }
    zeigeDoppelt(doppelt);
    const neuPruefen = async () => {
      if (bestaetigt || weg) return;
      try { const d = await findeDoppelt(r.vektor, hash, card); if (!bestaetigt && !weg) { zeigeDoppelt(d); updateProgress(); merken(); } }
      catch (x) { console.error(x); }
    };
    offene.set(card, { vektor: r.vektor, hash, titel: () => titel.textContent, url: vorschauUrl, verweis: () => doppeltKarte, neuPruefen });
    // Was angetippt ist, kurz nach jeder Änderung im Entwurf merken (Klicks, Auswahlfelder und die Notiz landen alle hier)
    function merken() {
      clearTimeout(merkTimer);
      merkTimer = setTimeout(() => {
        if (weg) return;
        const felder = { wahl: form.get(), ordner: gewaehlteOrdner(), doppeltOk: !doppeltOffen };
        erstSicherung.then(() => weg || entwurfAendern(e.id, felder)).catch(x => console.error("Entwurf nicht gespeichert", x));
      }, 400);
    }
    for (const ereignis of ["click", "change", "input"]) card.addEventListener(ereignis, merken);
    const removeCard = () => {
      weg = true; clearTimeout(merkTimer);
      const ich = offene.get(card);
      karten.delete(card); offene.delete(card); document.removeEventListener("ordner-geaendert", onOrdner);
      URL.revokeObjectURL(vorschauUrl); if (doppeltUrl) URL.revokeObjectURL(doppeltUrl);
      form.dispose(); card.remove(); updateProgress();
      // Karten, die auf diese Karte als „Vielleicht doppelt“ verwiesen haben, prüfen neu (das Teil ist jetzt gespeichert oder weg)
      for (const x of offene.values()) if (x.verweis() === ich) x.neuPruefen();
    };
    // Speichert die Karte so, wie sie gerade angetippt ist; gibt die neue Nummer zurück (bei Fehler bleibt die Karte stehen)
    async function speichern() {
      speichert = true; update();
      try {
        const da = new Set((await getFolders()).map(f => f.id)); // nur Ordner, die es jetzt noch gibt
        const nr = await addItem({
          foto, vorschau, ...form.get(),
          ordner: gewaehlteOrdner().filter(id => da.has(id)),
          // Für die Doppel-Prüfung bei späteren Fotos
          hash, vektor: r.vektor,
          // Was die KI ursprünglich meinte, damit wir später sehen, wie oft korrigiert wurde
          ki: { art: r.art[0].label, farbe: r.farbe[0].label, muster: r.muster[0].label, material: r.material[0].label, aermel: r.aermel[0].label, schnitt: r.schnitt[0].label }
        }, e.id); // der Entwurf verschwindet im selben Schritt, so kann ein Teil nie doppelt entstehen
        removeCard();
        return nr;
      } catch (e) { speichert = false; update(); throw e; }
    }
    save.onclick = async () => {
      try { const nr = await speichern(); toast(`Gespeichert als Nr. ${nrText(nr)}`); nachSpeichern(); }
      catch (e) { fehlerToast("Speichern hat nicht geklappt", e); console.error(e); }
    };
    drop.onclick = () => {
      if (!confirm("Dieses Foto verwerfen?\n\nEs wird nicht gespeichert.")) return;
      removeCard(); erstSicherung.then(() => entwurfLoeschen(e.id)).catch(x => console.error(x));
    };
    karten.set(card, { bereit: () => !speichert && !!form.get().art && !doppeltOffen, doppelt: () => doppeltOffen, speichern });

    // Vorschau antippen → ganzes Foto groß (nicht das ausgeschnittene, damit man Details sieht)
    const lupe = el("button", { type: "button", class: "lupe", "aria-label": "Foto groß anzeigen" }, el("img", { src: vorschauUrl, alt: "" }), el("span", {}, "🔍"));
    lupe.onclick = () => { const u = URL.createObjectURL(foto); zeigeGross(u, "", () => URL.revokeObjectURL(u)); };
    fill(card,
      el("div", { class: "top" }, lupe, titel, saveOben),
      doppeltPlatz,
      ...form.elements,
      ordnerBox,
      el("div", { class: "actions" }, drop, save)
    );
    update();
  } catch (x) {
    karten.delete(card); offene.delete(card);
    const entfernen = () => { card.remove(); updateProgress(); erstSicherung.then(() => entwurfLoeschen(e.id)).catch(y => console.error(y)); };
    card.replaceChildren(el("div", { class: "wait" }, `❌ ${e.datei?.name || "Foto"}: ${fehlerText(x)}`),
      el("div", { class: "actions" }, el("button", { type: "button", class: "btn", onclick: entfernen }, "Entfernen")));
    console.error(x);
  } finally {
    finished++; updateProgress();
  }
}

const nachSpeichern = () => { askPersist(); refresh(); };
// Alle fertig erkannten Karten nacheinander speichern (in der Reihenfolge der Fotos, so steigen die Nummern wie angezeigt)
$("alleSpeichern").onclick = async () => {
  const b = $("alleSpeichern"); b.disabled = true;
  const nrs = []; let fehler = 0, ersterFehler = null;
  for (const k of [...karten.values()]) {
    if (!k.bereit()) continue;
    try { nrs.push(await k.speichern()); } catch (e) { fehler++; ersterFehler ??= e; console.error(e); }
  }
  b.disabled = false;
  const ok = nrs.length === 1 ? `Gespeichert als Nr. ${nrText(nrs[0])}`
    : nrs.length ? `${nrs.length} Teile gespeichert (Nr. ${nrText(Math.min(...nrs))} bis ${nrText(Math.max(...nrs))})` : "";
  // Bei Fehlern auch den Grund nennen, z. B. Speicher voll (seit 0.25), und länger zeigen
  if (fehler) toast(`${ok}${ok ? ". " : ""}${fehler === 1 ? "1 Teil hat" : fehler + " Teile haben"} nicht geklappt: ${fehlerText(ersterFehler)}`, 9000);
  else toast(ok);
  if (nrs.length) nachSpeichern();
  updateProgress();
};
// Offene Karten sind als Entwurf gespeichert. Nur solange Originale noch geschrieben werden, beim Schließen nachfragen (am PC).
addEventListener("beforeunload", e => { if (ablagen > 0) { e.preventDefault(); e.returnValue = ""; } });

/* ---------- Start ---------- */
infoKnoepfeVerbinden();
initSchrank().catch(e => { $("kacheln").replaceChildren(el("p", { class: "hint" }, "Speicher konnte nicht geöffnet werden: " + fehlerText(e))); });
let queue = Promise.resolve(), wartend = 0;
// Fotos nacheinander erkennen (spart Speicher auf dem Handy); fertige Karten kann man schon speichern.
// Eine Karte erscheint erst, wenn das Foto erkannt ist. Was noch wartet (auch das gerade laufende), zählt das Kästchen darunter.
function warteBox() {
  $("warteBox").hidden = !wartend;
  $("warteText").textContent = aiState === "bereit" ? "⏳ Wartet auf Erkennung" : "⏳ Wartet, bis die KI bereit ist";
  $("warteZahl").textContent = wartend === 1 ? "1 Foto" : `${wartend} Fotos`;
  $("warteBar").style.width = total ? (100 * finished / total).toFixed(0) + "%" : "0";
}
function einreihen(entwurf) {
  wartend++; warteBox();
  queue = queue.then(async () => {
    // Schon an ihrem Platz, aber unsichtbar, bis sie fertig ist (so zählt sie bei „Noch … zum Prüfen“ von Anfang an mit)
    const card = el("div", { class: "check" }); card.hidden = true;
    $("pruefen").append(card);
    await addPhoto(entwurf, card);
    card.hidden = false; wartend--; warteBox();
  });
}
$("files").addEventListener("change", ev => {
  const list = [...ev.target.files]; ev.target.value = "";
  if (!list.length) return;
  startAI(); // seit 0.27 lädt die KI erst jetzt (siehe unten „KI erst bei Bedarf“)
  total += list.length; updateProgress();
  for (const f of list) { const id = naechsteId++; einreihen({ id, datei: f, gesichert: ablegen(id, f) }); }
});
// Häufigster Fehler beim ersten Laden der KI: der Download (ca. 100 MB) reißt ab, z. B. weil die App kurz verlassen,
// der Bildschirm gesperrt wurde oder das WLAN weg war. Dann einmal von selbst neu versuchen, sobald die App
// wieder im Vordergrund ist, sonst per Knopf. Schon fertig geladene Dateien bleiben im Speicher.
let aiState = "aus", aiTries = 0; // aus | lädt | bereit
let kiIstBereit; const kiBereit = new Promise(r => { kiIstBereit = r; }); // erfüllt, sobald Fotos erkannt werden können
// KI erst bei Bedarf (seit 0.27, Wunsch 18.11.2026): Vorher lud sie bei jedem Start, auch wenn sie nur Outfits ansehen wollte.
// Das kostet Speicher, und das iPhone schloss die App dann eher beim Wechsel zu ChatGPT. Jetzt startet sie, sobald Fotos
// ausgewählt sind oder Entwürfe vom letzten Mal warten (später auch für „Hab ich sowas schon?“). Einmal geladen, bleibt sie
// bis zum Schließen der App. Der Knopf „Kleidung hinzufügen“ geht darum sofort; die Fotos warten, bis die KI fertig ist.
async function startAI() {
  if (aiState !== "aus") return;
  aiState = "lädt"; aiTries++; wachPruefen();
  $("kiPanel").hidden = false; $("kiHilfe").hidden = true; $("kiRetry").hidden = true; $("kiLaden").hidden = false;
  $("barfill").style.width = "0"; $("status").textContent = "KI wird geladen …";
  try {
    kiMelden({ text: "KI wird geladen …", anteil: 0, fertig: false, fehler: false });
    const msg = await loadAI((share, mb, total) => {
      $("barfill").style.width = (100 * share).toFixed(0) + "%";
      $("status").textContent = `KI wird geladen … ${mb.toFixed(0)} von ${total.toFixed(0)} MB`;
      kiMelden({ text: $("status").textContent, anteil: share, fehler: false });
    });
    aiState = "bereit"; $("kiLaden").hidden = true;
    $("barfill").style.width = "100%";
    if (msg) { $("status").textContent = msg; }
    else {
      $("status").textContent = "✅ KI ist bereit.";
      setTimeout(() => { $("kiPanel").hidden = true; }, 1500);
      kiIstBereit(); warteBox(); kiMelden({ text: "KI ist bereit.", anteil: 1, fertig: true, fehler: false });
    }
    wachPruefen();
  } catch (e) {
    aiState = "aus"; $("kiLaden").hidden = true; wachPruefen();
    const wo = e.dateien?.length ? ` (bei ${e.dateien.join(", ")})` : "";
    $("status").textContent = `❌ Die KI konnte nicht geladen werden${wo}: ${e?.message || e}`;
    $("kiHilfe").hidden = false; $("kiRetry").hidden = false;
    kiMelden({ text: $("status").textContent, fehler: true });
    console.error(e);
    if (aiTries === 1) retryWhenVisible();
  }
}
function retryWhenVisible() {
  const onVisible = () => { if (document.visibilityState !== "visible") return; document.removeEventListener("visibilitychange", onVisible); setTimeout(startAI, 1500); };
  document.addEventListener("visibilitychange", onVisible); onVisible();
}
$("kiRetry").onclick = () => startAI();
// „🔍 Hab ich sowas schon?“ (seit 0.33) lädt die KI über diesen Weg, damit sie nur einmal im Speicher liegt (ki-start.js)
kiStartRegistrieren(startAI, kiBereit);

/* ---------- Home-Bildschirm ----------
   Im normalen Safari darf das iPhone die Daten nach 7 Tagen ohne Nutzung löschen, als App auf dem Home-Bildschirm nicht.
   Die App dort hat ihren eigenen Speicher. Darum: im Browser auf dem Handy zuerst den Hinweis zeigen. Am PC kein Hinweis.
   Die KI (ca. 100 MB) lädt seit 0.27 nicht mehr beim Start, sondern erst beim Hinzufügen (startAI oben). */
const standalone = navigator.standalone === true || matchMedia("(display-mode: standalone)").matches;
const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const mobile = ios || mobil();
// Nur eine Bequemlichkeit für dieses Gerät; fehlt der Speicher, kommt der Hinweis eben wieder
const remember = { get: () => { try { return localStorage.getItem("imBrowserOk") === "1"; } catch { return false; } },
  set: () => { try { localStorage.setItem("imBrowserOk", "1"); } catch {} } };
askPersist();
if (mobile && !standalone) {
  $(ios ? "schritteIos" : "schritteAndere").hidden = false;
  $("warnMehr").onclick = () => { $("homeHinweis").hidden = !$("homeHinweis").hidden; };
  const browserOk = () => { $("homeHinweis").hidden = true; $("warnzeile").hidden = false; };
  $("imBrowser").onclick = browserOk;
  if (remember.get()) browserOk();
  else {
    $("homeHinweis").hidden = false;
    $("imBrowser").onclick = () => { remember.set(); browserOk(); $("imBrowser").onclick = browserOk; };
  }
}
// Nur lokal: Begriffe neu umrechnen (index.html?begriffe-erzeugen, siehe ki-rechnen.js) braucht die KI gleich beim Start
if (new URLSearchParams(location.search).has("begriffe-erzeugen")) startAI();

// Fotos vom letzten Mal, die noch nicht gespeichert waren (App geschlossen, Handy neu gestartet …): Karten wieder zeigen.
// Erst nur die Nummern; jedes Foto wird geholt, wenn es an der Reihe ist (addPhoto, „laden“).
entwurfIds().then(ids => {
  if (!ids.length) return;
  naechsteId = Math.max(naechsteId, ...ids.map(id => id + 1));
  zeigeBereich("kleidung", false); // die Karten stehen im Bereich „Kleidung“ (seit 0.35 kann die Startseite beim Haushalt sein)
  startAI(); // Entwürfe, die noch nicht erkannt sind, brauchen die KI
  total += ids.length; updateProgress();
  ids.forEach(id => einreihen({ id, laden: true }));
  toast(ids.length === 1 ? "1 Foto vom letzten Mal ist noch nicht gespeichert – siehe unten." : `${ids.length} Fotos vom letzten Mal sind noch nicht gespeichert – siehe unten.`);
}).catch(e => console.error("Entwürfe nicht lesbar", e));
