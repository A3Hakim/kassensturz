// Die fünf Ansichten. Jede Funktion bekommt den Zustand und gibt HTML zurück.
import { abstand, monatPlus, monatVon, plusTage, wochentag } from './datum.js';
import { datumVoll, geld, geldGanz, geldVz, html, inTagen, monatName, monatNur, tagKurz, tagLang, TAGE } from './format.js';
import { gespartIm, lebt, monatsbild, monatsschnitt, planBild, sparzielFuer, termine, zielrest } from './kern.js';


const bild = (pfad, mehr = '') => html([`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" ${mehr}>${pfad}</svg>`]);
export const SYMBOL = {
  heute: bild('<path d="M4 20V11M9.3 20V6M14.6 20v-7M20 20V9"/><path d="M3 20h18"/>'),
  buchungen: bild('<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9.5 8h5M9.5 12h5"/>'),
  regeln: bild('<path d="M4 11a8 8 0 0 1 14-4.5L20 9"/><path d="M20 4v5h-5"/><path d="M20 13a8 8 0 0 1-14 4.5L4 15"/><path d="M4 20v-5h5"/>'),
  sparen: bild('<path d="M5 9h14l-1 11H6z"/><path d="M8 9V7a4 4 0 0 1 8 0v2"/><path d="M12 12.5v4M10 14.5h4"/>'),
  einstellungen: bild('<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>'),
  plus: bild('<path d="M12 5v14M5 12h14"/>', 'width="24" height="24"'),
  zu: bild('<path d="M6 6l12 12M18 6L6 18"/>'),
  links: bild('<path d="M14.5 5.5L8 12l6.5 6.5"/>'),
  rechts: bild('<path d="M9.5 5.5L16 12l-6.5 6.5"/>'),
};

const NAMEN = { heute: 'Heute', buchungen: 'Buchungen', regeln: 'Regelmäßig', sparen: 'Sparen', einstellungen: 'Einstellungen' };

export function leiste(aktiv) {
  const punkt = (id, klasse = '') => html`<a href="#${id}" class="${klasse}" ${aktiv === id ? html`aria-current="page"` : ''}>${SYMBOL[id]}<span>${NAMEN[id]}</span></a>`;
  return html`<div class="marke">Kassensturz</div>
    ${punkt('heute')}${punkt('buchungen')}
    <button class="plus" data-tun="buchung-neu"><span>${SYMBOL.plus}</span><span>Eintragen</span></button>
    ${punkt('regeln')}${punkt('sparen')}${punkt('einstellungen', 'nur-breit')}`;
}

const kopf = (z, titel) => html`<header class="kopf"><h1>${titel}</h1>
  <button class="stand" data-tun="abgleich" data-art="${z.abgleich.art}" title="Jetzt abgleichen"><i></i><span id="stand-text">${z.abgleich.text}</span></button>
  <a class="rund nur-schmal" href="#einstellungen" aria-label="Einstellungen">${SYMBOL.einstellungen}</a></header>`;

const zeitraum = w => (w.von === w.bis ? tagKurz(w.von) : `${tagKurz(w.von)} bis ${tagKurz(w.bis)}`);
const mitBetrag = cent => html`<span class="betrag">${geldVz(cent)}</span>`;

// ---------- Heute ----------

const amLimit = (satz, grenze) => (grenze < Infinity && satz >= Math.floor(grenze) ? html`<small>deine Obergrenze</small>` : '');

// Das Tagesbudget liegt unter der eigenen Schwelle: die nächsten Wochenenden bekommen nur ein normales Tagesbudget
function pausenhinweis(l) {
  const p = l.pause;
  if (!p || (l.fehlbetrag && !l.fehlbetrag.spaeter)) return '';
  return html`<p class="danach-hinweis"><strong>Wochenendgeld pausiert${p.wieder ? ` bis ${tagKurz(p.bis)}` : l.naechsterEingang ? ' bis zum nächsten Eingang' : ''}${p.wieder ? '' : '.'}</strong> Diese Tage bekommen ein normales Tagesbudget. ${!l.schwelle
    ? `Für den Festbetrag von ${geld(l.festbetrag.wochenende)} pro Wochenende reicht das Geld nicht.`
    : `Mit Wochenendgeld wären es ${p.abMorgen ? 'ab morgen ' : ''}nur ${geld(p.ohne)} pro Werktag, so sind es ${geld(p.werktag)}. ${p.reicht ? `Deine Schwelle: ${geld(l.schwelle)}.` : `Das ist noch immer unter deiner Schwelle von ${geld(l.schwelle)}.`}`}
    <button type="button" class="textknopf" data-tun="budget">${l.schwelle ? 'Schwelle' : 'Festbetrag'} ändern</button></p>`;
}

function heldenteil(l) {
  const ueber = l.heuteRest < 0;
  const zahl = geld(ueber ? -l.heuteRest : l.heuteRest);
  const anteil = l.heuteBudget > 0 ? Math.min(100, (l.heuteAusgegeben / l.heuteBudget) * 100) : l.heuteAusgegeben > 0 ? 100 : 0;
  const morgen = l.tage[1], r = l.rechnung;
  return html`<section class="bogen held" aria-label="Tagesbudget">
    <p class="marke-text">${ueber ? 'Heute über dem Budget' : 'Heute noch verfügbar'}</p>
    <p class="gross ${zahl.length > 9 ? 'lang' : ''} ${ueber ? 'rot' : ''}">${zahl}</p>
    <div class="messer ${ueber ? 'ueber' : ''}" role="img" aria-label="${geld(l.heuteAusgegeben)} von ${geld(l.heuteBudget)} ausgegeben"><i style="width:${anteil}%"></i></div>
    <p class="leise">${geld(l.heuteAusgegeben)} von ${geld(l.heuteBudget)} ausgegeben.${!ueber || !morgen ? '' : l.ausUeberschuss === -l.heuteRest ? ` Das geht vom frei verfügbaren Geld ab, morgen bleiben es ${geld(morgen.budget)}.` : ` Morgen sind dafür ${geld(morgen.budget)} drin.`}</p>
    ${pausenhinweis(l)}
    ${!l.glaetten && l.danach && l.danach.satzWerktag < (l.pause?.abMorgen ? l.pause.werktag : l.satzWerktag) * 0.7 ? html`<p class="danach-hinweis">Nach dem Eingang am ${tagKurz(l.danach.ab)} sind es nur noch ${geld(l.danach.satzWerktag)} pro Werktag. <button type="button" class="textknopf" data-tun="glaetten">Gleichmäßig verteilen</button></p>` : ''}
    <dl class="eckdaten">
      <div><dt>Pro Werktag</dt><dd>${l.festbetrag && !r.werktage && !r.pausiert ? html`–<small>kein Werktag mehr bis zum Eingang</small>` : html`${geld(l.satzWerktag)}${l.pause?.abMorgen && l.pause.werktag !== l.satzWerktag ? html`<small>ab morgen ${geld(l.pause.werktag)}</small>` : amLimit(l.satzWerktag, l.grenze?.werktag)}`}</dd></div>
      <div><dt>Pro Wochenendtag</dt><dd>${l.pause
        ? html`${geld(l.pause.werktag)}<small>wie ein Werktag${l.pause.wieder ? `, ab ${tagKurz(l.pause.wieder)} wieder ${geld(l.pause.wochenendtag)}` : ''}</small>`
        : html`${geld(l.satzWochenende)}${l.festbetrag ? html`<small>Festbetrag, ${geld(l.festbetrag.wochenende)} pro Wochenende</small>` : amLimit(l.satzWochenende, l.grenze?.wochenende)}`}</dd></div>
      <div><dt>Verfügbares Geld</dt><dd>${geld(l.saldo)}${l.aufGiro ? html`<small>Auf dem Konto: ${geld(l.bankstand)}</small>` : ''}</dd></div>
      <div><dt>Nächster Eingang</dt><dd>${l.naechsterEingang
        ? html`${tagKurz(l.naechsterEingang.datum)}<small>${l.naechsterEingang.posten.map(p => p.name).join(', ')} ${geldVz(l.naechsterEingang.betrag)}, ${inTagen(l.naechsterEingang.tage)}</small>`
        : html`Keiner geplant<small>Gerechnet auf 30 Tage</small>`}</dd></div>
    </dl>
  </section>`;
}

function meldungen(z) {
  const l = z.lage, teile = [];
  for (const p of l.offen) {
    const wann = p.datum === l.heute ? 'Heute erwartet.' : `Erwartet am ${tagKurz(p.datum)}`;
    teile.push(html`<div class="meldung"><div><strong>${p.name}, ${geld(p.betrag)}</strong><br><span class="klein">${wann} ${p.art === 'ein'
      ? 'Zählt erst mit, wenn du den Eingang bestätigst.' : 'Schon abgezogen, bitte die Zahlung bestätigen.'}</span></div>
      <div class="knoepfe"><button class="knopf haupt eng" data-tun="bestaetigen" data-id="${p.id}">${p.art === 'ein' ? 'Ist da' : 'Ist bezahlt'}</button></div></div>`);
  }
  if (l.fehlbetrag) teile.push(html`<div class="meldung schlecht" role="alert"><div><strong>Bis ${tagKurz(l.fehlbetrag.bis)} fehlen ${geld(l.fehlbetrag.betrag)}</strong><br>
    <span class="klein">${l.fehlbetrag.spaeter ? 'Der nächste Eingang reicht nicht für alles, was danach fest eingeplant ist.' : `Feste Ausgaben, ${l.einkauf ? 'Einkaufsbudget, ' : ''}Sparraten und Puffer sind höher als dein verfügbares Geld.`}</span></div></div>`);
  return teile;
}

function tagesleiste(z) {
  const l = z.lage, stand = z.ui.leiste === 'stand';
  const wert = t => (stand ? t.saldoAbend : t.budget);
  const hoch = Math.max(1, ...l.tage.map(wert));
  const gewaehlt = l.tage.find(t => t.datum === z.ui.tag) || l.tage[0];
  const hatEingang = t => t.ereignisse.some(e => e.art === 'ein');
  const monate = [];
  l.tage.forEach((t, i) => {
    if (monate.at(-1)?.monat !== monatVon(t.datum)) monate.push({ monat: monatVon(t.datum), tage: [], von: i });
    monate.at(-1).tage.push(t);
  });
  // Beträge über den Säulen: gewählter Tag, heute, jeder Eingang, je Monat der erste Tag und das erste Wochenende
  const beschriftet = new Set([l.tage.indexOf(gewaehlt)]);
  const ersteWe = m => m.tage.findIndex(t => t.wochenende);
  for (const i of [0, ...l.tage.flatMap((t, i) => (hatEingang(t) ? [i] : [])), ...monate.flatMap(m => [m.von, ...(ersteWe(m) < 0 ? [] : [m.von + ersteWe(m)])])])
    if (![i - 1, i, i + 1].some(n => beschriftet.has(n))) beschriftet.add(i);
  const saeule = (t, i) => {
    const w = wert(t), ein = hatEingang(t), ab = t.ereignisse.some(e => e.betrag < 0 && e.art !== 'einkauf'), zeige = beschriftet.has(i);
    return html`<button type="button" data-tun="tag" data-tag="${t.datum}" tabindex="${t === gewaehlt ? 0 : -1}" aria-pressed="${t === gewaehlt ? 'true' : 'false'}"
      class="${[t.wochenende && 'we', t.pausiert && 'pause', !t.vorEingang && 'danach', i === 0 && 'heute', w < 0 && 'minus', ein && 'eingang'].filter(Boolean).join(' ')}"
      aria-label="${tagLang(t.datum)}: Budget ${geld(t.budget)}, abends ${geld(t.saldoAbend)}${ein ? ', Zahlungseingang' : ''}${ab ? ', Abbuchung' : ''}${t.pausiert ? ', Wochenendgeld pausiert' : ''}">
      <span class="kappe">${zeige ? geldGanz(w) : ''}</span>
      <span class="saeule" style="height:${Math.max(2, Math.round((Math.abs(w) / hoch) * 1000) / 10)}%"></span>
      <span class="zeichen">${ein ? '▲' : ''}${ab ? '▼' : ''}</span><span>${TAGE[wochentag(t.datum)]}</span><b>${+t.datum.slice(8)}</b></button>`;
  };
  const letzter = l.tage.at(-1).datum;
  const pausen = l.wochenenden.filter(w => w.pausiert), spaeter = pausen.filter(w => !w.vorEingang);
  return html`<section class="bogen" aria-label="Vorausrechnung">
    <div class="bogen-kopf"><h2>Vorausrechnung</h2>
      <div class="segment" role="group" aria-label="Anzeige"><button data-tun="leiste" data-wert="budget" aria-pressed="${!stand ? 'true' : 'false'}">Budget pro Tag</button><button data-tun="leiste" data-wert="stand" aria-pressed="${stand ? 'true' : 'false'}">Geld am Abend</button></div></div>
    <div class="monatsknoepfe" role="group" aria-label="Zu einem Monat springen">${monate.map(m => { const e = l.monatsenden.find(x => x.monat === m.monat); return html`<button type="button" data-tun="springe" data-tag="${m.tage[0].datum}"><span>${monatNur(m.monat)}</span>${e ? html`<strong class="${e.betrag < 0 ? 'rot' : ''}">${geldGanz(e.betrag)}</strong><small>${e.abzuege.length ? 'nach Abzügen' : `am ${+e.datum.slice(8)}.`}</small>` : ''}</button>`; })}</div>
    <p class="klein leise">Vorschau bis ${tagKurz(letzter)} So viel hast du jeweils am Monatsende, wenn du jeden Tag dein Budget ausgibst.${l.monatsenden.some(e => e.abzuege.length) ? ' Was zum Monatswechsel abgeht, ist schon abgezogen, auch wenn die Bank es erst in den ersten Tagen danach bucht.' : ''}</p>
    ${l.monatsenden.some(e => e.abzuege.length) ? html`<details class="abzuege"><summary>Abzüge zum Monatswechsel anzeigen</summary><ul class="konto">${l.monatsenden.filter(e => e.abzuege.length).map(e => html`<li><span class="was">${monatName(e.monat)}<small>${geld(e.konto)} auf dem Konto am ${+e.datum.slice(8)}., danach ${e.abzuege.map(a => `${a.name} ${geldVz(a.betrag)} (${tagKurz(a.datum)})`).join(', ')}</small></span><span class="betrag">${geld(e.betrag)}</span></li>`)}</ul></details>` : ''}
    ${l.engpass && !l.fehlbetrag ? html`<p class="danach-hinweis"><strong>Vom ${tagKurz(l.engpass.ab)} bis ${tagKurz(l.engpass.bis)} wird es eng.</strong> ${l.engpass.betrag
      ? `Für das, was fest eingeplant ist, fehlen voraussichtlich ${geld(l.engpass.betrag)}${l.engpass.ausPuffer ? ', auch wenn du den Sicherheitspuffer aufbrauchst' : ''}.`
      : `Fürs Tagesgeld bleibt nichts, und ${geld(l.engpass.ausPuffer)} vom Sicherheitspuffer werden gebraucht.`}</p>` : ''}
    ${l.leerAb ? html`<p class="danach-hinweis">Ab ${tagKurz(l.leerAb)} ist kein Geld mehr eingeplant, weil danach kein Zahlungseingang eingetragen ist.</p>` : ''}
    ${spaeter.length ? html`<p class="danach-hinweis">${spaeter.length === 1 ? `Am Wochenende ${zeitraum(spaeter[0])}` : `An ${spaeter.length} Wochenenden nach dem nächsten Eingang, zuerst ${zeitraum(spaeter[0])},`} pausiert das Wochenendgeld, weil ${l.schwelle ? `das Tagesbudget sonst unter ${geld(l.schwelle)} fällt` : 'das Geld für den Festbetrag nicht reicht'}.</p>` : ''}
    <div class="leiste-rahmen" id="leiste-rahmen"><div class="tagesleiste">${monate.map(m => html`<div class="monatsblock"><span class="monatsname">${monatName(m.monat)}</span><div class="monatstage">${m.tage.map((t, i) => saeule(t, m.von + i))}</div></div>`)}</div></div>
    <div class="legende"><span><i></i>Werktag</span><span><i class="we"></i>Wochenende</span><span>▲ Eingang</span><span>▼ Abbuchung oder Sparrate</span>${pausen.length ? html`<span><i class="pause"></i>Wochenendgeld pausiert</span>` : ''}<span>blass: nach dem nächsten Eingang</span></div>
    <div class="tagdetail" id="tagdetail">${tagdetail(gewaehlt)}</div>
    <details id="tabelle-tage"><summary>Als Tabelle anzeigen</summary><table class="tabelle"><thead><tr><th>Tag</th><th>Was passiert</th><th class="r">Budget</th><th class="r">Abends</th></tr></thead>
      <tbody>${monate.map(m => html`<tr><th colspan="4" class="monatszeile">${monatName(m.monat)}</th></tr>${m.tage.map(t => html`<tr><td class="betrag" style="text-align:left;padding-left:0">${tagKurz(t.datum)}</td><td>${[...(t.pausiert ? ['Wochenendgeld pausiert'] : []), ...t.ereignisse.map(e => `${e.name} ${geldVz(e.betrag)}`)].join(', ')}</td><td class="betrag">${geld(t.budget)}</td><td class="betrag">${geld(t.saldoAbend)}</td></tr>`)}`)}</tbody></table></details>
  </section>`;
}

export const tagdetail = t => html`<h3>${tagLang(t.datum)}</h3>
  <dl><div><dt>${t.wochenende && !t.pausiert ? 'Wochenendbudget' : 'Tagesbudget'}</dt><dd>${geld(t.budget)}</dd></div><div><dt>Geld am Abend</dt><dd>${geld(t.saldoAbend)}</dd></div></dl>
  ${t.pausiert ? html`<p class="klein leise" style="margin-top:.3rem">Das Wochenendgeld pausiert, der Tag zählt wie ein Werktag.</p>` : ''}
  ${t.ereignisse.length ? html`<p class="klein leise" style="margin-top:.3rem">${t.ereignisse.map(e => `${e.name} ${geldVz(e.betrag)}`).join(' · ')}</p>` : ''}`;

// Einkaufsbudget der Woche und das Geld über der Tagesgrenze
function toepfchen(l) {
  const e = l.einkauf, start = l.o.einst.einkauf, teile = [];
  if (e) teile.push(html`<section class="bogen" aria-label="Einkaufsbudget"><h2>Einkauf diese Woche</h2>
    <div class="topfzeile"><p class="topfzahl ${e.ueber ? 'rot' : ''}">${geld(e.ueber || e.rest)}</p><button class="knopf eng" data-tun="buchung-neu" data-umfang="einkauf">Eintragen</button></div>
    ${messer(e.ausgegeben / e.betrag, `${geld(e.ausgegeben)} von ${geld(e.betrag)} ausgegeben`, e.ueber ? 'ueber' : '')}
    <p class="klein leise">${e.ueber ? `Über dem Wochenbudget von ${geld(e.betrag)}. ${l.ueberschuss ? 'Das geht vom frei verfügbaren Geld ab.' : 'Das verteilt sich auf die Tagesbudgets bis zum nächsten Eingang.'}` : `Noch übrig von ${geld(e.betrag)}, bis ${tagKurz(e.bis)}`}</p></section>`);
  else if (start?.betrag) teile.push(html`<section class="bogen" aria-label="Einkaufsbudget"><h2>Einkauf</h2><p class="leise">Ab ${tagKurz(start.ab)} sind ${geld(start.betrag)} pro Woche eingeplant.</p></section>`);
  if (l.grenze) teile.push(html`<section class="bogen" aria-label="Frei verfügbares Geld"><h2>Zur freien Verfügung</h2>
    <div class="topfzeile"><p class="topfzahl">${geld(l.ueberschuss)}</p>${l.ueberschuss ? html`<button class="knopf eng" data-tun="buchung-neu" data-umfang="unerwartet">Davon ausgeben</button>` : ''}</div>
    <p class="klein leise">${l.ueberschuss ? `Bleibt ${l.naechsterEingang ? `bis ${tagKurz(l.rechnungBis)}` : 'in den nächsten 30 Tagen'} übrig, auch wenn du jeden Tag dein ganzes Tagesbudget ausgibst.` : 'Gerade reicht das Geld nicht über deine Tagesbudgets hinaus.'} <button type="button" class="textknopf" data-tun="budget">Grenze ändern</button></p>
    ${!l.glaetten && l.danach?.ohneUeberschuss < l.satzWerktag * 0.7 ? html`<p class="danach-hinweis">Gibst du alles davon aus, bleiben nach dem Eingang am ${tagKurz(l.danach.ab)} nur noch ${geld(l.danach.ohneUeberschuss)} pro Werktag. <button type="button" class="textknopf" data-tun="glaetten">Dafür zurückhalten</button></p>` : ''}</section>`);
  return teile;
}

function wochenenden(l) {
  let liste = l.wochenenden.filter(w => w.vorEingang);
  if (!liste.length) liste = l.wochenenden.slice(0, 1);
  return html`<section class="bogen" aria-label="Wochenenden"><div class="bogen-kopf"><h2>Wochenenden${l.naechsterEingang ? ' bis zum nächsten Eingang' : ''}</h2></div>
    <ul class="we-liste">${liste.map((w, i) => html`<li><span>${w.laufend ? 'Dieses Wochenende noch' : i === 0 ? 'Nächstes Wochenende' : 'Wochenende darauf'}</span><strong class="${w.budget < 0 ? 'rot' : ''}">${geld(w.budget)}</strong>
      <small>${w.pausiert ? 'normales Tagesbudget · ' : ''}${zeitraum(w)}${w.vorEingang ? '' : ', nach dem nächsten Eingang'} · danach noch ${geld(w.saldoAbend)} übrig</small></li>`)}</ul></section>`;
}

function wochenText(r) {
  const n = r.posten.filter(e => e.art === 'einkauf').length;
  return n > 1 ? `${n} Wochen, jeweils ab Wochenbeginn zurückgelegt` : 'für diese Woche zurückgelegt';
}

function rechnung(l) {
  const r = l.rechnung;
  const zeile = (name, cent, zusatz) => html`<li><span class="was">${name}${zusatz ? html`<small>${zusatz}</small>` : ''}</span>${mitBetrag(cent)}</li>`;
  const gruppe = f => r.posten.filter(f).map(e => e.name).filter((n, i, a) => a.indexOf(n) === i).join(', ');
  const frei = Math.max(0, r.frei + r.spaeter);
  const normal = [r.werktage && `${r.werktage} ${r.werktage === 1 ? 'Werktag' : 'Werktage'}`, r.pausiert && `${r.pausiert} ${r.pausiert === 1 ? 'Wochenendtag' : 'Wochenendtage'} ohne Wochenendgeld`].filter(Boolean);
  const verteilt = [normal.length && `${normal.join(' und ')} zu ${normal.length > 1 ? 'je ' : ''}${geld(l.satzWerktag)}`, r.wetage && `${r.wetage} ${r.wetage === 1 ? 'Wochenendtag' : 'Wochenendtage'} zu ${geld(l.satzWochenende)}`].filter(Boolean).join(normal.length > 1 ? ', ' : ' und ');
  return html`<section class="bogen" aria-label="Rechenweg"><div class="bogen-kopf"><h2>So wird gerechnet</h2><span class="klein leise">bis ${tagKurz(l.rechnungBis)}</span></div>
    <ul class="konto">
      <li><span class="was">Verfügbares Geld</span><span class="betrag">${geld(r.verfuegbar)}</span></li>
      ${r.heuteZurueck ? zeile('Heute schon ausgegeben', r.heuteZurueck, 'zählt zum heutigen Budget') : ''}
      ${r.fest ? zeile('Feste Ausgaben', r.fest, gruppe(e => e.art === 'aus' && e.regel)) : ''}
      ${r.geplant ? zeile('Geplante Ausgaben', r.geplant, gruppe(e => e.art === 'aus' && !e.regel && !e.einkauf)) : ''}
      ${r.einkauf ? zeile('Einkaufsbudget', r.einkauf, wochenText(r)) : ''}
      ${r.sparen ? zeile('Sparen', r.sparen, gruppe(e => e.art === 'spar' || e.art === 'zielrest')) : ''}
      ${r.puffer ? zeile('Sicherheitspuffer', r.puffer) : ''}
      ${r.spaeter ? zeile('Für die Zeit danach', r.spaeter, l.glaetten ? `damit es gleichmäßig bis ${tagKurz(r.spaeterBis)} reicht` : l.festbetrag && !r.werktage && !r.pausiert ? 'mehr als dein Festbetrag fürs Wochenende' : `für feste Ausgaben bis ${tagKurz(r.spaeterBis)}`) : ''}
      <li class="summe"><span class="was">Frei zum Ausgeben</span><span class="betrag"><span class="doppelt">${geld(frei)}</span></span></li>
    </ul>
    ${l.grenze ? html`<ul class="konto">${zeile('Tagesbudgets', r.tagesbudgets, verteilt)}
      ${l.ausUeberschuss ? zeile('Heute darüber hinaus ausgegeben', -l.ausUeberschuss) : ''}
      <li class="summe"><span class="was">Zur freien Verfügung</span><span class="betrag"><span class="doppelt">${geld(l.ueberschuss)}</span></span></li></ul>`
      : html`<p class="klein leise" style="margin-top:.6rem">Verteilt auf ${verteilt}.</p>`}
  </section>`;
}

function kommt({ lage: l, ui }) {
  const letzter = l.tage.at(-1).datum, kurz = 10;
  const alle = l.ereignisse.filter(e => e.datum <= letzter && e.art !== 'einkauf'), liste = ui.alleTermine ? alle : alle.slice(0, kurz);
  return html`<section class="bogen" aria-label="Kommende Zahlungen"><div class="bogen-kopf"><h2>Kommt als Nächstes</h2></div>
    ${liste.length ? html`<ul class="konto">${liste.map(e => html`<li>${e.art === 'zielrest'
      ? html`<span class="was">${e.name}<small>${tagKurz(e.datum)}</small></span>`
      : html`<button class="was" data-tun="termin" data-id="${e.id}">${e.name}<small>${tagKurz(e.datum)}, ${inTagen(abstand(l.heute, e.datum))}${e.fruehestens < e.datum && e.art === 'ein' ? ', spätestens' : ''}</small></button>`}${mitBetrag(e.betrag)}</li>`)}</ul>
      ${alle.length > kurz ? html`<button type="button" class="textknopf" data-tun="alle-termine" aria-expanded="${ui.alleTermine ? 'true' : 'false'}">${ui.alleTermine ? 'Weniger anzeigen' : `Alle ${alle.length} Termine bis ${tagKurz(letzter)} anzeigen`}</button>` : ''}
      <p class="klein leise" style="margin-top:.6rem">Tippe auf einen Eintrag, wenn Tag oder Betrag diesmal anders sind.</p>`
      : html`<div class="leer"><p>Noch nichts geplant. Trage zuerst ein, was jeden Monat kommt und geht.</p><a class="knopf" href="#regeln">Regelmäßiges eintragen</a></div>`}
  </section>`;
}

export function heute(z) {
  const l = z.lage;
  const erste = !l.o.regeln.length;
  return html`${kopf(z, tagLang(l.heute))}
    ${meldungen(z)}
    ${erste ? html`<div class="meldung gut"><div><strong>Damit das Budget stimmt, fehlen noch deine festen Beträge.</strong><br><span class="klein">Trage Einnahmen und monatliche Ausgaben mit ihrem Monatstag ein.</span></div>
      <div class="knoepfe"><button class="knopf haupt eng" data-tun="regel-neu" data-art="ein">Einnahme</button><button class="knopf eng" data-tun="regel-neu" data-art="aus">Ausgabe</button></div></div>` : ''}
    <div class="spalten"><div>${heldenteil(l)}<div class="nur-schmal stapel">${toepfchen(l)}${wochenenden(l)}</div>${tagesleiste(z)}${kommt(z)}</div>
    <div><div class="nur-breit-block stapel">${toepfchen(l)}${wochenenden(l)}</div>${rechnung(l)}</div></div>`;
}

// ---------- Buchungen ----------

const artText = b => (b.art === 'spar' ? (b.betrag < 0 ? 'Sparen' : 'Aus dem Sparplan') : b.art === 'korrektur' ? 'Kontoabgleich' : b.kat);

export function buchungen(z) {
  const { lage: { o, heute: h }, ui } = z, monat = ui.monat || monatVon(h);
  const b = monatsbild(o, monat, h), start = o.einst.start;
  const suche = (ui.suche || '').trim().toLowerCase();
  const liste = suche ? o.buchungen.filter(x => `${x.text} ${x.kat || ''} ${datumVoll(x.datum)} ${geld(Math.abs(x.betrag))}`.toLowerCase().includes(suche)).sort((x, y) => (x.datum < y.datum ? 1 : -1)).slice(0, 200) : b.liste;
  const zeilen = [];
  let tag = null;
  for (const x of liste) {
    if (x.datum !== tag) {
      tag = x.datum;
      const summe = liste.filter(y => y.datum === tag && y.art === 'aus' && !y.offen).reduce((s, y) => s + y.betrag, 0);
      zeilen.push(html`<li class="tagkopf"><span>${suche ? `${tagKurz(tag)}${tag.slice(0, 4)}` : tagLang(tag)}</span><span class="betrag">${summe ? geld(summe) : ''}</span></li>`);
    }
    const zusatz = [artText(x), x.offen && 'noch offen', x.datum > h && 'geplant', x.einkauf && 'Einkaufsbudget', x.art === 'aus' && !x.regel && !x.alltag && !x.einkauf && x.datum <= h && 'unerwartet', start && x.datum < start.datum && 'vor dem Startdatum, zählt nicht'].filter(Boolean).join(' · ');
    zeilen.push(html`<li class="${x.offen || x.datum > h ? 'blass' : ''}"><button class="was" data-tun="buchung" data-id="${x.id}">${x.text || artText(x)}<small>${zusatz}</small></button>${mitBetrag(x.betrag)}</li>`);
  }
  const hoch = b.kategorien[0]?.betrag || 1;
  return html`${kopf(z, 'Buchungen')}
    <div class="spalten"><section class="bogen"><div class="bogen-kopf">
      <div class="monatswahl"><button class="rund" data-tun="monat" data-schritt="-1" aria-label="Voriger Monat">${SYMBOL.links}</button><h2>${monatName(monat)}</h2><button class="rund" data-tun="monat" data-schritt="1" aria-label="Nächster Monat">${SYMBOL.rechts}</button></div>
      <button class="knopf eng" data-tun="buchung-neu">Eintragen</button></div>
      <input class="suche" id="suche" type="search" placeholder="In allen Buchungen suchen" aria-label="In allen Buchungen suchen" value="${ui.suche || ''}">
      ${zeilen.length ? html`<ul class="konto" style="margin-top:.8rem">${zeilen}</ul>` : html`<div class="leer" style="margin-top:1rem"><p>${suche ? 'Nichts gefunden.' : `Im ${monatNur(monat)} gibt es noch keine Buchungen.`}</p></div>`}
    </section>
    <div><section class="bogen"><div class="bogen-kopf"><h2>${monatNur(monat)} im Überblick</h2></div><ul class="konto">
      <li><span class="was">Einnahmen</span>${mitBetrag(b.ein)}</li><li><span class="was">Ausgaben</span>${mitBetrag(-b.aus)}</li><li><span class="was">Gespart</span>${mitBetrag(-b.gespart)}</li>
      <li class="summe"><span class="was">Übrig</span><span class="betrag"><span class="doppelt">${geld(b.ein - b.aus - b.gespart)}</span></span></li></ul></section>
      ${b.kategorien.length ? html`<section class="bogen"><div class="bogen-kopf"><h2>Wofür das Geld ging</h2></div><ul class="balken">${b.kategorien.map(k => html`<li><span>${k.name}</span><span class="betrag">${geld(k.betrag)}</span><i style="width:${(Math.max(0, k.betrag) / hoch) * 100}%"></i></li>`)}</ul></section>` : ''}
    </div></div>`;
}

// ---------- Regelmäßig ----------

const WOCHEN_IM_MONAT = 365.25 / 12 / 7;
const RHYTHMUS = { 1: 'jeden Monat', 2: 'alle 2 Monate', 3: 'vierteljährlich', 6: 'halbjährlich', 12: 'jährlich' };

export function regeln(z) {
  const { o, heute: h } = z.lage;
  const block = art => {
    const liste = o.regeln.filter(r => r.art === art).sort((a, b) => a.tag - b.tag || (a.name < b.name ? -1 : 1));
    const aktiv = liste.filter(r => !r.bis || r.bis >= h);
    return html`<section class="bogen"><div class="bogen-kopf"><h2>${art === 'ein' ? 'Einnahmen' : 'Ausgaben'}</h2><button class="knopf eng" data-tun="regel-neu" data-art="${art}">${art === 'ein' ? 'Einnahme' : 'Ausgabe'} anlegen</button></div>
      ${liste.length ? html`<ul class="konto">${liste.map(r => {
        const naechste = termine(r, plusTage(h, 1), plusTage(h, 400))[0];
        const zusatz = [(r.intervall || 1) > 1 ? RHYTHMUS[r.intervall] : null, r.auto ? null : 'mit Bestätigung', r.verspaetung && !r.auto ? `bis ${r.verspaetung} Tage später möglich` : null].filter(Boolean).join(', ');
        return html`<li class="${aktiv.includes(r) ? '' : 'blass'}"><button class="was regel" data-tun="regel" data-id="${r.id}"><span class="termin">${r.tag >= 31 ? 'Ende' : `${r.tag}.`}</span><span>${r.name}${zusatz ? html`<small>${zusatz}</small>` : ''}<small>${naechste ? `nächstes Mal ${tagKurz(naechste.datum)}` : 'beendet'}</small></span></button>${mitBetrag(art === 'ein' ? r.betrag : -r.betrag)}</li>`;
      })}
        <li class="summe"><span class="was">Im Monat<small>${aktiv.some(r => (r.intervall || 1) > 1) ? 'seltenere Beträge anteilig' : ''}</small></span><span class="betrag"><span class="doppelt">${geld(Math.abs(monatsschnitt(aktiv)))}</span></span></li></ul>`
        : html`<div class="leer"><p>${art === 'ein' ? 'Zum Beispiel BAföG, Nebenjob, Kindergeld oder Unterstützung der Familie. Jede Quelle hat ihren eigenen Monatstag.' : 'Zum Beispiel Miete, Handy, Versicherung oder Semesterbeitrag.'}</p></div>`}</section>`;
  };
  const aktiv = o.regeln.filter(r => !r.bis || r.bis >= h);
  const ein = monatsschnitt(aktiv.filter(r => r.art === 'ein')), aus = -monatsschnitt(aktiv.filter(r => r.art === 'aus'));
  const woche = o.einst.einkauf?.betrag || 0, einkauf = Math.round(woche * WOCHEN_IM_MONAT);
  return html`${kopf(z, 'Regelmäßig')}<div class="spalten gleich">${block('ein')}${block('aus')}
    <section class="bogen"><div class="bogen-kopf"><h2>Einkauf pro Woche</h2><button class="knopf eng" data-tun="einkauf">${woche ? 'Ändern' : 'Festlegen'}</button></div>
      ${woche ? html`<p class="topfzahl">${geld(woche)}</p><p class="klein leise">Montag bis Sonntag${o.einst.einkauf.ab > h ? `, ab ${tagKurz(o.einst.einkauf.ab)}` : ''}. Im Monat sind das im Schnitt ${geld(einkauf)}.</p>` : html`<p class="leise">Lege fest, wie viel du pro Woche für Lebensmittel und Haushalt brauchst. Das Geld liegt dann getrennt vom Tagesbudget bereit.</p>`}</section>
    ${aktiv.length ? html`<section class="bogen"><ul class="konto"><li><span class="was">Einnahmen im Monat</span>${mitBetrag(ein)}</li><li><span class="was">Feste Ausgaben im Monat</span>${mitBetrag(-aus)}</li>${woche ? html`<li><span class="was">Einkauf im Monat<small>im Schnitt</small></span>${mitBetrag(-einkauf)}</li>` : ''}
      <li class="summe"><span class="was">Bleibt zum Leben und Sparen</span><span class="betrag"><span class="doppelt ${ein - aus - einkauf < 0 ? 'rot' : ''}">${geld(ein - aus - einkauf)}</span></span></li></ul></section>` : ''}</div>`;
}

// ---------- Sparen ----------

const messer = (anteil, text, klasse = '') => html`<div class="messer ${klasse}" role="img" aria-label="${text}"><i style="width:${Math.round(Math.min(1, Math.max(0, anteil)) * 1000) / 10}%"></i></div>`;

export function sparen(z) {
  const { o, heute: h, ereignisse, topf } = z.lage, m = monatVon(h);
  const ziel = sparzielFuer(o, m), kuenftig = o.ziele.find(x => x.id.slice(2) > m && lebt(x));
  const gespart = gespartIm(o, m, h);
  const geplant = -ereignisse.filter(e => e.plan && monatVon(e.datum) === m).reduce((s, e) => s + e.betrag, 0);
  const rest = zielrest(ziel, gespart + geplant);
  const rp = o.einst.restplan && o.plaene.find(p => p.id === o.einst.restplan.plan);
  const verlauf = [];
  for (let i = 1; i <= 6; i++) { const v = monatPlus(m, -i), zv = sparzielFuer(o, v); if (zv) verlauf.push({ v, zv, g: gespartIm(o, v) }); }
  const gesamt = [...topf.values()].reduce((a, b) => a + b, 0);
  return html`${kopf(z, 'Sparen')}<div class="spalten"><section class="bogen"><div class="bogen-kopf"><h2>Sparpläne</h2><button class="knopf eng" data-tun="plan-neu">Sparplan anlegen</button></div>
    ${o.plaene.length ? o.plaene.map(p => {
      const b = planBild(o, p, h);
      const art = { ziel: `Ziel bis ${p.bis ? datumVoll(p.bis) : '?'}`, rate: `Feste Rate von ${geld(p.rate)}`, prozent: `${String(p.prozent).replace('.', ',')} % von jeder regelmäßigen Einnahme`, frei: 'Freie Einzahlungen' }[p.modus];
      const weiter = b.erreicht ? 'Ziel erreicht' : b.naechste ? `Nächste Rate ${geld(b.naechste.betrag)} am ${tagKurz(b.naechste.datum)}` : p.modus === 'ziel' ? `Zieltermin vorbei, es fehlen ${geld(p.ziel - b.topf)}` : '';
      return html`<article class="plan"><div class="plan-zeile"><h3>${p.name}</h3><strong>${geld(b.topf)}</strong></div>
        ${p.ziel ? html`${messer(b.anteil, `${Math.round(b.anteil * 100)} Prozent erreicht`)}<p class="klein leise">${Math.floor(b.anteil * 100)} % von ${geld(p.ziel)}${b.fertig && p.modus !== 'ziel' ? `, voraussichtlich fertig am ${datumVoll(b.fertig)}` : ''}</p>` : ''}
        <p class="klein leise">${[art, weiter, p.aufGiro ? 'liegt auf dem Girokonto' : 'liegt auf einem extra Konto'].filter(Boolean).join(' · ')}</p>
        <div class="knoepfe" style="margin-top:.2rem"><button class="knopf eng" data-tun="einzahlen" data-id="${p.id}">Einzahlen</button><button class="knopf eng" data-tun="entnehmen" data-id="${p.id}">Entnehmen</button><button class="knopf eng schlicht" data-tun="plan" data-id="${p.id}">Bearbeiten</button></div></article>`;
    }) : html`<div class="leer"><p>Vier Arten stehen zur Wahl: ein Betrag bis zu einem Datum, eine feste Monatsrate, ein Anteil deines Einkommens oder freie Einzahlungen.</p></div>`}
    ${o.plaene.length > 1 ? html`<ul class="konto"><li class="summe"><span class="was">Zusammen gespart</span><span class="betrag"><span class="doppelt">${geld(gesamt)}</span></span></li></ul>` : ''}
  </section>
  <div><section class="bogen"><div class="bogen-kopf"><h2>Sparziel im ${monatNur(m)}</h2><button class="knopf eng" data-tun="sparziel">${ziel || kuenftig ? 'Ändern' : 'Festlegen'}</button></div>
    ${ziel ? html`<div class="plan-zeile"><span>${geld(gespart)} gespart</span><strong>${geld(ziel)}</strong></div>${messer(gespart / ziel, `${geld(gespart)} von ${geld(ziel)} gespart`)}
      <ul class="konto" style="margin-top:.6rem"><li><span class="was">Kommt noch aus Sparplänen</span><span class="betrag">${geld(geplant)}</span></li><li><span class="was">Fehlt noch<small>${rp ? `geht am Monatsende in „${rp.name}“` : 'bleibt im Tagesbudget reserviert'}</small></span><span class="betrag">${geld(rest)}</span></li></ul>
      ${rest > 0 && o.plaene.length ? html`<div class="knoepfe"><button class="knopf eng" data-tun="rest-einzahlen" data-rest="${rest}">${geld(rest)} jetzt einzahlen</button></div>` : ''}`
      : html`<p class="leise">${kuenftig ? `Ab ${monatName(kuenftig.id.slice(2))} gelten ${geld(kuenftig.betrag)} im Monat.` : 'Lege fest, wie viel du jeden Monat zurücklegen willst. Der Betrag wird vom Tagesbudget ferngehalten.'}</p>`}
  </section>
  ${verlauf.length ? html`<section class="bogen"><div class="bogen-kopf"><h2>Frühere Monate</h2></div><ul class="konto">${verlauf.map(x => html`<li><span class="was">${monatName(x.v)}<small>${x.g >= x.zv ? 'Ziel erreicht' : `${geld(x.zv - x.g)} unter dem Ziel von ${geld(x.zv)}`}</small></span><span class="betrag">${geld(x.g)}</span></li>`)}</ul></section>` : ''}
  </div></div>`;
}

// ---------- Einstellungen ----------

export function einstellungen(z) {
  const { o, bankstand, grenze } = z.lage, e = o.einst, v = z.verbunden;
  const bis = g => (g < Infinity ? geld(g) : 'ohne Grenze');
  const we = [5, 6, 0].filter(t => e.wochenendtage.includes(t)).map(t => TAGE[t]).join(', ');
  return html`${kopf(z, 'Einstellungen')}<div class="einstellungen">
    <section class="bogen"><h2>Geräte und Synchronisierung</h2>
      ${v ? html`<p class="leise">Verbunden mit ${v.repo}. <span id="stand-lang">${z.abgleich.lang}</span></p>
        <div class="knoepfe"><button class="knopf haupt" data-tun="koppeln-zeigen">Weiteres Gerät koppeln</button><button class="knopf" data-tun="abgleich">Jetzt abgleichen</button><button class="knopf schlicht" data-tun="verbinden">Zugangsschlüssel erneuern</button></div>`
      : html`<p class="leise">Dieses Gerät ist noch allein. Verbinde es, damit Laptop, Tablet und Handy denselben Stand haben.</p>
        <div class="knoepfe"><button class="knopf haupt" data-tun="verbinden">Synchronisierung einrichten</button><button class="knopf" data-tun="koppeln">Mit vorhandenem Gerät koppeln</button></div>`}</section>
    ${z.installierbar ? html`<section class="bogen"><h2>Als App installieren</h2><p class="leise">Kassensturz bekommt ein eigenes Fenster und ein Symbol.</p><div class="knoepfe"><button class="knopf haupt" data-tun="installieren">Installieren</button></div></section>` : ''}
    <section class="bogen"><h2>Kontostand</h2><p class="leise">Laut Kassensturz liegen ${geld(bankstand)} auf dem Konto. Zeigt die Bank etwas anderes, gleiche es hier an.</p><div class="knoepfe"><button class="knopf" data-tun="kontostand">Kontostand abgleichen</button></div></section>
    <section class="bogen"><h2>Einkaufsbudget</h2><p class="leise">${e.einkauf?.betrag ? `${geld(e.einkauf.betrag)} pro Woche sind für Einkäufe reserviert.` : 'Reserviere jede Woche einen festen Betrag für Lebensmittel und Haushalt.'}</p><div class="knoepfe"><button class="knopf" data-tun="einkauf">${e.einkauf?.betrag ? 'Ändern' : 'Festlegen'}</button></div></section>
    <section class="bogen"><h2>Tages- und Wochenendbudget</h2><ul class="konto">
      <li><span class="was">Höchstens pro Werktag<small>was darüber liegt, bleibt zur freien Verfügung</small></span><span class="betrag">${bis(grenze?.werktag ?? Infinity)}</span></li>
      ${e.wochenendfest ? '' : html`<li><span class="was">Höchstens pro Wochenendtag</span><span class="betrag">${bis(grenze?.wochenende ?? Infinity)}</span></li>`}
      <li><span class="was">Wochenendgeld pausiert unter<small>so viel soll pro Werktag mindestens da sein, sonst bekommt das Wochenende nur ein normales Tagesbudget</small></span><span class="betrag">${e.schwelle ? geld(e.schwelle) : 'nie'}</span></li>
      <li><span class="was">Sicherheitspuffer<small>bleibt immer unangetastet</small></span><span class="betrag">${geld(e.puffer)}</span></li>
      <li><span class="was">Wochenendgeld<small>${we || 'kein Tag ausgewählt'}${e.wochenendfest ? ', Festbetrag für das ganze Wochenende' : ', Vielfaches eines Werktags'}</small></span><span class="betrag">${e.wochenendfest ? geld(e.wochenendfest) : `${String(e.wochenendfaktor).replace('.', ',')}-fach`}</span></li>
      <li><span class="was">Gleichmäßig verteilen<small>hält Geld zurück, wenn es nach dem nächsten Eingang eng wird</small></span><span class="betrag">${e.glaetten ? 'an' : 'aus'}</span></li></ul>
      <div class="knoepfe"><button class="knopf" data-tun="budget">Ändern</button></div></section>
    <section class="bogen"><h2>Sichern und mitnehmen</h2><p class="leise">Die Sicherungsdatei ist nicht verschlüsselt. Bewahre sie sicher auf.</p><div class="knoepfe"><button class="knopf" data-tun="sichern">Sicherung speichern</button><button class="knopf" data-tun="csv">Tabelle für Excel (CSV)</button><button class="knopf" data-tun="wiederherstellen">Sicherung einspielen</button></div></section>
    <section class="bogen"><h2>Dieses Gerät</h2><p class="leise">Entfernt Daten und Zugang von diesem Gerät. ${v ? 'Der synchronisierte Stand bleibt erhalten.' : 'Ohne Synchronisierung sind die Daten danach weg.'}</p><div class="knoepfe"><button class="knopf gefahr" data-tun="zuruecksetzen">Gerät zurücksetzen</button></div></section>
    <p class="klein leise">Schriften Besley und Instrument Sans (SIL Open Font License), QR-Code von Kazuhiko Arase (MIT).</p>
  </div>`;
}

export function willkommen(z) {
  if (z.verbunden) return html`<div class="willkommen"><h1>Kassensturz</h1><p>${z.abgleich.art === 'fehler' || z.abgleich.art === 'offline' ? z.abgleich.lang : 'Deine Daten werden geholt …'}</p><div class="knoepfe"><button class="knopf" data-tun="abgleich">Erneut versuchen</button><button class="knopf schlicht" data-tun="start">Neu anfangen</button></div></div>`;
  return html`<div class="willkommen"><h1>Kassensturz</h1><p>Sieh jeden Tag, was du bis zum nächsten Zahlungseingang noch ausgeben kannst.</p>
    <section class="bogen"><h2>Neu anfangen</h2><p class="leise">Du brauchst nur deinen heutigen Kontostand.</p><div class="knoepfe"><button class="knopf haupt" data-tun="start">Los geht’s</button></div></section>
    <section class="bogen"><h2>Kassensturz läuft schon auf einem anderen Gerät</h2><p class="leise">Öffne dort Einstellungen, dann „Weiteres Gerät koppeln“.</p><div class="knoepfe"><button class="knopf" data-tun="koppeln">Dieses Gerät koppeln</button></div></section></div>`;
}
