import { describe, expect, it, vi } from 'vitest';
import { resubmitTracker } from './resubmit';

const engineWith = (statuses: string[]) => {
  let n = 0;
  return {
    recordEvent: vi.fn(async () => ({ clientEventId: `c${++n}`, status: statuses[n - 1] })),
    discard: vi.fn(async () => undefined),
  };
};

describe('edit and resubmit (BR-27-31)', () => {
  it('a fixed resend on the same slot discards the refused item, linked to the new one', async () => {
    const e = engineWith(['REJECTED', 'APPLIED']);
    const r = resubmitTracker(e as never);
    await r.record('DELIVERY_COLLECT', {} as never, { targetId: 5 });
    expect(e.discard).not.toHaveBeenCalled();
    await r.record('DELIVERY_COLLECT', {} as never, { targetId: 5 });
    expect(e.discard).toHaveBeenCalledWith('c1', 'MISTAKE', { linkedClientEventId: 'c2' });
  });

  it('a second refusal replaces the first; another target never discards', async () => {
    const e = engineWith(['REJECTED', 'REJECTED', 'APPLIED', 'PENDING']);
    const r = resubmitTracker(e as never);
    await r.record('KEY_ISSUE', {} as never);
    await r.record('KEY_ISSUE', {} as never);
    expect(e.discard).toHaveBeenLastCalledWith('c1', 'MISTAKE', { linkedClientEventId: 'c2' });
    await r.record('DELIVERY_COLLECT', {} as never, { targetId: 6 });
    expect(e.discard).toHaveBeenCalledTimes(1);
    await r.record('KEY_ISSUE', {} as never);
    expect(e.discard).toHaveBeenLastCalledWith('c2', 'MISTAKE', { linkedClientEventId: 'c4' });
  });

  it('an explicit slot keeps subjects apart', async () => {
    const e = engineWith(['REJECTED', 'APPLIED']);
    const r = resubmitTracker(e as never);
    await r.record('STAFF_ENTRY', {} as never, {}, 'staff:STAFF:1');
    await r.record('STAFF_ENTRY', {} as never, {}, 'staff:STAFF:2');
    expect(e.discard).not.toHaveBeenCalled();
  });

  it('Failure Queue edit: the named refused item is discarded and linked, the time is passed on', async () => {
    const e = engineWith(['REJECTED']);
    const r = resubmitTracker(e as never);
    const at = '2026-12-15T05:00:00.000Z';
    await r.record('VISITOR_ENTRY_CREATE', {} as never, { replaces: 'old-1', deviceRecordedAt: at });
    expect(e.recordEvent).toHaveBeenCalledWith('VISITOR_ENTRY_CREATE', {}, { deviceRecordedAt: at });
    // even when the corrected event is refused again, the old one goes (the new one is now in the queue)
    expect(e.discard).toHaveBeenCalledWith('old-1', 'MISTAKE', { linkedClientEventId: 'c1' });
  });
});
