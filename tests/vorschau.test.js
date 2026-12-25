// Vorausrechnung über drei Monate
import test from 'node:test';
import assert from 'node:assert/strict';
import * as D from '../docs/js/datum.js';
import * as K from '../docs/js/kern.js';

let zaehler = 1000;
const satz = s => ({ u: ++zaehler, m: 1, ...s });
const einst = (name, wert) => satz({ id: `e:${name}`, t: 'e', wert });
const regel = (id, art, betrag, tag, mehr = {}) => satz({ id, t: 'r', art, name: id, betrag, tag, wochenende: 'genau', intervall: 1, ab: '2026-12-25', auto: art === 'aus', ...mehr });
const HEUTE = '2026-12-25';
const grund = (betrag = 50000) => [einst('start', { betrag, datum: HEUTE }), einst('wochenendfaktor', 1)];
const semester = betrag => regel('Semesterbeitrag', 'aus', betrag, 15, { intervall: 6, startMonat: '2027-02' });

test('Die Vorschau reicht drei Monate und dann bis zum Monatsende, auch über kurze Monate', () => {
  assert.equal(K.vorschauEnde(HEUTE), '2027-03-31');
  assert.equal(K.vorschauEnde('2026-11-30'), '2027-02-28');
  const { tage } = K.lage(grund(), HEUTE);
  assert.deepEqual([tage[0].datum, tage.at(-1).datum, tage.length], [HEUTE, '2027-03-31', 97]);
});

test('Von Hand nachgerechnet: drei Monate mit Miete und Semesterbeitrag', () => {
  const l = K.lage([...grund(), regel('Gehalt', 'ein', 60000, 31), regel('Miete', 'aus', 30000, 5), semester(28000)], HEUTE);
  const am = d => l.tage.find(t => t.datum === d);
  assert.equal(am('2026-12-30').budget, 8333);     // 500 / 6 Tage, 2 Cent bleiben
  assert.equal(am('2026-12-31').budget, 967);      // (600 − 300 + 0,02) / 31 Tage, 25 Cent bleiben
  assert.equal(am('2027-01-31').budget, 72);       // (600 − 300 − 280 + 0,25) / 28 Tage, 9 Cent bleiben
  assert.equal(am('2027-02-28').budget, 968);      // (600 − 300 + 0,09) / 31 Tage
  assert.equal(am('2027-02-27').saldoAbend, 9);
  assert.ok(am('2027-02-15').ereignisse.some(e => e.name === 'Semesterbeitrag'));
  assert.deepEqual([l.engpass, l.leerAb, l.fehlbetrag], [null, null, null]);
});

test('Ein Engpass in einem späteren Monat wird gemeldet', () => {
  const l = K.lage([...grund(), regel('Gehalt', 'ein', 60000, 31), regel('Miete', 'aus', 30000, 5), semester(40000)], HEUTE);
  assert.equal(l.fehlbetrag, null);                // heute noch kein Problem
  assert.deepEqual(l.engpass, { ab: '2027-01-31', bis: '2027-02-28', ausPuffer: 0, betrag: 9975 }); // 600 − 300 − 400 + 0,25
  // Mit 150 € Puffer wird nur der Puffer angebrochen: am Ende des Zeitraums sind noch 50,25 € da
  const p = K.lage([...grund(65000), einst('puffer', 15000), regel('Gehalt', 'ein', 60000, 31), regel('Miete', 'aus', 30000, 5), semester(40000)], HEUTE);
  assert.deepEqual([p.engpass.ausPuffer, p.engpass.betrag, p.tage.find(t => t.datum === '2027-02-27').saldoAbend], [9975, 0, 5025]);
});

test('Ohne weiteren Eingang endet das Budget, statt Geld zu verplanen, das es nicht gibt', () => {
  let l = K.lage(grund(30000), HEUTE);
  assert.deepEqual([l.tage[29].budget, l.tage[30].budget, l.leerAb], [1000, 0, '2027-01-24']);
  assert.equal(l.tage.at(-1).saldoAbend, 0);
  // Eine Einnahme, die im Januar endet
  l = K.lage([...grund(30000), regel('Job', 'ein', 60000, 10, { bis: '2027-01-31' })], HEUTE);
  assert.equal(l.leerAb, '2027-02-09');
  assert.ok(l.tage.every(t => t.saldoAbend >= 0));
  assert.equal(K.lage([...grund(30000), einst('hoechst', { werktag: 200, wochenende: 0 })], HEUTE).leerAb, null); // Überschuss reicht weiter
});

test('Stand am Monatsende: Abzüge zum Monatswechsel sind dabei, auch wenn die Bank später bucht', () => {
  // 31.1. und 28.2.2027 sind Sonntage: Die Miete geht erst am Montag ab, das Gehalt kommt schon am Freitag davor
  const s = [...grund(80000), regel('Gehalt', 'ein', 90000, 31, { auto: true, wochenende: 'vorher' }), regel('Miete', 'aus', 40000, 31, { wochenende: 'nachher' }), regel('Strom', 'aus', 6000, 1, { wochenende: 'nachher' }), regel('Handy', 'aus', 1000, 4)];
  const { monatsenden, tage } = K.lage(s, HEUTE), namen = e => e.abzuege.map(a => a.name).sort().join();
  assert.deepEqual(monatsenden.map(e => e.datum), ['2026-12-31', '2027-01-31', '2027-02-28', '2027-03-31']);
  assert.deepEqual(monatsenden.map(namen), ['Strom', 'Miete,Strom', 'Miete,Strom', 'Strom']); // Handy am 4. gehört nicht mehr zum Monatswechsel
  assert.deepEqual(monatsenden.map(e => e.konto - e.betrag), [6000, 46000, 46000, 6000]);
  for (const e of monatsenden) assert.equal(e.konto, tage.find(t => t.datum === e.datum).saldoAbend);
  // Kommt das neue Gehalt am 1., bezahlt es die Abzüge vom 1. selbst. Die Miete vom 31. gehört trotzdem noch zum alten Monat.
  const erster = K.lage([...grund(200000), regel('Gehalt', 'ein', 90000, 1, { auto: true }), regel('Miete', 'aus', 40000, 31, { wochenende: 'nachher' }), regel('Strom', 'aus', 6000, 1, { wochenende: 'nachher' })], HEUTE);
  assert.deepEqual(erster.monatsenden.map(namen), ['', 'Miete', 'Miete', '']);
  // Sparraten zum Monatsanfang zählen mit, das Einkaufsbudget der neuen Woche nicht
  const spar = K.lage([...s, satz({ id: 'rate', t: 'p', name: 'rate', modus: 'rate', rate: 5000, tag: 1, ab: HEUTE }), einst('einkauf', { betrag: 3000, ab: '2026-12-21' })], HEUTE);
  assert.equal(namen(spar.monatsenden[1]), 'Miete,Strom,rate');
});

test('Heute hängt nicht davon ab, wie weit die Vorschau reicht', () => {
  let saat = 21;
  const zufall = n => (saat = (saat * 48271) % 2147483647) % n;
  for (let lauf = 0; lauf < 150; lauf++) {
    const heute = D.plusTage(HEUTE, zufall(200));
    const m = new Map([einst('start', { betrag: 20000 + zufall(150000), datum: heute }), einst('puffer', zufall(3) * 2500), einst('glaetten', lauf % 2 === 0), einst('wochenendfaktor', 1 + zufall(5) / 2),
      einst('einkauf', zufall(3) ? { betrag: 2000 + zufall(4000), ab: '2026-12-21' } : null), einst('hoechst', zufall(4) ? { werktag: 500 + zufall(2500), wochenende: zufall(2) * 3000 } : null),
      regel('E1', 'ein', 60000 + zufall(90000), 1 + zufall(31), { verspaetung: zufall(4) }), regel('E2', 'ein', 5000 + zufall(20000), 1 + zufall(31), { auto: true, intervall: 1 + 2 * zufall(2), startMonat: '2027-01' }),
      regel('A1', 'aus', 20000 + zufall(30000), 1 + zufall(31), { wochenende: 'nachher' }), semester(zufall(30000))].map(s => [s.id, s]));
    for (const s of K.faelligeSaetze(m, heute)) m.set(s.id, s);
    const bild = l => [l.heuteBudget, l.heuteRest, l.ueberschuss, l.fehlbetrag, l.naechsterEingang, l.rechnung, l.tage.slice(0, 3)];
    assert.deepEqual(bild(K.lage(m, heute, D.plusTage(heute, 2))), bild(K.lage(m, heute)), `Lauf ${lauf} ${heute}`);
  }
});

test('Die Vorschau tritt ein: drei Monate Tag für Tag durchgespielt', () => {
  let saat = 5, tage = 0;
  const zufall = n => (saat = (saat * 48271) % 2147483647) % n;
  for (let lauf = 0; lauf < 12; lauf++) {
    const m = new Map([einst('start', { betrag: 90000 + zufall(60000), datum: HEUTE }), einst('puffer', zufall(3) * 2500), einst('wochenendfaktor', 1 + zufall(5) / 2),
      einst('einkauf', lauf % 3 ? { betrag: 2000 + zufall(4000), ab: '2026-12-21' } : null), einst('hoechst', lauf % 2 ? { werktag: 600 + zufall(1500), wochenende: 0 } : null),
      regel('E1', 'ein', 110000 + zufall(40000), 1 + zufall(31), { auto: true, wochenende: 'vorher' }), regel('E2', 'ein', 5000 + zufall(20000), 1 + zufall(31), { auto: true }),
      regel('A1', 'aus', 20000 + zufall(20000), 1 + zufall(31), { wochenende: 'nachher' }), semester(10000 + zufall(20000)),
      satz({ id: 'rate', t: 'p', name: 'rate', modus: 'rate', rate: zufall(4000), tag: 1 + zufall(28), ab: HEUTE }),
      satz({ id: 'zehnt', t: 'p', name: 'zehnt', modus: 'prozent', prozent: 5, ab: HEUTE }),
      satz({ id: 'z:2027-01', t: 'z', betrag: 9000 }), einst('restplan', { plan: 'rate', ab: '2027-01' })].map(s => [s.id, s]));
    for (const s of K.faelligeSaetze(m, HEUTE)) m.set(s.id, s); // wie in der App: Fälliges zuerst buchen
    const vorschau = K.lage(m, HEUTE).tage;
    for (const v of vorschau) {
      for (const s of K.faelligeSaetze(m, v.datum)) m.set(s.id, s);
      const kurz = D.plusTage(v.datum, 2);
      let l = K.lage(m, v.datum, kurz);
      if (l.einkauf?.rest) { m.set(`k${v.datum}`, satz({ id: `k${v.datum}`, t: 'b', art: 'aus', einkauf: true, betrag: -l.einkauf.rest, datum: v.datum })); l = K.lage(m, v.datum, kurz); }
      assert.ok(Math.abs(l.heuteBudget - v.budget) <= 60, `Lauf ${lauf} ${v.datum}: vorhergesagt ${v.budget}, eingetreten ${l.heuteBudget}`);
      if (l.heuteBudget) m.set(`t${v.datum}`, satz({ id: `t${v.datum}`, t: 'b', art: 'aus', alltag: true, betrag: -l.heuteBudget, datum: v.datum }));
      const abends = K.saldoAm(K.ordne(m), v.datum);
      assert.ok(Math.abs(abends - v.saldoAbend) <= 200, `Lauf ${lauf} ${v.datum}: abends ${v.saldoAbend} vorhergesagt, ${abends} eingetreten`);
      tage++;
    }
  }
  assert.equal(tage, 12 * 97);
});
