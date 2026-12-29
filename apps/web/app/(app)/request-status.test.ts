import { describe, expect, it, vi } from 'vitest';
import { createRequestStatus } from '../../lib/request-status';

describe('browser request status', () => {
  it('does not count checks as writes or acknowledge a save without a server marker', () => {
    const status = createRequestStatus();
    const listener = vi.fn();
    const unsubscribe = status.subscribe(listener);
    status.start(false);
    expect(status.get()).toMatchObject({ requests: 1, writes: 0, acknowledgedAt: null });
    status.response(false, 200, false);
    status.finish(false);
    status.start(true);
    status.response(true, 200, false);
    status.finish(true);
    expect(status.get()).toMatchObject({ requests: 0, writes: 0, acknowledgedAt: null, failedWrite: null });
    expect(listener).toHaveBeenCalledTimes(4);
    unsubscribe();
  });

  it('tracks concurrent requests and keeps an unconfirmed failed write visible after an unrelated acknowledgement', () => {
    const status = createRequestStatus();
    status.start(true);
    status.start(true);
    status.start(false);
    expect(status.get()).toMatchObject({ requests: 3, writes: 2 });
    status.disconnected(true);
    status.finish(true);
    const failure = status.get().failedWrite;
    expect(failure?.kind).toBe('connection');
    status.response(true, 201, true);
    status.finish(true);
    status.finish(false);
    expect(status.get()).toMatchObject({ requests: 0, writes: 0, failedWrite: failure });
    expect(status.get().acknowledgedAt).toBeGreaterThan(0);
    status.dismissFailure();
    expect(status.get().failedWrite).toBeNull();
  });

  it('distinguishes sign-in and server errors and never acknowledges a rejected write', () => {
    const status = createRequestStatus();
    status.response(true, 401, false);
    expect(status.get()).toMatchObject({ authRequired: true, acknowledgedAt: null, failedWrite: { kind: 'auth' } });
    status.checked();
    expect(status.get()).toMatchObject({ authRequired: false, failedWrite: { kind: 'auth' } });
    status.response(true, 503, false);
    expect(status.get()).toMatchObject({ acknowledgedAt: null, failedWrite: { kind: 'server' } });
    status.response(true, 400, false);
    expect(status.get().failedWrite?.kind).toBe('rejected');
  });
});
