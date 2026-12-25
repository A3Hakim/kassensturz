// Schwelle für das Tagesbudget: Darunter pausiert das Wochenendgeld, die Tage bekommen ein normales Tagesbudget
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

// Fr 25.12.2026 bis zum Eingang am Do 31.12.: 4 Werktage + 2 Wochenendtage × 2 = 8 Anteile
const HEUTE = '2026-12-25';
const woche = (betrag, schwelle, ...mehr) => [einst('start', { betrag, datum: HEUTE }), regel('Gehalt', 'ein', 200000, 31), einst('schwelle', schwelle), ...mehr];
// Fr 1.1.2027 bis zum Eingang am So 31.1.: 21 Werktage + 9 Wochenendtage × 2 = 39 Anteile
const monat = (betrag, schwelle, ...mehr) => [einst('start', { betrag, datum: '2027-01-01' }), regel('Gehalt', 'ein', 200000, 31, { ab: '2027-01-01' }), einst('schwelle', schwelle), ...mehr];

test('Unter der Schwelle bekommt das Wochenende nur ein normales Tagesbudget', () => {
  const l = K.lage(woche(6000, 1000), HEUTE);      // 60 / 8 = 7,50 liegt unter 10; ohne Wochenendgeld 60 / 6 = 10,00
  assert.deepEqual([l.heuteBudget, am(l, '2026-12-26').budget, am(l, '2026-12-27').budget, am(l, '2026-12-28').budget], [1000, 1000, 1000, 1000]);
  assert.deepEqual([am(l, '2026-12-26').pausiert, am(l, '2026-12-28').pausiert, am(l, '2027-01-02').pausiert], [true, false, false]);
  assert.deepEqual(l.pause, { von: '2026-12-26', bis: '2026-12-27', wieder: null, reicht: true, ohne: 750, werktag: 1000, wochenendtag: 2000, abMorgen: false });
  assert.deepEqual([l.wochenenden[0].pausiert, l.wochenenden[0].budget, l.wochenenden[1].pausiert], [true, 2000, false]);
  assert.deepEqual([l.rechnung.werktage, l.rechnung.wetage, l.rechnung.pausiert, l.rechnung.spaeter], [4, 0, 2, 0]);
  assert.equal(am(l, '2026-12-30').saldoAbend, 0);
});

test('Genau an der Schwelle, darüber und ohne Schwelle bleibt alles wie bisher', () => {
  for (const schwelle of [750, 500, 0, undefined]) {
    const l = K.lage(woche(6000, schwelle), HEUTE);
    assert.deepEqual([l.heuteBudget, am(l, '2026-12-26').budget, l.pause], [750, 1500, null], `Schwelle ${schwelle}`);
  }
  assert.equal(K.lage(woche(6000, 751), HEUTE).pause.ohne, 750);
});

test('Reicht auch das nicht, wird es gesagt; wo eine Pause nichts bringt, gibt es keine', () => {
  const l = K.lage(woche(6000, 2000), HEUTE);
  assert.deepEqual([l.heuteBudget, l.pause.reicht], [1000, false]);
  for (const betrag of [0, -5000]) assert.equal(K.lage(woche(betrag, 1000), HEUTE).pause, null);
  const gleich = K.lage(woche(6000, 2000, einst('wochenendfaktor', 1)), HEUTE); // Wochenendtage zählen ohnehin wie Werktage
  assert.deepEqual([gleich.heuteBudget, gleich.pause], [1000, null]);
});

test('Es pausieren nur so viele Wochenenden wie nötig, das nächste zuerst', () => {
  let l = K.lage(monat(39000, 1050), '2027-01-01'); // 390 / 39 = 10,00; ein Wochenende wie Werktage: 390 / 37 = 10,54
  assert.deepEqual([l.heuteBudget, l.pause.von, l.pause.bis, l.pause.wieder, l.pause.wochenendtag], [1054, '2027-01-02', '2027-01-03', '2027-01-09', 2108]);
  assert.deepEqual([am(l, '2027-01-02').budget, am(l, '2027-01-09').budget], [1054, 2108]);
  l = K.lage(monat(39000, 1100), '2027-01-01');     // zwei Wochenenden: 390 / 35 = 11,14
  assert.deepEqual([l.heuteBudget, l.pause.bis, l.pause.wieder, l.satzWochenende], [1114, '2027-01-10', '2027-01-16', 2228]);
  l = K.lage(monat(39000, 900, einst('wochenendtage', [5, 6, 0])), '2027-01-01'); // Fr bis So: 390 / 44 = 8,86; ohne 1. bis 3.1.: 390 / 41 = 9,51
  assert.deepEqual([l.heuteBudget, l.pause.von, l.pause.bis, l.pause.wieder, am(l, '2027-01-08').budget], [951, '2027-01-01', '2027-01-03', '2027-01-08', 1902]);
});

test('Pause beginnt und endet mit dem, was wirklich ausgegeben wird', () => {
  assert.equal(K.lage(monat(39000, 950), '2027-01-01').pause, null); // 10,00 pro Werktag
  let l = K.lage(monat(39000, 950, alltag(6000, '2027-01-01')), '2027-01-01'); // 50 zu viel: 330 / 38 = 8,68; zwei Wochenenden Pause: 330 / 34 = 9,70
  assert.deepEqual([am(l, '2027-01-02').budget, l.pause.von, l.pause.bis, l.pause.ohne], [970, '2027-01-02', '2027-01-10', 868]);
  assert.deepEqual([l.satzWerktag, l.pause.werktag, l.pause.wochenendtag, l.pause.abMorgen], [1000, 970, 1941, true]);
  // Bis So 3.1. das volle Budget, danach nur 5 am Tag ausgegeben: Das Wochenende ab 9.1. bekommt wieder Geld
  const tage = [['01', 1114], ['02', 1114], ['03', 1114], ['04', 500], ['05', 500], ['06', 500], ['07', 500], ['08', 500]].map(([t, b]) => alltag(b, `2027-01-${t}`));
  l = K.lage(monat(39000, 1100, ...tage), '2027-01-09');
  assert.deepEqual([l.pause, l.heuteBudget], [null, Math.floor(2 * 33158 / 29)]);
});

test('Ein Wochenende wird als Ganzes beurteilt', () => {
  const s = monat(39000, 1050);                    // Sa 2.1.: 390 / 38 = 10,26, also Pause: 390 / 36 = 10,83
  assert.deepEqual([K.lage(s, '2027-01-02').heuteBudget, K.lage(s, '2027-01-02').tage[0].pausiert], [1083, true]);
  // Am Sonntag allein wären es wieder über 10,50 pro Werktag, trotzdem bleibt die Pause
  for (const samstag of [[], [alltag(1083, '2027-01-02')]]) {
    const so = K.lage([...s, ...samstag], '2027-01-03');
    assert.deepEqual([so.tage[0].pausiert, so.heuteBudget, so.pause.bis, so.pause.ohne], [true, samstag.length ? 1083 : 1114, '2027-01-03', 1026]);
  }
  // Hatte der Samstag Wochenendgeld, hat es auch der Sonntag. Wer am Samstag stark überzieht, verliert es.
  const t = betrag => K.lage([...monat(39000, 1000), alltag(1000, '2027-01-01'), alltag(betrag, '2027-01-02')], '2027-01-03');
  assert.equal(t(2000).heuteBudget, 2000);
  assert.deepEqual([t(9000).heuteBudget, t(9000).tage[0].pausiert], [1000, true]); // 290 / 29, vier Wochenenden Pause
  // Das Programm wurde erst am Sonntag eingerichtet: Der Samstag davor zählt nicht
  assert.equal(K.lage([einst('start', { betrag: 37800, datum: '2027-01-03' }), regel('Gehalt', 'ein', 1, 31, { ab: '2027-01-03' }), einst('schwelle', 1050)], '2027-01-03').heuteBudget, 2100); // 378 / 36 = 10,50
});

test('Mit Obergrenze: Sie gilt auch für pausierte Tage, der Rest bleibt zur freien Verfügung', () => {
  let l = K.lage(woche(7900, 1000, einst('hoechst', { werktag: 1200, wochenende: 0 })), HEUTE); // 79 / 8 = 9,87; 79 / 6 = 13,16
  assert.deepEqual([l.heuteBudget, am(l, '2026-12-26').budget, l.ueberschuss], [1200, 1200, 700]); // 79 − 6 × 12
  // Eine Schwelle über der Obergrenze (zwei Geräte gleichzeitig geändert) sperrt das Wochenendgeld nicht für immer
  l = K.lage(woche(50000, 3000, einst('hoechst', { werktag: 1200, wochenende: 0 })), HEUTE);
  assert.deepEqual([l.pause, am(l, '2026-12-26').budget], [null, 2400]);
});

test('Kein Werktag mehr vor dem Eingang: Das Geld verteilt sich gleich auf das Wochenende', () => {
  const l = K.lage([einst('start', { betrag: 3000, datum: '2027-01-02' }), regel('Gehalt', 'ein', 200000, 4, { ab: '2027-01-02' }), einst('schwelle', 1000)], '2027-01-02');
  assert.deepEqual([l.heuteBudget, l.satzWerktag, l.pause.reicht, l.rechnung.spaeter, am(l, '2027-01-03').saldoAbend], [1500, 1500, true, 0, 0]);
});

test('Drei Monate Tag für Tag: Die Vorschau tritt ein, und die Regel gilt an jedem Tag', () => {
  let saat = 9, pausen = 0, bezahlt = 0, nachgerechnet = 0;
  const zufall = n => (saat = (saat * 48271) % 2147483647) % n;
  for (let lauf = 0; lauf < 16; lauf++) {
    const grenze = lauf % 4 === 1 ? 1200 + zufall(1500) : 0;
    const m = new Map([einst('start', { betrag: 50000 + zufall(60000), datum: HEUTE }), einst('puffer', zufall(3) * 2500), einst('wochenendfaktor', 1.5 + zufall(4) / 2), einst('wochenendtage', lauf % 3 ? [6, 0] : [5, 6, 0]),
      einst('schwelle', 600 + zufall(1200)), einst('hoechst', grenze ? { werktag: grenze, wochenende: 0 } : null), einst('einkauf', lauf % 3 ? { betrag: 2000 + zufall(3000), ab: '2026-12-21' } : null),
      regel('E1', 'ein', 80000 + zufall(40000), 1 + zufall(31), { auto: true, wochenende: 'vorher' }), regel('E2', 'ein', 5000 + zufall(20000), 1 + zufall(31), { auto: true }),
      regel('A1', 'aus', 20000 + zufall(20000), 1 + zufall(31), { wochenende: 'nachher' })].map(s => [s.id, s]));
    for (const s of K.faelligeSaetze(m, HEUTE)) m.set(s.id, s);
    const { schwelle } = K.ordne(m).einst;
    for (const v of K.lage(m, HEUTE).tage) {
      const wo = `Lauf ${lauf} ${v.datum}`, kurz = D.plusTage(v.datum, 2);
      for (const s of K.faelligeSaetze(m, v.datum)) m.set(s.id, s);
      let l = K.lage(m, v.datum, kurz);
      if (l.einkauf?.rest) { m.set(`k${v.datum}`, satz({ id: `k${v.datum}`, t: 'b', art: 'aus', einkauf: true, betrag: -l.einkauf.rest, datum: v.datum })); l = K.lage(m, v.datum, kurz); }
      assert.equal(l.tage[0].pausiert, v.pausiert, `${wo}: Pause vorhergesagt ${v.pausiert}`);
      assert.ok(Math.abs(l.heuteBudget - v.budget) <= 60, `${wo}: vorhergesagt ${v.budget}, eingetreten ${l.heuteBudget}`);
      if (l.pause) {
        pausen++;
        assert.ok(l.pause.ohne < schwelle, wo);
        if (l.pause.reicht) assert.ok(l.satzWerktag >= Math.min(schwelle, grenze || Infinity), `${wo}: ${l.satzWerktag} < ${schwelle}`);
      }
      // Unabhängig nachgerechnet: so wenige Wochenenden wie möglich setzen aus
      if (!grenze && !l.tage[0].wochenende && l.rechnung.frei > 0) {
        const { wochenendtage, wochenendfaktor } = l.o.einst, wochen = new Map();
        let werktage = 0, k = 0;
        for (let d = v.datum; d < l.rechnungBis; d = D.plusTage(d, 1)) {
          if (wochenendtage.includes(D.wochentag(d))) wochen.set(D.wochenstart(d), (wochen.get(D.wochenstart(d)) || 0) + 1); else werktage++;
        }
        const je = [...wochen.values()], summe = x => x.reduce((a, b) => a + b, 0), rate = () => l.rechnung.frei / (werktage + summe(je.slice(0, k)) + wochenendfaktor * summe(je.slice(k)));
        while (k < je.length && rate() < schwelle) k++;
        assert.deepEqual([l.satzWerktag, l.rechnung.pausiert], [Math.floor(rate() + 1e-6), summe(je.slice(0, k))], wo);
        nachgerechnet++;
      }
      if (l.heuteBudget && l.tage[0].wochenende && !l.tage[0].pausiert) { bezahlt++; assert.ok(l.satzWerktag >= Math.min(schwelle, grenze || Infinity), `${wo}: Wochenendgeld trotz ${l.satzWerktag} < ${schwelle}`); }
      if (l.heuteBudget) m.set(`t${v.datum}`, satz({ id: `t${v.datum}`, t: 'b', art: 'aus', alltag: true, betrag: -l.heuteBudget, datum: v.datum }));
    }
  }
  assert.ok(pausen > 100 && bezahlt > 50 && nachgerechnet > 500, `${pausen} Tage mit Pause, ${bezahlt} bezahlte Wochenendtage, ${nachgerechnet} nachgerechnet`);
});

test('Gleichmäßig verteilen und zufälliges Ausgeben: nie unter den Puffer, Wochenendgeld nur ab der Schwelle', () => {
  let saat = 31, pausen = 0, tage = 0;
  const zufall = n => (saat = (saat * 48271) % 2147483647) % n;
  for (let lauf = 0; lauf < 24; lauf++) {
    const glaetten = lauf % 3 > 0, puffer = zufall(3) * 2500, schwelle = 900 + zufall(900);
    const m = new Map([einst('start', { betrag: 30000 + zufall(50000), datum: HEUTE }), einst('puffer', puffer), einst('glaetten', glaetten), einst('schwelle', schwelle), einst('wochenendfaktor', 1.5 + zufall(4) / 2),
      einst('hoechst', lauf % 4 ? null : { werktag: 1900, wochenende: 0 }),
      regel('E1', 'ein', 60000 + zufall(30000), 1 + zufall(31), { auto: true }), regel('E2', 'ein', 5000 + zufall(20000), 1 + zufall(31), { auto: true }), regel('A1', 'aus', 20000 + zufall(20000), 1 + zufall(31))].map(s => [s.id, s]));
    for (let i = 0; i < 70; i++) {
      const heute = D.plusTage(HEUTE, i), wo = `Lauf ${lauf} ${heute}`, bis = D.plusTage(heute, 1);
      for (const s of K.faelligeSaetze(m, heute)) m.set(s.id, s);
      const l = K.lage(m, heute, bis);
      assert.ok(Number.isFinite(l.heuteBudget) && Number.isFinite(l.ueberschuss) && Number.isFinite(l.rechnung.spaeter), wo);
      if (l.pause) pausen++;
      if (l.tage[0].wochenende && !l.tage[0].pausiert && l.heuteBudget) assert.ok(l.satzWerktag >= schwelle, `${wo}: ${l.satzWerktag} < ${schwelle}`);
      const aus = zufall(3) ? zufall(l.heuteBudget + 1) : l.heuteBudget;
      if (aus) m.set(`t${i}`, satz({ id: `t${i}`, t: 'b', art: 'aus', alltag: true, betrag: -aus, datum: heute }));
      if (!l.fehlbetrag) assert.ok(K.lage(m, heute, bis).saldo >= puffer, wo);
      tage++;
    }
  }
  assert.ok(pausen > 150, `${pausen} von ${tage} Tagen mit Pause`);
});
