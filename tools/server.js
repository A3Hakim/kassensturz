// Lokale Vorschau: liefert docs/ aus und stellt unter /gh ein nachgebautes GitHub bereit.
// Für den Alltag nicht nötig, dort läuft die App als installierte Web-App.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { githubAttrappe } from './github-attrappe.js';

const wurzel = fileURLToPath(new URL('../docs/', import.meta.url));
const port = +(process.argv.find(a => a.startsWith('--port='))?.slice(7) || 4325);
const typen = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain; charset=utf-8' };
const gh = githubAttrappe({ repos: { 'test/kassensturz-daten': true } });

createServer(async (req, res) => {
  const pfad = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (pfad.startsWith('/gh/')) {
    let koerper = ''; for await (const t of req) koerper += t;
    const a = gh.bearbeite(req.method, pfad.slice(3), req.headers, koerper);
    res.writeHead(a.status, a.kopf); return res.end(a.inhalt);
  }
  const datei = normalize(join(wurzel, pfad.endsWith('/') ? pfad + 'index.html' : pfad));
  if (!datei.startsWith(normalize(wurzel))) { res.writeHead(403); return res.end(); }
  try {
    const inhalt = await readFile(datei);
    res.writeHead(200, { 'content-type': typen[extname(datei)] || 'application/octet-stream', 'cache-control': 'no-store' });
    res.end(inhalt);
  } catch { res.writeHead(404); res.end('Nicht gefunden'); }
}).listen(port, '127.0.0.1', () => console.log(`Kassensturz-Vorschau: http://localhost:${port}/`));
