import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { stand, swLies } from '../tools/version.js';

test('Offline-Liste ist vollständig und die Version aktuell (sonst: npm run version-setzen)', () => {
  const { version, dateien } = stand(), sw = swLies();
  assert.ok(sw.includes(`const VERSION = '${version}';`), 'docs/ wurde geändert, aber die Version nicht neu gesetzt');
  for (const d of dateien) if (d !== 'index.html') { assert.ok(sw.includes(`'${d}'`), d); assert.ok(existsSync(new URL(`../docs/${d}`, import.meta.url))); }
});
