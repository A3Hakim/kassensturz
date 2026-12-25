import test from 'node:test';
import assert from 'node:assert/strict';
import * as D from '../docs/js/datum.js';
import * as K from '../docs/js/kern.js';
import { leseGeld, geld, html } from '../docs/js/format.js';

let zaehler = 1000;
const satz = s => ({ u: ++zaehler, m: 1, ...s });
const einst = (name, wert) => satz({ id: `e:${name}`, t: 'e', wert });
const start = (betrag, datum) => einst('start', { betrag, datum });
const regel = (id, art, betrag, tag, mehr = {}) => satz({ id, t: 'r', art, name: id, betrag, tag, wochenende: 'genau', intervall: 1, ab: '2026-12-01', auto: art === 'aus', ...mehr });
const buchung = (id, betrag, datum, mehr = {}) => satz({ id: `b_${datum.slice(0, 7).replace('-', '')}_${id}`, t: 'b', art: betrag < 0 ? 'aus' : 'ein', betrag, datum, text: id, ...mehr });
const alsMap = liste => new Map(liste.map(s => [s.id, s]));
const buche = (m, heute) => { for (const s of K.faelligeSaetze(m, heute)) m.set(s.id, s); return m; };

test('Datum: Monatslängen, Schaltjahr, Bankfeiertage', () => {
  assert.equal(D.imMonat('2027-02', 31), '2027-02-28');
  assert.equal(D.imMonat('2028-02', 30), '2028-02-29');
  assert.equal(D.monatPlus('2026-12', 1), '2027-01');
  assert.equal(D.monatPlus('2027-01', -13), '2025-12');
  assert.equal(D.wochentag('2026-12-25'), 5);
  assert.equal(D.bankarbeitstag('2026-12-25'), false);
  assert.equal(D.bankarbeitstag('2027-03-26'), false); // Karfreitag
  assert.equal(D.bankarbeitstag('2027-03-29'), false); // Ostermontag
  assert.equal(D.aufBankarbeitstag('2026-12-26', 'vorher'), '2026-12-24');
  assert.equal(D.aufBankarbeitstag('2027-01-01', 'nachher'), '2027-01-04');
  assert.equal(D.plusTage('2027-03-27', 2), '2027-03-29'); // Zeitumstellung
  assert.equal(D.istDatum('2027-02-30'), false);
});

test('Geldeingaben', () => {
  assert.equal(leseGeld('12,50'), 1250);
  assert.equal(leseGeld('1.234,56 €'), 123456);
  assert.equal(leseGeld('12.5'), 1250);
  assert.equal(leseGeld('1.200'), 120000);
  assert.equal(leseGeld('3,20 + 4,50'), 770);
  assert.equal(leseGeld('0,29'), 29);
  assert.equal(leseGeld('abc'), null);
  assert.equal(leseGeld(''), null);
  assert.equal(leseGeld('1,234'), null);
  assert.match(geld(-1250), /−12,50/);
  assert.equal(String(html`<b>${'<script>"'}</b>${[html`<i>1</i>`]}`), '<b>&lt;script&gt;&quot;</b><i>1</i>');
});

test('Termine: letzter Tag, Vorziehen über die Monatsgrenze, Rhythmus', () => {
  const r = regel('Bafög', 'ein', 1, 31, { wochenende: 'vorher' });
  assert.deepEqual(K.termine(r, '2026-12-25', '2027-03-15').map(t => t.datum), ['2026-12-31', '2027-01-29', '2027-02-26']);
  const miete = regel('Miete', 'aus', 1, 1, { wochenende: 'vorher' });
  assert.deepEqual(K.termine(miete, '2026-12-25', '2027-01-31'), [{ monat: '2027-01', datum: '2026-12-31' }]);
  assert.deepEqual(K.termine(miete, '2027-04-10', '2027-04-30'), [{ monat: '2027-05', datum: '2027-04-30' }]);
  const halb = regel('Semesterbeitrag', 'aus', 1, 15, { intervall: 6, startMonat: '2027-02' });
  assert.deepEqual(K.termine(halb, '2026-12-25', '2028-03-01').map(x => x.datum), ['2027-02-15', '2027-08-15', '2028-02-15']);
});

test('Beispiel von Hand nachgerechnet: Tages- und Wochenendbudget', () => {
  // Fr 25.12., Eingang Do 31.12. → 25.–30.12.: 4 Werktage + 2 Wochenendtage × 2 = 8 Anteile
  const s = [start(50000, '2026-12-25'), einst('puffer', 5000), einst('glaetten', false),
    regel('Gehalt', 'ein', 60000, 31, { ab: '2026-12-25' }), regel('Handy', 'aus', 1000, 28, { ab: '2026-12-25' })];
  const l = K.lage(s, '2026-12-25');
  assert.equal(l.naechsterEingang.datum, '2026-12-31');
  assert.equal(l.rechnung.frei, 44000);           // 500 − 50 − 10
  assert.equal(l.heuteBudget, 5500);              // 440 / 8
  assert.equal(l.satzWochenende, 11000);
  assert.deepEqual([l.wochenenden[0].von, l.wochenenden[0].bis, l.wochenenden[0].budget], ['2026-12-26', '2026-12-27', 22000]);
  assert.equal(l.tage[5].saldoAbend, 5000);       // am 30.12. bleibt genau der Puffer
});

test('Alltagsausgabe heute senkt nur heute, Überziehen senkt die Folgetage', () => {
  const grund = [start(50000, '2026-12-25'), einst('glaetten', false), einst('puffer', 6000), regel('Gehalt', 'ein', 60000, 31, { ab: '2026-12-25' })];
  const l0 = K.lage(grund, '2026-12-25');
  assert.equal(l0.heuteBudget, 5500);
  const l1 = K.lage([...grund, buchung('Mensa', -1500, '2026-12-25', { alltag: true })], '2026-12-25');
  assert.equal(l1.heuteBudget, 5500);
  assert.equal(l1.heuteRest, 4000);
  assert.equal(l1.tage[1].budget, 11000);
  const l2 = K.lage([...grund, buchung('Jacke', -9000, '2026-12-25', { alltag: true })], '2026-12-25');
  assert.equal(l2.heuteRest, -3500);
  assert.equal(l2.tage[1].budget, 10000);         // (440 − 90) / 7 × 2
  const l3 = K.lage([...grund, buchung('Reparatur', -8000, '2026-12-25')], '2026-12-25');
  assert.equal(l3.heuteBudget, 4500);             // unerwartet: verteilt auf alle Tage
  assert.equal(l3.heuteRest, 4500);
});

test('Glätten hält Geld für die Zeit nach einem kleinen Eingang zurück', () => {
  const s = [start(80000, '2026-12-31'), regel('Miete', 'aus', 40000, 1, { ab: '2027-01-01' }),
    regel('Nachhilfe', 'ein', 10000, 10, { ab: '2027-01-01' }), regel('BAföG', 'ein', 80000, 30, { ab: '2027-01-01' })];
  const mit = K.lage([...s, einst('wochenendfaktor', 1), einst('glaetten', true)], '2026-12-31');
  const ohne = K.lage([...s, einst('wochenendfaktor', 1)], '2026-12-31'); // Vorgabe: bis zum nächsten Eingang
  assert.deepEqual(ohne.danach, { ab: '2027-01-10', satzWerktag: 500 }); // 100 / 20 Tage
  assert.equal(ohne.heuteBudget, 4000);           // 400 / 10 Tage
  assert.equal(mit.heuteBudget, Math.floor(50000 / 30));
  assert.equal(mit.rechnung.spaeterBis, '2027-01-30');
  assert.ok(mit.rechnung.spaeter < 0);
  assert.equal(mit.naechsterEingang.datum, '2027-01-10');
});

test('Fehlbetrag wird gemeldet, Budget wird nie negativ', () => {
  const l = K.lage([start(20000, '2026-12-25'), regel('Miete', 'aus', 45000, 28, { ab: '2026-12-25' }), regel('Lohn', 'ein', 90000, 31, { ab: '2026-12-25' })], '2026-12-25');
  assert.equal(l.heuteBudget, 0);
  assert.deepEqual(l.fehlbetrag, { betrag: 25000, bis: '2026-12-31', spaeter: false });
});

test('Eingang ohne automatische Buchung zählt erst nach Bestätigung', () => {
  const lohn = regel('Lohn', 'ein', 90000, 20, { ab: '2026-12-01', verspaetung: 3 });
  const m = alsMap([start(10000, '2026-12-01'), lohn]);
  let l = K.lage(m, '2026-12-21');
  assert.equal(l.saldo, 10000);
  assert.equal(l.offen.length, 1);
  assert.equal(l.offen[0].ueberfaellig, false);
  assert.equal(l.naechsterEingang.datum, '2026-12-23'); // spätester Tag
  l = K.lage(m, '2026-12-25');
  assert.equal(l.offen[0].ueberfaellig, true);
  assert.equal(l.naechsterEingang.datum, '2027-01-23');
  m.set(l.offen[0].id, satz({ id: l.offen[0].id, t: 'b', art: 'ein', betrag: 88000, datum: '2026-12-24', text: 'Lohn', regel: lohn.id }));
  l = K.lage(m, '2026-12-25');
  assert.equal(l.saldo, 98000);
  assert.equal(l.offen.length, 0);
});

test('Automatische Buchungen: genau einmal, auch nach langer Pause; Regeländerung wirkt nur künftig', () => {
  const m = alsMap([start(100000, '2026-12-01'), regel('Miete', 'aus', 40000, 1)]);
  buche(m, '2027-02-15');
  assert.equal(K.saldoAm(K.ordne(m), '2027-02-15'), 100000 - 3 * 40000);
  assert.equal(K.faelligeSaetze(m, '2027-02-15').length, 0);
  m.set('Miete', { ...m.get('Miete'), betrag: 45000, u: ++zaehler });
  buche(m, '2027-03-01');
  assert.equal(K.saldoAm(K.ordne(m), '2027-03-01'), 100000 - 3 * 40000 - 45000);
  const id = K.buchungsId('2027-03', 'Miete');
  m.set(id, { id, t: 'b', del: true, m: 1, u: ++zaehler });
  assert.equal(K.faelligeSaetze(m, '2027-03-02').length, 0); // gelöscht bleibt gelöscht
});

test('Sparplan mit Zieldatum passt die Rate an', () => {
  const p = satz({ id: 'urlaub', t: 'p', name: 'Urlaub', modus: 'ziel', ziel: 60000, bis: '2027-06-30', tag: 2, ab: '2026-12-25' });
  const m = alsMap([start(500000, '2026-12-25'), p]);
  assert.deepEqual(K.planBild(K.ordne(m), p, '2026-12-25').naechste, { datum: '2027-01-02', betrag: 10000 });
  buche(m, '2027-01-05');
  m.set('b_202701_x', buchung('x', -20000, '2027-01-10', { art: 'spar', plan: 'urlaub' }));
  const b = K.planBild(K.ordne(m), p, '2027-01-10');
  assert.equal(b.topf, 30000);
  assert.deepEqual(b.naechste, { datum: '2027-02-02', betrag: 6000 });
  assert.equal(b.fertig, '2027-06-02');
  buche(m, '2027-08-01');
  assert.equal(K.toepfe(K.ordne(m), '2027-08-01').get('urlaub'), 60000);
});

test('Prozentplan spart vom Eingang und folgt einer Korrektur', () => {
  const p = satz({ id: 'pz', t: 'p', name: 'Zehnt', modus: 'prozent', prozent: 10, ab: '2026-12-01' });
  const m = alsMap([start(0, '2026-12-01'), regel('Lohn', 'ein', 90000, 5, { auto: true }), p]);
  buche(m, '2026-12-06');
  assert.equal(K.toepfe(K.ordne(m), '2026-12-06').get('pz'), 9000);
  const id = K.buchungsId('2026-12', 'Lohn');
  m.set(id, { ...m.get(id), betrag: 80000, m: 1, u: ++zaehler });
  buche(m, '2026-12-06');
  assert.equal(K.toepfe(K.ordne(m), '2026-12-06').get('pz'), 8000);
  assert.equal(K.faelligeSaetze(m, '2026-12-06').length, 0);
  m.set(id, { id, t: 'b', del: true, m: 1, u: ++zaehler });
  buche(m, '2026-12-06');
  assert.equal(K.toepfe(K.ordne(m), '2026-12-06').get('pz'), 0);
  assert.equal(K.saldoAm(K.ordne(m), '2026-12-06'), 0);
});

test('Sparziel: Rest wird zurückgehalten und am Monatsende eingezahlt', () => {
  const s = [start(100000, '2027-01-01'), satz({ id: 'z:2027-01', t: 'z', betrag: 15000 }),
    satz({ id: 'topf', t: 'p', name: 'Topf', modus: 'rate', rate: 5000, tag: 10, ab: '2027-01-01' }),
    regel('Lohn', 'ein', 90000, 1, { ab: '2027-01-05' }), einst('restplan', { plan: 'topf', ab: '2027-01' })];
  const m = alsMap(s);
  let l = K.lage(m, '2027-01-05');
  assert.equal(l.rechnung.sparen, -15000);        // 50 Rate + 100 Rest
  buche(m, '2027-01-31');
  assert.equal(K.gespartIm(K.ordne(m), '2027-01'), 15000);
  assert.equal(K.sparzielFuer(K.ordne(m), '2026-12'), 0);
  assert.equal(K.faelligeSaetze(m, '2027-01-31').length, 0);
});

test('Töpfe auf dem Girokonto zählen zum Bankstand, nicht zum verfügbaren Geld', () => {
  const l = K.lage([start(100000, '2026-12-25'), satz({ id: 'p1', t: 'p', name: 'x', modus: 'frei', aufGiro: true, ab: '2026-12-25' }),
    buchung('e', -30000, '2026-12-25', { art: 'spar', plan: 'p1' })], '2026-12-25');
  assert.equal(l.saldo, 70000);
  assert.equal(l.bankstand, 100000);
  assert.equal(l.heuteAusgegeben, 0);
});

test('Simulation: Wer jeden Tag sein Budget ausgibt, kommt immer bis zum nächsten Eingang', () => {
  let saat = 7;
  const zufall = n => (saat = (saat * 48271) % 2147483647) % n;
  for (let lauf = 0; lauf < 60; lauf++) {
    const glaetten = lauf % 2 === 0, puffer = zufall(4) * 2500;
    const m = alsMap([start(90000 + zufall(60000), '2026-12-25'), einst('puffer', puffer), einst('glaetten', glaetten),
      einst('wochenendfaktor', 1 + zufall(5) / 2), einst('wochenendtage', lauf % 3 ? [6, 0] : [5, 6, 0]),
      regel('E1', 'ein', 90000 + zufall(40000), 1 + zufall(31), { ab: '2026-12-25', auto: true, wochenende: 'vorher' }),
      regel('E2', 'ein', 5000 + zufall(30000), 1 + zufall(31), { ab: '2026-12-25', auto: true }),
      regel('A1', 'aus', 20000 + zufall(20000), 1 + zufall(31), { ab: '2026-12-25', wochenende: 'nachher' }),
      regel('A2', 'aus', 500 + zufall(5000), 1 + zufall(31), { ab: '2026-12-25' }),
      satz({ id: 'sp', t: 'p', name: 'sp', modus: 'rate', rate: zufall(6000), tag: 1 + zufall(28), ab: '2026-12-25' })]);
    let vorher = null;
    for (let i = 0; i < 120; i++) {
      const heute = D.plusTage('2026-12-25', i);
      buche(m, heute);
      const bis = D.plusTage(heute, 2); // geprüft werden heute und morgen
      const l = K.lage(m, heute, bis);
      if (l.fehlbetrag) { vorher = null; if (glaetten) break; }
      // Vorschau von gestern stimmt mit heute überein, solange kein neuer Eingang dazwischenkam
      if (vorher && !vorher.tage[1].ereignisse.some(e => e.art === 'ein'))
        assert.ok(l.heuteBudget < vorher.tage[1].budget + 60 && (glaetten || l.heuteBudget > vorher.tage[1].budget - 60), `Lauf ${lauf} ${heute}: ${vorher.tage[1].budget} → ${l.heuteBudget}`);
      if (l.heuteBudget > 0) m.set(`x${i}`, buchung(`x${i}`, -l.heuteBudget, heute, { alltag: true }));
      const danach = K.lage(m, heute, bis);
      assert.equal(danach.heuteRest, 0);
      if (!l.fehlbetrag || l.fehlbetrag.spaeter) assert.ok(danach.saldo >= puffer, `Lauf ${lauf}, ${heute}: ${danach.saldo} < ${puffer}`);
      vorher = danach;
    }
  }
});

test('Zusammenführen: Handänderung schlägt Automatik, Ergebnis hängt nicht von der Reihenfolge ab', () => {
  const auto = { id: 'x', m: 0, u: 50, betrag: 1 }, hand = { id: 'x', m: 1, u: 10, betrag: 2 }, neuer = { id: 'x', m: 1, u: 20, betrag: 3 };
  assert.ok(K.gewinnt(hand, auto) && !K.gewinnt(auto, hand));
  assert.ok(K.gewinnt(neuer, hand) && !K.gewinnt(hand, neuer));
  const a = { id: 'x', m: 0, u: 5, betrag: 1 }, b = { id: 'x', m: 0, u: 5, betrag: 2 };
  assert.notEqual(K.gewinnt(a, b), K.gewinnt(b, a));
  assert.equal(K.fachVon('b_202612_abc'), 'b-2026-12');
  assert.equal(K.fachVon('e:puffer'), 'stamm');
});

test('Rückgängig: ein zurückgenommener Termin lebt wieder auf, auch wenn er schon fällig ist', () => {
  const m = alsMap([start(100000, '2026-12-01'), regel('Miete', 'aus', 40000, 20), regel('Lohn', 'ein', 90000, 28)]);
  const id = K.buchungsId('2026-12', 'Lohn'), miete = K.buchungsId('2026-12', 'Miete');
  m.set(id, satz({ id, t: 'b', del: true }));
  assert.equal(K.lage(m, '2026-12-10').naechsterEingang.datum, '2027-01-28');
  m.set(id, satz({ id, t: 'b', del: true, frei: true }));
  assert.equal(K.lage(m, '2026-12-10').naechsterEingang.datum, '2026-12-28');
  m.set(miete, satz({ id: miete, t: 'b', del: true, frei: true }));
  const a = K.faelligeSaetze(m, '2026-12-21'), b = K.faelligeSaetze(new Map(m), '2026-12-22');
  assert.deepEqual(a, b);                                  // zwei Geräte, gleicher Satz
  assert.ok(K.gewinnt(a[0], m.get(miete)));                // schlägt den zurückgenommenen
  buche(m, '2026-12-21');
  assert.equal(K.saldoAm(K.ordne(m), '2026-12-21'), 60000);
  assert.equal(K.faelligeSaetze(m, '2026-12-21').length, 0);
});

test('Entnahme: direkt bezahlt ändert das Monatsziel nicht, Rückholen höchstens bis zum Ziel', () => {
  const grund = [start(100000, '2027-01-01'), satz({ id: 'z:2027-01', t: 'z', betrag: 10000 }), satz({ id: 'p', t: 'p', name: 'p', modus: 'frei', start: 90000, ab: '2027-01-01' })];
  const rest = s => -(K.kommendes(K.ordne(s), '2027-01-05', '2027-01-31').find(e => e.art === 'zielrest')?.betrag || 0);
  assert.equal(rest(grund), 10000);
  assert.equal(rest([...grund, buchung('x', 60000, '2027-01-04', { art: 'spar', plan: 'p', zweck: true })]), 10000);
  assert.equal(rest([...grund, buchung('x', 60000, '2027-01-04', { art: 'spar', plan: 'p' })]), 10000);
  assert.equal(rest([...grund, buchung('x', -4000, '2027-01-04', { art: 'spar', plan: 'p' })]), 6000);
});

test('Gerät ohne Netz bucht eine schon gelöschte Regel: Buchung wird zurückgezogen', () => {
  const u = Date.parse('2026-12-20T12:00:00');
  const m = alsMap([start(1000, '2026-12-01'), { id: 'r1', t: 'r', del: true, m: 1, u },
    { id: 'b_202701_r1', t: 'b', art: 'aus', betrag: -500, datum: '2027-01-02', regel: 'r1', m: 0, u: 5 }, { id: 'b_202612_r1', t: 'b', art: 'aus', betrag: -500, datum: '2026-12-02', regel: 'r1', m: 0, u: 5 }]);
  buche(m, '2027-01-03');
  assert.equal(m.get('b_202701_r1').del, true);
  assert.equal(K.saldoAm(K.ordne(m), '2027-01-03'), 500);
});

test('Seltene Eingänge werden auch in weiter Ferne gefunden', () => {
  const l = K.lage([start(90000, '2026-12-25'), regel('Stipendium', 'ein', 90000, 15, { intervall: 3, startMonat: '2027-03', ab: '2026-12-25' }), regel('Miete', 'aus', 10000, 1, { ab: '2026-12-25' }), einst('wochenendfaktor', 1)], '2026-12-25');
  assert.equal(l.naechsterEingang.datum, '2027-03-15');
  assert.equal(l.heuteBudget, Math.floor((90000 - 3 * 10000) / 80));
  assert.equal(K.lage([start(90000, '2026-12-25')], '2026-12-25').naechsterEingang, null);
});
