// Ende-zu-Ende-Verschlüsselung: AES-256-GCM, Schlüssel per PBKDF2 aus der Passphrase.
// Auf GitHub landen nur verschlüsselte Bytes.

export const RUNDEN = 600000;
const enc = new TextEncoder(), dec = new TextDecoder();

export function b64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
export const ausB64 = text => Uint8Array.from(atob(text.replace(/\s/g, '')), z => z.charCodeAt(0));
export const b64url = bytes => b64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const ausB64url = text => ausB64(text.replace(/-/g, '+').replace(/_/g, '/'));
export const zufall = n => crypto.getRandomValues(new Uint8Array(n));

export async function schluesselAus(passphrase, salz, runden = RUNDEN) {
  const roh = await crypto.subtle.importKey('raw', enc.encode(passphrase.normalize('NFKC').trim()), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: salz, iterations: runden }, roh,
    { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

async function durch(strom, bytes) {
  return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(strom)).arrayBuffer());
}

// Aufbau: [1 Version][1 gepackt?][12 IV][Chiffrat]. `zweck` bindet den Inhalt an seinen Dateinamen.
export async function verschluessle(schluessel, daten, zweck) {
  let klar = enc.encode(JSON.stringify(daten)), gepackt = 0;
  if (typeof CompressionStream !== 'undefined') { klar = await durch(new CompressionStream('gzip'), klar); gepackt = 1; }
  const iv = zufall(12);
  const chiffrat = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(zweck) }, schluessel, klar));
  const aus = new Uint8Array(14 + chiffrat.length);
  aus.set([1, gepackt]); aus.set(iv, 2); aus.set(chiffrat, 14);
  return aus;
}

export async function entschluessle(schluessel, bytes, zweck) {
  if (bytes[0] !== 1) throw new Error('Unbekanntes Datenformat');
  let klar = new Uint8Array(await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: bytes.subarray(2, 14), additionalData: enc.encode(zweck) }, schluessel, bytes.subarray(14)));
  if (bytes[1]) klar = await durch(new DecompressionStream('gzip'), klar);
  return JSON.parse(dec.decode(klar));
}
