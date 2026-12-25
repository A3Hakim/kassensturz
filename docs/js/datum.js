// Datumsrechnung mit ISO-Texten ("2026-12-25"). Gerechnet wird in ganzen Tagen
// (UTC), damit die Umstellung auf Sommerzeit nie einen Tag verschluckt.

export const tagNr = iso =>
  Math.round(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / 864e5);
export const vonNr = nr => new Date(nr * 864e5).toISOString().slice(0, 10);
export const plusTage = (iso, n) => vonNr(tagNr(iso) + n);
export const abstand = (von, bis) => tagNr(bis) - tagNr(von);
export const wochentag = iso => new Date(tagNr(iso) * 864e5).getUTCDay(); // 0 = Sonntag

export const wochenstart = iso => plusTage(iso, -((wochentag(iso) + 6) % 7)); // Montag

export const monatVon = iso => iso.slice(0, 7);
export const monatNr = m => +m.slice(0, 4) * 12 + (+m.slice(5, 7) - 1);
export const monatAusNr = nr =>
  `${String(Math.floor(nr / 12)).padStart(4, '0')}-${String((nr % 12) + 1).padStart(2, '0')}`;
export const monatPlus = (m, n) => monatAusNr(monatNr(m) + n);
export const tageImMonat = m =>
  new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7), 0)).getUTCDate();
export const imMonat = (m, tag) =>
  `${m}-${String(Math.min(Math.max(1, tag), tageImMonat(m))).padStart(2, '0')}`;
export const monatsende = m => imMonat(m, 31);

export function heuteLokal(jetzt = new Date()) {
  const z = n => String(n).padStart(2, '0');
  return `${jetzt.getFullYear()}-${z(jetzt.getMonth() + 1)}-${z(jetzt.getDate())}`;
}

export const istDatum = s =>
  typeof s === 'string' && /^\d{4}-\d\d-\d\d$/.test(s) && !isNaN(Date.parse(s)) && vonNr(tagNr(s)) === s;

function ostersonntag(jahr) {
  const a = jahr % 19, b = Math.floor(jahr / 100), c = jahr % 100;
  const d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const monat = Math.floor((h + l - 7 * m + 114) / 31), tag = ((h + l - 7 * m + 114) % 31) + 1;
  return vonNr(Math.round(Date.UTC(jahr, monat - 1, tag) / 864e5));
}

// Tage, an denen Banken in Europa keine Zahlungen ausführen (TARGET-Kalender).
export function bankarbeitstag(iso) {
  const w = wochentag(iso);
  if (w === 0 || w === 6) return false;
  if (['01-01', '05-01', '12-25', '12-26'].includes(iso.slice(5))) return false;
  const ostern = ostersonntag(+iso.slice(0, 4));
  return iso !== plusTage(ostern, -2) && iso !== plusTage(ostern, 1);
}

// regel: 'genau' | 'vorher' | 'nachher'
export function aufBankarbeitstag(iso, regel) {
  const schritt = regel === 'vorher' ? -1 : regel === 'nachher' ? 1 : 0;
  if (!schritt) return iso;
  while (!bankarbeitstag(iso)) iso = plusTage(iso, schritt);
  return iso;
}
