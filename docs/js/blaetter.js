// Eingabeformulare. Jedes Blatt liefert { titel, inhalt, speichern, … }; app.js zeigt es an.
import { istDatum, monatPlus, monatVon, plusTage, wochenstart, wochentag } from './datum.js';
import { datumVoll, geld, geldFeld, html, leseGeld, monatName, tagKurz } from './format.js';
import { buchungsId, planRate, sparzielFuer, termine } from './kern.js';

export class Eingabefehler extends Error { constructor(text, feld) { super(text); this.feld = feld; } }

const neueId = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), b => (b % 36).toString(36)).join('');
const KAT_AUS = ['Lebensmittel', 'Mensa und Café', 'Wohnen', 'Mobilität', 'Studium', 'Gesundheit', 'Handy und Abos', 'Freizeit', 'Kleidung', 'Geschenke und Spenden', 'Sonstiges'];
const KAT_EIN = ['Arbeit', 'BAföG', 'Stipendium', 'Familie', 'Erstattung', 'Sonstiges'];

const feld = (name, eingabe, hinweis, mehr = '') => html`<label class="feld" ${mehr}><span>${name}</span>${eingabe}${hinweis ? html`<small>${hinweis}</small>` : ''}</label>`;
const geldfeld = (name, wert, mehr = '', platzhalter = '0,00') => html`<input name="${name}" inputmode="decimal" autocomplete="off" placeholder="${platzhalter}" value="${wert ? geldFeld(wert) : ''}" ${mehr}>`;
const wahl = (name, werte, aktuell) => html`<select name="${name}" id="${name}">${werte.map(([w, t]) => html`<option value="${w}" ${String(w) === String(aktuell ?? '') ? 'selected' : ''}>${t}</option>`)}</select>`;
const radios = (name, werte, aktuell, klasse = '') => html`<div class="wahl ${klasse}">${werte.map(([w, t, h]) => html`<label><input type="radio" name="${name}" value="${w}" ${w === aktuell ? 'checked' : ''}><span>${t}${h ? html`<small>${h}</small>` : ''}</span></label>`)}</div>`;
const gruppe = (titel, inhalt, mehr = '') => html`<fieldset class="feld" ${mehr}><legend>${titel}</legend>${inhalt}</fieldset>`;
const wenn = b => html([`data-wenn="${b}"`]);
const PFLICHT = html(['required']), FOKUS = html(['required autofocus class="geldgross"']);
const tagwahl = tag => wahl('tag', [...Array.from({ length: 30 }, (_, i) => [i + 1, `am ${i + 1}.`]), [31, 'am letzten Tag']], tag);

function geldAus(fd, name, { null: darfNull = false, leer = false, minus = false } = {}) {
  const text = fd.get(name), wert = leseGeld(text);
  if (!String(text || '').trim()) { if (leer) return 0; throw new Eingabefehler('Trage einen Betrag ein.', name); }
  if (wert === null) throw new Eingabefehler('Diesen Betrag kann ich nicht lesen. Schreibe ihn zum Beispiel als 12,50.', name);
  if (!minus && wert < 0) throw new Eingabefehler('Der Betrag darf nicht negativ sein.', name);
  if (!darfNull && wert === 0) throw new Eingabefehler('Der Betrag muss größer als null sein.', name);
  return wert;
}
function datumAus(fd, name, leer = false) {
  const d = fd.get(name);
  if (!d && leer) return undefined;
  if (!istDatum(d)) throw new Eingabefehler('Wähle ein gültiges Datum.', name);
  return d;
}
function textAus(fd, name, was) {
  const t = String(fd.get(name) || '').trim();
  if (!t && was) throw new Eingabefehler(`Gib ${was} an.`, name);
  return t.slice(0, 200);
}

function kategorien(o, art, aktuell) {
  const eigene = new Set([...o.buchungen, ...o.regeln].filter(b => b.art === art && b.kat).map(b => b.kat));
  if (aktuell) eigene.add(aktuell);
  const liste = [...new Set([...(art === 'ein' ? KAT_EIN : KAT_AUS), ...eigene])];
  return html`${wahl(`kat-${art}`, [...liste.map(k => [k, k]), ['+', 'Eigene Kategorie …']], aktuell || (art === 'ein' ? 'Sonstiges' : 'Lebensmittel'))}
    <input name="katneu-${art}" placeholder="Name der Kategorie" aria-label="Name der Kategorie" maxlength="40" ${wenn(`kat-${art}=+`)}>`;
}
const katAus = (fd, art) => (fd.get(`kat-${art}`) === '+' ? textAus(fd, `katneu-${art}`, 'einen Namen für die Kategorie') : fd.get(`kat-${art}`));

// ---------- Einzelne Buchungen ----------

export function buchung(z, b, vorgabe = {}) {
  const { o, heute } = z.lage, h = heute;
  const art = b?.art || vorgabe.art || 'aus';
  const einfach = !b || ((b.art === 'ein' || b.art === 'aus') && !b.regel);
  const woche = z.lage.einkauf, frei = z.lage.ueberschuss;
  const umfang = b ? (b.einkauf && woche ? 'einkauf' : b.alltag ? 'alltag' : 'unerwartet') : vorgabe.umfang || (woche ? 'einkauf' : 'alltag');
  const katAnfang = art !== 'aus' ? '' : b ? b.kat : vorgabe.umfang === 'unerwartet' ? 'Sonstiges' : '';
  let selbst = !!vorgabe.umfang; // Art der Ausgabe von Hand gewählt: dann nicht mehr nach der Kategorie richten
  const bekannt = new Map(o.buchungen.filter(x => !x.regel && !x.plan && x.text).sort((x, y) => x.u - y.u).map(x => [x.text.toLowerCase(), x]));
  return {
    titel: b ? 'Buchung bearbeiten' : 'Eintragen', knopf: b ? 'Speichern' : 'Eintragen',
    inhalt: html`
      ${einfach ? html`<div class="feld" role="radiogroup" aria-label="Art">${radios('art', [['aus', 'Ausgabe'], ['ein', 'Einnahme']], art, 'reihe')}</div>` : html`<input type="hidden" name="art" value="${art}">`}
      ${feld('Betrag', geldfeld('betrag', b ? (art === 'korrektur' ? b.betrag : Math.abs(b.betrag)) : 0, FOKUS))}
      ${feld(b?.plan ? 'Text' : 'Wofür?', html`<input name="text" maxlength="120" autocomplete="off" list="texte" value="${b?.text || ''}" placeholder="${b ? '' : 'z. B. Mensa'}"><datalist id="texte">${[...new Set([...bekannt.values()].map(x => x.text))].slice(-60).map(t => html`<option value="${t}"></option>`)}</datalist>`)}
      ${einfach ? html`
        <div class="feld" ${wenn('art=aus')}><label for="kat-aus">Kategorie</label>${kategorien(o, 'aus', katAnfang)}</div>
        <div class="feld" ${wenn('art=ein')}><label for="kat-ein">Kategorie</label>${kategorien(o, 'ein', art === 'ein' ? b?.kat : '')}</div>
        ${gruppe('Art der Ausgabe', radios('umfang', [
          ...(woche ? [['einkauf', 'Einkauf', woche.rest ? `Geht vom Einkaufsbudget der Woche ab, noch ${geld(woche.rest)} übrig.` : 'Das Einkaufsbudget dieser Woche ist aufgebraucht.']] : []),
          ['alltag', 'Alltag', 'Geht vom Budget dieses Tages ab.'],
          z.lage.grenze ? ['unerwartet', 'Unerwartet oder extra', frei ? `Geht zuerst vom frei verfügbaren Geld ab (${geld(frei)}), dann von allen Tagen bis zum nächsten Eingang.` : 'Wird auf alle Tage bis zum nächsten Eingang verteilt.']
            : ['unerwartet', 'Unerwartet', 'Wird auf alle Tage bis zum nächsten Eingang verteilt.']], umfang), wenn('art=aus'))}` : ''}
      ${feld('Datum', html`<input type="date" name="datum" required value="${b?.datum || h}">`, einfach ? 'Liegt es in der Zukunft, wird der Betrag bis dahin eingeplant.' : '')}`,
    beiEingabe(form, name) {
      if (name === 'umfang') selbst = true;
      if (b || (name !== 'text' && name !== 'kat-aus')) return;
      const treffer = name === 'text' && bekannt.get(form.text.value.trim().toLowerCase());
      const kat = treffer && form[`kat-${treffer.art}`];
      if (kat && treffer.art === form.art.value && [...kat.options].some(x => x.value === treffer.kat)) kat.value = treffer.kat;
      if (woche && !selbst && (treffer || name === 'kat-aus')) form.umfang.value = treffer?.einkauf || form['kat-aus'].value === 'Lebensmittel' ? 'einkauf' : 'alltag';
    },
    async speichern(fd) {
      const a = fd.get('art'), betrag = geldAus(fd, 'betrag', { minus: a === 'korrektur' }), datum = datumAus(fd, 'datum');
      const vz = a === 'korrektur' ? 1 : b && !einfach ? Math.sign(b.betrag) || -1 : a === 'ein' ? 1 : -1;
      const satz = { ...(b || { id: buchungsId(monatVon(datum), neueId()), t: 'b' }), art: a, betrag: vz * betrag, datum, text: textAus(fd, 'text') };
      if (einfach) {
        satz.kat = katAus(fd, a);
        delete satz.alltag; delete satz.einkauf;
        if (a === 'aus' && fd.get('umfang') === 'alltag' && datum <= h) satz.alltag = true;
        if (a === 'aus' && fd.get('umfang') === 'einkauf') satz.einkauf = true;
      }
      return { saetze: [satz], meldung: b ? 'Gespeichert' : `${geld(betrag)} ${a === 'ein' ? 'eingenommen' : datum > h ? 'eingeplant' : 'eingetragen'}` };
    },
    loeschen: b && (() => ({ loesche: [b.id], meldung: 'Buchung gelöscht' })),
  };
}

// Ein Termin einer Regel oder eines Sparplans fällt diesmal anders aus
export function termin(z, e) {
  const { o } = z.lage, regel = o.regeln.find(r => r.id === e.regel);
  return {
    titel: `${e.name}: diesmal anders`,
    inhalt: html`<p class="leise" style="margin-top:.4rem">Gilt nur für dieses eine Mal. Die Regel selbst bleibt, wie sie ist.</p>
      ${feld('Betrag', geldfeld('betrag', Math.abs(e.betrag), FOKUS))}
      ${feld('Datum', html`<input type="date" name="datum" required value="${e.datum}">`)}`,
    async speichern(fd) {
      const satz = { id: e.id, t: 'b', art: e.art, betrag: Math.sign(e.betrag) * geldAus(fd, 'betrag'), datum: datumAus(fd, 'datum'), text: e.name, kat: e.kat, regel: e.regel, plan: e.plan };
      if (regel && !regel.auto) satz.offen = true;
      return { saetze: [satz], meldung: 'Termin geändert' };
    },
    loeschen: () => ({ loesche: [e.id], meldung: `${e.name} fällt diesmal aus` }), loeschText: 'Fällt diesmal aus',
    weiter: e.plan ? { text: 'Sparplan ändern', tun: 'plan', id: e.plan } : regel ? { text: 'Regel ändern', tun: 'regel', id: regel.id } : null,
  };
}

export function bestaetigen(z, p) {
  const ein = p.art === 'ein';
  return {
    titel: ein ? `${p.name} ist da` : `${p.name} ist bezahlt`, knopf: 'Bestätigen',
    inhalt: html`${feld('Tatsächlicher Betrag', geldfeld('betrag', p.betrag, FOKUS))}
      ${feld(ein ? 'Eingegangen am' : 'Bezahlt am', html`<input type="date" name="datum" required max="${z.lage.heute}" value="${ein ? z.lage.heute : p.datum}">`)}`,
    async speichern(fd) {
      const datum = datumAus(fd, 'datum');
      if (datum > z.lage.heute) throw new Eingabefehler('Das Datum liegt in der Zukunft.', 'datum');
      const alt = z.lage.o.alle.get(p.id);
      const satz = { ...(alt && !alt.del ? alt : {}), id: p.id, t: 'b', art: p.art, betrag: (ein ? 1 : -1) * geldAus(fd, 'betrag'), datum, text: p.name, kat: p.kat, regel: p.regel };
      delete satz.offen;
      return { saetze: [satz], meldung: `${p.name} gebucht` };
    },
    loeschen: () => ({ loesche: [p.id], meldung: `${p.name} fällt diesmal aus` }), loeschText: 'Fällt diesmal aus',
  };
}

// ---------- Regeln ----------

export function regel(z, r, vorgabe = {}) {
  const { o, heute } = z.lage, art = r?.art || vorgabe.art || 'aus', ein = art === 'ein';
  const lies = fd => {
    const intervall = +fd.get('intervall'), auto = fd.get('auto') === 'ja';
    const satz = { ...(r || { id: `r${neueId()}`, t: 'r' }), art, name: textAus(fd, 'name'), betrag: leseGeld(fd.get('betrag')) || 0, tag: +fd.get('tag'),
      wochenende: fd.get('wochenende'), intervall, auto, verspaetung: ein && !auto ? +fd.get('verspaetung') : 0, kat: fd.get(`kat-${art}`),
      ab: istDatum(fd.get('ab')) ? fd.get('ab') : heute, bis: istDatum(fd.get('bis')) ? fd.get('bis') : undefined, startMonat: intervall > 1 ? fd.get('startMonat') : undefined };
    if (r && auto && !r.auto && satz.ab < heute) satz.ab = heute; // Altes nicht nachträglich buchen
    return satz;
  };
  const monate = Array.from({ length: 12 }, (_, i) => monatPlus(monatVon(heute), i)).map(m => [m, monatName(m)]);
  if (r?.startMonat && !monate.some(([m]) => m === r.startMonat)) monate.unshift([r.startMonat, monatName(r.startMonat)]);
  return {
    titel: r ? `${r.name} bearbeiten` : ein ? 'Regelmäßige Einnahme' : 'Regelmäßige Ausgabe',
    inhalt: html`${feld('Name', html`<input name="name" required autofocus maxlength="60" autocomplete="off" value="${r?.name || ''}" placeholder="${ein ? 'z. B. BAföG' : 'z. B. Miete'}">`)}
      <div class="zwei">${feld('Betrag', geldfeld('betrag', r?.betrag, PFLICHT))}${feld('Tag im Monat', tagwahl(r?.tag || 1))}</div>
      <div class="feld"><label for="kat-${art}">Kategorie</label>${kategorien(o, art, r?.kat || (ein ? 'Arbeit' : 'Wohnen'))}</div>
      ${gruppe('Buchen', radios('auto', ein
        ? [['nein', 'Ich bestätige den Eingang', 'Gut, wenn Tag oder Betrag schwanken.'], ['ja', 'Von selbst am Termin', 'Gut bei festen Zahlungen.']]
        : [['ja', 'Von selbst am Termin', 'Gut für Lastschriften und Daueraufträge.'], ['nein', 'Ich bestätige die Zahlung', 'Gut für Rechnungen, die du selbst überweist.']], (r ? r.auto : !ein) ? 'ja' : 'nein'))}
      ${ein ? feld('Kann sich verspäten', wahl('verspaetung', [[0, 'nein'], [1, 'um 1 Tag'], ...[2, 3, 5, 7, 10, 14].map(n => [n, `um bis zu ${n} Tage`])], r?.verspaetung || 0), 'Das Tagesbudget rechnet vorsichtig bis zum spätesten Tag.', wenn('auto=nein')) : ''}
      <p class="leise klein" id="vorschau" style="margin-top:.9rem" aria-live="polite"></p>
      <details ${r && (r.intervall > 1 || r.bis) ? html(['open']) : ''}><summary>Rhythmus, Wochenende, Beginn und Ende</summary>
        <div class="zwei">${feld('Wie oft', wahl('intervall', [[1, 'jeden Monat'], [2, 'alle 2 Monate'], [3, 'vierteljährlich'], [6, 'halbjährlich'], [12, 'jährlich']], r?.intervall || 1))}
        ${feld('Nächstes Mal im', wahl('startMonat', monate, r?.startMonat || monate[1][0]), '', wenn('intervall=2|3|6|12'))}</div>
        ${feld('Fällt der Tag auf Wochenende oder Feiertag', wahl('wochenende', [['vorher', 'am Bankarbeitstag davor'], ['nachher', 'am Bankarbeitstag danach'], ['genau', 'genau an diesem Tag']], r?.wochenende || (ein ? 'vorher' : 'nachher')))}
        <div class="zwei">${feld('Gilt ab', html`<input type="date" name="ab" value="${r?.ab || heute}">`)}${feld('Endet am (optional)', html`<input type="date" name="bis" value="${r?.bis || ''}">`)}</div></details>`,
    beiEingabe(form) {
      const t = termine(lies(new FormData(form)), plusTage(heute, -1), plusTage(heute, 800)).filter(x => x.datum >= heute).slice(0, 3);
      form.querySelector('#vorschau').textContent = t.length ? `Nächste Termine: ${t.map(x => `${tagKurz(x.datum)}${x.datum.slice(0, 4)}`).join(' · ')}` : 'Mit diesen Angaben gibt es keinen kommenden Termin.';
    },
    async speichern(fd) {
      textAus(fd, 'name', 'einen Namen'); geldAus(fd, 'betrag');
      const satz = { ...lies(fd), kat: katAus(fd, art) };
      if (satz.bis && satz.bis < satz.ab) throw new Eingabefehler('Das Ende liegt vor dem Beginn.', 'bis');
      return { saetze: [satz], meldung: `${satz.name} gespeichert` };
    },
    loeschen: r && (() => ({ loesche: [r.id, ...o.buchungen.filter(b => b.regel === r.id && (b.datum > heute || b.offen)).map(b => b.id)], meldung: `${r.name} gelöscht. Frühere Buchungen bleiben.` })),
  };
}

// ---------- Sparen ----------

export function plan(z, p) {
  const { o, heute, topf } = z.lage, hat = p ? topf.get(p.id) || 0 : 0;
  const lies = fd => {
    const modus = fd.get('modus');
    return { ...(p || { id: `p${neueId()}`, t: 'p', start: 0 }), modus, name: textAus(fd, 'name'), ziel: leseGeld(fd.get('ziel')) || 0,
      bis: modus === 'ziel' && istDatum(fd.get('bis')) ? fd.get('bis') : undefined, rate: modus === 'rate' ? leseGeld(fd.get('rate')) || 0 : undefined,
      prozent: modus === 'prozent' ? parseFloat(String(fd.get('prozent')).replace(',', '.')) || 0 : undefined, tag: +fd.get('tag'), ab: p?.ab || heute, aufGiro: fd.get('ort') === 'giro' };
  };
  return {
    titel: p ? `${p.name} bearbeiten` : 'Neuer Sparplan',
    inhalt: html`${gruppe('Wie willst du sparen?', radios('modus', [
        ['ziel', 'Betrag bis zu einem Datum', 'Die Monatsrate wird berechnet und passt sich an.'],
        ['rate', 'Feste Monatsrate', 'Jeden Monat derselbe Betrag, mit oder ohne Ziel.'],
        ['prozent', 'Anteil vom Einkommen', 'Prozentsatz von jeder regelmäßigen Einnahme.'],
        ['frei', 'Frei einzahlen', 'Ohne feste Rate, wann immer etwas übrig ist.']], p?.modus || 'ziel'))}
      ${feld('Name', html`<input name="name" required maxlength="60" autocomplete="off" value="${p?.name || ''}" placeholder="z. B. Urlaub, Notgroschen, Laptop">`)}
      <div class="zwei">${feld('Zielbetrag', geldfeld('ziel', p?.ziel), 'Außer bei „bis zu einem Datum“ freiwillig.')}
        ${feld('Fertig bis', html`<input type="date" name="bis" value="${p?.bis || plusTage(heute, 182)}">`, '', wenn('modus=ziel'))}
        ${feld('Monatsrate', geldfeld('rate', p?.rate), '', wenn('modus=rate'))}
        ${feld('Anteil in Prozent', html`<input name="prozent" inputmode="decimal" autocomplete="off" value="${p?.prozent ? String(p.prozent).replace('.', ',') : '10'}">`, '', wenn('modus=prozent'))}</div>
      ${feld('Rate geht ab', tagwahl(p?.tag || 1), '', wenn('modus=ziel|rate'))}
      ${p ? '' : feld('Schon angespart (freiwillig)', geldfeld('start', 0))}
      ${gruppe('Wo liegt das Geld?', radios('ort', [['extra', 'Auf einem extra Konto', 'Tagesgeld, Sparbuch oder Bargeld.'], ['giro', 'Es bleibt auf dem Girokonto', 'Kassensturz hält es dort für dich zurück.']], p?.aufGiro ? 'giro' : 'extra'))}
      <p class="leise klein" id="vorschau" style="margin-top:.9rem" aria-live="polite"></p>`,
    beiEingabe(form) {
      const fd = new FormData(form), s = lies(fd), hier = p ? hat : leseGeld(fd.get('start')) || 0, aus = form.querySelector('#vorschau');
      aus.textContent = '';
      if (s.modus !== 'ziel' && s.modus !== 'rate') return;
      const t = termine({ tag: s.tag, ab: s.ab, wochenende: 'genau', bis: s.bis }, heute, s.bis || plusTage(heute, 366)).filter(x => !o.alle.has(buchungsId(x.monat, s.id)));
      if (!t.length) { if (s.modus === 'ziel') aus.textContent = 'Bis zu diesem Datum gibt es keinen Ratentermin mehr.'; return; }
      const rate = planRate(s, hier, t[0].datum);
      if (rate > 0) aus.textContent = s.modus === 'ziel' ? `Das sind ${t.length} ${t.length === 1 ? 'Rate' : 'Raten'} zu ${geld(rate)}, die erste am ${datumVoll(t[0].datum)}.` : `Erste Rate am ${datumVoll(t[0].datum)}.${s.ziel ? ` Fertig nach ${Math.ceil((s.ziel - hier) / s.rate)} Raten.` : ''}`;
    },
    async speichern(fd) {
      textAus(fd, 'name', 'einen Namen');
      const modus = fd.get('modus');
      geldAus(fd, 'ziel', { leer: modus !== 'ziel', null: modus !== 'ziel' });
      if (modus === 'ziel' && datumAus(fd, 'bis') <= heute) throw new Eingabefehler('Das Zieldatum muss in der Zukunft liegen.', 'bis');
      if (modus === 'rate') geldAus(fd, 'rate');
      const s = lies(fd);
      if (modus === 'prozent' && !(s.prozent > 0 && s.prozent <= 100)) throw new Eingabefehler('Der Anteil muss zwischen 0 und 100 Prozent liegen.', 'prozent');
      const saetze = [s];
      if (!p) {
        const start = geldAus(fd, 'start', { leer: true, null: true });
        if (start && s.aufGiro) saetze.push({ id: buchungsId(monatVon(heute), neueId()), t: 'b', art: 'spar', betrag: -start, datum: heute, text: `${s.name}: schon angespart`, plan: s.id, startbetrag: true });
        else s.start = start;
      }
      return { saetze, meldung: `${s.name} gespeichert` };
    },
    loeschen: p && (() => ({
      saetze: [...(hat > 0 ? [{ id: buchungsId(monatVon(heute), neueId()), t: 'b', art: 'spar', betrag: hat, datum: heute, text: `${p.name} aufgelöst`, plan: p.id, zweck: true }] : []),
        ...(o.einst.restplan?.plan === p.id ? [{ id: 'e:restplan', t: 'e', wert: null }] : [])],
      loesche: [p.id, ...o.buchungen.filter(b => b.plan === p.id && b.datum > heute).map(b => b.id)],
      meldung: hat > 0 ? `${p.name} aufgelöst, ${geld(hat)} sind wieder frei` : `${p.name} gelöscht` })),
    loeschText: hat > 0 ? 'Auflösen' : 'Löschen',
  };
}

export function einzahlen(z, p, vorschlag = 0) {
  const { heute, o } = z.lage;
  return {
    titel: p ? `In „${p.name}“ einzahlen` : 'Rest vom Sparziel einzahlen', knopf: 'Einzahlen',
    inhalt: html`${p ? '' : feld('Sparplan', wahl('plan', o.plaene.map(x => [x.id, x.name])))}
      ${feld('Betrag', geldfeld('betrag', vorschlag, FOKUS), `Verfügbar sind ${geld(z.lage.saldo)}.`)}${feld('Datum', html`<input type="date" name="datum" required value="${heute}">`)}`,
    async speichern(fd) {
      const q = p || o.plaene.find(x => x.id === fd.get('plan')), betrag = geldAus(fd, 'betrag'), datum = datumAus(fd, 'datum');
      return { saetze: [{ id: buchungsId(monatVon(datum), neueId()), t: 'b', art: 'spar', betrag: -betrag, datum, text: q.name, plan: q.id }], meldung: `${geld(betrag)} in „${q.name}“ eingezahlt` };
    },
  };
}

export function entnehmen(z, p) {
  const { heute, topf, o } = z.lage, hat = topf.get(p.id) || 0;
  return {
    titel: `Aus „${p.name}“ entnehmen`, knopf: 'Entnehmen',
    inhalt: html`${feld('Betrag', geldfeld('betrag', 0, FOKUS), `Im Sparplan sind ${geld(hat)}.`)}
      ${gruppe('Was passiert damit?', radios('zweck', [['bezahlt', 'Direkt etwas davon bezahlt', 'Wird als Ausgabe eingetragen, dein Tagesbudget bleibt gleich.'], ['frei', 'Zurück ins verfügbare Geld', 'Dein Tagesbudget steigt.']], 'bezahlt'))}
      <div ${wenn('zweck=bezahlt')}>${feld('Wofür?', html`<input name="text" maxlength="120" value="${p.name}">`)}<div class="feld"><label for="kat-aus">Kategorie</label>${kategorien(o, 'aus', 'Sonstiges')}</div></div>`,
    async speichern(fd) {
      const betrag = geldAus(fd, 'betrag'), m = monatVon(heute), bezahlt = fd.get('zweck') === 'bezahlt';
      if (betrag > hat) throw new Eingabefehler(`Im Sparplan sind nur ${geld(hat)}.`, 'betrag');
      const saetze = [{ id: buchungsId(m, neueId()), t: 'b', art: 'spar', betrag, datum: heute, text: p.name, plan: p.id, ...(bezahlt ? { zweck: true } : {}) }];
      if (bezahlt) saetze.push({ id: buchungsId(m, neueId()), t: 'b', art: 'aus', betrag: -betrag, datum: heute, text: textAus(fd, 'text') || p.name, kat: katAus(fd, 'aus') });
      return { saetze, meldung: `${geld(betrag)} entnommen` };
    },
  };
}

export function sparziel(z) {
  const { o, heute } = z.lage, m = monatVon(heute), n = monatPlus(m, 1);
  const jetzt = sparzielFuer(o, m), dann = sparzielFuer(o, n), rp = o.einst.restplan;
  return {
    titel: 'Monatliches Sparziel',
    inhalt: html`${feld('So viel will ich im Monat sparen', geldfeld('betrag', dann || jetzt, html(['autofocus class="geldgross"'])), 'Raten aus Sparplänen zählen mit. 0 schaltet das Ziel aus.')}
      ${gruppe('Gilt ab', radios('ab', [[m, monatName(m)], [n, monatName(n)]], jetzt || +heute.slice(8) <= 10 ? m : n, 'reihe'))}
      ${feld('Was am Monatsende noch fehlt', wahl('rest', [['', 'nur im Budget zurückhalten'], ...o.plaene.map(p => [p.id, `in „${p.name}“ einzahlen`])], rp?.plan || ''), o.plaene.length ? '' : 'Mit einem Sparplan kann der Rest automatisch eingezahlt werden.')}`,
    async speichern(fd) {
      const betrag = geldAus(fd, 'betrag', { null: true, leer: true }), ab = fd.get('ab'), rest = fd.get('rest');
      const saetze = [{ id: `z:${ab}`, t: 'z', betrag }];
      if ((rp?.plan || '') !== rest) saetze.push({ id: 'e:restplan', t: 'e', wert: rest ? { plan: rest, ab } : null });
      return { saetze, loesche: o.ziele.filter(x => x.id.slice(2) > ab).map(x => x.id), meldung: betrag ? `Sparziel ${geld(betrag)} ab ${monatName(ab)}` : 'Sparziel ausgeschaltet' };
    },
  };
}

// ---------- Konto und Budget ----------

export function start(z) {
  return {
    titel: 'Dein Kontostand heute', knopf: 'Los geht’s',
    inhalt: html`${feld('Kontostand', geldfeld('betrag', 0, FOKUS), 'So viel, wie deine Bank gerade anzeigt.')}
      ${feld('Sicherheitspuffer (freiwillig)', geldfeld('puffer', 0), 'Dieser Betrag bleibt immer übrig und wird nie ins Tagesbudget gerechnet.')}`,
    async speichern(fd) {
      return { saetze: [{ id: 'e:start', t: 'e', wert: { betrag: geldAus(fd, 'betrag', { minus: true, null: true }), datum: z.heute } }, { id: 'e:puffer', t: 'e', wert: geldAus(fd, 'puffer', { leer: true, null: true }) }], ziel: 'heute' };
    },
  };
}

export function kontostand(z) {
  const { bankstand, heute, aufGiro } = z.lage;
  return {
    titel: 'Kontostand abgleichen', knopf: 'Angleichen',
    inhalt: html`${feld('Was zeigt deine Bank gerade?', geldfeld('betrag', 0, FOKUS), `Kassensturz rechnet mit ${geld(bankstand)}${aufGiro ? `, davon ${geld(aufGiro)} in Sparplänen` : ''}.`)}
      <p class="leise klein" style="margin-top:.9rem">Ein Unterschied wird als Buchung „Kontoabgleich“ eingetragen. Dein heutiges Tagesbudget gilt dadurch nicht als ausgegeben.</p>`,
    async speichern(fd) {
      const diff = geldAus(fd, 'betrag', { minus: true, null: true }) - bankstand;
      if (!diff) return { meldung: 'Stimmt genau überein' };
      return { saetze: [{ id: buchungsId(monatVon(heute), neueId()), t: 'b', art: 'korrektur', betrag: diff, datum: heute, text: 'Kontoabgleich' }], meldung: `Um ${geld(Math.abs(diff))} ${diff > 0 ? 'erhöht' : 'verringert'}` };
    },
  };
}

export function einkauf(z) {
  const { o, heute } = z.lage, alt = o.einst.einkauf?.betrag ? o.einst.einkauf : null, w = wochenstart(heute), n = plusTage(w, 7);
  return {
    titel: 'Einkaufsbudget pro Woche',
    inhalt: html`${feld('So viel brauche ich pro Woche', geldfeld('betrag', alt?.betrag, FOKUS), 'Gilt von Montag bis Sonntag. Das Geld liegt getrennt vom Tagesbudget bereit, was am Sonntag übrig ist, wird wieder frei.')}
      ${alt ? '' : gruppe('Beginnt', radios('ab', [[w, 'diese Woche', 'Der volle Betrag gilt bis Sonntag.'], [n, 'nächste Woche', `ab ${tagKurz(n)}`]], [1, 2, 3, 4].includes(wochentag(heute)) ? w : n, 'reihe'))}
      <p class="leise klein" id="vorschau" style="margin-top:.9rem" aria-live="polite"></p>`,
    beiEingabe(form) {
      const wert = leseGeld(form.betrag.value);
      form.querySelector('#vorschau').textContent = wert > 0 ? `Im Monat sind das im Schnitt ${geld(Math.round(wert * 365.25 / 84))}.` : '';
    },
    async speichern(fd) {
      const betrag = geldAus(fd, 'betrag');
      return { saetze: [{ id: 'e:einkauf', t: 'e', wert: { betrag, ab: alt?.ab || fd.get('ab') } }], meldung: `Einkaufsbudget ${geld(betrag)} pro Woche` };
    },
    loeschen: alt && (() => ({ saetze: [{ id: 'e:einkauf', t: 'e', wert: null }], meldung: 'Einkaufsbudget ausgeschaltet' })), loeschText: 'Ausschalten',
  };
}

export function budget(z) {
  const e = z.lage.o.einst;
  return {
    titel: 'Tages- und Wochenendbudget',
    inhalt: html`<div class="zwei">${feld('Höchstens pro Werktag', geldfeld('hoechstW', e.hoechst?.werktag, '', 'ohne Grenze'))}${feld('Höchstens pro Wochenendtag', geldfeld('hoechstWe', e.hoechst?.wochenende, '', 'wie Werktag'), '', wenn('faktor=1|1.5|2|2.5|3|4'))}</div>
      <p class="leise klein" id="vorschau" style="margin-top:.4rem" aria-live="polite"></p>
      ${feld('Wochenendgeld pausieren unter', geldfeld('schwelle', e.schwelle, '', 'nie pausieren'), 'Liegt das Budget pro Werktag darunter, fällt das Wochenendgeld am nächsten Wochenende aus: Diese Tage bekommen dann ein normales Tagesbudget. Reicht das nicht, setzt auch das Wochenende danach aus.')}
      ${gruppe('Das ist Wochenende', html`<div class="wahl reihe">${[[5, 'Freitag'], [6, 'Samstag'], [0, 'Sonntag']].map(([w, t]) => html`<label><input type="checkbox" name="tage" value="${w}" ${e.wochenendtage.includes(w) ? 'checked' : ''}><span>${t}</span></label>`)}</div>`)}
      ${feld('Wochenendgeld', wahl('faktor', [[1, 'pro Tag so viel wie ein Werktag'], ...[1.5, 2, 2.5, 3, 4].map(n => [n, `pro Tag ${String(n).replace('.', ',')}-mal so viel wie ein Werktag`]), ['fest', 'fester Betrag pro Wochenende']], e.wochenendfest ? 'fest' : e.wochenendfaktor))}
      <div ${wenn('faktor=fest')}>${feld('Festbetrag pro Wochenende', geldfeld('fest', e.wochenendfest), 'Was am ersten Tag übrig bleibt, gibt es am nächsten dazu.')}<p class="leise klein" id="festtext" style="margin-top:.4rem" aria-live="polite"></p></div>
      ${feld('Sicherheitspuffer', geldfeld('puffer', e.puffer), 'Bleibt immer übrig.')}
      <label class="haken"><input type="checkbox" name="glaetten" ${e.glaetten ? 'checked' : ''}><span>Gleichmäßig verteilen<small class="leise klein" style="display:block">Ist der nächste Eingang klein, bleibt schon vorher Geld für die Zeit danach übrig. Ohne Haken wird alles bis zum nächsten Eingang verteilt.</small></span></label>`,
    beiEingabe(form) {
      const w = leseGeld(form.hoechstW.value) || 0, fest = form.faktor.value === 'fest', we = fest ? 0 : leseGeld(form.hoechstWe.value) || 0, f = +form.faktor.value;
      const tage = form.querySelectorAll('[name=tage]:checked').length, betrag = leseGeld(form.fest.value) || 0;
      form.querySelector('#festtext').textContent = fest && betrag > 0 && tage ? `Das sind ${geld(Math.floor(betrag / tage))} pro Tag. Reicht das Geld dafür nicht, fällt das Wochenendgeld aus.` : '';
      form.hoechstWe.placeholder = w && !fest ? geldFeld(w * f) : 'ohne Grenze';
      form.querySelector('#vorschau').textContent = fest ? (w ? `Höchstens ${geld(w)} an Werktagen. Was darüber hinaus übrig ist, bleibt zur freien Verfügung.` : 'Alles Geld neben dem Festbetrag wird auf die Werktage verteilt.') : w || we
        ? `Höchstens ${w ? `${geld(w)} an Werktagen und ` : ''}${geld(we || w * f)} an Wochenendtagen. ${w ? 'Was darüber hinaus übrig ist, bleibt zur freien Verfügung.' : 'Was dort übrig bleibt, bekommen die Werktage.'}`
        : 'Ohne Grenze wird alles Geld auf die Tage verteilt.';
    },
    async speichern(fd) {
      const werktag = geldAus(fd, 'hoechstW', { leer: true, null: true }), wochenende = geldAus(fd, 'hoechstWe', { leer: true, null: true });
      const schwelle = geldAus(fd, 'schwelle', { leer: true, null: true });
      if (werktag && schwelle > werktag) throw new Eingabefehler(`Mehr als ${geld(werktag)} pro Werktag lässt deine Obergrenze nicht zu. Wähle einen kleineren Betrag.`, 'schwelle');
      const fest = fd.get('faktor') === 'fest', tage = fd.getAll('tage').map(Number);
      if (fest && !tage.length) throw new Eingabefehler('Wähle mindestens einen Tag als Wochenende.', 'tage');
      return { saetze: [['hoechst', werktag || wochenende ? { werktag, wochenende } : null], ['schwelle', schwelle], ['wochenendfest', fest ? geldAus(fd, 'fest') : 0], ['puffer', geldAus(fd, 'puffer', { leer: true, null: true })], ['wochenendtage', tage], ['wochenendfaktor', fest ? e.wochenendfaktor : +fd.get('faktor')], ['glaetten', fd.has('glaetten')]]
        .filter(([k, w]) => JSON.stringify(e[k]) !== JSON.stringify(w)).map(([k, wert]) => ({ id: `e:${k}`, t: 'e', wert })), meldung: 'Gespeichert' };
    },
  };
}
