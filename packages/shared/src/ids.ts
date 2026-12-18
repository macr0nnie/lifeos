import { z } from 'zod';

/** IDs are UUIDs the client may create, so the phone can make records offline later (Phase 2). */
export const Id = z.uuid();
export type Id = z.infer<typeof Id>;

/** Writes carry this header; a repeated key returns the first response instead of writing twice. */
export const IDEMPOTENCY_HEADER = 'idempotency-key';
export const IdempotencyKey = z.string().min(8).max(200);
