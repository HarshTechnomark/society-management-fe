import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/apiClient';
import { gateConnectivity } from '../connectivity';
import { createFakeEngine } from '../fakeEngine';
import {
  cleanPairingInput,
  factsOf,
  finishPairing,
  formatPairingCode,
  isCompletePairingCode,
  pairErrorKey,
  pairTablet,
} from './pairing';
import { DEVICE, pairResult } from './testUtils';

describe('pairing code', () => {
  it('cleans, limits to 8 and formats like the admin app', () => {
    expect(cleanPairingInput('k7m2-9qxa')).toBe('K7M29QXA');
    expect(cleanPairingInput('k7m2 9qxa ZZZ')).toBe('K7M29QXA');
    expect(cleanPairingInput('IO10')).toBe(''); // not in the alphabet
    expect(formatPairingCode('K7M29QXA')).toBe('K7M2-9QXA');
    expect(formatPairingCode('K7M')).toBe('K7M');
    expect(isCompletePairingCode('K7M29QXA')).toBe(true);
    expect(isCompletePairingCode('K7M29QX')).toBe(false);
  });

  it('maps server codes to messages', () => {
    expect(pairErrorKey(new ApiError(400, 'PAIRING_CODE_INVALID', 'x'))).toBe('gate.pair.error.invalid');
    expect(pairErrorKey(new ApiError(400, 'PAIRING_CODE_EXPIRED', 'x'))).toBe('gate.pair.error.expired');
    expect(pairErrorKey(new ApiError(0, 'NETWORK_ERROR', 'x'))).toBe('gate.pair.error.offline');
    expect(pairErrorKey(new ApiError(429, 'RATE_LIMITED', 'x'))).toBe('gate.pair.error.tooMany');
    expect(pairErrorKey(new ApiError(423, 'SOCIETY_CLOSED', 'x'))).toBe('gate.pair.error.closed');
    expect(pairErrorKey(new Error('x'))).toBe('gate.pair.error.generic');
  });

  it('device facts from the pair response', () => {
    expect(factsOf(pairResult())).toEqual(DEVICE);
    expect(factsOf({ ...pairResult(), gate: null })).toMatchObject({ gateId: null, gateName: null });
  });
});

describe('pairTablet (BR-27-2, BR-27-20)', () => {
  it('a fresh tablet: pairs and stores the facts', async () => {
    const engine = createFakeEngine();
    const pair = vi.fn().mockResolvedValue(pairResult());
    const r = await pairTablet(engine, 'K7M29QXA', { pair, userAgent: () => 'UA' });
    expect(pair).toHaveBeenCalledWith({ pairingCode: 'K7M29QXA', userAgent: 'UA' });
    expect(r).toEqual({ kind: 'PAIRED', facts: DEVICE, wiped: false });
    expect(await engine.getCache().device()).toEqual(DEVICE);
  });

  it('same society again: keeps the data', async () => {
    const engine = createFakeEngine({ cache: { device: DEVICE } });
    await engine.recordEvent('SOS_RAISE', { clientEventId: 'x', category: 'OTHER' }, { direct: false });
    const r = await pairTablet(engine, 'K7M29QXA', { pair: vi.fn().mockResolvedValue(pairResult()) });
    expect(r).toMatchObject({ kind: 'PAIRED', wiped: false });
    expect(engine.fake.items).toHaveLength(1);
  });

  it('another society: asks first with the unsent count, then wipes', async () => {
    const engine = createFakeEngine({ online: false, cache: { device: DEVICE } });
    await engine.recordEvent('SOS_RAISE', { clientEventId: 'x', category: 'OTHER' });
    await engine.recordEvent('SOS_RAISE', { clientEventId: 'y', category: 'OTHER' });
    const r = await pairTablet(engine, 'K7M29QXA', {
      pair: vi.fn().mockResolvedValue(pairResult(9, 'Green Park CHS')),
    });
    expect(r).toMatchObject({ kind: 'CONFIRM_OTHER_SOCIETY', unsent: 2, previous: DEVICE });
    expect(await engine.getCache().device()).toEqual(DEVICE); // nothing changed yet
    if (r.kind !== 'CONFIRM_OTHER_SOCIETY') throw new Error('expected a question');
    gateConnectivity.block('NOT_PAIRED');
    expect(await finishPairing(engine, r.facts)).toEqual({ wiped: true });
    expect(gateConnectivity.getFacts().blocked).toBeNull();
    expect(engine.fake.items).toHaveLength(0);
  });

  it('a refused code throws the ApiError', async () => {
    const engine = createFakeEngine();
    const err = new ApiError(400, 'PAIRING_CODE_EXPIRED', 'x');
    await expect(pairTablet(engine, 'K7M29QXA', { pair: vi.fn().mockRejectedValue(err) })).rejects.toBe(err);
  });
});
