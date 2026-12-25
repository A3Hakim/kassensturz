// Hält die App vollständig auf dem Gerät vor, damit sie ohne Netz startet.
// VERSION und DATEIEN schreibt tools/version.js.
const VERSION = 'fc6c30b2734d';
const DATEIEN = [
  './',
  'css/app.css',
  'js/abgleich.js',
  'js/ansichten.js',
  'js/app.js',
  'js/blaetter.js',
  'js/datum.js',
  'js/format.js',
  'js/kern.js',
  'js/krypto.js',
  'js/qrcode.mjs',
  'js/speicher.js',
  'manifest.webmanifest',
  'schrift/besley.woff2',
  'schrift/instrument-sans.woff2',
  'symbole/symbol-180.png',
  'symbole/symbol-192.png',
  'symbole/symbol-512.png',
  'symbole/symbol-maskable-512.png',
  'symbole/symbol.svg',
];
const LAGER = `kassensturz-${VERSION}`;

self.addEventListener('install', e => {
  e.waitUntil(caches.open(LAGER).then(c => c.addAll(DATEIEN.map(d => new Request(d, { cache: 'reload' })))));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(namen => Promise.all(namen.filter(n => n.startsWith('kassensturz-') && n !== LAGER).map(n => caches.delete(n))))
    .then(() => self.clients.claim()));
});

self.addEventListener('message', e => { if (e.data === 'uebernehmen') self.skipWaiting(); });

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/gh/')) return;
  const suche = e.request.mode === 'navigate' ? './' : e.request;
  e.respondWith(caches.open(LAGER).then(c => c.match(suche, { ignoreSearch: true })).then(treffer => treffer || fetch(e.request)));
});
