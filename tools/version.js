// Schreibt Dateiliste und Prüfsumme in docs/sw.js. Nach jeder Änderung an docs/ ausführen,
// damit die Geräte die neue Fassung bemerken.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const wurzel = fileURLToPath(new URL('../docs/', import.meta.url));

export function stand() {
  const dateien = readdirSync(wurzel, { recursive: true, withFileTypes: true })
    .filter(d => d.isFile() && !['sw.js', '.nojekyll', 'LIZENZ.txt'].includes(d.name))
    .map(d => `${d.parentPath}/${d.name}`.replaceAll('\\', '/').slice(wurzel.replaceAll('\\', '/').length).replace(/^\//, '')).sort();
  const h = createHash('sha256');
  for (const d of dateien) {
    let inhalt = readFileSync(wurzel + d);
    if (/\.(js|mjs|css|html|svg|webmanifest)$/.test(d)) inhalt = inhalt.toString('utf8').replaceAll('\r\n', '\n');
    h.update(d).update(inhalt);
  }
  return { version: h.digest('hex').slice(0, 12), dateien };
}

export const swLies = () => readFileSync(wurzel + 'sw.js', 'utf8');

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { version, dateien } = stand();
  const neu = swLies()
    .replace(/const VERSION = .*;/, `const VERSION = '${version}';`)
    .replace(/const DATEIEN = \[[^\]]*\];/, `const DATEIEN = [\n${['./', ...dateien.filter(d => d !== 'index.html')].map(d => `  '${d}',`).join('\n')}\n];`);
  writeFileSync(wurzel + 'sw.js', neu);
  console.log(`Version ${version}, ${dateien.length} Dateien`);
}
