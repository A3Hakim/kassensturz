// Start, Aktionen und laufender Abgleich.
import { Abgleich, ausKopplungscode, verbinde } from './abgleich.js';
import * as Ansichten from './ansichten.js';
import * as Blaetter from './blaetter.js';
import { heuteLokal, istDatum, monatPlus, monatVon } from './datum.js';
import { datumVoll, geldFeld, html } from './format.js';
import { faelligeSaetze, lage, lebt } from './kern.js';
import qrcode from './qrcode.mjs';
import { indexedDbAblage, Lager } from './speicher.js';

const $ = s => document.querySelector(s);
const lokal = ['localhost', '127.0.0.1'].includes(location.hostname);
const probe = lokal && new URLSearchParams(location.search).has('probe'); // nachgebautes GitHub des Vorschauservers
const lager = new Lager(indexedDbAblage(probe ? `kassensturz-probe-${new URLSearchParams(location.search).get('probe')}` : 'kassensturz'));
const abgleich = new Abgleich(lager, probe ? { basis: `${location.origin}/gh` } : {});
const ui = { ansicht: 'heute', leiste: 'budget' };
let installieren = null, heute = heuteLokal();

// ---------- Anzeige ----------

const sync = { art: 'aus', seit: 0, text: '', fehler: null };

function syncAnzeige() {
  const offen = Object.keys(lager.meta.schmutzig || {}).length;
  if (!lager.meta.zugang) return { art: 'aus', text: 'Nur dieses Gerät', lang: '' };
  const vor = sync.seit ? Math.round((Date.now() - sync.seit) / 1000) : null;
  const wann = vor === null ? '' : vor < 60 ? 'gerade eben' : vor < 3600 ? `vor ${Math.round(vor / 60)} Min.` : `vor ${Math.round(vor / 3600)} Std.`;
  if (sync.art === 'fehler') return { art: 'fehler', text: 'Abgleich gestört', lang: sync.fehler };
  if (sync.art === 'offline') return { art: 'offline', text: offen ? 'Offline, wird nachgeholt' : 'Offline', lang: sync.fehler || 'Gerade keine Verbindung. Änderungen werden später übertragen.' };
  if (offen || sync.art === 'laeuft') return { art: 'laeuft', text: 'Gleicht ab …', lang: 'Abgleich läuft.' };
  return { art: 'ruhe', text: 'Synchron', lang: `Zuletzt abgeglichen ${wann}.` };
}

const zustand = () => ({
  heute, ui, abgleich: syncAnzeige(), installierbar: !!installieren,
  verbunden: lager.meta.zugang ? { repo: lager.meta.zugang.repo } : null, lage: lage(lager.saetze, heute),
});
let z;

function zeichne() {
  z = zustand();
  const bereit = lebt(lager.saetze.get('e:start'));
  const fokus = document.activeElement?.closest('main') ? document.activeElement : null;
  const wo = fokus && { id: fokus.id, tag: fokus.dataset?.tag, tun: fokus.dataset?.tun, satz: fokus.dataset?.id, von: fokus.selectionStart, bis: fokus.selectionEnd };
  const rollen = $('#leiste-rahmen')?.scrollLeft || 0, tabelle = $('#tabelle-tage')?.open;
  $('#leiste').innerHTML = bereit ? Ansichten.leiste(ui.ansicht) : '';
  $('#inhalt').innerHTML = bereit ? Ansichten[ui.ansicht](z) : Ansichten.willkommen(z);
  if ($('#leiste-rahmen')) $('#leiste-rahmen').scrollLeft = rollen;
  if (tabelle) $('#tabelle-tage').open = true;
  if (wo) {
    const ziel = (wo.id && document.getElementById(wo.id)) || (wo.tun && [...document.querySelectorAll(`main [data-tun="${wo.tun}"]`)].find(e => e.dataset.tag === wo.tag && e.dataset.id === wo.satz && e.offsetParent));
    ziel?.focus({ preventScroll: true });
    if (ziel?.id === 'suche') ziel.setSelectionRange?.(wo.von, wo.bis);
  }
}

function zeichneStand() {
  const s = syncAnzeige(), k = $('.stand');
  if (!k) return;
  k.dataset.art = s.art; $('#stand-text').textContent = s.text;
  if ($('#stand-lang')) $('#stand-lang').textContent = s.lang;
}

let hinweisUhr, neueFassung = null; // neueFassung: übernimmt die geladene Fassung
function hinweis(text, knopf, tun, dauer = 6000) {
  clearTimeout(hinweisUhr);
  $('#hinweis').innerHTML = html`<div><span>${text}</span>${knopf ? html`<button type="button">${knopf}</button>` : ''}</div>`;
  if (knopf) $('#hinweis button').onclick = () => { clearTimeout(hinweisUhr); hinweisEnde(); tun(); };
  if (dauer) hinweisUhr = setTimeout(hinweisEnde, dauer);
}
// Der Hinweis auf eine neue Fassung wartet, bis eine andere Meldung vorbei ist, und bleibt dann stehen
function hinweisEnde() {
  $('#hinweis').innerHTML = '';
  if (neueFassung) hinweis('Eine neue Fassung ist da.', 'Jetzt laden', () => { const los = neueFassung; neueFassung = null; hinweisEnde(); los(); }, 0);
}

// ---------- Formulare ----------

const blatt = $('#blatt');

function bedingungen(form) {
  const fd = new FormData(form);
  for (const e of form.querySelectorAll('[data-wenn]')) {
    const [name, werte] = e.dataset.wenn.split('=');
    e.hidden = !werte.split('|').includes(String(fd.get(name)));
  }
}

function zeigeBlatt(b) {
  if (!b) return;
  blatt.innerHTML = html`<form method="dialog" novalidate><div class="blatt-kopf"><h2 id="blatt-titel">${b.titel}</h2><button type="button" class="rund" data-tun="zu" aria-label="Schließen">${Ansichten.SYMBOL.zu}</button></div>
    ${b.inhalt}<p class="fehler" role="alert"></p>
    <div class="knoepfe">${b.speichern ? html`<button class="knopf haupt" type="submit">${b.knopf || 'Speichern'}</button>` : ''}
      ${b.weiter ? html`<button class="knopf schlicht" type="button" data-tun="${b.weiter.tun}" data-id="${b.weiter.id}">${b.weiter.text}</button>` : ''}
      ${b.loeschen ? html`<button class="knopf schlicht gefahr rechts" type="button" id="blatt-loeschen">${b.loeschText || 'Löschen'}</button>` : ''}</div></form>`;
  const form = blatt.querySelector('form'), fehler = form.querySelector('.fehler');
  const pruefe = name => { bedingungen(form); b.beiEingabe?.(form, name); };
  form.addEventListener('input', e => { fehler.textContent = ''; e.target.removeAttribute('aria-invalid'); pruefe(e.target.name); });
  const fuehre = async (fn, knopf) => {
    fehler.textContent = '';
    if (knopf) knopf.disabled = true;
    try { await uebernimm(await fn()); }
    catch (err) {
      if (!err.feld && !err.art) console.error(err);
      fehler.textContent = err.feld || err.art ? err.message : 'Das hat nicht geklappt. Versuche es noch einmal.';
      const feld = err.feld && [...form.elements].find(x => x.name === err.feld);
      if (feld) { feld.setAttribute('aria-invalid', 'true'); feld.focus(); }
    } finally { if (knopf) knopf.disabled = false; }
  };
  form.addEventListener('submit', e => { e.preventDefault(); if (b.speichern) fuehre(() => b.speichern(new FormData(form)), form.querySelector('[type=submit]')); });
  if (b.loeschen) $('#blatt-loeschen').onclick = e => fuehre(b.loeschen, e.currentTarget);
  pruefe();
  if (!blatt.open) blatt.showModal();
  blatt.scrollTop = 0;
  form.querySelector('[autofocus]')?.focus();
  b.danach?.(form);
}
blatt.addEventListener('mousedown', e => { if (e.target === blatt) blatt.close(); });
blatt.addEventListener('close', () => { if (!blatt.open) blatt.innerHTML = ''; }); // kommt verzögert, dann kann schon das nächste Blatt offen sein

// Ergebnis eines Formulars speichern, mit Rückgängig
async function uebernimm(e) {
  if (!e) return;
  const saetze = [...(e.saetze || []), ...(e.loesche || []).map(id => ({ id, t: lager.saetze.get(id)?.t || 'b', del: true }))];
  const vorher = saetze.map(s => lager.saetze.get(s.id) || { id: s.id, t: s.t, del: true, frei: true });
  const einrichtung = !lebt(lager.saetze.get('e:start'));
  if (saetze.length) await lager.schreibe(...saetze);
  if (blatt.open) blatt.close();
  if (e.ziel) location.hash = e.ziel;
  const ab = lager.saetze.get('e:start')?.wert?.datum;
  if (e.meldung && saetze.length === 1 && saetze[0].t === 'b' && !saetze[0].del && saetze[0].datum < ab) e.meldung += `. Das liegt vor dem ${datumVoll(ab)} und ändert den Stand nicht`;
  if (e.meldung) hinweis(e.meldung, saetze.length && !einrichtung ? 'Rückgängig' : null, () => lager.schreibe(...vorher.map(({ u, m, ...s }) => s)));
}

// ---------- Abgleich ----------

let laeuft = false, nochmal = false, uhr, pause = 0, letzteAktion = Date.now();

function plane(ms) { clearTimeout(uhr); if (lager.meta.zugang) uhr = setTimeout(gleicheAb, Math.max(ms, pause - Date.now())); }

async function bucheFaelliges() {
  if (!lebt(lager.saetze.get('e:start'))) return;
  await lager.lege(faelligeSaetze(lager.saetze, heute));
}

async function gleicheAb() {
  if (!lager.meta.zugang) return;
  if (laeuft) { nochmal = true; return; }
  laeuft = true; nochmal = false;
  if (sync.art !== 'ruhe' || Object.keys(lager.meta.schmutzig || {}).length) { sync.art = 'laeuft'; zeichneStand(); }
  let warte = Date.now() - letzteAktion < 5 * 6e4 ? 5000 : 20000;
  try {
    const arbeit = () => abgleich.runde(bucheFaelliges);
    // Nur ein Fenster gleicht ab, damit sie sich nicht gegenseitig überholen
    await (navigator.locks ? navigator.locks.request('kassensturz-abgleich', arbeit) : arbeit());
    Object.assign(sync, { art: 'ruhe', seit: Date.now(), fehler: null });
  } catch (e) {
    if (!e.art) console.error(e);
    const voruebergehend = !e.art || e.art === 'offline' || e.art === 'limit';
    Object.assign(sync, { art: voruebergehend ? 'offline' : 'fehler', fehler: e.art ? e.message : 'Der Abgleich ist fehlgeschlagen, neuer Versuch folgt.' });
    warte = voruebergehend ? 15000 : 12e4;
    if (e.art === 'limit') pause = Date.now() + e.warte;
  }
  laeuft = false;
  zeichneStand();
  if (!lebt(lager.saetze.get('e:start'))) zeichne();
  if (nochmal) plane(300); else if (!document.hidden) plane(warte);
}

const kanal = 'BroadcastChannel' in window ? new BroadcastChannel(`kassensturz-${probe ? new URLSearchParams(location.search).get('probe') : ''}`) : null;
kanal?.addEventListener('message', async ({ data }) => {
  await lager.neuLesen();
  // Zur Sicherheit auch hier vormerken, falls sich zwei Fenster beim Speichern überschnitten haben
  if (data.faecher?.length && lager.meta.zugang) await lager.setzeMeta({ schmutzig: { ...Object.fromEntries(data.faecher.map(f => [f, 1])), ...lager.meta.schmutzig } });
  zeichne();
});

lager.hoere(async art => {
  if (art === 'lokal') { letzteAktion = Date.now(); await bucheFaelliges(); plane(700); }
  zeichne();
  kanal?.postMessage({ faecher: art === 'fern' ? [] : Object.keys(lager.meta.schmutzig || {}) });
});

document.addEventListener('visibilitychange', () => { if (document.hidden) { if (Object.keys(lager.meta.schmutzig || {}).length) gleicheAb(); } else { letzteAktion = Date.now(); neuerTag(); gleicheAb(); } });
addEventListener('online', () => gleicheAb());
addEventListener('focus', () => { neuerTag(); plane(0); });
addEventListener('pointerdown', () => { letzteAktion = Date.now(); }, { passive: true });

async function neuerTag() {
  const jetzt = heuteLokal();
  if (jetzt === heute) return;
  heute = jetzt; ui.tag = null;
  await bucheFaelliges();
  zeichne();
}
setInterval(() => { neuerTag(); zeichneStand(); }, 30000);

// ---------- Geräte verbinden ----------

const vermutetesRepo = () => lager.meta.zugang?.repo || (location.hostname.endsWith('.github.io') ? `${location.hostname.split('.')[0]}/kassensturz-daten` : '');
const basisUrl = () => location.origin + location.pathname;
const apfel = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const alsApp = matchMedia('(display-mode: standalone)').matches || navigator.standalone;

async function verbunden(zugang) {
  await abgleich.merkeZugang(zugang);
  navigator.storage?.persist?.();
  if (blatt.open) blatt.close();
  hinweis('Verbunden. Ab jetzt läuft der Abgleich von selbst.');
  zeichne(); gleicheAb();
}

function verbindenBlatt() {
  const alt = lager.meta.zugang, repo = vermutetesRepo(), besitzer = repo.split('/')[0];
  const link = `https://github.com/settings/personal-access-tokens/new?name=Kassensturz&description=Abgleich+der+App+Kassensturz&expires_in=366&contents=write${besitzer ? `&target_name=${encodeURIComponent(besitzer)}` : ''}`;
  return {
    titel: alt ? 'Zugangsschlüssel erneuern' : 'Synchronisierung einrichten', knopf: 'Verbinden',
    inhalt: html`<p class="leise" style="margin-top:.5rem">Deine Daten werden auf diesem Gerät verschlüsselt und dann in deinem privaten GitHub-Repository abgelegt. Lesen kann sie nur, wer die Passphrase kennt.</p>
      <ol class="schritte"><li>Öffne <a href="${link}" target="_blank" rel="noopener">die vorbereitete Seite für den Zugangsschlüssel</a>.</li>
        <li>Wähle bei „Repository access“ <strong>Only select repositories</strong> und dort nur <strong>${repo.split('/')[1] || 'dein Daten-Repository'}</strong>.</li>
        <li>Tippe auf „Generate token“, kopiere den Schlüssel und füge ihn hier ein.</li></ol>
      <label class="feld"><span>Privates Repository</span><input name="repo" required autocomplete="off" autocapitalize="off" spellcheck="false" value="${repo}" placeholder="name/kassensturz-daten"></label>
      <label class="feld"><span>Zugangsschlüssel</span><input name="token" type="password" required autocomplete="off" placeholder="github_pat_…"></label>
      <label class="feld"><span>Passphrase</span><input name="pass" type="password" required autocomplete="${alt ? 'current-password' : 'new-password'}"><small>${alt ? 'Dieselbe wie bisher.' : 'Mindestens 12 Zeichen, am besten vier bis fünf Wörter. Schreib sie auf: Ohne sie lassen sich die Daten auf keinem neuen Gerät öffnen.'}</small></label>
      ${alt ? '' : html`<label class="feld"><span>Passphrase wiederholen</span><input name="pass2" type="password" required autocomplete="new-password"></label>`}`,
    async speichern(fd) {
      const pass = String(fd.get('pass')).trim();
      if (!fd.get('token')) throw new Blaetter.Eingabefehler('Füge den Zugangsschlüssel ein.', 'token');
      if (!alt && pass.length < 12) throw new Blaetter.Eingabefehler('Die Passphrase braucht mindestens 12 Zeichen.', 'pass');
      if (!alt && pass !== String(fd.get('pass2')).trim()) throw new Blaetter.Eingabefehler('Die beiden Passphrasen sind verschieden.', 'pass2');
      await verbunden(await verbinde({ repo: String(fd.get('repo')), token: String(fd.get('token')), passphrase: pass, ...abgleich.optionen }));
    },
  };
}

function koppelnBlatt(code = '') {
  return {
    titel: 'Dieses Gerät koppeln', knopf: 'Koppeln',
    inhalt: html`${code ? html`<input type="hidden" name="code" value="${code}">` : html`<p class="leise" style="margin-top:.5rem">Öffne Kassensturz auf dem anderen Gerät: Einstellungen, dann „Weiteres Gerät koppeln“. Scanne den QR-Code mit der Kamera-App oder füge den Kopplungslink hier ein.</p>
      <label class="feld"><span>Kopplungslink</span><input name="code" required autocomplete="off" autocapitalize="off" spellcheck="false"></label>`}
      <label class="feld"><span>Passphrase</span><input name="pass" type="password" required autofocus autocomplete="current-password"><small>Die du beim Einrichten der Synchronisierung festgelegt hast.</small></label>`,
    async speichern(fd) {
      const passphrase = String(fd.get('pass')).trim();
      if (!fd.get('code')) throw new Blaetter.Eingabefehler('Füge den Kopplungslink ein.', 'code');
      const { repo, token } = await ausKopplungscode(String(fd.get('code')), passphrase);
      await verbunden(await verbinde({ repo, token, passphrase, ...abgleich.optionen }));
      history.replaceState(null, '', basisUrl() + location.search + '#heute');
      gehe();
    },
  };
}

async function koppelnZeigen() {
  const adresse = `${basisUrl()}#koppeln=${encodeURIComponent(await abgleich.code())}`;
  const qr = qrcode(0, 'M'); qr.addData(adresse); qr.make();
  zeigeBlatt({
    titel: 'Weiteres Gerät koppeln',
    inhalt: html`<p class="leise" style="margin-top:.5rem">Scanne den Code mit der Kamera-App von Handy oder Tablet und gib dort deine Passphrase ein. Ohne die Passphrase ist der Code nutzlos.</p>
      <div class="qr" role="img" aria-label="QR-Code zum Koppeln">${html([qr.createSvgTag({ cellSize: 4, margin: 0, scalable: true })])}</div>
      <div class="knoepfe"><button class="knopf" type="button" id="link-kopieren">Kopplungslink kopieren</button></div>`,
    danach: () => { $('#link-kopieren').onclick = async e => { const k = e.currentTarget; await navigator.clipboard.writeText(adresse); k.textContent = 'Kopiert'; }; },
  });
}

// Auf iPhone und iPad hat die App auf dem Home-Bildschirm einen eigenen Speicher.
// Dort muss die Kopplung in der installierten App passieren, nicht in Safari.
function apfelBlatt(code) {
  const adresse = `${basisUrl()}#koppeln=${encodeURIComponent(code)}`;
  return {
    titel: 'Zuerst auf den Home-Bildschirm',
    inhalt: html`<ol class="schritte"><li><button class="knopf haupt eng" type="button" id="link-kopieren">Kopplungslink kopieren</button></li>
      <li>Tippe in Safari auf „Teilen“ und dann auf <strong>„Zum Home-Bildschirm“</strong>.</li><li>Öffne Kassensturz vom Home-Bildschirm, wähle „Dieses Gerät koppeln“ und füge den Link ein.</li></ol>
      <div class="knoepfe"><button class="knopf schlicht" type="button" id="trotzdem">Lieber in Safari benutzen</button></div>`,
    danach: () => {
      $('#link-kopieren').onclick = async e => { const k = e.currentTarget; await navigator.clipboard.writeText(adresse); k.textContent = 'Kopiert'; };
      $('#trotzdem').onclick = () => zeigeBlatt(koppelnBlatt(code));
    },
  };
}

// ---------- Sichern ----------

function speichereDatei(name, inhalt, typ) {
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([inhalt], { type: typ })), download: name });
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}

function csv() {
  const zelle = t => { let s = String(t ?? ''); if (/^[=+\-@\t]/.test(s) && !/^-?[\d.,]+$/.test(s)) s = `'${s}`; return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const zeilen = z.lage.o.buchungen.filter(b => !b.offen && b.datum <= heute).sort((a, b) => (a.datum < b.datum ? -1 : 1))
    .map(b => [datumVoll(b.datum), b.text, b.art === 'spar' ? 'Sparen' : b.art === 'korrektur' ? 'Kontoabgleich' : b.kat, geldFeld(b.betrag).replace('−', '-')].map(zelle).join(';'));
  speichereDatei(`Kassensturz ${heute}.csv`, `\ufeffDatum;Text;Kategorie;Betrag\r\n${zeilen.join('\r\n')}\r\n`, 'text/csv');
}

function wiederherstellenBlatt() {
  return {
    titel: 'Sicherung einspielen', knopf: 'Aktuellen Stand ersetzen',
    inhalt: html`<p class="leise" style="margin-top:.5rem">Ersetzt alles durch den Stand der Sicherung, auch auf deinen anderen verbundenen Geräten.</p>
      <label class="feld"><span>Sicherungsdatei</span><input type="file" name="datei" accept=".json,application/json" required></label>`,
    async speichern(fd) {
      let d; try { d = JSON.parse(await fd.get('datei').text()); } catch { /* unten gemeldet */ }
      const gut = s => s && typeof s.id === 'string' && ['b', 'r', 'p', 'z', 'e'].includes(s.t) && (s.t !== 'b' || s.del || (Number.isInteger(s.betrag) && istDatum(s.datum)));
      if (d?.programm !== 'Kassensturz' || !Array.isArray(d.saetze) || !d.saetze.every(gut)) throw new Blaetter.Eingabefehler('Das ist keine Kassensturz-Sicherung.', 'datei');
      const drin = new Set(d.saetze.map(s => s.id));
      return { saetze: d.saetze, loesche: [...lager.saetze.values()].filter(s => !drin.has(s.id) && !s.del).map(s => s.id), meldung: 'Sicherung eingespielt' };
    },
  };
}

function zuruecksetzenBlatt() {
  const offen = Object.keys(lager.meta.schmutzig || {}).length, v = lager.meta.zugang;
  return {
    titel: 'Gerät zurücksetzen?', knopf: 'Daten von diesem Gerät entfernen',
    inhalt: html`<p style="margin-top:.6rem">${v ? (offen ? 'Achtung: Es gibt Änderungen, die noch nicht übertragen sind. Sie gehen verloren.' : 'Alles ist übertragen. Du kannst das Gerät später wieder koppeln.') : 'Diese Daten gibt es nur hier. Speichere vorher eine Sicherung, wenn du sie behalten willst.'}</p>`,
    async speichern() { clearTimeout(uhr); await lager.leere(); location.hash = 'heute'; blatt.close(); },
  };
}

// ---------- Aktionen ----------

const finde = id => lager.saetze.get(id);
const AKTION = {
  zu: () => blatt.close(),
  'buchung-neu': d => zeigeBlatt(Blaetter.buchung(z, null, { umfang: d?.umfang })),
  einkauf: () => zeigeBlatt(Blaetter.einkauf(z)),
  buchung: d => { const b = finde(d.id); if (b.offen && b.regel) zeigeBlatt(Blaetter.termin(z, { ...b, name: b.text })); else zeigeBlatt(Blaetter.buchung(z, b)); },
  termin: d => {
    const e = z.lage.ereignisse.find(x => x.id === d.id), b = finde(d.id);
    if (e) zeigeBlatt(b && lebt(b) && !b.regel && !b.plan ? Blaetter.buchung(z, b) : Blaetter.termin(z, e));
  },
  bestaetigen: d => zeigeBlatt(Blaetter.bestaetigen(z, z.lage.offen.find(p => p.id === d.id))),
  'regel-neu': d => zeigeBlatt(Blaetter.regel(z, null, { art: d.art })),
  regel: d => zeigeBlatt(Blaetter.regel(z, finde(d.id))),
  'plan-neu': () => zeigeBlatt(Blaetter.plan(z)),
  plan: d => zeigeBlatt(Blaetter.plan(z, finde(d.id))),
  einzahlen: d => zeigeBlatt(Blaetter.einzahlen(z, finde(d.id))),
  'rest-einzahlen': d => zeigeBlatt(Blaetter.einzahlen(z, z.lage.o.plaene.length === 1 ? z.lage.o.plaene[0] : null, +d.rest)),
  entnehmen: d => zeigeBlatt(Blaetter.entnehmen(z, finde(d.id))),
  sparziel: () => zeigeBlatt(Blaetter.sparziel(z)),
  start: () => zeigeBlatt(Blaetter.start(z)),
  kontostand: () => zeigeBlatt(Blaetter.kontostand(z)),
  glaetten: () => uebernimm({ saetze: [{ id: 'e:glaetten', t: 'e', wert: true }], meldung: 'Das Budget ist jetzt gleichmäßig verteilt' }),
  budget: () => zeigeBlatt(Blaetter.budget(z)),
  verbinden: () => zeigeBlatt(verbindenBlatt()),
  koppeln: () => zeigeBlatt(koppelnBlatt()),
  'koppeln-zeigen': koppelnZeigen,
  abgleich: () => { if (lager.meta.zugang) { pause = 0; sync.art = 'laeuft'; zeichneStand(); gleicheAb(); } else location.hash = 'einstellungen'; },
  tag: d => { ui.tag = d.tag; zeichne(); },
  springe: d => { ui.tag = d.tag; zeichne(); rolleZu(d.tag); },
  'alle-termine': () => { ui.alleTermine = !ui.alleTermine; zeichne(); },
  leiste: d => { ui.leiste = d.wert; zeichne(); },
  monat: d => { ui.monat = monatPlus(ui.monat || monatVon(heute), +d.schritt); ui.suche = ''; zeichne(); },
  sichern: () => speichereDatei(`Kassensturz-Sicherung ${heute}.json`, JSON.stringify({ programm: 'Kassensturz', version: 1, datum: heute, saetze: [...lager.saetze.values()] }), 'application/json'),
  csv, wiederherstellen: () => zeigeBlatt(wiederherstellenBlatt()), zuruecksetzen: () => zeigeBlatt(zuruecksetzenBlatt()),
  installieren: async () => { const i = installieren; installieren = null; await i.prompt(); zeichne(); },
};

// Vorausrechnung bis zu einem Tag weiterrollen
function rolleZu(tag, block = 28) {
  const rahmen = $('#leiste-rahmen'), k = rahmen.querySelector(`[data-tag="${tag}"]`);
  rahmen.scrollTo({ left: rahmen.scrollLeft + k.getBoundingClientRect().left - rahmen.getBoundingClientRect().left - block, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}

document.addEventListener('click', e => {
  const k = e.target.closest('[data-tun]');
  if (!k) return;
  e.preventDefault();
  AKTION[k.dataset.tun]?.(k.dataset);
});
document.addEventListener('input', e => { if (e.target.id === 'suche') { ui.suche = e.target.value; zeichne(); } });
// Mit der Maus zeigt schon das Überfahren die Zahlen eines Tages
document.addEventListener('pointerover', e => {
  const k = e.pointerType === 'mouse' && e.target.closest?.('[data-tun=tag]');
  if (k) $('#tagdetail').innerHTML = Ansichten.tagdetail(z.lage.tage.find(t => t.datum === k.dataset.tag));
});
document.addEventListener('pointerout', e => {
  if (e.pointerType === 'mouse' && e.target.closest?.('.tagesleiste') && !e.relatedTarget?.closest?.('.tagesleiste'))
    $('#tagdetail').innerHTML = Ansichten.tagdetail(z.lage.tage.find(t => t.datum === ui.tag) || z.lage.tage[0]);
});
document.addEventListener('keydown', e => {
  const saeule = e.target.closest?.('[data-tun=tag]'), schritt = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
  if (saeule && schritt) { // die Tage sind zusammen ein Tab-Stopp, darin geht es mit den Pfeiltasten weiter
    e.preventDefault();
    const tage = z.lage.tage, t = tage[tage.findIndex(x => x.datum === saeule.dataset.tag) + schritt];
    if (t) { AKTION.tag({ tag: t.datum }); const neu = $(`.tagesleiste [data-tag="${t.datum}"]`); neu.focus({ preventScroll: true }); neu.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
    return;
  }
  if (e.key === 'n' && !e.ctrlKey && !e.metaKey && !e.altKey && !blatt.open && !/INPUT|SELECT|TEXTAREA/.test(e.target.tagName) && lebt(finde('e:start'))) { e.preventDefault(); AKTION['buchung-neu'](); }
});

function gehe() {
  const ziel = location.hash.slice(1);
  if (ziel.startsWith('koppeln=')) {
    let code = ziel.slice(8); try { code = decodeURIComponent(code); } catch { /* unverändert versuchen */ }
    history.replaceState(null, '', basisUrl() + location.search + '#heute'); // Code nicht im Verlauf stehen lassen
    zeichne();
    return zeigeBlatt(apfel && !alsApp ? apfelBlatt(code) : koppelnBlatt(code));
  }
  if (ziel === 'neu') { history.replaceState(null, '', '#heute'); ui.ansicht = 'heute'; zeichne(); if (lebt(finde('e:start'))) AKTION['buchung-neu'](); return; }
  const neu = ['heute', 'buchungen', 'regeln', 'sparen', 'einstellungen'].includes(ziel) ? ziel : 'heute';
  const wechsel = neu !== ui.ansicht;
  ui.ansicht = neu;
  if (blatt.open) blatt.close();
  zeichne();
  if (wechsel) { scrollTo(0, 0); $('#inhalt').focus({ preventScroll: true }); }
}
addEventListener('hashchange', gehe);
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installieren = e; if (ui.ansicht === 'einstellungen') zeichne(); });
addEventListener('appinstalled', () => { installieren = null; zeichne(); });

// ---------- Offline-Betrieb und neue Fassungen ----------

async function dienst() {
  if (!('serviceWorker' in navigator) || (lokal && !new URLSearchParams(location.search).has('sw'))) return;
  const hatte = !!navigator.serviceWorker.controller;
  const r = await navigator.serviceWorker.register('sw.js');
  const melde = w => {
    if (!w || !navigator.serviceWorker.controller) return;
    const frei = neueFassung || !$('#hinweis').childElementCount;
    neueFassung = () => w.postMessage('uebernehmen');
    if (frei) hinweisEnde();
  };
  melde(r.waiting);
  r.addEventListener('updatefound', () => { const w = r.installing; w?.addEventListener('statechange', () => { if (w.state === 'installed') melde(w); }); });
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (hatte) location.reload(); });
  // Nachsehen beim Öffnen, bei jeder Rückkehr zur App und sonst alle zehn Minuten, höchstens einmal pro Minute
  let zuletzt = 0;
  const suche = () => {
    if (document.hidden || Date.now() - zuletzt < 6e4) return;
    zuletzt = Date.now();
    r.update().catch(() => { zuletzt = 0; }); // ohne Netz: beim nächsten Anlass wieder
  };
  suche();
  document.addEventListener('visibilitychange', suche);
  addEventListener('online', suche);
  setInterval(suche, 6e5);
}

try {
  await lager.lade();
  await bucheFaelliges();
  gehe();
  gleicheAb();
  if (lager.saetze.size) navigator.storage?.persist?.();
  dienst().catch(e => console.warn('Offline-Betrieb nicht verfügbar', e));
} catch (e) {
  console.error(e);
  $('#inhalt').innerHTML = html`<div class="willkommen"><h1>Kassensturz</h1><p>Der Speicher dieses Browsers lässt sich nicht öffnen. In einem privaten Fenster funktioniert die App nicht. Öffne sie in einem normalen Fenster.</p></div>`;
}
