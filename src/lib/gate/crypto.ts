/**
 * WebCrypto helpers of the console (spec 27 BR-27-9, BR-27-13, BR-27-47, BR-27-48). No npm package: AES-256-GCM,
 * PBKDF2-HMAC-SHA-256, SHA-256 and Ed25519 all come from `crypto.subtle` (browsers and Node 24 in the tests).
 *
 * - `generateDataKey()`: the one non-extractable `sa_gate_key` (stored as a `CryptoKey` object in the `keys` store).
 * - `sealRecord` / `openRecord`: JSON value ⇄ `{ iv, ct }` with a fresh 12-byte IV per record and the additional
 *   authenticated data `storeName:recordKey`, so a row moved to another key or store fails to decrypt.
 * - `pinVerifier` / `checkPin`: the local PIN verifier (100,000 iterations, 32 bytes, 16-byte salt).
 * - `sha256Hex`, `offlineHash`: the bootstrap hashes (`SHA-256(offlineSalt + ':' + value)`, hex).
 * - `verifyEd25519`, `verifyPassQr`: the offline pass QR check (null when the browser has no Ed25519).
 */
import type { QrPayload } from '@/types/gate';

/** Encrypted part of a record. `iv` is 12 random bytes; `ct` is ciphertext plus the 16-byte GCM tag. */
export interface Sealed {
  iv: Uint8Array;
  ct: ArrayBuffer;
}

export const PBKDF2_ITERATIONS = 100_000;
export const PIN_SALT_BYTES = 16;
export const PIN_VERIFIER_BYTES = 32;

const enc = new TextEncoder();
const dec = new TextDecoder();

const subtle = (): SubtleCrypto => {
  const s = globalThis.crypto?.subtle;
  if (!s) throw new Error('WebCrypto is not available (needs a secure context)');
  return s;
};

/** Copies into a fresh ArrayBuffer-backed view (WebCrypto rejects views over SharedArrayBuffer and odd realms). */
const bytes = (v: Uint8Array | ArrayBuffer): Uint8Array<ArrayBuffer> => {
  const src = v instanceof Uint8Array ? v : new Uint8Array(v);
  const out = new Uint8Array(new ArrayBuffer(src.byteLength));
  out.set(src);
  return out;
};

export const randomBytes = (n: number): Uint8Array<ArrayBuffer> =>
  globalThis.crypto.getRandomValues(new Uint8Array(new ArrayBuffer(n)));

/** UUID v4 (lowercase) for `clientEventId`, `clientBatchId` and media ids (BR-27-22). */
export function uuid(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function')
    return globalThis.crypto.randomUUID().toLowerCase();
  const b = randomBytes(16);
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = toHex(b);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

export const toHex = (v: Uint8Array | ArrayBuffer): string =>
  Array.from(v instanceof Uint8Array ? v : new Uint8Array(v), x => x.toString(16).padStart(2, '0')).join('');

export function fromBase64(b64: string): Uint8Array<ArrayBuffer> {
  const s = b64.replace(/-/g, '+').replace(/_/g, '/');
  const padded = s + '='.repeat((4 - (s.length % 4)) % 4);
  const bin = atob(padded);
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
/** base64url (or standard base64) to text (UTF-8). */
export const base64UrlToText = (s: string): string => dec.decode(fromBase64(s));

/** Constant-time comparison of two byte arrays. */
export function equalBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a[i] ^ b[i];
  return d === 0;
}

// ------------------------------------------------------------------ AES-256-GCM (BR-27-13)

/** The one data key: AES-GCM 256, non-extractable (`extractable: false`). */
export function generateDataKey(): Promise<CryptoKey> {
  return subtle().generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

/** The additional authenticated data of a record: `storeName:recordKey`. */
export const aadOf = (store: string, key: string | number): Uint8Array<ArrayBuffer> =>
  bytes(enc.encode(`${store}:${key}`));

export async function encryptBytes(
  key: CryptoKey,
  plain: Uint8Array | ArrayBuffer,
  aad: Uint8Array<ArrayBuffer>,
): Promise<Sealed> {
  const iv = randomBytes(12);
  const ct = await subtle().encrypt({ name: 'AES-GCM', iv, additionalData: aad }, key, bytes(plain));
  return { iv, ct };
}

/** Throws (`OperationError`) when the key, the AAD or the bytes do not match. */
export async function decryptBytes(key: CryptoKey, sealed: Sealed, aad: Uint8Array<ArrayBuffer>) {
  return subtle().decrypt(
    { name: 'AES-GCM', iv: bytes(sealed.iv), additionalData: aad },
    key,
    bytes(sealed.ct),
  );
}

/** Encrypts a JSON value for `store` / `recordKey`. */
export async function sealRecord(
  key: CryptoKey,
  store: string,
  recordKey: string | number,
  value: unknown,
): Promise<Sealed> {
  return encryptBytes(key, enc.encode(JSON.stringify(value)), aadOf(store, recordKey));
}

/** Decrypts a value sealed by `sealRecord` for the same `store` / `recordKey`. */
export async function openRecord<T>(
  key: CryptoKey,
  store: string,
  recordKey: string | number,
  sealed: Sealed,
): Promise<T> {
  const plain = await decryptBytes(key, sealed, aadOf(store, recordKey));
  return JSON.parse(dec.decode(plain)) as T;
}

// ------------------------------------------------------------------ PBKDF2 (BR-27-9)

export async function pbkdf2(
  secret: string,
  salt: Uint8Array,
  iterations = PBKDF2_ITERATIONS,
  length = PIN_VERIFIER_BYTES,
): Promise<Uint8Array<ArrayBuffer>> {
  const base = await subtle().importKey('raw', bytes(enc.encode(secret)), 'PBKDF2', false, ['deriveBits']);
  const bits = await subtle().deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: bytes(salt), iterations },
    base,
    length * 8,
  );
  return new Uint8Array(bits);
}

/** A new verifier for `pin`: `{ salt, verifier, iterations }`. The PIN itself is never stored. */
export async function pinVerifier(pin: string, iterations = PBKDF2_ITERATIONS) {
  const salt = randomBytes(PIN_SALT_BYTES);
  return { salt, verifier: await pbkdf2(pin, salt, iterations), iterations };
}

/** True when `pin` matches the stored verifier (constant-time compare). */
export async function checkPin(
  pin: string,
  stored: { salt: Uint8Array; verifier: Uint8Array; iterations: number },
): Promise<boolean> {
  const got = await pbkdf2(pin, stored.salt, stored.iterations, stored.verifier.length);
  return equalBytes(got, stored.verifier);
}

// ------------------------------------------------------------------ hashes (BR-27-47, BR-27-48)

export async function sha256Hex(text: string): Promise<string> {
  return toHex(await subtle().digest('SHA-256', bytes(enc.encode(text))));
}
/** `SHA-256(offlineSalt + ':' + value)` in hex, as module 17 `offlineHash`. */
export const offlineHash = (salt: string, value: string): Promise<string> => sha256Hex(`${salt}:${value}`);

// ------------------------------------------------------------------ Ed25519 (BR-27-47)

/**
 * Verifies an Ed25519 signature. `publicKey` is the DER SPKI key in base64 (module 17 `passPublicKey`). Returns
 * null when this browser has no Ed25519 in WebCrypto (then the pass is checked online only).
 */
export async function verifyEd25519(
  publicKeyB64: string,
  message: Uint8Array,
  signature: Uint8Array,
): Promise<boolean | null> {
  let key: CryptoKey;
  try {
    key = await subtle().importKey('spki', fromBase64(publicKeyB64), { name: 'Ed25519' }, false, ['verify']);
  } catch (e) {
    if (
      e instanceof Error &&
      (e.name === 'NotSupportedError' || /not supported|unrecognized/i.test(e.message))
    )
      return null;
    return false;
  }
  try {
    return await subtle().verify({ name: 'Ed25519' }, key, bytes(signature), bytes(message));
  } catch {
    return false;
  }
}

/** True when this browser can verify Ed25519 signatures. */
export async function ed25519Supported(): Promise<boolean> {
  try {
    const k = await subtle().generateKey({ name: 'Ed25519' }, false, ['sign', 'verify']);
    return !!k;
  } catch {
    return false;
  }
}

/**
 * A pass QR token `base64url(JSON {p,s,n,e}).base64url(signature)`: the payload when the signature is valid, `false`
 * when the token is malformed or forged, null when Ed25519 is not available. Society, expiry, nonce and revocation
 * are checked by the caller (part c) against the cache.
 */
export async function verifyPassQr(token: string, publicKeyB64: string): Promise<QrPayload | false | null> {
  const parts = token.split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) return false;
  const [body, sig] = parts;
  let signature: Uint8Array;
  try {
    signature = fromBase64(sig);
  } catch {
    return false;
  }
  const ok = await verifyEd25519(publicKeyB64, enc.encode(body), signature);
  if (ok === null) return null;
  if (!ok) return false;
  try {
    const p = JSON.parse(base64UrlToText(body)) as Record<string, unknown>;
    if (!Number.isInteger(p.p) || !Number.isInteger(p.s) || typeof p.n !== 'string' || !Number.isInteger(p.e))
      return false;
    return { p: p.p as number, s: p.s as number, n: p.n, e: p.e as number };
  } catch {
    return false;
  }
}
