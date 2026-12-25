// Fester Betrag für das ganze Wochenende statt eines Vielfachen vom Werktag
import test from 'node:test';
import assert from 'node:assert/strict';
import * as D from '../docs/js/datum.js';
import * as K from '../docs/js/kern.js';

let zaehler = 1000;
const satz = s => ({ u: ++zaehler, m: 1, ...s });
const einst = (name, wert) => satz({ id: `e:${name}`, t: 'e', wert });
const regel = (id, art, betrag, tag, mehr = {}) => satz({ id, t: 'r', art, name: id, betrag, tag, wochenende: 'genau', intervall: 1, ab: '2026-12-25', auto: art === 'aus', ...mehr });
const alltag = (betrag, datum) => satz({ id: `a${datum}${zaehler}`, t: 'b', art: 'aus', alltag: true, betrag: -betrag, datum });
const am = (l, d) => l.tage.find(t => t.datum === d);

// Fr 25.12.2026 bis zum Eingang am Do 31.12.: 4 Werktage und ein Wochenende
const HEUTE = '2026-12-25';
const woche = (betrag, fest, ...mehr) => [einst('start', { betrag, datum: HEUTE }), regel('Gehalt', 'ein', 200000, 31), einst('wochenendfest', fest), ...mehr];

test('Der Festbetrag wird zurückgelegt, die Werktage teilen sich den Rest', () => {
  let l = K.lage(woche(50000, 6000), HEUTE);
  assert.deepEqual([l.heuteBudget, am(l, '2026-12-26').budget, am(l, '2026-12-27').budget, l.wochenenden[0].budget], [11000, 3000, 3000, 6000]); // (500 − 60) / 4
  assert.deepEqual([l.festbetrag, l.satzWochenende, l.pause, l.grenze], [{ wochenende: 6000, tag: 3000 }, 3000, null, null]);
  assert.equal(am(l, '2026-12-30').saldoAbend, 0);
  assert.equal(am(l, '2027-01-02').budget, 3000);  // auch nach dem nächsten Eingang
  l = K.lage(woche(50000, 5000, einst('wochenendtage', [5, 6, 0])), HEUTE); // drei Tage zu 16,66
  assert.deepEqual([l.heuteBudget, l.satzWerktag], [1666, 15000]);
  assert.equal(K.lage(woche(50000, 0), HEUTE).festbetrag, null);
});

test('Was am Samstag übrig bleibt, gibt es am Sonntag dazu, und umgekehrt', () => {
  const so = betrag => K.lage(woche(50000, 6000, ...(betrag ? [alltag(betrag, '2026-12-26')] : [])), '2026-12-27');
  assert.deepEqual([0, 1000, 3000, 4500, 6000, 7000].map(b => so(b).heuteBudget), [6000, 5000, 3000, 1500, 0, 0]);
  assert.equal(so(4500).satzWerktag, Math.floor((50000 - 6000) / 3)); // die Werktage merken davon nichts
  assert.equal(so(7000).satzWerktag, Math.floor((50000 - 7000) / 3)); // erst was über den Festbetrag hinausgeht
  const sa = K.lage(woche(50000, 6000, alltag(4500, '2026-12-26')), '2026-12-26');
  assert.deepEqual([sa.heuteRest, sa.tage[1].budget], [-1500, 1500]);
});

test('Mit Obergrenze: Überziehen geht erst vom Rest des Wochenendes ab, dann vom freien Geld', () => {
  const s = b => woche(50000, 6000, einst('hoechst', { werktag: 2000, wochenende: 900 }), ...(b ? [alltag(b, '2026-12-26')] : [])); // die Wochenendgrenze gilt beim Festbetrag nicht
  assert.deepEqual([K.lage(s(0), '2026-12-26').ueberschuss, K.lage(s(0), '2026-12-26').heuteBudget], [38000, 3000]); // 500 − 60 − 3 × 20
  for (const [b, aus] of [[4500, 0], [7000, 1000]]) {
    const heute = K.lage(s(b), '2026-12-26'), morgen = K.lage(s(b), '2026-12-27');
    assert.deepEqual([heute.ausUeberschuss, heute.ueberschuss, morgen.ueberschuss], [aus, 38000 - aus, 38000 - aus]);
  }
});

test('Reicht das Geld für den Festbetrag nicht, bekommen alle Tage gleich viel', () => {
  const l = K.lage(woche(5000, 6000), HEUTE);
  assert.deepEqual([l.heuteBudget, am(l, '2026-12-26').budget, l.pause.ohne, l.pause.reicht], [833, 833, 0, true]); // 50 / 6
  for (const betrag of [0, -5000]) {
    const leer = K.lage(woche(betrag, 6000), HEUTE);
    assert.deepEqual([leer.heuteBudget, am(leer, '2026-12-26').budget, leer.pause], [0, 0, null]);
  }
});

test('Schwelle und Festbetrag zusammen', () => {
  let l = K.lage(woche(10000, 6000, einst('schwelle', 1200)), HEUTE); // (100 − 60) / 4 = 10,00
  assert.deepEqual([l.heuteBudget, am(l, '2026-12-26').budget, l.pause.ohne], [1666, 1666, 1000]); // 100 / 6
  assert.equal(K.lage(woche(10000, 6000, einst('schwelle', 1000)), HEUTE).pause, null);
  l = K.lage(woche(10000, 2000, einst('schwelle', 3000)), HEUTE);     // 20 pro Werktag, 10 am Wochenende: Eine Pause brächte nichts
  assert.deepEqual([l.heuteBudget, am(l, '2026-12-26').budget, l.pause], [2000, 1000, null]);
});

test('Kein Werktag mehr vor dem Eingang: Was über den Festbetrag hinausgeht, bleibt für danach', () => {
  const s = betrag => K.lage([einst('start', { betrag, datum: '2027-01-02' }), regel('Gehalt', 'ein', 200000, 4, { ab: '2027-01-02' }), einst('wochenendfest', 6000)], '2027-01-02');
  let l = s(10000);
  assert.deepEqual([l.heuteBudget, l.satzWerktag, l.pause, l.rechnung.spaeter, am(l, '2027-01-03').saldoAbend], [3000, 0, null, -4000, 4000]);
  l = s(4000);
  assert.deepEqual([l.heuteBudget, l.satzWerktag, l.rechnung.spaeter], [2000, 2000, 0]);
  assert.ok([...l.tage, ...s(10000).tage].every(t => Number.isFinite(t.budget) && Number.isFinite(t.saldoAbend)));
});

test('Drei Monate Tag für Tag mit Festbetrag: Die Vorschau tritt ein, der Festbetrag wird nie überschritten', () => {
  let saat = 17, pausen = 0, bezahlt = 0;
  const zufall = n => (saat = (saat * 48271) % 2147483647) % n;
  for (let lauf = 0; lauf < 16; lauf++) {
    const fest = 3000 + zufall(6000), genau = lauf % 2 === 0, puffer = zufall(3) * 2500; // genau: immer das ganze Budget, sonst zufällig viel
    const m = new Map([einst('start', { betrag: 50000 + zufall(60000), datum: HEUTE }), einst('puffer', puffer), einst('wochenendfest', fest), einst('wochenendtage', lauf % 3 ? [6, 0] : [5, 6, 0]),
      einst('schwelle', lauf % 4 ? 500 + zufall(1000) : 0), einst('hoechst', lauf % 4 === 1 ? { werktag: 1600 + zufall(900), wochenende: 0 } : null), einst('glaetten', !genau && lauf % 3 === 0),
      regel('E1', 'ein', 70000 + zufall(40000), 1 + zufall(31), { auto: true, wochenende: 'vorher' }), regel('E2', 'ein', 5000 + zufall(20000), 1 + zufall(31), { auto: true }),
      regel('A1', 'aus', 20000 + zufall(20000), 1 + zufall(31), { wochenende: 'nachher' })].map(s => [s.id, s]));
    for (const s of K.faelligeSaetze(m, HEUTE)) m.set(s.id, s);
    const { schwelle } = K.ordne(m).einst, amWochenende = new Map();
    for (const v of K.lage(m, HEUTE).tage) {
      const wo = `Lauf ${lauf} ${v.datum}`, kurz = D.plusTage(v.datum, 2);
      for (const s of K.faelligeSaetze(m, v.datum)) m.set(s.id, s);
      const l = K.lage(m, v.datum, kurz), t = l.tage[0];
      assert.ok(Number.isFinite(l.heuteBudget) && Number.isFinite(l.ueberschuss) && Number.isFinite(l.rechnung.spaeter), wo);
      if (genau) {
        assert.equal(t.pausiert, v.pausiert, `${wo}: Pause vorhergesagt ${v.pausiert}`);
        assert.ok(Math.abs(l.heuteBudget - v.budget) <= 60, `${wo}: vorhergesagt ${v.budget}, eingetreten ${l.heuteBudget}`);
      }
      if (l.pause) pausen++;
      if (l.ueberschuss && zufall(8) === 0 && !genau) { // das freie Geld lässt sich ganz ausgeben, ohne die Tagesbudgets zu ändern
        m.set(`x${v.datum}`, satz({ id: `x${v.datum}`, t: 'b', art: 'aus', betrag: -l.ueberschuss, datum: v.datum }));
        assert.ok(Math.abs(K.lage(m, v.datum, kurz).heuteBudget - l.heuteBudget) <= 1, wo);
      }
      const aus = genau || zufall(3) === 0 ? l.heuteBudget : zufall(l.heuteBudget + 1);
      if (t.wochenende && !t.pausiert) {
        bezahlt++;
        const w = D.wochenstart(v.datum), summe = (amWochenende.get(w) || 0) + aus;
        assert.ok(summe <= fest, `${wo}: ${summe} von ${fest}`); amWochenende.set(w, summe);
        if (schwelle && l.heuteBudget && l.rechnung.werktage) assert.ok(l.satzWerktag >= Math.min(schwelle, fest / l.o.einst.wochenendtage.length, l.grenze?.werktag || Infinity) - 1, `${wo}: ${l.satzWerktag} < ${schwelle}`);
      }
      if (aus) m.set(`t${v.datum}`, satz({ id: `t${v.datum}`, t: 'b', art: 'aus', alltag: true, betrag: -aus, datum: v.datum }));
      if (!l.fehlbetrag) assert.ok(K.saldoAm(K.ordne(m), v.datum) >= puffer, wo);
    }
  }
  assert.ok(pausen > 100 && bezahlt > 100, `${pausen} Tage mit Pause, ${bezahlt} Tage mit Festbetrag`);
});
