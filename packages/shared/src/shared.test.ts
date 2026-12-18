import { describe, expect, it } from 'vitest';
import { apiError, Id } from './index';

describe('ids and errors', () => {
  it('accepts uuids and rejects other strings', () => {
    expect(Id.safeParse('6f1f3c0e-2b1a-4c1e-9b7a-1d2e3f4a5b6c').success).toBe(true);
    expect(Id.safeParse('not-a-uuid').success).toBe(false);
  });
  it('builds the error shape', () => {
    expect(apiError('not_found', 'No such task')).toEqual({ error: { code: 'not_found', message: 'No such task' } });
  });
});
