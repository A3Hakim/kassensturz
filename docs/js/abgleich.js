// Abgleich über ein privates GitHub-Repository.
//
// Die Daten sind in Fächer geteilt: "stamm" (Regeln, Pläne, Einstellungen) und je Monat eines.
// Jedes Fach ist eine verschlüsselte Datei. Eine Änderung schreibt nur ihr eigenes Fach neu.
// Treffen zwei Änderungen zusammen, lehnt GitHub die spätere ab (sha passt nicht);
// dann wird geholt, zusammengeführt und erneut geschrieben. So geht nichts verloren.

import { ausB64, ausB64url, b64, b64url, entschluessle, RUNDEN, schluesselAus, verschluessle, zufall } from './krypto.js';

export class AbgleichFehler extends Error {
  constructor(art, text, warte = 0) { super(text); this.art = art; this.warte = warte; }
}

const KENNWORT = 'schluessel.json';

async function schluesseldatei(schluessel, salz, runden) {
  const probe = b64url(await verschluessle(schluessel, 'kassensturz', 'probe'));
  return new TextEncoder().encode(JSON.stringify({ v: 1, salz, runden, probe }));
}

export class GitHub {
  constructor({ repo, token, basis = 'https://api.github.com', hole = (...a) => fetch(...a) }) {
    Object.assign(this, { repo, token, basis, hole });
  }

  async ruf(pfad, { methode = 'GET', roh = false, etag, inhalt } = {}) {
    const kopf = {
      Authorization: `Bearer ${this.token}`,
      Accept: roh ? 'application/vnd.github.raw+json' : 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
    };
    if (etag) kopf['If-None-Match'] = etag;
    if (inhalt) kopf['Content-Type'] = 'application/json';
    let a;
    try {
      a = await this.hole(`${this.basis}/repos/${this.repo}${pfad}`, { method: methode, headers: kopf, cache: 'no-store', body: inhalt && JSON.stringify(inhalt), signal: AbortSignal.timeout(30000) });
    } catch { throw new AbgleichFehler('offline', 'Keine Verbindung zu GitHub'); }
    if (a.ok || [304, 404, 409, 422].includes(a.status)) return a;
    if (a.status === 401) throw new AbgleichFehler('token', 'GitHub lehnt den Zugangsschlüssel ab. Er ist abgelaufen oder ungültig.');
    if (a.status === 429 || (a.status === 403 && (a.headers.get('retry-after') || a.headers.get('x-ratelimit-remaining') === '0'))) {
      const bis = +a.headers.get('x-ratelimit-reset') * 1000 - Date.now();
      throw new AbgleichFehler('limit', 'GitHub bittet um eine kurze Pause.', Math.min(36e5, Math.max(6e4, +a.headers.get('retry-after') * 1000 || bis || 0)));
    }
    if (a.status === 403) throw new AbgleichFehler('token', 'Der Zugangsschlüssel darf dieses Repository nicht ändern. Nötig ist „Contents: Read and write“.');
    throw new AbgleichFehler('offline', `GitHub antwortet gerade nicht (${a.status}).`);
  }

  repoInfo() { return this.ruf(''); }
  liste(etag) { return this.ruf('/contents/daten', { etag }); }
  datei(pfad) { return this.ruf(`/contents/${pfad}`); }
  blob(sha) { return this.ruf(`/git/blobs/${sha}`, { roh: true }); }
  schreibe(pfad, bytes, sha) {
    return this.ruf(`/contents/${pfad}`, { methode: 'PUT', inhalt: { message: 'Abgleich', content: b64(bytes), ...(sha ? { sha } : {}) } });
  }
}

// Verbindet ein Gerät: prüft Zugang und Passphrase, legt beim ersten Mal die Schlüsseldatei an.
export async function verbinde({ repo, token, passphrase, basis, hole }) {
  repo = repo.trim().replace(/^https:\/\/github\.com\//, '').replace(/\/+$/, '');
  token = token.trim();
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) throw new AbgleichFehler('eingabe', 'Das Repository braucht die Form „name/repository“.');
  const gh = new GitHub({ repo, token, basis, hole });
  const info = await gh.repoInfo();
  if (!info.ok) throw new AbgleichFehler('repo', 'Repository nicht gefunden. Prüfe den Namen und ob der Zugangsschlüssel dafür gilt.');
  if (!(await info.json()).private) throw new AbgleichFehler('repo', 'Dieses Repository ist öffentlich. Kassensturz nutzt nur private Repositorys.');

  for (let versuch = 0; versuch < 2; versuch++) {
    const da = await gh.datei(KENNWORT);
    if (da.ok) {
      const { salz, runden, probe } = JSON.parse(new TextDecoder().decode(ausB64((await da.json()).content)));
      const schluessel = await schluesselAus(passphrase, ausB64url(salz), runden);
      try { await entschluessle(schluessel, ausB64url(probe), 'probe'); }
      catch { throw new AbgleichFehler('passphrase', 'Die Passphrase stimmt nicht.'); }
      return { repo, token, schluessel, salz, runden };
    }
    const salz = zufall(16), schluessel = await schluesselAus(passphrase, salz);
    const a = await gh.schreibe(KENNWORT, await schluesseldatei(schluessel, b64url(salz), RUNDEN));
    if (a.ok) return { repo, token, schluessel, salz: b64url(salz), runden: RUNDEN };
    // Ein anderes Gerät war gerade schneller: noch einmal lesen
  }
  throw new AbgleichFehler('repo', 'Die Schlüsseldatei ließ sich nicht anlegen.');
}

// Kopplungscode: Repository und Zugangsschlüssel, verschlüsselt mit der Passphrase.
// Ohne Passphrase ist der Code wertlos.
export async function kopplungscode({ repo, token, schluessel, salz, runden }) {
  return [repo, salz, runden, b64url(await verschluessle(schluessel, token, 'kopplung'))].join('~');
}

export async function ausKopplungscode(code, passphrase) {
  const [repo, salz, runden, paket] = decodeURIComponent(code.trim().replace(/^.*#koppeln=/, '')).split('~');
  if (!paket || !(+runden >= 1e5 && +runden <= 5e6)) throw new AbgleichFehler('eingabe', 'Der Kopplungscode ist unvollständig.');
  try {
    const schluessel = await schluesselAus(passphrase, ausB64url(salz), +runden);
    return { repo, token: await entschluessle(schluessel, ausB64url(paket), 'kopplung') };
  } catch { throw new AbgleichFehler('passphrase', 'Die Passphrase passt nicht zu diesem Code.'); }
}

export class Abgleich {
  constructor(lager, optionen = {}) { this.lager = lager; this.optionen = optionen; }

  async zugang() {
    const z = this.lager.meta.zugang;
    if (!z) return null;
    if (this.gh?.kennung !== z.paket) {
      const token = await entschluessle(z.schluessel, z.paket, 'token');
      this.gh = Object.assign(new GitHub({ repo: z.repo, token, ...this.optionen }), { kennung: z.paket, schluessel: z.schluessel });
    }
    return this.gh;
  }

  async merkeZugang({ repo, token, schluessel, salz, runden }) {
    const schmutzig = {};
    const alt = this.lager.meta.zugang;
    for (const f of new Set([...this.lager.saetze.keys()].map(id => (id.startsWith('b_') ? `b-${id.slice(2, 6)}-${id.slice(6, 8)}` : 'stamm')))) schmutzig[f] = 1;
    await this.lager.setzeMeta({
      zugang: { repo, schluessel, salz, runden, paket: await verschluessle(schluessel, token, 'token') },
      ...(alt?.repo === repo && alt?.salz === salz ? {} : { schmutzig, shas: {}, etag: undefined }),
    });
  }

  async code() {
    const gh = await this.zugang(), z = this.lager.meta.zugang;
    return kopplungscode({ repo: z.repo, token: gh.token, schluessel: z.schluessel, salz: z.salz, runden: z.runden });
  }

  // Ein vollständiger Durchgang: holen, zusammenführen, Eigenes hochladen.
  // `nachHolen` läuft erst, wenn alle Fächer da sind (dann werden fällige Buchungen angelegt).
  async runde(nachHolen = async () => {}) {
    const gh = await this.zugang();
    if (!gh) return null;
    const { lager } = this, ergebnis = { geholt: 0, gesendet: 0 };
    for (let versuch = 0; versuch < 6; versuch++) {
      ergebnis.geholt += await this.#hole(gh, versuch > 0);
      await nachHolen(ergebnis.geholt);
      let konflikt = false;
      for (const [fach, stand] of Object.entries(lager.meta.schmutzig || {})) {
        const inhalt = await verschluessle(gh.schluessel, lager.fach(fach), fach);
        const a = await gh.schreibe(`daten/${fach}.bin`, inhalt, lager.meta.shas?.[fach]);
        if (a.status === 404) throw new AbgleichFehler('token', 'Der Zugangsschlüssel darf dieses Repository nicht ändern.');
        if (!a.ok) { konflikt = true; break; }
        const shas = { ...lager.meta.shas, [fach]: (await a.json()).content.sha };
        const schmutzig = { ...lager.meta.schmutzig };
        if (schmutzig[fach] === stand) delete schmutzig[fach]; // sonst kam während des Sendens Neues dazu
        await lager.setzeMeta({ shas, schmutzig });
        ergebnis.gesendet++;
      }
      if (!konflikt) return ergebnis;
      await new Promise(w => setTimeout(w, (this.optionen.pause ?? 400) * (versuch + 1) * (0.5 + Math.random())));
    }
    throw new AbgleichFehler('offline', 'Der Abgleich kam nicht durch, neuer Versuch folgt.');
  }

  async #hole(gh, erzwungen) {
    const { lager } = this;
    const a = await gh.liste(erzwungen ? undefined : lager.meta.etag);
    if (a.status === 304) return 0;
    if (a.status === 404) { // noch keine Daten – oder kein Zugriff mehr
      if (!(await gh.repoInfo()).ok) throw new AbgleichFehler('repo', 'Das Daten-Repository ist nicht mehr erreichbar.');
      const z = lager.meta.zugang;
      if ((await gh.datei(KENNWORT)).status === 404) await gh.schreibe(KENNWORT, await schluesseldatei(z.schluessel, z.salz, z.runden));
    }
    let neu = 0;
    const dateien = a.status === 404 ? [] : (await a.json()).filter(d => d.name.endsWith('.bin'));
    // Fehlt dort eine Datei, die es schon gab, wird sie aus dem Stand dieses Geräts neu angelegt
    const weg = Object.keys(lager.meta.shas || {}).filter(f => !dateien.some(d => d.name === `${f}.bin`));
    if (weg.length) await lager.setzeMeta({
      shas: Object.fromEntries(Object.entries(lager.meta.shas).filter(([f]) => !weg.includes(f))),
      schmutzig: { ...lager.meta.schmutzig, ...Object.fromEntries(weg.map(f => [f, (lager.meta.schmutzig?.[f] || 0) + 1])) },
    });
    const offen = dateien.filter(d => lager.meta.shas?.[d.name.slice(0, -4)] !== d.sha);
    const inhalte = await Promise.all(offen.map(async d => {
      const fach = d.name.slice(0, -4), b = await gh.blob(d.sha);
      if (!b.ok) throw new AbgleichFehler('offline', 'Eine Datei ließ sich nicht laden.');
      try { return { fach, sha: d.sha, fern: await entschluessle(gh.schluessel, new Uint8Array(await b.arrayBuffer()), fach) }; }
      catch { throw new AbgleichFehler('passphrase', 'Die Daten lassen sich mit dieser Passphrase nicht lesen.'); }
    }));
    for (const { fach, sha, fern } of inhalte) {
      const e = await lager.uebernimm(fach, fern, { shas: { ...lager.meta.shas, [fach]: sha } });
      neu += e.neu;
      if (e.hierNeuer) await lager.setzeMeta({ schmutzig: { ...lager.meta.schmutzig, [fach]: (lager.meta.schmutzig?.[fach] || 0) + 1 } });
    }
    await lager.setzeMeta({ etag: a.headers.get('etag') || undefined });
    if (neu) lager.melde('fern');
    return neu;
  }
}
