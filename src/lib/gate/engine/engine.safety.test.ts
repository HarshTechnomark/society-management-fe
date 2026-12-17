/** 27.6 additions to the engine: incident evidence photos (`morePhotoLocalIds`), SOS ack "already acknowledged" = done, lane B roll-call answers. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fail, flush, makeHarness, ok, T0, waitFor, type Harness } from './engine.testkit';

let h: Harness;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
  vi.setSystemTime(T0);
});
afterEach(async () => {
  h?.engine.stop();
  if (h) await waitFor(() => !h.engine.busy());
  await flush(60);
  vi.useRealTimers();
});

const incident = {
  clientEventId: '',
  title: 'Broken barrier',
  category: 'DAMAGE' as const,
  severity: 'MEDIUM' as const,
  description: 'The barrier arm was broken by a car.',
  occurredAt: new Date(T0).toISOString(),
  locationText: 'Main gate',
};

describe('27.6 engine additions', () => {
  it('uploads every incident photo first and sends all file ids in fileIds; the photos are removed once applied', async () => {
    h = await makeHarness({ signedIn: true });
    h.server.when(
      r => r.path === '/gate/incidents',
      req => ok({ id: 71, fileIds: (req.body as { fileIds: number[] }).fileIds }, 201),
    );
    const a = await h.engine.addPhoto(new Blob(['a'], { type: 'image/jpeg' }), {
      purpose: 'SECURITY_EVIDENCE',
    });
    const b = await h.engine.addPhoto(new Blob(['b'], { type: 'image/jpeg' }), {
      purpose: 'SECURITY_EVIDENCE',
    });
    const c = await h.engine.addPhoto(new Blob(['c'], { type: 'image/jpeg' }), {
      purpose: 'SECURITY_EVIDENCE',
    });
    const r = await h.engine.recordEvent('INCIDENT_CREATE', incident, {
      photoLocalId: a,
      morePhotoLocalIds: [b, c],
    });
    expect(r.status).toBe('APPLIED');
    const call = h.server.callsTo('/gate/incidents')[0];
    expect((call.body as { fileIds: number[] }).fileIds).toHaveLength(3);
    expect(call.headers['Idempotency-Key']).toBe(r.clientEventId);
    for (const id of [a, b, c]) expect(await h.store.get('media', id)).toBeUndefined();
  });

  it('a queued SOS_ACK answered SOS_ALREADY_ACKNOWLEDGED is done (CONFLICT), not a failure', async () => {
    h = await makeHarness({ signedIn: true });
    h.server.when(r => r.path === '/gate/sos/9001/acknowledge', fail(409, 'SOS_ALREADY_ACKNOWLEDGED'));
    const r = await h.engine.recordEvent('SOS_ACK', {}, { targetId: 9001 });
    expect(r.status).toBe('CONFLICT');
    expect(h.engine.getState().counts.failed).toBe(0);
    const body = h.server.callsTo('/gate/sos/9001/acknowledge')[0].body as { clientEventId: string };
    expect(body.clientEventId).toBe(r.clientEventId);
  });

  it('a roll-call answer is lane B with Idempotency-Key = clientEventId and the strict body', async () => {
    h = await makeHarness({ signedIn: true });
    h.server.when(
      r => r.path === '/gate/emergency-broadcasts/31/responses',
      ok({ responseId: 501, status: 'SAFE' }, 201),
    );
    const r = await h.engine.recordEvent(
      'EMERGENCY_RESPONSE',
      { status: 'SAFE', unitId: 41 },
      { targetId: 31 },
    );
    expect(r.status).toBe('APPLIED');
    const call = h.server.callsTo('/gate/emergency-broadcasts/31/responses')[0];
    expect(call.headers['Idempotency-Key']).toBe(r.clientEventId);
    expect(call.body).toEqual({ status: 'SAFE', unitId: 41 });
  });
});
