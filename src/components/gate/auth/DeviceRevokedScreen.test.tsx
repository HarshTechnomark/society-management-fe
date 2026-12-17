import { act, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { asInstalledApp, renderShell, shellEngine } from './testShell';

beforeEach(() => asInstalledApp());
afterEach(() => vi.unstubAllGlobals());

describe('Device Revoked (BR-27-19, US-27-07)', () => {
  it('says the tablet was removed, how many entries are kept, and a supervisor can pair again', async () => {
    const engine = shellEngine();
    const db = await engine.db();
    await db.put('quarantine', {
      seq: 1,
      type: 'SOS_RAISE',
      clientEventId: 'a',
      quarantinedAt: 1,
      sealed: { iv: new Uint8Array(12), ct: new ArrayBuffer(16) },
    });
    const { session } = renderShell([{ type: 'REVOKED' }], {}, engine);
    expect(await screen.findByTestId('gate-revoked')).toHaveTextContent(
      'This tablet was removed from the society. Give it to your supervisor.',
    );
    expect(await screen.findByTestId('gate-revoked-kept')).toHaveTextContent(
      'Unsent entries kept locked on this tablet for 7 days: 1.',
    );
    act(() => screen.getByRole('button', { name: 'Pair again (supervisor only)' }).click());
    expect(screen.getByText('Pair this tablet again? Only a supervisor should do this.')).toBeInTheDocument();
    act(() => screen.getByRole('button', { name: 'Cancel' }).click());
    expect(session.get().phase).toBe('REVOKED');
    act(() => screen.getByRole('button', { name: 'Pair again (supervisor only)' }).click());
    act(() => screen.getByRole('button', { name: 'Continue' }).click());
    expect(session.get().phase).toBe('UNPAIRED');
    expect(await screen.findByTestId('gate-pairing')).toBeInTheDocument();
  });

  it('the count shows once the engine has moved the unsent items, after the screen opened', async () => {
    const engine = shellEngine();
    renderShell([{ type: 'REVOKED' }], {}, engine);
    await act(async () => undefined);
    expect(screen.queryByTestId('gate-revoked-kept')).not.toBeInTheDocument();
    const db = await engine.db();
    await db.put('quarantine', {
      seq: 1,
      type: 'VISITOR_ENTRY_EXIT',
      clientEventId: 'a',
      quarantinedAt: 1,
      sealed: { iv: new Uint8Array(12), ct: new ArrayBuffer(16) },
    });
    act(() => engine.fake.emit('revoked', { quarantined: 1 }));
    expect(await screen.findByTestId('gate-revoked-kept')).toHaveTextContent(': 1.');
    expect(screen.queryByText(/deleted after 7 days/)).not.toBeInTheDocument();
  });

  it('nothing quarantined: no count line', async () => {
    renderShell([{ type: 'REVOKED' }]);
    await Promise.resolve();
    expect(screen.queryByTestId('gate-revoked-kept')).not.toBeInTheDocument();
  });
});
