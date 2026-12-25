// Rechenkern von Kassensturz: reine Funktionen ohne Oberfläche und Speicher.
//
// Alle Beträge sind ganze Cent. Datensätze (Sätze) tragen t = Typ:
//   b  Buchung     betrag mit Vorzeichen = Wirkung auf das verfügbare Geld
//   r  Regel       monatliche Einnahme oder Ausgabe
//   p  Sparplan
//   z  Sparziel    ab einem Monat (id "z:2027-01")
//   e  Einstellung (id "e:name", wert)
// Dazu u = Zeitstempel der Änderung, m = 1 von Hand / 0 automatisch, del = gelöscht.
// frei = zurückgenommen: Der Satz gilt, als hätte es ihn nie gegeben. Ein Termin seiner Regel
// lebt dadurch wieder auf, während del allein bedeutet "fällt diesmal aus".

import {
  abstand, aufBankarbeitstag, heuteLokal, imMonat, monatNr, monatPlus, monatsende, monatVon, plusTage, wochenstart, wochentag,
} from './datum.js';

export const VORGABEN = {
  start: null,                       // { betrag, datum }
  puffer: 0,
  wochenendfaktor: 2,                // ein Wochenendtag zählt so viel wie n Werktage
  wochenendfest: 0,                  // fester Betrag pro Wochenende statt des Faktors, 0 = Faktor
  wochenendtage: [6, 0],
  glaetten: false,                   // true: Geld über den nächsten Eingang hinaus gleichmäßig verteilen
  einkauf: null,                     // { betrag, ab } – Einkaufsbudget pro Woche, ab = Montag der ersten Woche
  hoechst: null,                     // { werktag, wochenende } – Obergrenze für das Tagesbudget, 0 = keine eigene
  schwelle: 0,                       // Liegt das Budget pro Werktag darunter, pausiert das Wochenendgeld; 0 = nie
  restplan: null,                    // { plan, ab } – Rest des Sparziels am Monatsende einzahlen
};

export const lebt = s => s && !s.del;
export const buchungsId = (monat, rest) => `b_${monat.replace('-', '')}_${rest}`;

export function ordne(saetze) {
  const o = { alle: new Map(), regeln: [], plaene: [], buchungen: [], ziele: [], einst: { ...VORGABEN }, frei: new Map() };
  for (const s of saetze.values ? saetze.values() : saetze) {
    if (s.frei) { o.frei.set(s.id, s.u); continue; }
    o.alle.set(s.id, s);
    if (s.del) continue;
    if (s.t === 'b') o.buchungen.push(s);
    else if (s.t === 'r') o.regeln.push(s);
    else if (s.t === 'p') o.plaene.push(s);
    else if (s.t === 'z') o.ziele.push(s);
    else if (s.t === 'e') o.einst[s.id.slice(2)] = s.wert;
  }
  o.ziele.sort((a, b) => (a.id < b.id ? -1 : 1));
  return o;
}

// ---------- Regelmäßige Termine ----------

export function terminImMonat(regel, monat) {
  const schritt = regel.intervall || 1;
  if (schritt > 1) {
    const anker = monatNr(regel.startMonat || monatVon(regel.ab));
    if ((((monatNr(monat) - anker) % schritt) + schritt) % schritt) return null;
  }
  const datum = aufBankarbeitstag(imMonat(monat, regel.tag), regel.wochenende);
  if (datum < regel.ab || (regel.bis && datum > regel.bis)) return null;
  return datum;
}

export function termine(regel, von, bis) {
  const liste = [];
  const ende = monatPlus(monatVon(bis), 1); // "vorheriger Bankarbeitstag" kann in den Vormonat rutschen
  for (let m = monatPlus(monatVon(von < regel.ab ? regel.ab : von), -1); m <= ende; m = monatPlus(m, 1)) {
    const datum = terminImMonat(regel, m);
    if (datum && datum >= von && datum <= bis) liste.push({ monat: m, datum });
  }
  return liste;
}

const vorzeichen = art => (art === 'ein' ? 1 : -1);

// ---------- Sparen ----------

const planAlsRegel = p => ({
  tag: p.tag || 1, wochenende: 'genau', ab: p.ab, bis: p.modus === 'ziel' ? p.bis : undefined,
});
const planHatTermine = p => p.modus === 'ziel' || p.modus === 'rate';

export function planRate(plan, topf, datum) {
  const fehlt = plan.ziel ? plan.ziel - topf : Infinity;
  if (fehlt <= 0) return 0;
  if (plan.modus === 'rate') return Math.min(plan.rate || 0, fehlt);
  if (plan.modus === 'ziel') {
    if (!plan.ziel || !plan.bis) return 0;
    const n = termine(planAlsRegel(plan), datum, plan.bis).length;
    return n ? Math.ceil(fehlt / n) : 0;
  }
  return 0;
}

export function toepfe(o, bis) {
  const t = new Map(o.plaene.map(p => [p.id, p.start || 0]));
  for (const b of o.buchungen)
    if (b.plan && t.has(b.plan) && !b.offen && b.datum <= bis) t.set(b.plan, t.get(b.plan) - b.betrag);
  return t;
}

export function sparzielFuer(o, monat) {
  let ziel = 0;
  for (const z of o.ziele) if (z.id.slice(2) <= monat) ziel = z.betrag;
  return ziel;
}

// Was einem Monat zum Sparziel fehlt. Eine Entnahme erhöht den Rest nie über das Ziel hinaus.
export const zielrest = (ziel, gespart) => Math.max(0, ziel - Math.max(0, gespart));

// Startbeträge und Ausgaben direkt aus dem Topf (zweck) zählen nicht zur Monatsleistung.
export function gespartIm(o, monat, bis = monatsende(monat)) {
  let summe = 0;
  for (const b of o.buchungen)
    if (b.plan && !b.startbetrag && !b.zweck && !b.offen && monatVon(b.datum) === monat && b.datum <= bis) summe -= b.betrag;
  return summe;
}

// ---------- Einkaufsbudget pro Woche ----------

// Eine Woche von Montag bis Sonntag. Mitgezählt werden auch Einkäufe, die erst geplant sind.
export function einkaufswoche(o, tag) {
  const e = o.einst.einkauf, von = wochenstart(tag), bis = plusTage(von, 6);
  if (!e?.betrag || von < e.ab) return null;
  let summe = 0;
  for (const b of o.buchungen) if (b.einkauf && b.art === 'aus' && b.datum >= von && b.datum <= bis) summe -= b.betrag;
  return { von, bis, betrag: e.betrag, ausgegeben: summe, rest: Math.max(0, e.betrag - summe), ueber: Math.max(0, summe - e.betrag) };
}

// ---------- Fällige Buchungen automatisch anlegen ----------
// Kennungen sind aus Regel und Monat gebildet. Legen zwei Geräte dieselbe Buchung
// an, entsteht deshalb nie eine doppelte.

export function faelligeSaetze(saetze, heute) {
  const o = ordne(saetze);
  const neu = [];
  const lege = s => {
    // Über einen zurückgenommenen Satz hinweg: muss ihn auf allen Geräten schlagen
    if (o.frei.has(s.id)) s = { ...s, m: 1, u: Math.max(s.u, o.frei.get(s.id) + 1) };
    neu.push(s);
    const alt = o.buchungen.findIndex(b => b.id === s.id);
    if (alt >= 0) o.buchungen.splice(alt, 1);
    o.alle.set(s.id, s);
    if (!s.del) o.buchungen.push(s);
  };

  for (const r of o.regeln) {
    if (!r.auto) continue;
    for (const { monat, datum } of termine(r, r.ab, heute)) {
      const id = buchungsId(monat, r.id);
      if (o.alle.has(id)) continue;
      lege({ id, t: 'b', art: r.art, betrag: vorzeichen(r.art) * r.betrag, datum, text: r.name, kat: r.kat, regel: r.id, u: r.u, m: 0 });
    }
  }

  // Ein Gerät ohne Netz kann noch buchen, obwohl die Regel woanders schon gelöscht war.
  for (const b of [...o.buchungen]) {
    const quelle = !b.m && o.alle.get(b.regel || b.plan);
    if (quelle?.del && b.datum > heuteLokal(new Date(quelle.u))) lege({ id: b.id, t: 'b', del: true, u: Math.max(quelle.u, b.u + 1), m: 0 });
  }

  // Prozentpläne: Anteil jeder eingegangenen regelmäßigen Einnahme
  const prozent = o.plaene.filter(p => p.modus === 'prozent' && p.prozent > 0);
  if (prozent.length) {
    const eingaenge = o.buchungen
      .filter(b => b.art === 'ein' && b.regel && !b.offen && b.datum <= heute)
      .sort((a, b) => (a.datum < b.datum ? -1 : 1));
    for (const b of eingaenge) for (const p of prozent) {
      if (b.datum < p.ab) continue;
      const id = `${b.id}_${p.id}`;
      const alt = o.alle.get(id);
      if (alt && (alt.m || alt.del)) continue;
      const topf = toepfe(o, heute).get(p.id) + (alt ? alt.betrag : 0);
      const anteil = Math.min(Math.round((b.betrag * p.prozent) / 100), p.ziel ? Math.max(0, p.ziel - topf) : Infinity);
      if (alt && alt.betrag === -anteil && alt.datum === b.datum) continue;
      if (alt && alt.u >= b.u) continue; // nur nachziehen, wenn der Eingang später geändert wurde
      lege({ id, t: 'b', art: 'spar', betrag: -anteil, datum: b.datum, text: p.name, plan: p.id, quelle: b.id, u: Math.max(b.u, p.u), m: 0, ...(anteil ? {} : { del: true }) });
    }
  }
  for (const b of [...o.buchungen]) {
    if (!b.quelle || b.m) continue;
    const q = o.alle.get(b.quelle);
    if (q && (q.del || q.offen)) lege({ id: b.id, t: 'b', del: true, u: Math.max(q.u, b.u + 1), m: 0 });
  }

  // Sparpläne mit fester oder berechneter Rate, zeitlich geordnet
  const faellig = [];
  for (const p of o.plaene) if (planHatTermine(p))
    for (const t of termine(planAlsRegel(p), p.ab, heute))
      if (!o.alle.has(buchungsId(t.monat, p.id))) faellig.push({ p, ...t });
  faellig.sort((a, b) => (a.datum < b.datum ? -1 : 1));
  for (const { p, monat, datum } of faellig) {
    const rate = planRate(p, toepfe(o, datum).get(p.id), datum);
    const id = buchungsId(monat, p.id);
    lege(rate > 0
      ? { id, t: 'b', art: 'spar', betrag: -rate, datum, text: p.name, plan: p.id, u: p.u, m: 0 }
      : { id, t: 'b', del: true, u: p.u, m: 0 });
  }

  // Rest des Sparziels am letzten Tag des Monats
  const rp = o.einst.restplan;
  const plan = rp && o.plaene.find(p => p.id === rp.plan);
  if (plan) for (let m = rp.ab; monatsende(m) <= heute; m = monatPlus(m, 1)) {
    const id = buchungsId(m, 'zielrest');
    if (o.alle.has(id)) continue;
    const rest = zielrest(sparzielFuer(o, m), gespartIm(o, m));
    const u = Math.max(plan.u, o.alle.get('e:restplan')?.u || 0);
    lege(rest
      ? { id, t: 'b', art: 'spar', betrag: -rest, datum: monatsende(m), text: 'Rest vom Sparziel', plan: plan.id, u, m: 0 }
      : { id, t: 'b', del: true, u, m: 0 });
  }
  return neu;
}

// ---------- Offene Bestätigungen und kommende Ereignisse ----------

export function offenePosten(o, heute) {
  const liste = [];
  for (const r of o.regeln) {
    if (r.auto) continue;
    for (const { monat, datum } of termine(r, r.ab, heute)) {
      const id = buchungsId(monat, r.id);
      if (o.alle.has(id)) continue;
      liste.push({ id, regel: r.id, art: r.art, name: r.name, kat: r.kat, datum, betrag: r.betrag,
        ueberfaellig: plusTage(datum, r.verspaetung || 0) < heute });
    }
  }
  for (const b of o.buchungen)
    if (b.offen && b.datum <= heute)
      liste.push({ id: b.id, regel: b.regel, art: b.art, name: b.text, kat: b.kat, datum: b.datum, betrag: Math.abs(b.betrag), ueberfaellig: b.datum < heute });
  return liste.sort((a, b) => (a.datum < b.datum ? -1 : 1));
}

export function kommendes(o, heute, bis) {
  const ev = [];
  for (const r of o.regeln) for (const { monat, datum } of termine(r, r.ab, bis)) {
    const id = buchungsId(monat, r.id);
    if (o.alle.has(id)) continue;
    const eintrag = { id, art: r.art, name: r.name, kat: r.kat, regel: r.id, fruehestens: datum, soll: imMonat(monat, r.tag), betrag: vorzeichen(r.art) * r.betrag };
    if (r.art === 'ein') {
      // Vorsichtig gerechnet: spätester Tag. Überfällige Eingänge zählen erst, wenn sie bestätigt sind.
      const spaet = r.auto ? datum : plusTage(datum, r.verspaetung || 0);
      if (spaet > heute && spaet <= bis) ev.push({ ...eintrag, datum: spaet });
    } else ev.push({ ...eintrag, datum: datum < heute ? heute : datum });
  }
  for (const b of o.buchungen) {
    if (b.datum > bis) continue;
    const basis = { id: b.id, art: b.art, name: b.text, kat: b.kat, regel: b.regel, plan: b.plan, betrag: b.betrag, fruehestens: b.datum, einzeln: true, einkauf: b.einkauf };
    if (b.datum > heute) ev.push({ ...basis, datum: b.datum });
    else if (b.offen && b.art !== 'ein') ev.push({ ...basis, datum: heute });
  }

  // Sparraten der Reihe nach, damit Zielbeträge und dynamische Raten stimmen
  const topf = toepfe(o, heute);
  for (const e of ev) if (e.plan && topf.has(e.plan)) topf.set(e.plan, topf.get(e.plan) - e.betrag);
  const raten = [];
  for (const p of o.plaene) {
    if (planHatTermine(p)) for (const t of termine(planAlsRegel(p), p.ab, bis)) {
      const id = buchungsId(t.monat, p.id);
      if (!o.alle.has(id) && t.datum > heute) raten.push({ id, p, datum: t.datum });
    }
    if (p.modus === 'prozent' && p.prozent > 0) for (const e of ev)
      if (e.art === 'ein' && e.regel && e.datum >= p.ab && !o.alle.has(`${e.id}_${p.id}`))
        raten.push({ id: `${e.id}_${p.id}`, p, datum: e.datum, von: e.betrag });
  }
  raten.sort((a, b) => (a.datum < b.datum ? -1 : 1));
  for (const { id, p, datum, von } of raten) {
    const bisher = topf.get(p.id);
    const rate = von === undefined ? planRate(p, bisher, datum)
      : Math.min(Math.round((von * p.prozent) / 100), p.ziel ? Math.max(0, p.ziel - bisher) : Infinity);
    if (rate <= 0) continue;
    topf.set(p.id, bisher + rate);
    ev.push({ id, art: 'spar', name: p.name, plan: p.id, datum, fruehestens: datum, betrag: -rate });
  }

  // Was am Monatsende noch zum Sparziel fehlt, bleibt schon vorher zurückgelegt
  for (let m = monatVon(heute); monatsende(m) <= bis; m = monatPlus(m, 1)) {
    const ziel = sparzielFuer(o, m);
    if (!ziel || o.alle.has(buchungsId(m, 'zielrest'))) continue;
    let gespart = gespartIm(o, m, heute);
    for (const e of ev) if (e.plan && monatVon(e.datum) === m) gespart -= e.betrag;
    const rest = zielrest(ziel, gespart);
    if (rest) ev.push({ id: `ziel_${m}`, art: 'zielrest', name: 'Rest vom Sparziel', datum: monatsende(m), fruehestens: monatsende(m), betrag: -rest });
  }

  // Einkaufsgeld liegt ab Wochenbeginn bereit, auch wenn mitten in der Woche ein Eingang kommt.
  // So ändert ein Einkauf innerhalb des Wochenbudgets das Tagesbudget nie.
  if (o.einst.einkauf?.betrag) for (let w = wochenstart(heute); w <= bis; w = plusTage(w, 7)) {
    const woche = einkaufswoche(o, w), datum = w < heute ? heute : w;
    if (woche?.rest) ev.push({ id: `einkauf_${w}`, art: 'einkauf', name: 'Einkaufsbudget', datum, fruehestens: datum, betrag: -woche.rest });
  }
  return ev.sort((a, b) => (a.datum < b.datum ? -1 : a.datum > b.datum ? 1 : b.betrag - a.betrag));
}

// ---------- Lage: Tagesbudget, Wochenenden, Vorausrechnung ----------

export function saldoAm(o, tag) {
  const start = o.einst.start;
  if (!start) return 0;
  let summe = start.betrag;
  for (const b of o.buchungen)
    if (!b.offen && b.datum <= tag && b.datum >= start.datum) summe += b.betrag;
  return summe;
}

// Satz pro Anteil: Ein Tag bekommt Satz × Gewicht, höchstens aber seine Grenze. Was eine Grenze
// abschneidet, geht zuerst an Tage ohne erreichte Grenze. Erst wenn alle Tage voll sind, bleibt etwas übrig.
export function verteile(frei, gruppen) { // [{ n, gewicht, grenze }]
  const offen = gruppen.filter(g => g.n > 0).sort((a, b) => a.grenze / a.gewicht - b.grenze / b.gewicht);
  for (let rest = frei; ; rest -= offen[0].n * offen[0].grenze, offen.shift()) {
    const satz = rest / offen.reduce((s, g) => s + g.n * g.gewicht, 0), voll = offen[0].grenze / offen[0].gewicht;
    if (satz <= voll) return satz;
    if (offen.length === 1) return voll;
  }
}

const sichtweite = d => plusTage(imMonat(monatPlus(monatVon(d), 1), +d.slice(8)), 5);
// Gut zwei Monate reichen für die Frage, was über die Grenzen hinaus frei bleibt, egal wie weit die Vorschau geht
const fern = d => plusTage(sichtweite(plusTage(d, 35)), 1);

// Drei Monate voraus und dann bis zum Monatsende, damit auch der letzte Monat vollständig ist
export const vorschauEnde = d => monatsende(monatPlus(monatVon(d), 3));

export function lage(saetze, heute, ende = vorschauEnde(heute)) {
  const o = ordne(saetze);
  const { puffer, wochenendfaktor, wochenendtage, glaetten, hoechst, schwelle, wochenendfest } = o.einst;
  const istWe = d => wochenendtage.includes(wochentag(d));
  const fest = wochenendtage.length ? (wochenendfest || 0) / wochenendtage.length : 0; // Festbetrag pro Wochenendtag
  const grenzeW = hoechst?.werktag || Infinity, grenzeWe = fest || hoechst?.wochenende || grenzeW * wochenendfaktor;
  const begrenzt = grenzeW < Infinity || (!fest && grenzeWe < Infinity);
  const ganz = cent => Math.floor(cent + 1e-6);
  const proTag = (satz, we) => (!we ? Math.min(satz, grenzeW) : fest || Math.min(satz * wochenendfaktor, grenzeWe));
  // Wochenendtage ohne Wochenendgeld bekommen ein normales Tagesbudget
  const mitGeld = (s, d) => istWe(d) && !s.pausen.has(d);
  const tagesgeld = (s, d) => ganz(mitGeld(s, d) && fest ? s.festAm(d) : proTag(s.satz, mitGeld(s, d)));
  const summeTage = (p, satz) => (p.normal && p.normal * proTag(satz, false)) + (fest ? p.festgeld : p.wetage && p.wetage * proTag(satz, true));
  // Weit genug schauen, um auch seltene Eingänge (etwa vierteljährliche) zu finden
  let weit = [plusTage(sichtweite(ende), 1), fern(heute)].sort()[1];
  const spaeter = [...o.regeln.filter(r => r.art === 'ein').map(r => termine(r, plusTage(ende, 1), plusTage(ende, 400)).find(t => !o.alle.has(buchungsId(t.monat, r.id))))
    .filter(Boolean).map(t => plusTage(t.datum, 15)), ...o.buchungen.filter(b => b.art === 'ein' && b.datum > ende).map(b => b.datum)].sort()[0];
  if (spaeter > weit) weit = spaeter;
  const ev = kommendes(o, heute, weit);
  const saldo = saldoAm(o, heute);
  const topf = toepfe(o, heute);
  const aufGiro = o.plaene.reduce((s, p) => s + (p.aufGiro ? topf.get(p.id) : 0), 0);

  // Alltagsausgaben von heute gehen vom Tagesbudget ab, nicht vom Rest der Zeit.
  const alltag = new Map(); // je Tag, in der Vorschau unten um die geplanten Tage ergänzt
  for (const b of o.buchungen) if (b.alltag && !b.offen && b.datum <= heute) alltag.set(b.datum, (alltag.get(b.datum) || 0) - b.betrag);
  const alltagHeute = alltag.get(heute) || 0;

  // Das laufende Wochenende: was vor `tag` schon vorbei ist und welche Tage noch kommen
  function wochenendeBisher(tag) {
    const w = { tage: 0, betrag: 0, noch: [] };
    if (!istWe(tag)) return w;
    for (let d = plusTage(tag, -1); istWe(d) && d >= (o.einst.start?.datum || heute); d = plusTage(d, -1)) { w.tage++; w.betrag += alltag.get(d) || 0; }
    for (let d = tag; istWe(d); d = plusTage(d, 1)) w.noch.push(d);
    return w;
  }

  // Wie viel pro (Werk-)Tag geht, wenn am Morgen von `tag` das Geld `basis` da ist?
  function satzAb(tag, basis) {
    const eingaenge = [...new Set(ev.filter(e => e.art === 'ein' && e.datum > tag).map(e => e.datum))].filter((d, i) => i < 2 || d <= fern(tag));
    const freiBis = bis => ev.reduce((s, e) => (e.datum >= tag && e.datum < bis ? s + e.betrag : s), basis - puffer);
    const ohneEingang = !eingaenge.length;
    if (ohneEingang) eingaenge.push(plusTage(tag, 30));
    // Spätere Eingänge braucht nur die Frage, was über die Grenzen hinaus frei bleibt
    const alle = (begrenzt ? eingaenge : eingaenge.filter((d, i) => !i || d <= sichtweite(tag))).map(bis => ({ bis, frei: freiBis(bis), tage: abstand(tag, bis) }));
    const punkte = alle.filter((p, i) => !i || p.bis <= sichtweite(tag)), massgeblich = glaetten ? punkte : punkte.slice(0, 1);
    const weTage = [];
    for (let d = tag; d < alle.at(-1).bis; d = plusTage(d, 1)) if (istWe(d)) weTage.push(d);

    // Vom Festbetrag eines begonnenen Wochenendes bleibt, was an den Tagen davor nicht ausgegeben wurde
    const bisher = wochenendeBisher(tag);
    const festAm = d => (bisher.tage && bisher.noch.includes(d) ? Math.max(0, wochenendfest - bisher.betrag) / bisher.noch.length : fest);

    // Verteilt das Geld auf die Tage. `pausen` sind Wochenendtage ohne Wochenendgeld: Sie zählen wie Werktage.
    let pausen = new Set();
    function messe(ohne, mehrTage = 0, mehrGeld = 0) {
      for (const p of alle) {
        const we = weTage.filter(d => d < p.bis), bezahlt = we.filter(d => !ohne.has(d));
        p.werktage = p.tage - we.length; p.wetage = bezahlt.length; p.pausiert = we.length - bezahlt.length; p.normal = p.werktage + p.pausiert;
        if (fest) {
          p.festgeld = bezahlt.reduce((s, d) => s + festAm(d), 0);
          const rest = p.frei - p.festgeld;
          p.satz = p.normal ? verteile(rest, [{ n: p.normal, gewicht: 1, grenze: grenzeW }]) : rest > -0.5 ? Infinity : -Infinity;
        } else p.satz = verteile(p.frei + mehrGeld, [{ n: p.normal, gewicht: 1, grenze: grenzeW }, { n: p.wetage + mehrTage, gewicht: wochenendfaktor, grenze: grenzeWe }]);
      }
      return massgeblich.reduce((a, b) => (b.satz < a.satz ? b : a));
    }

    // Reicht das Geld nicht für die Schwelle (oder den Festbetrag selbst), setzt ein Wochenende nach dem anderen
    // aus, das nächste zuerst, aber nur, wenn das den anderen Tagen hilft. Ein begonnenes Wochenende wird als
    // Ganzes beurteilt, sonst gäbe es am Sonntag Wochenendgeld und am Samstag nicht.
    let gewaehlt = messe(pausen);
    let ohnePause = gewaehlt.satz;
    const ziel = Math.min(Math.max(schwelle || 0, fest ? 1 : 0), grenzeW) - 1e-6;
    let reicht = ohnePause >= ziel;
    if (reicht && ziel > 0 && !fest && bisher.tage) {
      const ganzes = messe(pausen, bisher.tage, bisher.betrag).satz;
      if (ganzes < ziel) { reicht = false; ohnePause = ganzes; }
      gewaehlt = messe(pausen);
    }
    if (!reicht && (fest || ohnePause >= 1)) {
      const grenztag = massgeblich.at(-1).bis, wochenenden = [];
      for (const d of weTage) if (d < grenztag) wochenenden.at(-1)?.at(-1) === plusTage(d, -1) ? wochenenden.at(-1).push(d) : wochenenden.push([d]);
      for (const w of wochenenden) {
        const probe = new Set([...pausen, ...w]), vorher = gewaehlt.satz, neu = messe(probe);
        if (neu.satz > vorher + 1e-9) { pausen = probe; gewaehlt = neu; if (reicht = neu.satz >= ziel) break; }
        else gewaehlt = messe(pausen);
      }
    }
    const satz = Number.isFinite(gewaehlt.satz) ? Math.max(0, gewaehlt.satz) : 0, verteilt = summeTage(punkte[0], satz);
    // Was über die Grenzen hinaus frei bleibt. Feste Ausgaben nach dem nächsten Eingang müssen gedeckt
    // bleiben, beim gleichmäßigen Verteilen auch die Tagesbudgets danach.
    const reste = alle.map(p => ({ bis: p.bis, rest: p.frei - (glaetten ? summeTage(p, Math.max(0, Number.isFinite(p.satz) ? p.satz : 0)) : verteilt) }));
    const knappster = reste.reduce((a, b) => (b.rest < a.rest - 0.5 ? b : a)); // halber Cent: Rundungsrauschen
    return { punkte, ohneEingang, naechster: punkte[0], gewaehlt, satz, verteilt, pausen, festAm, reicht, ohnePause: Number.isFinite(ohnePause) ? Math.max(0, ohnePause) : 0, weTage: weTage.filter(d => d < punkte[0].bis),
      ueber: begrenzt ? Math.max(0, Math.round(knappster.rest)) : 0, spaeterBis: begrenzt ? knappster.bis : gewaehlt.bis };
  }

  const morgens = saldo + alltagHeute;
  const start = satzAb(heute, morgens);
  const tage = [];
  let basis = morgens, satz = start, jetzt = start, danach = null, engpass = null, leerAb = null;
  // Heute überzogen: beim Festbetrag zuerst vom Rest des Wochenendes, dann vom frei verfügbaren Geld
  const zuViel = Math.max(0, alltagHeute - tagesgeld(start, heute));
  const vomWochenende = fest && zuViel && mitGeld(start, heute) ? wochenendeBisher(heute).noch.slice(1).filter(d => d < start.naechster.bis).reduce((s, d) => s + start.festAm(d), 0) : 0;
  const ausUeberschuss = Math.min(start.ueber, Math.max(0, Math.round(zuViel - vomWochenende)));
  const ueberschuss = start.ueber - ausUeberschuss;
  for (let d = heute; d <= ende; d = plusTage(d, 1)) {
    const heutige = ev.filter(e => e.datum === d);
    if (d > heute && (heutige.some(e => e.art === 'ein') || d === satz.naechster.bis)) {
      satz = satzAb(d, basis);
      if (satz.ohneEingang) { if (satz.satz < 1) leerAb ||= d; }
      else if (satz.naechster.frei < -0.5) if (!engpass) {
        const fehlt = -Math.round(satz.naechster.frei); // erst wird der Puffer angebrochen, dann fehlt wirklich Geld
        engpass = { ab: d, bis: satz.naechster.bis, ausPuffer: Math.min(fehlt, puffer), betrag: Math.max(0, fehlt - puffer) };
      }
    }
    if (d === start.naechster.bis && !start.ohneEingang) danach = { ab: d, satzWerktag: ganz(proTag(satz.satz, false)),
      ...(ueberschuss ? { ohneUeberschuss: ganz(proTag(satzAb(d, basis - ueberschuss).satz, false)) } : {}) };
    const budget = tagesgeld(satz, d);
    const verbrauch = d === heute ? Math.max(budget, alltagHeute) : budget;
    basis += heutige.reduce((s, e) => s + e.betrag, 0) - verbrauch;
    alltag.set(d, verbrauch);
    tage.push({ datum: d, wochenende: istWe(d), pausiert: satz.pausen.has(d) && satz.satz >= 1, budget, ereignisse: heutige, saldoAbend: basis,
      vorEingang: d < start.naechster.bis, rest: d === heute ? budget - alltagHeute : budget });
    if (d === heute && alltagHeute > budget) { // überzogen: ab morgen neu verteilen
      satz = satzAb(plusTage(d, 1), basis);
      if (plusTage(d, 1) < start.naechster.bis) jetzt = satz;
    }
  }

  const wochenenden = [];
  for (const t of tage) {
    if (!t.wochenende) continue;
    const letztes = wochenenden.at(-1);
    if (letztes && plusTage(letztes.bis, 1) === t.datum) {
      letztes.bis = t.datum; letztes.budget += t.rest; letztes.saldoAbend = t.saldoAbend; letztes.tage++; letztes.pausiert &&= t.pausiert;
    } else wochenenden.push({ von: t.datum, bis: t.datum, budget: t.rest, saldoAbend: t.saldoAbend, tage: 1, pausiert: t.pausiert, laufend: t.datum === heute, vorEingang: t.vorEingang });
  }

  // Was am Monatsende wirklich übrig ist: Abzüge zum Monatswechsel gehören dazu, auch wenn die Bank erst am
  // nächsten Werktag bucht oder sie bis zum 3. fällig sind. Die zählen nur, wenn vorher kein neues Geld kommt.
  const monatsenden = tage.filter(t => t.datum === monatsende(monatVon(t.datum))).map(t => {
    const eingang = ev.find(e => e.art === 'ein' && e.datum > t.datum)?.datum || '9999', bis = imMonat(monatPlus(monatVon(t.datum), 1), 3);
    const abzuege = ev.filter(e => e.datum > t.datum && (e.art === 'aus' || e.art === 'spar') && ((e.soll || e.datum) <= t.datum || ((e.soll || e.datum) <= bis && e.datum < eingang)));
    return { monat: monatVon(t.datum), datum: t.datum, konto: t.saldoAbend, betrag: abzuege.reduce((s, e) => s + e.betrag, t.saldoAbend), abzuege };
  });

  const n = start.naechster;
  const pausiert = jetzt.satz >= 1 ? jetzt.weTage.filter(d => jetzt.pausen.has(d)) : [];
  const bisDahin = ev.filter(e => e.datum < n.bis);
  const summe = f => bisDahin.filter(f).reduce((s, e) => s + e.betrag, 0);
  const knapp = start.punkte.filter(p => p.frei < 0).sort((a, b) => a.frei - b.frei)[0];

  return {
    o, heute, saldo, bankstand: saldo + aufGiro, aufGiro, topf,
    offen: offenePosten(o, heute),
    ereignisse: ev,
    naechsterEingang: start.ohneEingang ? null : {
      datum: n.bis, tage: abstand(heute, n.bis), posten: ev.filter(e => e.art === 'ein' && e.datum === n.bis),
      betrag: ev.filter(e => e.art === 'ein' && e.datum === n.bis).reduce((s, e) => s + e.betrag, 0),
    },
    rechnungBis: n.bis,
    heuteBudget: tage[0].budget, heuteAusgegeben: alltagHeute, heuteRest: tage[0].rest,
    satzWerktag: ganz(proTag(start.satz, false)), satzWochenende: ganz(proTag(start.satz, true)),
    tage, wochenenden, monatsenden, danach, glaetten,
    engpass, leerAb,                 // erster Zeitraum, in dem Geld fehlt; Tag, ab dem ohne neuen Eingang nichts mehr da ist
    einkauf: einkaufswoche(o, heute),
    grenze: begrenzt ? { werktag: grenzeW, wochenende: grenzeWe } : null,
    ueberschuss, ausUeberschuss, schwelle,
    festbetrag: fest ? { wochenende: wochenendfest, tag: ganz(fest) } : null,
    // Wochenendgeld, das bis zum nächsten Eingang aussetzt, damit das Tagesbudget seine Schwelle erreicht
    pause: pausiert.length ? { von: pausiert[0], bis: pausiert.at(-1), wieder: jetzt.weTage.find(d => d > pausiert.at(-1)) || null, reicht: jetzt.reicht,
      ohne: ganz(proTag(jetzt.ohnePause, false)), werktag: ganz(proTag(jetzt.satz, false)), wochenendtag: ganz(proTag(jetzt.satz, true)),
      abMorgen: jetzt !== start } : null, // abMorgen: heute überzogen, die Beträge gelten erst danach
    fehlbetrag: knapp ? { betrag: -knapp.frei, bis: knapp.bis, spaeter: knapp !== n } : null,
    rechnung: {
      verfuegbar: saldo, heuteZurueck: alltagHeute,
      fest: summe(e => e.art === 'aus' && e.regel), geplant: summe(e => e.art === 'aus' && !e.regel && !e.einkauf),
      einkauf: summe(e => e.art === 'einkauf' || (e.art === 'aus' && !e.regel && e.einkauf)),
      sparen: summe(e => e.art === 'spar' || e.art === 'zielrest'),
      puffer: -puffer,
      spaeter: n.frei > 0 ? 0 - Math.max(0, Math.round(n.frei - start.verteilt) - start.ueber) : 0,
      spaeterBis: start.spaeterBis, tagesbudgets: 0 - Math.round(start.verteilt),
      frei: n.frei, werktage: n.werktage, wetage: n.wetage, pausiert: n.pausiert, posten: bisDahin,
    },
  };
}

// ---------- Auswertungen ----------

export function monatsbild(o, monat, heute) {
  const liste = o.buchungen.filter(b => monatVon(b.datum) === monat)
    .sort((a, b) => (a.datum !== b.datum ? (a.datum < b.datum ? 1 : -1) : b.u - a.u || (a.id < b.id ? 1 : -1)));
  let ein = 0, aus = 0;
  const kat = new Map();
  for (const b of liste) {
    if (b.offen || b.datum > heute) continue;
    if (b.art === 'ein') ein += b.betrag;
    if (b.art === 'aus') { aus -= b.betrag; kat.set(b.kat || 'Sonstiges', (kat.get(b.kat || 'Sonstiges') || 0) - b.betrag); }
  }
  return { liste, ein, aus, gespart: gespartIm(o, monat, heute), kategorien: [...kat].map(([name, betrag]) => ({ name, betrag })).sort((a, b) => b.betrag - a.betrag) };
}

export function planBild(o, plan, heute) {
  const topf = toepfe(o, heute).get(plan.id) || 0;
  const bild = { topf, anteil: plan.ziel ? Math.min(1, Math.max(0, topf / plan.ziel)) : null, erreicht: !!plan.ziel && topf >= plan.ziel };
  if (planHatTermine(plan) && !bild.erreicht) {
    let t = topf;
    for (const { monat, datum } of termine(planAlsRegel(plan), plusTage(heute, 1), plusTage(heute, 366 * 15))) {
      if (o.alle.has(buchungsId(monat, plan.id))) continue;
      const rate = planRate(plan, t, datum);
      if (!rate) break;
      if (!bild.naechste) bild.naechste = { datum, betrag: rate };
      t += rate;
      if (plan.ziel && t >= plan.ziel) { bild.fertig = datum; break; }
      if (!plan.ziel) break;
    }
  }
  return bild;
}

export const monatsschnitt = regeln =>
  regeln.reduce((s, r) => s + vorzeichen(r.art) * r.betrag / (r.intervall || 1), 0);

// ---------- Zusammenführen beim Abgleich ----------
// Von Hand geändert schlägt automatisch angelegt, sonst gewinnt die neuere Änderung.

export function gewinnt(a, b) {
  if (!b) return true;
  if ((a.m || 0) !== (b.m || 0)) return (a.m || 0) > (b.m || 0);
  if (a.u !== b.u) return a.u > b.u;
  return JSON.stringify(a) > JSON.stringify(b);
}

export const fachVon = id => (/^b_\d{6}_/.test(id) ? `b-${id.slice(2, 6)}-${id.slice(6, 8)}` : 'stamm');
