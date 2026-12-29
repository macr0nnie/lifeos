export type WriteFailure = { at: number; kind: 'connection' | 'server' | 'rejected' | 'auth' };

export interface RequestStatus {
  requests: number;
  writes: number;
  acknowledgedAt: number | null;
  failedWrite: WriteFailure | null;
  authRequired: boolean;
}

const INITIAL: RequestStatus = { requests: 0, writes: 0, acknowledgedAt: null, failedWrite: null, authRequired: false };

// This tracks this browser's requests, not an offline queue or the state of another device.
export function createRequestStatus() {
  let state = INITIAL;
  const listeners = new Set<() => void>();
  const update = (next: Partial<RequestStatus>) => {
    state = { ...state, ...next };
    listeners.forEach(l => l());
  };
  return {
    get: () => state,
    initial: () => INITIAL,
    subscribe: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
    start: (write: boolean) => update({ requests: state.requests + 1, writes: state.writes + Number(write) }),
    finish: (write: boolean) => update({ requests: state.requests - 1, writes: state.writes - Number(write) }),
    response: (write: boolean, status: number, changed: boolean) => {
      if (status === 401) update({ authRequired: true });
      if (!write) return;
      if (status >= 200 && status < 300 && changed) update({ acknowledgedAt: Date.now() });
      else if (status >= 400) update({ failedWrite: { at: Date.now(), kind: status === 401 ? 'auth' : status >= 500 ? 'server' : 'rejected' } });
    },
    disconnected: (write: boolean) => {
      if (write) update({ failedWrite: { at: Date.now(), kind: 'connection' } });
    },
    checked: () => { if (state.authRequired) update({ authRequired: false }); },
    dismissFailure: () => update({ failedWrite: null }),
  };
}

export const requestStatus = createRequestStatus();
