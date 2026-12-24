import { wochentag } from './datum.js';

const euro = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' });
const euroGanz = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
const minus = s => s.replace('-', '−');

export const geld = cent => minus(euro.format((cent || 0) / 100));
export const geldGanz = cent => minus(euroGanz.format(Math.trunc((cent || 0) / 100)));
export const geldVz = cent => (cent > 0 ? '+' : '') + geld(cent);
export const geldFeld = cent => ((cent || 0) / 100).toFixed(2).replace('.', ',').replace('-', '−');

// "12,50", "1.234,56", "12.50", "3,20 + 4,50" → Cent; null bei ungültiger Eingabe
export function leseGeld(text) {
  const roh = String(text ?? '').replace(/[\s €]/g, '').replace(/−/g, '-');
  if (!roh) return null;
  let summe = 0;
  for (const teil of roh.split('+')) {
    let t = teil;
    if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
    else if (/^-?\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '');
    if (!/^-?(\d+(\.\d{0,2})?|\.\d{1,2})$/.test(t)) return null;
    summe += Math.round(parseFloat(t) * 100);
  }
  return Math.abs(summe) > 1e11 ? null : summe;
}

export const TAGE = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
const TAGE_LANG = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
const MONATE = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];

export const tagKurz = iso => `${TAGE[wochentag(iso)]}, ${iso.slice(8)}.${iso.slice(5, 7)}.`;
export const tagLang = iso => `${TAGE_LANG[wochentag(iso)]}, ${+iso.slice(8)}. ${MONATE[+iso.slice(5, 7) - 1]}`;
export const datumVoll = iso => `${iso.slice(8)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}`;
export const monatName = m => `${MONATE[+m.slice(5, 7) - 1]} ${m.slice(0, 4)}`;
export const monatNur = m => MONATE[+m.slice(5, 7) - 1];
export const inTagen = n => (n === 0 ? 'heute' : n === 1 ? 'morgen' : n < 0 ? (n === -1 ? 'gestern' : `vor ${-n} Tagen`) : `in ${n} Tagen`);

// HTML mit automatischem Maskieren: Texte aus Eingaben können nie als Code landen.
class Html { constructor(s) { this.s = s; } toString() { return this.s; } }
const maske = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const wert = w => {
  if (w === null || w === undefined || w === false || w === true) return '';
  if (w instanceof Html) return w.s;
  if (Array.isArray(w)) return w.map(wert).join('');
  return String(w).replace(/[&<>"']/g, z => maske[z]);
};
export const html = (teile, ...werte) =>
  new Html(teile.reduce((s, t, i) => s + t + (i < werte.length ? wert(werte[i]) : ''), ''));
