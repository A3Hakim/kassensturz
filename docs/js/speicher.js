// Lokaler Speicher: Jedes Gerät hat alle Daten selbst und läuft deshalb auch ohne Netz.
import { fachVon, gewinnt } from './kern.js';

// Ablage in IndexedDB. `sichere` schreibt Sätze und Merkposten in einem Zug.
export function indexedDbAblage(name = 'kassensturz') {
  let db;
  const fertig = anfrage => new Promise((ok, nein) => { anfrage.onsuccess = () => ok(anfrage.result); anfrage.onerror = () => nein(anfrage.error); });
  return {
    async oeffne() {
      const a = indexedDB.open(name, 1);
      a.onupgradeneeded = () => { a.result.createObjectStore('saetze', { keyPath: 'id' }); a.result.createObjectStore('meta'); };
      db = await fertig(a);
      db.onversionchange = () => db.close();
    },
    async lies() {
      const tx = db.transaction(['saetze', 'meta']);
      const [saetze, schluessel, werte] = await Promise.all([fertig(tx.objectStore('saetze').getAll()),
        fertig(tx.objectStore('meta').getAllKeys()), fertig(tx.objectStore('meta').getAll())]);
      return { saetze, meta: Object.fromEntries(schluessel.map((k, i) => [k, werte[i]])) };
    },
    sichere(saetze, meta = {}) {
      return new Promise((ok, nein) => {
        const tx = db.transaction(['saetze', 'meta'], 'readwrite');
        for (const s of saetze) tx.objectStore('saetze').put(s);
        for (const [k, w] of Object.entries(meta)) w === undefined ? tx.objectStore('meta').delete(k) : tx.objectStore('meta').put(w, k);
        tx.oncomplete = ok; tx.onerror = tx.onabort = () => nein(tx.error);
      });
    },
    leere() {
      return new Promise((ok, nein) => {
        const tx = db.transaction(['saetze', 'meta'], 'readwrite');
        tx.objectStore('saetze').clear(); tx.objectStore('meta').clear();
        tx.oncomplete = ok; tx.onerror = () => nein(tx.error);
      });
    },
  };
}

export const fluechtigeAblage = () => ({
  async oeffne() {}, async lies() { return { saetze: [], meta: {} }; }, async sichere() {}, async leere() {},
});

export class Lager {
  constructor(ablage, uhr = Date.now) {
    this.ablage = ablage; this.uhr = uhr;
    this.saetze = new Map(); this.meta = {}; this.hoerer = new Set(); this.letzte = 0;
  }

  async lade() {
    await this.ablage.oeffne();
    await this.neuLesen();
  }

  async neuLesen() {
    const { saetze, meta } = await this.ablage.lies();
    this.saetze = new Map(saetze.map(s => [s.id, s]));
    this.meta = meta;
    for (const s of saetze) this.merkeZeit(s.u);
  }

  hoere(fn) { this.hoerer.add(fn); return () => this.hoerer.delete(fn); }
  melde(art) { for (const fn of this.hoerer) fn(art); }

  // Eine Uhr eines anderen Geräts kann vorgehen. Eigene Änderungen müssen trotzdem neuer sein,
  // aber eine völlig verstellte Uhr soll nicht alles anstecken.
  merkeZeit(u) { if (u > this.letzte && u < this.uhr() + 864e5) this.letzte = u; }
  zeit() { return (this.letzte = Math.max(this.uhr(), this.letzte + 1)); }

  #schmutz(saetze) {
    const s = { ...(this.meta.schmutzig || {}) };
    for (const { id } of saetze) s[fachVon(id)] = (s[fachVon(id)] || 0) + 1;
    return (this.meta.schmutzig = s);
  }

  // Änderung von Hand
  async schreibe(...saetze) {
    const fertig = saetze.map(s => ({ ...s, u: this.zeit(), m: 1 }));
    for (const s of fertig) this.saetze.set(s.id, s);
    const schmutzig = this.#schmutz(fertig);
    await this.ablage.sichere(fertig, { schmutzig });
    this.melde('lokal');
    return fertig;
  }

  loesche(...ids) {
    return this.schreibe(...ids.map(id => ({ id, t: this.saetze.get(id)?.t, del: true })));
  }

  // Automatisch angelegte Buchungen
  async lege(saetze) {
    if (!saetze.length) return;
    for (const s of saetze) this.saetze.set(s.id, s);
    const schmutzig = this.#schmutz(saetze);
    await this.ablage.sichere(saetze, { schmutzig });
    this.melde('automatik');
  }

  // Stand aus der Ferne einarbeiten. Meldet, ob hier Neueres liegt, das zurück muss.
  async uebernimm(fach, fern, meta = {}) {
    const neu = [], fernIds = new Set();
    let hierNeuer = false;
    for (const f of fern) {
      fernIds.add(f.id);
      const hier = this.saetze.get(f.id);
      if (gewinnt(f, hier)) {
        if (!hier || JSON.stringify(hier) !== JSON.stringify(f)) { neu.push(f); this.saetze.set(f.id, f); this.merkeZeit(f.u); }
      } else if (JSON.stringify(hier) !== JSON.stringify(f)) hierNeuer = true;
    }
    if (!hierNeuer) for (const id of this.saetze.keys()) if (fachVon(id) === fach && !fernIds.has(id)) { hierNeuer = true; break; }
    Object.assign(this.meta, meta);
    await this.ablage.sichere(neu, meta);
    return { neu: neu.length, hierNeuer };
  }

  fach(name) { return [...this.saetze.values()].filter(s => fachVon(s.id) === name); }

  async setzeMeta(meta) {
    for (const [k, w] of Object.entries(meta)) w === undefined ? delete this.meta[k] : (this.meta[k] = w);
    await this.ablage.sichere([], meta);
  }

  async leere() { await this.ablage.leere(); this.saetze.clear(); this.meta = {}; this.melde('fern'); }
}
