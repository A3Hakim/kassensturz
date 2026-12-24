// Nachbau des kleinen Teils der GitHub-Schnittstelle, den Kassensturz benutzt.
// Nur für Tests und die lokale Vorschau.
import { createHash } from 'node:crypto';

export function githubAttrappe({ token = 'test-token', repos = {}, stoerung = () => null } = {}) {
  const zustand = {}; // repo → { privat, dateien: Map(pfad → { sha, bytes }), blobs: Map }
  for (const [name, privat] of Object.entries(repos)) zustand[name] = { privat, dateien: new Map(), blobs: new Map(), schreibvorgaenge: 0 };
  const sha = bytes => createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex');
  const antwort = (status, inhalt, kopf = {}) => ({ status, kopf: { 'content-type': 'application/json', ...kopf }, inhalt: Buffer.isBuffer(inhalt) ? inhalt : inhalt === undefined ? '' : JSON.stringify(inhalt) });

  function bearbeite(methode, pfad, kopf, koerper) {
    const kaputt = stoerung(methode, pfad);
    if (kaputt) return antwort(kaputt, { message: 'Störung' });
    if (kopf.authorization !== `Bearer ${token}`) return antwort(401, { message: 'Bad credentials' });
    const treffer = pfad.match(/^\/repos\/([^/]+\/[^/]+)(\/.*)?$/);
    const repo = treffer && zustand[treffer[1]], rest = treffer?.[2] || '';
    if (!repo) return antwort(404, { message: 'Not Found' });
    if (!rest) return antwort(200, { private: repo.privat });
    if (rest === '/contents/daten' && methode === 'GET') {
      const liste = [...repo.dateien].filter(([p]) => p.startsWith('daten/')).map(([p, d]) => ({ name: p.slice(6), sha: d.sha }));
      if (!liste.length) return antwort(404, { message: 'Not Found' });
      const etag = `W/"${createHash('sha1').update(JSON.stringify(liste)).digest('hex')}"`;
      return kopf['if-none-match'] === etag ? antwort(304, undefined, { etag }) : antwort(200, liste, { etag });
    }
    if (rest.startsWith('/git/blobs/')) {
      const b = repo.blobs.get(rest.slice(11));
      return b ? antwort(200, b, { 'content-type': 'application/octet-stream' }) : antwort(404, {});
    }
    if (rest.startsWith('/contents/')) {
      const p = rest.slice(10), da = repo.dateien.get(p);
      if (methode === 'GET') return da ? antwort(200, { sha: da.sha, content: da.bytes.toString('base64') }) : antwort(404, {});
      if (methode === 'PUT') {
        const e = JSON.parse(koerper);
        if (da && !e.sha) return antwort(422, { message: '"sha" wasn\'t supplied.' });
        if ((da?.sha || undefined) !== e.sha) return antwort(409, { message: 'does not match' });
        const bytes = Buffer.from(e.content, 'base64'), s = sha(bytes);
        repo.dateien.set(p, { sha: s, bytes }); repo.blobs.set(s, bytes); repo.schreibvorgaenge++;
        return antwort(200, { content: { sha: s } });
      }
    }
    return antwort(404, {});
  }

  return {
    zustand, bearbeite,
    hole: async (url, o = {}) => {
      const kopf = Object.fromEntries(Object.entries(o.headers || {}).map(([k, w]) => [k.toLowerCase(), w]));
      await new Promise(w => setTimeout(w, Math.random() * 3));
      const a = bearbeite(o.method || 'GET', new URL(url).pathname, kopf, o.body);
      return new Response([204, 304].includes(a.status) ? null : a.inhalt, { status: a.status, headers: a.kopf });
    },
  };
}
