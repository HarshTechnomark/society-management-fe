import { describe, expect, it } from 'vitest';
import {
  checkPin,
  decryptBytes,
  aadOf,
  encryptBytes,
  generateDataKey,
  offlineHash,
  openRecord,
  pbkdf2,
  pinVerifier,
  sealRecord,
  sha256Hex,
  toHex,
  uuid,
  verifyEd25519,
  verifyPassQr,
} from './crypto';

const b64url = (b: Uint8Array | ArrayBuffer) =>
  Buffer.from(b instanceof Uint8Array ? b : new Uint8Array(b)).toString('base64url');

describe('AES-256-GCM records (BR-27-13)', () => {
  it('uses one non-extractable key and a fresh 12-byte IV per record', async () => {
    const key = await generateDataKey();
    expect(key.extractable).toBe(false);
    expect(key.algorithm).toMatchObject({ name: 'AES-GCM', length: 256 });
    const a = await sealRecord(key, 'outbox', 7, { name: 'Rakesh' });
    const b = await sealRecord(key, 'outbox', 7, { name: 'Rakesh' });
    expect(a.iv.length).toBe(12);
    expect(toHex(a.iv)).not.toBe(toHex(b.iv));
    expect(await openRecord(key, 'outbox', 7, a)).toEqual({ name: 'Rakesh' });
  });

  it('binds the record to store:key (another key, store or tampered bytes fail)', async () => {
    const key = await generateDataKey();
    const s = await sealRecord(key, 'guards', 12, { salt: 'x' });
    await expect(openRecord(key, 'guards', 13, s)).rejects.toThrow();
    await expect(openRecord(key, 'media', 12, s)).rejects.toThrow();
    const bad = new Uint8Array(s.ct.slice(0));
    bad[0] ^= 1;
    await expect(openRecord(key, 'guards', 12, { iv: s.iv, ct: bad.buffer })).rejects.toThrow();
    await expect(openRecord(await generateDataKey(), 'guards', 12, s)).rejects.toThrow();
  });

  it('encrypts raw bytes (media) too', async () => {
    const key = await generateDataKey();
    const bytes = new Uint8Array([1, 2, 3, 255]);
    const s = await encryptBytes(key, bytes, aadOf('media', 'm-1'));
    expect(new Uint8Array(await decryptBytes(key, s, aadOf('media', 'm-1')))).toEqual(bytes);
  });
});

describe('PBKDF2 PIN verifier (BR-27-9)', () => {
  it('matches the RFC 6070-style SHA-256 vector', async () => {
    const out = await pbkdf2('password', new TextEncoder().encode('salt'), 1, 32);
    expect(toHex(out)).toBe('120fb6cffcf8b32c43e7225256c4f837a86548c92ccc35480805987cb70be17b');
  });

  it('accepts the right PIN and refuses a wrong one; salt is random', async () => {
    const v = await pinVerifier('2580', 1000);
    expect(v.salt.length).toBe(16);
    expect(v.verifier.length).toBe(32);
    expect(await checkPin('2580', v)).toBe(true);
    expect(await checkPin('2581', v)).toBe(false);
    const w = await pinVerifier('2580', 1000);
    expect(toHex(w.verifier)).not.toBe(toHex(v.verifier));
  });
});

describe('hashes and ids', () => {
  it('offlineHash is SHA-256 hex of salt:value (module 17 offlineHash)', async () => {
    expect(await sha256Hex('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    expect(await offlineHash('s1', '482913')).toBe(await sha256Hex('s1:482913'));
  });

  it('makes lowercase UUID v4s', () => {
    expect(uuid()).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });
});

describe('Ed25519 pass QR (BR-27-47)', () => {
  async function signer() {
    const pair = (await crypto.subtle.generateKey({ name: 'Ed25519' }, true, [
      'sign',
      'verify',
    ])) as CryptoKeyPair;
    const spki = Buffer.from(await crypto.subtle.exportKey('spki', pair.publicKey)).toString('base64');
    const sign = async (payload: object) => {
      const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
      const sig = await crypto.subtle.sign(
        { name: 'Ed25519' },
        pair.privateKey,
        new TextEncoder().encode(body),
      );
      return `${body}.${b64url(sig)}`;
    };
    return { spki, sign };
  }

  it('verifies a module 17 token and returns { p, s, n, e }', async () => {
    const { spki, sign } = await signer();
    const token = await sign({ p: 77, s: 2, n: 'nonce1', e: 1_800_000_000 });
    expect(await verifyPassQr(token, spki)).toEqual({ p: 77, s: 2, n: 'nonce1', e: 1_800_000_000 });
  });

  it('refuses a forged, re-signed or malformed token', async () => {
    const a = await signer();
    const b = await signer();
    const token = await a.sign({ p: 77, s: 2, n: 'n', e: 1 });
    expect(await verifyPassQr(token, b.spki)).toBe(false);
    const [, sig] = token.split('.');
    const other = Buffer.from(JSON.stringify({ p: 78, s: 2, n: 'n', e: 1 })).toString('base64url');
    expect(await verifyPassQr(`${other}.${sig}`, a.spki)).toBe(false);
    expect(await verifyPassQr('nodot', a.spki)).toBe(false);
    expect(await verifyPassQr(await a.sign({ p: 'x', s: 2, n: 'n', e: 1 }), a.spki)).toBe(false);
  });

  it('verifies a raw signature', async () => {
    const { spki } = await signer();
    expect(await verifyEd25519(spki, new Uint8Array([1]), new Uint8Array(64))).toBe(false);
  });
});
