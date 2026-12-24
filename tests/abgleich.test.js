import test from 'node:test';
import assert from 'node:assert/strict';
import { Abgleich, ausKopplungscode, verbinde } from '../docs/js/abgleich.js';
import { fluechtigeAblage, Lager } from '../docs/js/speicher.js';
import { faelligeSaetze, ordne, saldoAm, toepfe } from '../docs/js/kern.js';
import { githubAttrappe } from '../tools/github-attrappe.js';

const REPO = 'ich/kassensturz-daten', PASS = 'fünf grüne Bücher im Regal';
const neuerServer = o => githubAttrappe({ repos: { [REPO]: true, 'ich/offen': false }, ...o });

async function geraet(server, { uhr, zugang } = {}) {
  const lager = new Lager(fluechtigeAblage(), uhr);
  await lager.lade();
  const opt = { hole: server.hole, pause: 2 };
  const abgleich = new Abgleich(lager, opt);
  await abgleich.merkeZugang(zugang || await verbinde({ repo: REPO, token: 'test-token', passphrase: PASS, ...opt }));
  return { lager, abgleich };
}
const inhalt = g => JSON.stringify([...g.lager.saetze.values()].sort((a, b) => (a.id < b.id ? -1 : 1)));

test('Zugang: falscher Schlüssel, öffentliches Repo und falsche Passphrase werden abgelehnt', async () => {
  const s = neuerServer(), o = { hole: s.hole };
  await assert.rejects(verbinde({ repo: REPO, token: 'falsch', passphrase: PASS, ...o }), { art: 'token' });
  await assert.rejects(verbinde({ repo: 'ich/offen', token: 'test-token', passphrase: PASS, ...o }), { art: 'repo' });
  await assert.rejects(verbinde({ repo: 'ich/fehlt', token: 'test-token', passphrase: PASS, ...o }), { art: 'repo' });
  await verbinde({ repo: `https://github.com/${REPO}/`, token: ' test-token ', passphrase: PASS, ...o });
  await assert.rejects(verbinde({ repo: REPO, token: 'test-token', passphrase: 'daneben', ...o }), { art: 'passphrase' });
});

test('Zwei Geräte: Kopplungscode, Übertragung, gleichzeitige Änderungen, Löschen', async () => {
  const s = neuerServer(), a = await geraet(s);
  await a.lager.schreibe({ id: 'e:start', t: 'e', wert: { betrag: 5000, datum: '2026-12-25' } }, { id: 'b_202612_1', t: 'b', betrag: -100, datum: '2026-12-25', text: 'GeheimerText' });
  await a.abgleich.runde();
  const code = await a.abgleich.code();
  assert.ok(!code.includes('test-token'));
  await assert.rejects(ausKopplungscode(code, 'falsch'), { art: 'passphrase' });
  const { repo, token } = await ausKopplungscode(`https://x.github.io/app/#koppeln=${encodeURIComponent(code)}`, PASS);
  assert.deepEqual([repo, token], [REPO, 'test-token']);
  const b = await geraet(s, { zugang: await verbinde({ repo, token, passphrase: PASS, hole: s.hole }) });
  await b.abgleich.runde();
  assert.equal(inhalt(a), inhalt(b));

  await Promise.all([a.lager.schreibe({ id: 'b_202612_2', t: 'b', betrag: -200 }), b.lager.schreibe({ id: 'b_202612_3', t: 'b', betrag: -300 })]);
  await Promise.all([a.abgleich.runde(), b.abgleich.runde()]);
  await a.abgleich.runde(); await b.abgleich.runde();
  assert.equal(inhalt(a), inhalt(b));
  assert.equal(a.lager.saetze.size, 4);

  await b.lager.loesche('b_202612_1');
  await b.abgleich.runde(); await a.abgleich.runde();
  assert.equal(a.lager.saetze.get('b_202612_1').del, true);
  const alles = Buffer.concat([...s.zustand[REPO].dateien.values()].map(d => d.bytes)).toString('latin1');
  assert.ok(!alles.includes('GeheimerText') && !alles.includes('betrag') && !alles.includes('test-token'));
});

test('Ruhezustand schreibt nichts und fragt nur mit ETag', async () => {
  const s = neuerServer(), a = await geraet(s), b = await geraet(s);
  await a.lager.schreibe({ id: 'e:puffer', t: 'e', wert: 1 });
  await a.abgleich.runde(); await b.abgleich.runde(); await a.abgleich.runde();
  const vorher = s.zustand[REPO].schreibvorgaenge;
  for (let i = 0; i < 5; i++) for (const g of [a, b]) assert.deepEqual(await g.abgleich.runde(), { geholt: 0, gesendet: 0 });
  assert.equal(s.zustand[REPO].schreibvorgaenge, vorher);
});

test('Fällige Buchungen auf zwei Geräten ergeben keine doppelte Miete', async () => {
  const s = neuerServer(), a = await geraet(s), b = await geraet(s);
  await a.lager.schreibe({ id: 'e:start', t: 'e', wert: { betrag: 100000, datum: '2026-12-01' } },
    { id: 'r1', t: 'r', art: 'aus', name: 'Miete', betrag: 40000, tag: 1, ab: '2026-12-01', auto: true, wochenende: 'genau' },
    { id: 'p1', t: 'p', name: 'Topf', modus: 'rate', rate: 1000, tag: 2, ab: '2026-12-01' });
  await a.abgleich.runde(); await b.abgleich.runde();
  for (const g of [a, b]) await g.lager.lege(faelligeSaetze(g.lager.saetze, '2027-02-10')); // beide offline
  await Promise.all([a.abgleich.runde(), b.abgleich.runde()]);
  await a.abgleich.runde(); await b.abgleich.runde();
  for (const g of [a, b]) {
    const o = ordne(g.lager.saetze);
    assert.equal(saldoAm(o, '2027-02-10'), 100000 - 3 * 40000 - 3 * 1000);
    assert.equal(toepfe(o, '2027-02-10').get('p1'), 3000);
  }
  assert.equal(inhalt(a), inhalt(b));
});

test('Ausfälle: nach Fehlern bleibt nichts liegen', async () => {
  let kaputt = false;
  const s = neuerServer({ stoerung: () => (kaputt ? 502 : null) }), a = await geraet(s), b = await geraet(s);
  kaputt = true;
  await a.lager.schreibe({ id: 'e:puffer', t: 'e', wert: 7 });
  await assert.rejects(a.abgleich.runde(), { art: 'offline' });
  kaputt = false;
  await a.abgleich.runde(); await b.abgleich.runde();
  assert.equal(b.lager.saetze.get('e:puffer').wert, 7);
});

test('Dauertest: 4 Geräte mit falsch gehenden Uhren, Störungen und Zufallsänderungen landen beim selben Stand', async () => {
  let n = 0, aktiv = true;
  const s = neuerServer({ stoerung: () => (aktiv && ++n % 13 === 0 ? 503 : null) });
  aktiv = false;
  const g = [];
  for (const versatz of [0, -90000, 45000, 3600000]) g.push(await geraet(s, { uhr: () => Date.now() + versatz }));
  aktiv = true;
  const erwartet = new Set();
  await Promise.all(g.map(async (x, i) => {
    for (let k = 0; k < 40; k++) {
      const id = Math.random() < 0.3 ? `b_202612_gemeinsam${k % 5}` : `b_2026${k % 2 ? 11 : 12}_g${i}_${k}`;
      erwartet.add(id);
      await x.lager.schreibe({ id, t: 'b', betrag: Math.floor(Math.random() * 1e4), datum: '2026-12-25' });
      if (Math.random() < 0.5) await x.abgleich.runde().catch(e => assert.equal(e.art, 'offline'));
    }
  }));
  aktiv = false;
  for (let r = 0; r < 2; r++) for (const x of g) await x.abgleich.runde();
  for (const x of g) {
    assert.equal(inhalt(x), inhalt(g[0]));
    assert.equal(x.lager.saetze.size, erwartet.size);
    assert.deepEqual(x.lager.meta.schmutzig, {});
  }
});

test('Geleertes Repository wird aus dem Stand der Geräte wieder aufgebaut', async () => {
  const s = neuerServer(), a = await geraet(s), b = await geraet(s);
  await a.lager.schreibe({ id: 'e:puffer', t: 'e', wert: 5 }, { id: 'b_202612_1', t: 'b', betrag: -1, datum: '2026-12-25' });
  await a.abgleich.runde(); await b.abgleich.runde();
  s.zustand[REPO].dateien.clear();
  await b.lager.schreibe({ id: 'b_202612_2', t: 'b', betrag: -2, datum: '2026-12-25' });
  await b.abgleich.runde(); await a.abgleich.runde();
  assert.equal(inhalt(a), inhalt(b));
  const c = await geraet(s); // alte Passphrase gilt weiter
  await c.abgleich.runde();
  assert.equal(inhalt(c), inhalt(a));
  await assert.rejects(verbinde({ repo: REPO, token: 'test-token', passphrase: 'ganz andere Passphrase', hole: s.hole }), { art: 'passphrase' });
});
