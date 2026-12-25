// Einkaufsbudget pro Woche und Obergrenze für das Tagesbudget
import test from 'node:test';
import assert from 'node:assert/strict';
import * as D from '../docs/js/datum.js';
import * as K from '../docs/js/kern.js';

let zaehler = 1000;
const satz = s => ({ u: ++zaehler, m: 1, ...s });
const einst = (name, wert) => satz({ id: `e:${name}`, t: 'e', wert });
const start = (betrag, datum) => einst('start', { betrag, datum });
const regel = (id, art, betrag, tag, mehr = {}) => satz({ id, t: 'r', art, name: id, betrag, tag, wochenende: 'genau', intervall: 1, ab: '2026-12-25', auto: art === 'aus', ...mehr });
const buchung = (id, betrag, datum, mehr = {}) => satz({ id: `b_${datum.slice(0, 7).replace('-', '')}_${id}`, t: 'b', art: betrag < 0 ? 'aus' : 'ein', betrag, datum, text: id, ...mehr });

// Fr 25.12.2026, Eingang Do 31.12.: 4 Werktage + 2 Wochenendtage × 2 = 8 Anteile
const HEUTE = '2026-12-25';
const grund = [start(50000, HEUTE), regel('Gehalt', 'ein', 60000, 31)];
const woche = einst('einkauf', { betrag: 6000, ab: '2026-12-21' });

test('Woche beginnt am Montag', () => {
  assert.equal(D.wochenstart('2026-12-21'), '2026-12-21');
  assert.equal(D.wochenstart('2026-12-27'), '2026-12-21');
  assert.equal(D.wochenstart('2027-01-01'), '2026-12-28');
});

test('Einkaufsbudget wird vor dem Tagesbudget zurückgelegt', () => {
  const l = K.lage([...grund, woche], HEUTE);
  assert.equal(l.rechnung.einkauf, -12000);        // diese Woche und die Woche ab 28.12.
  assert.equal(l.heuteBudget, 4750);               // (500 − 120) / 8
  assert.deepEqual([l.einkauf.von, l.einkauf.bis, l.einkauf.rest], ['2026-12-21', '2026-12-27', 6000]);
  assert.equal(l.ueberschuss, 0);
  assert.equal(l.grenze, null);
});

test('Einkauf im Rahmen ändert das Tagesbudget nicht, darüber verteilt es sich', () => {
  const kauf = (betrag, datum = HEUTE) => K.lage([...grund, woche, buchung('Markt', -betrag, datum, { einkauf: true })], HEUTE);
  let l = kauf(4000);
  assert.deepEqual([l.heuteBudget, l.heuteRest, l.heuteAusgegeben, l.einkauf.rest, l.saldo], [4750, 4750, 0, 2000, 46000]);
  l = kauf(7500);
  assert.deepEqual([l.heuteBudget, l.einkauf.rest, l.einkauf.ueber], [4562, 0, 1500]); // (380 − 15) / 8
  l = kauf(2500, '2026-12-29');                    // geplanter Einkauf zählt nicht doppelt
  assert.deepEqual([l.heuteBudget, l.rechnung.einkauf, l.rechnung.geplant], [4750, -12000, 0]);
  l = kauf(4000, '2026-12-22');                    // vor dem Startdatum gekauft: Woche ist trotzdem schon angebrochen
  assert.deepEqual([l.saldo, l.einkauf.rest, l.rechnung.einkauf], [50000, 2000, -8000]);
});

test('Neue Woche: Rest wird frei, neues Einkaufsgeld liegt bereit; späterer Beginn', () => {
  const l = K.lage([...grund, woche], '2026-12-28');
  assert.equal(l.heuteBudget, Math.floor((50000 - 6000) / 3));
  assert.equal(l.einkauf.von, '2026-12-28');
  const spaeter = K.lage([...grund, einst('einkauf', { betrag: 6000, ab: '2026-12-28' })], HEUTE);
  assert.equal(spaeter.einkauf, null);
  assert.equal(spaeter.rechnung.einkauf, -6000);
  assert.equal(K.lage([...grund, einst('einkauf', null)], HEUTE).heuteBudget, 6250);
});

test('Obergrenze: Überschuss bleibt frei, Unerwartetes geht zuerst davon ab', () => {
  const g = [...grund, einst('hoechst', { werktag: 2000, wochenende: 0 })];
  let l = K.lage(g, HEUTE);
  assert.deepEqual([l.heuteBudget, l.satzWochenende, l.ueberschuss], [2000, 4000, 34000]); // 500 − 4×20 − 2×40
  assert.deepEqual([l.rechnung.tagesbudgets, l.rechnung.spaeter], [-16000, 0]);
  assert.equal(l.tage[5].saldoAbend, 34000);       // am Abend vor dem Eingang ist genau der Überschuss da
  l = K.lage([...g, buchung('Reparatur', -10000, HEUTE)], HEUTE);
  assert.deepEqual([l.heuteBudget, l.ueberschuss], [2000, 24000]);
  l = K.lage([...g, buchung('Essen', -5000, HEUTE, { alltag: true })], HEUTE); // 30 über dem Tagesbudget
  assert.deepEqual([l.heuteRest, l.ausUeberschuss, l.ueberschuss, l.tage[1].budget], [-3000, 3000, 31000, 4000]);
  l = K.lage([...g, buchung('Teuer', -40000, HEUTE)], HEUTE); // mehr als der Überschuss: Tagesbudgets sinken
  assert.deepEqual([l.ueberschuss, l.heuteBudget], [0, 1250]);
  assert.equal(K.lage(g, '2026-12-26').ueberschuss, 36000); // gestern nichts ausgegeben: 20 mehr übrig
});

test('Obergrenze nur am Wochenende: abgeschnittenes Geld geht an die Werktage', () => {
  const l = K.lage([start(12000, HEUTE), regel('Gehalt', 'ein', 60000, 31), einst('hoechst', { werktag: 0, wochenende: 2000 })], HEUTE);
  assert.deepEqual([l.heuteBudget, l.satzWochenende, l.ueberschuss], [2000, 2000, 0]); // (120 − 2×20) / 4
  assert.equal(K.verteile(100, [{ n: 5, gewicht: 1, grenze: Infinity }, { n: 0, gewicht: 2, grenze: 3 }]), 20);
  assert.equal(K.verteile(100, [{ n: 5, gewicht: 1, grenze: 8 }, { n: 1, gewicht: 2, grenze: 30 }]), 15); // beide voll
  assert.ok(K.verteile(-50, [{ n: 5, gewicht: 1, grenze: 8 }]) < 0);
});

test('Überschuss deckt feste Ausgaben nach dem nächsten Eingang', () => {
  const s = [start(50000, HEUTE), regel('Klein', 'ein', 10000, 31), buchung('Kaution', -40000, '2027-01-05'), einst('hoechst', { werktag: 2000, wochenende: 0 })];
  const l = K.lage(s, HEUTE);
  assert.equal(l.ueberschuss, 4000);               // 500 + 100 − 400 − 160
  assert.equal(l.rechnung.spaeter, -30000);
  assert.equal(l.rechnung.spaeterBis, '2027-01-31');
  assert.equal(l.heuteBudget, 2000);
  assert.equal(l.rechnung.frei + l.rechnung.spaeter + l.rechnung.tagesbudgets, l.ueberschuss);
  const glatt = K.lage([...s, einst('glaetten', true)], HEUTE); // gleichmäßig: auch die Tage bis 31.1. zählen
  assert.equal(glatt.ueberschuss, 0);
  assert.equal(glatt.rechnung.spaeterBis, '2027-01-31');
  assert.equal(glatt.rechnung.frei + glatt.rechnung.spaeter + glatt.rechnung.tagesbudgets, 0);
});

test('Warnung: Wer den Überschuss ganz ausgibt, hat nach einem knappen Eingang wenig', () => {
  const s = [start(50000, HEUTE), regel('Bafög', 'ein', 60000, 31), regel('Miete', 'aus', 50000, 2), einst('hoechst', { werktag: 1500, wochenende: 0 })];
  const l = K.lage(s, HEUTE);
  assert.equal(l.ueberschuss, 38000);              // 500 − 4×15 − 2×30
  assert.equal(l.danach.satzWerktag, 1200);        // (380 + 600 − 500) / (22 Werktage + 9 Wochenendtage × 2)
  assert.equal(l.danach.ohneUeberschuss, Math.floor(10000 / 40));
  const danach = K.lage([...s, buchung('Weg', -38000, HEUTE)], HEUTE).danach;
  assert.equal(danach.satzWerktag, l.danach.ohneUeberschuss); // die Warnung sagt genau das voraus
});

test('Simulation: Tagesbudget, Einkaufsgeld und Überschuss lassen sich immer ganz ausgeben', () => {
  let saat = 11, geprueft = 0, mitUeberschuss = 0;
  const zufall = n => (saat = (saat * 48271) % 2147483647) % n;
  for (let lauf = 0; lauf < 40; lauf++) {
    const glaetten = lauf % 2 === 0, puffer = zufall(3) * 2500, betrag = 2000 + zufall(5000);
    const werktag = lauf % 4 === 3 ? 0 : 500 + zufall(2000), wochenende = lauf % 3 ? 0 : 800 + zufall(3000);
    const m = new Map([start(120000 + zufall(90000), HEUTE), einst('puffer', puffer), einst('glaetten', glaetten), einst('wochenendfaktor', 1 + zufall(5) / 2),
      einst('einkauf', { betrag, ab: lauf % 5 ? '2026-12-21' : '2026-12-28' }), einst('hoechst', werktag || wochenende ? { werktag, wochenende } : null),
      regel('E1', 'ein', 110000 + zufall(40000), 1 + zufall(31), { auto: true, wochenende: 'vorher' }),
      regel('E2', 'ein', 5000 + zufall(20000), 1 + zufall(31), { auto: true }),
      regel('A1', 'aus', 20000 + zufall(20000), 1 + zufall(31), { wochenende: 'nachher' })].map(s => [s.id, s]));
    let vorher = null;
    for (let i = 0; i < 90; i++) {
      const heute = D.plusTage(HEUTE, i), wo = `Lauf ${lauf} ${heute}`;
      for (const s of K.faelligeSaetze(m, heute)) m.set(s.id, s);
      const bis = D.plusTage(heute, 2); // geprüft werden heute und morgen
      let l = K.lage(m, heute, bis);
      if (l.fehlbetrag) { vorher = null; if (glaetten) break; }
      if (l.grenze) assert.ok(l.tage.every(t => t.budget <= (t.wochenende ? l.grenze.wochenende : l.grenze.werktag)), wo);
      if (vorher && !vorher.tage[1].ereignisse.some(e => e.art === 'ein'))
        assert.ok(l.heuteBudget < vorher.tage[1].budget + 60 && (glaetten || l.heuteBudget > vorher.tage[1].budget - 60), `${wo}: ${vorher.tage[1].budget} → ${l.heuteBudget}`);
      // Einkaufen, spätestens am Sonntag der ganze Rest
      if (l.einkauf?.rest && (zufall(4) === 0 || l.einkauf.bis === heute)) {
        const kauf = l.einkauf.bis === heute ? l.einkauf.rest : 1 + zufall(l.einkauf.rest);
        m.set(`k${i}`, buchung(`k${i}`, -kauf, heute, { einkauf: true }));
        const n = K.lage(m, heute, bis);
        assert.deepEqual([n.heuteBudget, n.ueberschuss], [l.heuteBudget, l.ueberschuss], wo);
        l = n;
      }
      if (l.ueberschuss && zufall(6) === 0) {
        m.set(`x${i}`, buchung(`x${i}`, -l.ueberschuss, heute));
        const n = K.lage(m, heute, bis);
        assert.ok(n.ueberschuss <= 1 && Math.abs(n.heuteBudget - l.heuteBudget) <= 1 && !!n.fehlbetrag === !!l.fehlbetrag, `${wo}: Überschuss ${l.ueberschuss}`);
        l = n; mitUeberschuss++;
      }
      if (l.heuteBudget > 0) m.set(`t${i}`, buchung(`t${i}`, -l.heuteBudget, heute, { alltag: true }));
      const danach = K.lage(m, heute, bis);
      assert.equal(danach.heuteRest, 0);
      if (!l.fehlbetrag || l.fehlbetrag.spaeter) assert.ok(danach.saldo >= puffer, `${wo}: ${danach.saldo} < ${puffer}`);
      vorher = danach; geprueft++;
    }
  }
  assert.ok(geprueft > 2000 && mitUeberschuss > 50, `${geprueft} Tage, ${mitUeberschuss}-mal Überschuss ausgegeben`);
});
