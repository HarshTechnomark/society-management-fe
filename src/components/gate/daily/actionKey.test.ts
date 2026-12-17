import { describe, expect, it } from 'vitest';
import { actionKeyStore } from './actionKey';

describe('actionKeyStore', () => {
  const store = () => {
    let n = 0;
    return actionKeyStore(() => `k${++n}`);
  };

  it('reuses the key on every retry of the same action', () => {
    const s = store();
    const a = s.keyFor('move.start:1', { gatePassCode: 'ABCD1234', version: 3 });
    expect(s.keyFor('move.start:1', { gatePassCode: 'ABCD1234', version: 3 })).toBe(a);
    expect(s.keyFor('move.start:1', { gatePassCode: 'ABCD1234', version: 3 })).toBe(a);
  });

  it('makes a new key when the body or the route changes', () => {
    const s = store();
    const a = s.keyFor('move.start:1', { gatePassCode: 'ABCD1234', version: 3 });
    const b = s.keyFor('move.start:1', { gatePassCode: 'ABCD9999', version: 3 });
    expect(b).not.toBe(a);
    expect(s.keyFor('move.complete:1', { gatePassCode: 'ABCD9999', version: 3 })).not.toBe(b);
  });

  it('makes a new key after the action succeeded', () => {
    const s = store();
    const a = s.keyFor('amenity.checkIn', { qrToken: 'X' });
    s.done();
    expect(s.keyFor('amenity.checkIn', { qrToken: 'X' })).not.toBe(a);
  });
});
